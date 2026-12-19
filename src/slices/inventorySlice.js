// inventory slice: the Inventory page's shared data for the current unit —
// its figures (summary), warehouses, categories and suppliers. Lists that page
// (products, movements, orders) are read by their tabs directly.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import * as api from "@/services/api/inventoryApi";
import { logout } from "./authSlice";

const initialState = {
  unitId: null,
  summary: null,
  warehouses: [],
  categories: [],
  suppliers: [],
  status: "idle",
  error: null,
};

/** Summary, warehouses, categories and suppliers for a unit, in one go. */
export const fetchInventoryBasics = createAsyncThunk("inventory/basics", async (businessUnitId, { rejectWithValue }) => {
  try {
    const [summary, warehouses, categories, suppliers] = await Promise.all([
      api.getInventorySummary({ businessUnitId }),
      api.listWarehouses({ businessUnitId, includeInactive: 1 }),
      api.listCategories({ includeInactive: 0 }),
      api.listSuppliers().catch(() => ({ items: [] })),
    ]);
    return { unitId: businessUnitId, summary, warehouses, categories: categories || [], suppliers: suppliers.items || [] };
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

export const refreshSummary = createAsyncThunk("inventory/summary", async (businessUnitId, { rejectWithValue }) => {
  try {
    return await api.getInventorySummary({ businessUnitId });
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const inventorySlice = createSlice({
  name: "inventory",
  initialState,
  reducers: {
    warehousesChanged(state, action) {
      state.warehouses = action.payload || [];
    },
    categoryAdded(state, action) {
      if (action.payload?.id) state.categories.push(action.payload);
    },
    supplierSaved(state, action) {
      const next = action.payload;
      if (!next?.id) return;
      const at = state.suppliers.findIndex((s) => s.id === next.id);
      if (at >= 0) state.suppliers[at] = next;
      else state.suppliers.push(next);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInventoryBasics.pending, (state, action) => {
        state.status = "loading";
        state.error = null;
        if (state.unitId !== action.meta.arg) Object.assign(state, { summary: null, warehouses: [] });
      })
      .addCase(fetchInventoryBasics.fulfilled, (state, action) => {
        Object.assign(state, action.payload, { status: "succeeded", error: null });
      })
      .addCase(fetchInventoryBasics.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? "Could not load the inventory.";
      })
      .addCase(refreshSummary.fulfilled, (state, action) => {
        state.summary = action.payload;
      })
      .addCase(logout, () => initialState);
  },
});

export const { warehousesChanged, categoryAdded, supplierSaved } = inventorySlice.actions;
export default inventorySlice.reducer;
