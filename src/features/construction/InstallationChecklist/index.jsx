// SWMS, labelling, commissioning sign-off: a tick list for one task.

import { Check, Circle } from "lucide-react";

export default function InstallationChecklist({ items, checked = {}, canEdit, onToggle }) {
  const done = items.filter((i) => checked[i.key]).length;
  return (
    <div>
      <p className="row-meta" style={{ marginBottom: 8 }}>
        {done} of {items.length} done
      </p>
      <div className="list-stack">
        {items.map((item) => {
          const on = Boolean(checked[item.key]);
          return (
            <label key={item.key} className="list-row" style={{ cursor: canEdit ? "pointer" : "default" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <input type="checkbox" className="sr-only" checked={on} disabled={!canEdit} onChange={() => onToggle(item.key, !on)} />
                <span className={`status-icon ${on ? "done" : "pending"}`}>{on ? <Check size={16} /> : <Circle size={16} />}</span>
                <span className="row-title">{item.label}</span>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
