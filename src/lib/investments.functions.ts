import { createServerFn } from "@tanstack/react-start";
import { readLiveQuotes } from "./quotes.server";
import { z } from "zod";
import { investmentRestartTerms, investmentSubmission } from "./investment-policy";

export type InvestmentRecord = {
  id: number; email: string; data: import("./markets").Position & { finalProfit?: number };
  status: "pending" | "active" | "closed" | "rejected" | "deleted";
  opened_at: string | null; ends_at: string | null;
  collected: number; profit_adjustment: number; pending_collect?: number; collect_status?: "pending" | "approved" | "rejected" | null;
  close_status: "pending" | "approved" | "rejected" | null;
  restarted_from?: number | null;
};
async function access(token: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: session } = await db.from("platform_sessions").select("email,role").eq("token", token).maybeSingle();
  if (!session) throw new Error("Sign in to continue.");
  const { data: account } = await db.from("platform_accounts").select("status,role").eq("email", session.email).maybeSingle();
  if (!account || account.status !== "active") throw new Error("Account unavailable.");
  return { db, email: session.email, admin: account.role === "admin" && session.role === "admin" };
}
export const listInvestments = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string() }))
  .handler(async ({ data }) => {
    const actor = await access(data.token);
    if (!actor.admin) {
      const { data: snapshot, error } = await actor.db.rpc("get_own_financial_snapshot", { _token: data.token });
      if (error) throw new Error("Unable to load investments. Confirm the accurate-user-financials SQL has been applied.");
      const rows = (snapshot as { investments?: InvestmentRecord[] } | null)?.investments;
      if (!Array.isArray(rows)) throw new Error("The investment response has an invalid shape.");
      return rows;
    }
    const rows: InvestmentRecord[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await actor.db
        .from("platform_investments")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, from + 999);
      if (error) throw new Error("Unable to load investments.");
      rows.push(...((page ?? []) as unknown as InvestmentRecord[]));
      if ((page ?? []).length < 1000) break;
    }
    return rows;
  });
