// Excel export of the unit's jobs and its backup (Control Centre → Export).
// Needs admin.export; each call answers with a .xlsx file.

import { apiClient, unwrap } from "./client";

/** → { reminderDays, units: [{ id, code, name, timezone, jobCount, lastBackup: { at, byName } | null, daysSince, due }] } - the caller's units */
export async function getBackupStatus() {
  return unwrap(await apiClient.get("/opportunities/export/backups"));
}

const filenameOf = (res) => /filename="?([^";]+)"?/i.exec(res.headers?.["content-disposition"] ?? "")?.[1] ?? null;

/**
 * params: { businessUnitId, stage?, lifecycle?, from?, to? } (dates as YYYY-MM-DD, the unit's days).
 * With none of the four filters it is the unit's full backup. → { blob, filename }
 */
export async function exportJobs(params) {
  const res = await apiClient.get("/opportunities/export", { params, responseType: "blob", timeout: 5 * 60 * 1000 });
  return { blob: res.data, filename: filenameOf(res) };
}

/** One job with every stage's records. → { blob, filename } */
export async function exportJob(opportunityId) {
  const res = await apiClient.get(`/opportunities/${opportunityId}/export`, { responseType: "blob", timeout: 2 * 60 * 1000 });
  return { blob: res.data, filename: filenameOf(res) };
}
