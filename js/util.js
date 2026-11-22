// util.js — small pure helpers: ids, money, dates. No DOM, no storage.

/** RFC 4122 v4 UUID (falls back when crypto.randomUUID is missing, e.g. over plain http). */
export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const nowISO = () => new Date().toISOString();

// ---------- Money (all amounts are integer cents) ----------

/** 123456 -> "$1,234.56"; whole dollars drop the cents unless `cents: true`. */
export function money(c, { cents = false, sign = false } = {}) {
  const neg = c < 0;
  const abs = Math.abs(Math.round(c));
  const showCents = cents || abs % 100 !== 0;
  const s = (abs / 100).toLocaleString('en-US', {
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: showCents ? 2 : 0,
  });
  return `${neg ? '−' : sign ? '+' : ''}$${s}`;
}

/** Whole-dollar display, rounded: 3712 -> "$37". */
export const dollars = (c) => money(Math.round(c / 100) * 100);

/** "12.50" / "$1,200" / "12" -> cents (NaN-safe: returns 0). */
export function parseMoney(str) {
  const n = parseFloat(String(str ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Cents -> plain editable string: 1250 -> "12.50", 1200 -> "12". */
export const centsToInput = (c) => (c ? (c % 100 ? (c / 100).toFixed(2) : String(c / 100)) : '');

// ---------- Dates (local time; keys are strings so they sync cleanly) ----------

// A day offset used only by the "pretend it's another day" developer switch in Settings.
let dayOffset = 0;
try { dayOffset = Number(localStorage.getItem('env.dayOffset') || 0); } catch { /* not in a browser */ }
export function setDayOffset(n) {
  dayOffset = n;
  try { localStorage.setItem('env.dayOffset', String(n)); } catch { /* ignore */ }
}
export const getDayOffset = () => dayOffset;

export function today() {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return d;
}

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = today()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthKey = (d = today()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const monthOfDay = (dk) => dk.slice(0, 7);

/** "2026-11" -> Date for the 1st. */
export const monthStart = (mk) => new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1, 1);
export const daysInMonth = (mk) => new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)), 0).getDate();
export function addMonths(mk, n) {
  const d = monthStart(mk);
  d.setMonth(d.getMonth() + n);
  return monthKey(d);
}
export const monthName = (mk, opts = { month: 'long' }) => monthStart(mk).toLocaleDateString('en-US', opts);
export const parseDay = (dk) => new Date(Number(dk.slice(0, 4)), Number(dk.slice(5, 7)) - 1, Number(dk.slice(8, 10)));
export function addDays(dk, n) {
  const d = parseDay(dk);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export const weekdayShort = (dk) => parseDay(dk).toLocaleDateString('en-US', { weekday: 'short' });

/** "Mar 2029" style label for a Date or month count from now. */
export const monthYear = (d) => d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

// ---------- Misc ----------

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);

/** Escape text for safe insertion into HTML template strings. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
