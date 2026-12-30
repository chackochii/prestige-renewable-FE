// Inventory: products and the unit's stock, warehouses, stock movements,
// write-offs, serial numbers, job reservations, and purchase orders raised
// from what the jobs need. Guarded server-side by inventory.* (the price list
// is open to everyone signed in — the quote builder reads it).

import { apiClient, unwrap, unwrapList } from "./client";

/** params: { businessUnitId } → [{ key: "product:<id>", name, unit, category, brands: [{ name, unitPrice }], stock }] */
export async function getPriceList(params) {
  return unwrap(await apiClient.get("/inventory/price-list", { params }));
}

/** params: { businessUnitId } → { products, lowStock, outOfStock, pendingWriteOffs, openOrders, awaitingApproval, stockValue? } */
export async function getInventorySummary(params) {
  return unwrap(await apiClient.get("/inventory/summary", { params }));
}

// ---- Products --------------------------------------------------------------------

/** params: { businessUnitId, search?, categoryId?, lowStock?, includeInactive?, page?, pageSize? } → { items, total, page, pageSize, summary } */
export async function listProducts(params) {
  return unwrapList(await apiClient.get("/inventory/products", { params }));
}

export async function getProduct(id, params) {
  return unwrap(await apiClient.get(`/inventory/products/${id}`, { params }));
}

export async function createProduct(body) {
  return unwrap(await apiClient.post("/inventory/products", body));
}

export async function updateProduct(id, body) {
  return unwrap(await apiClient.patch(`/inventory/products/${id}`, body));
}

/** → { deleted } or { deactivated } (a product with stock history stays, inactive) */
export async function deleteProduct(id) {
  return unwrap(await apiClient.delete(`/inventory/products/${id}`));
}

/** Product categories (shared with the equipment price list). params: { kind?, includeInactive? } */
export async function listCategories(params = {}) {
  return unwrap(await apiClient.get("/equipment-categories", { params }));
}

/** body: { name, kind?: equipment | service, description? } — needs equipment.update */
export async function createCategory(body) {
  return unwrap(await apiClient.post("/equipment-categories", body));
}

// ---- Suppliers (shared with procurement) ---------------------------------------------

/** params: { search?, includeInactive?, page?, pageSize? } → { items, total } */
export async function listSuppliers(params = {}) {
  return unwrapList(await apiClient.get("/suppliers", { params: { pageSize: 200, ...params } }));
}

/** body: { name, contactName?, email?, phone?, address?, abn?, website?, notes? } — needs equipment.update */
export async function createSupplier(body) {
  return unwrap(await apiClient.post("/suppliers", body));
}

export async function deleteSupplier(id) {
  return unwrap(await apiClient.delete(`/suppliers/${id}`));
}

export async function updateSupplier(id, body) {
  return unwrap(await apiClient.patch(`/suppliers/${id}`, body));
}

/** body: { supplierId, unitCost, supplierSku?, leadTimeDays?, minOrderQty? } — the product's price from a supplier (equipment.update) */
export async function setSupplierPrice(productId, body) {
  return unwrap(await apiClient.post(`/equipment/${productId}/suppliers`, body));
}

// ---- Warehouses -------------------------------------------------------------------------

/** params: { businessUnitId, includeInactive? } */
export async function listWarehouses(params) {
  return unwrap(await apiClient.get("/inventory/warehouses", { params }));
}

/** body: { businessUnitId, name, code?, kind?: warehouse | vehicle | site_store, address?, isDefault? } */
export async function createWarehouse(body) {
  return unwrap(await apiClient.post("/inventory/warehouses", body));
}

/** body: { name?, code?, kind?, address?, isDefault?, isActive? } */
export async function updateWarehouse(id, body) {
  return unwrap(await apiClient.patch(`/inventory/warehouses/${id}`, body));
}

// ---- Movements --------------------------------------------------------------------------

/** params: { businessUnitId, productId?, warehouseId?, opportunityId?, kind?, status?, page?, pageSize? } → { items, total, pendingWriteOffs } */
export async function listMovements(params) {
  return unwrapList(await apiClient.get("/inventory/movements", { params }));
}

/** kind: receive | issue | return | transfer | adjust | write-off */
export async function recordMovement(kind, body) {
  return unwrap(await apiClient.post(`/inventory/movements/${kind}`, body));
}

/** body: { outcome: approved | rejected, reason? } on a pending write-off */
export async function decideWriteOff(id, body) {
  return unwrap(await apiClient.post(`/inventory/movements/${id}/decision`, body));
}

