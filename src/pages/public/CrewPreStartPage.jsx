// The crew's pre-start form at /crew-pre-start/:token - the link in the
// WhatsApp message the office sent. No sign-in: the token names this one job's
// pack. The crew read the four parts (job details, bill of quantities, tools,
// SWMS) and approve each one with their name; each part is approved once, and
// when all four are the office is told.

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, CheckCircle2, ExternalLink, HardHat } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import { unitLogo } from "@/helpers/brand";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { getErrorMessage } from "@/services/api/client";
import { approvePreStartPart, fetchPublicPreStartSwms, getPublicPreStart } from "@/services/api/constructionApi";

const PARTS = ["job_details", "boq_signoff", "tools", "swms"];

function JobDetails({ view }) {
  const { part } = view;
  const window_ = view.installWindow;
  return (
    <dl style={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: "6px 16px", margin: 0 }}>
      <dt className="row-meta">Customer</dt>
      <dd style={{ margin: 0 }}>{view.customer || "-"}</dd>
      <dt className="row-meta">Site</dt>
      <dd style={{ margin: 0 }}>{view.site || "-"}</dd>
      {view.system ? (
        <>
          <dt className="row-meta">System</dt>
          <dd style={{ margin: 0 }}>{view.system}</dd>
        </>
      ) : null}
      {window_ ? (
        <>
          <dt className="row-meta">Install window</dt>
          <dd style={{ margin: 0 }}>
            {formatDate(window_.start)}
            {window_.end && window_.end !== window_.start ? ` to ${formatDate(window_.end)}` : ""}
          </dd>
        </>
      ) : null}
      {part.notes ? (
        <>
          <dt className="row-meta">Notes</dt>
          <dd style={{ margin: 0, whiteSpace: "pre-wrap" }}>{part.notes}</dd>
        </>
      ) : null}
    </dl>
  );
}

