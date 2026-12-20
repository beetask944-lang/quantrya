/**
 * Central wallet balances. The database is the single source of truth:
 * every change goes through one atomic, idempotent database function, so
 * simultaneous changes from different devices can never corrupt a balance.
 */
import { createServerFn } from "@tanstack/react-start";
import { directWalletChangeAllowed } from "./investment-policy";
import { effectiveMainBalance } from "./financial-amounts";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function actorOf(token?: string) {
  if (!token) return null;
  const { data } = await (await db())
    .from("platform_sessions")
    .select("email,role,platform_accounts(role,status,data)")
    .eq("token", token)
    .maybeSingle();
  if (!data) return null;
  const account = data.platform_accounts as { role: string; status: string; data: Record<string, unknown> } | null;
  if (!account || account.status !== "active" || account.role !== data.role) return null;
  return { email: data.email as string, role: data.role as string, account };
}

const norm = (e: string) => String(e).toLowerCase().trim();

export type ProfitTransferStatus = "pending" | "approved" | "rejected";
export type ProfitTransfer = {
  id: number;
  email: string;
  amount: number;
  status: ProfitTransferStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
};
export type ProfitTransferPolicy = { enabled: boolean; limit: number | null };

/** Current administrator-controlled profit-transfer policy for the signed-in user. */
export const getProfitTransferPolicy = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "user") {
      return { ok: false as const, error: "Not authorised." };
    }
    const profile = actor.account.data;
    const rawLimit = profile?.profitTransferLimit;
    const limit = typeof rawLimit === "number" && Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : null;
    return {
      ok: true as const,
      policy: { enabled: profile?.profitTransferEnabled === true, limit } satisfies ProfitTransferPolicy,
    };
  });

/** Admin: set or clear a user's profit-transfer unlock policy. */
export const adminSetProfitTransferPolicy = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; enabled: boolean; limit: number | null }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const normalizedLimit = data.limit === null ? null : Math.round(data.limit * 100) / 100;
    if (
      typeof data.enabled !== "boolean" ||
      (data.limit !== null && (!Number.isFinite(data.limit) || data.limit <= 0 || normalizedLimit === 0))
    ) {
      return { ok: false as const, error: "Enter a positive transfer unlock threshold or leave it empty." };
    }
    const { error } = await (await db()).rpc("admin_set_profit_transfer_policy", {
      _token: data.token,
      _email: norm(data.email),
      _enabled: data.enabled,
      _limit: normalizedLimit,
    });
    if (error) {
      console.error("admin_set_profit_transfer_policy failed", error.message);
      return {
        ok: false as const,
        error: error.message.includes("NOT_AUTHORISED")
          ? "Not authorised."
          : error.message.includes("INVALID_TRANSFER_POLICY")
            ? "Enter a positive transfer unlock threshold or leave it empty."
            : error.message.includes("ACCOUNT_NOT_FOUND")
              ? "User account not found."
              : "Could not save transfer settings.",
      };
    }
    return { ok: true as const };
  });

async function apply(email: string, delta: number, kind: string, ref: string | null, clamp = false) {
  const { data, error } = await (await db()).rpc("apply_balance_change", {
    _email: norm(email), _delta: Math.round(delta * 100) / 100, _kind: kind, _ref: ref, _clamp: clamp,
  });
  if (error) {
    console.error("apply_balance_change failed", error.message);
    return { ok: false as const, error: error.message.includes("INSUFFICIENT_FUNDS") ? "Insufficient balance." : "Could not update balance." };
  }
  return { ok: true as const, balance: Number(data) };
}

/** Current balance for the signed-in user (or any user, for admins). */
export const getBalance = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    const email = norm(data.email);
    if (!actor || (actor.role !== "admin" && norm(actor.email) !== email)) return { ok: false as const, error: "Not authorised." };
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await (await db()).rpc("get_user_dashboard_snapshot", { _token: data.token });
      if (error || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
        console.error("Could not load Main Balance", error?.message ?? "Invalid financial snapshot.");
        return { ok: false as const, error: "Could not load Main Balance." };
      }
      const balance = (snapshot as { balance?: unknown }).balance;
      if (typeof balance !== "number" || !Number.isFinite(balance)) {
        console.error("Could not load Main Balance", "Invalid financial snapshot balance.");
        return { ok: false as const, error: "Could not load Main Balance." };
      }
      return {
        ok: true as const,
        exists: true,
        balance: effectiveMainBalance(snapshot as Parameters<typeof effectiveMainBalance>[0]),
      };
    }
    const { data: row } = await (await db()).from("platform_wallets").select("balance").eq("email", email).maybeSingle();
    return { ok: true as const, exists: !!row, balance: Number(row?.balance ?? 0) };
  });

