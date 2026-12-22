// Extras on top of main quote. The crew can list extras from their form (Extra
// materials): those arrive as drafts with no price, for the office to price
// before they go to the customer.

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import NumberInput from "@/components/NumberInput";
import { formatCurrency } from "@/utils/formatCurrency";

const STATUSES = [
  { key: "draft", label: "Draft", tone: "neutral" },
  { key: "sent", label: "Sent to customer", tone: "info" },
  { key: "approved", label: "Approved", tone: "success" },
  { key: "declined", label: "Declined", tone: "danger" },
];

export default function VariationQuote({ variations, canEdit, onChange }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const approved = variations.filter((v) => v.status === "approved").reduce((sum, v) => sum + Number(v.amount || 0), 0);
  const add = () => {
    onChange([...variations, { id: `v${Date.now()}`, description: description.trim(), amount: Number(amount), status: "draft" }]);
    setDescription("");
    setAmount("");
  };
  const setStatus = (id, status) => onChange(variations.map((v) => (v.id === id ? { ...v, status } : v)));
  const setPrice = (id, price) => onChange(variations.map((v) => (v.id === id ? { ...v, amount: Number(price) || 0 } : v)));

  return (
    <div>
      {variations.length === 0 ? (
        <p className="lede">No variations. Add one when the job needs work beyond the accepted quote.</p>
      ) : (
        <div className="list-stack" style={{ marginBottom: 12 }}>
          {variations.map((v) => {
            const s = STATUSES.find((x) => x.key === v.status) || STATUSES[0];
            const priced = Number(v.amount) > 0;
            return (
              <div key={v.id} className="list-row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <span className="row-title">{v.description}</span>{" "}
                  {v.source === "crew" ? <Badge tone="neutral">From the crew{v.by ? ` (${v.by})` : ""}</Badge> : null}
                  <div className="row-meta">{priced ? formatCurrency(v.amount) : "Needs a price before it can go to the customer"}</div>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {canEdit && v.status === "draft" ? (
                    <span style={{ width: 120 }}>
                      <NumberInput value={v.amount || ""} onChange={(price) => setPrice(v.id, price)} min={0} step="0.01" placeholder="Price ($)" />
                    </span>
                  ) : null}
                  {canEdit ? (
                    <select aria-label="Variation status" value={v.status} onChange={(e) => setStatus(v.id, e.target.value)}>
                      {STATUSES.map((x) => (
                        <option key={x.key} value={x.key} disabled={x.key !== "draft" && !priced}>
                          {x.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Badge tone={s.tone}>{s.label}</Badge>
                  )}
                  {canEdit ? (
                    <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove variation" onClick={() => onChange(variations.filter((x) => x.id !== v.id))}>
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
          <p className="row-meta">Approved variations: {formatCurrency(approved)}</p>
        </div>
      )}
      {canEdit ? (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Extra work">
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Switchboard upgrade" />
          </Field>
          <Field label="Amount ($)">
            <NumberInput value={amount} onChange={setAmount} min={0} step="0.01" />
          </Field>
          <button type="button" className="btn btn-primary" disabled={!description.trim() || !(Number(amount) > 0)} onClick={add}>
            <Plus size={14} /> Add variation
          </button>
        </div>
      ) : null}
    </div>
  );
}
