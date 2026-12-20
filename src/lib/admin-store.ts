// Demo admin store backed by localStorage. Not for production.
import { useEffect, useState } from "react";
import { mergeCentralTrades } from "./trade-sync";
import { pendingInvestmentRequest } from "./investment-policy";
import { subscribeFinancialChanges, notifyFinancialChange } from "./financial-live";
import { collectRewardFn, deleteRewardFn, listRewardsFn, saveRewardsFn } from "./rewards.functions";
import { withTimeout } from "./async";

type AdminDashboardSnapshot = {
  ok: true;
  wallets: Array<{ email: string; balance: number }>;
  earnings: Array<{ email: string; amount: number }>;
  payments: Array<{
    id: number;
    email: string;
    status: string;
    data: Record<string, unknown>;
    created_at: string;
  }>;
  holdings: Array<{
    email: string;
    sym: string;
    name: string;
    units: number;
    cost_usd: number;
    pnl_adjustment: number;
  }>;
  trades: Array<{ id: number; email: string; data: Record<string, unknown>; created_at: string }>;
  investments: Array<{
    id: number;
    email: string;
    data: import("./markets").Position & {
      finalProfit?: number;
      profitOverride?: number;
      pendingProfitOverride?: number;
      openedAt?: string;
    };
    status: "pending" | "active" | "closed" | "rejected" | "deleted";
    opened_at: string | null;
    collected: number;
    profit_adjustment: number;
  }>;
};

export type UserAccount = {
  id: number;
  name: string;
  email: string;
  phone: string;
  balance: number;
  onHold?: number;
  earnings?: number;
  status: "active" | "suspended" | "pending";
  kyc: "verified" | "pending" | "rejected";
  joined: string;
};

export type FundsBucket = "balance" | "earnings" | "onHold";


export type AdminAccount = {
  id: number;
  name: string;
  email: string;
  role: "super_admin" | "admin" | "support" | "finance";
  status: "active" | "disabled";
  lastLogin: string;
};

export type Payment = {
  id: number;
  user: string;
  email: string;
  type: "deposit" | "withdrawal";
  amount: number;
  method: "Crypto" | "Bank" | "Card";
  reference: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  /** Uploaded payment receipt (data URL) submitted by the user. */
  receipt?: string;
  receiptName?: string;
  /** Withdrawal payout destination or deposit network label. */
  destination?: string;
  decidedAt?: string;
};


export type Trade = {
  id: number;
  user: string;
  /** Account email of the trader (present for trades placed from the user panel). */
  email?: string;
  symbol: string;
  side: "BUY" | "SELL";
  qty: number;
  price: number;
  status: "pending" | "open" | "closed" | "cancelled" | "deleted";
  pnl: number;
  createdAt: string;
  segment?: SegmentId;
  source?: "manual" | "ai-bot";
  profitOverride?: number | null;
  pendingProfitOverride?: number | null;
  position?: import("./markets").Position;
  investmentId?: number;
  serverId?: number;
};

export type TradeOutcomeTiming = "now" | "close";

export type OutcomeMode = "manual" | "profit" | "loss";

export type SegmentId =
  | "forex" | "crypto" | "commodities" | "stocks"
  | "staking" | "mining" | "community";

export type SegmentSetting = {
  enabled: boolean;
  outcomeMode: OutcomeMode;
  profitPct: number;
  lossPct: number;
  minAmount: number;
  /** Optional window (datetime-local strings) limiting which trades this market's outcome hits. */
  fromAt?: string;
  toAt?: string;
};

export const SEGMENTS: { id: SegmentId; label: string }[] = [
  { id: "forex", label: "Forex" },
  { id: "crypto", label: "Crypto" },
  { id: "commodities", label: "Commodities" },
  { id: "stocks", label: "Stocks" },
  { id: "staking", label: "Staking" },
  { id: "mining", label: "Mining" },
  { id: "community", label: "Community" },
];

export type AiBotSettings = {
  enabled: boolean;
  name: string;
  strategy: "conservative" | "balanced" | "aggressive";
  tradesPerDay: number;
  winRatePct: number;
  maxTradeAmount: number;
  segments: SegmentId[];
};

export type TradingSettings = {
  /** "profit" forces winning trades, "loss" forces losing trades, "manual" leaves P&L untouched. */
  outcomeMode: OutcomeMode;
  profitPct: number;
  lossPct: number;
  autoApplyToNewTrades: boolean;
  tradingEnabled: boolean;
  /** Markets the global outcome applies to. Empty = every market. */
  globalSegments: SegmentId[];
  /** Time window (datetime-local strings) limiting which trades the global outcome hits. */
  timeframeEnabled: boolean;
  timeframeFrom: string;
  timeframeTo: string;
  segments: Record<SegmentId, SegmentSetting>;
  aiBot: AiBotSettings;
};

export const SUPPORT_WHATSAPP_NUMBER = "+16592210457";

export type PlatformSettings = {
  platformName: string;
  supportEmail: string;
  minDeposit: number;
  minWithdrawal: number;
  tradingFeePct: number;
  withdrawalFeePct: number;
  maintenanceMode: boolean;
  registrationsOpen: boolean;
  payoutWallet: string;
  payoutWallets: { usdt: string; btc: string; eth: string };
  payoutEnabled: { usdt: boolean; btc: boolean; eth: boolean; bank: boolean };
  bankPayout: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    swift: string;
    branch: string;
    instructions: string;
  };
  support: {
    phone: string;
    telegramEnabled: boolean;
    telegramHandle: string;
    whatsappEnabled: boolean;
    whatsappNumber: string;
  };
};


export type LiveChatSettings = {
  enabled: boolean;
  provider: "internal" | "tawk" | "intercom" | "crisp";
  welcomeMessage: string;
  offlineMessage: string;
  agentName: string;
  responseTimeMins: number;
  workingHours: string;
  showOnLogin: boolean;
  autoOpenAfterSecs: number;
};

const K = "quantyra_admin_store_v1";

export type Reward = {
  id: number;
  email: string;
  user: string;
  title: string;
  type: "bonus" | "cashback" | "referral" | "loyalty" | "promo" | "profit";
  amount: number;
  note?: string;
  status: "assigned" | "credited";
  createdAt: string;
};

