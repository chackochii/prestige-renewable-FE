// collaboration slice: cross-department requests and assignments.
//
// Three lists, kept apart because they answer different questions:
//   assigned — what this person has to act on (My Assigned Requests)
//   raised   — what this person is waiting on (Waiting For)
// Both hold one page (the API pages them: newest or most pressing first), with the
// number of requests across every page and, on request, how many are open and overdue.
//   byOpp    — everything on the job currently open, for its stage panels
// plus the one request open in a detail view, with its history.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import * as api from "@/services/api/collaborationApi";
import { logout } from "./authSlice";

const initialState = {
  assigned: [],
  assignedTotal: 0,
  assignedStatus: "idle",
  assignedError: null,
  assignedRequestId: null, // the newest list asked for — an older answer arriving later is dropped
  raised: [],
  raisedTotal: 0,
  raisedStatus: "idle",
  raisedError: null,
  raisedRequestId: null,
  // How many requests are open / overdue in each scope, whatever page or filter is showing (the stat cards).
  counts: { assigned: null, raised: null },
  oppId: null,
  byOpp: [],
  byOppStatus: "idle",
  byOppError: null,
  byOppRequestId: null, // the newest job's list asked for — an older answer arriving later is dropped
  selected: null,
  selectedStatus: "idle",
  selectedError: null,
  selectedRequestId: null, // the newest fetch of the request on screen
  // The request on screen in RequestDetail. Every action's response replaces
  // it (upsert), so the modal shows what the API now holds — the link a
  // site-visit form just got, an upload, a progress update — instead of the
  // row it was opened from.
  open: null,
  history: [],
  historyStatus: "idle",
};

const reject = (err, rejectWithValue) => rejectWithValue(err.message);

