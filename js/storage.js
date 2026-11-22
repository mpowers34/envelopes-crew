// storage.js — the ONLY module that knows how data is persisted.
//
// Same model as Starfield: an append-only event log in IndexedDB. Every change is a new
// event; nothing is updated in place. Current state is a projection rebuilt by folding the
// log in time order. Two event types cover everything:
//   put  {table, entity_id, payload}  merge `payload` into that row (creating it if needed)
//   del  {table, entity_id}           soft delete (the row disappears from the projection)
//
// Why: this is the shape that syncs cleanly later. To add Supabase, push local events to
// an `events` table and pull remote ones; merging is "union by id, then re-fold". Ids are
// UUIDs, timestamps are UTC ISO strings, and fields are snake_case. See docs/ACCOUNTS.md.
//
// Reads are synchronous against the in-memory projection; writes update memory first and
// persist in the background.

import { uuid, nowISO } from './util.js';

const DB_NAME = 'envelopes-crew';
const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

export const TABLES = ['meta', 'users', 'budgets', 'envelopes', 'txns', 'moves', 'jars', 'debts', 'closes', 'recons'];

let db = null;
let events = [];
let deviceId = null;
let seq = 0;
const listeners = new Set();
let state = emptyState();
let batching = null; // events collected inside batch()

function emptyState() {
  return Object.fromEntries(TABLES.map((t) => [t, new Map()]));
}

// ---------- IndexedDB plumbing ----------

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('events')) d.createObjectStore('events', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
    fn(t.objectStore(store));
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const getAll = (store) => new Promise((resolve, reject) => {
  const r = db.transaction(store).objectStore(store).getAll();
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

// ---------- Event log ----------

const cmp = (a, b) => (a.occurred_at < b.occurred_at ? -1 : a.occurred_at > b.occurred_at ? 1
  : (a.seq ?? 0) - (b.seq ?? 0) || (a.id < b.id ? -1 : 1));

function makeEvent(type, table, entityId, payload) {
  return {
    id: uuid(), type, table, entity_id: entityId, occurred_at: nowISO(),
    device_id: deviceId, seq: ++seq, schema_version: SCHEMA_VERSION, payload,
  };
}

function applyEvent(e) {
  const t = state[e.table];
  if (!t) return;
  if (e.type === 'put') {
    const prev = t.get(e.entity_id) || { id: e.entity_id, created_at: e.occurred_at };
    t.set(e.entity_id, { ...prev, ...e.payload, id: e.entity_id, updated_at: e.occurred_at });
  } else if (e.type === 'del') {
    t.delete(e.entity_id);
  }
}

function rebuild() {
  state = emptyState();
  events.sort(cmp).forEach(applyEvent);
}

function append(list) {
  if (batching) { batching.push(...list); list.forEach(applyEvent); return; }
  events.push(...list);
  list.forEach(applyEvent);
  if (db) tx('events', 'readwrite', (s) => list.forEach((e) => s.put(e))).catch((err) => console.error('persist failed', err));
  emit();
}

// ---------- Public API ----------

/** Merge fields into a row. Returns the row id. */
export function put(table, id, fields) {
  const entityId = id || uuid();
  append([makeEvent('put', table, entityId, fields)]);
  return entityId;
}

export function del(table, id) {
  append([makeEvent('del', table, id, null)]);
}

/** Group several writes into one persist + one re-render. */
export function batch(fn) {
  if (batching) return fn();
  batching = [];
  let out;
  try { out = fn(); } finally {
    const list = batching;
    batching = null;
    if (list.length) {
      events.push(...list);
      if (db) tx('events', 'readwrite', (s) => list.forEach((e) => s.put(e))).catch((err) => console.error('persist failed', err));
      emit();
    }
  }
  return out;
}

export const get = (table, id) => state[table].get(id);
export const all = (table) => [...state[table].values()];
export const where = (table, pred) => all(table).filter(pred);

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } }); }

export async function init() {
  try {
    db = await openDB();
    events = await getAll('events');
    const kv = await getAll('kv');
    deviceId = kv.find((r) => r.key === 'device_id')?.value;
    if (!deviceId) {
      deviceId = uuid();
      await tx('kv', 'readwrite', (s) => s.put({ key: 'device_id', value: deviceId }));
    }
  } catch (err) {
    // Private browsing or very old browsers: run from memory only.
    console.warn('IndexedDB unavailable; data will not persist', err);
    db = null;
    deviceId = deviceId || uuid();
  }
  rebuild();
}

/** Everything, as a JSON-able backup. */
export const exportData = () => ({ app: 'envelopes-crew', schema_version: SCHEMA_VERSION, exported_at: nowISO(), events });

export async function importData(obj) {
  if (!obj || !Array.isArray(obj.events)) throw new Error('Not an Envelopes Crew backup');
  events = obj.events.slice();
  rebuild();
  if (db) await tx('events', 'readwrite', (s) => { s.clear(); events.forEach((e) => s.put(e)); });
  emit();
}

export async function resetAll() {
  events = [];
  rebuild();
  if (db) await tx('events', 'readwrite', (s) => s.clear());
  emit();
}