type Store = {
  users: UserAccount[];
  admins: AdminAccount[];
  payments: Payment[];
  trades: Trade[];
  rewards: Reward[];
  /** Admin-set profit/loss adjustments on a user's current holdings: email -> symbol -> USD. */
  holdingPnl: Record<string, Record<string, number>>;
  settings: PlatformSettings;
  liveChat: LiveChatSettings;
  trading: TradingSettings;
};

const seed: Store = {
  users: [
    { id: 1, name: "Amani Mwangi", email: "user@demo.com", phone: "+254712345678", balance: 57890.5, status: "active", kyc: "verified", joined: "2024-08-12" },
    { id: 2, name: "Brian Otieno", email: "brian.o@demo.com", phone: "+254700111222", balance: 12450, status: "active", kyc: "verified", joined: "2024-09-03" },
    { id: 3, name: "Cynthia Wairimu", email: "cynthia.w@demo.com", phone: "+254733998877", balance: 320000, status: "active", kyc: "verified", joined: "2023-11-22" },
    { id: 4, name: "David Kiprop", email: "david.k@demo.com", phone: "+254722334455", balance: 875.3, status: "suspended", kyc: "rejected", joined: "2025-01-14" },
    { id: 5, name: "Esther Njeri", email: "esther.n@demo.com", phone: "+254799887766", balance: 45200.1, status: "active", kyc: "pending", joined: "2024-05-08" },
    { id: 6, name: "Felix Omondi", email: "felix.o@demo.com", phone: "+254701020304", balance: 0, status: "pending", kyc: "pending", joined: "2026-06-20" },
  ],
  admins: [
    { id: 1, name: "Admin User", email: "admin@demo.com", role: "super_admin", status: "active", lastLogin: "2026-06-26 09:12" },
    { id: 2, name: "Grace Finance", email: "grace.f@quantyra.com", role: "finance", status: "active", lastLogin: "2026-06-25 18:44" },
    { id: 3, name: "Sam Support", email: "sam.s@quantyra.com", role: "support", status: "active", lastLogin: "2026-06-26 08:01" },
  ],
  payments: [],
  trades: [],
  rewards: [],
  holdingPnl: {},
  settings: {
    platformName: "Quantyra trading",
    supportEmail: "support@quantyra.com",
    minDeposit: 100,
    minWithdrawal: 500,
    tradingFeePct: 0.5,
    withdrawalFeePct: 1,
    maintenanceMode: false,
    registrationsOpen: true,
    payoutWallet: "TXk9Zq4Lm2Vb8Rn6Yw3Hc7Ju5Pd1Sf0Ae",
    payoutWallets: {
      usdt: "TXk9Zq4Lm2Vb8Rn6Yw3Hc7Ju5Pd1Sf0Ae",
      btc: "bc1qh7x2mv8u4kq3z9r5t6yn0lp2sd4fg8jc1ka7we",
      eth: "0x7A3fD1c9E2b45A8D0f16C3e97B2d5Ea48C1b90F3",
    },
    payoutEnabled: { usdt: true, btc: true, eth: true, bank: false },
    bankPayout: {
      bankName: "",
      accountName: "",
      accountNumber: "",
      swift: "",
      branch: "",
      instructions: "",
    },
    support: {
      phone: SUPPORT_WHATSAPP_NUMBER,
      telegramEnabled: false,
      telegramHandle: "",
      whatsappEnabled: true,
      whatsappNumber: SUPPORT_WHATSAPP_NUMBER,
    },
  },

  liveChat: {
    enabled: true,
    provider: "internal",
    welcomeMessage: "Karibu! How can we help you trade today?",
    offlineMessage: "We're offline. Leave a message and we'll reply within an hour.",
    agentName: "Quantyra Support",
    responseTimeMins: 5,
    workingHours: "Mon–Sat, 8:00 — 20:00 EAT",
    showOnLogin: true,
    autoOpenAfterSecs: 0,
  },
  trading: {
    outcomeMode: "manual",
    profitPct: 20,
    lossPct: 10,
    autoApplyToNewTrades: false,
    tradingEnabled: true,
    globalSegments: [],
    timeframeEnabled: false,
    timeframeFrom: "",
    timeframeTo: "",
    segments: SEGMENTS.reduce((acc, s) => {
      acc[s.id] = { enabled: true, outcomeMode: "manual", profitPct: 20, lossPct: 10, minAmount: 50, fromAt: "", toAt: "" };
      return acc;
    }, {} as Record<SegmentId, SegmentSetting>),
    aiBot: {
      enabled: true,
      name: "Quantyra AI Trader",
      strategy: "balanced",
      tradesPerDay: 6,
      winRatePct: 75,
      maxTradeAmount: 1000,
      segments: ["forex", "crypto"],
    },
  },
};

function read(): Store {
  if (typeof window === "undefined") return seed;
  try {
    const raw = localStorage.getItem(K);
    if (!raw) return seed;
    const saved = JSON.parse(raw) as Partial<Store>;
    return {
      ...seed,
      ...saved,
      rewards: saved.rewards ?? [],
      holdingPnl: saved.holdingPnl ?? {},
      settings: {
        ...seed.settings,
        ...saved.settings,
        payoutWallets: { ...seed.settings.payoutWallets, ...(saved.settings?.payoutWallets ?? {}) },
        payoutEnabled: { ...seed.settings.payoutEnabled, ...(saved.settings?.payoutEnabled ?? {}) },
        bankPayout: { ...seed.settings.bankPayout, ...(saved.settings?.bankPayout ?? {}) },
        support: { ...seed.settings.support, ...(saved.settings?.support ?? {}) },
      },

      trading: {
        ...seed.trading,
        ...saved.trading,
        segments: { ...seed.trading.segments, ...(saved.trading?.segments ?? {}) },
        aiBot: { ...seed.trading.aiBot, ...(saved.trading?.aiBot ?? {}) },
      },
    };
  } catch { return seed; }
}
function write(s: Store) {
  if (typeof window !== "undefined") localStorage.setItem(K, JSON.stringify(s));
}

const listeners = new Set<() => void>();
let state: Store | null = null;
function get(): Store { if (!state) state = read(); return state; }
function set(updater: (s: Store) => Store) {
  state = updater(get()); write(state); listeners.forEach(l => l());
}

