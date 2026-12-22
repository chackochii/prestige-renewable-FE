// Construction → Pre-start: the job details, BOQ, tools checklist and SWMS in
// one form. The coordinator approves each part here, then sends the form to
// the crew on WhatsApp (after confirming they mean to). The message carries a
// link to the crew's own page (/crew-pre-start/<token>), where the crew read
// each part and approve it; their approvals come back here under Crew approval.
//
// The send and the link are the server's (job.sendPreStart / job.preStartLink):
// the server refuses to send until all four parts are approved, makes the
// link, and a new send cancels the old link.

import { useState } from "react";
import { Check, MessageCircle, RefreshCw } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { COMPANY } from "@/constants/proposalTerms";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { openPendingWhatsApp, whatsappNumber, whatsappUrl } from "@/helpers/crewMessage";
import { oppTitle } from "@/helpers/opportunity";
import { navigateTab } from "@/helpers/proposals";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";
import { useProcurementJob } from "@/hooks/useProcurementJob";
import TaskSection from "@/features/construction/TaskSection";

const PARTS = ["job_details", "boq_signoff", "tools", "swms"];
const HEADINGS = { job_details: "Job details", boq_signoff: "Bill of quantities", tools: "Tools to bring", swms: "SWMS" };

/** The lines of each of the four parts, for the WhatsApp message. */
function partLines({ opp, record, boq, toolItems }) {
  const tasks = record.tasks;
  const site = [opp.siteLine1, [opp.siteSuburb, opp.siteState, opp.sitePostcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const tools = tasks.tools?.checked || {};
  const swms = tasks.swms || {};
  return {
    job_details: [
      `Customer: ${oppTitle(opp)}`,
      `Site: ${site || "-"}`,
      opp.systemSummary ? `System: ${opp.systemSummary}` : null,
      record.installWindowStart ? `Install window: ${formatDate(record.installWindowStart)}${record.installWindowEnd ? ` to ${formatDate(record.installWindowEnd)}` : ""}` : null,
      tasks.job_details?.notes ? `Notes: ${tasks.job_details.notes}` : null,
    ].filter(Boolean),
    boq_signoff: [...(boq.length ? boq.map((l) => `${l.item}${l.brand ? ` (${l.brand})` : ""}: ${l.siteQty} ${l.unit || ""}`.trim()) : ["No lines"]), tasks.boq_signoff?.signedBy ? `Signed off by ${tasks.boq_signoff.signedBy}` : null].filter(Boolean),
    tools: toolItems.map((i) => `${tools[i.key] ? "[x]" : "[ ]"} ${i.label}`),
    swms: [
      "Read the SWMS and approve it.",
      swms.signedBy ? `Signed by ${swms.signedBy}${swms.signedOn ? ` on ${formatDate(swms.signedOn)}` : ""}` : null,
      swms.file ? `Signed copy: ${swms.file.name}` : null,
    ].filter(Boolean),
  };
}

const messageText = (opp, lines, link) =>
  [
    `Pre-start pack - ${opp.number} - ${oppTitle(opp)}`,
    ...PARTS.flatMap((k) => ["", HEADINGS[k].toUpperCase(), ...lines[k].map((l) => (k === "tools" ? l : `- ${l}`))]),
    "",
    "Please open your form, read each part and approve it:",
    link,
    "",
    COMPANY.name,
  ].join("\n");

const linkFor = (token) => `${window.location.origin}/crew-pre-start/${encodeURIComponent(token)}`;

export default function PreStartPack({ defs, opp, unit, record, update, canEdit, job }) {
  const { activeCrews } = useCrewCalendar();
  const procurement = useProcurementJob(opp?.id);
  const boq = procurement.job?.boq || [];
  const toolItems = defs.find((d) => d.key === "tools")?.items || [];
  const pack = record.tasks.prestart_pack || {};
  const crew = pack.crew?.parts || {};
  const [form, setForm] = useState({ crewId: "", crewName: null, phone: null }); // null = what the sent pack holds
  const [confirming, setConfirming] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState(""); // a WhatsApp link to click when the browser blocked the tab

  const crewName = form.crewName ?? pack.crewName ?? "";
  const phone = form.phone ?? pack.phone ?? "";
  const approved = defs.filter((d) => record.tasks[d.key]?.done).length;
  const allApproved = approved === defs.length;
  const crewApproved = PARTS.filter((k) => crew[k]).length;
  const lines = partLines({ opp, record, boq, toolItems });
  const canSend = canEdit && allApproved && whatsappNumber(phone).length >= 9 && !busy;

  const pick = (c) => setForm({ crewId: String(c.id), crewName: c.leadName || c.name, phone: c.whatsapp || "" });

  // Make (or fetch) the link, then open WhatsApp with the message.
  const open = async (call) => {
    setBusy(true);
    setError("");
    setFallback("");
    const tab = openPendingWhatsApp();
    try {
      const data = await call();
      const url = whatsappUrl(data.record?.tasks?.prestart_pack?.phone || phone, messageText(opp, lines, linkFor(data.linkToken)));
      if (!navigateTab(tab, url)) setFallback(url);
      setConfirming(false);
      setSure(false);
    } catch (err) {
      tab?.close();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const send = () => open(() => job.sendPreStart({ crewId: Number(form.crewId) || undefined, crewName, phone }));
  const again = () => open(() => job.preStartLink());

  return (
    <div className="card card-pad" style={{ background: "var(--surface-2)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>Crew pre-start form</h3>
        <Badge tone={allApproved ? "success" : "info"}>{approved} of {defs.length} approved</Badge>
      </div>
      <p className="sub">Approve each part here, then send the form to the crew on WhatsApp. The crew open their own form and approve each part again.</p>

      {defs.map((def, i) => (
        <TaskSection key={def.key} def={{ ...def, title: `${i + 1}. ${def.title}` }} opp={opp} unit={unit} record={record} update={update} canEdit={canEdit} showHeading confirm job={job} />
      ))}

      <section style={{ borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 20 }}>
        <h3 style={{ margin: 0 }}>Send to the crew</h3>
        <p className="sub">Goes on WhatsApp with every part and a link to their form. Sending a new one stops the earlier link working.</p>
        {!allApproved ? <Alert tone="info">Approve all four parts above before sending.</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {fallback ? (
          <Alert tone="info">
            Your browser blocked the WhatsApp tab.{" "}
            <a className="btn btn-sm btn-ghost" href={fallback} target="_blank" rel="noreferrer">
              <MessageCircle size={14} /> Open WhatsApp
            </a>
          </Alert>
        ) : null}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field label="Crew" hint="from the Control Centre">
            <select
              disabled={!canEdit}
              value={form.crewId}
              onChange={(e) => {
                const c = activeCrews.find((x) => String(x.id) === e.target.value);
                if (c) pick(c);
              }}
            >
              <option value="">Pick a crew to fill the details</option>
              {activeCrews.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Crew lead">
            <input disabled={!canEdit} value={crewName} maxLength={120} onChange={(e) => setForm({ ...form, crewName: e.target.value })} />
          </Field>
          <Field label="Crew mobile (WhatsApp)">
            <input type="tel" disabled={!canEdit} value={phone} maxLength={30} placeholder="0412 345 678" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          <button type="button" className="btn btn-primary" disabled={!canSend} onClick={() => setConfirming(true)}>
            <MessageCircle size={14} /> {pack.sentAt ? "Send a new link on WhatsApp" : "Send on WhatsApp"}
          </button>
          {pack.sentAt ? (
            <button type="button" className="btn btn-ghost" disabled={!canEdit || busy} onClick={again}>
              <MessageCircle size={14} /> Open WhatsApp again (same link)
            </button>
          ) : null}
        </div>
      </section>

      {pack.sentAt ? (
        <section style={{ borderTop: "1px solid var(--line)", paddingTop: 16, marginTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 style={{ margin: 0 }}>Crew approval</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge tone={crewApproved === PARTS.length ? "success" : "warning"}>{crewApproved} of {PARTS.length} approved by the crew</Badge>
              <button type="button" className="btn btn-ghost btn-sm" onClick={job.reload} disabled={job.status === "loading"}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>
          <p className="row-meta">Sent by {pack.sentBy || "-"} to {pack.crewName || "the crew"} ({pack.phone}) on {formatDate(pack.sentAt, { withTime: true })}.</p>
          {pack.submittedAt ? (
            <Alert tone="success">
              <Check size={14} /> The crew approved the whole pack on {formatDate(pack.submittedAt, { withTime: true })}. The job is ready to start.
            </Alert>
          ) : null}
          <div className="list-stack">
            {PARTS.map((k, i) => (
              <div key={k} className="list-row">
                <span className="row-title">{i + 1}. {HEADINGS[k]}</span>
                {crew[k] ? <span className="row-meta">Approved by {crew[k].by} · {formatDate(crew[k].at, { withTime: true })}</span> : <span className="row-meta">Waiting for the crew</span>}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {confirming ? (
        <Modal
          title="Send this to the crew?"
          body={`The pre-start form goes to ${crewName || "the crew"} on ${phone} by WhatsApp.${pack.sentAt ? " The earlier link stops working and the crew's approvals so far are cleared." : ""}`}
          confirmClose={false}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!sure || busy} onClick={send}>
                <MessageCircle size={14} /> {busy ? "Sending…" : "Send on WhatsApp"}
              </button>
            </>
          }
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>I confirm the job details, BOQ, tools checklist and SWMS are approved, and I am sending them to the crew.</span>
          </label>
        </Modal>
      ) : null}
    </div>
  );
}
