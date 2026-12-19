import { useCallback, useEffect, useRef, useState } from "react";
import { getCloudToken, getSession } from "./demo-auth";
import { subscribeFinancialChanges } from "./financial-live";
import { assetRequestKind } from "./investment-policy";
import { getUserFinancialSnapshot, type UserFinancialSnapshot } from "./user-financials.functions";
import { effectiveMainBalance } from "./financial-amounts";

const POLL_MS = 5000;
const normalizeEmail = (email: string) => email.toLowerCase().trim();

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
      const snapshot = await getUserFinancialSnapshot({ data: { token } });
      if (
        requestSequence.current !== requestId ||
        getCloudToken() !== token ||
        normalizeEmail(snapshot.email) !== key
      )
        return;
      setState({ email: key, snapshot, loading: false, error: "" });
    } catch (cause) {
      if (requestSequence.current !== requestId || getCloudToken() !== token) return;
      setState((current) => ({
        email: key,
        snapshot: current.email === key ? current.snapshot : null,
        loading: false,
        error: cause instanceof Error ? cause.message : "Could not load live financial data.",
      }));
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
    return () => {
      active = false;
      sequence.current++;
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("quantyra-auth-change", resetAndLoad);
    };
  }, [key, refresh]);

  const current = state.email === key ? state : null;
  return {
    snapshot: current?.snapshot ?? null,
    loading: current?.loading ?? Boolean(key),
    error: current?.error ?? "",
    refresh,
  };
}
