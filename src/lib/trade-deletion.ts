export function isDeletedTrade(record: { status: string }) {
  return record.status === "deleted";
}

export function removeDeletedPositions<T extends { id: number; tradeId?: number; ownerEmail?: string }>(positions: T[], trades: { id: number; status: string; email?: string }[]): T[] {
  return positions.filter(p => !trades.some(t => isDeletedTrade(t) && t.id === (p.tradeId ?? p.id) && (!p.ownerEmail || !t.email || p.ownerEmail.toLowerCase().trim() === t.email.toLowerCase().trim())));
}