import { expect, test } from "bun:test";
import { loanRequestSchema, loanDecisionSchema } from "./loan-applications";
const token = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const request = { token, requestKey: token, tier: "basic", amount: 5000, purpose: "Trading capital" };
test("loan requests accept the exact maximum of every reference tier", () => {
  for (const [tier, amount] of [["basic",5000],["elite",25000],["gold",100000],["diamond",500000]]) {
    expect(loanRequestSchema.safeParse({ ...request, tier, amount }).success).toBe(true);
    expect(loanRequestSchema.safeParse({ ...request, tier, amount: amount + 1 }).success).toBe(false);
  }
});
test("requests reject zero, negative and nonfinite amounts and invalid tiers", () => {
  for (const amount of [0,-1,NaN,Infinity]) expect(loanRequestSchema.safeParse({ ...request, amount }).success).toBe(false);
  expect(loanRequestSchema.safeParse({ ...request, tier: "starter" }).success).toBe(false);
});
test("review accepts only approve or decline, never a reset to pending", () => {
  for (const status of ["approved","declined"]) expect(loanDecisionSchema.safeParse({ token, id: token, status, note: "" }).success).toBe(true);
  expect(loanDecisionSchema.safeParse({ token, id: token, status: "pending", note: "" }).success).toBe(false);
});