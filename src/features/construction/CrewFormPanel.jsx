// Send to the crew, for three tabs of construction: Install & commission, Extra
// materials, and Warranty & handover. The coordinator picks the crew (or types
// their number and email), and the form goes out by WhatsApp or email with a
// link to the crew's own page (/crew-form/<token>), where they fill it in from
// the phone: dates, ticks and photos; the extras, photos and bills; or the
// serial numbers and the handover.
//
// The send is the server's (job.sendForm): it records who it went to, the
// number or address used and by which channel, and makes the link. The device
// then opens WhatsApp (wa.me), the email app (mailto) or Gmail with the message
// ready - the coordinator presses send there, since this app has no WhatsApp or
// mail account of its own. What the crew enter lands on the tasks below as they
// go, and Crew submitted shows when they finish.

import { useState } from "react";
import { Check, Copy, Mail, MessageCircle, RefreshCw, Send } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import Modal from "@/components/Modal";
import { PERMISSIONS } from "@/constants/permissions";
import { MAX_PHOTOS_PER_TASK, MIN_PHOTOS_PER_TASK } from "@/constants/constructionTasks";
import { COMPANY } from "@/constants/proposalTerms";
import { openPendingWhatsApp, whatsappNumber, whatsappUrl } from "@/helpers/crewMessage";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { oppTitle } from "@/helpers/opportunity";
import { gmailComposeUrl, mailtoUrl, navigateTab, openMailApp, openPendingTab } from "@/helpers/proposals";
import { useAuth } from "@/hooks/useAuth";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";

const FORM_KEY = { onsite: "crew_form_onsite", extras: "crew_form_extras", warranty: "crew_form_warranty" };
const REFRESH_MS = 20000; // while the crew are working, how often to look for what they have filled in
const VIA_LABEL = { whatsapp: "WhatsApp", email: "email", gmail: "Gmail" };

// What the crew are asked for on each task, in a line, for the message.
const TASK_PHOTOS = `${MIN_PHOTOS_PER_TASK} to ${MAX_PHOTOS_PER_TASK} photos`;
const ASKS = {
  installation: `the dates it started and finished, notes, ${TASK_PHOTOS}`,
  labelling: `tick the labels fitted, ${TASK_PHOTOS}`,
  commissioning: `tick the commissioning steps, ${TASK_PHOTOS}`,
  cleanup: `tick the clean-up, ${TASK_PHOTOS}`,
  extra_materials: `list the extras used, add photos of them (up to ${MAX_PHOTOS_PER_TASK}), upload the bills`,
  serials: "the serial number and warranty years of each product",
  handover: "who the warranty and documents were given to, and when",
};
// What each form asks of the crew, in a few words, for the panel's intro.
const INTRO = {
  onsite: "fill in the dates and ticks and upload the photos from their phone",
  extras: "list the extras they used and upload the photos and the bills",
  warranty: "enter the serial number and warranty years of each product, and the handover",
};
const WITH_CAMERA = ["onsite", "extras"]; // the forms that take photos

