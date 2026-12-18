// Per-user wallet balance. The central database is the only source of truth:
// this hook just mirrors it, refreshing every few seconds and on tab focus so
// every device and session shows the same latest balance.
import { useCallback, useEffect, useState } from "react";

const LEGACY_KEY = "quantyra_wallet_v1";
const POLL_MS = 4000;

const cache = new Map<string, number>();
const profitCache = new Map<string, number>();
const investmentCapitalCache = new Map<string, number>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

async function token() {
  const { getCloudToken } = await import("./demo-auth");
  return getCloudToken();
}

/** Older app versions kept balances in the browser; move that once into the central wallet. */
function legacyBalance(key: string): number {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    const store = raw ? (JSON.parse(raw) as Record<string, { balance: number }>) : {};
    return Number(store[key]?.balance ?? 0);
  } catch { return 0; }
}
function clearLegacy(key: string) {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return;
    const store = JSON.parse(raw) as Record<string, unknown>;
    delete store[key];
    localStorage.setItem(LEGACY_KEY, JSON.stringify(store));
  } catch { /* ignore */ }
}

export async function refreshBalance(key: string) {
  if (!key || typeof window === "undefined") return;
  try {
    const { getBalance } = await import("./balance.functions");
    const t = await token();
    const res = await getBalance({ data: { token: t, email: key } });
    if (!res.ok) return;
    const bal = res.balance;
    if (res.exists || bal > 0) clearLegacy(key);
    if (cache.get(key) !== bal) { cache.set(key, bal); notify(); }
  } catch { /* offline — keep last known server value */ }
}

export async function refreshProfitBalance(key: string) {
  if (!key || typeof window === "undefined") return;
  try {
    const { getProfitBalance } = await import("./balance.functions");
    const res = await getProfitBalance({ data: { token: await token(), email: key } });
    if (!res.ok) return;
    if (profitCache.get(key) !== res.balance) {
      profitCache.set(key, res.balance);
      notify();
    }
  } catch { /* offline — keep last known server value */ }
}

export async function refreshInvestmentCapital(key: string) {
  if (!key || typeof window === "undefined") return;
  try {
    const { listInvestments } = await import("./investments.functions");
    const rows = await listInvestments({ data: { token: await token() ?? "" } });
    const amount = rows.reduce((total, row) => {
      if ((row.status !== "active" && row.status !== "pending") || row.data.legacyTradeId) return total;
      const data = row.data as typeof row.data & {
        saleCost?: number;
        fromCost?: number;
        fromSym?: string;
      };
      const principal = data.earnKind === "asset-sale"
        ? Number(data.saleCost ?? 0)
        : data.earnKind === "asset-exchange" && data.fromSym !== "USD"
          ? Number(data.fromCost ?? 0)
          : Number(data.amount ?? 0);
      return total + (Number.isFinite(principal) ? principal : 0);
    }, 0);
    if (investmentCapitalCache.get(key) !== amount) {
      investmentCapitalCache.set(key, amount);
      notify();
    }
  } catch { /* offline — keep last known server value */ }
}

/** Applies a balance change on the server (atomic). Returns false if it was refused. */
export async function changeBalanceRemote(email: string, delta: number, kind = "trade"): Promise<boolean> {
  const key = email.toLowerCase().trim();
  if (!key || !delta) return false;
  try {
    const { changeBalance } = await import("./balance.functions");
    const res = await changeBalance({ data: { token: await token(), email: key, delta, kind, ref: crypto.randomUUID() } });
    if (res.ok) { cache.set(key, res.balance); notify(); return true; }
    if (typeof window !== "undefined") {
      const { toast } = await import("sonner");
      toast.error(res.error);
    }
  } catch { /* ignore */ }
  await refreshBalance(key);
  return false;
}

export function useWallet(email: string) {
  const [, force] = useState(0);
  const key = email.toLowerCase().trim();

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!key) return;
    void refreshBalance(key);
    const id = window.setInterval(() => { if (!document.hidden) void refreshBalance(key); }, POLL_MS);
    const onFocus = () => void refreshBalance(key);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [key]);

  const balance = key ? cache.get(key) ?? 0 : 0;

  const setBalance = useCallback((next: number | ((prev: number) => number)) => {
    if (!key) return;
    const cur = cache.get(key) ?? 0;
    const target = typeof next === "function" ? next(cur) : next;
    const delta = Math.round((target - cur) * 100) / 100;
    if (!delta) return;
    // Do not display money until the authoritative server response arrives.
    void changeBalanceRemote(key, delta);
  }, [key]);

  return { balance, setBalance, refresh: () => refreshBalance(key) };
}

export function useProfitBalance(email: string) {
  const [, force] = useState(0);
  const key = email.toLowerCase().trim();

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!key) return;
    void refreshProfitBalance(key);
    const id = window.setInterval(() => {
      if (!document.hidden) void refreshProfitBalance(key);
    }, POLL_MS);
    const onFocus = () => void refreshProfitBalance(key);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [key]);

  return {
    balance: key ? profitCache.get(key) ?? 0 : 0,
    refresh: () => refreshProfitBalance(key),
  };
}

export function useInvestmentCapital(email: string) {
  const [, force] = useState(0);
  const key = email.toLowerCase().trim();

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);

  useEffect(() => {
    if (!key) return;
    void refreshInvestmentCapital(key);
    const id = window.setInterval(() => {
      if (!document.hidden) void refreshInvestmentCapital(key);
    }, POLL_MS);
    const onFocus = () => void refreshInvestmentCapital(key);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [key]);

  return {
    amount: key ? investmentCapitalCache.get(key) ?? 0 : 0,
    refresh: () => refreshInvestmentCapital(key),
  };
}