/** Current Profit Balance for the signed-in user (or any user, for admins). */
export const getProfitBalance = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    const email = norm(data.email);
    if (!actor || (actor.role !== "admin" && norm(actor.email) !== email)) {
      return { ok: false as const, error: "Not authorised." };
    }
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await (await db()).rpc("get_user_dashboard_snapshot", { _token: data.token });
      if (error || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
        console.error("Could not load Profit Balance", error?.message ?? "Invalid financial snapshot.");
        return { ok: false as const, error: "Could not load Profit Balance." };
      }
      const balance = (snapshot as { profitBalance?: unknown }).profitBalance;
      if (typeof balance !== "number" || !Number.isFinite(balance)) {
        console.error("Could not load Profit Balance", "Invalid financial snapshot amount.");
        return { ok: false as const, error: "Could not load Profit Balance." };
      }
      return { ok: true as const, balance };
    }
    const { data: row, error } = await (await db())
      .from("platform_earnings")
      .select("amount")
      .eq("email", email)
      .maybeSingle();
    if (error) {
      console.error("Could not load Profit Balance", error.message);
      return { ok: false as const, error: "Could not load Profit Balance." };
    }
    return { ok: true as const, balance: Number(row?.amount ?? 0) };
  });

/** Profit-transfer history for the signed-in user, or all users for administrators. */
export const listProfitTransfers = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) {
      return { ok: false as const, error: "Not authorised.", transfers: [] as ProfitTransfer[] };
    }
    const transfersRows: any[] = [];
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await (await db()).rpc("get_user_dashboard_snapshot", { _token: data.token });
      if (error) {
        console.error("Could not load profit transfer history", error.message);
        return { ok: false as const, error: "Could not load profit transfer history.", transfers: [] as ProfitTransfer[] };
      }
      transfersRows.push(...(((snapshot as { profitTransfers?: unknown[] } | null)?.profitTransfers) ?? []));
    } else {
      const { data: rows, error } = await (await db())
        .from("platform_profit_transfers")
        .select("id,email,amount,status,requested_at,reviewed_at,reviewed_by")
        .order("requested_at", { ascending: false })
        .limit(50);
      if (error) {
        console.error("Could not load profit transfer history", error.message);
        return { ok: false as const, error: "Could not load profit transfer history.", transfers: [] as ProfitTransfer[] };
      }
      transfersRows.push(...(rows ?? []));
    }
    const transfers = transfersRows.map((row: any): ProfitTransfer => ({
      id: Number(row.id),
      email: row.email,
      amount: Number(row.amount),
      status: row.status,
      requestedAt: row.requested_at,
      reviewedAt: row.reviewed_at,
      reviewedBy: row.reviewed_by,
    }));
    return { ok: true as const, transfers };
  });

/** User: reserve available Profit Balance for administrator review. */
export const requestProfitTransfer = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; amount: number; ref: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "user") return { ok: false as const, error: "Not authorised." };
    if (
      !Number.isFinite(data.amount) ||
      data.amount <= 0 ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.ref)
    ) {
      return { ok: false as const, error: "Invalid amount." };
    }
    const { data: result, error } = await (await db()).rpc("request_profit_transfer", {
      _token: data.token,
      _amount: Math.round(data.amount * 100) / 100,
      _ref: data.ref,
    });
    if (error) {
      console.error("request_profit_transfer failed", error.message);
      return {
        ok: false as const,
        error: error.message.includes("NOT_AUTHORISED")
          ? "Not authorised."
          : error.message.includes("PROFIT_TRANSFER_NOT_AVAILABLE")
            ? "Not yet time to transfer — trade more to unlock transfers."
          : error.message.includes("INSUFFICIENT_PROFIT_BALANCE")
            ? "Insufficient available Profit Balance."
            : error.message.includes("INVALID_AMOUNT")
              ? "Invalid amount."
              : "Could not submit transfer request.",
      };
    }
    return { ok: true as const, transfer: result as { id: number; amount: number; status: ProfitTransferStatus; requestedAt: string } };
  });