const linkFor = (token) => `${window.location.origin}/crew-form/${encodeURIComponent(token)}`;
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/** How far the crew have got on one task: what is filled in against what is asked for. */
function progressOf(def, task = {}, record) {
  const parts = [];
  if (def.key === "installation") parts.push(`dates ${task.startedOn && task.finishedOn ? "entered" : "not yet"}`);
  if (def.items) parts.push(`${def.items.filter((i) => task.checked?.[i.key]).length} of ${def.items.length} ticked`);
  if (def.key === "extra_materials") {
    if (task.none) return "no extras needed";
    parts.push(plural(record.variations.length, "extra"), plural((task.bills || []).length, "bill"));
  }
  if (def.key === "serials") {
    const rows = task.serials || [];
    parts.push(task.noSerials ? "none apply" : `${rows.filter((r) => r.serial?.trim()).length} of ${rows.length} serial numbers`);
  }
  if (def.key === "handover") parts.push(task.sentTo?.trim() ? `given to ${task.sentTo.trim()}` : "not filled in", task.docsSent ? "handed over" : "not yet handed over");
  if (def.photos || def.key === "extra_materials") parts.push(def.key === "extra_materials" ? plural((task.photos || []).length, "photo") : `${plural((task.photos || []).length, "photo")} (at least ${MIN_PHOTOS_PER_TASK})`);
  return parts.join(" · ");
}
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function CrewFormPanel({ tab, defs, opp, record, canEdit, job }) {
  const { hasPermission } = useAuth();
  const { activeCrews, editCrew } = useCrewCalendar();
  const state = record.tasks[FORM_KEY[tab.key]] || {};
  const crewDefs = defs.filter((d) => !["green_deal_photos", "share_docs"].includes(d.key)); // the office does these itself
  const [form, setForm] = useState({ crewId: "", crewName: null, phone: null, email: null }); // null = what the last send holds
  const [saveToCrew, setSaveToCrew] = useState(false);
  const [via, setVia] = useState(null); // "whatsapp" | "email" | "gmail" while confirming
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [fallback, setFallback] = useState(null); // { label, href } when the browser blocked the tab
  const [copied, setCopied] = useState(false);

  const crewName = form.crewName ?? state.crewName ?? "";
  const phone = form.phone ?? state.phone ?? "";
  const email = form.email ?? state.email ?? "";
  const crewId = form.crewId || (state.crewId ? String(state.crewId) : "");
  const crew = activeCrews.find((c) => String(c.id) === crewId);
  const waiting = Boolean(state.sentAt) && !state.submittedAt;
  const phoneOk = whatsappNumber(phone).length >= 9;
  const emailOk = looksLikeEmail(email);
  // The number or address typed here differs from what the Control Centre holds for this crew.
  const differs = Boolean(crew) && ((phone.trim() && phone.trim() !== (crew.whatsapp || "")) || (email.trim() && email.trim().toLowerCase() !== (crew.email || "").toLowerCase()));
  const canSaveToCrew = hasPermission(PERMISSIONS.ADMIN_UPDATE) && differs;

  // While the crew are working, look for what they have filled in (not while this tab is in the background).
  useAutoRefresh(job.refresh, { intervalMs: REFRESH_MS, enabled: waiting });

  const pick = (c) => {
    setForm({ crewId: String(c.id), crewName: c.leadName || c.name, phone: c.whatsapp || "", email: c.email || "" });
    setSaveToCrew(false);
  };

  const subject = `${tab.title} - ${opp.number} - ${oppTitle(opp)}`;
  const messageFor = (link) =>
    [
      subject,
      "",
      `Hi ${crewName || "there"}, please open your form for this job and fill it in from your phone:`,
      ...crewDefs.map((d) => `- ${d.title}: ${ASKS[d.key] || d.description}`),
      "",
      `${WITH_CAMERA.includes(tab.key) ? "You can take the photos straight from your camera. " : ""}Press Submit when everything is done.`,
      link,
      "",
      COMPANY.name,
    ].join("\n");

  // Records the send on the job, then opens the chosen app with the message ready.
  const deliver = async (how) => {
    setBusy(true);
    setError("");
    setNotice("");
    setFallback(null);
    const opened = how === "whatsapp" ? openPendingWhatsApp() : how === "gmail" ? openPendingTab() : null; // a click may open a tab; one opened after the request would be blocked
    try {
      const data = await job.sendForm(tab.key, { via: how === "whatsapp" ? "whatsapp" : "email", crewId: crew?.id, crewName, phone: phone.trim(), email: email.trim() });
      const text = messageFor(linkFor(data.linkToken));
      if (how === "whatsapp") {
        const href = whatsappUrl(phone, text);
        if (!navigateTab(opened, href)) setFallback({ label: "Open WhatsApp", href });
      } else if (how === "gmail") {
        const href = gmailComposeUrl({ to: email.trim(), subject, body: text });
        if (!navigateTab(opened, href)) setFallback({ label: "Open Gmail", href });
      } else {
        openMailApp(mailtoUrl({ to: email.trim(), subject, body: text }));
      }
      if (saveToCrew && canSaveToCrew && crew) {
        try {
          await editCrew(crew.id, { whatsapp: phone.trim(), email: email.trim() });
          setNotice(`${crew.name}'s saved number and email in the Control Centre are updated.`);
        } catch (err) {
          setNotice(`Sent, but ${crew.name}'s saved details could not be updated: ${err.message}`);
        }
      }
      setSaveToCrew(false);
      setVia(null);
      setSure(false);
    } catch (err) {
      opened?.close();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    setError("");
    try {
      const data = await job.formLink(tab.key);
      await navigator.clipboard.writeText(linkFor(data.linkToken));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setError(err.message || "The link could not be copied.");
    }
  };

  const ready = canEdit && !busy;
  const sends = (state.sends || []).slice(-3).reverse();

  return (
    <section className="card card-pad" style={{ background: "var(--surface-2)", marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontWeight: 600, fontSize: "calc(15px * var(--text-scale))" }}>Send this to the crew</h3>
        {state.submittedAt ? <Badge tone="success">Crew submitted</Badge> : state.sentAt ? <Badge tone="warning">Waiting for the crew</Badge> : <Badge tone="neutral">Not sent</Badge>}
      </div>
      <p className="sub">The crew get their own form for {tab.label.toLowerCase()}: they {INTRO[tab.key]}, then submit it. What they enter appears in the tasks below.</p>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      {fallback ? (
        <Alert tone="info">
          Your browser blocked the new tab.{" "}
          <a className="btn btn-sm btn-ghost" href={fallback.href} target="_blank" rel="noreferrer">
            <Send size={14} /> {fallback.label}
          </a>
        </Alert>
      ) : null}

      <div className="crew-fields">
        <Field label="Crew" hint="from the Control Centre">
          <select
            disabled={!canEdit}
            value={crew ? crewId : ""}
            onChange={(e) => {
              const c = activeCrews.find((x) => String(x.id) === e.target.value);
              if (c) pick(c);
              else setForm({ ...form, crewId: "" });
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
        <Field label="Crew WhatsApp number" hint={crew?.whatsapp ? `saved: ${crew.whatsapp}` : "the number the form is sent to"}>
          <input type="tel" disabled={!canEdit} value={phone} maxLength={30} placeholder="0412 345 678" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Crew email" hint={crew?.email ? `saved: ${crew.email}` : undefined}>
          <input type="email" disabled={!canEdit} value={email} maxLength={200} placeholder="crew@example.com" onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
      </div>
      {canSaveToCrew ? (
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
          <input type="checkbox" checked={saveToCrew} onChange={(e) => setSaveToCrew(e.target.checked)} />
          <span className="row-meta">Also save this number and email on {crew.name} in the Control Centre</span>
        </label>
      ) : null}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button type="button" className="btn btn-primary" disabled={!ready || !phoneOk} onClick={() => setVia("whatsapp")}>
          <MessageCircle size={14} /> Send by WhatsApp
        </button>
        <button type="button" className="btn btn-primary" disabled={!ready || !emailOk} onClick={() => setVia("email")}>
          <Mail size={14} /> Send by email
        </button>
        <button type="button" className="btn btn-ghost" disabled={!ready || !emailOk} onClick={() => setVia("gmail")}>
          <Send size={14} /> Open in Gmail
        </button>
        {state.sentAt ? (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={copyLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Link copied" : "Copy the link"}
          </button>
        ) : null}
      </div>
      {!phoneOk && phone.trim() ? <p className="row-meta" style={{ marginTop: 6 }}>That number does not look like a mobile number.</p> : null}
      {!emailOk && email.trim() ? <p className="row-meta" style={{ marginTop: 6 }}>That email address does not look right.</p> : null}

      {state.sentAt ? (
        <div style={{ borderTop: "1px solid var(--line)", marginTop: 16, paddingTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong>What the crew have done</strong>
            <button type="button" className="btn btn-ghost btn-sm" onClick={job.refresh} disabled={job.status === "loading"}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
          {state.submittedAt ? (
            <Alert tone="success" style={{ marginTop: 8 }}>
              <Check size={14} /> Submitted by {state.submittedBy || "the crew"} on {formatDate(state.submittedAt, { withTime: true })}. Check what they entered in the tasks below, then mark each one complete.
            </Alert>
          ) : (
            <p className="row-meta" style={{ marginTop: 6 }}>Waiting for the crew to submit. This page checks for their changes every few seconds.</p>
          )}
          <div className="list-stack" style={{ marginTop: 8 }}>
            {crewDefs.map((d) => (
              <div key={d.key} className="list-row">
                <span className="row-title">{d.title}</span>
                <span className="row-meta">{record.tasks[d.key]?.done ? "Completed" : progressOf(d, record.tasks[d.key], record)}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <div className="row-meta">Sent</div>
            {sends.map((s, i) => (
              <div key={`${s.at}-${i}`} className="row-meta">
                {formatDate(s.at, { withTime: true })} · by {s.by || "-"} · {s.via === "email" ? "email" : "WhatsApp"} to {s.crewName || "the crew"} ({s.to})
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {via ? (
        <Modal
          title="Send this to the crew?"
          body={
            via === "whatsapp"
              ? `The ${tab.label.toLowerCase()} form goes to ${crewName || "the crew"} on WhatsApp number ${phone}. WhatsApp opens with the message ready - press send there.`
              : `The ${tab.label.toLowerCase()} form goes to ${crewName || "the crew"} at ${email}. ${via === "gmail" ? "Gmail" : "Your email app"} opens with the message ready - press send there.`
          }
          confirmClose={false}
          onClose={() => setVia(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setVia(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!sure || busy} onClick={() => deliver(via)}>
                {via === "whatsapp" ? <MessageCircle size={14} /> : <Mail size={14} />} {busy ? "Sending…" : `Open ${VIA_LABEL[via]}`}
              </button>
            </>
          }
        >
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {state.submittedAt ? <Alert tone="warning">The crew have already submitted this form. Sending again opens it up for them to change.</Alert> : null}
          {state.sentAt && (state.phone || "").replace(/\D/g, "") !== phone.replace(/\D/g, "") ? <Alert tone="warning">This is a different number from the last send. The link sent before stops working.</Alert> : null}
          <label style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>I confirm I am sending this form to the crew.</span>
          </label>
        </Modal>
      ) : null}
    </section>
  );
}
