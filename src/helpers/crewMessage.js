// Small helpers for messages sent to a crew by WhatsApp or email.

/**
 * The number as wa.me wants it (country code first, digits only), or "" when
 * that cannot be known. The business is Australian, so 0412 345 678 gets +61;
 * any other number has to say its own country code (+91 98765 43210).
 * prestige-renewable-BE/utils/whatsapp.js follows the same rule.
 */
export const whatsappNumber = (phone) => {
  const text = String(phone ?? "").trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return "";
  const digits = text.replace(/\D/g, "");
  let full = "";
  if (text.startsWith("+")) full = digits;
  else if (digits.startsWith("00")) full = digits.slice(2);
  else if (digits.startsWith("0")) full = digits.length === 10 ? `61${digits.slice(1)}` : "";
  else if (digits.startsWith("61")) full = digits;
  else if (digits.length === 9 && digits.startsWith("4")) full = `61${digits}`;
  else if (digits.length >= 11) full = digits; // long enough to carry its country code
  return full.length >= 9 && full.length <= 15 ? full : "";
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
