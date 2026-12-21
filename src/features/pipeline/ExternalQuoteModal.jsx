// Upload an external quote — opened from the Quote Builder on a draft.
//
// Three steps, nothing saved until the last:
//   1. Upload the other party's quote as a PDF (a digitally created one — the
//      server reads its text, no AI). The PDF is filed on the job's documents.
//   2. Review what was read: every row of its table with the quantity and
//      price it printed. The user matches each row to a product from the
//      price list (a likely match is suggested, never assumed), corrects any
//      figure the reading got wrong, and leaves out rows that do not belong.
//      The rows' total is checked against the PDF's own subtotal.
//      If the PDF cannot be read (no table, a scan…) the review opens empty with
//      the reason, and the user types the rows in by hand; rows can also be
//      added to a successful reading. The PDF stays filed either way.
//   3. "Approve" puts the matched rows on the draft at the PDF's prices; they
//      are edited like any other line, and generating the quote stays a
//      separate step.

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, FileUp, Plus, Trash2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import SearchSelect from "@/components/SearchSelect";
import { applyExternalQuote, readExternalQuote, uploadOpportunityAttachment } from "@/slices/leadsSlice";
import { useAppDispatch, useAppSelector } from "@/store";
import { formatCurrency } from "@/utils/formatCurrency";

const errText = (err, fallback) => (typeof err === "string" ? err : err?.message || fallback);
const money = (value) => formatCurrency(value, { withCents: true });
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const SEP = "\u0001";
const optionValue = (key, brand) => `${key}${SEP}${brand}`;

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

const blankRow = (index) => ({ index, manual: true, include: true, product: "", suggested: false, quantity: "", unitPrice: "", discountPct: 0 });

const CHECK_LABEL = {
  incomplete: { tone: "danger", text: "Check", title: "No quantity or no price was found on this row" },
  mismatch: { tone: "warning", text: "Check", title: "Quantity × price does not match the amount printed on the PDF" },
};

