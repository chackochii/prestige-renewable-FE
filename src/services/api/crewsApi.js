// Crews of a business unit (Control Centre → Crews): internal installers and
// external contractor teams. Reading needs construction.read or admin.read;
// adding, changing and removing needs admin.update.

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { businessUnitId, type?, includeInactive? } → [{ id, name, type, leadName, members, email, whatsapp, notes, active }] */
export async function listCrews(params) {
  return unwrapList(await apiClient.get("/crews", { params }));
}

/** body: { businessUnitId, name, type: "internal" | "external", members?, leadName?, email?, whatsapp?, notes?, active? } */
export async function createCrew(body) {
  return unwrap(await apiClient.post("/crews", body));
}

export async function updateCrew(id, body) {
  return unwrap(await apiClient.patch(`/crews/${id}`, body));
}

export async function deleteCrew(id) {
  return unwrap(await apiClient.delete(`/crews/${id}`));
}

/** params: { businessUnitId, from?, to? } (YYYY-MM-DD; at most 400 days) → { from, to, days: { [crewId]: { "YYYY-MM-DD": state } }, held: { [crewId]: { "YYYY-MM-DD": [{ id, number, part }] } } } - every crew, internal and external; a free day is absent */
export async function getCrewAvailability(params) {
  return unwrap(await apiClient.get("/crews/availability", { params }));
}

/** days: { "YYYY-MM-DD": "full" | "first" | "second" | "leave" | "unavailable" | "none" } - full / first / second mean the crew is FREE (all day, morning, afternoon); none takes the mark off → { crewId, days } (needs construction.update or admin.update) */
export async function setCrewDays(id, days) {
  return unwrap(await apiClient.put(`/crews/${id}/days`, { days }));
}
