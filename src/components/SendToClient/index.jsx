// Send a client a link from the office's own Gmail, email app or WhatsApp: the
// server records who it goes to and makes the link, then the chosen app opens
// with the message ready. Nothing is sent until you press send there.

import { useState } from "react";
import { Check, Copy, Mail, MessageCircle, Send } from "lucide-react";
import Alert from "@/components/Alert";
import Field from "@/components/Field";
import { openPendingWhatsApp, whatsappNumber, whatsappUrl } from "@/helpers/crewMessage";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { gmailComposeUrl, mailtoUrl, navigateTab, openMailApp, openPendingTab } from "@/helpers/proposals";
import { getErrorMessage } from "@/services/api/client";

const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/**
 * onSend({ via: "email" | "whatsapp", to }) records the send and resolves to the link.
 * onCopyLink (optional) resolves to the link already sent. messageFor(link) is the message text.
 */
export default function SendToClient({ defaultEmail = "", defaultPhone = "", sends = [], subject, messageFor, onSend, onCopyLink, canEdit = true, ready = true }) {
  const [form, setForm] = useState({ email: null, phone: null }); // null = still the default
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState(null);
  const [copied, setCopied] = useState(false);
  const email = form.email ?? defaultEmail ?? "";
  const phone = form.phone ?? defaultPhone ?? "";
  const emailOk = looksLikeEmail(email);
  const phoneOk = Boolean(whatsappNumber(phone));
  const enabled = canEdit && ready && !busy;

  const deliver = async (how) => {
    setBusy(true);
    setError("");
    setFallback(null);
    const opened = how === "whatsapp" ? openPendingWhatsApp() : how === "gmail" ? openPendingTab() : null; // a click may open a tab; one opened after the request would be blocked
    const to = (how === "whatsapp" ? phone : email).trim();
    try {
      const text = messageFor(await onSend({ via: how === "whatsapp" ? "whatsapp" : "email", to }));
      if (how === "email") {
        openMailApp(mailtoUrl({ to, subject, body: text }));
        return;
      }
      const href = how === "whatsapp" ? whatsappUrl(to, text) : gmailComposeUrl({ to, subject, body: text });
      if (!navigateTab(opened, href)) setFallback({ label: how === "whatsapp" ? "Open WhatsApp" : "Open Gmail", href });
    } catch (err) {
      opened?.close();
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    setError("");
    try {
      await navigator.clipboard.writeText(await onCopyLink());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setError(getErrorMessage(err, "The link could not be copied."));
    }
  };

  return (
    <div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {fallback ? (
        <Alert tone="info">
          Your browser blocked the new tab.{" "}
          <a className="btn btn-sm btn-ghost" href={fallback.href} target="_blank" rel="noreferrer">
            <Send size={14} /> {fallback.label}
          </a>
        </Alert>
      ) : null}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        <Field label="Client email">
          <input type="email" disabled={!canEdit} value={email} maxLength={254} placeholder="client@example.com" onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Client WhatsApp number" error={canEdit && phone.trim() && !phoneOk ? "Add the country code, e.g. +61 412 345 678 or +91 98765 43210" : ""}>
          <input type="tel" disabled={!canEdit} value={phone} maxLength={30} placeholder="0412 345 678" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
        <button type="button" className="btn btn-primary" disabled={!enabled || !emailOk} onClick={() => deliver("gmail")}>
          <Send size={14} /> Share in Gmail
        </button>
        <button type="button" className="btn btn-ghost" disabled={!enabled || !emailOk} onClick={() => deliver("email")}>
          <Mail size={14} /> Email app
        </button>
        <button type="button" className="btn btn-ghost" disabled={!enabled || !phoneOk} onClick={() => deliver("whatsapp")}>
          <MessageCircle size={14} /> WhatsApp
        </button>
        {onCopyLink ? (
          <button type="button" className="btn btn-ghost" disabled={busy || !canEdit} onClick={copyLink}>
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Link copied" : "Copy the link"}
          </button>
        ) : null}
      </div>
      {sends.length ? (
        <ul className="row-meta" style={{ marginTop: 10, paddingLeft: 18 }}>
          {sends.slice(-3).reverse().map((s) => (
            <li key={s.at}>
              {s.via === "email" ? "Email" : "WhatsApp"} to {s.to} on {formatDate(s.at, { withTime: true })}
              {s.by ? ` by ${s.by}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
