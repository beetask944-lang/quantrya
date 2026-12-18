/**
 * Central holdings and completed-trade records. The database is the single
 * source of truth so an administrator sees the same holdings and trade
 * history as the user, on any device.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { readLiveQuotes } from "./quotes.server";
import { priceInUsd } from "./quote-fallback";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function actorOf(token?: string) {
  if (!token) return null;
  const database = await db();
  const { data: session } = await database.from("platform_sessions").select("email, role").eq("token", token).maybeSingle();
  if (!session) return null;
  const { data: account } = await database.from("platform_accounts").select("role,status").eq("email", session.email).maybeSingle();
  if (!account || account.role !== session.role || account.status !== "active") return null;
  return { email: norm(session.email), role: session.role };
}

const norm = (e: string) => String(e).toLowerCase().trim();

/** Reserve cash/held assets; deliver the purchased asset only after administrator approval. */
export const requestAssetExchangeFn = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string(), from: z.string().min(1), to: z.string().min(1), units: z.number().finite().positive(), name: z.string(), cls: z.enum(["forex", "crypto", "commodities", "stocks"]), ref: z.string().uuid() }))
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) throw new Error("Not authorised.");
    const { quotes } = await readLiveQuotes();
    const { CURRENCIES } = await import("./markets");
    const priceOf = (sym: string) => priceInUsd(quotes, sym, CURRENCIES);
    const fromPrice = priceOf(data.from), toPrice = priceOf(data.to);
    if (!fromPrice || !toPrice || fromPrice <= 0 || toPrice <= 0) throw new Error("Live price unavailable.");
    const { data: result, error } = await (await db()).rpc("request_asset_exchange", { _token: data.token, _from: data.from, _to: data.to, _units: data.units, _from_price: fromPrice, _to_price: toPrice, _name: data.name, _cls: data.cls, _ref: data.ref });
    if (error) throw new Error(/INSUFFICIENT/.test(error.message) ? "Insufficient funds." : "Unable to submit exchange.");
    return result as { result: string; id: number };
  });

/** Asset sales reserve held units and credit cash only after approval. */
export const sellHoldingFn = createServerFn({ method: "POST" })
  .inputValidator(z.object({token:z.string(),sym:z.string().min(1),units:z.number().finite().positive(),ref:z.string().uuid()}))
  .handler(async ({data})=>{
    const actor=await actorOf(data.token);
    if (!actor) throw new Error("Not authorised.");
    const {quotes}=await readLiveQuotes();
    const {CURRENCIES}=await import("./markets");
    const price=priceInUsd(quotes,data.sym,CURRENCIES);
    if (!price || price<=0) throw new Error("Live price unavailable.");
    const {data:result,error}=await (await db()).rpc("settle_holding_sale",{_token:data.token,_sym:data.sym,_units:data.units,_price:price,_ref:data.ref});
    if (error) throw new Error(error.message.includes("INSUFFICIENT_HOLDINGS")?"Insufficient holdings.":"Unable to sell asset.");
    const r=result as {proceeds:number;profit?:number;id:number};
    return {credit:0,proceeds:Number(r.proceeds),profit:r.profit,id:r.id,pending:true};
  });

type HoldingRow = { sym: string; name: string; units: number; costUsd: number };

/** Legacy administrator import only; users cannot bypass approved asset delivery. */
export const syncHoldingsFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; holdings: HoldingRow[] }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const };
    const email = norm(actor.email);
    const clean = (Array.isArray(data.holdings) ? data.holdings : [])
      .filter(h => h && typeof h.sym === "string" && Number(h.units) > 1e-12)
      .map(h => ({ email, sym: h.sym, name: String(h.name ?? ""), units: Number(h.units), cost_usd: Number(h.costUsd) || 0, updated_at: new Date().toISOString() }));
    const keep = clean.map(h => h.sym);
    await (await db()).from("platform_holdings").delete().eq("email", email).not("sym", "in", keep.length ? `(${keep.map(s => `"${s.replace(/"/g, "")}"`) .join(",")})` : "(null)");
    if (clean.length) {
      const { error } = await (await db()).from("platform_holdings").upsert(clean, { onConflict: "email,sym" });
      if (error) return { ok: false as const, error: error.message };
    }
    return { ok: true as const };
  });

