// Upload an external quote - a quote the customer's job received from outside.
//
// The PDF is filed on the job's documents first, then read (no AI - its own
// text). What happens next depends on what could be read:
//   * Items found: the user can match each row to a product from the price
//     list (a likely match is suggested, never assumed), correct any figure,
//     leave out rows, and "Approve" - the rows go on the draft at the PDF's
//     prices, to be edited like any other line. Or "use the PDF as it is".
//   * Nothing readable (a scan, no table, damaged, too big) - or the caller
//     only wants the file (`allowRows` false, e.g. at the proposal stage): the
//     PDF is used as the quote itself. The user checks its total (read from
//     the PDF when it could be) and saves it as the next quote version; it is
//     then sent to the customer exactly as it is. No price list is involved.
// A failed reading never blocks the upload.
//
// Props: opp, quote (the draft, or null), allowRows (false: file only),
// blockedReason (why rows are off), startsNewDraft (the quote is locked: rows
// go on a new draft), prepareRows() -> Promise<boolean> (make the draft just
// before rows are added), defaultQuoteNumber, onSavedFile(version),
// onApplied({ items }), onClose.

import { useMemo, useRef, useState } from "react";
import { ArrowLeft, FileUp, Plus, Trash2, Upload } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import NumberInput from "@/components/NumberInput";
import SearchSelect from "@/components/SearchSelect";
import { applyExternalQuote, readExternalQuote, saveUploadedQuoteVersion, uploadOpportunityAttachment } from "@/slices/leadsSlice";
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