function Boq({ part }) {
  return (
    <>
      {part.lines.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Brand</th>
                <th style={{ textAlign: "right" }}>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {part.lines.map((l, i) => (
                <tr key={i}>
                  <td>{l.item}</td>
                  <td>{l.brand || "-"}</td>
                  <td style={{ textAlign: "right" }}>
                    {l.quantity} {l.unit || ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="row-meta">No lines on the bill of quantities.</p>
      )}
      {part.signedBy ? <p className="row-meta">Signed off by {part.signedBy}{part.signedOn ? ` on ${formatDate(part.signedOn)}` : ""}.</p> : null}
    </>
  );
}

function Tools({ part }) {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {part.items.map((i) => (
        <li key={i.label} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0" }}>
          {i.ticked ? <Check size={14} /> : <span style={{ width: 14, display: "inline-block" }} />}
          <span>{i.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Swms({ part, fileUrl }) {
  return (
    <>
      <ul style={{ margin: "0 0 8px", paddingLeft: 18 }}>
        <li>{part.hazards ? "Hazards for this site have been identified." : "Hazards for this site have not been recorded."}</li>
        <li>{part.read ? "The SWMS has been read through by the office." : "The SWMS is yet to be read through."}</li>
        {part.signedBy ? (
          <li>
            Signed by {part.signedBy}
            {part.signedOn ? ` on ${formatDate(part.signedOn)}` : ""}
          </li>
        ) : null}
      </ul>
      {part.file ? (
        fileUrl ? (
          <a className="btn btn-ghost btn-sm" href={fileUrl} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Open the signed SWMS ({part.file.name})
          </a>
        ) : (
          <span className="row-meta">Preparing the signed SWMS…</span>
        )
      ) : null}
    </>
  );
}

export default function CrewPreStartPage() {
  const { token } = useParams();
  const [view, setView] = useState(null);
  const [fileUrl, setFileUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getPublicPreStart(token)
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setName((n) => n || data.crewName || "");
      })
      .catch((err) => !cancelled && setLoadError(getErrorMessage(err, "This form could not be loaded.")));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const hasFile = Boolean(view?.parts?.swms?.file);
  useEffect(() => {
    if (!hasFile) return undefined;
    let cancelled = false;
    let created = "";
    fetchPublicPreStartSwms(token)
      .then((blob) => {
        created = URL.createObjectURL(blob);
        if (cancelled) URL.revokeObjectURL(created);
        else setFileUrl(created);
      })
      .catch(() => {}); // the form still works; the link just does not appear
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [token, hasFile]);

  useEffect(() => {
    document.title = view ? `Pre-start ${view.number} - ${view.business?.name ?? ""}` : "Pre-start form";
  }, [view]);

  const approve = async (part) => {
    if (!name.trim()) return setError("Please enter your name first.");
    setBusy(part);
    setError("");
    try {
      setView(await approvePreStartPart(token, { part, name: name.trim() }));
    } catch (err) {
      setError(getErrorMessage(err, "That could not be sent. Please try again."));
      getPublicPreStart(token).then(setView).catch(() => {}); // show what the office now holds
    } finally {
      setBusy("");
    }
  };

  const approvals = view?.approvals || {};
  const count = PARTS.filter((k) => approvals[k]).length;

  return (
    <div className="proposal-public">
      <header className="proposal-public-head">
        <div className="proposal-public-inner">
          <img {...unitLogo(view?.business)} className="unit-logo" style={{ height: 48 }} />
        </div>
      </header>

      <main className="proposal-public-inner proposal-public-main">
        {loadError ? (
          <Alert tone="danger">{loadError} If this link is old, ask the office to send you a new one.</Alert>
        ) : !view ? (
          <LoadingState label="Loading your pre-start form…" />
        ) : (
          <>
            <section className="proposal-public-card">
              <div className="proposal-public-title">
                <HardHat size={20} />
                <div>
                  <h1>Pre-start form {view.number}</h1>
                  <div className="row-meta">
                    From {view.business?.name || "the office"}
                    {view.sentBy ? ` · sent by ${view.sentBy}` : ""}
                    {view.sentAt ? ` on ${formatDate(view.sentAt)}` : ""}
                  </div>
                </div>
              </div>
              {view.state === "submitted" ? (
                <Alert tone="success">
                  <CheckCircle2 size={16} style={{ verticalAlign: "-3px" }} /> <strong>All four parts approved</strong>
                  {view.submittedAt ? ` on ${formatDate(view.submittedAt, { withTime: true })}` : ""}. Thank you - {view.business?.name || "the office"} has been told.
                </Alert>
              ) : (
                <p className="lede" style={{ marginBottom: 14 }}>Read each part below and approve it with your name. You approve each part once. {count} of 4 approved so far.</p>
              )}
              {view.state !== "submitted" ? (
                <Field label="Your name" required htmlFor="crew-name">
                  <input id="crew-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </Field>
              ) : null}
              {error ? (
                <Alert tone="danger" style={{ marginTop: 12 }}>
                  {error}
                </Alert>
              ) : null}
            </section>

            {PARTS.map((key, i) => {
              const part = view.parts[key];
              const done = approvals[key];
              return (
                <section key={key} className="proposal-public-card">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 style={{ margin: 0 }}>
                      {i + 1}. {part.label}
                    </h2>
                    <Badge tone={done ? "success" : "neutral"}>{done ? "Approved" : "To approve"}</Badge>
                  </div>
                  <div style={{ margin: "12px 0" }}>
                    {key === "job_details" ? <JobDetails view={{ ...view, part }} /> : null}
                    {key === "boq_signoff" ? <Boq part={part} /> : null}
                    {key === "tools" ? <Tools part={part} /> : null}
                    {key === "swms" ? <Swms part={part} fileUrl={fileUrl} /> : null}
                  </div>
                  {done ? (
                    <span className="row-meta">
                      Approved by {done.by} on {formatDate(done.at, { withTime: true })}
                    </span>
                  ) : (
                    <button type="button" className="btn btn-primary" disabled={Boolean(busy) || view.state === "submitted"} onClick={() => approve(key)}>
                      <Check size={14} /> {busy === key ? "Sending…" : "I approve this"}
                    </button>
                  )}
                </section>
              );
            })}
          </>
        )}
      </main>
    </div>
  );
}
