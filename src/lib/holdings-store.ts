// Converted asset holdings per user: USD balance converted into a currency or
// coin, kept as units so it can be sold back at the live market price.
import { useCallback, useEffect, useState } from "react";
import { subscribeFinancialChanges } from "./financial-live";

const K = "quantyra_holdings_v1";

export type Holding = { sym: string; name: string; units: number; costUsd: number };
type Store = Record<string, Record<string, Holding>>;

const listeners = new Set<() => void>();
let state: Store | null = null;

function read(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(K);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch {
    return {};
  }
}
function get(): Store {
  if (!state) state = read();
  return state;
}
function set(next: Store) {
  state = next;
  if (typeof window !== "undefined") {
    try { localStorage.setItem(K, JSON.stringify(next)); } catch { /* storage unavailable */ }
  }
  listeners.forEach(l => l());
}

export function clearHoldingsCache() {
  state = {};
  if (typeof window !== "undefined") {
    try { localStorage.removeItem(K); } catch { /* storage unavailable */ }
  }
  listeners.forEach(l => l());
}

/** Non-hook read of a user's current holdings (e.g. for the admin panel). */
export function holdingsOf(email: string): Holding[] {
  const key = email.toLowerCase().trim();
  if (!key) return [];
  return Object.values(get()[key] ?? {}).filter(h => h.units > 1e-12);
}

/* ---- Central sync: the database is the source of truth, so holdings are
   pushed after every change and pulled periodically (admin sees the same
   rows on any device). ---- */
const pushTimers = new Map<string, number>();

function pushHoldings(key: string) {
  if (typeof window === "undefined" || !key) return;
  const t = pushTimers.get(key);
  if (t) window.clearTimeout(t);
  pushTimers.set(key, window.setTimeout(async () => {
    try {
      const { getCloudToken, getSession } = await import("./demo-auth");
      if (getSession()?.email.toLowerCase().trim() !== key) return;
      const { syncHoldingsFn } = await import("./holdings.functions");
      const rows = Object.values(get()[key] ?? {}).filter(h => h.units > 1e-12);
      await syncHoldingsFn({ data: { token: getCloudToken(), holdings: rows } });
    } catch { /* offline — next change retries */ }
  }, 800));
}

/** Pulls the user's holdings from the central database, replacing the local copy. */
export async function pullHoldings(email: string) {
  const key = email.toLowerCase().trim();
  if (!key || typeof window === "undefined") return;
  try {
    const { getCloudToken } = await import("./demo-auth");
    const { listHoldingsFn } = await import("./holdings.functions");
    const res = await listHoldingsFn({ data: { token: getCloudToken(), email: key } });
    if (!res.ok) return;
    const store = get();
    const map: Record<string, Holding> = {};
    for (const r of res.holdings) if (r.email.toLowerCase().trim() === key && r.units > 1e-12) map[r.sym] = { sym: r.sym, name: r.name, units: r.units, costUsd: r.costUsd };
    set({ ...store, [key]: map });
  } catch { /* offline — keep last known */ }
}

export function useHoldings(email: string) {
  const key = email.toLowerCase().trim();
  const [, force] = useState(0);

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!key) return;
    void pullHoldings(key);
    const off = subscribeFinancialChanges(() => void pullHoldings(key));
    const id = window.setInterval(() => { if (!document.hidden) void pullHoldings(key); }, 8000);
    return () => { off(); window.clearInterval(id); };
  }, [key]);

  const map = key ? (get()[key] ?? {}) : {};
  const holdings = Object.values(map).filter(h => h.units > 1e-12);

  const unitsOf = useCallback((sym: string) => (key ? get()[key]?.[sym]?.units ?? 0 : 0), [key]);

  /** Add converted units for a symbol, recording the USD cost. */
  const addUnits = useCallback((sym: string, name: string, units: number, costUsd: number) => {
    if (!key || units <= 0) return;
    const store = get();
    const forUser = store[key] ?? {};
    const prev = forUser[sym] ?? { sym, name, units: 0, costUsd: 0 };
    set({
      ...store,
      [key]: { ...forUser, [sym]: { sym, name, units: prev.units + units, costUsd: prev.costUsd + costUsd } },
    });
    pushHoldings(key);
  }, [key]);

  /** Remove units when converted funds are sold or spent. Returns units removed. */
  const removeUnits = useCallback((sym: string, units: number) => {
    if (!key || units <= 0) return 0;
    const store = get();
    const forUser = store[key] ?? {};
    const prev = forUser[sym];
    if (!prev) return 0;
    const take = Math.min(prev.units, units);
    const ratio = prev.units > 0 ? take / prev.units : 0;
    const next = { ...prev, units: prev.units - take, costUsd: prev.costUsd * (1 - ratio) };
    const nextUser = { ...forUser, [sym]: next };
    if (next.units <= 1e-12) delete nextUser[sym];
    set({ ...store, [key]: nextUser });
    pushHoldings(key);
    return take;
  }, [key]);

  return { holdings, unitsOf, addUnits, removeUnits };
}
