import { z } from "zod";

const MAX_INVESTMENT_DURATION_HOURS = 24 * 365 * 5;

export const investmentSubmission = z.object({
  sym: z.string().min(1), name: z.string(), cls: z.enum(["forex", "crypto", "commodities", "stocks"]),
  side: z.enum(["BUY", "SELL"]), amount: z.number().finite().min(50), digits: z.number(),
  source: z.enum(["manual", "ai-bot", "auto-invest"]).optional(), market: z.enum(["spot", "futures"]).optional(),
  durationId: z.string().min(1).max(8).optional(),
  durationLabel: z.string().min(1).max(40).optional(),
  durationHours: z.number().finite().positive().max(MAX_INVESTMENT_DURATION_HOURS).optional(),
});

export function availableInvestmentProfit(totalProfit: number, collected: number) {
  return Math.max(0, Math.round((totalProfit - collected) * 100) / 100);
}
export function collectionPending(record: { collect_status?: string | null; pending_collect?: number }) {
  return record.collect_status === "pending" || Number(record.pending_collect ?? 0) > 0;
}
export function ownerRecords<T extends { ownerEmail?: string }>(records: T[], email: string): T[] {
  const owner = email.toLowerCase().trim();
  return owner ? records.filter(record => record.ownerEmail?.toLowerCase().trim() === owner) : [];
}
export function directWalletChangeAllowed(delta: number) {
  // Positive credits must come from a source-specific, approved settlement.
  return Number.isFinite(delta) && delta < 0;
}
export function investmentCloseAction(_endsAt?: string | null, _now?: number) {
  return "request-close" as const;
}
export function investmentRestartTerms(amount: number, _durationHours?: number) {
  if (!Number.isFinite(amount) || amount < 50) throw new Error("Invalid investment restart.");
  return { debit: -amount };
}

export function assetRequestKind(record: { data: { earnKind?: string } }) {
  return record.data.earnKind === "asset-sale" ? "Sale" : record.data.earnKind === "asset-exchange" ? "Exchange" : null;
}
export function pendingInvestmentRequest(record: { status: string; close_status?: string | null; data: { earnKind?: string } }) {
  return record.status === "pending" || (assetRequestKind(record) === "Sale" && record.status === "active" && record.close_status === "pending");
}

export function portfolioInvestmentState(record: { status: string; close_status?: string | null; data: { earnKind?: string } }) {
  if (record.status === "deleted") return { tab: null, label: "Deleted" } as const;
  if (pendingInvestmentRequest(record)) return { tab: "orders", label: "Pending" } as const;
  if (record.status === "rejected") return { tab: "history", label: "Rejected" } as const;
  if (record.status === "closed") return { tab: "history", label: assetRequestKind(record) ? "Completed" : "Ended/Closed" } as const;
  if (record.status === "active" && !assetRequestKind(record)) return { tab: "positions", label: "Running" } as const;
  return { tab: null, label: "Unavailable" } as const;
}
