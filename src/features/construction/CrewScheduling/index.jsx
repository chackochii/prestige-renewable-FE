// Internal/external crew + customer slot matching

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import { formatDate } from "@/helpers/dateTimeHelpers";

const blank = { type: "internal", name: "", date: "", note: "" };

export default function CrewScheduling({ crew, canEdit, windowStart, windowEnd, onChange }) {
  const [draft, setDraft] = useState(blank);
  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v }));
  const outside = (date) => date && ((windowStart && date < windowStart) || (windowEnd && date > windowEnd));
  const add = () => {
    onChange([...crew, { ...draft, id: `c${Date.now()}`, name: draft.name.trim() }].sort((a, b) => a.date.localeCompare(b.date)));
    setDraft(blank);
  };

  return (
    <div>
      {crew.length === 0 ? (
        <p className="lede">No crew booked yet.</p>
      ) : (
        <div className="list-stack" style={{ marginBottom: 12 }}>
          {crew.map((c) => (
            <div key={c.id} className="list-row" style={{ justifyContent: "space-between" }}>
              <div>
                <span className="row-title">{c.name}</span>{" "}
                <Badge tone={c.type === "internal" ? "info" : "neutral"}>{c.type === "internal" ? "Internal" : "External"}</Badge>
                {outside(c.date) ? (
                  <>
                    {" "}
                    <Badge tone="warning">Outside install window</Badge>
                  </>
                ) : null}
                <div className="row-meta">
                  {formatDate(c.date)}
                  {c.note ? ` · ${c.note}` : ""}
                </div>
              </div>
              {canEdit ? (
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${c.name}`} onClick={() => onChange(crew.filter((x) => x.id !== c.id))}>
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {canEdit ? (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Field label="Crew">
            <select value={draft.type} onChange={(e) => set("type", e.target.value)}>
              <option value="internal">Internal</option>
              <option value="external">External</option>
            </select>
          </Field>
          <Field label="Name or company">
            <input value={draft.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Date">
            <input type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Note">
            <input value={draft.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. customer home 8-12" />
          </Field>
          <button type="button" className="btn btn-primary" disabled={!draft.name.trim() || !draft.date} onClick={add}>
            <Plus size={14} /> Book
          </button>
        </div>
      ) : null}
    </div>
  );
}
