// The quote builder's price list: every active inventory product with its
// sales price and the unit's free stock ({ key: "product:<id>", name, unit,
// brands: [{ name, unitPrice }], stock }). Fetched once per business unit.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { getPriceList } from "@/services/api/inventoryApi";
import { logout } from "./authSlice";

const initialState = { items: [], unitId: null, status: "idle", error: null };

export const fetchPriceList = createAsyncThunk("priceList/fetch", async (businessUnitId, { rejectWithValue }) => {
  try {
    return await getPriceList(businessUnitId ? { businessUnitId } : {});
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const priceListSlice = createSlice({
  name: "priceList",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPriceList.pending, (state, action) => {
        state.status = "loading";
        state.error = null;
        state.unitId = action.meta.arg ?? null;
      })
      .addCase(fetchPriceList.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.items = action.payload || [];
      })
      .addCase(fetchPriceList.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? "Could not load the products.";
      })
      .addCase(logout, () => initialState);
  },
});

export default priceListSlice.reducer;
