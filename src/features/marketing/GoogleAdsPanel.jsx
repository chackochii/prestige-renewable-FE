// The unit's Google Ads connection on the Marketing page: sign in with
// Google, pick the ad account, sync spend and lead form submissions.
//
// Signing in leaves the app: the browser goes to Google and comes back to
// /marketing?googleAdsCode=…&googleAdsState=… (or ?googleAdsError=…). The
// panel finishes the sign-in with that code — once: a code works one time —
// and takes it out of the address bar.

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Link2, LogOut, RefreshCw } from "lucide-react";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import Modal from "@/components/Modal";
import LoadingState from "@/components/LoadingState";
import { PERMISSIONS } from "@/constants/permissions";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { useAuth } from "@/hooks/useAuth";
import { useAppDispatch, useAppSelector } from "@/store";
import { fetchGoogleAdsStatus, googleAdsConnectionChanged } from "@/slices/marketingSlice";
import { getErrorMessage } from "@/services/api/client";
import {
  chooseGoogleAdsAccount,
  completeGoogleAdsSignIn,
  listGoogleAdsAccounts,
  signOutGoogleAds,
  startGoogleAdsSignIn,
  syncGoogleAds,
} from "@/services/api/marketingApi";

const small = { fontSize: "calc(13px * var(--text-scale))", color: "var(--ink-soft)" };

