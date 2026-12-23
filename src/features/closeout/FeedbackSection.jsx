// Close → Customer feedback: send the client the form, see what came back, or
// fill it in for them after a phone call. The job cannot be finished without it.

import { useState } from "react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import SendToClient from "@/components/SendToClient";
import FeedbackFields from "@/features/closeout/FeedbackFields";
import { COMPANY } from "@/constants/proposalTerms";
import { EMPTY_FEEDBACK, RECOMMEND_OPTIONS, STAR_QUESTIONS, feedbackAnswers, feedbackComplete } from "@/constants/feedback";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { getErrorMessage } from "@/services/api/client";
import { getFeedbackLink, recordFeedback, sendFeedbackForm } from "@/services/api/closeoutApi";

const linkFor = (token) => `${window.location.origin}/feedback/${encodeURIComponent(token)}`;

function Answers({ response, timeZone }) {
  const recommend = RECOMMEND_OPTIONS.find((o) => o.value === response.recommend)?.label;
  return (
    <div>
      {response.declined ? (
        <p>The client gave no feedback: {response.comments}</p>
      ) : (
        <>
          {STAR_QUESTIONS.map((q) =>
            response[q.key] ? (
              <div key={q.key} className="list-row">
                <div className="row-title">{q.label}</div>
                <div className="row-meta">{response[q.key]} of 5 stars</div>
              </div>
            ) : null,
          )}
          <div className="list-row">
            <div className="row-title">Would recommend us</div>
            <div className="row-meta">{recommend}</div>
          </div>
          {response.comments ? <p style={{ marginTop: 10, whiteSpace: "pre-wrap" }}>“{response.comments}”</p> : null}
          {response.issues ? (
            <Alert tone="warning">
              <strong>Still not right:</strong> {response.issues}
            </Alert>
          ) : null}
          <p className="row-meta">{response.allowTestimonial ? "May be quoted as a testimonial." : "Not to be quoted."}</p>
          {response.willRefer !== "no" && response.referrals?.length ? (
            <div style={{ marginTop: 10 }}>
              <strong>Referrals shared ({response.referrals.length})</strong>
              <div className="list-stack" style={{ marginTop: 6 }}>
                {response.referrals.map((person, i) => (
                  <div className="list-row" key={i} style={{ alignItems: "flex-start" }}>
                    <span className="row-lines">
                      <span className="row-title">{person.name}</span>
                      <span className="row-meta">{[person.phone, person.email].filter(Boolean).join(" · ")}</span>
                      {person.note ? <span className="row-meta">{person.note}</span> : null}
                    </span>
                  </div>
                ))}
              </div>
              <p className="row-meta">The client says these people are happy to be contacted.</p>
            </div>
          ) : response.willRefer === "no" ? (
            <p className="row-meta">No referrals shared.</p>
          ) : null}
        </>
      )}
      <p className="row-meta">
        {response.source === "staff" ? `Recorded${response.by ? ` by ${response.by}` : ""}` : "Sent in by the client"} on {formatDate(response.at, { timeZone })}
      </p>
    </div>
  );
}

/** feedback: { sentAt, sentTo, via, sends, response }. onSaved(checklist) after recording; onSent() after a send. */
export default function FeedbackSection({ opp, unit, feedback, canWork, onSaved, onSent }) {
  const [form, setForm] = useState(null); // the office's own answers, while filling in
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const response = feedback?.response;
  const business = unit?.name || COMPANY.name;

  const messageFor = (link) =>
    [`Hi ${opp.customerFirstName || "there"},`, "", `Your installation (${opp.number}) is nearly wrapped up. Could you take a minute to tell us how we did?`, link, "", "Kind regards,", business].join("\n");

  const send = async (body) => {
    const { linkToken } = await sendFeedbackForm(opp.id, body);
    onSent();
    return linkFor(linkToken);
  };

  const fill = () => setForm({ ...EMPTY_FEEDBACK, declined: false, ...response });

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      onSaved(await recordFeedback(opp.id, form.declined ? { declined: true, comments: form.comments } : { ...feedbackAnswers(form), declined: false }));
      setForm(null);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const complete = form ? (form.declined ? Boolean(form.comments.trim()) : feedbackComplete(form)) : false;

  return (
    <section style={{ marginTop: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h3>Customer feedback</h3>
        {response ? <Badge tone="success">Received</Badge> : feedback?.sentAt ? <Badge tone="warning">Waiting for the client</Badge> : <Badge tone="neutral">Not sent</Badge>}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {form ? (
        <div style={{ marginTop: 10 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
            <input type="checkbox" checked={form.declined} onChange={(e) => setForm({ ...form, declined: e.target.checked })} />
            <span>The client did not give any feedback</span>
          </label>
          {form.declined ? (
            <Field label="Why not" required>
              <textarea rows={2} maxLength={2000} value={form.comments} placeholder="e.g. Called twice, preferred not to" onChange={(e) => setForm({ ...form, comments: e.target.value })} />
            </Field>
          ) : (
            <FeedbackFields value={form} onChange={setForm} />
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={busy || !complete} onClick={save}>
              {busy ? "Saving…" : "Save feedback"}
            </button>
          </div>
        </div>
      ) : response ? (
        <div style={{ marginTop: 10 }}>
          <Answers response={response} timeZone={unit?.timezone} />
          {canWork && response.source === "staff" ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={fill}>
              Change
            </button>
          ) : null}
        </div>
      ) : canWork ? (
        <>
          <p className="sub">Send the client a short form, or fill it in for them after a phone call.</p>
          <SendToClient
            defaultEmail={(feedback?.via === "email" ? feedback.sentTo : opp.customerEmail) ?? ""}
            defaultPhone={(feedback?.via === "whatsapp" ? feedback.sentTo : opp.customerPhone) ?? ""}
            sends={feedback?.sends}
            subject={`How did we do? - ${opp.number}`}
            messageFor={messageFor}
            onSend={send}
            onCopyLink={feedback?.sentAt ? async () => linkFor((await getFeedbackLink(opp.id)).linkToken) : undefined}
          />
          <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 12 }} onClick={fill}>
            Fill in for the client
          </button>
        </>
      ) : (
        <p className="row-meta">Nothing received yet.</p>
      )}
    </section>
  );
}
