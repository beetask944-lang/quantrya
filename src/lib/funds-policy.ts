/** Shared immediate check; central settlement remains authoritative. */
export function hasSufficientFunds(amount: number, available: number) {
  return Number.isFinite(amount)
    && amount > 0
    && Number.isFinite(available)
    && available > 0
    && amount <= available + 1e-9;
}
