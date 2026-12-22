// Day helpers for the construction tasks. Days are local "YYYY-MM-DD" strings.

export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The next `count` Monday-to-Friday days, starting tomorrow. */
export function nextWorkingDays(count) {
  const out = [];
  const d = new Date();
  while (out.length < count) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) out.push(new Date(d));
  }
  return out;
}

/** "Thu 7 Jan" (add { year: "numeric" } for the year). */
export const dayLabel = (iso, options = {}) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", ...options }).replace(",", "");
