import { useEffect, useState } from "react";
import { getSession } from "./demo-auth";

// Locked funds + scheduled auto-invest plan (stored locally per device).

export type FundLock = {
  id: number;
  amount: number;
  note: string;
  createdAt: string;
  unlockAt: string | null; // null = locked until the user unlocks it manually
};

export type AutoInvestPlan = {
  enabled: boolean;
  amount: number;          // USD deployed to the AI when the schedule triggers
  startAt: string | null;  // ISO datetime the AI should start trading
  repeatDaily: boolean;
  lastRunAt: string | null;
};

const LK = "quantyra_fund_locks_v1";
const AK = "quantyra_auto_invest_v1";
const EVT = "quantyra-funds-changed";
const ownerKey = (key: string) => `${key}:${getSession()?.email.toLowerCase().trim() ?? "signed-out"}`;

export const emptyPlan: AutoInvestPlan = {
  enabled: false, amount: 0, startAt: null, repeatDaily: false, lastRunAt: null,
};

export function loadLocks(): FundLock[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(ownerKey(LK)) || "[]") as FundLock[]; } catch { return []; }
}

export function saveLocks(locks: FundLock[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ownerKey(LK), JSON.stringify(locks));
  window.dispatchEvent(new Event(EVT));
}

export function loadPlan(): AutoInvestPlan {
  if (typeof window === "undefined") return emptyPlan;
  try { return { ...emptyPlan, ...(JSON.parse(localStorage.getItem(ownerKey(AK)) || "{}") as Partial<AutoInvestPlan>) }; }
  catch { return emptyPlan; }
}

export function savePlan(plan: AutoInvestPlan) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ownerKey(AK), JSON.stringify(plan));
  window.dispatchEvent(new Event(EVT));
}

/** A lock whose unlock time has passed is no longer locked. */
export function isActiveLock(l: FundLock) {
  return !l.unlockAt || new Date(l.unlockAt).getTime() > Date.now();
}

export function lockedTotal(locks: FundLock[] = loadLocks()) {
  return locks.filter(isActiveLock).reduce((s, l) => s + l.amount, 0);
}

/** Funds that trading, the AI bot and auto-invest are allowed to touch. */
export function availableFunds(balance: number, locks: FundLock[] = loadLocks()) {
  return Math.max(0, Math.round((balance - lockedTotal(locks)) * 100) / 100);
}

export function addLock(amount: number, note: string, unlockAt: string | null) {
  const lock: FundLock = { id: Date.now(), amount, note, createdAt: new Date().toISOString(), unlockAt };
  saveLocks([lock, ...loadLocks()]);
  return lock;
}

export function releaseLock(id: number) {
  saveLocks(loadLocks().filter(l => l.id !== id));
}

export function useFunds() {
  const [locks, setLocks] = useState<FundLock[]>([]);
  const [plan, setPlan] = useState<AutoInvestPlan>(emptyPlan);

  useEffect(() => {
    const sync = () => { setLocks(loadLocks()); setPlan(loadPlan()); };
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    const id = setInterval(sync, 5000); // expire time-based locks
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener("storage", sync); clearInterval(id); };
  }, []);

  return { locks, plan, locked: lockedTotal(locks) };
}