/** Holdings for one user (themselves) or every user (admin). */
export const listHoldingsFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) return { ok: false as const, holdings: [] as any[] };
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await (await db()).rpc("get_own_financial_snapshot", { _token: data.token });
      if (error) return { ok: false as const, holdings: [] as any[] };
      const rows = (snapshot as { holdings?: any[] } | null)?.holdings ?? [];
      return {
        ok: true as const,
        holdings: rows.map((r: any) => ({
          email: r.email, sym: r.sym, name: r.name,
          units: Number(r.units), costUsd: Number(r.cost_usd), pnlAdjustment: Number(r.pnl_adjustment),
        })),
      };
    }
    let q = (await db()).from("platform_holdings").select("email, sym, name, units, cost_usd, pnl_adjustment");
    if (data.email) q = q.eq("email", norm(data.email));
    const { data: rows } = await q;
    return {
      ok: true as const,
      holdings: (rows ?? []).map((r: any) => ({
        email: r.email, sym: r.sym, name: r.name,
        units: Number(r.units), costUsd: Number(r.cost_usd), pnlAdjustment: Number(r.pnl_adjustment),
      })),
    };
  });

/** Admin: set an exact USD profit/loss adjustment on one of a user's holdings. */
export const setHoldingPnlFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; sym: string; usd: number }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const { error } = await (await db()).from("platform_holdings")
      .update({ pnl_adjustment: Math.round(Number(data.usd) * 100) / 100 || 0, updated_at: new Date().toISOString() })
      .eq("email", norm(data.email)).eq("sym", data.sym);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

/** Files a completed trade (instant buy/sell) into the central history. */
export const recordTradeFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; trade: any }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || !data.trade) return { ok: false as const };
    const email = norm(data.trade.email || actor.email);
    if (actor.role !== "admin" && email !== norm(actor.email)) return { ok: false as const };
    const database = await db();
    const { data: existing } = await database.from("platform_trades").select("id").eq("email", email).eq("data->>id", String(data.trade.id)).maybeSingle();
    if (existing) return { ok: true as const };
    const trade = actor.role === "admin" ? data.trade : { ...data.trade, email, pnl: 0, profitOverride: undefined };
    const { error } = await database.from("platform_trades").insert({ email, data: trade });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

/** Only an administrator can persist a trade decision or exact profit — always scoped to the trade owner's email. */
export const updateCentralTrade = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; id: number; email: string; patch: { status?: string; pnl?: number; profitOverride?: number | null; pendingProfitOverride?: number | null } }) => {
    if (!d.email || typeof d.email !== "string") throw new Error("Trade owner is required.");
    return d;
  })
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") throw new Error("Not authorised.");
    const database = await db();
    const { data: account } = await database.from("platform_accounts").select("role,status").eq("email", actor.email).maybeSingle();
    if (account?.role !== "admin" || account.status !== "active") throw new Error("Not authorised.");
    const owner = norm(data.email);
    const { data: rows } = await database.from("platform_trades").select("id,email,data").eq("email", owner).eq("data->>id", String(data.id));
    const { planCentralTradePatch } = await import("./trade-sync");
    const planned = planCentralTradePatch((rows ?? []) as { id: number; email: string; data: Record<string, unknown> }[], owner, data.patch);
    if (planned.length) {
      const { error } = await database.rpc("admin_patch_legacy_trade", { _token: data.token, _email: owner, _id: data.id, _patch: data.patch });
      if (error) throw new Error(error.message.includes("USE_CLOSURE_APPROVAL") ? "Approve this closure from Payments." : "Unable to save trade.");
    }
    return { ok: true as const };
  });

