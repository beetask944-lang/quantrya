import { describe, expect, test } from "bun:test";
import { tradingViews, hasAdvancedBot } from "./trading-views";
describe("advanced-only trading options", () => {
  test("staking is available only in advanced trading", () => {
    expect(tradingViews(false).includes("staking")).toBe(false);
    expect(tradingViews(true).includes("staking")).toBe(true);
  });
  test("mining is available only in advanced trading", () => {
    expect(tradingViews(false).includes("mining")).toBe(false);
    expect(tradingViews(true).includes("mining")).toBe(true);
  });
  test("advanced trading includes all six supported markets", () => {
    expect(tradingViews(true)).toEqual(["forex", "crypto", "commodities", "stocks", "mining", "staking"]);
  });
  for (const category of ["commodities", "stocks"]) {
    test(`${category} is available in both basic and advanced trading`, () => {
      expect(tradingViews(false).includes(category)).toBe(true);
      expect(tradingViews(true).includes(category)).toBe(true);
    });
  }
  for (const category of ["forex", "crypto", "commodities", "stocks", "mining", "staking"]) {
    test(`AI Bot is available in advanced ${category} only`, () => {
      expect(hasAdvancedBot(true, category)).toBe(true);
      expect(hasAdvancedBot(false, category)).toBe(false);
    });
  }
});