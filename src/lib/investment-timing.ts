/** Legacy callers can submit without a duration; no activity expires automatically. */
export function isTimedInvestment(_assetClass: string, _cryptoMode: "spot" | "futures") {
  return false;
}
export function investmentTiming(_hours?: number, _now?: number) {
  return {};
}
export function remainingInvestmentTime(_end?: string | null, _now?: number) {
  return "";
}