/** params: { businessUnitId, productId?, status?, opportunityId?, search? } */
export async function listSerials(params) {
  return unwrap(await apiClient.get("/inventory/serials", { params }));
}

// ---- Jobs -------------------------------------------------------------------------------

/** params: { businessUnitId, page, pageSize } → { items, total, page, pageSize }: jobs being supplied with their stock totals */
export async function listStockJobs(params) {
  return unwrapList(await apiClient.get("/inventory/jobs", { params }));
}

/** params: { businessUnitId } → every job being supplied, named only (no stock figures) — for pickers. */
export async function listStockJobNames(params) {
  return unwrap(await apiClient.get("/inventory/jobs", { params: { ...params, brief: 1 } }));
}

/** → { job, lines, holds, serials, ready } */
export async function getJobStock(opportunityId) {
  return unwrap(await apiClient.get(`/inventory/jobs/${opportunityId}`));
}

/** body: { boqKey?, warehouseId? } */
export async function reserveJobStock(opportunityId, body = {}) {
  return unwrap(await apiClient.post(`/inventory/jobs/${opportunityId}/reserve`, body));
}

/** body: { boqKey? } */
export async function releaseJobStock(opportunityId, body = {}) {
  return unwrap(await apiClient.post(`/inventory/jobs/${opportunityId}/release`, body));
}

/** body: { lines?: [{ reservationId, quantity?, serials? }] } */
export async function issueJobStock(opportunityId, body = {}) {
  return unwrap(await apiClient.post(`/inventory/jobs/${opportunityId}/issue`, body));
}

// ---- Purchase orders ----------------------------------------------------------------------

/** params: { businessUnitId } → { suppliers: [{ supplier, lines }], totals } */
export async function getToOrder(params) {
  return unwrap(await apiClient.get("/inventory/to-order", { params }));
}

/** params: { businessUnitId, status?, source?, supplierId?, search? } → { items, counts } */
export async function listPurchaseOrders(params) {
  return unwrapList(await apiClient.get("/inventory/purchase-orders", { params }));
}

export async function getPurchaseOrder(id) {
  return unwrap(await apiClient.get(`/inventory/purchase-orders/${id}`));
}

/** body: { businessUnitId, supplierId, lines: [{ productId, quantity, unitCost?, allocations? }], warehouseId? | deliveryOpportunityId?, eta?, notes? } */
export async function createPurchaseOrder(body) {
  return unwrap(await apiClient.post("/inventory/purchase-orders", body));
}

export async function updatePurchaseOrder(id, body) {
  return unwrap(await apiClient.patch(`/inventory/purchase-orders/${id}`, body));
}

export async function deletePurchaseOrder(id) {
  await apiClient.delete(`/inventory/purchase-orders/${id}`);
}

/** A sent order through the supplier's link (no sign-in): the read-only copy the page draws its PDF from. */
export async function getPublicPurchaseOrder(token) {
  return unwrap(await apiClient.get(`/public/purchase-orders/${encodeURIComponent(token)}`));
}

/** The supplier's answer from their link: { decision: "accept" | "reject", name, note?, deliveryDate? } → the order as they see it, answered. */
export async function respondToPurchaseOrder(token, body) {
  return unwrap(await apiClient.post(`/public/purchase-orders/${encodeURIComponent(token)}/respond`, body));
}

/** The supplier's quote file on an order, before it is sent as a purchase order (replaces any earlier one) → the order. */
export async function uploadPurchaseOrderQuote(id, file) {
  const body = new FormData();
  body.append("file", file);
  return unwrap(await apiClient.post(`/inventory/purchase-orders/${id}/quote-file`, body, { headers: { "Content-Type": "multipart/form-data" }, timeout: 120000 }));
}

export async function removePurchaseOrderQuote(id) {
  return unwrap(await apiClient.delete(`/inventory/purchase-orders/${id}/quote-file`));
}

/** The quote file itself, fetched with the person's sign-in. */
export async function fetchPurchaseOrderQuoteBlob(id) {
  return (await apiClient.get(`/inventory/purchase-orders/${id}/quote-file`, { responseType: "blob", timeout: 60000 })).data;
}

/**
 * action: request-quote | quote | approve | send | link | reopen | status | receive.
 * quote takes { lines: [{ lineId, quantity, unitCost }], extras?, supplierQuoteRef? }; send and link also return linkToken, the supplier's link.
 */
export async function purchaseOrderAction(id, action, body = {}) {
  return unwrap(await apiClient.post(`/inventory/purchase-orders/${id}/${action}`, body));
}
