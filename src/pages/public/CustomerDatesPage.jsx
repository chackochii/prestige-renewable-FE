// The customer's installation dates, at /customer-dates/:token - the link the
// office sent from Construction → Crew & dates. No sign-in: the token names the
// job. The office has already chosen the dates; the customer can only accept
// them, or reject them and say why. They answer once - to change an answer after
// that they call the office.

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import { dayLabel } from "@/features/construction/tasks/dates";
import { unitLogo } from "@/helpers/brand";
import { PART_LABEL } from "@/helpers/customerDates";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { getErrorMessage } from "@/services/api/client";
import { getPublicCustomerDates, submitPublicCustomerDates } from "@/services/api/constructionApi";

function DatesList({ days }) {
  return (
    <div style={{ display: "grid", gap: 8, margin: "12px 0" }}>
      {days.map((d) => (
        <div key={d.date} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
          <span className="row-title">{dayLabel(d.date, { year: "numeric" })}</span>
          <span className="row-meta">{PART_LABEL[d.part] ?? ""}</span>
        </div>
      ))}
    </div>
  );
}

export default function CustomerDatesPage() {
  const { token } = useParams();
  const [state, setState] = useState({ view: null, error: "" });
  const [choice, setChoice] = useState(""); // "accept" | "reject" | ""
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let alive = true;
    getPublicCustomerDates(token)
      .then((view) => {
        if (!alive) return;
        setState({ view, error: "" });
        setName(view.firstName);
      })
      .catch((err) => alive && setState({ view: null, error: getErrorMessage(err, "This page could not be opened.") }));
    return () => {
      alive = false;
    };
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setSendError("");
    setFieldErrors({});
    try {
      const view = await submitPublicCustomerDates(token, { offerId: state.view.offer.id, answer: choice, name, reason: choice === "reject" ? reason : undefined });
      setState({ view, error: "" });
    } catch (err) {
      setSendError(getErrorMessage(err, "Your answer could not be sent. Please try again."));
      setFieldErrors(Object.fromEntries((err?.response?.data?.errors ?? []).map((e) => [e.field, e.message])));
      // The dates may have changed since the page opened: show what is on offer now.
      if (err?.response?.status === 409) getPublicCustomerDates(token).then((view) => setState({ view, error: "" })).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const { view, error } = state;
  const canSend = Boolean(choice) && name.trim() && (choice === "accept" || reason.trim());

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }}>
      {error ? <Alert tone="warning">{error}</Alert> : null}
      {!view && !error ? <LoadingState label="Opening…" /> : null}
      {view ? (
        <div className="card card-pad">
          <img {...unitLogo(view.business)} className="unit-logo" style={{ height: 48, marginBottom: 16 }} />
          <h1 style={{ margin: "8px 0" }}>Your installation dates</h1>
          <p className="row-meta" style={{ marginBottom: 14 }}>
            {view.number}
            {view.site ? ` · ${view.site}` : ""}
          </p>

          {view.state === "booked" ? (
            <>
              <Alert tone="success">
                Your installation is booked for {dayLabel(view.booked.start, { year: "numeric" })}
                {view.booked.end !== view.booked.start ? ` to ${dayLabel(view.booked.end, { year: "numeric" })}` : ""}. Please call us if you need to change it.
              </Alert>
              {view.offer ? <DatesList days={view.offer.days} /> : null}
            </>
          ) : view.state === "closed" ? (
            <Alert tone="info">These dates can no longer be changed. Please call us.</Alert>
          ) : view.state === "none" ? (
            <Alert tone="info">There are no dates for you to look at just now. We will be in touch to arrange them.</Alert>
          ) : view.state === "accepted" ? (
            <>
              <Alert tone="success">
                Thank you{view.answer?.by ? `, ${view.answer.by}` : ""} - you accepted these dates{view.answer?.at ? ` on ${formatDate(view.answer.at)}` : ""}. We will confirm your booking with you shortly. Please call us if you need to change anything.
              </Alert>
              <DatesList days={view.offer.days} />
            </>
          ) : view.state === "rejected" ? (
            <>
              <Alert tone="info">Thank you for letting us know. You told us these dates do not suit you: “{view.answer?.reason}”. We will get in touch with new dates.</Alert>
              <p className="row-meta" style={{ marginTop: 12 }}>The dates we offered:</p>
              <DatesList days={view.offer.days} />
            </>
          ) : (
            <form onSubmit={submit}>
              <p>We would like to install your system on these dates:</p>
              <DatesList days={view.offer.days} />
              <p style={{ margin: "14px 0 8px" }}>Do these dates suit you?</p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
                <button type="button" aria-pressed={choice === "accept"} className={`btn ${choice === "accept" ? "btn-primary" : "btn-ghost"}`} onClick={() => setChoice("accept")}>
                  Yes, these dates are fine
                </button>
                <button type="button" aria-pressed={choice === "reject"} className={`btn ${choice === "reject" ? "btn-primary" : "btn-ghost"}`} onClick={() => setChoice("reject")}>
                  No, they do not suit me
                </button>
              </div>
              {choice === "reject" ? (
                <div className="field" style={{ marginBottom: 12 }}>
                  <label htmlFor="dates-reason">Please tell us why these dates do not suit you</label>
                  <textarea id="dates-reason" rows={4} value={reason} maxLength={1000} required onChange={(e) => setReason(e.target.value)} />
                  {fieldErrors.reason ? (
                    <p className="row-meta" role="alert">
                      {fieldErrors.reason}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {choice ? (
                <div className="field">
                  <label htmlFor="dates-name">Your name</label>
                  <input id="dates-name" value={name} maxLength={120} required autoComplete="name" onChange={(e) => setName(e.target.value)} />
                  {fieldErrors.name ? (
                    <p className="row-meta" role="alert">
                      {fieldErrors.name}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {sendError ? <Alert tone="danger">{sendError}</Alert> : null}
              <button type="submit" className="btn btn-primary" style={{ width: "100%", justifyContent: "center", marginTop: 14 }} disabled={busy || !canSend}>
                {busy ? "Sending…" : choice === "accept" ? "Accept these dates" : choice === "reject" ? "Send my reply" : "Choose Yes or No above"}
              </button>
              <p className="row-meta" style={{ marginTop: 10 }}>You can answer once here. To change your answer afterwards, please call us.</p>
            </form>
          )}
        </div>
      ) : null}
    </main>
  );
}
