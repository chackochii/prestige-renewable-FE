// Persisted session (JWT + user snapshot) so a refresh keeps people signed in.
// The API re-validates the token on every request, so a disabled account or a
// role change takes effect immediately regardless of what is cached here.

import { clearBlobCache } from "./blobCache";

const SESSION_KEY = "prestige.session";
const UNIT_KEY = "prestige.unit";

// The one thing signing out keeps: the light/dark choice is a device setting,
// holds nothing about a person, and losing it would flash the wrong theme.
const KEPT_ON_SIGN_OUT = ["prestige.theme"];

// Extras added to a job's final invoice before it is raised exist only in this
// browser. They are job amounts and descriptions, nothing about a person, and
// losing them at sign-out (or when a session runs out) would change what the
// customer is billed. Once an invoice carries them the server holds the record.
const KEPT_PREFIXES_ON_SIGN_OUT = ["invoice-extras:"];
const keptOnSignOut = (key) => KEPT_ON_SIGN_OUT.includes(key) || KEPT_PREFIXES_ON_SIGN_OUT.some((prefix) => key.startsWith(prefix));

/** The storage key the session lives under — the store listens for other tabs changing it. */
export const SESSION_STORAGE_KEY = SESSION_KEY;

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, quota). The session then
    // simply lives for the tab.
  }
}

export function loadSession() {
  const session = read(SESSION_KEY);
  return session && typeof session.token === "string" ? session : null;
}

export function saveSession(session) {
  write(SESSION_KEY, session);
}

/**
 * Empties this browser's storage: every localStorage key (except the device's
 * theme and the job amounts in KEPT_PREFIXES_ON_SIGN_OUT) and all of
 * sessionStorage. The app keeps customer details in there — unsaved lead
 * drafts, site-visit drafts and bank details — and the next person on this
 * browser must not find any of it.
 */
export function clearBrowserData() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && !keptOnSignOut(key)) keys.push(key);
    }
    // Collected first: removing while walking the keys shifts their indexes.
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Storage unavailable — there was nothing kept in it.
  }
  try {
    sessionStorage.clear();
  } catch {
    // Same.
  }
  clearBlobCache(); // files held in memory for the last person's screens
}

/**
 * Ends the stored session and clears everything else this browser kept
 * (see clearBrowserData). Given the token this tab signed in with, it only
 * does so if the session is still that one: storage is shared by every tab,
 * and another tab may have signed in since — its session is not this tab's to
 * end (an old tab's expiry timer used to sign the new tab out).
 */
export function clearSession(token = null) {
  const stored = loadSession();
  if (token && stored && stored.token !== token) return;
  clearBrowserData();
}

export function getToken() {
  return loadSession()?.token ?? null;
}

/**
 * Expiry (ms since epoch) read from the JWT's `exp` claim, or null when the
 * token has none. Read-only: the API still verifies the signature.
 */
export function decodeTokenExpiry(token) {
  try {
    const payload = String(token).split(".")[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const { exp } = JSON.parse(json);
    return Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token, skewMs = 0) {
  const expiresAt = decodeTokenExpiry(token);
  return expiresAt !== null && Date.now() + skewMs >= expiresAt;
}

/** Remembered business unit per user id. */
export function loadUnitChoice(userId) {
  const choices = read(UNIT_KEY) || {};
  return choices[String(userId)] ?? null;
}

export function saveUnitChoice(userId, unitId) {
  const choices = read(UNIT_KEY) || {};
  if (unitId === null || unitId === undefined) delete choices[String(userId)];
  else choices[String(userId)] = unitId;
  write(UNIT_KEY, choices);
}
