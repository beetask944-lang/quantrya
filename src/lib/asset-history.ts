// Per-user activity history: buys, sells, conversions and trade lifecycle
// events. Kept locally so the portfolio can show past/ended activity next to
// the user's current holdings.
import { useEffect, useState } from "react";

const K = "quantyra_activity_v1";

export type ActivityKind =
  | "buy"
  | "sell"
  | "convert-in"
  | "convert-out"
  | "trade-opened"
  | "trade-closed";

export type Activity = {
  id: number;
  ts: string;
  kind: ActivityKind;
  sym: string;
  /** Units of the asset involved, when applicable. */
  units?: number;
  /** USD value of the event. */
  usd: number;
  /** Realised profit or loss, for closed trades. */
  pnl?: number;
  note?: string;
};

type Store = Record<string, Activity[]>;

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

export function clearActivityCache() {
  state = {};
  if (typeof window !== "undefined") {
    try { localStorage.removeItem(K); } catch { /* storage unavailable */ }
  }
  listeners.forEach(l => l());
}

/** Record an activity for a user. Safe to call from any event handler. */
export function logActivity(email: string, event: Omit<Activity, "id" | "ts"> & { ts?: string }) {
  const key = email.toLowerCase().trim();
  if (!key) return;
  const store = get();
  const entry: Activity = {
    id: Date.now() + Math.floor(Math.random() * 1000),
    ts: event.ts ?? new Date().toISOString(),
    ...event,
  };
  set({ ...store, [key]: [entry, ...(store[key] ?? [])].slice(0, 300) });
}

export function useActivity(email: string) {
  const key = email.toLowerCase().trim();
  const [, force] = useState(0);

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  return key ? (get()[key] ?? []) : [];
}

export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  "buy": "Bought",
  "sell": "Sold",
  "convert-in": "Converted in",
  "convert-out": "Converted out",
  "trade-opened": "Trade placed",
  "trade-closed": "Trade closed",
};
