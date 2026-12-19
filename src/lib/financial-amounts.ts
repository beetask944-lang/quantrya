type FinancialSnapshotLike = {
  balance: number;
  payments: Array<{ status: string; data: Record<string, unknown> }>;
  ledger: Array<{ kind: string }>;
};

export function isAdminBalanceAdjustment(kind: string): boolean {
  const normalized = kind.toLowerCase().trim().replace(/[\s-]+/g, "_");
  return normalized === "admin"
    || normalized.startsWith("admin_")
    || normalized.startsWith("admin_adjust")
    || normalized.includes("admin_balance");
}

export function clientFriendlyText(text: string): string {
  return text
    .replace(/\bsuper\s+admin(?:istrator)?\b/gi, "platform team")
    .replace(/\badmin(?:istrator)?\b/gi, "platform team");
}

export function effectiveMainBalance(snapshot: FinancialSnapshotLike): number {
  const pendingWithdrawals = snapshot.payments
    .filter(payment => payment.status === "pending" && payment.data.type === "withdrawal")
    .reduce((total, payment) => total + (Number(payment.data.amount) || 0), 0);
  const withdrawalAlreadyDeducted = snapshot.ledger.some(entry =>
    entry.kind.toLowerCase().trim().replace(/[\s-]+/g, "_") === "withdrawal_pending",
  );
  return Math.max(0, snapshot.balance - (withdrawalAlreadyDeducted ? 0 : pendingWithdrawals));
}
