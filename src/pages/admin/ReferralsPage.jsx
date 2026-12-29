
// Referrals: everyone referred to us (people clients name on their feedback form, and people
// sent through the shared referral link), with follow-up and Create lead; then the external
// introducers and the opportunities they own.

import { useState } from "react";
import { Link } from "react-router-dom";
import { Users } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Card from "@/components/Card";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Alert from "@/components/Alert";
import Pagination from "@/components/Pagination";
import { PAGE_SIZE } from "@/helpers/pagination";
import { oppTitle } from "@/helpers/opportunity";
import { commissionTiersFor } from "@/features/leads/leadSourceOptions";
import ClientReferralsCard from "@/features/referrals/ClientReferralsCard";
import { formatCurrency, formatPercent } from "@/utils/formatCurrency";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useAuth } from "@/hooks/useAuth";
import { PERMISSIONS } from "@/constants/permissions";
import { usePageParam } from "@/hooks/usePageParam";
import { usePagedList } from "@/hooks/usePagedList";
import { listOpportunities } from "@/services/api/leadsApi";
import { listReferrerNetwork } from "@/services/api/referrersApi";

function commissionFor(opp, tiers) {
  const tier = tiers.find((t) => t.key === opp.involvementTier) || tiers[0];
  const basis = Number(opp.acceptedValue) || 0;
  return { tier, basis, amount: Math.round(basis * Number(tier?.rate || 0) * 100) / 100 };
}

/** What a referrer has brought in, worked out from the API's count per involvement tier (so no lead list is held). */
function introducedTotal(introduced, tiers) {
  const commission = (byTier) =>
    byTier.reduce((sum, t) => {
      const tier = tiers.find((x) => x.key === t.tier) || tiers[0];
      return sum + Math.round(Number(t.acceptedValue) * Number(tier?.rate || 0) * 100) / 100;
    }, 0);
  return { leads: introduced?.leads ?? 0, commission: commission(introduced?.byTier ?? []) };
}

export default function ReferralsPage() {
  const { unit, unitId } = useBusinessUnit();
  const { hasPermission } = useAuth();
  const tiers = commissionTiersFor(unit);
  const [networkPage, setNetworkPage] = useState(1);
  const [page, setPage] = usePageParam(String(unitId ?? ""));

  // Both lists are paged by the API: only the rows on screen are held.
  const network = usePagedList(listReferrerNetwork, unitId ? { businessUnitId: unitId, status: "all", page: networkPage, pageSize: PAGE_SIZE } : null);
  const introduced = usePagedList(listOpportunities, unitId ? { businessUnitId: unitId, referred: 1, page, pageSize: PAGE_SIZE } : null);
  const referrers = network.items;
  // A page of leads can name referrers who are on another page of the network: ask for just those names.
  const unnamed = [...new Set(introduced.items.map((o) => o.referrerId).filter((id) => id && !referrers.some((r) => r.id === id)))];
  const others = usePagedList(listReferrerNetwork, unitId && unnamed.length ? { businessUnitId: unitId, status: "all", ids: unnamed.join(","), pageSize: 100 } : null);

  return (
    <>
      <PageHeader
        title="Referrals"
        description="People referred to us by clients (feedback form or the referral link), then the external introducers and the leads they own. Commission is calculated on accepted contract value by involvement tier."
      />

      {network.error ? <Alert tone="danger">{network.error}</Alert> : null}
      {introduced.error ? <Alert tone="danger">{introduced.error}</Alert> : null}

      <ClientReferralsCard
        unit={unit}
        timeZone={unit?.timezone}
        canUpdate={hasPermission(PERMISSIONS.LEADS_UPDATE) || hasPermission(PERMISSIONS.LEADS_CREATE)}
        canCreateLead={hasPermission(PERMISSIONS.LEADS_CREATE)}
      />

      <Card title="Referrer network" icon={<Users size={16} />} style={{ marginTop: 20 }}>
        {!network.ready && referrers.length === 0 ? (
          <LoadingState label="Loading referrers…" />
        ) : referrers.length === 0 ? (
          <EmptyState
            icon={<Users size={28} strokeWidth={1.5} />}
            title="No referrers yet"
            body="Referrers are registered by an administrator; introduced leads will appear here once one is on file."
          />
        ) : (
          referrers.map((r) => {
            const brought = introducedTotal(r.introduced, tiers);
            return (
              <div key={r.id} className="list-row">
                <div>
                  <div className="row-title">{r.organisation}</div>
                  <div className="row-meta">{[r.contactName, r.email, r.phone].filter(Boolean).join(" · ") || "No contact details"}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
                    <span>
                      {brought.leads} lead{brought.leads === 1 ? "" : "s"}
                    </span>
                    <Badge tone={r.status === "active" ? "success" : "neutral"}>{r.status}</Badge>
                  </div>
                  <div className="row-meta">{formatCurrency(brought.commission)} calculated</div>
                </div>
              </div>
            );
          })
        )}
        {network.total > PAGE_SIZE ? <Pagination page={networkPage} total={network.total} pageSize={PAGE_SIZE} onPageChange={setNetworkPage} noun="referrers" loading={network.loading} /> : null}
      </Card>

      <div className="card card-pad" style={{ marginTop: 20 }}>
        <h2>Introduced opportunities</h2>
        <p className="sub">Tier rates: {tiers.map((t) => `${t.label} ${formatPercent(Number(t.rate) * 100, 1)}`).join(" · ")}</p>
        {!introduced.ready && introduced.items.length === 0 ? (
          <LoadingState label="Loading opportunities…" />
        ) : introduced.items.length === 0 ? (
          <EmptyState title="No introduced opportunities yet" body="They'll appear here once a lead is logged with a referrer source." />
        ) : (
          <div className={`table-wrap${introduced.loading ? " is-refreshing" : ""}`}>
            <table className="table stack">
              <thead>
                <tr>
                  <th>Opportunity</th>
                  <th>Referrer</th>
                  <th>Tier</th>
                  <th>Accepted value (ex GST)</th>
                  <th>Commission</th>
                </tr>
              </thead>
              <tbody>
                {introduced.items.map((o) => {
                  // The referrer card shows one page of referrers, so a row's referrer is named by the lead itself.
                  const r = referrers.find((x) => x.id === o.referrerId) || others.items.find((x) => x.id === o.referrerId);
                  const c = commissionFor(o, tiers);
                  return (
                    <tr key={o.id}>
                      <td data-label="Opportunity">
                        <Link to={`/opportunities/${o.id}`}>
                          <span className="row-title">{oppTitle(o)}</span>
                          <div className="row-meta">{o.number}</div>
                        </Link>
                      </td>
                      <td data-label="Referrer">{r?.organisation || o.referrerName || "-"}</td>
                      <td data-label="Tier">{c.tier?.label || "-"}</td>
                      <td data-label="Accepted value (ex GST)">{formatCurrency(o.acceptedValue)}</td>
                      <td data-label="Commission">{c.basis ? formatCurrency(c.amount) : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={introduced.total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="leads" loading={introduced.loading} />
      </div>
    </>
  );
}
