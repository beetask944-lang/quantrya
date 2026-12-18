import { expect, test, spyOn } from "bun:test";
import { stakeEarned, stakeUnlocked, minerEarned, isMatured, newContractMiningRate } from "./markets";
import { assetRequestKind, pendingInvestmentRequest, investmentRestartTerms, investmentSubmission } from "./investment-policy";

test("actual investment submission validation accepts no time for all markets", () => {
  for (const cls of ["forex", "crypto", "commodities", "stocks"]) {
    const position = { sym: "TEST", name: "Test asset", cls, side: "BUY", amount: 100, digits: 2 };
    expect(investmentSubmission.safeParse(position).success).toBe(true);
    expect(investmentSubmission.safeParse({ ...position, amount: 0 }).success).toBe(false);
    expect(investmentSubmission.parse({ ...position, durationHours: 24 })).not.toHaveProperty("durationHours");
  }
});

test("staking is claimable without a lock and keeps accruing after the old period", () => {
  const clock = spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-04T00:00:00Z"));
  try {
    const stake = { amount: 36500, apy: 10, startedAt: "2026-12-01T00:00:00Z", lockDays: 1 };
    expect(stakeEarned(stake)).toBeCloseTo(30, 8);
    expect(stakeUnlocked({ ...stake, lockDays: 90 })).toBe(true);
  } finally { clock.mockRestore(); }
});
test("mining accrues beyond its old contract expiry", () => {
  const clock = spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-04T00:00:00Z"));
  try {
    expect(minerEarned({ price: 100, dailyRate: 1, days: 1, startedAt: "2026-12-01T00:00:00Z" })).toBe(3);
    expect(isMatured({ durationHours: 1, openedAt: "2026-12-01T00:00:00Z" })).toBe(false);
  } finally { clock.mockRestore(); }
});
test("pending sales have only sale decision semantics, not running profit claims", () => {
  const sale = { status: "active", close_status: "pending", data: { earnKind: "asset-sale" } };
  expect(assetRequestKind(sale)).toBe("Sale");
  expect(pendingInvestmentRequest(sale)).toBe(true);
  expect(pendingInvestmentRequest({ ...sale, status: "closed" })).toBe(false);
});
test("purchases and conversions remain pending until approved", () => {
  expect(assetRequestKind({ data: { earnKind: "asset-exchange" } })).toBe("Exchange");
  expect(pendingInvestmentRequest({ status: "pending", data: { earnKind: "asset-exchange" } })).toBe(true);
});
test("Continue rejects insufficient or invalid capital terms without a time requirement", () => {
  expect(investmentRestartTerms(100)).toEqual({ debit: -100 });
  expect(() => investmentRestartTerms(49)).toThrow();
});
test("mining estimates and submissions retain the prior default rate and title boost", () => {
  expect(newContractMiningRate(0.9, 0)).toBe(1.05);
  expect(newContractMiningRate(0.9, 10)).toBe(1.155);
});
