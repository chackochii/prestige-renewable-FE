// The feedback questions, filled in by the client at their link or by the office for them.

import { Star } from "lucide-react";
import Field from "@/components/Field";
import ReferralPeopleFields from "@/features/referrals/ReferralPeopleFields";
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
  // "No thanks" forgets anything already typed: it must not be sent, or shown, as shared.
  const choose = (willRefer) =>
    set({
      willRefer,
      ...(willRefer === "yes" && !people.length ? { referrals: [{ ...EMPTY_REFERRAL }] } : {}),
      ...(willRefer === "no" ? { referrals: [], referralConsent: false } : {}),
    });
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
        <ReferralPeopleFields
          people={people}
          onChange={(referrals) => set({ referrals })}
          consent={value.referralConsent}
          onConsent={(referralConsent) => set({ referralConsent })}
          max={MAX_REFERRALS}
          emptyPerson={EMPTY_REFERRAL}
          problemOf={referralProblem}
        />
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
