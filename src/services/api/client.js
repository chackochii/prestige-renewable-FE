// Shared axios instance for prestige-be.
//
// Every response from the API is { success, data?, message?, errors? }. The
// helpers below unwrap that envelope and turn failures into Error objects with
// a readable message, a `status` and the field `errors` list when present.
//
// Session handling is centralised here: a 401 ends the session everywhere
// (see setUnauthorizedHandler), a 403 gets a human message and lets the app
// resync the user's permissions (see setForbiddenHandler).
//
// Except for the public endpoints (/public/* — the customer's proposal link,
// the site-visit form, the website enquiry form). They need no sign-in, so a
// request there carries no token and is not checked against the session:
// a staff member who happens to be signed in on the same browser, with a
// session that has just expired, must not see a customer page fail with
// "Your session has expired", or be signed out by it.

import axios from "axios";
import { getToken, isTokenExpired } from "./tokenStore";

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "/api",
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
});

let unauthorizedHandler = null;
let forbiddenHandler = null;

/** Registered by the store: called when the API rejects the session (401). */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

/** Registered by the store: called on every 403 with the (already shaped) error. */
export function setForbiddenHandler(handler) {
  forbiddenHandler = handler;
}

const isLoginRequest = (config) => String(config?.url || "").endsWith("/users/login");

/** A call to the API's public routes (/api/public/*), which take no token. */
export const isPublicRequest = (config) => {
  const url = String(config?.url || "");
  return /^\/?public\//.test(url) || /\/api\/public\//.test(url);
};

/**
 * A call made with its own token (`config.sessionless`) — the first sign-in's
 * set-up token, before there is a session: the stored session is neither sent
 * nor ended by it.
 */
const isSessionless = (config) => Boolean(config?.sessionless);

apiClient.interceptors.request.use((config) => {
  // No sign-in behind a public route: no token sent, no session check.
  if (isPublicRequest(config) || isSessionless(config)) return config;
  const token = getToken();
  if (token) {
    // Don't send a token we already know is dead — end the session instead
    // of waiting for the round-trip to fail.
    if (isTokenExpired(token) && !isLoginRequest(config)) {
      unauthorizedHandler?.({ reason: "expired" });
      const err = new Error("Your session has expired. Sign in again to continue.");
      err.isApiError = true;
      err.status = 401;
      err.errors = null;
      return Promise.reject(err);
    }
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// A call that asked for a file (responseType "blob") gets a refusal as a Blob too: read its message.
async function readBlobError(error) {
  const body = error?.response?.data;
  if (typeof Blob === "undefined" || !(body instanceof Blob) || !String(body.type).includes("json")) return;
  try {
    error.response.data = JSON.parse(await body.text());
  } catch {
    // Not JSON after all: the generic message is used.
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    await readBlobError(error);
    const status = error.response?.status;
    const apiError = toApiError(error);
    // A public route's refusal is about the link (expired, already answered),
    // never about the staff session — it neither ends it nor resyncs permissions.
    if (!isPublicRequest(error.config) && !isSessionless(error.config)) {
      if (status === 401 && !isLoginRequest(error.config)) unauthorizedHandler?.({ reason: "unauthorized" });
      if (status === 403) forbiddenHandler?.(apiError, error.config);
    }
    return Promise.reject(apiError);
  },
);

const MISSING_PERMISSION_RE = /^Missing permission:\s*(\S+)/i;

export function toApiError(error) {
  if (error?.isApiError) return error;
  const status = error?.response?.status ?? null;
  const body = error?.response?.data;
  let message = body?.message;
  if (!message) {
    if (error?.code === "ECONNABORTED") message = "The request timed out. Please try again.";
    else if (status === 413) message = "That file is too big for the server. Files must be 10 MB or smaller.";
    else if (!error?.response) message = "Cannot reach the server. Check your connection and try again.";
    else message = error.message || "Something went wrong.";
  }
  let permission = null;
  if (status === 403) {
    const match = MISSING_PERMISSION_RE.exec(message);
    permission = match ? match[1] : null;
    message = permission
      ? `You don't have permission for this action (needs ${permission}).`
      : message || "You don't have permission to do that.";
  }
  if (status === 401 && !message) message = "Your session is no longer valid. Sign in again.";
  const apiError = new Error(message);
  apiError.isApiError = true;
  apiError.status = status;
  apiError.permission = permission;
  apiError.errors = Array.isArray(body?.errors) ? body.errors : null;
  return apiError;
}

export function getErrorMessage(error, fallback = "Something went wrong.") {
  if (!error) return fallback;
  if (typeof error === "string") return error;
  return error.message || fallback;
}

/** Unwraps { success, data } → data. */
export const unwrap = (response) => response.data?.data;

/**
 * Unwraps a paginated list { success, data, total, page, pageSize, ...extra }
 * → { items, total, page, pageSize, ...extra }. `extra` is whatever the
 * endpoint adds across the whole list — counts for stat cards, totals.
 */
export const unwrapList = (response) => {
  // eslint-disable-next-line no-unused-vars
  const { success, message, data = [], total = 0, page = 1, pageSize = data.length, ...extra } = response.data || {};
  return { items: data, total, page, pageSize, ...extra };
};
