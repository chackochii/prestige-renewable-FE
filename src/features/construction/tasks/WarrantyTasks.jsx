// The last tab of construction: serial numbers and warranties of what was
// installed, then the handover of the warranty and documents to the client.
// Each gets { opp, t, setT, canEdit }.

import { Plus, Trash2 } from "lucide-react";
import Field from "@/components/Field";
import { useProcurementJob } from "@/hooks/useProcurementJob";

const today = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`, product: "", serial: "", warrantyYears: "" });

export function SerialsTask({ opp, t, setT, canEdit }) {
  const procurement = useProcurementJob(opp?.id);
  const rows = t.serials || [];
  const boq = procurement.job?.boq || [];
  const setRows = (next) => setT({ serials: next });
  const setRow = (id, patch) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  // One row per product line not listed yet, for the crew to fill in.
  const missing = boq.filter((l) => !rows.some((r) => r.boqKey === l.key));
  const fromBoq = () => setRows([...rows, ...missing.map((l) => ({ ...blank(), id: `b${l.key}`, boqKey: l.key, product: [l.item, l.brand].filter(Boolean).join(" · ") }))]);

  return (
    <div>
      {rows.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Serial number</th>
                <th>Warranty (years)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input disabled={!canEdit} value={r.product} maxLength={200} placeholder="e.g. Hybrid inverter" onChange={(e) => setRow(r.id, { product: e.target.value })} />
                  </td>
                  <td>
                    <input disabled={!canEdit} value={r.serial} maxLength={120} onChange={(e) => setRow(r.id, { serial: e.target.value })} />
                  </td>
                  <td>
                    <input type="number" min="0" step="1" style={{ maxWidth: 110 }} disabled={!canEdit} value={r.warrantyYears} onChange={(e) => setRow(r.id, { warrantyYears: e.target.value })} />
                  </td>
                  <td>
                    {canEdit ? (
                      <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove row" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="row-meta">No serial numbers recorded yet.</p>
      )}
      {canEdit ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRows([...rows, blank()])}>
            <Plus size={14} /> Add a product
          </button>
          {missing.length ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={fromBoq}>
              Fill from the job's products ({missing.length})
            </button>
          ) : null}
        </div>
      ) : null}
      <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}>
        <input type="checkbox" checked={Boolean(t.noSerials)} disabled={!canEdit || rows.some((r) => r.serial?.trim())} onChange={(e) => setT({ noSerials: e.target.checked })} />
        <span>No serial numbers apply on this job</span>
      </label>
    </div>
  );
}

export function HandoverTask({ t, setT, canEdit }) {
  return (
    <div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Field label="Given to" hint="the customer's name or email">
          <input disabled={!canEdit} value={t.sentTo || ""} maxLength={200} onChange={(e) => setT({ sentTo: e.target.value })} />
        </Field>
        <Field label="Handover date">
          <input type="date" disabled={!canEdit} value={t.sentOn || ""} onChange={(e) => setT({ sentOn: e.target.value })} />
        </Field>
      </div>
      <Field label="What was handed over" hint="warranty certificates, manuals, test results, monitoring login">
        <textarea rows={3} disabled={!canEdit} value={t.notes || ""} onChange={(e) => setT({ notes: e.target.value })} />
      </Field>
      <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "8px 0" }}>
        <input
          type="checkbox"
          checked={Boolean(t.docsSent)}
          disabled={!canEdit}
          onChange={(e) => setT({ docsSent: e.target.checked, sentOn: e.target.checked ? t.sentOn || today() : t.sentOn })}
        />
        <span>Warranty and documents handed over to the client</span>
      </label>
    </div>
  );
}
