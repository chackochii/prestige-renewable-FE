// Administration → Export. The unit's jobs as an Excel workbook: the whole
// unit (the backup) or narrowed by stage, status and the day the job was
// created. Needs admin.export; the API checks it and the unit again.

import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import AdminNav from "@/components/AdminNav";
import Alert from "@/components/Alert";
import Badge from "@/components/Badge";
import Card from "@/components/Card";
import EmptyState from "@/components/EmptyState";
import Field from "@/components/Field";
import LoadingState from "@/components/LoadingState";
import PageHeader from "@/components/PageHeader";
import { LIFECYCLES, STAGES } from "@/constants/stages";
import { formatDate } from "@/helpers/dateTimeHelpers";
import { saveBlob } from "@/helpers/download";
import { useBusinessUnit } from "@/hooks/useBusinessUnit";
import { getErrorMessage } from "@/services/api/client";
import { exportJobs, getBackupStatus } from "@/services/api/exportApi";

const today = (timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()); // YYYY-MM-DD in the unit's day

export default function ExportPage() {
  const { unitId: currentUnitId } = useBusinessUnit();
  const [status, setStatus] = useState({ loading: true, error: "", reminderDays: 0, units: [] });
  const [filters, setFilters] = useState({ unitId: "", stage: "", lifecycle: "", from: "", to: "" });
  const [busy, setBusy] = useState(""); // "backup-<unit id>" or "filtered"
  const [message, setMessage] = useState({ tone: "", text: "" });

  const load = useCallback(async () => {
    try {
      const data = await getBackupStatus();
      setStatus({ loading: false, error: "", reminderDays: data.reminderDays, units: data.units });
    } catch (err) {
      setStatus((s) => ({ ...s, loading: false, error: getErrorMessage(err, "Could not load the backup status.") }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const units = status.units;
  const unitId = Number(filters.unitId || (units.some((u) => u.id === currentUnitId) ? currentUnitId : units[0]?.id));
  const unit = units.find((u) => u.id === unitId);
  const set = (change) => setFilters((f) => ({ ...f, ...change }));
  const badRange = filters.from && filters.to && filters.from > filters.to;

  const download = async (key, target, params) => {
    setBusy(key);
    setMessage({ tone: "", text: "" });
    try {
      const { blob, filename } = await exportJobs({ businessUnitId: target.id, ...params });
      saveBlob(blob, filename || `${target.code}-export-${today(target.timezone)}.xlsx`);
      setMessage({ tone: "success", text: `Downloaded ${filename || "the workbook"}.` });
      if (!Object.keys(params).length) load(); // a full backup resets the reminder
    } catch (err) {
      setMessage({ tone: "danger", text: getErrorMessage(err, "The export could not be made. Please try again.") });
    } finally {
      setBusy("");
    }
  };

  const filtered = () =>
    download("filtered", unit, {
      ...(filters.stage ? { stage: filters.stage } : {}),
      ...(filters.lifecycle ? { lifecycle: filters.lifecycle } : {}),
      ...(filters.from ? { from: filters.from } : {}),
      ...(filters.to ? { to: filters.to } : {}),
    });

  return (
    <>
      <PageHeader title="Control Centre" />
      <AdminNav />
      {status.error ? <Alert tone="danger">{status.error}</Alert> : null}
      {message.text ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {status.loading ? (
        <LoadingState label="Loading…" />
      ) : !units.length ? (
        <EmptyState title="No business unit to export" body="You are not assigned to a business unit." />
      ) : (
        <>
          <Card title="Export jobs to Excel" icon={<Download size={16} />}>
            <p className="sub">Every lead and job in the unit with its records, one sheet per kind. Leave the filters empty to export everything.</p>
            <div className="form-grid">
              {units.length > 1 ? (
                <Field label="Business unit">
                  <select value={unitId} onChange={(e) => set({ unitId: e.target.value })}>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label="Stage">
                <select value={filters.stage} onChange={(e) => set({ stage: e.target.value })}>
                  <option value="">All stages</option>
                  {STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select value={filters.lifecycle} onChange={(e) => set({ lifecycle: e.target.value })}>
                  <option value="">All</option>
                  {Object.entries(LIFECYCLES).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Created from">
                <input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} />
              </Field>
              <Field label="Created to" error={badRange ? "Before the start date." : ""}>
                <input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} />
              </Field>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="btn btn-primary" disabled={Boolean(busy) || badRange || !unit} onClick={filtered}>
                <Download size={14} /> {busy === "filtered" ? "Preparing…" : "Download Excel"}
              </button>
            </div>
            <p className="row-meta">An export holds up to 5,000 jobs. For more, choose a stage or a shorter date range and export in parts. Uploaded files are linked from the workbook, not inside it.</p>
          </Card>

          <Card title="Backup" style={{ marginTop: 16 }}>
            <p className="sub">
              A full backup is an export with no filters.
              {status.reminderDays ? ` You are reminded when a unit has gone ${status.reminderDays} days without one.` : ""}
            </p>
            <div className="table-wrap">
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Business unit</th>
                    <th>Jobs</th>
                    <th>Last full backup</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {units.map((u) => (
                    <tr key={u.id}>
                      <td data-label="Business unit">
                        <div className="row-title">{u.name}</div>
                        <div className="row-meta">{u.code}</div>
                      </td>
                      <td data-label="Jobs">{u.jobCount}</td>
                      <td data-label="Last full backup">
                        {u.lastBackup ? formatDate(u.lastBackup.at, { withTime: true, timeZone: u.timezone }) : "Never"}
                        {u.lastBackup?.byName ? ` by ${u.lastBackup.byName}` : ""}{" "}
                        {u.jobCount ? u.due ? <Badge tone="warning">Due</Badge> : <Badge tone="success">Up to date</Badge> : null}
                      </td>
                      <td data-label="" style={{ textAlign: "right" }}>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(busy) || !u.jobCount} onClick={() => download(`backup-${u.id}`, u, {})}>
                          <Download size={14} /> {busy === `backup-${u.id}` ? "Preparing…" : "Download full backup"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
