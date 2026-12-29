// New lead capture. Opened as /leads/new?referral=<id> from the Referrals page's Create lead, it
// starts filled in from the referred person, and saving marks that referral "Became a lead".

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Clock, MessageSquarePlus, Save, X } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Alert from "@/components/Alert";
import FileDropzone from "@/components/FileDropzone";
import SectionHead from "@/components/SectionHead";
import LeadForm from "@/features/leads/LeadForm";
import { emptyLeadForm, formToPayload, idOrNull, validateLeadForm } from "@/features/leads/leadFormModel";
import { useAppDispatch, useAppSelector } from "@/store";
import {
  addOpportunityHistoryEntry,
  assignEstimator,
  assignSalesperson,
  createLead,
  notifyBusinessOwner,
  uploadOpportunityAttachment,
} from "@/slices/leadsSlice";
import { fetchReferrers } from "@/slices/referralsSlice";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { useUnitUsers } from "@/hooks/useUnitUsers";
import { useNotifications } from "@/hooks/useNotifications";
import { formatDate, todayIso } from "@/helpers/dateTimeHelpers";
import { isBlank } from "@/utils/validators";
import { viewKind } from "@/helpers/imageFile";
import { leadFormFromReferral, referredByLine } from "@/constants/referrals";
import { getClientReferral } from "@/services/api/referrersApi";
import { getErrorMessage } from "@/services/api/client";

