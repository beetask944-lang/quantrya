import { useCallback, useEffect, useRef, useState } from "react";
import { getCloudToken, getSession, type Account } from "./demo-auth";
import { subscribeFinancialChanges } from "./financial-live";
import { assetRequestKind } from "./investment-policy";
import { getUserFinancialSnapshot, type UserFinancialSnapshot } from "./user-financials.functions";
import { effectiveMainBalance } from "./financial-amounts";
import { withTimeout } from "./async";

const POLL_MS = 5000;
const normalizeEmail = (email: string) => email.toLowerCase().trim();
const CACHE_PREFIX = "quantyra-financial-summary:";
const FETCH_TIMEOUT_MS = 8_000;
const SNAPSHOT_CHANGE_EVENT = "quantyra-financial-snapshot-change";

function isSnapshot(value: unknown, email: string): value is UserFinancialSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<UserFinancialSnapshot>;
  return snapshot.email === email
    && snapshot.account?.email === email
    && typeof snapshot.balance === "number"
    && typeof snapshot.profitBalance === "number"
    && Array.isArray(snapshot.investments)
    && Array.isArray(snapshot.payments)
    && Array.isArray(snapshot.ledger)
    && Array.isArray(snapshot.earningsLedger)
    && Array.isArray(snapshot.profitTransfers)
    && Array.isArray(snapshot.holdings)
    && Array.isArray(snapshot.trades);
}

function cacheKey(email: string) {
  return `${CACHE_PREFIX}${normalizeEmail(email)}`;
}

export function readCachedFinancialSnapshot(email: string): UserFinancialSnapshot | null {
  if (typeof window === "undefined") return null;
  const key = normalizeEmail(email);
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(cacheKey(key));
    if (!raw) return null;
    const value = JSON.parse(raw) as unknown;
    return isSnapshot(value, key) ? value : null;
  } catch {
    return null;
  }
}

export function writeCachedFinancialSnapshot(email: string, snapshot: UserFinancialSnapshot) {
  if (typeof window === "undefined") return;
  const key = normalizeEmail(email);
  if (!key || !isSnapshot(snapshot, key)) return;
  try {
    sessionStorage.setItem(cacheKey(key), JSON.stringify(snapshot));
  } catch {
    // Session storage can be unavailable or full; the live snapshot remains authoritative.
  }
}

export function seedInitialBalances(
  email: string,
  balance: number,
  profitBalance: number,
  account?: Account,
) {
  const snapshot = emptyFinancialSnapshot(email);
  snapshot.balance = Number.isFinite(balance) ? balance : 0;
  snapshot.profitBalance = Number.isFinite(profitBalance) ? profitBalance : 0;
  if (account) {
    snapshot.account = {
      ...snapshot.account,
      username: account.username,
      phone: account.phone ?? null,
      status: account.status ?? "active",
      created_at: account.registeredAt ?? "",
      data: {
        name: account.name,
        referralCode: account.referralCode,
        ...(account.referredBy ? { referredBy: account.referredBy } : {}),
        ...(account.kyc ? { kyc: account.kyc } : {}),
        ...(typeof account.profitTransferEnabled === "boolean"
          ? { profitTransferEnabled: account.profitTransferEnabled }
          : {}),
        ...(account.profitTransferLimit !== undefined
          ? { profitTransferLimit: account.profitTransferLimit }
          : {}),
      },
    };
  }
  writeCachedFinancialSnapshot(email, snapshot);
}

export function patchCachedFinancialSnapshot(
  email: string,
  patch: (snapshot: UserFinancialSnapshot) => UserFinancialSnapshot,
) {
  const key = normalizeEmail(email);
  const snapshot = readCachedFinancialSnapshot(key);
  if (!snapshot) return;
  const next = patch(snapshot);
  if (!isSnapshot(next, key)) return;
  writeCachedFinancialSnapshot(key, next);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SNAPSHOT_CHANGE_EVENT, {
      detail: { email: key, snapshot: next },
    }));
  }
}

export function clearCachedFinancialSnapshots() {
  if (typeof window === "undefined") return;
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(CACHE_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable; auth state still clears in-memory caches.
  }
}