/* ---- AI bot settings shared through the backend ----
   The AI bot setup is chosen by an administrator but must apply to every
   visitor of the live site, so it is stored centrally instead of per browser. */
const AI_BOT_KEY = "ai_bot";
let aiBotPulled = false;

async function pullAiBot() {
  if (aiBotPulled || typeof window === "undefined") return;
  aiBotPulled = true;
  try {
    const { cloudGetSetting } = await import("@/lib/settings.functions");
    const res = await cloudGetSetting({ data: { key: AI_BOT_KEY } });
    if (res?.ok && res.value && typeof res.value === "object") {
      set(s => ({ ...s, trading: { ...s.trading, aiBot: { ...s.trading.aiBot, ...(res.value as Partial<AiBotSettings>) } } }));
    }
  } catch { /* keep local settings when offline */ }
}

async function pushAiBot(cfg: AiBotSettings) {
  if (typeof window === "undefined") return;
  try {
    const [{ cloudSaveSetting }, { getCloudToken }] = await Promise.all([
      import("@/lib/settings.functions"),
      import("@/lib/demo-auth"),
    ]);
    await cloudSaveSetting({ data: { token: getCloudToken(), key: AI_BOT_KEY, value: cfg } });
  } catch (error) {
    const { toast } = await import("sonner");
    toast.error(error instanceof Error ? error.message : "Could not update payment.");
  }
}

/* ---- Payment methods shared through the backend ----
   Which deposit/withdrawal methods are on, and their addresses, are chosen by an
   administrator and must apply on every device. The central record wins over
   browser defaults, so a disabled method never re-enables itself. */
const PAYMENT_METHODS_KEY = "payment_methods";
let paymentPullAt = 0;
let paymentTimer: number | null = null;
let paymentMethodsLoaded = false;
let paymentPushes = 0;
/** True once the central payment-method record has been read on this device. */
export function paymentMethodsReady() { return paymentMethodsLoaded; }
type PaymentMethodSettings = Pick<PlatformSettings, "payoutEnabled" | "payoutWallets" | "bankPayout" | "payoutWallet">;

async function pullPaymentMethods(force = false) {
  if (typeof window === "undefined") return;
  if (!force && Date.now() - paymentPullAt < 4000) return;
  if (paymentPushes > 0) return; // never overwrite an administrator save in flight
  paymentPullAt = Date.now();
  try {
    const { cloudGetSetting } = await import("@/lib/settings.functions");
    const res = await cloudGetSetting({ data: { key: PAYMENT_METHODS_KEY } });
    const v = res?.ok ? (res.value as Partial<PaymentMethodSettings> | null) : null;
    if (paymentPushes > 0) return;
    if (v && typeof v === "object") {
      set(s => ({ ...s, settings: {
        ...s.settings,
        ...(v.payoutWallet !== undefined ? { payoutWallet: v.payoutWallet } : {}),
        payoutEnabled: { ...s.settings.payoutEnabled, ...(v.payoutEnabled ?? {}) },
        payoutWallets: { ...s.settings.payoutWallets, ...(v.payoutWallets ?? {}) },
        bankPayout: { ...s.settings.bankPayout, ...(v.bankPayout ?? {}) },
      } }));
    }
    if (res?.ok && !v) {
      // No central record yet: publish the administrator's current choices once.
      const { getSession } = await import("@/lib/demo-auth");
      if (getSession()?.role === "admin") void pushPaymentMethods(get().settings);
    }
    if (res?.ok && !paymentMethodsLoaded) { paymentMethodsLoaded = true; set(x => ({ ...x })); }
  } catch { /* keep current settings when offline */ }
}

function startPaymentMethodSync() {
  void pullPaymentMethods();
  if (paymentTimer !== null || typeof window === "undefined") return;
  paymentTimer = window.setInterval(() => void pullPaymentMethods(true), 5000);
}

async function pushPaymentMethods(s: PlatformSettings): Promise<boolean> {
  if (typeof window === "undefined") return false;
  paymentPushes++;
  try {
    const [{ cloudSaveSetting }, { getCloudToken }] = await Promise.all([
      import("@/lib/settings.functions"),
      import("@/lib/demo-auth"),
    ]);
    const value: PaymentMethodSettings = { payoutEnabled: s.payoutEnabled, payoutWallets: s.payoutWallets, bankPayout: s.bankPayout, payoutWallet: s.payoutWallet };
    const res = await cloudSaveSetting({ data: { token: getCloudToken(), key: PAYMENT_METHODS_KEY, value } });
    return !!res?.ok;
  } catch { return false; }
  finally { paymentPushes--; paymentPullAt = 0; void pullPaymentMethods(true); }
}

/* ---- Central balances & payments ----
   Balances and deposit/withdrawal requests live in the database so every
   device sees the same data. This store mirrors them and refreshes often. */
const serverBalances = new Map<string, number>();

export type ServerHolding = { email: string; sym: string; name: string; units: number; costUsd: number; pnlAdjustment: number };
const serverHoldings = new Map<string, ServerHolding[]>();

/** Holdings mirrored from the central database (visible to admin on any device). */
export function serverHoldingsOf(email: string): ServerHolding[] {
  return serverHoldings.get(email.toLowerCase().trim()) ?? [];
}
const unsynced = new Set<number>();
const serverEarnings = new Map<string, number>();
let syncTimer: number | null = null;
let syncing = false;
let financialCacheGeneration = 0;
let rewardsMigratedFor = "";

export function balanceOf(email: string): number {
  return serverBalances.get(email.toLowerCase().trim()) ?? 0;
}

export function earningsOf(email: string): number {
  return serverEarnings.get(email.toLowerCase().trim()) ?? 0;
}

async function cloudToken() {
  const { getCloudToken } = await import("@/lib/demo-auth");
  return getCloudToken();
}