export const fetchAssignedRequests = createAsyncThunk(
  "collaboration/fetchAssigned",
  async (params, { rejectWithValue }) => {
    try {
      const result = await api.listRequests({ scope: "assigned", pageSize: 200, ...params });
      return { items: result.items, total: result.total };
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const fetchRaisedRequests = createAsyncThunk(
  "collaboration/fetchRaised",
  async (params, { rejectWithValue }) => {
    try {
      const result = await api.listRequests({ scope: "raised", pageSize: 200, ...params });
      return { items: result.items, total: result.total };
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

/** How many requests are open, and how many of those overdue, in each scope of the unit — counted by the API. */
export const fetchRequestCounts = createAsyncThunk("collaboration/fetchCounts", async (businessUnitId, { rejectWithValue }) => {
  try {
    const [assigned, raised] = await Promise.all(
      ["assigned", "raised"].map((scope) => api.listRequests({ scope, businessUnitId, counts: 1, pageSize: 1 })),
    );
    return { assigned: assigned.counts ?? null, raised: raised.counts ?? null };
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const fetchOpportunityRequests = createAsyncThunk(
  "collaboration/fetchForOpportunity",
  async (opportunityId, { rejectWithValue }) => {
    try {
      return { opportunityId: Number(opportunityId), items: await api.listOpportunityRequests(opportunityId) };
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const fetchRequest = createAsyncThunk("collaboration/fetchOne", async (id, { rejectWithValue }) => {
  try {
    return await api.getRequest(id);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const createRequest = createAsyncThunk(
  "collaboration/create",
  async ({ opportunityId, body }, { rejectWithValue }) => {
    try {
      return await api.createRequest(opportunityId, body);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const updateRequest = createAsyncThunk("collaboration/update", async ({ id, body }, { rejectWithValue }) => {
  try {
    return await api.updateRequest(id, body);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const submitResponse = createAsyncThunk(
  "collaboration/respond",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await api.submitResponse(id, body);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const decideResponse = createAsyncThunk("collaboration/decide", async ({ id, body }, { rejectWithValue }) => {
  try {
    return await api.decideResponse(id, body);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const addProgress = createAsyncThunk("collaboration/progress", async ({ id, body }, { rejectWithValue }) => {
  try {
    return await api.addProgress(id, body);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const uploadRequestAttachment = createAsyncThunk(
  "collaboration/uploadAttachment",
  async ({ id, category, file, documentKey }, { rejectWithValue }) => {
    try {
      return await api.uploadRequestAttachment(id, category, file, documentKey);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const fileAttachmentOnOpportunity = createAsyncThunk(
  "collaboration/fileOnJob",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await api.fileAttachmentOnOpportunity(id, body);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const saveSiteVisitTask = createAsyncThunk(
  "collaboration/siteVisit",
  async ({ id, body }, { rejectWithValue }) => {
    try {
      return await api.saveSiteVisitTask(id, body);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const deleteSiteVisitPhoto = createAsyncThunk(
  "collaboration/siteVisitPhotoDelete",
  async ({ id, photoId }, { rejectWithValue }) => {
    try {
      return await api.deleteSiteVisitPhoto(id, photoId);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  },
);

export const cancelRequest = createAsyncThunk("collaboration/cancel", async ({ id, body }, { rejectWithValue }) => {
  try {
    return await api.cancelRequest(id, body);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const fetchRequestHistory = createAsyncThunk("collaboration/history", async (id, { rejectWithValue }) => {
  try {
    return await api.listRequestHistory(id);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

/** A changed request replaces itself everywhere it is already held. */
const upsert = (state, request) => {
  if (!request?.id) return;
  for (const key of ["assigned", "raised", "byOpp"]) {
    const idx = state[key].findIndex((r) => r.id === request.id);
    if (idx !== -1) state[key][idx] = request;
  }
  if (state.selected?.id === request.id) state.selected = request;
  if (state.open?.id === request.id) state.open = request;
};

const collaborationSlice = createSlice({
  name: "collaboration",
  initialState,
  reducers: {
    selectRequest(state, action) {
      state.selected = action.payload;
      state.selectedStatus = action.payload ? "succeeded" : "idle";
      state.history = [];
      state.historyStatus = "idle";
    },
    /** RequestDetail opening a request: from here on it reads this copy, kept fresh by upsert. */
    openRequest(state, action) {
      state.open = action.payload ?? null;
    },
    /** RequestDetail closing — only if the one open is still this one. */
    closeRequest(state, action) {
      if (state.open?.id === action.payload) state.open = null;
    },
    clearSelectedRequest(state) {
      state.selected = null;
      state.selectedStatus = "idle";
      state.selectedError = null;
      state.history = [];
      state.historyStatus = "idle";
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAssignedRequests.pending, (state, action) => {
        state.assignedStatus = "loading";
        state.assignedError = null;
        state.assignedRequestId = action.meta.requestId;
      })
      .addCase(fetchAssignedRequests.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.assignedRequestId) return;
        state.assignedStatus = "succeeded";
        state.assigned = action.payload?.items ?? [];
        state.assignedTotal = action.payload?.total ?? 0;
      })
      .addCase(fetchAssignedRequests.rejected, (state, action) => {
        if (action.meta.requestId !== state.assignedRequestId) return;
        state.assignedStatus = "failed";
        state.assignedError = action.payload;
      })
      .addCase(fetchRaisedRequests.pending, (state, action) => {
        state.raisedStatus = "loading";
        state.raisedError = null;
        state.raisedRequestId = action.meta.requestId;
      })
      .addCase(fetchRaisedRequests.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.raisedRequestId) return;
        state.raisedStatus = "succeeded";
        state.raised = action.payload?.items ?? [];
        state.raisedTotal = action.payload?.total ?? 0;
      })
      .addCase(fetchRaisedRequests.rejected, (state, action) => {
        if (action.meta.requestId !== state.raisedRequestId) return;
        state.raisedStatus = "failed";
        state.raisedError = action.payload;
      })
      .addCase(fetchRequestCounts.fulfilled, (state, action) => {
        state.counts = action.payload;
      })
      .addCase(fetchOpportunityRequests.pending, (state, action) => {
        // Another job: its requests, not the last job's, from the start.
        if (Number(action.meta.arg) !== state.oppId) state.byOpp = [];
        state.byOppStatus = "loading";
        state.byOppError = null;
        state.oppId = Number(action.meta.arg);
        state.byOppRequestId = action.meta.requestId;
      })
      .addCase(fetchOpportunityRequests.fulfilled, (state, action) => {
        // Asked for before the newest (two jobs opened in quick succession): out of date.
        if (action.meta.requestId !== state.byOppRequestId) return;
        state.byOppStatus = "succeeded";
        state.oppId = action.payload.opportunityId;
        state.byOpp = action.payload.items || [];
      })
      .addCase(fetchOpportunityRequests.rejected, (state, action) => {
        if (action.meta.requestId !== state.byOppRequestId) return;
        state.byOppStatus = "failed";
        state.byOppError = action.payload;
        state.byOpp = [];
      })
      .addCase(fetchRequest.pending, (state, action) => {
        state.selectedStatus = "loading";
        state.selectedError = null;
        state.selectedRequestId = action.meta.requestId;
      })
      .addCase(fetchRequest.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.selectedRequestId) return;
        state.selectedStatus = "succeeded";
        state.selected = action.payload;
      })
      .addCase(fetchRequest.rejected, (state, action) => {
        if (action.meta.requestId !== state.selectedRequestId) return;
        state.selectedStatus = "failed";
        state.selectedError = action.payload;
      })
      .addCase(createRequest.fulfilled, (state, action) => {
        const request = action.payload;
        if (!request?.id) return;
        // A list reloaded meanwhile may already hold it — never twice.
        if (!state.raised.some((row) => row.id === request.id)) state.raised.unshift(request);
        if (state.oppId && Number(request.opportunityId) === state.oppId && !state.byOpp.some((row) => row.id === request.id)) state.byOpp.unshift(request);
      })
      .addCase(updateRequest.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(submitResponse.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(decideResponse.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(addProgress.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(saveSiteVisitTask.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(deleteSiteVisitPhoto.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(cancelRequest.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(uploadRequestAttachment.fulfilled, (state, action) => upsert(state, action.payload?.request))
      .addCase(fileAttachmentOnOpportunity.fulfilled, (state, action) => upsert(state, action.payload))
      .addCase(fetchRequestHistory.pending, (state) => {
        state.historyStatus = "loading";
      })
      .addCase(fetchRequestHistory.fulfilled, (state, action) => {
        state.historyStatus = "succeeded";
        state.history = action.payload || [];
      })
      .addCase(fetchRequestHistory.rejected, (state) => {
        state.historyStatus = "failed";
        state.history = [];
      })
      .addCase(logout, () => initialState);
  },
});

export const { selectRequest, clearSelectedRequest, openRequest, closeRequest } = collaborationSlice.actions;

/** Requests on one job, only when the store holds that job's list. */
export const selectOpportunityRequests = (state, opportunityId) =>
  state.collaboration.oppId === Number(opportunityId) ? state.collaboration.byOpp : [];

export default collaborationSlice.reducer;
