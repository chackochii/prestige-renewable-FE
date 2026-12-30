// Task 2: offer the customer the install dates. The office books the crew on the
// dates it wants (the days are held on the crew calendar from that moment), then
// sends the customer a link. The customer can only accept the dates, or reject
// them and say why - they do not pick their own. A rejection frees the days
// again and shows the reason here; an acceptance waits for the office to lock the
// crew in (the next step). If the customer answers by phone, the office writes
// the answer down here.

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Field from "@/components/Field";
import SendToClient from "@/components/SendToClient";
import { COMPANY } from "@/constants/proposalTerms";
import CalendarStatus from "@/features/construction/tasks/CalendarStatus";
import { dayLabel } from "@/features/construction/tasks/dates";
import { crewIdsOf } from "@/helpers/crewTeam";
import { PART_LABEL, currentOffer, earlierOffers, isStanding, offerBadge, workingDays } from "@/helpers/customerDates";
import { formatDate, todayIso } from "@/helpers/dateTimeHelpers";
import { useCrewCalendar } from "@/hooks/useCrewCalendar";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";

const REFRESH_MS = 30000;
const DAYS_SHOWN = 14; // working days listed at first; "Show more days" adds as many again
const OPEN_LABEL = { first: "Free morning only", second: "Free afternoon only" };
const AWAY_LABEL = { leave: "On leave", unavailable: "Not available" };
const ANSWER_VIA = { link: "from their link", phone: "by phone" };