export async function pullServer() {
  if (typeof window === "undefined") return;
  if (syncing) { window.setTimeout(()=>void pullServer(),100); return; }
  syncing = true;
  const generation = financialCacheGeneration;
  try {
    const [fns, token] = await Promise.all([import("@/lib/balance.functions"), cloudToken()]);
    if (!token) return;
    if (rewardsMigratedFor !== token) {
      // Only validated administrators can import previously assigned rewards.
      try { await withTimeout(saveRewardsFn({ data: { token, rewards: get().rewards } })); } catch { /* users read central rewards only */ }
      rewardsMigratedFor = token;
    }
    const rewards = await withTimeout(listRewardsFn({ data: { token } }));
    if (await cloudToken() !== token || generation !== financialCacheGeneration) return;
    set(s => ({ ...s, rewards }));
    const dashboard = await withTimeout(fns.getAdminDashboardSnapshot({ data: { token } }));
    if (await cloudToken() !== token || generation !== financialCacheGeneration) return;
    if (!dashboard.ok) throw new Error(dashboard.error);
    const snapshot = dashboard as AdminDashboardSnapshot;
    const pay = {
      ok: true as const,
      payments: snapshot.payments.map(row => ({
        ...row.data,
        id: Number(row.id),
        email: row.email,
        status: row.status,
        createdAt: row.data?.createdAt ?? row.created_at,
      })),
    };
    const bal = {
      ok: true as const,
      balances: Object.fromEntries(snapshot.wallets.map(row => [row.email, Number(row.balance)])),
    };
    const earnings = {
      ok: true as const,
      earnings: Object.fromEntries(snapshot.earnings.map(row => [row.email, Number(row.amount)])),
    };
    const hld = {
      ok: true as const,
      holdings: snapshot.holdings.map(row => ({
        email: row.email,
        sym: row.sym,
        name: row.name,
        units: Number(row.units),
        costUsd: Number(row.cost_usd),
        pnlAdjustment: Number(row.pnl_adjustment),
      })),
    };
    const trd = {
      ok: true as const,
      trades: snapshot.trades.map(row => ({
        ...row.data,
        serverId: Number(row.id),
        email: row.email,
      })) as Trade[],
    };
    const plans: Trade[] = snapshot.investments.map(r => ({
      id: r.id,
      investmentId: r.id,
      email: r.email,
      user: r.email,
      symbol: r.data.sym,
      side: r.data.side,
      qty: r.data.amount / r.data.entry,
      price: r.data.entry,
      status: r.status === "deleted" ? "deleted" : pendingInvestmentRequest(r as never) ? "pending" : r.status === "closed" ? "closed" : r.status === "active" ? "open" : "cancelled",
      pnl: r.status === "closed" ? Number(r.data.finalProfit ?? 0) : r.data.profitOverride != null ? Number(r.data.profitOverride) : Number(r.profit_adjustment) - Number(r.collected),
      profitOverride: r.data.profitOverride ?? null,
      pendingProfitOverride: r.data.pendingProfitOverride ?? null,
      createdAt: r.opened_at ?? r.data.openedAt ?? "",
      segment: r.data.cls,
      position: r.data,
    }));
    const planKeys = new Set(plans.map(r => `${r.email}:${r.id}`));
    set(s => ({ ...s, trades: mergeCentralTrades(s.trades, [...plans, ...trd.trades.filter((t: Trade) => !planKeys.has(`${t.email}:${t.id}`))]) }));
    if (hld.ok) {
      serverHoldings.clear();
      const pnl: Record<string, Record<string, number>> = {};
      for (const h of hld.holdings) {
        const e = h.email.toLowerCase().trim();
        const list = serverHoldings.get(e) ?? [];
        list.push(h);
        serverHoldings.set(e, list);
        (pnl[e] ??= {})[h.sym] = h.pnlAdjustment;
      }
      set(s => ({ ...s, holdingPnl: { ...s.holdingPnl, ...pnl } }));
    }
    if (bal.ok) {
      serverBalances.clear();
      for (const [e, b] of Object.entries(bal.balances)) serverBalances.set(e, b);
    }
    if (earnings.ok) {
      serverEarnings.clear();
      for (const [e, amount] of Object.entries(earnings.earnings)) serverEarnings.set(e.toLowerCase().trim(), amount);
    }
    if (pay.ok) {
      const remote = pay.payments as Payment[];
      const ids = new Set(remote.map(p => p.id));
      set(s => ({
        ...s,
        payments: [...remote, ...s.payments.filter(p => unsynced.has(p.id) && !ids.has(p.id))]
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      }));
    }
    if (bal.ok || earnings.ok) {
      set(s => ({
        ...s,
        users: s.users.map(u => ({
          ...u,
          ...(bal.ok ? { balance: serverBalances.get(u.email.toLowerCase()) ?? 0 } : {}),
          ...(earnings.ok ? { earnings: serverEarnings.get(u.email.toLowerCase()) ?? 0 } : {}),
        })),
      }));
    } else if (!pay.ok) {
      listeners.forEach(l => l());
    }
  } catch (error) { console.warn("Financial records refresh failed", error instanceof Error ? error.message : "Unknown error"); } finally { syncing = false; }
}

export function clearUserFinancialCache() {
  financialCacheGeneration++;
  serverBalances.clear();
  serverHoldings.clear();
  serverEarnings.clear();
  unsynced.clear();
  set(s => ({
    ...s,
    users: s.users.map(user => ({ ...user, balance: 0, onHold: 0, earnings: 0 })),
    payments: [],
    trades: [],
    rewards: [],
    holdingPnl: {},
  }));
}

async function adminAdjust(email: string, delta: number, kind = "admin"): Promise<boolean> {
  if (!delta) return false;
  try {
    const { adminAdjustBalance } = await import("@/lib/balance.functions");
    const res = await withTimeout(adminAdjustBalance({ data: { token: await cloudToken(), email, delta, kind, ref: crypto.randomUUID() } }));
    if (!res.ok) {
      const { toast } = await import("sonner");
      toast.error(res.error);
      return false;
    }
    serverBalances.set(email.toLowerCase().trim(), res.balance);
    listeners.forEach(l => l());
  } catch (error) {
    const { toast } = await import("sonner");
    toast.error(error instanceof Error ? error.message : "Could not update balance.");
    return false;
  }
  notifyFinancialChange();
  void pullServer();
  void import("@/lib/wallet-store").then(({ refreshBalance }) => refreshBalance(email.toLowerCase().trim()))
    .catch(error => console.warn("Wallet refresh failed after admin adjustment", error instanceof Error ? error.message : "Unknown error"));
  return true;
}