export default function ExternalQuoteModal({ opp, quote, onApplied, onClose }) {
  const dispatch = useAppDispatch();
  const catalog = useAppSelector((s) => s.priceList.items);
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(null); // "upload" | "read" | "apply"
  const [error, setError] = useState("");
  const [result, setResult] = useState(null); // what the server read
  const [rows, setRows] = useState([]); // the user's working copy of each row
  const [includesGst, setIncludesGst] = useState(false);
  const [mode, setMode] = useState("replace");
  const existingLines = quote.items.length;
  const gstRate = Number(quote.gstRatePct) || 0;

  const options = useMemo(
    () =>
      catalog.flatMap((item) =>
        item.brands.map((brand) => ({
          value: optionValue(item.key, brand.name),
          label: `${item.category?.name ? `${item.category.name}: ` : ""}${item.name}${brand.name !== item.name ? ` · ${brand.name}` : ""}`,
          price: brand.unitPrice,
        })),
      ),
    [catalog],
  );
  const priceOf = (value) => options.find((o) => o.value === value)?.price ?? null;

  const upload = async (file) => {
    if (!file) return;
    if (!isPdf(file)) {
      setError("Upload the quote as a PDF.");
      return;
    }
    setBusy("upload");
    setError("");
    let uploaded;
    try {
      uploaded = await dispatch(uploadOpportunityAttachment({ id: opp.id, category: "external_quote", file })).unwrap();
    } catch (err) {
      setError(errText(err, "Could not upload the PDF."));
      setBusy(null);
      return;
    }
    setBusy("read");
    try {
      const read = await dispatch(readExternalQuote({ id: opp.id, body: { documentId: uploaded.id } })).unwrap();
      setResult(read);
      setIncludesGst(read.pricesIncludeGst === true);
      setRows(
        read.lines.map((line) => ({
          index: line.index,
          include: true,
          product: line.suggestion ? optionValue(line.suggestion.itemKey, line.suggestion.brand) : "",
          suggested: Boolean(line.suggestion),
          quantity: line.quantity ?? "",
          unitPrice: line.unitPrice ?? "",
          discountPct: line.discountPct || 0,
        })),
      );
    } catch (err) {
      // The PDF is filed but could not be read: let the user enter the rows themselves.
      setResult({
        document: { id: uploaded.id, filename: uploaded.name || file.name },
        meta: {},
        lines: [],
        totals: null,
        warnings: [`${errText(err, "Could not read the PDF.")} The file is saved on the job - add the rows below by hand.`],
      });
      setIncludesGst(false);
      setRows([blankRow(0)]);
    } finally {
      setBusy(null);
    }
  };

  const addRow = () => setRows((list) => [...list, blankRow(list.reduce((max, r) => Math.max(max, r.index), -1) + 1)]);
  const removeRow = (index) => setRows((list) => list.filter((row) => row.index !== index));

  const patch = (index, change) => setRows((list) => list.map((row) => (row.index === index ? { ...row, ...change } : row)));

  // The price the quote will hold: the PDF's, less its GST when it was printed with it.
  const quotePrice = (price) => round2(includesGst && gstRate ? Number(price) / (1 + gstRate / 100) : Number(price));
  const lineAmount = (row) => round2(Number(row.quantity) * quotePrice(row.unitPrice) * (1 - (Number(row.discountPct) || 0) / 100));

  const kept = rows.filter((row) => row.include);
  const problems = kept.filter((row) => !row.product || !(Number(row.quantity) > 0) || row.unitPrice === "" || Number(row.unitPrice) < 0);
  const keptTotal = round2(kept.reduce((sum, row) => sum + (problems.includes(row) ? 0 : lineAmount(row)), 0));
  const pdfTotals = result?.totals;
  const ready = kept.length > 0 && problems.length === 0 && busy === null;

  const approve = async () => {
    setBusy("apply");
    setError("");
    try {
      await dispatch(
        applyExternalQuote({
          id: opp.id,
          body: {
            mode: existingLines ? mode : "replace",
            documentId: result.document.id,
            supplier: result.meta?.supplier || undefined,
            quoteNumber: result.meta?.quoteNumber || undefined,
            items: kept.map((row) => {
              const [itemKey, brand] = row.product.split(SEP);
              return { itemKey, brand, quantity: Number(row.quantity), unitPrice: quotePrice(row.unitPrice), discountPct: Number(row.discountPct) || 0 };
            }),
          },
        }),
      ).unwrap();
      onApplied({ items: kept.length });
    } catch (err) {
      setError(errText(err, "Could not add the rows to the draft."));
      setBusy(null);
    }
  };

  const reviewing = Boolean(result);
  const back = () => {
    setResult(null);
    setRows([]);
    setError("");
  };

  return (
    <Modal
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <FileUp size={18} /> Upload an external quote
        </span>
      }
      className="document"
      confirmClose={reviewing && busy !== "apply"}
      onClose={onClose}
      actions={
        reviewing ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={back} disabled={busy !== null}>
              <ArrowLeft size={14} /> Another PDF
            </button>
            <button type="button" className="btn btn-primary" onClick={approve} disabled={!ready}>
              {busy === "apply" ? "Adding…" : `Approve and add ${kept.length} row${kept.length === 1 ? "" : "s"}`}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy !== null}>
            Cancel
          </button>
        )
      }
    >
      {error ? (
        <Alert tone="danger" style={{ marginBottom: 12 }}>
          {error}
        </Alert>
      ) : null}

      {!reviewing ? (
        <>
          <p className="lede" style={{ marginBottom: 12 }}>
            Upload the quote you received as a PDF. Its items, quantities and prices are read from the file - then you match each row to a product and approve
            before anything reaches the quote.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              upload(file);
            }}
          />
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={busy !== null}>
            <Upload size={14} /> {busy === "upload" ? "Uploading…" : busy === "read" ? "Reading the PDF…" : "Choose the PDF"}
          </button>
          <p className="lede" style={{ marginTop: 12, fontSize: "calc(12.5px * var(--text-scale))", color: "var(--muted)" }}>
            Works best with digitally created PDFs that have a table with a description, quantity and price for each item. If the PDF cannot be read, you can enter the rows yourself.
          </p>
        </>
      ) : (
        <>
          <p className="lede" style={{ marginBottom: 10 }}>
            <strong>{result.document.filename}</strong>
            {result.meta?.supplier ? ` · ${result.meta.supplier}` : ""}
            {result.meta?.quoteNumber ? ` · ${result.meta.quoteNumber}` : ""}
            {result.meta?.quoteDate ? ` · ${result.meta.quoteDate}` : ""}
          </p>
          {result.warnings.map((warning) => (
            <Alert key={warning} tone="warning" style={{ marginBottom: 8 }}>
              {warning}
            </Alert>
          ))}

          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 28 }} aria-label="Include" />
                  <th>In the PDF</th>
                  <th style={{ minWidth: 240 }}>Product in your price list</th>
                  <th style={{ width: 90 }}>Qty</th>
                  <th style={{ width: 120 }}>Unit price</th>
                  <th style={{ width: 110, textAlign: "right" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const line = row.manual ? null : result.lines.find((l) => l.index === row.index);
                  const check = line ? CHECK_LABEL[line.check] : null;
                  const missing = row.include && !row.product;
                  const listPrice = priceOf(row.product);
                  return (
                    <tr key={row.index} style={row.include ? undefined : { opacity: 0.5 }}>
                      <td>
                        <input type="checkbox" checked={row.include} onChange={(e) => patch(row.index, { include: e.target.checked })} aria-label="Include this row" />
                      </td>
                      <td>
                        {line ? (
                          <>
                            <div style={{ color: "var(--ink)" }}>{line.description || "-"}</div>
                            <div style={{ fontSize: "calc(12px * var(--text-scale))", color: "var(--muted)" }}>
                              {line.quantity ?? "?"}
                              {line.unit ? ` ${line.unit}` : ""} × {line.unitPrice !== null ? money(line.unitPrice) : "?"}
                              {line.amount !== null ? ` = ${money(line.amount)}` : ""} {check ? <Badge tone={check.tone} title={check.title}>{check.text}</Badge> : null}
                            </div>
                          </>
                        ) : (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--muted)" }}>
                            <span>Added by hand</span>
                            <button type="button" className="btn btn-ghost" onClick={() => removeRow(row.index)} aria-label="Remove this row" title="Remove this row">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </td>
                      <td>
                        <SearchSelect
                          value={row.product}
                          options={options}
                          disabled={!row.include}
                          placeholder={missing ? "Choose the product…" : "Type to search…"}
                          onChange={(value) => patch(row.index, { product: value, suggested: false })}
                        />
                        <div style={{ fontSize: "calc(12px * var(--text-scale))", color: missing ? "var(--danger, #b42318)" : "var(--muted)", marginTop: 4 }}>
                          {missing ? "Not matched yet" : row.suggested ? "Suggested match - please confirm" : listPrice !== null ? `Price list: ${money(listPrice)}` : ""}
                        </div>
                      </td>
                      <td>
                        <NumberInput value={row.quantity} min={0} step="any" disabled={!row.include} onChange={(value) => patch(row.index, { quantity: value })} />
                      </td>
                      <td>
                        <NumberInput value={row.unitPrice} min={0} step="any" disabled={!row.include} onChange={(value) => patch(row.index, { unitPrice: value })} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {row.include && !problems.includes(row) ? money(lineAmount(row)) : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-ghost" onClick={addRow} style={{ marginBottom: 12 }}>
            <Plus size={14} /> Add a row by hand
          </button>

          <div className="quote-state" style={{ marginBottom: 12, flexWrap: "wrap", gap: 12 }}>
            <span className="quote-state-text" style={{ display: "block" }}>
              <div>
                Ticked rows add up to <strong>{money(keptTotal)}</strong>
                {includesGst && gstRate ? " (without GST)" : ""}.
              </div>
              {pdfTotals && (pdfTotals.subtotal !== null || pdfTotals.total !== null) ? (
                <div style={{ fontSize: "calc(12.5px * var(--text-scale))", color: "var(--muted)" }}>
                  The PDF says:{pdfTotals.subtotal !== null ? ` subtotal ${money(pdfTotals.subtotal)}` : ""}
                  {pdfTotals.gst !== null ? `, GST ${money(pdfTotals.gst)}` : ""}
                  {pdfTotals.total !== null ? `, total ${money(pdfTotals.total)}` : ""}.
                </div>
              ) : null}
            </span>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "calc(13.5px * var(--text-scale))", color: "var(--ink-soft)" }}>
              <input type="checkbox" checked={includesGst} onChange={(e) => setIncludesGst(e.target.checked)} />
              Prices on the PDF include GST ({gstRate}%)
            </label>
          </div>

          {existingLines ? (
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 8, fontSize: "calc(13.5px * var(--text-scale))", color: "var(--ink-soft)" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="radio" name="external-quote-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
                Replace the {existingLines} item{existingLines === 1 ? "" : "s"} on the draft
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="radio" name="external-quote-mode" checked={mode === "add"} onChange={() => setMode("add")} />
                Add to the draft
              </label>
            </div>
          ) : null}
          {problems.length ? (
            <p className="lede" style={{ color: "var(--danger, #b42318)", fontSize: "calc(13px * var(--text-scale))" }}>
              {problems.length} ticked row{problems.length === 1 ? "" : "s"} still need{problems.length === 1 ? "s" : ""} a product, a quantity or a price - or untick {problems.length === 1 ? "it" : "them"}.
            </p>
          ) : null}
        </>
      )}
    </Modal>
  );
}
