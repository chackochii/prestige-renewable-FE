// The quote builder's price list: every active inventory product with its
// sales price and the unit's free stock ({ key: "product:<id>", name, unit,
// brands: [{ name, unitPrice }], stock }). Stock moves all the time (a delivery
// is received, a job is issued), so the list is read again whenever a screen
// that shows it opens or the tab is revisited (hooks/usePriceList). The list
// already on screen stays put while it reloads, so a refresh never blanks it.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { getPriceList } from "@/services/api/inventoryApi";
import { logout } from "./authSlice";

// requestId: the request whose answer is wanted. A reply from any other (a unit left behind, a screen
// closed, a sign-out in between) is dropped rather than overwriting what is on screen.
const initialState = { items: [], unitId: null, status: "idle", error: null, refreshing: false, fetchedAt: 0, requestId: null };

export const fetchPriceList = createAsyncThunk(
  "priceList/fetch",
  async (businessUnitId, { rejectWithValue }) => {
    try {
      return await getPriceList(businessUnitId ? { businessUnitId } : {});
    } catch (err) {
      return rejectWithValue(err.message);
    }
  },
  {
    // One request at a time per unit: three screens asking at once share it.
    condition: (businessUnitId, { getState }) => {
      const s = getState().priceList;
      return !(s.refreshing && s.unitId === (businessUnitId ?? null));
    },
  },
);

const priceListSlice = createSlice({
  name: "priceList",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPriceList.pending, (state, action) => {
        const unitId = action.meta.arg ?? null;
        const sameList = state.unitId === unitId && state.items.length > 0;
        // Another unit's stock must never show under this one: start clean. The same unit's list is refreshed quietly.
        if (!sameList) {
          state.items = [];
          state.status = "loading";
        }
        state.refreshing = true;
        state.error = null;
        state.unitId = unitId;
        state.requestId = action.meta.requestId;
      })
      .addCase(fetchPriceList.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.requestId) return; // not the list now wanted
        state.status = "succeeded";
        state.items = action.payload || [];
        state.refreshing = false;
        state.fetchedAt = Date.now();
      })
      .addCase(fetchPriceList.rejected, (state, action) => {
        if (action.meta.requestId !== state.requestId) return;
        // A quiet refresh that fails keeps the list that is on screen; only a first load shows the failure.
        state.status = state.items.length ? "succeeded" : "failed";
        state.error = action.payload ?? "Could not load the products.";
        state.refreshing = false;
      })
      .addCase(logout, () => initialState);
  },
});

export default priceListSlice.reducer;
