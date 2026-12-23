// The client's feedback form, at /feedback/:token - the link in the message the
// office sent from the Close stage. No sign-in: the token names the job.

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import FeedbackFields from "@/features/closeout/FeedbackFields";
import { EMPTY_FEEDBACK, feedbackAnswers, feedbackComplete } from "@/constants/feedback";
import { unitLogo } from "@/helpers/brand";
import { getErrorMessage } from "@/services/api/client";
import { getPublicFeedback, submitPublicFeedback } from "@/services/api/closeoutApi";

export default function FeedbackPage() {
  const { token } = useParams();
  const [state, setState] = useState({ view: null, error: "" });
  const [answers, setAnswers] = useState(EMPTY_FEEDBACK);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let alive = true;
    getPublicFeedback(token)
      .then((view) => alive && setState({ view, error: "" }))
      .catch((err) => alive && setState({ view: null, error: getErrorMessage(err, "This form could not be opened.") }));
    return () => {
      alive = false;
    };
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setSendError("");
    try {
      await submitPublicFeedback(token, feedbackAnswers(answers));
      setSent(true);
    } catch (err) {
      setSendError(getErrorMessage(err, "Your feedback could not be sent. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const { view, error } = state;
  const logo = view ? unitLogo(view.business) : null;
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }}>
      {error ? <Alert tone="warning">{error}</Alert> : null}
      {!view && !error ? <LoadingState label="Opening the form…" /> : null}
      {view ? (
        <div className="card card-pad">
          {logo ? <img src={logo} alt={view.business.name || ""} style={{ maxWidth: 200, maxHeight: 56, marginBottom: 16 }} /> : <strong>{view.business.name}</strong>}
          <h1 style={{ margin: "8px 0" }}>How did we do?</h1>
          {sent ? (
            <Alert tone="success">Thank you. Your feedback has been sent.</Alert>
          ) : !view.open ? (
            <Alert tone="info">Feedback for this job has already been received. Thank you.</Alert>
          ) : (
            <form onSubmit={submit}>
              <p className="sub">
                Hi {view.firstName || "there"}, tell us about job {view.number}
                {view.site ? ` at ${view.site}` : ""}. It takes about a minute.
              </p>
              <FeedbackFields value={answers} onChange={setAnswers} />
              {sendError ? <Alert tone="danger">{sendError}</Alert> : null}
              <button type="submit" className="btn btn-primary" style={{ marginTop: 16 }} disabled={busy || !feedbackComplete(answers)}>
                {busy ? "Sending…" : "Send feedback"}
              </button>
              {!feedbackComplete(answers) ? <p className="row-meta" style={{ marginTop: 6 }}>Choose the overall stars and whether you would recommend us.</p> : null}
            </form>
          )}
        </div>
      ) : null}
    </main>
  );
}
