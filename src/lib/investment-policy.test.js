import { test, expect } from "bun:test";
import { MEMBERSHIP_LEVELS } from "./membership";
import { availableInvestmentProfit, investmentCloseAction, investmentRestartTerms, portfolioInvestmentState } from "./investment-policy";
test("Continue debits the original $50 capital without requiring a duration", () => {
  expect(investmentRestartTerms(50)).toEqual({ debit: -50 });
});
test("Starter daily return is 0.5 percent", () => {
  expect(MEMBERSHIP_LEVELS.find(level => level.id === "starter")?.dailyReturn).toBe(0.5);
});
test("collect only uncollected profit, never capital", () => {
  expect(availableInvestmentProfit(25, 10)).toBe(15);
  expect(availableInvestmentProfit(8, 10)).toBe(0);
});
test("closure requests always need approval, regardless of previous expiry", () => {
  const now = Date.parse("2026-10-29T10:00:00Z");
  expect(investmentCloseAction("2026-10-30T10:00:00Z", now)).toBe("request-close");
  expect(investmentCloseAction("2026-10-29T10:00:00Z", now)).toBe("request-close");
});
test("unapproved investment and purchase requests belong only to Pending", () => {
  for (const earnKind of [undefined, "asset-exchange"]) {
    expect(portfolioInvestmentState({ status: "pending", data: { earnKind } })).toEqual({ tab: "orders", label: "Pending" });
  }
});
test("an unapproved reserved sale is Pending, never Running", () => {
  expect(portfolioInvestmentState({ status: "active", close_status: "pending", data: { earnKind: "asset-sale" } })).toEqual({ tab: "orders", label: "Pending" });
});
test("approved investments stay Running while a separate closure request is pending", () => {
  expect(portfolioInvestmentState({ status: "active", close_status: "pending", data: {} })).toEqual({ tab: "positions", label: "Running" });
});
test("approved buy and sell requests become completed history", () => {
  for (const earnKind of ["asset-exchange", "asset-sale"]) expect(portfolioInvestmentState({ status: "closed", data: { earnKind } })).toEqual({ tab: "history", label: "Completed" });
});
test("closed investments and rejected requests leave Pending", () => {
  expect(portfolioInvestmentState({ status: "closed", data: {} })).toEqual({ tab: "history", label: "Ended/Closed" });
  expect(portfolioInvestmentState({ status: "rejected", data: {} })).toEqual({ tab: "history", label: "Rejected" });
});
test("deleted investments never appear in any portfolio tab", () => {
  expect(portfolioInvestmentState({ status: "deleted", data: {} }).tab).toBeNull();
});