/** Completed-trade history: everything for admins, own rows for users. */
export const deleteCentralTrade = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; id: number; email: string }) => {
    if (!d.token || !d.email?.trim() || !Number.isSafeInteger(d.id) || d.id <= 0) throw new Error("Invalid trade.");
    return d;
  })
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") throw new Error("Not authorised.");
    const database = await db();
    const { error } = await database.rpc("admin_delete_owner_trade", { _token: data.token, _id: data.id, _email: norm(data.email) });
    if (error) throw new Error("Unable to delete trade.");
    return { ok: true as const };
  });

export const listTradesFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) return { ok: false as const, trades: [] as any[] };
    const database = await db();
    const rows: any[] = [];
    if (actor.role !== "admin") {
      const { data: snapshot, error } = await database.rpc("get_own_financial_snapshot", { _token: data.token });
      if (error) return { ok: false as const, trades: [] as any[] };
      rows.push(...(((snapshot as { trades?: any[] } | null)?.trades) ?? []));
    } else {
      for (let from = 0; ; from += 1000) {
        const { data: page, error } = await database
          .from("platform_trades")
          .select("id, email, data, created_at")
          .order("created_at", { ascending: false })
          .range(from, from + 999);
        if (error) return { ok: false as const, trades: [] as any[] };
        rows.push(...(page ?? []));
        if ((page ?? []).length < 1000) break;
      }
    }
    return { ok: true as const, trades: (rows ?? []).map((r: any) => ({ ...r.data, serverId: Number(r.id), email: r.email })) };
  });

const ADJ_KEY = (email: string) => `portfolio-adjust:${norm(email)}`;

/** Administrator portfolio value adjustment (USD) for one user. */
export const getPortfolioAdjustmentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) return { ok: false as const, amount: 0 };
    const email = actor.role === "admin" && data.email ? data.email : actor.email;
    const { data: row } = await (await db()).from("platform_settings").select("value").eq("key", ADJ_KEY(email)).maybeSingle();
    return { ok: true as const, amount: Number((row as any)?.value?.amount) || 0 };
  });

export const setPortfolioAdjustmentFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; amount: number }) => {
    if (!d.email || typeof d.email !== "string" || !Number.isFinite(d.amount) || Math.abs(d.amount) > 1e12) throw new Error("Invalid amount.");
    return d;
  })
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") throw new Error("Not authorised.");
    const amount = Math.round(data.amount * 100) / 100;
    const { error } = await (await db()).from("platform_settings").upsert({ key: ADJ_KEY(data.email), value: { amount }, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error("Unable to update portfolio.");
    return { ok: true as const, amount };
  });

const MSG_KEY = (email: string) => `dashboard-message:${norm(email)}`;

/** Administrator message shown in one user's dashboard ticker until deleted. */
export const getDashboardMessageFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor) return { ok: false as const, message: "" };
    const email = actor.role === "admin" && data.email ? data.email : actor.email;
    const { data: row } = await (await db()).from("platform_settings").select("value").eq("key", MSG_KEY(email)).maybeSingle();
    return { ok: true as const, message: String((row as any)?.value?.message ?? "") };
  });

export const setDashboardMessageFn = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string; message: string }) => {
    if (!d.email || typeof d.email !== "string" || typeof d.message !== "string" || d.message.length > 500) throw new Error("Invalid message.");
    return d;
  })
  .handler(async ({ data }) => {
    const actor = await actorOf(data.token);
    if (!actor || actor.role !== "admin") throw new Error("Not authorised.");
    const message = data.message.trim();
    const client = await db();
    const { error } = message
      ? await client.from("platform_settings").upsert({ key: MSG_KEY(data.email), value: { message }, updated_at: new Date().toISOString() }, { onConflict: "key" })
      : await client.from("platform_settings").delete().eq("key", MSG_KEY(data.email));
    if (error) throw new Error("Unable to update message.");
    return { ok: true as const, message };
  });