export default function ExternalQuoteModal({
  opp,
  quote = null,
  allowRows = true,
  blockedReason = "",
  startsNewDraft = false,
  prepareRows,
  defaultQuoteNumber = "",
  onSavedFile,
  onApplied,
  onClose,
}) {
  const dispatch = useAppDispatch();
  const catalog = useAppSelector((s) => s.priceList.items);
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(null); // "upload" | "read" | "apply" | "save"
  const [view, setView] = useState("pick"); // "pick" the PDF | "rows" to match | "file" used as it is
  const [total, setTotal] = useState(""); // the file's total incl. GST, as typed
  const [totalRead, setTotalRead] = useState(false); // ...and whether it was read from the PDF
  const [quoteNumber, setQuoteNumber] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null); // what the server read
  const [rows, setRows] = useState([]); // the user's working copy of each row
  const [includesGst, setIncludesGst] = useState(false);
  const [mode, setMode] = useState("replace");
  const existingLines = quote?.items?.length ?? 0;
  const gstRate = quote ? Number(quote.gstRatePct) || 0 : 10;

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
    if (file.size === 0) {
      setError("That file is empty - choose the PDF again.");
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
    let read;
    try {
      read = await dispatch(readExternalQuote({ id: opp.id, body: { documentId: uploaded.id, lenient: true } })).unwrap();
    } catch (err) {
      // The PDF is filed but the reading itself failed: it can still be used as it is.
      read = {
        document: { id: uploaded.id, filename: uploaded.name || file.name },
        readable: false,
        meta: {},
        lines: [],
        totals: null,
        grandTotal: null,
        warnings: [errText(err, "Could not read the PDF.")],
      };
    }
    setResult(read);
    setIncludesGst(read.pricesIncludeGst === true);
    setTotal(read.grandTotal ? String(read.grandTotal) : "");
    setTotalRead(Boolean(read.grandTotal));
    setQuoteNumber(read.meta?.quoteNumber || "");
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
    setView(read.readable && allowRows ? "rows" : "file");
    setBusy(null);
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
      // A locked quote starts a new draft, a job with no quote gets one - only now, when the rows are approved.
      if (prepareRows && !(await prepareRows())) {
        setBusy(null);
        return;
      }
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

  const reviewing = view !== "pick";
  const back = () => {
    setResult(null);
    setRows([]);
    setView("pick");
    setError("");
  };
  const byHand = () => {
    setRows([blankRow(0)]);
    setView("rows");
    setError("");
  };

  const saveFile = async () => {
    setBusy("save");
    setError("");
    try {
      const version = await dispatch(
        saveUploadedQuoteVersion({
          id: opp.id,
          body: {
            documentId: result.document.id,
            grandTotal: Number(total),
            quoteNumber: quoteNumber.trim() || undefined,
            ...(matchedRows.length
              ? {
                  items: matchedRows.map((row) => {
                    const [itemKey, brand] = row.product.split(SEP);
                    return { itemKey, brand, quantity: Number(row.quantity), unitPrice: quotePrice(row.unitPrice), discountPct: Number(row.discountPct) || 0 };
                  }),
                }
              : {}),
          },
        }),
      ).unwrap();
      onSavedFile?.(version);
    } catch (err) {
      setError(errText(err, "Could not save the quote."));
      setBusy(null);
    }
  };
  const fileReady = Number(total) > 0 && busy === null;
  // Rows matched to a product (and complete) are kept with the PDF when it is used as it is, so the job's
  // Product Allocation lists them. With none, the draft quote's products are kept instead (the server does that).
  const matchedRows = allowRows ? kept.filter((row) => !problems.includes(row)) : [];
  const keptWithFile = matchedRows.length || existingLines;

  return (
    <Modal
      title={
        <span className="modal-title-row">
          <FileUp size={18} /> <span>Upload an external quote</span>
        </span>
      }
      className="document"
      confirmClose={reviewing && busy !== "apply" && busy !== "save"}
      onClose={busy === "apply" || busy === "save" ? () => {} : onClose}
      actions={
        view === "rows" ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={back} disabled={busy !== null}>
              <ArrowLeft size={14} /> Another PDF
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setView("file")} disabled={busy !== null} title="Skip the rows - save the PDF itself as the quote">
              Use the PDF as it is
            </button>
            <button type="button" className="btn btn-primary" onClick={approve} disabled={!ready}>
              {busy === "apply" ? "Adding…" : `Approve and add ${kept.length} row${kept.length === 1 ? "" : "s"}`}
            </button>
          </>
        ) : view === "file" ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={back} disabled={busy !== null}>
              <ArrowLeft size={14} /> Another PDF
            </button>
            {allowRows && result?.readable ? (
              <button type="button" className="btn btn-ghost" onClick={() => setView("rows")} disabled={busy !== null}>
                Match its rows instead
              </button>
            ) : null}
            {allowRows && !result?.readable ? (
              <button type="button" className="btn btn-ghost" onClick={byHand} disabled={busy !== null} title="Type the quote's rows in yourself, with products from the price list">
                Enter the rows by hand
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" onClick={saveFile} disabled={!fileReady}>
              {busy === "save" ? "Saving…" : "Save the PDF as the quote"}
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

      {view === "pick" ? (
        <>
          <p className="lede" style={{ marginBottom: 12 }}>
            {allowRows
              ? "Upload the quote you received as a PDF. Its items, quantities and prices are read from the file - then you can match each row to a product and approve, or send the PDF to the customer exactly as it is."
              : "Upload the quote as a PDF. It is saved on this job and sent to the customer exactly as it is - you only check its total."}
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
            Any PDF works. If its items cannot be read (a scan, a photo, an unusual layout) the file is still saved and can be sent as it is - you just type its total.
          </p>
        </>
      ) : view === "file" ? (
        <>
          <p className="lede" style={{ marginBottom: 10 }}>
            <strong>{result.document.filename}</strong>
            {result.meta?.supplier ? ` · ${result.meta.supplier}` : ""}
          </p>
          {result.readable ? null : (
            <Alert tone="warning" style={{ marginBottom: 8 }}>
              <div>
                <strong>The items could not be read from this PDF.</strong>
                {result.warnings[0] ? ` ${result.warnings[0]}` : ""}
              </div>
              <div style={{ marginTop: 4 }}>That is fine - the file is saved on the job and can be sent to the customer exactly as it is.</div>
            </Alert>
          )}
          {result.readable ? result.warnings.map((warning) => (
            <Alert key={warning} tone="warning" style={{ marginBottom: 8 }}>
              {warning}
            </Alert>
          )) : null}
          {!allowRows && blockedReason ? (
            <Alert tone="info" style={{ marginBottom: 8 }}>
              {blockedReason}
            </Alert>
          ) : null}
          <p className="lede" style={{ marginBottom: 12 }}>
            The PDF is sent as it is - nothing is added to the draft quote. Check the total so the job is priced, then pick this quote when you send the proposal.
          </p>
          <Alert tone={keptWithFile ? "info" : "warning"} style={{ marginBottom: 12 }}>
            {matchedRows.length
              ? `The ${matchedRows.length} product${matchedRows.length === 1 ? "" : "s"} you matched are kept with this quote, so they show in Product Allocation once the customer accepts.`
              : existingLines
                ? `The ${existingLines} product${existingLines === 1 ? "" : "s"} on the draft quote are kept with this quote, so they show in Product Allocation once the customer accepts.`
                : "No products are kept with this PDF, so Product Allocation will start with an empty list. To have them there, match the rows first or add the products to the draft quote."}
          </Alert>
          <div className="form-grid">
            <Field label="Total including GST" required hint={totalRead ? "read from the PDF - please check it" : "type it from the PDF"} htmlFor="eq-total">
              <NumberInput id="eq-total" value={total} min={0} step="0.01" disabled={busy !== null} onChange={(value) => { setTotal(value); setTotalRead(false); }} />
            </Field>
            <Field label="Quote number" hint="optional" htmlFor="eq-number">
              <input
                id="eq-number"
                type="text"
                maxLength={40}
                value={quoteNumber}
                placeholder={defaultQuoteNumber}
                disabled={busy !== null}
                onChange={(e) => setQuoteNumber(e.target.value)}
              />
            </Field>
          </div>
        </>
      ) : (
        <>
          {startsNewDraft ? (
            <Alert tone="info" style={{ marginBottom: 8 }}>
              This quote is locked. Approving starts a new quote from it and puts these rows on that new draft - the locked version stays as it is.
            </Alert>
          ) : null}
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
