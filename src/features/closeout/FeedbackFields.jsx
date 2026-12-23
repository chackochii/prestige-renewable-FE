// The feedback questions, filled in by the client at their link or by the office for them.

import { useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";
import Field from "@/components/Field";
import { EMPTY_REFERRAL, MAX_REFERRALS, RECOMMEND_OPTIONS, STAR_QUESTIONS, referralProblem } from "@/constants/feedback";

function Stars({ label, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: "flex", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of 5 stars`}
          onClick={() => onChange(n)}
          style={{ background: "none", border: 0, padding: 6, cursor: "pointer", color: n <= value ? "var(--warning)" : "var(--muted)" }}
        >
          <Star size={26} fill={n <= value ? "currentColor" : "none"} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

// Anyone the client would like to refer, if they are happy to share it: up to three people.
function Referrals({ value, set }) {
  const people = value.referrals ?? [];
  const [touched, setTouched] = useState(false);
  // "No thanks" forgets anything already typed: it must not be sent, or shown, as shared.
  const choose = (willRefer) =>
    set({
      willRefer,
      ...(willRefer === "yes" && !people.length ? { referrals: [{ ...EMPTY_REFERRAL }] } : {}),
      ...(willRefer === "no" ? { referrals: [], referralConsent: false } : {}),
    });
  const change = (i, patch) => set({ referrals: people.map((p, at) => (at === i ? { ...p, ...patch } : p)) });
  return (
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line)" }}>
      <Field label="Do you know someone who might like solar?" hint="optional - only share if you are happy to">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            ["yes", "Yes, I can share their details"],
            ["no", "No thanks"],
          ].map(([key, label]) => (
            <button key={key} type="button" className={`btn btn-sm ${value.willRefer === key ? "btn-primary" : "btn-ghost"}`} aria-pressed={value.willRefer === key} onClick={() => choose(key)}>
              {label}
            </button>
          ))}
        </div>
      </Field>
      {value.willRefer === "yes" ? (
        <div>
          {people.map((person, i) => {
            const problem = touched ? referralProblem(person) : "";
            return (
              <div key={i} className="card card-pad" style={{ marginBottom: 10, background: "var(--surface-2)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong>Person {i + 1}</strong>
                  {people.length > 1 ? (
                    <button type="button" className="btn btn-sm btn-ghost" aria-label={`Remove person ${i + 1}`} onClick={() => set({ referrals: people.filter((_, at) => at !== i) })}>
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>
                <Field label="Name" required>
                  <input value={person.name} maxLength={120} onChange={(e) => change(i, { name: e.target.value })} onBlur={() => setTouched(true)} />
                </Field>
                <Field label="Mobile number">
                  <input type="tel" value={person.phone} maxLength={30} placeholder="0412 345 678" onChange={(e) => change(i, { phone: e.target.value })} onBlur={() => setTouched(true)} />
                </Field>
                <Field label="Email" hint="a mobile number or an email is needed">
                  <input type="email" value={person.email} maxLength={254} onChange={(e) => change(i, { email: e.target.value })} onBlur={() => setTouched(true)} />
                </Field>
                <Field label="Anything we should know?" hint="optional, e.g. best time to call">
                  <input value={person.note} maxLength={300} onChange={(e) => change(i, { note: e.target.value })} />
                </Field>
                {problem ? <p className="row-meta" style={{ color: "var(--danger)", margin: 0 }}>{problem}</p> : null}
              </div>
            );
          })}
          {people.length < MAX_REFERRALS ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => set({ referrals: [...people, { ...EMPTY_REFERRAL }] })}>
              <Plus size={14} /> Add another person
            </button>
          ) : null}
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 10 }}>
            <input type="checkbox" checked={Boolean(value.referralConsent)} onChange={(e) => set({ referralConsent: e.target.checked })} />
            <span>The people above are happy for us to contact them about solar.</span>
          </label>
        </div>
      ) : null}
    </div>
  );
}

export default function FeedbackFields({ value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div>
      {STAR_QUESTIONS.map((q) => (
        <Field key={q.key} label={q.label} required={q.required}>
          <Stars label={q.label} value={value[q.key] || 0} onChange={(n) => set({ [q.key]: n })} />
        </Field>
      ))}
      <Field label="Would you recommend us to a friend?" required>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {RECOMMEND_OPTIONS.map((o) => (
            <button key={o.value} type="button" className={`btn btn-sm ${value.recommend === o.value ? "btn-primary" : "btn-ghost"}`} aria-pressed={value.recommend === o.value} onClick={() => set({ recommend: o.value })}>
              {o.label}
            </button>
          ))}
        </div>
      </Field>
      <Field label="What went well, or what could be better?">
        <textarea rows={3} maxLength={2000} value={value.comments} onChange={(e) => set({ comments: e.target.value })} />
      </Field>
      <Field label="Is anything still not right?" hint="leave empty if all is well">
        <textarea rows={2} maxLength={2000} value={value.issues} onChange={(e) => set({ issues: e.target.value })} />
      </Field>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 8 }}>
        <input type="checkbox" checked={value.allowTestimonial} onChange={(e) => set({ allowTestimonial: e.target.checked })} />
        <span>You may quote these comments as a testimonial.</span>
      </label>
      <Referrals value={value} set={set} />
    </div>
  );
}
