import type { Position } from "./markets";
import type { Trade } from "./admin-store";
import { isDeletedTrade } from "./trade-deletion";
import { isSuperAdmin } from "./super-admin";

export function centralCustomerTrade(record: { email?: string; investmentId?: number; serverId?: number }) {
  const email = record.email?.toLowerCase().trim() ?? "";
  return Boolean(email && !isSuperAdmin(email) && !["user@demo.com", "admin@demo.com"].includes(email) && (record.investmentId || record.serverId));
}

export function mergeCentralTrades(local: Trade[], remote: Trade[]) {
  const key = (t: Trade) => `${t.email?.toLowerCase().trim() ?? ""}:${t.id}`;
  const ids = new Set(remote.map(key));
  return [...remote.filter(t => !isDeletedTrade(t)), ...local.filter(t => !ids.has(key(t)) && !isDeletedTrade(t))];
}
export function positionWithTradeProfit(position: Position, trade?: Trade): Position {
  if (position.ownerEmail && trade?.email && position.ownerEmail.toLowerCase().trim() !== trade.email.toLowerCase().trim()) return position;
  if (typeof trade?.pendingProfitOverride === "number") {
    return { ...position, profitOverride: null };
  }
  return trade?.profitOverride !== undefined && position.profitOverride !== trade.profitOverride
    ? { ...position, profitOverride: trade.profitOverride }
    : position;
}

export function reconcileTradePositions(positions: Position[], trades: Trade[], email: string): Position[] {
  const owner = normEmail(email);
  if (!owner) return [];
  return positions.flatMap(position => {
    if (position.ownerEmail && normEmail(position.ownerEmail) !== owner) return [];
    const trade = trades.find(row => normEmail(row.email ?? "") === owner && row.id === (position.tradeId ?? position.id) && !row.investmentId);
    if (!trade) return [position];
    if (!["pending", "open"].includes(trade.status)) return [];
    return [{ ...positionWithTradeProfit(position, trade), status: trade.status === "pending" ? "pending" as const : "active" as const }];
  });
}

const normEmail = (e: string) => String(e).toLowerCase().trim();

/**
 * Plans an administrator trade patch so it can only ever touch rows owned by
 * the target user. Client-generated trade ids can collide across users, so
 * matching by id alone would leak one user's profit edit onto another's.
 */
export function planCentralTradePatch(
  rows: { id: number; email: string; data: Record<string, unknown> }[],
  email: string,
  patch: { status?: string; pnl?: number; profitOverride?: number | null; pendingProfitOverride?: number | null },
): { id: number; data: Record<string, unknown> }[] {
  const target = normEmail(email);
  const allowed: Record<string, unknown> = {};
  if (patch.status && ["pending", "open", "closed", "cancelled"].includes(patch.status)) allowed.status = patch.status;
  if (Number.isFinite(patch.pnl)) allowed.pnl = patch.pnl;
  if (patch.profitOverride === null || Number.isFinite(patch.profitOverride)) allowed.profitOverride = patch.profitOverride;
  if (patch.pendingProfitOverride === null || Number.isFinite(patch.pendingProfitOverride)) allowed.pendingProfitOverride = patch.pendingProfitOverride;
  return rows
    .filter(r => normEmail(r.email) === target && r.data.status !== "deleted")
    .map(r => ({ id: r.id, data: { ...r.data, ...allowed } }));
}