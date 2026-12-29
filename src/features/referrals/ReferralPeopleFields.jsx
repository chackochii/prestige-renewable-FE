// The people someone would like to refer: one card per person (name, mobile,
// email, a note), add and remove, and the tick that they are happy to be
// contacted. Used by the Close-stage feedback form and the shared referral
// link (/refer), which each bring their own rules for a person.

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Field from "@/components/Field";

/**
 * people / onChange(people): the list; consent / onConsent(bool): the tick.
 * problemOf(person) → "" or what is wrong; shown once a field has been left, or for every
 * person when showProblems is set (after a send was tried). errorOf(i): a server message for person i.
 */
export default function ReferralPeopleFields({
  people,
  onChange,
  consent,
  onConsent,
  max,
  emptyPerson,
  problemOf,
  errorOf = () => "",
  showProblems = false,
  consentError = "",
  disabled = false,
}) {
  const [touched, setTouched] = useState(false);
  const change = (i, patch) => onChange(people.map((p, at) => (at === i ? { ...p, ...patch } : p)));
  return (
    <div>
      {people.map((person, i) => {
        const problem = (touched || showProblems ? problemOf(person) : "") || errorOf(i);
        return (
          <div key={i} className="card card-pad" style={{ marginBottom: 10, background: "var(--surface-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong>Person {i + 1}</strong>
              {people.length > 1 ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  aria-label={`Remove person ${i + 1}`}
                  disabled={disabled}
                  onClick={() => onChange(people.filter((_, at) => at !== i))}
                >
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
            <Field label="Name" required>
              <input value={person.name} maxLength={120} disabled={disabled} onChange={(e) => change(i, { name: e.target.value })} onBlur={() => setTouched(true)} />
            </Field>
            <Field label="Mobile number">
              <input
                type="tel"
                value={person.phone}
                maxLength={30}
                placeholder="0412 345 678"
                disabled={disabled}
                onChange={(e) => change(i, { phone: e.target.value })}
                onBlur={() => setTouched(true)}
              />
            </Field>
            <Field label="Email" hint="a mobile number or an email is needed">
              <input type="email" value={person.email} maxLength={254} disabled={disabled} onChange={(e) => change(i, { email: e.target.value })} onBlur={() => setTouched(true)} />
            </Field>
            <Field label="Anything we should know?" hint="optional, e.g. best time to call">
              <input value={person.note} maxLength={300} disabled={disabled} onChange={(e) => change(i, { note: e.target.value })} />
            </Field>
            {problem ? (
              <p className="row-meta" style={{ color: "var(--danger)", margin: 0 }}>
                {problem}
              </p>
            ) : null}
          </div>
        );
      })}
      {people.length < max ? (
        <button type="button" className="btn btn-sm btn-ghost" disabled={disabled} onClick={() => onChange([...people, { ...emptyPerson }])}>
          <Plus size={14} /> Add another person
        </button>
      ) : null}
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 10 }}>
        <input type="checkbox" checked={Boolean(consent)} disabled={disabled} onChange={(e) => onConsent(e.target.checked)} />
        <span>The people above are happy for us to contact them about solar.</span>
      </label>
      {consentError ? (
        <p className="row-meta" style={{ color: "var(--danger)", margin: "4px 0 0" }}>
          {consentError}
        </p>
      ) : null}
    </div>
  );
}
