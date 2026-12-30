// marketing slice: the unit's campaign briefs (with their counts per status
// and the totals across them) and its Google Ads connection — the Marketing
// page's data. One campaign's detail is read by its modal on its own.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import * as api from "@/services/api/marketingApi";
import { logout } from "./authSlice";

const initialState = {
  items: [], // one page of the campaigns
  total: 0, // across every page (of the chosen status tab)
  counts: null, // per status (and "all") across the search and platform, whatever the tab and page
  unapproved: [], // live campaigns without an approved brief, across every page
  totals: null,
  query: null,
  listRequestId: null, // the newest campaigns request; an older answer arriving later is dropped
  status: "idle",
  error: null,
  googleAds: { setup: null, connections: [], unitId: null, status: "idle", error: null },
};

export const fetchCampaigns = createAsyncThunk("marketing/fetchCampaigns", async (params, { rejectWithValue }) => {
  try {
    return { ...(await api.listCampaigns(params)), query: params };
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

export const fetchGoogleAdsStatus = createAsyncThunk("marketing/fetchGoogleAdsStatus", async (businessUnitId, { rejectWithValue }) => {
  try {
    return { ...(await api.getGoogleAdsStatus({ businessUnitId })), unitId: businessUnitId };
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const marketingSlice = createSlice({
  name: "marketing",
  initialState,
  reducers: {
    /** A connection changed by a Google Ads action (sign-in, account, sign-out) — no reload needed. */
    googleAdsConnectionChanged(state, action) {
      const next = action.payload;
      if (!next?.id) return;
      const list = state.googleAds.connections;
      const at = list.findIndex((c) => c.id === next.id);
      if (at >= 0) list[at] = next;
      else list.push(next);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCampaigns.pending, (state, action) => {
        state.status = "loading";
        state.error = null;
        state.query = action.meta.arg ?? null;
        state.listRequestId = action.meta.requestId;
      })
      .addCase(fetchCampaigns.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.listRequestId) return;
        state.status = "succeeded";
        state.items = action.payload.items;
        state.total = action.payload.total ?? action.payload.items.length;
        state.unapproved = action.payload.unapproved ?? [];
        state.counts = action.payload.counts ?? null;
        state.totals = action.payload.totals ?? null;
      })
      .addCase(fetchCampaigns.rejected, (state, action) => {
        if (action.meta.requestId !== state.listRequestId) return;
        state.status = "failed";
        state.error = action.payload ?? "Could not load the campaigns.";
      })
      .addCase(fetchGoogleAdsStatus.pending, (state, action) => {
        state.googleAds.status = "loading";
        state.googleAds.error = null;
        if (state.googleAds.unitId !== action.meta.arg) state.googleAds.connections = [];
      })
      .addCase(fetchGoogleAdsStatus.fulfilled, (state, action) => {
        state.googleAds = { ...action.payload, status: "succeeded", error: null };
      })
      .addCase(fetchGoogleAdsStatus.rejected, (state, action) => {
        state.googleAds.status = "failed";
        state.googleAds.error = action.payload ?? "Could not read the Google Ads connection.";
      })
      .addCase(logout, () => initialState);
  },
});

export const { googleAdsConnectionChanged } = marketingSlice.actions;
export default marketingSlice.reducer;
