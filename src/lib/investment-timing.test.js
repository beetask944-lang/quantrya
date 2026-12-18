import { describe, expect, test } from "bun:test";
import { investmentTiming, isTimedInvestment, remainingInvestmentTime } from "./investment-timing";

describe("open-ended activities", () => {
  test("all market types submit without any selected time", () => {
    for (const cls of ["forex", "crypto", "commodities", "stocks", "staking", "mining"]) {
      expect(isTimedInvestment(cls, "spot")).toBe(false);
      expect(isTimedInvestment(cls, "futures")).toBe(false);
    }
    expect(investmentTiming()).toEqual({});
    expect(investmentTiming(6, Date.parse("2026-12-04T08:30:00Z"))).toEqual({});
  });
  test("old and missing expiry dates never impose a countdown", () => {
    expect(remainingInvestmentTime("2026-10-30T10:03:04Z")).toBe("");
    expect(remainingInvestmentTime("2027-10-30T10:03:04Z")).toBe("");
    expect(remainingInvestmentTime()).toBe("");
  });
});
