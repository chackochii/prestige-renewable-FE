// Procurement & delivery (stage 6): the board (every job at the stage, with a
// summary of how much of its materials is secured) and each job's record by
// opportunity id, from prestige-be. The procurement page and the opportunity
// page's stage-6 panel read the same job entry; every write returns the whole
// job and replaces it.

import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import * as api from "@/services/api/procurementApi";
import { logout } from "./authSlice";

const initialState = {
  board: [],
  boardTotal: 0,
  boardCounts: null,
  boardStatus: "idle",
  boardError: null,
  boardRequestId: null, // the newest board request — an older answer arriving later is dropped
  jobs: {}, // opportunityId → job
  jobStatus: {}, // opportunityId → idle | loading | succeeded | failed
  jobError: {}, // opportunityId → the last failure on that job, cleared by the next success
};

const reject = (err, rejectWithValue) => rejectWithValue(err.message);

export const fetchProcurementBoard = createAsyncThunk("procurement/board", async (params, { rejectWithValue }) => {
  try {
    return await api.getProcurementBoard(params);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

export const fetchProcurementJob = createAsyncThunk("procurement/job", async (opportunityId, { rejectWithValue }) => {
  try {
    return await api.getProcurementJob(opportunityId);
  } catch (err) {
    return reject(err, rejectWithValue);
  }
});

/** A thunk that sends one change and gets the whole job back. */
const jobWrite = (name, call) =>
  createAsyncThunk(`procurement/${name}`, async (arg, { rejectWithValue }) => {
    try {
      return await call(arg);
    } catch (err) {
      return reject(err, rejectWithValue);
    }
  });

export const saveBoq = jobWrite("boq", ({ id, body }) => api.saveBoq(id, body));
export const reserveLine = jobWrite("reserve", ({ id, body }) => api.reserveLine(id, body));
export const secureAllLines = jobWrite("secureAll", ({ id }) => api.secureAll(id));
export const requestAllLines = jobWrite("requestAll", ({ id }) => api.requestAll(id));
export const releaseLine = jobWrite("release", ({ id, body }) => api.releaseLine(id, body));
export const requestStock = jobWrite("request", ({ id, body }) => api.requestStock(id, body));
export const withdrawRequest = jobWrite("withdraw", ({ id, requestId }) => api.withdrawRequest(id, requestId));
export const saveGreenDeal = jobWrite("greenDeal", ({ id, body }) => api.setGreenDeal(id, body));
const WRITES = [saveBoq, reserveLine, secureAllLines, requestAllLines, releaseLine, requestStock, withdrawRequest, saveGreenDeal];

/** One job, fresh from the API, into its entry. */
const putJob = (state, job) => {
  if (!job?.id) return;
  state.jobs[job.id] = job;
  state.jobStatus[job.id] = "succeeded";
  state.jobError[job.id] = null;
};

const procurementSlice = createSlice({
  name: "procurement",
  initialState,
  reducers: {
    clearJobError(state, action) {
      state.jobError[action.payload] = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchProcurementBoard.pending, (state, action) => {
        state.boardStatus = "loading";
        state.boardError = null;
        state.boardRequestId = action.meta.requestId;
      })
      .addCase(fetchProcurementBoard.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.boardRequestId) return;
        state.boardStatus = "succeeded";
        state.board = action.payload?.items ?? [];
        state.boardTotal = action.payload?.total ?? state.board.length;
        state.boardCounts = action.payload?.counts ?? null;
      })
      .addCase(fetchProcurementBoard.rejected, (state, action) => {
        if (action.meta.requestId !== state.boardRequestId) return;
        state.boardStatus = "failed";
        state.boardError = action.payload;
      })
      .addCase(fetchProcurementJob.pending, (state, action) => {
        state.jobStatus[action.meta.arg] = "loading";
      })
      .addCase(fetchProcurementJob.fulfilled, (state, action) => putJob(state, action.payload))
      .addCase(fetchProcurementJob.rejected, (state, action) => {
        state.jobStatus[action.meta.arg] = "failed";
        state.jobError[action.meta.arg] = action.payload;
      })
      .addCase(logout, () => initialState);
    for (const write of WRITES) {
      builder
        .addCase(write.fulfilled, (state, action) => putJob(state, action.payload))
        .addCase(write.rejected, (state, action) => {
          const id = action.meta.arg?.id;
          if (id) state.jobError[id] = action.payload;
        });
    }
  },
});

export const { clearJobError } = procurementSlice.actions;
export default procurementSlice.reducer;
