// The customer's date picker, at /customer-dates/:token - the link the office
// sent from Construction → Crew & dates. No sign-in: the token names the job.
// They tick the days (all day, morning or afternoon) they can do; they can
// change the answer until the crew is booked.

import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Alert from "@/components/Alert";
import LoadingState from "@/components/LoadingState";
import { dayLabel } from "@/features/construction/tasks/dates";
import { unitLogo } from "@/helpers/brand";
import { TIMES } from "@/helpers/customerDates";
import { getErrorMessage } from "@/services/api/client";
import { getPublicCustomerDates, submitPublicCustomerDates } from "@/services/api/constructionApi";

const keyOf = (date, time) => `${date}:${time}`;
const LABEL = { morning: "Morning", afternoon: "Afternoon" };

export default function CustomerDatesPage() {
  const { token } = useParams();
  const [state, setState] = useState({ view: null, error: "" });
  const [picked, setPicked] = useState(() => new Set());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);

  const show = (view) => {
    setState({ view, error: "" });
    setPicked(new Set(view.picked.filter((s) => (view.times?.[s.date] ?? TIMES).includes(s.time)).map((s) => keyOf(s.date, s.time))));
  };

  useEffect(() => {
    let alive = true;
    getPublicCustomerDates(token)
      .then((view) => {
        if (!alive) return;
        show(view);
        setName(view.firstName);
      })
      .catch((err) => alive && setState({ view: null, error: getErrorMessage(err, "This page could not be opened.") }));
    return () => {
      alive = false;
    };
  }, [token]);

  const toggle = (date, times) => {
    setSent(false);
    setPicked((current) => {
      const next = new Set(current);
      const all = times.every((time) => next.has(keyOf(date, time)));
      for (const time of times) next[all ? "delete" : "add"](keyOf(date, time));
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setSendError("");
    const slots = [...picked].map((key) => ({ date: key.split(":")[0], time: key.split(":")[1] }));
    try {
      show(await submitPublicCustomerDates(token, { name, slots }));
      setSent(true);
    } catch (err) {
      setSendError(getErrorMessage(err, "Your dates could not be sent. Please try again."));
      // A day may have been taken since the page opened: show what is on offer now.
      if (err?.response?.status === 409) getPublicCustomerDates(token).then(show).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const { view, error } = state;
  const dayCount = new Set([...picked].map((key) => key.split(":")[0])).size;

  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }}>
      {error ? <Alert tone="warning">{error}</Alert> : null}
      {!view && !error ? <LoadingState label="Opening…" /> : null}
      {view ? (
        <div className="card card-pad">
          <img {...unitLogo(view.business)} className="unit-logo" style={{ height: 48, marginBottom: 16 }} />
          <h1 style={{ margin: "8px 0" }}>Choose your installation days</h1>
          <p className="row-meta" style={{ marginBottom: 14 }}>
            {view.number}
            {view.site ? ` · ${view.site}` : ""}
          </p>

          {view.state === "booked" ? (
            <Alert tone="success">
              Your installation is booked for {dayLabel(view.booked.start, { year: "numeric" })}
              {view.booked.end !== view.booked.start ? ` to ${dayLabel(view.booked.end, { year: "numeric" })}` : ""}. Please call us if you need to change it.
            </Alert>
          ) : view.state === "closed" ? (
            <Alert tone="info">These dates can no longer be changed. Please call us.</Alert>
          ) : view.days.length === 0 ? (
            <Alert tone="info">There are no days to choose from just now. We will call you to arrange one.</Alert>
          ) : (
            <form onSubmit={submit}>
              <p style={{ marginBottom: 14 }}>Tick every day that suits you. The more you pick, the sooner we can book you. We will confirm the date with you.</p>
              <div style={{ display: "grid", gap: 8, marginBottom: 16 }}>
                {view.days.map((date) => {
                  const open = view.times?.[date] ?? TIMES; // the halves a crew is free for
                  const whole = open.every((time) => picked.has(keyOf(date, time)));
                  return (
                    <div key={date} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                      <span className="row-title">{dayLabel(date)}</span>
                      <span style={{ display: "flex", gap: 6 }}>
                        {open.length === TIMES.length ? (
                          <button type="button" className={`btn btn-sm ${whole ? "btn-primary" : "btn-ghost"}`} aria-pressed={whole} aria-label={`All day, ${dayLabel(date)}`} onClick={() => toggle(date, TIMES)}>
                            All day
                          </button>
                        ) : null}
                        {open.map((time) => {
                          const on = picked.has(keyOf(date, time));
                          return (
                            <button key={time} type="button" className={`btn btn-sm ${on ? "btn-primary" : "btn-ghost"}`} aria-pressed={on} aria-label={`${LABEL[time]}, ${dayLabel(date)}`} onClick={() => toggle(date, [time])}>
                              {time === "morning" ? "AM" : "PM"}
                            </button>
                          );
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
              {sent ? (
                <Alert tone="success">
                  Thank you - we have your {dayCount} day{dayCount === 1 ? "" : "s"}. We will confirm your installation date. You can change your choice here until then.
                </Alert>
              ) : view.answeredAt ? (
                <Alert tone="info">We already have the days ticked above. Change them if you need to.</Alert>
              ) : null}
              {sendError ? <Alert tone="danger">{sendError}</Alert> : null}
              <div className="field">
                <label htmlFor="dates-name">Your name</label>
                <input id="dates-name" value={name} maxLength={120} required autoComplete="name" onChange={(e) => setName(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: "100%", justifyContent: "center", marginTop: 14 }} disabled={busy || dayCount === 0 || !name.trim()}>
                {busy ? "Sending…" : dayCount ? `Send ${dayCount} day${dayCount === 1 ? "" : "s"}` : "Tick at least one day"}
              </button>
            </form>
          )}
        </div>
      ) : null}
    </main>
  );
}
