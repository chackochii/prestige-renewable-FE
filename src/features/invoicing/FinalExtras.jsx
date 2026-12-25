// What the final payment is increased by: the job's variations from Construction,
// the bills uploaded under its extra materials (each one can be ticked onto the
// invoice at a price typed here) and any other line, with the crew's photos
// alongside as proof. Nothing is added unless the user ticks or types it.

import { useEffect, useState } from "react";
import { FileText, Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import { PhotoThumb } from "@/features/construction/TaskPhotos";
import StoredFileLink from "@/components/StoredFileLink";
import { withBillLines } from "@/helpers/billLines";
import { money, round2, sumAmounts } from "@/helpers/invoicing";
import { getConstruction } from "@/services/api/constructionApi";

const VARIATION_TONE = { approved: "success", sent: "info", draft: "neutral" };

/** Each variation with the line it is charged as: tidied, and numbered if two share a description, as lines are told apart by it. */
function withLineNames(variations) {
  const seen = {};
  return variations.map((v) => {
    const text = String(v.description).replace(/\s+/g, " ").trim();
    seen[text] = (seen[text] || 0) + 1;
    return { ...v, description: seen[text] > 1 ? `${text} (${seen[text]})` : text };
  });
}

/** `onChange` gets the new list of { description, amount }. */
export default function FinalExtras({ jobId, value, onChange, onUncharged, disabled }) {
  const [site, setSite] = useState(null); // { variations, photos, bills }
  const [error, setError] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [prices, setPrices] = useState({}); // variation id → the figure to charge, when changed here
  const [billPrices, setBillPrices] = useState({}); // bill id → the figure to charge, when typed here

  useEffect(() => {
    let live = true;
    getConstruction(jobId)
      .then((data) => {
        const record = data?.record ?? {};
        const extra = record.tasks?.extra_materials ?? {};
        const variations = withLineNames((record.variations ?? []).filter((v) => v.status !== "declined"));
        if (live) setSite({ variations, photos: extra.photos ?? [], bills: withBillLines(extra.bills, variations.map((v) => v.description)) });
      })
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [jobId]);

  const lineOf = (text) => value.find((e) => e.description === text);

  // Tells the schedule how many of the job's variations are not on this invoice, so it can say so beside the final stage.
  const uncharged = site ? site.variations.filter((v) => !value.some((e) => e.description === v.description)).length : 0;
  useEffect(() => {
    onUncharged?.(uncharged);
  }, [uncharged, onUncharged]);
  const manual = value.filter((e) => !site?.variations.some((v) => v.description === e.description) && !site?.bills.some((b) => b.line === e.description));

  const priceOf = (v) => lineOf(v.description)?.amount ?? prices[v.id] ?? (Number(v.amount) || "");

  const toggle = (v, on) => onChange(on ? [...value, { description: v.description, amount: Number(priceOf(v)) }] : value.filter((e) => e.description !== v.description));

  const reprice = (v, next) => {
    setPrices((all) => ({ ...all, [v.id]: next }));
    // A charged line always has a price: clearing the price takes the line off the invoice.
    if (lineOf(v.description)) onChange(Number(next) >= 0.01 ? value.map((e) => (e.description === v.description ? { ...e, amount: round2(next) } : e)) : value.filter((e) => e.description !== v.description));
  };

  // A bill carries no price of its own: the figure is typed here, and the line it becomes is worded from the bill.
  const billPriceOf = (b) => lineOf(b.line)?.amount ?? billPrices[b.id] ?? "";

  const toggleBill = (b, on) => onChange(on ? [...value, { description: b.line, amount: round2(billPriceOf(b)) }] : value.filter((e) => e.description !== b.line));

  const repriceBill = (b, next) => {
    setBillPrices((all) => ({ ...all, [b.id]: next }));
    if (lineOf(b.line)) onChange(Number(next) >= 0.01 ? value.map((e) => (e.description === b.line ? { ...e, amount: round2(next) } : e)) : value.filter((e) => e.description !== b.line));
  };

  const addLine = () => {
    const text = description.replace(/\s+/g, " ").trim();
    if (!text || !(Number(amount) >= 0.01)) return;
    if (lineOf(text)) return setError(`"${text}" is already on the invoice.`);
    setError("");
    onChange([...value, { description: text, amount: Number(amount) }]);
    setDescription("");
    return setAmount("");
  };

  return (
    <>
      {error ? <Alert tone="warning">{error}</Alert> : null}

      <h4 style={{ margin: "0 0 8px" }}>Variations from Construction</h4>
      {!site ? (
        <p className="row-meta">{error ? "Add the extras by hand below." : "Loading…"}</p>
      ) : !site.variations.length ? (
        <p className="row-meta">No variations on this job.</p>
      ) : (
        site.variations.map((v) => {
          const price = priceOf(v);
          return (
            <div key={v.id} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
              <input
                type="checkbox"
                aria-label={`Charge ${v.description}`}
                checked={Boolean(lineOf(v.description))}
                disabled={disabled || (!lineOf(v.description) && !(Number(price) >= 0.01))}
                onChange={(e) => toggle(v, e.target.checked)}
              />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div className="row-title">{v.description}</div>
                <div className="row-meta">
                  <Badge tone={VARIATION_TONE[v.status] || "neutral"}>{v.status}</Badge> {v.source === "crew" ? `From the crew${v.by ? ` (${v.by})` : ""}` : ""}
                  {!(Number(price) >= 0.01) ? " Enter a price to charge it." : ""}
                </div>
              </div>
              <div className="field" style={{ width: 140, margin: 0 }}>
                <NumberInput value={price} onChange={(next) => reprice(v, next)} min={0} step="0.01" placeholder="$ inc GST" disabled={disabled} aria-label={`Price for ${v.description}`} />
              </div>
            </div>
          );
        })
      )}

      <h4 style={{ margin: "18px 0 4px" }}>Bills from Construction extra materials</h4>
      <p className="row-meta" style={{ margin: "0 0 4px" }}>
        Every bill uploaded under the job&apos;s extra materials is listed here. Tick one to charge it on this invoice, and type what the customer pays (inc GST). Leave it unticked if a variation above already covers it.
      </p>
      {!site ? (
        <p className="row-meta">{error ? "Add the extras by hand below." : "Loading…"}</p>
      ) : !site.bills.length ? (
        <p className="row-meta">No bills have been uploaded for this job&apos;s extra materials.</p>
      ) : (
        site.bills.map((bill) => {
          const charged = lineOf(bill.line);
          const price = billPriceOf(bill);
          return (
            <div key={bill.id} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
              <input
                type="checkbox"
                aria-label={`Charge ${bill.name}`}
                checked={Boolean(charged)}
                disabled={disabled || (!charged && !(Number(price) >= 0.01))}
                onChange={(e) => toggleBill(bill, e.target.checked)}
              />
              <div style={{ flex: 1, minWidth: 180 }}>
                <div className="row-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <FileText size={14} /> <StoredFileLink oppId={jobId} file={bill} files={site.bills} />
                </div>
                <div className="row-meta">
                  {bill.source === "crew" ? `From the crew${bill.by ? ` (${bill.by})` : ""}. ` : ""}
                  {charged ? `On the invoice as "${bill.line}".` : !(Number(price) >= 0.01) ? "Enter a price to charge it." : "Not on the invoice."}
                </div>
              </div>
              <div className="field" style={{ width: 140, margin: 0 }}>
                <NumberInput value={price} onChange={(next) => repriceBill(bill, next)} min={0} step="0.01" placeholder="$ inc GST" disabled={disabled} aria-label={`Price for ${bill.name}`} />
              </div>
            </div>
          );
        })
      )}

      <h4 style={{ margin: "18px 0 8px" }}>Photos of the extra materials</h4>
      {site && !site.photos.length ? <p className="row-meta">The crew has not uploaded any extra-material photos.</p> : null}
      {site?.photos.length ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          {site.photos.map((photo) => (
            <PhotoThumb key={photo.id} oppId={jobId} photo={photo} gallery={site.photos} />
          ))}
        </div>
      ) : null}

      <h4 style={{ margin: "18px 0 8px" }}>Other extra charges</h4>
      {manual.map((e) => (
        <div key={e.description} style={{ display: "flex", gap: 12, alignItems: "center", padding: "4px 0" }}>
          <span style={{ flex: 1 }}>{e.description}</span>
          <strong>{money(e.amount)}</strong>
          <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${e.description}`} disabled={disabled} onClick={() => onChange(value.filter((x) => x !== e))}>
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="form-grid auto" style={{ alignItems: "end" }}>
        <Field label="Extra work or material" htmlFor="extra-text">
          <input id="extra-text" value={description} maxLength={200} disabled={disabled} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Amount ($, inc GST)" htmlFor="extra-amount">
          <NumberInput id="extra-amount" value={amount} onChange={setAmount} min={0} step="0.01" disabled={disabled} />
        </Field>
        <div>
          <button type="button" className="btn btn-ghost" disabled={disabled || !description.trim() || !(Number(amount) >= 0.01)} onClick={addLine}>
            <Plus size={14} /> Add line
          </button>
        </div>
      </div>
      <p style={{ marginBottom: 0 }}>
        Extras on the final payment: <strong>{money(sumAmounts(value))}</strong>
      </p>
    </>
  );
}
