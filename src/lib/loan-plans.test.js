import { describe, expect, test } from "bun:test";
import { LOAN_PLANS } from "./loan-plans.ts";

describe("loan tiers from the supplied reference", () => {
  test("Basic has a $5,000 limit, $500 balance and no monthly volume minimum", () => {
    expect(LOAN_PLANS.find(plan => plan.id === "basic")).toMatchObject({ limit: 5000, minBalance: 500, monthlyVolume: 0 });
  });
  test("Elite has a $25,000 limit, $10,000 balance and $25,000 monthly volume", () => {
    expect(LOAN_PLANS.find(plan => plan.id === "elite")).toMatchObject({ limit: 25000, minBalance: 10000, monthlyVolume: 25000 });
  });
  test("Gold has a $100,000 limit, $50,000 balance and $100,000 monthly volume", () => {
    expect(LOAN_PLANS.find(plan => plan.id === "gold")).toMatchObject({ limit: 100000, minBalance: 50000, monthlyVolume: 100000 });
  });
  test("Diamond has a $500,000 limit, $250,000 balance and $500,000 monthly volume", () => {
    expect(LOAN_PLANS.find(plan => plan.id === "diamond")).toMatchObject({ limit: 500000, minBalance: 250000, monthlyVolume: 500000 });
  });
});