/** Admin: atomically approve or reject a Profit Balance transfer. */
export const adminReviewProfitTransfer = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; id: number; approved: boolean }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    if (!Number.isSafeInteger(data.id) || data.id <= 0 || typeof data.approved !== "boolean") {
      return { ok: false as const, error: "Invalid transfer." };
    }
    const { data: result, error } = await (await db()).rpc("admin_review_profit_transfer", {
      _token: data.token,
      _id: data.id,
      _approved: data.approved,
    });
    if (error) {
      console.error("admin_review_profit_transfer failed", error.message);
      return {
        ok: false as const,
        error: error.message.includes("NOT_AUTHORISED")
          ? "Not authorised."
          : error.message.includes("PROFIT_TRANSFER_NOT_FOUND")
            ? "Transfer not found."
            : error.message.includes("INVALID_TRANSFER")
              ? "Invalid transfer."
              : error.message.includes("INSUFFICIENT_PROFIT_BALANCE")
                ? "The user's available Profit Balance is too low to approve this transfer."
                : "Could not review profit transfer.",
      };
    }
    return { ok: true as const, result: result as { result: ProfitTransferStatus; alreadyProcessed?: boolean } };
  });

/** One-time move of a balance kept by older versions of the app into the central wallet. */
export const seedBalance = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; amount: number }) => d)
  .handler(async ({ data }) => {
    // Never import browser-provided money, including old cached balances.
    return { ok: false as const, error: "Wallet credits require an approved source." };
  });

/** Trades, conversions and payouts made by the user (or an admin acting for them). */
export const changeBalance = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; delta: number; kind: string; ref: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    const email = norm(data.email);
    if (!actor || (actor.role !== "admin" && norm(actor.email) !== email)) return { ok: false as const, error: "Not authorised." };
    if (!Number.isFinite(data.delta) || data.delta === 0) return { ok: false as const, error: "Invalid amount." };
    if (!directWalletChangeAllowed(data.delta)) return { ok: false as const, error: "Wallet credits require administrator approval." };
    return apply(email, data.delta, data.kind || "trade", data.ref);
  });

/** Admin: add or deduct funds. Deductions never take a balance below zero. */
export const adminAdjustBalance = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; delta: number; ref: string; kind?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    if (!Number.isFinite(data.delta) || !data.delta || !data.ref) return { ok: false as const, error: "Invalid amount." };
    return apply(data.email, data.delta, data.kind ?? "admin", data.ref, true);
  });

/** Admin: every wallet balance. */
export const listBalances = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, balances: {} as Record<string, number> };
    const { data: rows } = await (await db()).from("platform_wallets").select("email, balance");
    const balances: Record<string, number> = {};
    for (const r of rows ?? []) balances[r.email] = Number(r.balance);
    return { ok: true as const, balances };
  });

/** Admin: every user's centrally stored earnings balance. */
export const listAdminEarnings = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, earnings: {} as Record<string, number> };
    const { data: rows, error } = await (await db()).from("platform_earnings").select("email, amount");
    if (error) {
      console.error("Could not load platform earnings", error.message);
      return { ok: false as const, earnings: {} as Record<string, number> };
    }
    const earnings: Record<string, number> = {};
    for (const row of rows ?? []) earnings[row.email] = Number(row.amount);
    return { ok: true as const, earnings };
  });

/** One bounded admin dashboard read. Every table is queried in parallel with explicit columns. */
export const getAdminDashboardSnapshot = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") {
      return { ok: false as const, error: "Not authorised." };
    }
    const database = await db();
    const [wallets, earnings, payments, holdings, trades, investments] = await Promise.all([
      database.from("platform_wallets").select("email,balance").limit(100),
      database.from("platform_earnings").select("email,amount").limit(100),
      database.from("platform_payments").select("id,email,status,data,created_at").order("created_at", { ascending: false }).limit(100),
      database.from("platform_holdings").select("email,sym,name,units,cost_usd,pnl_adjustment").limit(100),
      database.from("platform_trades").select("id,email,data,created_at").order("created_at", { ascending: false }).limit(100),
      database.from("platform_investments").select("id,email,data,status,opened_at,ends_at,collected,profit_adjustment,pending_collect,collect_status,close_status,restarted_from").order("created_at", { ascending: false }).limit(100),
    ]);
    const failed = [wallets, earnings, payments, holdings, trades, investments].find(result => result.error);
    if (failed) {
      console.error("Could not load admin dashboard snapshot", failed.error?.message);
      return { ok: false as const, error: "Could not load admin dashboard data." };
    }
    return {
      ok: true as const,
      wallets: wallets.data ?? [],
      earnings: earnings.data ?? [],
      payments: payments.data ?? [],
      holdings: holdings.data ?? [],
      trades: trades.data ?? [],
      investments: investments.data ?? [],
    };
  });

