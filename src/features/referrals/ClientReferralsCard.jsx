// The people clients named on the feedback form at the Close stage, and which
// client named each one: name, phone, email and the client's note, then the
// client (a link to their job), when the form came in and who filled it in.
// The office follows these up as warm leads; the client has said the people
// are happy to be contacted (the form will not send names without that).

import { useEffect, useMemo, useState } from "react";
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
import { fetchClientReferrals } from "@/slices/referralsSlice";
import { useAppDispatch, useAppSelector } from "@/store";

/** What a search matches on: the person, their contact details and note, and the client who named them. */
const haystack = (r) =>
  [r.name, r.phone, r.email, r.note, r.client.name, r.client.number, r.client.jobNumber, r.client.site].filter(Boolean).join(" ").toLowerCase();

/** The phone number as a tel: link: digits and a leading +. */
const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, "")}`;

const sourceLine = (r) => (r.source === "staff" ? `Recorded by ${r.by || "the office"} for the client` : "Sent in by the client");

export default function ClientReferralsCard({ unitId, timeZone }) {
  const dispatch = useAppDispatch();
  const { unitId: loadedFor, items, status, error } = useAppSelector((s) => s.referrals.clientReferrals);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (unitId) dispatch(fetchClientReferrals(unitId));
  }, [dispatch, unitId]);

  const mine = useMemo(() => (loadedFor === unitId ? items : []), [loadedFor, unitId, items]);
  const term = search.trim().toLowerCase();
  const shown = useMemo(() => (term ? mine.filter((r) => haystack(r).includes(term)) : mine), [mine, term]);
  const clients = new Set(mine.map((r) => r.client.opportunityId)).size;
  const loading = status === "loading" && !mine.length;

  const onSearch = (value) => {
    setSearch(value);
    setPage(1);
  };

  return (
    <Card title="Referred by our clients" icon={<UserPlus size={16} />} className="client-referrals">
      <p className="sub">
        People clients named on their feedback form, and the client who named them.
        {mine.length ? ` ${mine.length} ${mine.length === 1 ? "person" : "people"} from ${clients} client${clients === 1 ? "" : "s"}.` : ""}
      </p>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {loading ? (
        <LoadingState label="Loading referrals…" />
      ) : !mine.length ? (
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
          {shown.length === 0 ? (
            <EmptyState title="Nothing matches" body="Try another name, phone number or client." />
          ) : (
            <div className="table-wrap">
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
                  {shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => (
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
          <Pagination page={page} total={shown.length} pageSize={PAGE_SIZE} onPageChange={(next) => setPage(next)} noun="people" />
        </>
      )}
    </Card>
  );
}