async function adminAdjustEarnings(email: string, delta: number): Promise<boolean> {
  if (!delta) return false;
  try {
    const { adminAdjustEarnings: adjust } = await import("@/lib/balance.functions");
    const res = await withTimeout(adjust({ data: { token: await cloudToken(), email, delta, ref: crypto.randomUUID() } }));
    if (!res.ok) {
      const { toast } = await import("sonner");
      toast.error(res.error);
      return false;
    }
    serverEarnings.set(email.toLowerCase().trim(), res.amount);
    listeners.forEach(l => l());
    notifyFinancialChange();
    void pullServer();
    return true;
  } catch (error) {
    const { toast } = await import("sonner");
    toast.error(error instanceof Error ? error.message : "Could not update earnings.");
    return false;
  }
}

function startSync() {
  if (typeof window === "undefined" || syncTimer !== null) return;
  void pullServer();
  subscribeFinancialChanges(() => void pullServer());
  syncTimer = window.setInterval(() => { if (!document.hidden) void pullServer(); }, 4000);
  window.addEventListener("focus", () => void pullServer());
}

async function persistTradeEdit(id: number, patch: Partial<Trade>, email: string) {
  try {
    const token = await cloudToken();
    const trade = get().trades.find(t=>t.id===id && (t.email ?? "").toLowerCase().trim() === email.toLowerCase().trim());
    if (trade?.investmentId) {
      const { actOnInvestment } = await import("./investments.functions");
      const kind = trade.position?.earnKind;
      if (patch.status === "open" || patch.status === "cancelled") {
        await actOnInvestment({ data: { token: token ?? "", id, action: kind === "asset-sale" ? patch.status === "open" ? "approve-close" : "reject-close" : patch.status === "open" ? "approve" : "reject" } });
      }
      if (patch.pendingProfitOverride != null && kind !== "asset-exchange" && kind !== "asset-sale") {
        await actOnInvestment({ data:{token:token??"",id,action:"set-outcome",profit:patch.pendingProfitOverride,profitTiming:"close"} });
      } else if ((patch.profitOverride !== undefined || patch.pnl !== undefined) && kind !== "asset-exchange" && kind !== "asset-sale" && patch.status !== "cancelled") {
        const profit = patch.profitOverride ?? patch.pnl ?? 0;
        await actOnInvestment({ data:{token:token??"",id,action:"set-outcome",profit,profitTiming:"now"} });
      }
      if (patch.status === "closed") await actOnInvestment({ data: { token: token ?? "", id, action: "admin-close" } });
    } else {
      const { updateCentralTrade } = await import("./holdings.functions");
      await updateCentralTrade({data:{token,id,email:String(trade?.email ?? ""),patch}});
    }
    notifyFinancialChange();
    await pullServer();
  } catch (error) {
    const { toast } = await import("sonner");
    toast.error(error instanceof Error ? error.message : "Trade update could not be saved. Please try again.");
    await pullServer();
  }
}

export function useAdminStore() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    void pullAiBot();
    startPaymentMethodSync();
    startSync();
    return () => { listeners.delete(l); };
  }, []);
  return get();
}

