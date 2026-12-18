// Demo community feed store backed by localStorage. Not for production.
import { useEffect, useState } from "react";
import { GENERATED_TRADERS, type PublicCommunityIdentity } from "@/lib/community-identity";

export type ActivityKind =
  | "trade_completed"
  | "trade_opened"
  | "deposit"
  | "withdrawal"
  | "staking"
  | "mining"
  | "bonus";

export type CommunityActivity = PublicCommunityIdentity & {
  id: string;
  trader: string;
  kind: ActivityKind;
  detail: string;
  amount: number;
  at: number; // epoch ms
  pinned?: boolean; // admin-created entries are pinned (never auto-trimmed)
};

export const KIND_LABEL: Record<ActivityKind, string> = {
  trade_completed: "Trade Completed",
  trade_opened: "Trade Opened",
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  staking: "Staking Reward",
  mining: "Mining Payout",
  bonus: "Bonus",
};

const K = "quantyra_community_v1";
const MAX = 60;

type Store = { activities: CommunityActivity[]; autoFeed: boolean };

const TRADERS = GENERATED_TRADERS;
const SYMBOLS = ["BTC/USDT", "ETH/USDT", "XAU/USD", "EUR/USD", "GBP/JPY", "SOL/USDT", "WTI Crude", "AAPL", "AMZN", "BNB/USDT"];
const METHODS = ["Crypto (USDT)", "Bank Transfer", "Card", "Crypto (BTC)"];

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)] as T; }
function money(min: number, max: number) { return Math.round((min + Math.random() * (max - min)) * 100) / 100; }
function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

export function makeActivity(at = Date.now()): CommunityActivity {
  const kind = pick<ActivityKind>([
    "trade_completed", "trade_completed", "trade_opened", "trade_opened",
    "deposit", "deposit", "withdrawal", "staking", "mining", "bonus",
  ]);
  const { trader, countryCode } = pick(TRADERS);
  switch (kind) {
    case "trade_completed": {
      const stake = money(50, 9000);
      const rate = stake >= 10000 ? 0.4 : stake >= 5000 ? 0.3 : stake >= 1000 ? 0.25 : stake >= 300 ? 0.2 : 0.15;
      return { id: uid(), trader, countryCode, kind, at, amount: Math.round(stake * rate * 100) / 100,
        detail: `closed ${pick(SYMBOLS)} investment (stake $${stake.toLocaleString()})` };
    }
    case "trade_opened":
      return { id: uid(), trader, countryCode, kind, at, amount: money(50, 6000), detail: `opened a position on ${pick(SYMBOLS)}` };
    case "deposit":
      return { id: uid(), trader, countryCode, kind, at, amount: money(100, 15000), detail: `funded account via ${pick(METHODS)}` };
    case "withdrawal":
      return { id: uid(), trader, countryCode, kind, at, amount: money(500, 12000), detail: `withdrawal processed via ${pick(METHODS)}` };
    case "staking":
      return { id: uid(), trader, countryCode, kind, at, amount: money(5, 420), detail: `earned staking rewards on ${pick(["USDT", "ETH", "BNB", "SOL"])}` };
    case "mining":
      return { id: uid(), trader, countryCode, kind, at, amount: money(3, 260), detail: `received a cloud mining payout` };
    default:
      return { id: uid(), trader, countryCode, kind, at, amount: money(10, 500), detail: `received a referral bonus` };
  }
}

function seedStore(): Store {
  const now = Date.now();
  const activities = Array.from({ length: 24 }, (_, i) => makeActivity(now - i * (60_000 + Math.random() * 240_000)));
  return { activities, autoFeed: true };
}

let state: Store | null = null;
const listeners = new Set<() => void>();

function read(): Store {
  if (typeof window === "undefined") return seedStore();
  try {
    const raw = localStorage.getItem(K);
    if (!raw) { const s = seedStore(); localStorage.setItem(K, JSON.stringify(s)); return s; }
    const parsed = JSON.parse(raw) as Store;
    if (!parsed.activities?.length) return seedStore();
    return { activities: parsed.activities, autoFeed: parsed.autoFeed ?? true };
  } catch { return seedStore(); }
}
function get(): Store { if (!state) state = read(); return state; }
function set(updater: (s: Store) => Store) {
  state = updater(get());
  if (typeof window !== "undefined") localStorage.setItem(K, JSON.stringify(state));
  listeners.forEach(l => l());
}

export function useCommunityStore() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    force(x => x + 1);
    return () => { listeners.delete(l); };
  }, []);
  return get();
}

/** Starts the auto-feed ticker once per page; safe to call from multiple components. */
let timer: ReturnType<typeof setInterval> | null = null;
let subscribers = 0;
export function useAutoFeed(intervalMs = 7000) {
  useEffect(() => {
    subscribers += 1;
    if (!timer) {
      timer = setInterval(() => {
        if (!get().autoFeed) return;
        communityActions.push(makeActivity());
      }, intervalMs);
    }
    return () => {
      subscribers -= 1;
      if (subscribers <= 0 && timer) { clearInterval(timer); timer = null; }
    };
  }, [intervalMs]);
}

export const communityActions = {
  push(a: CommunityActivity) {
    set(s => {
      const next = [a, ...s.activities];
      const pinned = next.filter(x => x.pinned);
      const rest = next.filter(x => !x.pinned).slice(0, MAX);
      return { ...s, activities: [...pinned, ...rest].sort((x, y) => y.at - x.at) };
    });
  },
  add(input: PublicCommunityIdentity & { trader: string; kind: ActivityKind; detail: string; amount: number }) {
    communityActions.push({ id: uid(), at: Date.now(), pinned: true, ...input });
  },
  remove(id: string) {
    set(s => ({ ...s, activities: s.activities.filter(a => a.id !== id) }));
  },
  clear() { set(s => ({ ...s, activities: [] })); },
  generate(n = 1) { for (let i = 0; i < n; i++) communityActions.push(makeActivity()); },
  setAutoFeed(on: boolean) { set(s => ({ ...s, autoFeed: on })); },
  reset() { set(() => seedStore()); },
};

export function timeAgo(at: number) {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function topTraders(activities: CommunityActivity[], limit = 5) {
  const map = new Map<string, number>();
  for (const a of activities) {
    if (a.kind === "trade_completed" || a.kind === "staking" || a.kind === "mining" || a.kind === "bonus") {
      map.set(a.trader, (map.get(a.trader) ?? 0) + a.amount);
    }
  }
  return [...map.entries()].map(([trader, profit]) => ({ trader, profit }))
    .sort((a, b) => b.profit - a.profit).slice(0, limit);
}