const asBookings = (crew) => crew.map((b) => ({ crewId: b.crewId, date: b.date, part: b.part }));
const signature = (list) => list.map((b) => `${b.crewId}:${b.date}:${b.part}`).sort().join("|");
const tomorrowOf = (today) => {
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
/** The dates of an offer in a line: each day with its time when there are few, otherwise the range. */
const datesText = (offer) => {
  const days = offer?.days ?? [];
  if (days.length <= 5) return days.map((d) => `${dayLabel(d.date)} (${PART_LABEL[d.part].toLowerCase()})`).join(", ");
  return `${dayLabel(days[0].date)} to ${dayLabel(days[days.length - 1].date)} (${days.length} days)`;
};

export default function OfferDatesTask({ opp, unit, t, record, canEdit, tasks, job }) {
  const calendar = useCrewCalendar();
  const { crews, activeCrews, stateOf, heldOf, openParts, refresh, loadThrough, crewsStatus, calendarStatus } = calendar;
  const ready = crewsStatus === "ready" && calendarStatus === "ready";
  const chosen = crewIdsOf(tasks.crew_availability);
  const today = todayIso(unit?.timezone); // the business unit's day, as the server counts it
  const [added, setAdded] = useState([]); // crews added here on top of the ones picked in step 1
  const [draft, setDraft] = useState(null); // bookings changed here and not offered yet
  const [wanted, setWanted] = useState(null); // days needed, as typed
  const [from, setFrom] = useState(null); // first day listed (null = tomorrow)
  const [shown, setShown] = useState(DAYS_SHOWN);
  const [short, setShort] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState(null); // { answer, name, reason } while the office writes down a phone answer

  const offer = currentOffer(t);
  const standing = isStanding(offer);
  const locked = Boolean(tasks.lock_crew?.lockedAt) && record.crew.length > 0;
  const saved = useMemo(() => asBookings(record.crew), [record.crew]);
  const bookings = draft ?? saved;
  const dirty = signature(bookings) !== signature(saved);
  const start = from && from > today ? from : tomorrowOf(today);
  const needed = wanted ?? String(new Set(saved.map((b) => b.date)).size || 1);

  // The crews on this job: picked in step 1, added here, or already booked (a crew made inactive since can be taken off).
  const teamIds = [...new Set([...chosen, ...added, ...bookings.map((b) => b.crewId)])];
  const team = teamIds.map((id) => crews.find((c) => c.id === id)).filter((c) => c && (c.active || bookings.some((b) => b.crewId === c.id)));
  const addable = activeCrews.filter((c) => !teamIds.includes(c.id));
  const rows = useMemo(() => [...new Set([...workingDays(start, shown), ...bookings.map((b) => b.date)])].sort(), [start, shown, bookings]);
  const last = rows[rows.length - 1];
  const partOf = (crewId, iso) => bookings.find((b) => b.crewId === crewId && b.date === iso)?.part || "";

  useEffect(() => {
    if (last) loadThrough(last);
  }, [last, loadThrough]);

  // A link is out and the customer has not answered it yet: look again now and then.
  const waiting = Boolean(t.linkSentAt) && offer?.status === "offered";
  const { refresh: refreshJob } = job;
  // Every so often while this tab is on screen (not in the background), and at once when the person comes back to it.
  useAutoRefresh(refreshJob, { intervalMs: REFRESH_MS, enabled: waiting });
  useEffect(() => {
    if (!waiting) return undefined;
    window.addEventListener("focus", refreshJob);
    return () => window.removeEventListener("focus", refreshJob);
  }, [waiting, refreshJob]);

  // What the crew can take on a day for this job: the halves it is free for (this job's own booking counts as free).
  const openFor = (crew, iso) => (crew.active && iso >= today ? openParts(crew.id, iso, opp.id) : []);
  const statusOf = (crew, iso) => {
    if (iso < today) return { label: "Past", tone: "neutral" };
    const open = openParts(crew.id, iso, opp.id);
    if (saved.some((b) => b.crewId === crew.id && b.date === iso)) return { label: "Held for this job", tone: "info" };
    if (open.length === 2) return { label: "Free all day", tone: "success" };
    if (open.length === 1) return { label: OPEN_LABEL[open[0]], tone: "success" };
    const others = heldOf(crew.id, iso).filter((b) => b.id !== opp.id);
    if (others.length) return { label: `Booked for ${others[0].number || "another job"}`, tone: "warning" };
    return { label: AWAY_LABEL[stateOf(crew.id, iso)] ?? "Not marked free", tone: "warning" };
  };
  const optionsFor = (crew, iso) => {
    const open = openFor(crew, iso);
    const keep = [partOf(crew.id, iso), saved.find((b) => b.crewId === crew.id && b.date === iso)?.part];
    return [
      ["", "Not booked"],
      ["full", "Full day"],
      ["first", "Morning"],
      ["second", "Afternoon"],
    ].filter(([value]) => value === "" || keep.includes(value) || (value === "full" ? open.length === 2 : open.includes(value)));
  };
  const setPart = (crew, iso, part) => {
    const rest = bookings.filter((b) => !(b.crewId === crew.id && b.date === iso));
    setDraft(part ? [...rest, { crewId: crew.id, date: iso, part }] : rest);
    setShort("");
  };
  // What a crew can be booked for on a day: everything it is free for.
  const bookable = (crew, iso) => {
    const open = openFor(crew, iso);
    return open.length === 2 ? "full" : (open[0] ?? "");
  };
  // The first days listed, up to the number needed: those every crew on the job can take first, then the rest.
  // Every crew that can take a chosen day is booked on it.
  const bookNeeded = () => {
    const count = Math.floor(Number(needed));
    if (!(count >= 1)) {
      setShort("Enter how many days the job needs.");
      return;
    }
    const working = team.filter((c) => c.active);
    const past = bookings.filter((b) => b.date < today);
    const ranked = rows
      .filter((date) => date >= today)
      .map((date) => ({ date, who: working.filter((c) => bookable(c, date)) }))
      .filter((d) => d.who.length)
      .sort((a, b) => Number(b.who.length === working.length) - Number(a.who.length === working.length) || a.date.localeCompare(b.date))
      .slice(0, count)
      .sort((a, b) => a.date.localeCompare(b.date));
    setDraft([...past, ...ranked.flatMap((d) => d.who.map((c) => ({ crewId: c.id, date: d.date, part: bookable(c, d.date) })))]);
    const notAll = ranked.filter((d) => d.who.length < working.length);
    setShort(
      ranked.length < count
        ? `Only ${ranked.length} of the ${count} days can be booked in the days listed. Show more days, or add a crew that is free on other days.`
        : notAll.length
          ? `Not every crew is free on ${notAll.map((d) => dayLabel(d.date)).join(", ")}.`
          : "",
    );
  };

  const nameOf = (id) => crews.find((c) => c.id === id)?.name ?? record.crew.find((b) => b.crewId === id)?.name ?? "Crew";
  const bookedDates = [...new Set(bookings.map((b) => b.date))].sort();
  const summary = [...new Set(bookings.map((b) => b.crewId))].map((id) => ({ id, name: nameOf(id), days: bookings.filter((b) => b.crewId === id).sort((a, b) => a.date.localeCompare(b.date)) }));

  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
      setDraft(null);
      setWanted(null);
      setShort("");
      setPhone(null);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const offerDates = () => run(() => job.offerDates({ electricalContractor: record.electricalContractor, civilContractor: record.civilContractor, bookings }));
  const phoneProblem = phone && (!phone.name.trim() ? "Enter the customer's name." : phone.answer === "reject" && !phone.reason.trim() ? "Write down why they rejected the dates." : "");
  const writeDown = () => run(() => job.answerDates({ offerId: offer.id, answer: phone.answer, name: phone.name, reason: phone.answer === "reject" ? phone.reason : undefined }));

  const link = (token) => `${window.location.origin}/customer-dates/${token}`;
  const business = unit?.name || COMPANY.name;
  const messageFor = (url) =>
    [
      `Hi ${opp.customerFirstName || "there"},`,
      "",
      `We'd like to install your system (${opp.number}) on: ${datesText(offer)}.`,
      "",
      "Please open this link to accept these dates, or to tell us why they do not suit you:",
      url,
      "",
      "Kind regards,",
      business,
    ].join("\n");
  const localOnly = /\/\/(localhost|127\.)/.test(window.location.origin);
  const badge = offerBadge(offer, locked);
  const editable = canEdit && !locked;

  return (
    <div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        {offer && offer.status !== "withdrawn" ? <span className="row-meta">Offered by {offer.offeredBy || "the office"} on {formatDate(offer.offeredAt, { withTime: true })}: {datesText(offer)}</span> : null}
      </div>
      {offer?.status === "accepted" ? (
        <Alert tone="success">
          Accepted by {offer.answeredBy} {ANSWER_VIA[offer.answeredVia] ?? ""} on {formatDate(offer.answeredAt, { withTime: true })}
          {offer.recordedBy ? ` (written down by ${offer.recordedBy})` : ""}. {locked ? "The crew and dates are locked in." : "Lock the crew and dates in the next step."}
        </Alert>
      ) : null}
      {offer?.status === "rejected" ? (
        <Alert tone="warning">
          <strong>Rejected</strong> by {offer.answeredBy} {ANSWER_VIA[offer.answeredVia] ?? ""} on {formatDate(offer.answeredAt, { withTime: true })}: “{offer.reason}”. The crew's days are free again - choose new dates below and offer them.
        </Alert>
      ) : null}
      {locked ? <Alert tone="info">The crew and dates are locked. To offer different dates, release the crew in the next step first.</Alert> : null}

      {editable && !ready ? <CalendarStatus calendar={calendar} /> : null}
      {editable && ready ? (
        <>
          <h4 style={{ margin: "8px 0" }}>Dates to offer</h4>
          {team.length === 0 && addable.length === 0 ? (
            <Alert tone="warning">No active crews. Add internal or external crews in the Control Centre (Crews).</Alert>
          ) : (
            <>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
                <Field label="Show days from" htmlFor="offer-from">
                  <input id="offer-from" type="date" min={tomorrowOf(today)} value={start} onChange={(e) => setFrom(e.target.value)} />
                </Field>
                <Field label="Days needed" htmlFor="offer-needed">
                  <input id="offer-needed" type="number" min={1} max={60} style={{ width: 110 }} value={needed} onChange={(e) => setWanted(e.target.value)} />
                </Field>
                <button type="button" className="btn btn-ghost" disabled={!team.some((c) => c.active)} onClick={bookNeeded}>
                  Book the first free days for {team.length > 1 ? "every crew" : "the crew"}
                </button>
                {addable.length ? (
                  <Field label="Add another crew">
                    <select value="" onChange={(e) => e.target.value && setAdded([...added, Number(e.target.value)])}>
                      <option value="">Choose a crew</option>
                      {addable.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.type})
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
              </div>
              {short ? <Alert tone="warning">{short}</Alert> : null}

              {team.length === 0 ? (
                <p className="row-meta">Pick the crews in Crew availability, or add one here, to see which days they can take.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Day</th>
                        {team.map((c) => (
                          <th key={c.id}>
                            {c.name}
                            <div className="row-meta">{c.active ? c.type : "inactive"}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((iso) => (
                        <tr key={iso}>
                          <td>{dayLabel(iso, { year: "numeric" })}</td>
                          {team.map((c) => {
                            const s = statusOf(c, iso);
                            const options = optionsFor(c, iso);
                            return (
                              <td key={c.id}>
                                <Badge tone={s.tone}>{s.label}</Badge>
                                <div>
                                  <select disabled={options.length === 1} value={partOf(c.id, iso)} onChange={(e) => setPart(c, iso, e.target.value)} aria-label={`${c.name}, ${dayLabel(iso)}`}>
                                    {options.map(([value, label]) => (
                                      <option key={value} value={value}>
                                        {label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: 8 }} onClick={() => setShown(shown + DAYS_SHOWN)}>
                Show more days
              </button>

              {summary.length ? (
                <div style={{ marginTop: 10 }}>
                  <p className="row-title">
                    Dates: {dayLabel(bookedDates[0], { year: "numeric" })}
                    {bookedDates.length > 1 ? ` to ${dayLabel(bookedDates[bookedDates.length - 1], { year: "numeric" })}` : ""} · {bookedDates.length} day{bookedDates.length === 1 ? "" : "s"}
                  </p>
                  {summary.map((x) => (
                    <p key={x.id} className="row-meta">
                      {x.name}: {x.days.map((b) => `${dayLabel(b.date)} (${PART_LABEL[b.part].toLowerCase()})`).join(", ")}
                    </p>
                  ))}
                </div>
              ) : null}

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 14 }}>
                <button type="button" className="btn btn-primary" disabled={busy || bookings.length === 0 || (standing && !dirty)} onClick={offerDates}>
                  {standing ? "Replace the offer with these dates" : "Offer these dates to the customer"}
                </button>
                {dirty ? (
                  <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setDraft(null); setShort(""); }}>
                    Undo changes
                  </button>
                ) : null}
                {dirty ? <span className="row-meta">Not offered yet.</span> : null}
              </div>
              <p className="row-meta" style={{ marginTop: 6 }}>The crew's days are held for this job from the moment you offer them, and freed again if the customer rejects.</p>
            </>
          )}
        </>
      ) : null}

      {canEdit && offer?.status === "offered" ? (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ marginBottom: 4 }}>Send the dates to the customer</h4>
          <p className="row-meta">They get a link that shows these dates. They can accept them, or reject them and tell you why. They cannot choose their own.</p>
          {localOnly ? <Alert tone="warning">This app is running on your own computer, so the link will not open on the customer's phone until the app is deployed.</Alert> : null}
          <SendToClient
            defaultEmail={opp.customerEmail ?? ""}
            defaultPhone={opp.customerPhone ?? ""}
            sends={t.sends}
            subject={`Your installation dates - ${opp.number}`}
            messageFor={messageFor}
            onSend={async (body) => link((await job.shareDates(body)).linkToken)}
            onCopyLink={async () => link((await job.datesLink()).linkToken)}
            canEdit={canEdit}
          />
          {waiting ? (
            <p className="row-meta" style={{ marginTop: 8 }}>
              Waiting for the customer to answer.{" "}
              <button type="button" className="btn btn-sm btn-ghost" onClick={refreshJob}>
                <RefreshCw size={14} /> Check now
              </button>
            </p>
          ) : null}

          <div style={{ marginTop: 16 }}>
            <h4 style={{ marginBottom: 4 }}>Did the customer answer by phone?</h4>
            {phone === null ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPhone({ answer: "accept", name: opp.customerFirstName || "", reason: "" })}>
                Write down their answer
              </button>
            ) : (
              <div className="card card-pad" style={{ background: "var(--surface-2)" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                  <button type="button" aria-pressed={phone.answer === "accept"} className={`btn btn-sm ${phone.answer === "accept" ? "btn-primary" : "btn-ghost"}`} onClick={() => setPhone({ ...phone, answer: "accept" })}>
                    They accepted
                  </button>
                  <button type="button" aria-pressed={phone.answer === "reject"} className={`btn btn-sm ${phone.answer === "reject" ? "btn-primary" : "btn-ghost"}`} onClick={() => setPhone({ ...phone, answer: "reject" })}>
                    They rejected
                  </button>
                </div>
                <Field label="Customer's name" htmlFor="phone-name">
                  <input id="phone-name" value={phone.name} maxLength={120} onChange={(e) => setPhone({ ...phone, name: e.target.value })} />
                </Field>
                {phone.answer === "reject" ? (
                  <Field label="Why the dates do not suit them" htmlFor="phone-reason">
                    <textarea id="phone-reason" rows={3} value={phone.reason} maxLength={1000} onChange={(e) => setPhone({ ...phone, reason: e.target.value })} />
                  </Field>
                ) : null}
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy || Boolean(phoneProblem)} onClick={writeDown}>
                    Save their answer
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setPhone(null)}>
                    Cancel
                  </button>
                  {phoneProblem ? <span className="row-meta">{phoneProblem}</span> : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {earlierOffers(t).length ? (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ marginBottom: 4 }}>Earlier offers</h4>
          <div className="list-stack">
            {earlierOffers(t).map((o) => (
              <div key={o.id} className="list-row" style={{ alignItems: "flex-start" }}>
                <span>
                  <span className="row-title">{datesText(o)}</span>
                  <span className="row-meta" style={{ display: "block" }}>
                    Offered {formatDate(o.offeredAt)}
                    {o.status === "rejected" ? ` · rejected by ${o.answeredBy} ${ANSWER_VIA[o.answeredVia] ?? ""}: “${o.reason}”` : ""}
                    {o.status === "accepted" ? ` · accepted by ${o.answeredBy}` : ""}
                  </span>
                </span>
                <Badge tone={offerBadge(o, false).tone}>{offerBadge(o, false).label}</Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