export const adminActions = {
  // Users
  toggleUserStatus(id: number) {
    set(s => ({ ...s, users: s.users.map(u => u.id === id ? { ...u, status: u.status === "active" ? "suspended" : "active" } : u) }));
  },
  setKyc(id: number, kyc: UserAccount["kyc"]) {
    set(s => ({ ...s, users: s.users.map(u => u.id === id ? { ...u, kyc } : u) }));
  },
  deleteUser(id: number) {
    set(s => ({ ...s, users: s.users.filter(u => u.id !== id) }));
  },
  adjustBalance(id: number, delta: number) {
    const u = get().users.find(x => x.id === id);
    if (u) void adminAdjust(u.email, delta);
  },
  ensureUser(input: { name: string; email: string; phone?: string }) {
    const email = input.email.toLowerCase().trim();
    if (get().users.some(u => u.email.toLowerCase() === email)) return;
    set(s => ({ ...s, users: [...s.users, {
      id: Date.now(), name: input.name, email, phone: input.phone ?? "",
      balance: 0, onHold: 0, earnings: 0, status: "active", kyc: "pending",
      joined: new Date().toISOString().slice(0, 10),
    }] }));
  },
  updateUserIdentity(email: string, patch: { name?: string; email?: string; phone?: string }) {
    const key = email.toLowerCase().trim();
    set(s => ({ ...s, users: s.users.map(u => u.email.toLowerCase() === key ? {
      ...u,
      name: patch.name ?? u.name,
      email: (patch.email ?? u.email).toLowerCase().trim(),
      phone: patch.phone ?? u.phone,
    } : u) }));
  },
  async adjustFunds(email: string, bucket: FundsBucket, delta: number): Promise<boolean> {
    const key = email.toLowerCase().trim();
    if (!Number.isFinite(delta) || !delta) return false;
    if (bucket === "balance") return adminAdjust(key, delta);
    if (bucket === "earnings") return adminAdjustEarnings(key, delta);
    set(s => ({ ...s, users: s.users.map(u => {
      if (u.email.toLowerCase() !== key) return u;
      const current = u.onHold ?? 0;
      const next = Math.max(0, current + delta);
      return { ...u, onHold: next };
    }) }));
    return true;
  },
  /** Moves today's earnings and on-hold funds back into the main balance. */
  returnBalance(email: string) {
    const key = email.toLowerCase().trim();
    const u = get().users.find(x => x.email.toLowerCase() === key);
    const extra = (u?.earnings ?? 0) + (u?.onHold ?? 0);
    set(s => ({ ...s, users: s.users.map(x => x.email.toLowerCase() === key ? { ...x, earnings: 0, onHold: 0 } : x) }));
    if (extra > 0) void adminAdjust(key, extra, "return");
  },
  // Admins
  addAdmin(a: Omit<AdminAccount, "id" | "lastLogin">) {
    set(s => ({ ...s, admins: [...s.admins, { ...a, id: Date.now(), lastLogin: "—" }] }));
  },
  updateAdmin(id: number, patch: Partial<AdminAccount>) {
    set(s => ({ ...s, admins: s.admins.map(a => a.id === id ? { ...a, ...patch } : a) }));
  },
  removeAdmin(id: number) {
    set(s => ({ ...s, admins: s.admins.filter(a => a.id !== id) }));
  },
  // Payments
  /** Creates a pending deposit/withdrawal request from the user wallet. */
  async submitPayment(input: {
    user: string; email: string; type: Payment["type"]; amount: number;
    method: Payment["method"]; receipt?: string; receiptName?: string; destination?: string;
  }): Promise<Payment> {
    const payment: Payment = {
      id: Date.now(),
      user: input.user,
      email: input.email.toLowerCase().trim(),
      type: input.type,
      amount: input.amount,
      method: input.method,
      reference: `${input.type === "deposit" ? "DP" : "WD"}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      status: "pending",
      createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      ...(input.receipt ? { receipt: input.receipt } : {}),
      ...(input.receiptName ? { receiptName: input.receiptName } : {}),
      ...(input.destination ? { destination: input.destination } : {}),
    };
    const { submitPaymentFn } = await import("@/lib/balance.functions");
    const result = await withTimeout(submitPaymentFn({ data: { token: await cloudToken(), payment } }));
    if (!result.ok) throw new Error(result.error);
    set(s => ({ ...s, payments: [payment, ...s.payments.filter(p => p.id !== payment.id)] }));
    const { patchCachedFinancialSnapshot } = await import("./user-financials");
    patchCachedFinancialSnapshot(payment.email, snapshot => ({
      ...snapshot,
      payments: [{
        id: payment.id,
        email: payment.email,
        status: "pending",
        data: { ...payment },
        created_at: payment.createdAt,
      }, ...snapshot.payments.filter(row => row.id !== payment.id)],
    }));
    unsynced.delete(payment.id);
    notifyFinancialChange();
    void pullServer();
    return payment;
  },
  /** Approving credits (deposit) or debits (withdrawal) the user balance instantly. */
  decidePayment(id: number, ok: boolean) {
    const p = get().payments.find(x => x.id === id);
    if (!p || p.status !== "pending") return;
    void (async () => {
      try {
        const { decidePaymentFn } = await import("@/lib/balance.functions");
        // Make sure the request exists centrally (e.g. created right before auto-approval).
        if (unsynced.has(id)) {
          const { submitPaymentFn } = await import("@/lib/balance.functions");
          await withTimeout(submitPaymentFn({ data: { token: await cloudToken(), payment: p } }));
          unsynced.delete(id);
        }
        const decidedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
        const res = await withTimeout(decidePaymentFn({ data: { token: await cloudToken(), id, ok, decidedAt } }));
        if (!res.ok) { 
          const { toast } = await import("sonner"); 
          toast.error(res.error); 
        }
        else {
          notifyFinancialChange();
          const { patchCachedFinancialSnapshot } = await import("./user-financials");
          patchCachedFinancialSnapshot(p.email, snapshot => {
            const approved = res.status === "approved";
            const delta = approved ? (p.type === "deposit" ? p.amount : -p.amount) : 0;
            return {
              ...snapshot,
              balance: Math.max(0, snapshot.balance + delta),
              payments: snapshot.payments.map(row => row.id === id ? {
                ...row,
                status: approved ? "approved" : "rejected",
              } : row),
            };
          });
          // After success, update local state status
          set(s => ({
            ...s,
            payments: s.payments.map(x => x.id === id ? { ...x, status: ok ? "approved" : "rejected" } : x)
          }));
        }
      } catch { /* ignore */ }
      void pullServer();
      const { refreshBalance } = await import("@/lib/wallet-store");
      void refreshBalance(p.email);
    })();
  },
  /**
   * Creates a back-dated deposit/withdrawal record with an admin-chosen date & time.
   * Approved records adjust the user's balance immediately.
   */
  addHistoricalPayment(input: {
    user: string; email: string; type: Payment["type"]; amount: number;
    method: Payment["method"]; status: Payment["status"]; createdAt: string;
    reference?: string; destination?: string;
  }): Payment {
    const payment: Payment = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      user: input.user,
      email: input.email.toLowerCase().trim(),
      type: input.type,
      amount: input.amount,
      method: input.method,
      reference: input.reference?.trim()
        || `${input.type === "deposit" ? "DP" : "WD"}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      status: input.status,
      createdAt: input.createdAt,
      ...(input.destination ? { destination: input.destination } : {}),
      ...(input.status !== "pending" ? { decidedAt: input.createdAt } : {}),
    };
    unsynced.add(payment.id);
    set(s => ({ ...s, payments: [payment, ...s.payments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) }));
    void (async () => {
      try {
        const { addHistoricalPaymentFn } = await import("@/lib/balance.functions");
        const res = await addHistoricalPaymentFn({ data: { token: await cloudToken(), payment } });
        if (!res.ok) { const { toast } = await import("sonner"); toast.error(res.error); }
      } catch { /* ignore */ }
      unsynced.delete(payment.id);
      await pullServer();
    })();
    return payment;
  },
  /** Creates a back-dated trade with an exact outcome, bypassing auto outcome rules. */
  addHistoricalTrade(t: Omit<Trade, "id">) {
    const trade: Trade = { ...t, id: Date.now() + Math.floor(Math.random() * 1000) };
    set(s => ({
      ...s,
      trades: [trade, ...s.trades].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    }));
    return trade;
  },



  // Trades
  closeTrade(id: number, email: string) {
    const trade = get().trades.find(t => t.id === id && t.email === email);
    const scheduled = !trade?.investmentId && typeof trade?.pendingProfitOverride === "number"
      ? trade.pendingProfitOverride
      : undefined;
    const patch: Partial<Trade> = {
      status: "closed",
      ...(scheduled !== undefined
        ? { pnl: scheduled, profitOverride: scheduled, pendingProfitOverride: null }
        : {}),
    };
    set(s => ({ ...s, trades: s.trades.map(t => t.id === id && t.email === email ? { ...t, ...patch } : t) }));
    void persistTradeEdit(id,patch,email);
  },
  cancelTrade(id: number, email: string) {
    set(s => ({ ...s, trades: s.trades.map(t => t.id === id && t.email === email ? { ...t, status: "cancelled" } : t) }));
    void persistTradeEdit(id,{status:"cancelled"},email);
  },
  /** A user placed a trade — it waits in "pending" until an admin approves it. */
  submitUserTrade(t: Omit<Trade, "id" | "createdAt" | "status" | "pnl">): number {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    set(s => ({
      ...s,
      trades: [{
        ...t,
        id,
        pnl: 0,
        status: "pending" as Trade["status"],
        createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
      }, ...s.trades],
    }));
    return id;
  },
  /** Approves a pending trade so it starts running for the user. */
  approveTrade(id: number, email: string) {
    set(s => ({
      ...s,
      trades: s.trades.map(t => {
        if (t.id !== id || t.email !== email || t.status !== "pending") return t;
        const seg = t.segment ? s.trading.segments[t.segment] : undefined;
        const mode = seg && seg.outcomeMode !== "manual" ? seg.outcomeMode : s.trading.outcomeMode;
        const profitPct = seg && seg.outcomeMode !== "manual" ? seg.profitPct : s.trading.profitPct;
        const lossPct = seg && seg.outcomeMode !== "manual" ? seg.lossPct : s.trading.lossPct;
        let pnl = t.pnl;
        let profitOverride = t.profitOverride;
        if (s.trading.autoApplyToNewTrades && mode !== "manual" && typeof t.pendingProfitOverride !== "number") {
          const notional = t.qty * t.price;
          pnl = mode === "profit" ? (notional * profitPct) / 100 : -(notional * lossPct) / 100;
          profitOverride = Number(pnl.toFixed(2));
        }
        return {
          ...t,
          status: "open" as Trade["status"],
          pnl,
          ...(profitOverride !== undefined ? { profitOverride } : {}),
        };
      }),
    }));
    const trade=get().trades.find(t=>t.id===id && t.email === email);
    if (trade) void persistTradeEdit(id,{
      status:trade.status,
      pnl:trade.pnl,
      ...(trade.profitOverride !== undefined ? { profitOverride:trade.profitOverride } : {}),
    },email);
  },
  /** Rejects a pending trade — the user's stake is returned. */
  rejectTrade(id: number, email: string) {
    set(s => ({
      ...s,
      trades: s.trades.map(t => t.id === id && t.email === email && t.status === "pending"
        ? { ...t, status: "cancelled" as Trade["status"] } : t),
    }));
    void persistTradeEdit(id,{status:"cancelled"},email);
  },

  addTrade(t: Omit<Trade, "id" | "createdAt"> & { createdAt?: string }) {
    set(s => {
      const settings = s.trading;
      const seg = t.segment ? settings.segments[t.segment] : undefined;
      const mode = seg && seg.outcomeMode !== "manual" ? seg.outcomeMode : settings.outcomeMode;
      const profitPct = seg && seg.outcomeMode !== "manual" ? seg.profitPct : settings.profitPct;
      const lossPct = seg && seg.outcomeMode !== "manual" ? seg.lossPct : settings.lossPct;
      let pnl = t.pnl;
      if (settings.autoApplyToNewTrades && mode !== "manual") {
        const notional = t.qty * t.price;
        pnl = mode === "profit" ? (notional * profitPct) / 100 : -(notional * lossPct) / 100;
      }
      return {
        ...s,
        trades: [{
          ...t,
          pnl,
          id: Date.now(),
          createdAt: t.createdAt ?? new Date().toISOString().slice(0, 16).replace("T", " "),
        }, ...s.trades],
      };
    });
  },
  updateTrade(id: number, patch: Partial<Trade>, email: string) {
    set(s => ({ ...s, trades: s.trades.map(t => t.id === id && t.email === email ? { ...t, ...patch } : t) }));
    void persistTradeEdit(id, { ...patch, ...(patch.pnl !== undefined ? { profitOverride:patch.pnl, pendingProfitOverride:null } : {}) },email);
  },
  async deleteTrade(id: number, email: string) {
    try {
      const { deleteCentralTrade } = await import("./holdings.functions");
      await deleteCentralTrade({ data: { token: await cloudToken(), id, email } });
      set(s => ({ ...s, trades: s.trades.filter(t => t.id !== id || t.email?.toLowerCase().trim() !== email.toLowerCase().trim()) }));
      notifyFinancialChange();
      await pullServer();
      return true;
    } catch {
      const { toast } = await import("sonner");
      toast.error("Trade could not be deleted. Please try again.");
      return false;
    }
  },
  /** Forces a single trade into profit or loss with an exact USD amount. */
  setTradeOutcome(
    id: number,
    outcome: "profit" | "loss",
    amount: number,
    email: string,
    opts?: { applyAt?: TradeOutcomeTiming; close?: boolean },
  ) {
    const magnitude = Math.round(Math.abs(amount) * 100) / 100;
    const value = outcome === "profit" ? magnitude : -magnitude;
    if (opts?.applyAt === "close" && !opts.close) {
      const patch: Partial<Trade> = { profitOverride: null, pendingProfitOverride: value };
      set(s => ({ ...s, trades: s.trades.map(t => t.id === id && t.email === email ? { ...t, ...patch } : t) }));
      void persistTradeEdit(id,patch,email);
      return;
    }
    const patch: Partial<Trade> = {
      pnl: value,
      profitOverride: value,
      pendingProfitOverride: null,
      ...(opts?.close ? { status: "closed" as const } : {}),
    };
    set(s => ({ ...s, trades: s.trades.map(t => t.id === id && t.email === email ? { ...t, ...patch } : t) }));
    void persistTradeEdit(id,patch,email);
  },
  /** Files an instant buy/sell straight into the completed trade history — no approval, no auto outcome. */
  recordCompletedTrade(t: Omit<Trade, "id" | "createdAt" | "status"> & { createdAt?: string }) {
    const record: Trade = {
      ...t,
      id: Date.now() + Math.floor(Math.random() * 1000),
      status: "closed" as Trade["status"],
      createdAt: t.createdAt ?? new Date().toISOString().slice(0, 16).replace("T", " "),
    };
    set(s => ({ ...s, trades: [record, ...s.trades] }));
    // Central copy so the admin sees it on any device.
    void (async () => {
      try {
        const { recordTradeFn } = await import("@/lib/holdings.functions");
        await recordTradeFn({ data: { token: await cloudToken(), trade: record } });
      } catch { /* offline — stays local */ }
    })();
  },
  /** Sets an exact USD profit/loss adjustment on one of a user's current holdings. */
  setHoldingPnl(email: string, sym: string, usd: number) {
    const key = email.toLowerCase().trim();
    if (!key || !sym) return;
    const rounded = Math.round(usd * 100) / 100;
    set(s => {
      const forUser = { ...(s.holdingPnl[key] ?? {}) };
      if (Math.abs(rounded) < 1e-9) delete forUser[sym]; else forUser[sym] = rounded;
      return { ...s, holdingPnl: { ...s.holdingPnl, [key]: forUser } };
    });
    void (async () => {
      try {
        const { setHoldingPnlFn } = await import("@/lib/holdings.functions");
        await setHoldingPnlFn({ data: { token: await cloudToken(), email: key, sym, usd: rounded } });
        notifyFinancialChange();
      } catch { /* offline — stays local */ }
    })();
  },
  // Rewards
  async addReward(r: Omit<Reward, "id" | "createdAt" | "status"> & { status?: Reward["status"] }) {
    const reward: Reward = {
      ...r,
      email: r.email.toLowerCase().trim(),
      status: "assigned",
      id: Date.now(),
      createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
    };
    try {
      await saveRewardsFn({ data: { token: await cloudToken(), rewards: [reward] } });
      set(s => ({ ...s, rewards: [reward, ...s.rewards] }));
      notifyFinancialChange();
      return true;
    } catch (error) {
      const { toast } = await import("sonner");
      toast.error(error instanceof Error ? error.message : "Could not assign reward.");
      return false;
    }
  },
  async deleteReward(id: number) {
    try {
      await deleteRewardFn({ data: { token: await cloudToken(), id } });
      set(s => ({ ...s, rewards: s.rewards.filter(r => r.id !== id) }));
      notifyFinancialChange();
    } catch (error) {
      const { toast } = await import("sonner");
      toast.error(error instanceof Error ? error.message : "Could not delete reward.");
    }
  },
  /** Marks a reward credited and adds its value to the user's balance. */
  async creditReward(id: number) {
    const reward = get().rewards.find(r => r.id === id);
    if (!reward || reward.status === "credited") return;
    const result = await collectRewardFn({ data: { token: await cloudToken(), id } });
    set(s => ({
      ...s,
      rewards: s.rewards.map(r => r.id === id ? { ...r, status: "credited" } : r),
    }));
    const { refreshBalance } = await import("./wallet-store");
    await refreshBalance(reward.email);
    notifyFinancialChange();
    return result;
  },
  /** Applies the configured outcome mode to every trade (or only open ones).
   *  Per-segment settings win when the segment is not on "manual". */
  applyOutcomeToAll(opts: { onlyOpen: boolean; segment?: SegmentId; timing?: TradeOutcomeTiming }) {
    const { trading, trades } = get();
    for (const trade of trades) {
      if (opts.onlyOpen && trade.status !== "open") continue;
      if (opts.timing === "close" && !["open", "pending"].includes(trade.status)) continue;
      if (opts.segment && trade.segment !== opts.segment) continue;
      if (!opts.segment && trading.globalSegments.length > 0 && !(trade.segment && trading.globalSegments.includes(trade.segment))) continue;
      const segment = trade.segment ? trading.segments[trade.segment] : undefined;
      const inWindow = (from?: string, to?: string) => {
        const timestamp = trade.createdAt;
        if (from && timestamp < from.replace("T", " ")) return false;
        if (to && timestamp > to.replace("T", " ")) return false;
        return true;
      };
      if (opts.segment) {
        if (!inWindow(segment?.fromAt, segment?.toAt)) continue;
      } else if (trading.timeframeEnabled && !inWindow(trading.timeframeFrom, trading.timeframeTo)) continue;
      const mode = segment && segment.outcomeMode !== "manual" ? segment.outcomeMode : trading.outcomeMode;
      if (mode === "manual") continue;
      const profitPct = segment && segment.outcomeMode !== "manual" ? segment.profitPct : trading.profitPct;
      const lossPct = segment && segment.outcomeMode !== "manual" ? segment.lossPct : trading.lossPct;
      const notional = trade.qty * trade.price;
      const amount = mode === "profit" ? (notional * profitPct) / 100 : (notional * lossPct) / 100;
      adminActions.setTradeOutcome(trade.id, mode, amount, trade.email ?? "", { applyAt: opts.timing ?? "now" });
    }
  },
  setAllTradesStatus(status: Trade["status"], opts: { onlyOpen: boolean }) {
    const selected = get().trades.filter(t => !opts.onlyOpen || t.status === "open");
    for (const trade of selected) {
      if (status === "closed" && trade.status === "open") adminActions.closeTrade(trade.id, trade.email ?? "");
      else if (status === "cancelled" && trade.status === "pending") adminActions.rejectTrade(trade.id, trade.email ?? "");
    }
  },
  saveTrading(patch: Partial<TradingSettings>) {
    set(s => ({ ...s, trading: { ...s.trading, ...patch } }));
  },
  saveSegment(id: SegmentId, patch: Partial<SegmentSetting>) {
    set(s => ({ ...s, trading: { ...s.trading, segments: { ...s.trading.segments, [id]: { ...s.trading.segments[id], ...patch } } } }));
  },
  saveAiBot(patch: Partial<AiBotSettings>) {
    set(s => ({ ...s, trading: { ...s.trading, aiBot: { ...s.trading.aiBot, ...patch } } }));
    void pushAiBot(get().trading.aiBot);
  },
  toggleAiBotSegment(id: SegmentId) {
    set(s => {
      const cur = s.trading.aiBot.segments;
      const segments = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
      return { ...s, trading: { ...s.trading, aiBot: { ...s.trading.aiBot, segments } } };
    });
    void pushAiBot(get().trading.aiBot);
  },
  // Settings
  saveSettings(patch: Partial<PlatformSettings>) {
    set(s => ({ ...s, settings: { ...s.settings, ...patch } }));
    if (patch.payoutEnabled || patch.payoutWallets || patch.bankPayout || patch.payoutWallet !== undefined) return pushPaymentMethods(get().settings);
    return Promise.resolve(true);
  },
  saveLiveChat(patch: Partial<LiveChatSettings>) {
    set(s => ({ ...s, liveChat: { ...s.liveChat, ...patch } }));
  },
  reset() { set(() => seed); },
};
