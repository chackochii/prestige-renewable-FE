// Marketing planning & approval.
//
// Campaigns arrive from the Google Ads sync as drafts; their brief is filled
// in, sent for approval and approved or rejected here — only approved
// campaigns become lead sources. Each campaign is
// measured by what it produced in the pipeline — leads, qualified, won and
// their value — against what it spent: typed in, or synced from Google Ads.
// The status tab, platform filter and search live in the URL.

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Megaphone } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import EmptyState from "@/components/EmptyState";
import LoadingState from "@/components/LoadingState";
import Pagination from "@/components/Pagination";
import StatCard from "@/components/StatCard";
import Tabs from "@/components/Tabs";
import { PERMISSIONS } from "@/constants/permissions";
import CampaignDetailModal from "@/features/marketing/CampaignDetailModal";
import GoogleAdsPanel from "@/features/marketing/GoogleAdsPanel";
import { CAMPAIGN_PLATFORMS, STATUS_TABS, campaignStatus, formatRatio, formatRoi, roiTone } from "@/features/marketing/campaignOptions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { PAGE_SIZE } from "@/helpers/pagination";
import { useAuth } from "@/hooks/useAuth";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { usePageParam } from "@/hooks/usePageParam";
import { useUrlParam, useUrlSearch } from "@/hooks/useUrlParam";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchCampaigns } from "@/slices/marketingSlice";
import { formatCurrency, formatNumber } from "@/utils/formatCurrency";

const EMPTY = {
  all: ["No campaigns yet", "Sign in to Google Ads above and sync: every campaign in the account arrives here as a draft to approve."],
  draft: ["No drafts", "Campaigns found by the Google Ads sync wait here until their brief is filled in and sent for approval."],
  submitted: ["Nothing awaiting approval", "Briefs sent for approval wait here for a marketing approver."],
  approved: ["No approved campaigns", "Approved campaigns are the ones sales can pick as a lead's source."],
  rejected: ["No rejected briefs", "A rejected brief comes back here with the reason, to be changed and sent again."],
  closed: ["No closed campaigns", "Campaigns that have ended keep their leads and figures here."],
};

const dates = (c) => (c.startDate ? `${formatDate(c.startDate)}${c.endDate ? ` – ${formatDate(c.endDate)}` : " onwards"}` : "No dates yet");

