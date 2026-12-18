import { expect, test } from "bun:test";
import { withFallbackQuotes } from "./quote-fallback";

const reference = { "BTC/USDT": { price: 64250.4, change: 2.14 }, AAPL: { price: 226.15, change: 0.42 } };

test("a trade still gets a price when the live market is unavailable", () => {
  const quotes = withFallbackQuotes({}, {}, reference);
  expect(quotes["BTC/USDT"].price).toBe(64250.4);
  expect(quotes.AAPL.price).toBe(226.15);
});

test("the last price the market gave is used before the built-in price", () => {
  const quotes = withFallbackQuotes({}, { "BTC/USDT": { price: 70000, change: 1 } }, reference);
  expect(quotes["BTC/USDT"].price).toBe(70000);
});

test("a live price always wins over saved and built-in prices", () => {
  const quotes = withFallbackQuotes({ "BTC/USDT": { price: 71234.5, change: -0.4 } }, { "BTC/USDT": { price: 70000, change: 1 } }, reference);
  expect(quotes["BTC/USDT"]).toEqual({ price: 71234.5, change: -0.4 });
});

test("zero, negative and broken prices are never used", () => {
  const quotes = withFallbackQuotes({ AAPL: { price: 0, change: 0 } }, { AAPL: { price: -5, change: 0 }, VNQ: { price: Number.NaN, change: 0 } }, reference);
  expect(quotes.AAPL.price).toBe(226.15);
  expect(quotes.VNQ).toBeUndefined();
});

test("selling or converting prices every symbol a user can hold", () => {
  const { priceInUsd } = require("./quote-fallback");
  const quotes = { "BTC/USDT": { price: 45000, change: 0 }, "USD/JPY": { price: 150, change: 0 }, "USD/THB": { price: 40, change: 0 }, "XOF/USD": { price: 0.002, change: 0 } };
  const currencies = [{ code: "JPY", pair: "USD/JPY", invert: true }];
  expect(priceInUsd(quotes, "USD", currencies)).toBe(1);
  expect(priceInUsd(quotes, "BTC/USDT", currencies)).toBe(45000);
  expect(priceInUsd(quotes, "JPY", currencies)).toBeCloseTo(1 / 150);
  expect(priceInUsd(quotes, "THB", currencies)).toBeCloseTo(1 / 40);
  expect(priceInUsd(quotes, "XOF", currencies)).toBe(0.002);
  expect(priceInUsd(quotes, "NOPE", currencies)).toBeUndefined();
});
