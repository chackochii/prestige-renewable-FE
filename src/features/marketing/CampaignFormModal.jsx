// Changes to a campaign's brief (campaigns are made by the Google Ads sync,
// never here). What can change follows the status:
// a draft or rejected brief all of it; an approved campaign its spend, end
// date and ad-platform link; a closed one its final spend. A synced Google
// Ads campaign's spend comes from Google and is not typed in.

import { useState } from "react";
import Modal from "@/components/Modal";
import Field from "@/components/Field";
import Alert from "@/components/Alert";
import NumberInput from "@/components/NumberInput";
import { getErrorMessage } from "@/services/api/client";
import { updateCampaign } from "@/services/api/marketingApi";
import { CAMPAIGN_PLATFORMS, CHANNEL_SUGGESTIONS, EDITABLE_WHEN } from "./campaignOptions";

const str = (value) => (value === null || value === undefined ? "" : String(value));

const initialForm = (campaign) => ({
  name: str(campaign?.name),
  channel: str(campaign?.channel),
  audience: str(campaign?.audience),
  objective: str(campaign?.objective),
  brief: str(campaign?.brief),
  budget: campaign ? Number(campaign.budget) || "" : "",
  actualSpend: campaign ? Number(campaign.actualSpend) || "" : "",
  startDate: str(campaign?.startDate),
  endDate: str(campaign?.endDate),
  platform: campaign?.platform || "manual",
  externalCampaignId: str(campaign?.externalCampaignId),
});

export default function CampaignFormModal({ campaign, onClose, onSaved }) {
  const [form, setForm] = useState(() => initialForm(campaign));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const editable = EDITABLE_WHEN[campaign.status] ?? [];
  const can = (field) => editable === "all" || editable.includes(field);
  const spendSynced = campaign.platform === "google_ads" && Boolean(campaign.metricsSyncedAt);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const found = {};
    if (!form.name.trim()) found.name = "Give the campaign a name.";
    if (form.startDate && form.endDate && form.endDate < form.startDate) found.endDate = "End on or after the start date.";
    if (form.platform !== "manual" && form.externalCampaignId && !/^[0-9A-Za-z_-]{1,40}$/.test(form.externalCampaignId.trim()))
      found.externalCampaignId = "Paste the campaign id from the ad platform.";
    setErrors(found);
    if (Object.keys(found).length) return;

    const all = {
      name: form.name.trim(),
      channel: form.channel.trim() || null,
      audience: form.audience.trim() || null,
      objective: form.objective.trim() || null,
      brief: form.brief.trim() || null,
      budget: form.budget === "" ? 0 : form.budget,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      platform: form.platform,
      externalCampaignId: form.platform === "manual" ? null : form.externalCampaignId.trim() || null,
      ...(spendSynced ? {} : { actualSpend: form.actualSpend === "" ? 0 : form.actualSpend }),
    };
    // Only what this status may change; the server would refuse the rest.
    const body = Object.fromEntries(Object.entries(all).filter(([key]) => can(key)));

    setSaving(true);
    setError("");
    try {
      onSaved?.(await updateCampaign(campaign.id, body));
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the campaign."));
      if (err.errors) setErrors(Object.fromEntries(err.errors.filter((e) => e.field).map((e) => [e.field, e.message])));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Edit ${campaign.name}`}
      body={
        editable === "all"
          ? "Fill in the brief, then send it for approval. Only approved campaigns can be picked as a lead's source."
          : "This campaign is underway: the brief stays as it was approved."
      }
      className="wide"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </>
      }
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="form-grid">
        <Field label="Campaign name" required error={errors.name} className="span-2">
          <input value={form.name} disabled={!can("name")} maxLength={200} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Battery rebate — Western Sydney, summer" />
        </Field>
        <Field label="Channel" error={errors.channel}>
          <input list="campaign-channels" value={form.channel} disabled={!can("channel")} maxLength={255} onChange={(e) => set("channel", e.target.value)} placeholder="Where it runs" />
          <datalist id="campaign-channels">
            {CHANNEL_SUGGESTIONS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Audience" error={errors.audience}>
          <input value={form.audience} disabled={!can("audience")} maxLength={255} onChange={(e) => set("audience", e.target.value)} placeholder="Who it is for" />
        </Field>
        <Field label="Objective" hint="needed for approval" error={errors.objective} className="span-2">
          <input value={form.objective} disabled={!can("objective")} maxLength={255} onChange={(e) => set("objective", e.target.value)} placeholder="e.g. 40 qualified home-battery leads" />
        </Field>
        <Field label="Brief" error={errors.brief} className="span-2">
          <textarea rows={4} value={form.brief} disabled={!can("brief")} onChange={(e) => set("brief", e.target.value)} placeholder="Offer, message, creative, locations, anything the approver should know" />
        </Field>
        <Field label="Budget (AUD)" hint="needed for approval" error={errors.budget}>
          <NumberInput value={form.budget} min={0} step={100} disabled={!can("budget")} onChange={(v) => set("budget", v)} />
        </Field>
        <Field
          label="Spend so far (AUD)"
          hint={spendSynced ? "synced from Google Ads" : form.platform === "google_ads" ? "Google Ads fills this in once synced" : undefined}
          error={errors.actualSpend}
        >
          <NumberInput value={form.actualSpend} min={0} step={10} disabled={spendSynced || !can("actualSpend")} onChange={(v) => set("actualSpend", v)} />
        </Field>
        <Field label="Starts" hint="needed for approval" error={errors.startDate}>
          <input type="date" value={form.startDate} disabled={!can("startDate")} onChange={(e) => set("startDate", e.target.value)} />
        </Field>
        <Field label="Ends" error={errors.endDate}>
          <input type="date" value={form.endDate} min={form.startDate || undefined} disabled={!can("endDate")} onChange={(e) => set("endDate", e.target.value)} />
        </Field>
        <Field label="Ad platform" hint="leads from its ads attribute themselves" error={errors.platform}>
          <select value={form.platform} disabled={!can("platform")} onChange={(e) => set("platform", e.target.value)}>
            {CAMPAIGN_PLATFORMS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        {form.platform !== "manual" ? (
          <Field label="Platform campaign id" hint="from the ad platform; Google Ads sync can link it for you" error={errors.externalCampaignId}>
            <input
              value={form.externalCampaignId}
              disabled={!can("externalCampaignId")}
              maxLength={40}
              inputMode="numeric"
              onChange={(e) => set("externalCampaignId", e.target.value)}
              placeholder="e.g. 21874563210"
            />
          </Field>
        ) : null}
      </div>
    </Modal>
  );
}