export default function MarketingPage() {
  const dispatch = useAppDispatch();
  const { unit, unitId } = useBusinessUnit();
  const { hasPermission } = useAuth();
  const { items, total, counts: held, unapproved, totals, status, error } = useAppSelector((s) => s.marketing);
  const [tab, setTab] = useUrlParam("status", "all");
  const [platform, setPlatform] = useUrlParam("platform");
  const { search, setSearch, term } = useUrlSearch();
  const [openId, setOpenId] = useState(null);
  const activeTab = STATUS_TABS.some((t) => t.key === tab) ? tab : "all";
  const [page, setPage] = usePageParam(`${activeTab}|${platform}|${term}`);

  // The API pages the campaigns for the status tab; the tab counts and the figures above stay those of every
  // campaign matching the search and platform.
  const load = useCallback(() => {
    if (!unitId) return;
    dispatch(
      fetchCampaigns({
        businessUnitId: unitId,
        ...(activeTab !== "all" ? { status: activeTab } : {}),
        ...(platform ? { platform } : {}),
        ...(term ? { search: term } : {}),
        page,
        pageSize: PAGE_SIZE,
      }),
    );
  }, [dispatch, unitId, activeTab, platform, term, page]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = held ?? {};
  const rows = items;
  const loading = status === "loading";
  const [emptyTitle, emptyBody] = EMPTY[activeTab] || EMPTY.all;
  const filtered = Boolean(term || platform);

  return (
    <>
      <PageHeader
        title="Marketing"
        description={`Campaigns for ${unit?.name || "this unit"}, synced from Google Ads: approved before they become lead sources, then measured by the leads, wins and value they produce against what they spend.`}
        actions={
          hasPermission(PERMISSIONS.LEADS_READ) ? (
            <Link className="btn btn-ghost" to="/leads/inbox">
              Lead inbox
            </Link>
          ) : null
        }
      />

      <div className="stats">
        <StatCard label="Spend" value={formatCurrency(totals?.spend ?? 0)} hint={`of ${formatCurrency(totals?.budget ?? 0)} budgeted`} />
        <StatCard
          label="Leads"
          value={formatNumber(totals?.leads ?? 0)}
          hint={`${formatNumber(totals?.qualified ?? 0)} qualified · ${formatNumber(totals?.platformLeads ?? 0)} from ad platforms`}
        />
        <StatCard label="Won" value={formatNumber(totals?.won ?? 0)} hint={`${formatCurrency(totals?.wonValue ?? 0)} accepted`} />
        <StatCard
          label="Cost per lead"
          value={totals?.costPerLead == null ? "–" : formatCurrency(totals.costPerLead)}
          hint={totals?.costPerWon == null ? "no wins yet" : `${formatCurrency(totals.costPerWon)} per win`}
        />
        <StatCard label="Return on spend" value={formatRoi(totals?.roi)} hint={`${formatCurrency(totals?.pipelineValue ?? 0)} in the pipeline`} hintTone={roiTone(totals?.roi)} />
      </div>

      {unapproved.length ? (
        <Alert tone="warning" style={{ marginBottom: 16 }}>
          <AlertTriangle size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
          {unapproved.length === 1 ? `"${unapproved[0].name}" is live` : `${unapproved.length} campaigns are live`} in Google Ads without an approved brief.
        </Alert>
      ) : null}

      {unitId ? <GoogleAdsPanel unitId={unitId} onSynced={load} /> : null}

      <Tabs items={STATUS_TABS.map((t) => ({ ...t, count: counts[t.key] ?? 0 }))} value={activeTab} onChange={setTab} />

      <div className="toolbar">
        <input className="search" placeholder="Search name, channel, audience or objective" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search campaigns" />
        <select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label="Platform">
          <option value="">Every platform</option>
          {CAMPAIGN_PLATFORMS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.key === "manual" ? "Not linked" : p.label}
            </option>
          ))}
        </select>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="card card-pad">
        {loading && !items.length ? (
          <LoadingState label="Loading campaigns…" />
        ) : !rows.length ? (
          <EmptyState
            icon={<Megaphone size={28} strokeWidth={1.5} />}
            title={filtered ? "No campaigns match" : emptyTitle}
            body={filtered ? "Nothing matches that search or platform." : emptyBody}
          />
        ) : (
          <div className={`table-wrap${loading ? " is-refreshing" : ""}`}>
            <table className="table clickable stack">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  <th>Spend</th>
                  <th>Leads</th>
                  <th>Won</th>
                  <th>Cost per lead</th>
                  <th>Return</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const s = campaignStatus(c.status);
                  const p = c.performance;
                  return (
                    <tr key={c.id} onClick={() => setOpenId(c.id)}>
                      <td data-label="Campaign">
                        <div className="row-title">{c.name}</div>
                        <div className="row-meta">{[c.platform !== "manual" ? c.platformLabel : null, c.channel, dates(c)].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td data-label="Status">
                        <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                          <Badge tone={s.tone}>{s.label}</Badge>
                          {c.runningUnapproved ? <Badge tone="warning">Live, not approved</Badge> : null}
                        </span>
                      </td>
                      <td data-label="Spend">
                        {formatCurrency(c.actualSpend)}
                        <div className="row-meta">{c.budget ? `${formatRatio(p.budgetUsed)} of ${formatCurrency(c.budget)}` : "no budget"}</div>
                      </td>
                      <td data-label="Leads">
                        {formatNumber(p.leads)}
                        <div className="row-meta">
                          {p.platformLeadsPending ? `+${p.platformLeadsPending} in inbox` : `${formatNumber(p.qualified)} qualified`}
                        </div>
                      </td>
                      <td data-label="Won">
                        {formatNumber(p.won)}
                        <div className="row-meta">{p.wonValue ? formatCurrency(p.wonValue) : "—"}</div>
                      </td>
                      <td data-label="Cost per lead">{p.costPerLead == null ? "–" : formatCurrency(p.costPerLead)}</td>
                      <td data-label="Return">
                        {p.roi == null ? "–" : <Badge tone={roiTone(p.roi)}>{formatRoi(p.roi)}</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {total ? <Pagination page={page} total={total} pageSize={PAGE_SIZE} onPageChange={setPage} noun="campaigns" loading={loading} /> : null}

      {openId ? <CampaignDetailModal campaignId={openId} onClose={() => setOpenId(null)} onChanged={load} /> : null}
    </>
  );
}
