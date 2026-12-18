import { expect, test } from "bun:test";
import { normalizeReferralCode, referralEligible } from "./referral-policy";

test("optional registration referral remains empty when omitted or blank", () => {
  expect(normalizeReferralCode(undefined)).toBe("");
  expect(normalizeReferralCode("")).toBe("");
  expect(normalizeReferralCode("   ")).toBe("");
});

for (const [level, amount, allowed] of [["Starter", 499.99, false], ["Basic", 500, true], ["Elite", 3000, true], ["Gold", 12000, true], ["Diamond", 50000, true]]) {
  test(`${level} referral eligibility from approved deposits`, () => {
    expect(referralEligible("owner@example.com", [{ email: "owner@example.com", status: "approved", data: { type: "deposit", amount } }])).toBe(allowed);
  });
}
test("other users' deposits cannot qualify the referrer", () => {
  expect(referralEligible("owner@example.com", [{ email: "other@example.com", status: "approved", data: { type: "deposit", amount: 50000 } }])).toBe(false);
});
test("pending, rejected and withdrawal records never qualify a referral", () => {
  expect(referralEligible("owner@example.com", [
    { email: "owner@example.com", status: "pending", data: { type: "deposit", amount: 50000 } },
    { email: "owner@example.com", status: "rejected", data: { type: "deposit", amount: 50000 } },
    { email: "owner@example.com", status: "approved", data: { type: "withdrawal", amount: 50000 } },
  ])).toBe(false);
});
test("approved deposits accumulate for the correctly normalized owner", () => {
  expect(referralEligible("OWNER@example.com ", [200, 300].map(amount => ({ email: "owner@example.com", status: "approved", data: { type: "deposit", amount } })))).toBe(true);
});
test("referral identifiers ignore case and surrounding whitespace", () => {
  expect(normalizeReferralCode(" 4m2g3vbb ")).toBe("4M2G3VBB");
});
test("pasted referral codes work across keyboards and messaging apps", () => {
  expect(normalizeReferralCode("４m2g-3vbb\u200b")).toBe("4M2G3VBB");
});