export default function NewLeadPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { unit, unitId } = useBusinessUnit();
  const { estimators, sales } = useUnitUsers();
  const referrers = useAppSelector((s) => s.referrals.items);
  const referrersStatus = useAppSelector((s) => s.referrals.status);
  const { notify } = useNotifications();
  const [form, setForm] = useState(emptyLeadForm);
  // The referred person this lead is made from (?referral=fb-12-0 / link-5), if any.
  const [searchParams] = useSearchParams();
  const referralRef = searchParams.get("referral") || "";
  const [referral, setReferral] = useState({ ref: "", data: null, error: "" });
  useEffect(() => {
    if (!referralRef) return undefined;
    let cancelled = false;
    getClientReferral(referralRef)
      .then((data) => {
        if (cancelled) return;
        setReferral({ ref: referralRef, data, error: "" });
        setForm((f) => ({ ...f, ...leadFormFromReferral(data) }));
      })
      .catch((err) => !cancelled && setReferral({ ref: referralRef, data: null, error: getErrorMessage(err, "Could not load the referral.") }));
    return () => {
      cancelled = true;
    };
  }, [referralRef]);
  const fromReferral = referral.data && referral.ref === referralRef ? referral.data : null;
  const referralElsewhere = Boolean(fromReferral && unitId && String(fromReferral.businessUnitId) !== String(unitId));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);
  const [billFiles, setBillFiles] = useState([]);
  const [leadFiles, setLeadFiles] = useState([]);
  // Picked pictures and PDFs open in the file viewer before the lead is saved:
  // each gets a local preview address, made when it is picked and freed when
  // the page closes.
  const previews = useRef(new Map());
  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  const withPreviews = (files) =>
    files.forEach((f) => {
      if (!previews.current.has(f) && viewKind({ mime: f.type, filename: f.name })) previews.current.set(f, URL.createObjectURL(f));
    });
  const pickedList = (files, prefix) =>
    files.map((f, i) => ({ id: `${prefix}-${i}`, filename: f.name, mime: f.type, url: previews.current.get(f), pending: true }));
  // No job-history box on capture any more: "Initial Requirements & Comments" carries that.
  const historyNotes = [];

  useEffect(() => {
    if (referrersStatus === "idle") dispatch(fetchReferrers({ status: "active" }));
  }, [referrersStatus, dispatch]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => {
      if (!e[field]) return e;
      const next = { ...e };
      delete next[field];
      return next;
    });
  };

  const addBills = (files) => {
    withPreviews(files);
    setBillFiles((prev) => [...prev, ...files]);
  };
  const addLeadFiles = (files) => {
    withPreviews(files);
    setLeadFiles((prev) => [...prev, ...files]);
  };


  const submit = async (e) => {
    e.preventDefault();
    const found = validateLeadForm(form, { minDate: todayIso(unit?.timezone) });
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    setSaving(true);
    setSubmitError("");
    try {
      const linked = fromReferral && !referralElsewhere ? { fromReferral: fromReferral.id } : {};
      const created = await dispatch(createLead({ ...formToPayload(form), businessUnitId: unitId, ...linked })).unwrap();
      if (created.referralWarning) notify(created.referralWarning, "danger");

      // Best-effort — the lead is already saved regardless of whether the
      // owner notification goes through.
      try {
        await dispatch(notifyBusinessOwner(created.id)).unwrap();
      } catch {
        notify("Lead saved, but the business owner could not be notified.", "danger");
      }

      // Assignment fields go through their own endpoints, best-effort —
      // the lead itself is already saved by this point.
      try {
        await dispatch(
          assignSalesperson({
            id: created.id,
            body: {
              salespersonId: idOrNull(form.salespersonId),
              reason: isBlank(form.salespersonId) ? form.unassignedReason.trim() : undefined,
            },
          }),
        ).unwrap();
        if (isBlank(form.salespersonId) && !isBlank(form.unassignedReason)) {
          try {
            await dispatch(
              addOpportunityHistoryEntry({
                id: created.id,
                body: { note: `Lead left unassigned - ${form.unassignedReason.trim()}` },
              }),
            ).unwrap();
          } catch {
            notify("Lead saved, but the unassigned reason could not be added to job history.", "danger");
          }
        }
      } catch {
        notify("Lead saved, but the salesperson assignment could not be recorded.", "danger");
      }

      // Every attempt where the client wasn't reached must have its reason
      // recorded in Job History.
      for (const attempt of form.contactAttempts.filter((a) => a.reached === false)) {
        try {
          await dispatch(
            addOpportunityHistoryEntry({
              id: created.id,
              body: {
                note: `Client not contacted (${attempt.method}, ${formatDate(attempt.contactedAt)})${attempt.reason || attempt.notes ? ` - ${attempt.reason || attempt.notes}` : ""}`,
              },
            }),
          ).unwrap();
        } catch {
          notify("Lead saved, but a not-contacted reason could not be added to job history.", "danger");
        }
      }

      if (form.potential === "yes" && !isBlank(form.estimatorId)) {
        try {
          await dispatch(
            assignEstimator({ id: created.id, body: { estimatorId: idOrNull(form.estimatorId) } }),
          ).unwrap();
        } catch {
          notify("Lead saved, but the estimator assignment could not be recorded.", "danger");
        }
      }
      // Bills are captured before the lead exists — upload them best-effort
      // once it's saved, without blocking navigation.
      const uploads = [
        ...billFiles.map((file) => ({ file, category: "bill" })),
        ...leadFiles.map((file) => ({ file, category: "document" })),
      ];
      for (const { file, category } of uploads) {
        try {
          await dispatch(uploadOpportunityAttachment({ id: created.id, category, file })).unwrap();
        } catch {
          notify(`Lead saved, but "${file.name}" could not be uploaded.`, "danger");
        }
      }

      // Job history notes are captured before the lead exists — save them
      // best-effort once it's saved, so they're the first thing an admin
      // sees on the History tab.
      for (const note of historyNotes) {
        try {
          await dispatch(addOpportunityHistoryEntry({ id: created.id, body: { note } })).unwrap();
        } catch {
          notify("Lead saved, but a history note could not be added.", "danger");
        }
      }

      notify(`Lead ${created.number} saved`);
      navigate(`/opportunities/${created.id}`);
    } catch (err) {
      setSubmitError(typeof err === "string" ? err : err?.message || "Could not save the lead.");
    } finally {
      setSaving(false);
    }
  };

  const errorList = [...new Set(Object.values(errors))];

  return (
    <>
      <Link to="/leads" className="btn btn-ghost btn-sm" style={{ marginBottom: 16 }}>
        Back
      </Link>
      <PageHeader
        title="New lead"
        description={`Capture the lead in ${unit?.name ?? "this unit"}. Set a salesperson to unlock the mandatory checklist.`}
      />
      {referralRef && referral.error && referral.ref === referralRef ? (
        <Alert tone="danger" style={{ marginBottom: 16 }}>
          {referral.error} The form is empty; fill it in by hand, or go back to <Link to="/referrers">Referrals</Link>.
        </Alert>
      ) : null}
      {fromReferral ? (
        <Alert tone={referralElsewhere || fromReferral.lead ? "warning" : "info"} style={{ marginBottom: 16 }}>
          From a referral: <strong>{fromReferral.name}</strong>, referred by {referredByLine(fromReferral) || "a client"}.{" "}
          {referralElsewhere
            ? "This referral belongs to another business unit: switch to that unit to link the lead to it. Saving here makes a lead that is not linked to the referral."
            : fromReferral.lead
              ? `This person already became lead ${fromReferral.lead.number}. Saving makes a second lead.`
              : "Check the details and add the site address. Saving marks the referral “Became a lead”."}
        </Alert>
      ) : null}
      <form onSubmit={submit} className="card card-pad" noValidate>
        <LeadForm
          form={form}
          set={set}
          errors={errors}
          estimators={estimators}
          sales={sales}
          referrers={referrers}
          unit={unit}
          minDate={todayIso(unit?.timezone)}
          billFiles={pickedList(billFiles, "bill")}
          onUploadBills={addBills}
          leadFiles={pickedList(leadFiles, "doc")}
          onUploadLeadFiles={addLeadFiles}
        />

        {errorList.length ? (
          <Alert tone="danger" style={{ marginTop: 16 }}>
            Fix {errorList.length} {errorList.length === 1 ? "field" : "fields"} before saving.
            <ul>
              {errorList.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {submitError ? <Alert tone="danger">{submitError}</Alert> : null}
        <button className="btn btn-primary" type="submit" disabled={saving} style={{ marginTop: 16 }}>
          <Save size={16} /> {saving ? "Saving…" : "Save lead"}
        </button>
      </form>
    </>
  );
}