/** Admin: adjust a user's earnings without storing money in browser state. */
export const adminAdjustEarnings = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; delta: number; ref: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    if (!Number.isFinite(data.delta) || !data.delta || !data.ref) return { ok: false as const, error: "Invalid amount." };
    const { data: amount, error } = await (await db()).rpc("admin_adjust_earnings", {
      _token: data.token,
      _email: norm(data.email),
      _delta: Math.round(data.delta * 100) / 100,
      _ref: data.ref,
    });
    if (error) {
      console.error("admin_adjust_earnings failed", error.message);
      return {
        ok: false as const,
        error: error.message.includes("NOT_AUTHORISED") ? "Not authorised." : "Could not update earnings.",
      };
    }
    return { ok: true as const, amount: Number(amount) };
  });

/* ---------------- Payments ---------------- */

export const listPayments = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) return { ok: false as const, payments: [] as any[] };
    const database = await db();
    const rows: any[] = [];
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await database.rpc("get_user_dashboard_snapshot", { _token: data.token });
      if (error) {
        console.error("Could not load payment history", error.message);
        return { ok: false as const, payments: [] as any[] };
      }
      rows.push(...(((snapshot as { payments?: any[] } | null)?.payments) ?? []));
    } else {
      const { data: page, error } = await database
        .from("platform_payments")
        .select("id,email,status,data,created_at")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) {
        console.error("Could not load payment history", error.message);
        return { ok: false as const, payments: [] as any[] };
      }
      rows.push(...(page ?? []));
    }
    return {
      ok: true as const,
      payments: rows.map((r: any) => ({
        ...r.data,
        id: Number(r.id),
        email: r.email,
        status: r.status,
        createdAt: r.data?.createdAt ?? r.created_at,
      })),
    };
  });

export const submitPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; payment: any }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    const p = data.payment;
    const email = norm(p.email);
    if (!actor || (actor.role !== "admin" && norm(actor.email) !== email)) return { ok: false as const, error: "Not authorised." };
    const amount = Number(p.amount);
    if (!(amount > 0) || (p.type !== "deposit" && p.type !== "withdrawal")) return { ok: false as const, error: "Invalid payment." };
    const { error } = await (await db()).rpc("submit_platform_payment", {
      _token: data.token,
      _id: p.id,
      _data: { ...p, email, amount, status: "pending" },
    });
    if (error) {
      return {
        ok: false as const,
        error: error.message.includes("INSUFFICIENT_FUNDS")
          ? "Insufficient funds — deposit first."
          : error.message.includes("INVALID_PAYMENT")
            ? "Invalid payment."
            : error.message.includes("NOT_AUTHORISED")
              ? "Not authorised."
              : "Could not submit request.",
      };
    }
    return { ok: true as const };
  });

/** Auto-approval for platform-generated (non-registered) accounts only. */
export const decidePaymentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; id: number; ok: boolean; decidedAt: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const { data: status, error } = await (await db()).rpc("decide_payment", { _id: data.id, _ok: data.ok, _decided_at: data.decidedAt });
    if (error) return { ok: false as const, error: error.message.includes("INSUFFICIENT_FUNDS") ? "User balance is too low for this withdrawal." : "Could not update payment." };
    return { ok: true as const, status: String(status) };
  });

/** Admin: back-dated payment record; approved ones move the balance atomically. */
export const addHistoricalPaymentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; payment: any }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const p = data.payment;
    const email = norm(p.email);
    const target = p.status;
    const { error } = await (await db()).from("platform_payments").upsert(
      { id: p.id, email, status: "pending", data: { ...p, email, status: "pending" } },
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) return { ok: false as const, error: "Could not save record." };
    if (target === "approved" || target === "rejected") {
      const { error: e2 } = await (await db()).rpc("decide_payment", { _id: p.id, _ok: target === "approved", _decided_at: p.createdAt });
      if (e2) return { ok: false as const, error: "User balance is too low for this withdrawal." };
    }
    return { ok: true as const };
  });
