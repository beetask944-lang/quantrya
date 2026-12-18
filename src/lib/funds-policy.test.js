import { expect, test } from "bun:test";
import { hasSufficientFunds } from "./funds-policy";

test("a zero balance blocks a USD 50 withdrawal, trade, purchase or investment", () => {
  expect(hasSufficientFunds(50, 0)).toBe(false);
});

test("a request one cent above available funds is blocked", () => {
  expect(hasSufficientFunds(100.01, 100)).toBe(false);
});

test("a request equal to the exact available balance is allowed", () => {
  expect(hasSufficientFunds(100, 100)).toBe(true);
});

test("zero, negative and invalid request amounts are blocked", () => {
  expect(hasSufficientFunds(0, 100)).toBe(false);
  expect(hasSufficientFunds(-1, 100)).toBe(false);
  expect(hasSufficientFunds(Number.NaN, 100)).toBe(false);
});
