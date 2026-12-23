// What the final payment is increased by: the job's variations from
// Construction and any other line, with the crew's extra-materials photos and
// bills alongside as proof. Nothing is added unless the user ticks or types it.

import { useEffect, useState } from "react";
import { FileText, Plus, Trash2 } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import { PhotoThumb } from "@/features/construction/TaskPhotos";
import { money, round2, sumAmounts } from "@/helpers/invoicing";
import { getConstruction } from "@/services/api/constructionApi";
import { fetchDocumentBlob } from "@/services/api/leadsApi";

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

  useEffect(() => {
    let live = true;
    getConstruction(jobId)
      .then((data) => {
        const record = data?.record ?? {};
        const extra = record.tasks?.extra_materials ?? {};
        if (live) setSite({ variations: withLineNames((record.variations ?? []).filter((v) => v.status !== "declined")), photos: extra.photos ?? [], bills: extra.bills ?? [] });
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
  const manual = value.filter((e) => !site?.variations.some((v) => v.description === e.description));

  const priceOf = (v) => lineOf(v.description)?.amount ?? prices[v.id] ?? (Number(v.amount) || "");

  const toggle = (v, on) => onChange(on ? [...value, { description: v.description, amount: Number(priceOf(v)) }] : value.filter((e) => e.description !== v.description));

  const reprice = (v, next) => {
    setPrices((all) => ({ ...all, [v.id]: next }));
    // A charged line always has a price: clearing the price takes the line off the invoice.
    if (lineOf(v.description)) onChange(Number(next) >= 0.01 ? value.map((e) => (e.description === v.description ? { ...e, amount: round2(next) } : e)) : value.filter((e) => e.description !== v.description));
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

  const openBill = async (bill) => {
    const tab = window.open("", "_blank"); // from the click, before waiting on the file
    try {
      const url = URL.createObjectURL(await fetchDocumentBlob(jobId, bill.id));
      if (tab) tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      tab?.close();
      setError(err.message);
    }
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
                <NumberInput value={price} onChange={(next) => reprice(v, next)} min={0} step="0.01" placeholder="Price ($ inc GST)" disabled={disabled} />
              </div>
            </div>
          );
        })
      )}

      <h4 style={{ margin: "18px 0 8px" }}>Proof from the site</h4>
      {site && !site.photos.length && !site.bills.length ? <p className="row-meta">The crew has not uploaded any extra-material photos or bills.</p> : null}
      {site?.photos.length ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          {site.photos.map((photo) => (
            <PhotoThumb key={photo.id} oppId={jobId} photo={photo} gallery={site.photos} />
          ))}
        </div>
      ) : null}
      {site?.bills.length ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {site.bills.map((bill) => (
            <button key={bill.id} type="button" className="btn btn-ghost btn-sm" onClick={() => openBill(bill)}>
              <FileText size={14} /> {bill.name}
            </button>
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
