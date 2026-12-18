// Every user trade is created as "pending" and only starts running once an admin approves it.
import { useEffect, useRef, useState } from "react";
import { adminActions, useAdminStore, type SegmentId, type Trade } from "./admin-store";
import { getSession, isRealUserEmail } from "./demo-auth";
import { loadPositions, savePositions, type Position } from "./markets";
import { listInvestments } from "./investments.functions";
import { getCloudToken } from "./demo-auth";
import { useServerFn } from "@tanstack/react-start";
import { publishPositions } from "./position-sync";
import { subscribeFinancialChanges } from "./financial-live";
import { positionWithTradeProfit, reconcileTradePositions } from "./trade-sync";
import { listTradesFn } from "./holdings.functions";
import { removeDeletedPositions } from "./trade-deletion";
import { pendingInvestmentRequest } from "./investment-policy";

const SEGMENT_OF: Record<string, SegmentId> = {
  forex: "forex", crypto: "crypto", commodities: "commodities", stocks: "stocks",
};

/**
 * Saves a position in "pending" state and files a matching trade for admin review.
 * Returns the stored position.
 */
export function submitTradeForApproval(pos: Position): Position {
  const s = getSession();
  const email = s?.email ?? "";
  const tradeId = adminActions.submitUserTrade({
    user: s?.name || email || "User",
    ...(email ? { email } : {}),
    symbol: pos.sym,
    side: pos.side,
    qty: pos.entry > 0 ? Math.round((pos.amount / pos.entry) * 1e6) / 1e6 : pos.amount,
    price: pos.entry,
    ...(SEGMENT_OF[pos.cls] ? { segment: SEGMENT_OF[pos.cls] } : {}),
    source: pos.source === "ai-bot" ? "ai-bot" : "manual",
  });
  // Only genuine registered users wait for manual approval; sample/virtual accounts start instantly.
  const real = isRealUserEmail(email);
  if (!real) adminActions.approveTrade(tradeId, email);
  const stored: Position = real
    ? { ...pos, ownerEmail:email, status: "pending", tradeId }
    : { ...pos, ownerEmail:email, status: "active", tradeId };
  savePositions([stored, ...loadPositions()]);
  return stored;

}

/**
 * Files an instant buy/sell (spot market order) straight into the completed
 * trade history — no approval step, the order already settled at the live price.
 */
export function recordInstantTrade(opts: { symbol: string; side: "BUY" | "SELL"; qty: number; price: number; pnl: number; cls: string }) {
  const s = getSession();
  const email = s?.email ?? "";
  adminActions.recordCompletedTrade({
    user: s?.name || email || "User",
    ...(email ? { email } : {}),
    symbol: opts.symbol,
    side: opts.side,
    qty: Math.round(opts.qty * 1e6) / 1e6,
    price: opts.price,
    pnl: Math.round(opts.pnl * 100) / 100,
    ...(SEGMENT_OF[opts.cls] ? { segment: SEGMENT_OF[opts.cls] } : {}),
    source: "manual",
  });
}

/**
 * Watches admin decisions and updates stored positions:
 * approved -> becomes active (its duration starts now), rejected -> removed and refunded.
 * Returns a counter that changes whenever positions were updated.
 */
export function useTradeApprovalSync(onRefund?: (amount: number) => void) {
  const fetchInvestments = useServerFn(listInvestments);
  const fetchTrades = useServerFn(listTradesFn);
  const { trades } = useAdminStore();
  const [nonce, setNonce] = useState(0);
  const refund = useRef(onRefund);
  refund.current = onRefund;
  useEffect(() => {
    let alive = true;
    async function refresh() {
      const token = getCloudToken();
      if (!token) return;
      try {
        const [rows,central] = await Promise.all([fetchInvestments({ data: { token } }),fetchTrades({data:{token}})]);
        if (!alive || !central.ok) return;
        const centralTrades = central.trades as Trade[];
        const adopted = new Set(rows.map(r=>r.data.legacyTradeId).filter(id=>id!==undefined));
        const current = reconcileTradePositions(removeDeletedPositions(loadPositions().filter(p => !p.serverInvestment && !adopted.has(p.tradeId??p.id)), [...centralTrades, ...rows]), centralTrades, getSession()?.email ?? "");
        for (const t of central.trades) {
          if (!t.position || t.email !== getSession()?.email || adopted.has(t.id) || !["open","pending"].includes(t.status) || current.some(p=>(p.tradeId??p.id)===t.id)) continue;
          current.push(positionWithTradeProfit({...t.position,serverTrade:true,tradeId:t.id,status:t.status==="pending"?"pending":"active"},t));
        }
        void publishPositions(current);
        const remote: Position[] = rows.filter(r => r.email===getSession()?.email && (r.status === "active" || r.status === "pending")).map(r => ({ ...r.data, ownerEmail:r.email, id: r.id, serverInvestment: true, status: pendingInvestmentRequest(r) ? "pending" : "active", openedAt: r.opened_at ?? new Date().toISOString(), maturesAt: r.ends_at ?? undefined, profitAdjustment: Number(r.profit_adjustment) - Number(r.collected) }));
        savePositions([...current, ...remote]);
        setNonce(n => n + 1);
      } catch { /* retry on interval */ }
    }
    void refresh();
    const unsubscribe = subscribeFinancialChanges(() => void refresh());
    const timer = setInterval(() => void refresh(), 4000);
    return () => { alive = false; clearInterval(timer); unsubscribe(); };
  }, [fetchInvestments,fetchTrades]);

  useEffect(() => {
    const list = loadPositions();
    const next: Position[] = [];
    let changed = false;
    let refunded = 0;

    for (const p of list) {
      if (p.serverInvestment) { next.push(p); continue; }
      const matchedTrade = trades.find(t=>!t.investmentId && t.id===(p.tradeId??p.id) && t.email===getSession()?.email);
      if (matchedTrade && !["pending", "open"].includes(matchedTrade.status)) { changed = true; continue; }
      const synced = matchedTrade ? { ...positionWithTradeProfit(p,matchedTrade), status: matchedTrade.status === "pending" ? "pending" as const : "active" as const } : p;
      if (synced !== p) changed=true;
      if (p.status !== "pending" || !p.tradeId) { next.push(synced); continue; }
      const t = trades.find(x => x.id === p.tradeId && x.email===getSession()?.email);
      if (!t || t.status === "pending") { next.push(p); continue; }
      changed = true;
      if (t.status === "cancelled" || t.status === "closed") continue;
      const openedAt = new Date().toISOString();
      next.push({
        ...synced,
        status: "active",
        openedAt,
      });
    }

    const session = getSession();
    for (const t of trades) {
      if (!t.position || t.investmentId || t.email !== session?.email || (t.status !== "open" && t.status !== "pending") || next.some(p=>(p.tradeId??p.id)===t.id)) continue;
      next.push(positionWithTradeProfit({...t.position,serverTrade:true,tradeId:t.id,status:t.status==="pending"?"pending":"active"},t));
      changed=true;
    }

    if (!changed) return;
    savePositions(next);
    // Refunds and payouts are settled centrally, never by a browser callback.
    setNonce(n => n + 1);
  }, [trades]);

  return nonce;
}
