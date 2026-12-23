// Labour & Service: the priced list of labour and other services the quote offers.
// Reading needs labour.read; adding labour.create; changing labour.update; taking an
// item off the list labour.delete. The items are products (the same ones the quote's
// price list carries), in a category of kind "service".

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { includeInactive? } → [{ id, code, name, kind, activeItems, … }] */
export async function listLabourCategories(params) {
  return unwrap(await apiClient.get("/labour/categories", { params }));
}

/**
 * params: { search?, categoryId?, includeInactive?, page?, pageSize? }
 * → { items: [{ id, name, brand, unit, description, category: { id, name, kind }, salesPrice, salesPriceIncGst, isActive }], total, page, pageSize }
 */
export async function listLabourItems(params) {
  return unwrapList(await apiClient.get("/labour/items", { params }));
}

/** body: { name, categoryId, salesPrice (ex GST), unit?, brand?, description?, sku? } */
export async function createLabourItem(body) {
  return unwrap(await apiClient.post("/labour/items", body));
}

/** body: any of those, and isActive (false takes it off the list, true puts it back) */
export async function updateLabourItem(id, body) {
  return unwrap(await apiClient.patch(`/labour/items/${id}`, body));
}

/** Takes the item off the list; quotes that already name it keep it. */
export async function removeLabourItem(id) {
  return unwrap(await apiClient.delete(`/labour/items/${id}`));
}
