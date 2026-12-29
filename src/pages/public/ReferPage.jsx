// The shared referral link (/refer?unit=SYD), no sign-in. Anyone with the
// link (usually a happy client) names the people they would like to refer:
// their own name and phone so the office knows who to thank, then one to
// three people and the tick that those people are happy to be contacted.
// Each person lands on the Referrals page as "New"; nobody is alerted.
// The link stops working while the unit's Referrals page is switched off.

import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import Field from "@/components/Field";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import ReferralPeopleFields from "@/features/referrals/ReferralPeopleFields";
import { unitLogo } from "@/helpers/brand";
import { EMPTY_LINK_FORM, EMPTY_LINK_PERSON, MAX_LINK_PEOPLE, linkFormPayload, linkPersonProblem, validateLinkForm } from "@/constants/referrals";
import { getReferralLinkInfo, submitReferralLink } from "@/services/api/publicReferralsApi";
import { getErrorMessage } from "@/services/api/client";

const freshForm = () => ({ ...EMPTY_LINK_FORM, people: [{ ...EMPTY_LINK_PERSON }] });

export default function ReferPage() {
  const [searchParams] = useSearchParams();
  // Set by the link, never by the visitor; the server checks it.
  const linkedUnit = (searchParams.get("unit") || "").trim().toUpperCase();
  const [link, setLink] = useState({ state: "loading", brand: null, message: "" }); // loading | open | closed
  useEffect(() => {
    let cancelled = false;
    getReferralLinkInfo(linkedUnit)
      .then((info) => !cancelled && setLink({ state: "open", brand: info?.brand ?? null, message: "" }))
      .catch((err) => !cancelled && setLink({ state: "closed", brand: null, message: getErrorMessage(err, "This referral link is not working right now.") }));
    return () => {
      cancelled = true;
    };
  }, [linkedUnit]);
  const brandUnit = { brand: link.brand, code: linkedUnit };

  const [form, setForm] = useState(freshForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null); // { received }

  const set = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setFieldErrors((e) => {
      const next = { ...e };
      Object.keys(patch).forEach((k) => delete next[k]);
      if (patch.people) Object.keys(next).filter((k) => k.startsWith("people")).forEach((k) => delete next[k]);
      return next;
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    const errors = validateLinkForm(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setError("");
    setSubmitting(true);
    try {
      setDone((await submitReferralLink(linkFormPayload(form, linkedUnit))) || {});
    } catch (err) {
      // Server-side field errors come back as [{ field, message }].
      if (Array.isArray(err?.errors) && err.errors.length) setFieldErrors(Object.fromEntries(err.errors.map((x) => [x.field, x.message])));
      setError(getErrorMessage(err, "We couldn't send your referral. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  // Someone referring again keeps their own details; only the people start over.
  const again = () => {
    setDone(null);
    setTried(false);
    setFieldErrors({});
    setForm((f) => ({ ...f, people: [{ ...EMPTY_LINK_PERSON }], consent: false, website: "" }));
  };

  const input = (key, props = {}) => (
    <input id={`ref-${key}`} value={form[key]} onChange={(ev) => set({ [key]: ev.target.value })} disabled={submitting} {...props} />
  );

  const logo = (
    <Link to="/" className="brand login-brand">
      <img {...unitLogo(brandUnit)} className="unit-logo" style={{ height: 44 }} />
    </Link>
  );

  return (
    <div className="login-wrap">
      <section className="login-art">
        <div>
          <Link to="/" className="brand" style={{ width: "fit-content" }}>
            <img {...unitLogo(brandUnit, { dark: true })} style={{ height: 72, boxShadow: "none" }} />
          </Link>
          <h2>Know someone who'd like solar?</h2>
          <p>
            Tell us who they are and we'll give them a call. We only contact people you say are happy to hear from us.
          </p>
        </div>
      </section>

      <section className="login-panel">
        {link.state === "loading" ? (
          <div className="login-card route-fade">
            <LoadingState label="Opening the referral form…" />
          </div>
        ) : link.state === "closed" ? (
          <div className="login-card route-fade">
            {logo}
            <h1>This link isn't working</h1>
            <Alert tone="warning" style={{ marginTop: 12 }}>
              {link.message}
            </Alert>
          </div>
        ) : done ? (
          <div className="login-card route-fade">
            {logo}
            <div style={{ color: "var(--brand)", marginBottom: 12 }}>
              <CheckCircle2 size={40} strokeWidth={1.6} />
            </div>
            <h1>Thank you!</h1>
            <p className="lede">
              We've got the {done.received === 1 ? "person" : "people"} you referred. Our team will be in touch with them soon.
            </p>
            <div style={{ marginTop: 24 }}>
              <button type="button" className="btn btn-ghost" onClick={again}>
                Refer someone else
              </button>
            </div>
          </div>
        ) : (
          <form className="login-card route-fade" onSubmit={submit} noValidate>
            {logo}
            <h1>Refer a friend</h1>
            <p className="lede">Your name and phone so we know who to thank, then the people you'd like to refer.</p>

            <div className="section">
              <h3>Your details</h3>
              <div className="form-grid">
                <Field className="span-2" label="Your full name" required error={fieldErrors.referrerName} htmlFor="ref-referrerName">
                  {input("referrerName", { autoComplete: "name", autoFocus: true, maxLength: 100, required: true })}
                </Field>
                <Field label="Your phone" required error={fieldErrors.referrerPhone} htmlFor="ref-referrerPhone">
                  {input("referrerPhone", { type: "tel", autoComplete: "tel", inputMode: "tel", maxLength: 30, required: true })}
                </Field>
                <Field label="Your email" hint="optional" error={fieldErrors.referrerEmail} htmlFor="ref-referrerEmail">
                  {input("referrerEmail", { type: "email", autoComplete: "email", inputMode: "email", maxLength: 254 })}
                </Field>
                <Field className="span-2" label="Are you already our customer?" hint="optional">
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {[
                      ["yes", "Yes"],
                      ["no", "No"],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`btn btn-sm ${form.referrerIsCustomer === key ? "btn-primary" : "btn-ghost"}`}
                        aria-pressed={form.referrerIsCustomer === key}
                        disabled={submitting}
                        onClick={() => set({ referrerIsCustomer: form.referrerIsCustomer === key ? "" : key })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>
            </div>

            <div className="section">
              <h3>People you'd like to refer</h3>
              {fieldErrors.people ? (
                <p className="row-meta" style={{ color: "var(--danger)", marginTop: 0 }}>
                  {fieldErrors.people}
                </p>
              ) : null}
              <ReferralPeopleFields
                people={form.people}
                onChange={(people) => set({ people })}
                consent={form.consent}
                onConsent={(consent) => set({ consent })}
                max={MAX_LINK_PEOPLE}
                emptyPerson={EMPTY_LINK_PERSON}
                problemOf={linkPersonProblem}
                errorOf={(i) => fieldErrors[`people.${i}`] || ""}
                showProblems={tried}
                consentError={fieldErrors.consent}
                disabled={submitting}
              />
            </div>

            {/* Honeypot: off-screen, not focusable, ignored by real visitors. */}
            <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
              <label htmlFor="ref-website">Website</label>
              <input id="ref-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(ev) => set({ website: ev.target.value })} />
            </div>

            {error ? <Alert tone="danger">{error}</Alert> : null}

            <button className="btn btn-primary" type="submit" disabled={submitting} style={{ width: "100%", justifyContent: "center", marginTop: 12 }}>
              {submitting ? "Sending…" : "Send referral"} <ArrowRight size={16} />
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
