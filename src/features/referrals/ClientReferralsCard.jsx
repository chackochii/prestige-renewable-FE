// Everyone referred to us, in one list:
//   - people clients named on the feedback form at the Close stage, with the
//     client who named them (a link to their job);
//   - people sent in through the shared referral link (/refer), with the
//     name and phone of whoever sent them, as they typed it.
// The card's Copy referral link button gives that shared link. Each person
// carries a follow-up status (New, Contacted, Became a lead, Not interested)
// the office sets as it works through them, and Create lead opens the New
// Lead form filled in from the person; saving it marks them "Became a lead".

import { useState } from "react";
import { Link } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import CopyLinkButton from "@/components/CopyLinkButton";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Pagination from "@/components/Pagination";
import { REFERRAL_STATUS_OPTIONS, referralLinkFor, referralStatusLabel } from "@/constants/referrals";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useNotifications } from "@/hooks/useNotifications";
import { usePagedList } from "@/hooks/usePagedList";
import { getErrorMessage } from "@/services/api/client";
import { listClientReferrals, setClientReferralStatus } from "@/services/api/referrersApi";

/** The phone number as a tel: link: digits and a leading +. */
const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, "")}`;

const sourceLine = (r) =>
  r.kind === "link"
    ? "Sent through the referral link"
    : r.source === "staff"
      ? `Feedback form, recorded by ${r.by || "the office"} for the client`
      : "Feedback form, sent in by the client";

const customerLine = (isCustomer) => (isCustomer === true ? "Says they are a customer" : isCustomer === false ? "Says they are not a customer yet" : "");

const KIND_OPTIONS = [
  { value: "", label: "From anywhere" },
  { value: "feedback", label: "Feedback forms" },
  { value: "link", label: "Referral link" },
];

export default function ClientReferralsCard({ unit, timeZone, canUpdate = false, canCreateLead = false }) {
  const unitId = unit?.id ?? null;
  const { notify } = useNotifications();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(null); // the id whose status is being saved
  // The API searches, filters and pages the people; only the rows of this page are held.
  const term = useDebouncedValue(search.trim(), 300);
  const list = usePagedList(
    listClientReferrals,
    unitId ? { businessUnitId: unitId, ...(term ? { search: term } : {}), ...(status ? { status } : {}), ...(kind ? { kind } : {}), page, pageSize: PAGE_SIZE } : null,
  );
  const { items: shown, total, loading, ready, error } = list;
  const clients = list.extra.clients ?? 0;
  const viaLink = list.extra.viaLink ?? 0;
  const filtering = Boolean(term || status || kind);
  const firstLoad = loading && !shown.length && !filtering;
  const link = referralLinkFor(unit);

  const filterBy = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setKind("");
    setPage(1);
  };

  const changeStatus = async (r, next) => {
    if (next === r.status) return;
    setSaving(r.id);
    try {
      await setClientReferralStatus(r.id, next);
      notify(`${r.name}: ${referralStatusLabel(next)}`);
      list.reload();
    } catch (err) {
      notify(getErrorMessage(err, "Could not save the status."), "danger");
    } finally {
      setSaving(null);
    }
  };

  const countLine = () => {
    if (!total || filtering) return "";
    const fromForms = total - viaLink;
    const parts = [
      fromForms ? `${fromForms} from ${clients === 1 ? "1 client's feedback form" : `${clients} clients' feedback forms`}` : "",
      viaLink ? `${viaLink} through the referral link` : "",
    ].filter(Boolean);
    return ` ${total} ${total === 1 ? "person" : "people"}: ${parts.join(", ")}.`;
  };

  return (
    <Card
      title="Referred to us"
      icon={<UserPlus size={16} />}
      className="client-referrals"
      actions={unit ? <CopyLinkButton value={link} label="Copy referral link" toast="Referral link copied" title="The link anyone can use to send us referrals" /> : null}
    >
      <p className="row-meta" style={{ margin: "0 0 4px" }}>
        People clients named on their feedback form, and people sent in through the referral link.{countLine()}
      </p>
      {unit ? (
        <p className="row-meta" style={{ margin: "0 0 12px", overflowWrap: "anywhere" }}>
          Referral link:{" "}
          <a href={link} target="_blank" rel="noopener noreferrer">
            {link}
          </a>
        </p>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {firstLoad ? (
        <LoadingState label="Loading referrals…" />
      ) : !total && !filtering && ready ? (
        error ? null : (
          <EmptyState
            icon={<UserPlus size={28} strokeWidth={1.5} />}
            title="No referrals yet"
            body="When a client names people on their feedback form at the Close stage, or someone sends people through the referral link, they appear here."
          />
        )
      ) : (
        <>
          <div className="table-toolbar" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div className="search-wrap" style={{ position: "relative", width: "calc(300px * var(--text-scale))", maxWidth: "100%" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
              <input
                className="search"
                style={{ paddingLeft: 30, maxWidth: "none" }}
                placeholder="Search name, phone or referrer"
                aria-label="Search referrals"
                value={search}
                onChange={(e) => filterBy(setSearch)(e.target.value)}
              />
            </div>
            <select className="select" value={status} onChange={(e) => filterBy(setStatus)(e.target.value)} aria-label="Status filter">
              <option value="">All statuses</option>
              {REFERRAL_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <select className="select" value={kind} onChange={(e) => filterBy(setKind)(e.target.value)} aria-label="Where the referral came from">
              {KIND_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {filtering ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            ) : null}
          </div>
          {shown.length === 0 && !ready ? (
            <LoadingState label="Searching…" />
          ) : shown.length === 0 ? (
            <EmptyState title="Nothing matches" body="Try another name, phone number, status or source." />
          ) : (
            <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Person referred</th>
                    <th>Contact</th>
                    <th>Referred by</th>
                    <th>Received</th>
                    <th>Follow-up</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const tone = REFERRAL_STATUS_OPTIONS.find((o) => o.value === r.status)?.tone ?? "info";
                    return (
                      <tr key={r.id}>
                        <td data-label="Person referred">
                          <div className="row-title">{r.name}</div>
                          {r.note ? <div className="row-meta">“{r.note}”</div> : null}
                        </td>
                        <td data-label="Contact">
                          {r.phone ? (
                            <div>
                              <a href={telHref(r.phone)}>{r.phone}</a>
                            </div>
                          ) : null}
                          {r.email ? (
                            <div style={{ overflowWrap: "anywhere" }}>
                              <a href={`mailto:${r.email}`}>{r.email}</a>
                            </div>
                          ) : null}
                          {r.agreedToContact ? (
                            <div style={{ marginTop: 4 }}>
                              <Badge tone="success" title="Whoever referred them said this person is happy to be contacted">
                                OK to contact
                              </Badge>
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Referred by">
                          {r.kind === "link" ? (
                            <>
                              <span className="row-title">{r.referrer?.name}</span>
                              {r.referrer?.phone ? (
                                <div className="row-meta">
                                  <a href={telHref(r.referrer.phone)}>{r.referrer.phone}</a>
                                </div>
                              ) : null}
                              {r.referrer?.email ? (
                                <div className="row-meta" style={{ overflowWrap: "anywhere" }}>
                                  {r.referrer.email}
                                </div>
                              ) : null}
                              {customerLine(r.referrer?.isCustomer) ? <div className="row-meta">{customerLine(r.referrer.isCustomer)}</div> : null}
                            </>
                          ) : (
                            <>
                              <Link to={`/opportunities/${r.client.opportunityId}`}>
                                <span className="row-title">{r.client.name}</span>
                              </Link>
                              <div className="row-meta">{r.client.number}</div>
                              {r.client.site ? <div className="row-meta">{r.client.site}</div> : null}
                              {r.client.phone ? <div className="row-meta">{r.client.phone}</div> : null}
                            </>
                          )}
                        </td>
                        <td data-label="Received">
                          <div>{formatDate(r.receivedAt, { timeZone })}</div>
                          <div className="row-meta">{sourceLine(r)}</div>
                          {r.rating ? <div className="row-meta">{r.rating} of 5 stars</div> : null}
                        </td>
                        <td data-label="Follow-up" style={{ minWidth: "calc(170px * var(--text-scale))" }}>
                          {canUpdate ? (
                            <select
                              className="select"
                              value={r.status}
                              disabled={saving === r.id}
                              onChange={(e) => changeStatus(r, e.target.value)}
                              aria-label={`Follow-up status for ${r.name}`}
                            >
                              {REFERRAL_STATUS_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Badge tone={tone}>{referralStatusLabel(r.status)}</Badge>
                          )}
                          {r.statusBy ? (
                            <div className="row-meta" style={{ marginTop: 4 }}>
                              {r.statusBy}
                              {r.statusAt ? `, ${formatDate(r.statusAt, { timeZone })}` : ""}
                            </div>
                          ) : null}
                          {r.lead ? (
                            <div style={{ marginTop: 4 }}>
                              <Link to={`/opportunities/${r.lead.id}`}>Lead {r.lead.number}</Link>
                            </div>
                          ) : canCreateLead ? (
                            <div style={{ marginTop: 6 }}>
                              <Link className="btn btn-primary btn-sm" to={`/leads/new?referral=${encodeURIComponent(r.id)}`}>
                                Create lead
                              </Link>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="people" loading={loading} />
        </>
      )}
    </Card>
  );
}