export function emptyFinancialSnapshot(email: string): UserFinancialSnapshot {
  const key = normalizeEmail(email);
  return {
    email: key,
    account: {
      email: key,
      username: "",
      phone: null,
      role: "user",
      status: "active",
      created_at: "",
      data: {},
    },
    balance: 0,
    profitBalance: 0,
    investments: [],
    payments: [],
    ledger: [],
    earningsLedger: [],
    profitTransfers: [],
    holdings: [],
    trades: [],
  };
}

export function activeInvestmentCapital(snapshot: UserFinancialSnapshot | null): number {
  if (!snapshot) return 0;
  return snapshot.investments.reduce((total, row) => {
    if (row.status !== "active" || assetRequestKind(row)) return total;
    const amount = Number(row.data.amount);
    return total + (Number.isFinite(amount) ? amount : 0);
  }, 0);
}

export function mainBalance(snapshot: UserFinancialSnapshot | null): number {
  return snapshot ? effectiveMainBalance(snapshot) : 0;
}

export function useUserFinancialSnapshot(email: string) {
  const key = normalizeEmail(email);
  const requestSequence = useRef(0);
  const [state, setState] = useState<{
    email: string;
    snapshot: UserFinancialSnapshot | null;
    loading: boolean;
    error: string;
  }>({ email: "", snapshot: null, loading: false, error: "" });

  const refresh = useCallback(async () => {
    if (!key) return;
    const session = getSession();
    const token = getCloudToken();
    if (!token || !session || normalizeEmail(session.email) !== key || session.role !== "user") {
      setState({
        email: key,
        snapshot: null,
        loading: false,
        error: "Sign in to load your live financial data.",
      });
      return;
    }
    const requestId = ++requestSequence.current;
    setState((current) =>
      current.email === key
        ? { ...current, loading: current.snapshot === null, error: "" }
        : { email: key, snapshot: null, loading: true, error: "" },
    );
    try {
      const snapshot = await withTimeout(
        getUserFinancialSnapshot({ data: { token } }),
        FETCH_TIMEOUT_MS,
      );
      if (
        requestSequence.current !== requestId ||
        getCloudToken() !== token ||
        normalizeEmail(snapshot.email) !== key
      )
        return;
      writeCachedFinancialSnapshot(key, snapshot);
      setState({ email: key, snapshot, loading: false, error: "" });
    } catch (cause) {
      if (requestSequence.current !== requestId || getCloudToken() !== token) return;
      setState((current) => ({
        email: key,
        snapshot: current.email === key ? current.snapshot : null,
        loading: false,
        error: cause instanceof Error ? cause.message : "Could not load live financial data.",
      }));
    } finally {
      if (requestSequence.current === requestId && getCloudToken() === token) {
        setState((current) =>
          current.email === key ? { ...current, loading: false } : current,
        );
      }
    }
  }, [key]);

  useEffect(() => {
    if (!key) {
      setState({ email: "", snapshot: null, loading: false, error: "" });
      return;
    }
    const sequence = requestSequence;
    let active = true;
    const load = () => {
      if (active) void refresh();
    };
    const onSnapshotChange = (event: Event) => {
      const detail = (event as CustomEvent<{ email?: string; snapshot?: UserFinancialSnapshot }>).detail;
      if (!active || detail?.email !== key || !detail.snapshot || !isSnapshot(detail.snapshot, key)) return;
      setState({ email: key, snapshot: detail.snapshot, loading: false, error: "" });
    };
    const resetAndLoad = () => {
      if (!active) return;
      setState({ email: key, snapshot: null, loading: true, error: "" });
      void refresh();
    };
    load();
    const unsubscribe = subscribeFinancialChanges(load);
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, POLL_MS);
    window.addEventListener("focus", load);
    window.addEventListener("quantyra-auth-change", resetAndLoad);
    window.addEventListener(SNAPSHOT_CHANGE_EVENT, onSnapshotChange);
    return () => {
      active = false;
      sequence.current++;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("quantyra-auth-change", resetAndLoad);
      window.removeEventListener(SNAPSHOT_CHANGE_EVENT, onSnapshotChange);
    };
  }, [key, refresh]);

  const current = state.email === key ? state : null;
  const cached = readCachedFinancialSnapshot(key);
  const snapshot = current?.snapshot ?? cached;
  return {
    snapshot,
    loading: (current?.loading ?? Boolean(key)) && !snapshot,
    error: current?.error ?? "",
    refresh,
  };
}
