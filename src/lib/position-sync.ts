import { recordTradeFn } from "./holdings.functions";
import { getCloudToken, getSession } from "./demo-auth";
import type { Position } from "./markets";

const uploaded = new Set<string>();
export async function publishPositions(positions: Position[]) {
  const session = getSession();
  const token = getCloudToken();
  if (!session || session.role !== "user" || !token) return;
  for (const p of positions) {
    if (p.serverInvestment || p.serverTrade || p.ownerEmail && p.ownerEmail !== session.email) continue;
    const key = `${session.email}:${p.tradeId ?? p.id}`;
    if (uploaded.has(key)) continue;
    uploaded.add(key);
    try {
      const result = await recordTradeFn({ data: { token, trade: { id: p.tradeId ?? p.id, email: session.email, user: session.name, symbol: p.sym, side: p.side, qty: p.amount / p.entry, price: p.entry, status: p.status === "pending" ? "pending" : "open", pnl: 0, createdAt: p.openedAt, segment: p.cls, position: { ...p, ownerEmail: session.email } } } });
      if (!result.ok) uploaded.delete(key);
    } catch { uploaded.delete(key); }
  }
}