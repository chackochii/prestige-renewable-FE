// The people clients named on the feedback form at the Close stage, and which
// client named each one: name, phone, email and the client's note, then the
// client (a link to their job), when the form came in and who filled it in.
// The office follows these up as warm leads; the client has said the people
// are happy to be contacted (the form will not send names without that).

import { useState } from "react";
import { Link } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Pagination from "@/components/Pagination";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { usePagedList } from "@/hooks/usePagedList";
import { listClientReferrals } from "@/services/api/referrersApi";

/** The phone number as a tel: link: digits and a leading +. */
const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, "")}`;

const sourceLine = (r) => (r.source === "staff" ? `Recorded by ${r.by || "the office"} for the client` : "Sent in by the client");

export default function ClientReferralsCard({ unitId, timeZone }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  // The API searches and pages the people; only the rows of this page are held.
  const term = useDebouncedValue(search.trim(), 300);
  const list = usePagedList(listClientReferrals, unitId ? { businessUnitId: unitId, ...(term ? { search: term } : {}), page, pageSize: PAGE_SIZE } : null);
  const { items: shown, total, loading, ready, error } = list;
  const clients = list.extra.clients ?? 0;
  const searching = Boolean(term);
  const firstLoad = loading && !shown.length && !searching;

  const onSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  return (
    <Card title="Referred by our clients" icon={<UserPlus size={16} />} className="client-referrals">
      <p className="sub">
        People clients named on their feedback form, and the client who named them.
        {total && !searching ? ` ${total} ${total === 1 ? "person" : "people"} from ${clients} client${clients === 1 ? "" : "s"}.` : ""}
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {firstLoad ? (
        <LoadingState label="Loading referrals…" />
      ) : !total && !searching && ready ? (
        error ? null : (
          <EmptyState
            icon={<UserPlus size={28} strokeWidth={1.5} />}
            title="No referrals from clients yet"
            body="When a client names people on their feedback form at the Close stage, they appear here with the client who named them."
          />
        )
      ) : (
        <>
          <div className="table-toolbar">
            <div className="search-wrap" style={{ position: "relative", width: "calc(300px * var(--text-scale))", maxWidth: "100%" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.6 }} />
              <input
                className="search"
                style={{ paddingLeft: 30, maxWidth: "none" }}
                placeholder="Search a name, phone or client"
                aria-label="Search referrals"
                value={search}
                onChange={(e) => onSearch(e.target.value)}
              />
            </div>
          </div>
          {shown.length === 0 && !ready ? (
            <LoadingState label="Searching…" />
          ) : shown.length === 0 ? (
            <EmptyState title="Nothing matches" body="Try another name, phone number or client." />
          ) : (
            <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Person referred</th>
                    <th>Contact</th>
                    <th>Referred by</th>
                    <th>Feedback form</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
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
                            <Badge tone="success" title="The client said this person is happy to be contacted">
                              OK to contact
                            </Badge>
                          </div>
                        ) : null}
                      </td>
                      <td data-label="Referred by">
                        <Link to={`/opportunities/${r.client.opportunityId}`}>
                          <span className="row-title">{r.client.name}</span>
                        </Link>
                        <div className="row-meta">{[r.client.jobNumber ? `Job ${r.client.jobNumber}` : "", r.client.number].filter(Boolean).join(" · ")}</div>
                        {r.client.site ? <div className="row-meta">{r.client.site}</div> : null}
                        {r.client.phone ? <div className="row-meta">{r.client.phone}</div> : null}
                      </td>
                      <td data-label="Feedback form">
                        <div>{formatDate(r.receivedAt, { timeZone })}</div>
                        <div className="row-meta">{sourceLine(r)}</div>
                        {r.rating ? <div className="row-meta">{r.rating} of 5 stars</div> : null}
                      </td>
                    </tr>
                  ))}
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
