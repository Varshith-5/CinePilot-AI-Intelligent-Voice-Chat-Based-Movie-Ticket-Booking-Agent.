/**
 * Async wrapper around chrome.storage.local for settings, chat history, active booking state,
 * last parsed criteria, and geocode caching.
 */
import { DEFAULT_SETTINGS, STORAGE_KEYS } from './constants.js';

function getArea() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    return chrome.storage.local;
  }
  return null;
}

async function readKey(key, fallback) {
  const area = getArea();
  if (!area) return fallback;
  const result = await area.get(key);
  return result[key] !== undefined ? result[key] : fallback;
}

async function writeKey(key, value) {
  const area = getArea();
  if (!area) return;
  await area.set({ [key]: value });
}

export async function getSettings() {
  const stored = await readKey(STORAGE_KEYS.SETTINGS, {});
  return {
    ...DEFAULT_SETTINGS,
    ...(stored || {}),
    pauseBeforePayment: true // Safety guardrail cannot be disabled
  };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = {
    ...current,
    ...(partial || {}),
    pauseBeforePayment: true
  };
  await writeKey(STORAGE_KEYS.SETTINGS, next);
  return next;
}

export async function getChatHistory() {
  return readKey(STORAGE_KEYS.CHAT_HISTORY, []);
}

export async function saveChatHistory(messages) {
  const trimmed = Array.isArray(messages) ? messages.slice(-80) : [];
  await writeKey(STORAGE_KEYS.CHAT_HISTORY, trimmed);
}

export async function clearChatHistory() {
  await writeKey(STORAGE_KEYS.CHAT_HISTORY, []);
}

export async function getActiveBooking() {
  return readKey(STORAGE_KEYS.ACTIVE_BOOKING, null);
}

export async function saveActiveBooking(state) {
  await writeKey(STORAGE_KEYS.ACTIVE_BOOKING, state);
}

export async function clearActiveBooking() {
  await writeKey(STORAGE_KEYS.ACTIVE_BOOKING, null);
}

export async function getLastCriteria() {
  return readKey(STORAGE_KEYS.LAST_CRITERIA, null);
}

export async function saveLastCriteria(criteria) {
  await writeKey(STORAGE_KEYS.LAST_CRITERIA, criteria);
}

export async function getGeocodeCacheEntry(key) {
  const cache = await readKey(STORAGE_KEYS.GEOCODE_CACHE, {});
  return cache[key] || null;
}

export async function setGeocodeCacheEntry(key, value) {
  const cache = await readKey(STORAGE_KEYS.GEOCODE_CACHE, {});
  const keys = Object.keys(cache);
  if (keys.length > 150) {
    delete cache[keys[0]];
  }
  cache[key] = value;
  await writeKey(STORAGE_KEYS.GEOCODE_CACHE, cache);
}

export async function getPermissionsStatus() {
  return readKey(STORAGE_KEYS.PERMISSIONS_STATUS, { mic: 'unknown', geo: 'unknown' });
}

export async function savePermissionsStatus(partial) {
  const current = await getPermissionsStatus();
  const next = { ...current, ...partial };
  await writeKey(STORAGE_KEYS.PERMISSIONS_STATUS, next);
  return next;
}

export async function setPendingVoiceStart(value) {
  await writeKey(STORAGE_KEYS.PENDING_VOICE_START, Boolean(value));
}

export async function consumePendingVoiceStart() {
  const val = await readKey(STORAGE_KEYS.PENDING_VOICE_START, false);
  if (val) await writeKey(STORAGE_KEYS.PENDING_VOICE_START, false);
  return Boolean(val);
}
