// Securing one product line of a job's materials. Every warehouse of the unit
// is listed nearest the job's site first (same postcode, then same state, then
// the closest postcode), with how many of the product are free in each — so the
// coordinator can take it all from the nearest, or split it (6 from one, 4
// from another). Whatever no warehouse can cover is requested from Inventory.

import { useMemo, useState } from "react";
import Modal from "@/components/Modal";
import Field from "@/components/Field";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";

const qty = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

export default function SecureLineModal({ job, line, onReserve, onRequest, onClose }) {
  const remaining = Math.max(0, line.needed - line.issued - line.reserved);
  const unit = line.product.unit;
  const rows = useMemo(
    () => job.warehouses.map((w) => ({ ...w, available: line.availability.find((a) => a.warehouseId === w.id)?.available ?? 0 })),
    [job.warehouses, line.availability],
  );
  // Start with the nearest warehouses filled up first.
  const [picked, setPicked] = useState(() => {
    let left = remaining;
    const out = {};
    for (const w of rows) {
      const take = Math.min(left, Math.max(0, w.available));
      if (take > 0) out[w.id] = take;
      left -= take;
    }
    return out;
  });
  const total = rows.reduce((s, w) => s + (Number(picked[w.id]) || 0), 0);
  const missing = Math.max(0, Math.round((remaining - total) * 1000) / 1000);
  const [alsoRequest, setAlsoRequest] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const over = total > remaining + 1e-9;

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const allocations = rows.filter((w) => Number(picked[w.id]) > 0).map((w) => ({ warehouseId: w.id, quantity: Number(picked[w.id]) }));
      if (allocations.length) await onReserve({ boqKey: line.key, allocations });
      if (alsoRequest && missing > 0) await onRequest({ boqKey: line.key, quantity: missing, note: note.trim() || undefined });
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save that."));
      setSaving(false);
    }
  };
  const nothing = total === 0 && !(alsoRequest && missing > 0);

  return (
    <Modal
      title={`Secure ${line.product.label}`}
      body={`${job.number} needs ${qty(line.needed)} ${unit}${line.reserved || line.issued ? ` — ${qty(line.issued + line.reserved)} already secured, ${qty(remaining)} to go` : ""}. Site: ${[job.siteParts?.suburb, job.siteParts?.state, job.siteParts?.postcode].filter(Boolean).join(" ") || "no address"}.`}
      className="document"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || over || nothing}>
            {saving ? "Saving…" : total > 0 && alsoRequest && missing > 0 ? "Take and request the rest" : total > 0 ? "Take from stock" : "Request from Inventory"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="table-wrap">
        <table className="table stack">
          <thead>
            <tr>
              <th>Warehouse (nearest first)</th>
              <th>Free</th>
              <th>Take for this job</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.id}>
                <td data-label="Warehouse">
                  <div className="row-title">
                    {w.rank}. {w.name} {w.rank === 1 ? <Badge tone="gold">Nearest</Badge> : null}
                  </div>
                  <div className="row-meta">{[[w.suburb, w.state, w.postcode].filter(Boolean).join(" "), w.nearness].filter(Boolean).join(" · ")}</div>
                </td>
                <td data-label="Free">{w.available > 0 ? `${qty(w.available)} ${unit}` : <span className="row-meta">None here</span>}</td>
                <td data-label="Reserve">
                  <NumberInput
                    value={picked[w.id] ?? ""}
                    min={0}
                    max={w.available}
                    step={1}
                    disabled={w.available <= 0}
                    placeholder="0"
                    onChange={(v) => setPicked({ ...picked, [w.id]: v })}
                  />
                </td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={3}>
                  <span className="row-meta">This business unit has no warehouses.</span>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p style={{ marginTop: 12 }}>
        Reserving <strong>{qty(total)}</strong> of {qty(remaining)} {unit}.
        {over ? <Badge tone="danger">more than the job needs</Badge> : null}
        {!over && missing > 0 ? <Badge tone="warning">{qty(missing)} {unit} not covered by stock</Badge> : null}
        {!over && missing === 0 && total > 0 ? <Badge tone="success">fully covered</Badge> : null}
      </p>
      {!over && missing > 0 ? (
        <div className="decision-card" style={{ marginTop: 8 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={alsoRequest} onChange={(e) => setAlsoRequest(e.target.checked)} />
            <span>
              Request the missing <strong>{qty(missing)} {unit}</strong> from Inventory — they will order it, and it goes straight to this job when it arrives.
            </span>
          </label>
          {alsoRequest ? (
            <Field label="Note for Inventory" hint="optional">
              <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. needed on site by the 14th" />
            </Field>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
