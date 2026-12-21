// Small helpers for messages sent to a crew by WhatsApp or email.

/** An Australian mobile like 0412 345 678 → 61412345678, as wa.me wants it. */
export const whatsappNumber = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("0") ? `61${digits.slice(1)}` : digits;
};

export const whatsappUrl = (phone, text) => `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;

/**
 * A blank tab opened straight from a click, to be pointed at WhatsApp once the
 * server has answered (a tab opened after waiting on a request is blocked as a
 * popup). Null when the browser refused anyway - show a plain link then.
 */
export function openPendingWhatsApp() {
  const tab = window.open("", "_blank");
  if (!tab) return null;
  try {
    tab.document.title = "Opening WhatsApp…";
    tab.document.body.innerHTML = '<p style="font:15px system-ui,sans-serif;padding:24px">Opening WhatsApp…</p>';
  } catch {
    // A tab we cannot write to still navigates fine.
  }
  return tab;
}