function AccountPicker({ connection, onClose, onChosen }) {
  const [accounts, setAccounts] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  useEffect(() => {
    let alive = true;
    listGoogleAdsAccounts(connection.id)
      .then((list) => alive && setAccounts(list))
      .catch((err) => alive && setError(getErrorMessage(err, "Could not list the Google Ads accounts.")));
    return () => {
      alive = false;
    };
  }, [connection.id]);

  const choose = async (account) => {
    setSaving(account.customerId);
    setError("");
    try {
      onChosen(await chooseGoogleAdsAccount(connection.id, { customerId: account.customerId, loginCustomerId: account.loginCustomerId }));
    } catch (err) {
      setError(getErrorMessage(err, "Could not use that account."));
      setSaving("");
    }
  };

  return (
    <Modal title="Choose the Google Ads account" body={`Accounts ${connection.googleAds?.googleAccountEmail || "this Google sign-in"} can open.`} confirmClose={false} onClose={onClose}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!accounts && !error ? <LoadingState label="Asking Google…" /> : null}
      {accounts && !accounts.length ? <p style={small}>This Google user cannot open any Google Ads account.</p> : null}
      {accounts?.length ? (
        <div className="table-wrap">
          <table className="table stack">
            <tbody>
              {accounts.map((account) => (
                <tr key={account.customerId}>
                  <td data-label="Account">
                    <div className="row-title">{account.name || "Unnamed account"}</div>
                    <div className="row-meta">
                      {account.customerId}
                      {account.currencyCode ? ` · ${account.currencyCode}` : ""}
                      {account.loginCustomerId ? ` · through manager ${account.loginCustomerId}` : ""}
                    </div>
                  </td>
                  <td data-label="" style={{ textAlign: "right" }}>
                    {account.selectable ? (
                      <button type="button" className="btn btn-sm btn-primary" disabled={Boolean(saving)} onClick={() => choose(account)}>
                        {saving === account.customerId ? "Saving…" : account.customerId === connection.googleAds?.customerId ? "In use" : "Use"}
                      </button>
                    ) : (
                      <Badge tone="neutral">Manager account</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Modal>
  );
}

const syncSummary = (result) =>
  (result?.connections || [])
    .map((c) => {
      if (c.error && !c.campaigns && !c.leads) return `${c.name}: ${c.error}`;
      const parts = [];
      if (c.campaigns) parts.push(`${c.campaigns.campaigns} campaign(s)${c.campaigns.created ? `, ${c.campaigns.created} new brief(s)` : ""} over ${c.campaigns.days} day(s)`);
      if (c.leads) parts.push(`${c.leads.created} new lead(s)`);
      if (c.error) parts.push(`problem: ${c.error}`);
      return `${c.name}: ${parts.join(" · ")}`;
    })
    .join("\n");

export default function GoogleAdsPanel({ unitId, onSynced }) {
  const dispatch = useAppDispatch();
  const { hasAnyPermission, hasPermission } = useAuth();
  const { setup, connections, status, error } = useAppSelector((s) => s.marketing.googleAds);
  const [params, setParams] = useSearchParams();
  const [notice, setNotice] = useState(null); // { tone, text }
  const [busy, setBusy] = useState("");
  const [picking, setPicking] = useState(null);
  const finishing = useRef(false);

  const canManage = hasAnyPermission([PERMISSIONS.MARKETING_UPDATE, PERMISSIONS.ADMIN_UPDATE]);
  const canSync = hasPermission(PERMISSIONS.MARKETING_UPDATE);

  useEffect(() => {
    if (unitId) dispatch(fetchGoogleAdsStatus(unitId));
  }, [unitId, dispatch]);

  // Back from Google: finish the sign-in once, then clean the address bar.
  useEffect(() => {
    const code = params.get("googleAdsCode");
    const state = params.get("googleAdsState");
    const failed = params.get("googleAdsError");
    if (!code && !failed) return;
    if (finishing.current) return;
    finishing.current = true;
    const next = new URLSearchParams(params);
    ["googleAdsCode", "googleAdsState", "googleAdsError"].forEach((key) => next.delete(key));
    setParams(next, { replace: true });
    if (failed) {
      setNotice({ tone: "danger", text: failed });
      return;
    }
    setBusy("complete");
    completeGoogleAdsSignIn({ code, state })
      .then(({ connection, accountError }) => {
        dispatch(googleAdsConnectionChanged(connection));
        setNotice(
          accountError
            ? { tone: "warning", text: `Signed in to Google as ${connection.googleAds?.googleAccountEmail || "your account"}, but the account could not be read yet: ${accountError}` }
            : { tone: "success", text: `Signed in to Google as ${connection.googleAds?.googleAccountEmail || "your account"} — reporting on ${connection.googleAds?.customerName || connection.googleAds?.customerId}.` }
        );
      })
      .catch((err) => setNotice({ tone: "danger", text: getErrorMessage(err, "Could not finish the Google sign-in.") }))
      .finally(() => setBusy(""));
  }, [params, setParams, dispatch]);

  const signIn = async (connectionId) => {
    setBusy("signin");
    setNotice(null);
    try {
      const { url } = await startGoogleAdsSignIn({ businessUnitId: unitId, connectionId, returnPath: "/marketing" });
      window.location.assign(url);
    } catch (err) {
      setNotice({ tone: "danger", text: getErrorMessage(err, "Could not start the Google sign-in.") });
      setBusy("");
    }
  };

  const signOut = async (connection) => {
    setBusy(`signout-${connection.id}`);
    setNotice(null);
    try {
      const result = await signOutGoogleAds(connection.id);
      dispatch(googleAdsConnectionChanged(result.connection));
      setNotice({ tone: "info", text: `${connection.name} is signed out of Google. Its lead form webhook still works.` });
    } catch (err) {
      setNotice({ tone: "danger", text: getErrorMessage(err, "Could not sign out.") });
    } finally {
      setBusy("");
    }
  };

  const sync = async () => {
    setBusy("sync");
    setNotice(null);
    try {
      const result = await syncGoogleAds({ businessUnitId: unitId });
      const failed = result.connections.some((c) => c.error);
      setNotice({ tone: failed ? "warning" : "success", text: syncSummary(result) || "Synced." });
      dispatch(fetchGoogleAdsStatus(unitId));
      onSynced?.();
    } catch (err) {
      setNotice({ tone: "danger", text: getErrorMessage(err, "The Google Ads sync failed.") });
    } finally {
      setBusy("");
    }
  };

  const signedIn = connections.filter((c) => c.googleAds?.signedIn);
  const notSignedIn = connections.filter((c) => !c.googleAds?.signedIn);

  return (
    <Card
      title="Google Ads"
      sub="Spend, clicks and conversions per campaign, and lead form submissions pulled into the lead inbox."
      actions={
        canSync && signedIn.length ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={sync} disabled={Boolean(busy)}>
            <RefreshCw size={14} /> {busy === "sync" ? "Syncing…" : "Sync now"}
          </button>
        ) : null
      }
      style={{ marginBottom: 20 }}
    >
      {notice ? (
        <Alert tone={notice.tone} style={{ whiteSpace: "pre-line", marginBottom: 12 }}>
          {notice.text}
        </Alert>
      ) : null}
      {busy === "complete" ? <LoadingState label="Finishing the Google sign-in…" /> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {status === "loading" && !setup ? <LoadingState label="Reading the Google Ads connection…" /> : null}

      {setup && !setup.oauthConfigured ? (
        <Alert tone="warning">
          Google sign-in is not set up on the server: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI must be in prestige-be&apos;s .env.
        </Alert>
      ) : null}
      {setup?.oauthConfigured && !setup.developerTokenSet ? (
        <Alert tone="warning" style={{ marginBottom: 12 }}>
          The running backend has no GOOGLE_ADS_DEVELOPER_TOKEN, so Google Ads answers no report yet (sign-in still works). If you have just added it
          to prestige-be&apos;s .env, restart the backend — .env is only read when the server starts. The token is in your Google Ads manager account
          under Tools → API Center.
        </Alert>
      ) : null}

      {signedIn.map((connection) => {
        const g = connection.googleAds;
        return (
          <div key={connection.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", padding: "8px 0" }}>
            <div style={{ minWidth: 0 }}>
              <div className="row-title">
                {g.customerName || connection.name} <Badge tone={connection.isActive ? "success" : "neutral"}>{connection.isActive ? "Connected" : "Switched off"}</Badge>
              </div>
              <div className="row-meta">
                {g.customerId ? `Account ${g.customerId}` : "No account chosen"}
                {g.currencyCode ? ` · ${g.currencyCode}` : ""}
                {g.googleAccountEmail ? ` · signed in as ${g.googleAccountEmail}` : ""}
                {connection.lastSyncAt ? ` · last pulled ${formatDate(connection.lastSyncAt, { withTime: true })}` : " · not pulled yet"}
              </div>
              {connection.lastError ? (
                <div style={{ ...small, marginTop: 4 }}>
                  <Badge tone="danger">Last problem</Badge> {connection.lastError}
                </div>
              ) : null}
            </div>
            {canManage ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(connection)} disabled={Boolean(busy)}>
                  {g.customerId ? "Change account" : "Choose account"}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => signOut(connection)} disabled={Boolean(busy)}>
                  <LogOut size={14} /> {busy === `signout-${connection.id}` ? "Signing out…" : "Sign out"}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      {setup?.oauthConfigured && !signedIn.length && status !== "loading" ? (
        <div style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <p style={{ ...small, margin: 0 }}>
            {notSignedIn.length
              ? `${notSignedIn[0].name} takes lead form webhooks but is not signed in to Google, so no spend is read.`
              : "No Google Ads account is connected to this unit yet."}
            {setup.defaultCustomerId ? ` The server's account is ${setup.defaultCustomerId}.` : ""}
          </p>
          {canManage ? (
            <button type="button" className="btn btn-primary" onClick={() => signIn(notSignedIn[0]?.id)} disabled={Boolean(busy)}>
              <Link2 size={14} /> {busy === "signin" ? "Opening Google…" : "Sign in with Google"}
            </button>
          ) : (
            <span style={small}>Ask a marketing manager or an administrator to connect it.</span>
          )}
        </div>
      ) : null}

      {picking ? (
        <AccountPicker
          connection={picking}
          onClose={() => setPicking(null)}
          onChosen={({ connection, accountError }) => {
            dispatch(googleAdsConnectionChanged(connection));
            setPicking(null);
            setNotice(accountError ? { tone: "warning", text: `Account saved, but Google Ads answered: ${accountError}` } : { tone: "success", text: `Reporting on ${connection.googleAds?.customerName || connection.googleAds?.customerId}.` });
          }}
        />
      ) : null}
    </Card>
  );
}
