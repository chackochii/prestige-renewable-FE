// referrals slice: referrer directory used for lead attribution.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import * as api from "@/services/api/referrersApi";
import { logout } from "./authSlice";

const initialState = {
  items: [],
  status: "idle",
  error: null,
  // The people clients named on their feedback form, for one business unit.
  clientReferrals: { unitId: null, items: [], status: "idle", error: null },
};

export const fetchReferrers = createAsyncThunk("referrals/fetchAll", async (params, { rejectWithValue }) => {
  try {
    return await api.listReferrers(params);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

export const fetchClientReferrals = createAsyncThunk("referrals/fetchClientReferrals", async (businessUnitId, { rejectWithValue }) => {
  try {
    return await api.listClientReferrals({ businessUnitId });
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const referralsSlice = createSlice({
  name: "referrals",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchReferrers.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchReferrers.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.items = action.payload;
      })
      .addCase(fetchReferrers.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload;
      })
      .addCase(fetchClientReferrals.pending, (state, action) => {
        const unitId = action.meta.arg;
        // Another unit's people must not show while this one loads.
        state.clientReferrals = { unitId, items: state.clientReferrals.unitId === unitId ? state.clientReferrals.items : [], status: "loading", error: null };
      })
      .addCase(fetchClientReferrals.fulfilled, (state, action) => {
        if (state.clientReferrals.unitId !== action.meta.arg) return; // the unit was switched meanwhile
        state.clientReferrals = { unitId: action.meta.arg, items: action.payload ?? [], status: "succeeded", error: null };
      })
      .addCase(fetchClientReferrals.rejected, (state, action) => {
        if (state.clientReferrals.unitId !== action.meta.arg) return;
        state.clientReferrals = { unitId: action.meta.arg, items: [], status: "failed", error: action.payload };
      })
      .addCase(logout, () => initialState);
  },
});

export default referralsSlice.reducer;