export const actOnInvestment = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string(), id: z.number().int().positive(), action: z.enum(["submit", "approve", "reject", "collect", "request-close", "close", "admin-close", "approve-close", "reject-close", "approve-collect", "reject-collect", "adjust", "set-outcome", "continue", "adopt-trade"]), position: z.any().optional(), profit: z.number().finite().optional(), profitTiming: z.enum(["now", "close"]).optional(), earn: z.object({ kind: z.enum(["staking","mining","mining-plan"]), planId: z.string(), durationId: z.string().optional(), amount: z.number().positive().finite().optional(), units: z.number().positive().finite().optional() }).optional() }))
  .handler(async ({ data }) => {
    const actor = await access(data.token);
    const adminActions = ["approve", "reject", "admin-close", "approve-close", "reject-close", "approve-collect", "reject-collect", "adjust", "set-outcome", "continue"];
    if (adminActions.includes(data.action) && !actor.admin) throw new Error("Not authorised.");
    let email = actor.email;
    let sym = "";
    let earnKind: string | undefined;
    let payload: Record<string, unknown> = {
      profit: data.profit ?? 0,
      ...(data.action === "set-outcome" ? { profitTiming: data.profitTiming ?? "now" } : {}),
    };
    if (data.action === "adopt-trade") {
      const { data: result, error } = await actor.db.rpc("request_legacy_trade_closure", { _token: data.token, _id: data.id });
      if (error) throw new Error("Unable to submit this trade for closure.");
      return result as { result: string; credit?: number; pendingAmount?: number };
    } else if (data.action === "submit" && data.earn) {
      const { STAKE_PLANS, MINING_COINS, MINING_PLANS, EARN_DURATIONS, titleForPower, newContractMiningRate } = await import("./markets");
      const terms = data.earn;
      const duration = EARN_DURATIONS[3];
      let asset = ""; let amount = 0; let dailyRate = 0; let name = ""; let earnData: Record<string, unknown> = {};
      if (terms.kind === "staking") {
        const plan = STAKE_PLANS.find(p => p.id === terms.planId);
        if (!plan || !terms.amount || terms.amount < plan.min) throw new Error("Invalid stake amount.");
        asset = plan.asset; amount = terms.amount; name = plan.name; dailyRate = plan.apy / 365;
        earnData = { planId: plan.id, asset, name, apy: plan.apy, lockDays: 0, amount };
      } else if (terms.kind === "mining-plan") {
        const plan = MINING_PLANS.find(p => p.id === terms.planId);
        if (!plan) throw new Error("Invalid mining plan.");
        asset = plan.asset; amount = plan.price; name = plan.name; dailyRate = plan.dailyRate;
        earnData = { ...plan, dailyRate, days: 0 };
      } else {
        const coin = MINING_COINS.find(c => c.id === terms.planId);
        if (!coin || !terms.units || terms.units < coin.minUnits) throw new Error("Invalid hash power.");
        const { data: active } = await actor.db.from("platform_investments").select("data").eq("email",actor.email).eq("status","active").eq("data->>earnKind","mining");
        const rank = titleForPower((active ?? []).reduce((sum,row) => sum + Number((row.data as Record<string,unknown>).amount ?? 0), 0));
        asset = coin.asset; amount = coin.unitPrice * terms.units; name = `${asset} ${coin.algo} rig`;
        dailyRate = newContractMiningRate(coin.baseDaily, rank.boost);
        earnData = { planId: coin.id, asset, name, hashrate: `${terms.units} ${coin.unit}`, price: amount, dailyRate, days: 0, units: terms.units, unit: coin.unit, algo: coin.algo, title: rank.title, boost: rank.boost };
      }
      const { data: held } = await actor.db.from("platform_holdings").select("sym,units").eq("email",actor.email).gt("units",0);
      if (!(held ?? []).some(h => h.sym.split("/")[0] === asset)) throw new Error(`Convert or deposit ${asset} first.`);
      payload = { id: data.id, sym: `${asset}/USDT`, name, cls: "crypto", side: "BUY", amount, entry: 1, digits: 2, rate: 0, earnKind: terms.kind === "staking" ? "staking" : "mining", dailyRate, earnData };
    } else if (data.action === "submit") {
      const position = investmentSubmission.parse(data.position);
      const { quotes } = await readLiveQuotes();
      const quote = quotes[position.sym];
      if (!quote || quote.price <= 0) throw new Error("Live price unavailable. Try again shortly.");
      payload = { ...position, id: data.id, entry: quote.price, rate: 0 };
    } else {
      const { data: row } = await actor.db.from("platform_investments").select("email,data").eq("id", data.id).maybeSingle();
      if (!row || (!actor.admin && row.email !== actor.email)) throw new Error("Investment unavailable.");
      email = row.email;
      sym = String((row.data as Record<string, unknown>)["sym"]);
      earnKind = (row.data as Record<string, unknown>).earnKind as string | undefined;
      if (data.action === "continue") {
        const position = row.data as Record<string, unknown>;
        investmentRestartTerms(Number(position.amount));
      }
    }
    if (earnKind === "asset-exchange") {
      if (data.action !== "approve" && data.action !== "reject") throw new Error("Exchange awaiting administrator decision.");
      const { data: result, error } = await actor.db.rpc("decide_asset_exchange", { _token: data.token, _id: data.id, _approved: data.action === "approve" });
      if (error) throw new Error("Unable to decide this exchange.");
      return result as { result: string; credit?: number; pendingAmount?: number };
    }
    if (earnKind === "asset-sale") {
      if (data.action !== "approve-close" && data.action !== "reject-close") throw new Error("Sale awaiting administrator decision.");
      const { data: result, error } = await actor.db.rpc("decide_holding_sale", { _token: data.token, _id: data.id, _approved: data.action === "approve-close" });
      if (error) throw new Error("Unable to decide this sale.");
      return result as { result: string; credit?: number; pendingAmount?: number };
    }
    let price: number | undefined = earnKind ? 1 : undefined;
    if (["collect", "admin-close", "approve-close", "continue"].includes(data.action) && !earnKind) {
      const { quotes } = await readLiveQuotes();
      price = quotes[sym]?.price;
      if (!price || price <= 0) throw new Error("Live price unavailable. Try again shortly.");
    }
    if (data.action === "continue") {
      if (!price || price <= 0) throw new Error("Live price unavailable. Try again shortly.");
      const { data: result, error } = await actor.db.rpc("admin_continue_investment", { _token: data.token, _id: data.id, _price: price });
      if (error) throw new Error(error.message.includes("INSUFFICIENT_FUNDS") ? "Insufficient funds." : "Unable to continue this investment.");
      return result as { result: string; credit?: number; pendingAmount?: number };
    }
    if (data.action === "admin-close") {
      const { error } = await actor.db.rpc("investment_action", { _email: email, _id: data.id, _action: "request-close", _data: payload as never, _price: price });
      if (error) throw new Error("Unable to request investment closure.");
    }
    const { data: result, error } = await actor.db.rpc("investment_action", { _email: email, _id: data.id, _action: data.action === "admin-close" ? "approve-close" : data.action, _data: payload as never, _price: price });
    if (error) {
      console.error("investment_action RPC failed", {
        action: data.action,
        id: data.id,
        code: error.code,
        message: error.message,
      });
      if (error.message.includes("OUTCOME_BELOW_COLLECTED")) throw new Error("Outcome cannot be below profit already collected.");
      if (error.message.includes("INSUFFICIENT_FUNDS")) throw new Error("Insufficient balance.");
      if (error.message.includes("COLLECT_PENDING")) throw new Error("A profit collection is already submitted.");
      if (error.message.includes("NO_AVAILABLE_PROFIT")) throw new Error("No profit available to collect.");
      if (error.message.includes("INVALID_ACTION") && data.action === "set-outcome") {
        throw new Error("Investment database is missing outcome timing support. Apply migration 0022_admin_trade_profit_timing.sql.");
      }
      if (error.message.includes("INVALID_AMOUNT") && data.action === "set-outcome") {
        throw new Error("Enter a positive outcome amount.");
      }
      if (error.message.includes("INVESTMENT_NOT_ACTIVE") && data.action === "set-outcome") {
        throw new Error("Unable to update investment.");
      }
      if (error.message.includes("INVALID_INVESTMENT")) {
        throw new Error("Investment setup is out of date. Confirm the open-ended investment migration has been applied.");
      }
      if (["PGRST202", "PGRST204", "42883", "42703", "42P01"].includes(error.code ?? "")) {
        throw new Error("Investment database setup is incomplete. Apply the pending database migrations.");
      }
      throw new Error("Unable to complete this investment action.");
    }
    return result as { result: string; credit?: number; pendingAmount?: number };
  });