import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { productCategoryPhoto, productImages, productPhoto } from "./product-images.ts";

test("different built-in products never share their default photo", () => {
  const symbols = Object.keys(productImages);
  const publicDir = new URL("../../public/", import.meta.url);
  assert.equal(symbols.length, 85);
  assert.equal(new Set(Object.values(productImages)).size, symbols.length);
  assert.ok(Object.values(productImages).every((image) => image.startsWith("/images/")));
  for (const sym of [
    "AAPL",
    "AMZN",
    "TSLA",
    "NVDA",
    "MSFT",
    "XAU/USD",
    "XAG/USD",
    "XPT/USD",
    "WTI",
    "BRENT",
    "NATGAS",
    "COPPER",
    "COFFEE",
    "COCOA",
    "WHEAT",
    "VNQ",
    "SCHH",
    "REET",
    "BTC/USDT",
    "ETH/USDT",
    "EUR/USD",
    "EUR",
    "USD",
  ]) {
    assert.ok(productPhoto({ sym }), `${sym} must have its own image`);
  }
  for (const [sym, image] of Object.entries(productImages)) {
    assert.ok(
      existsSync(fileURLToPath(new URL(image.slice(1), publicDir))),
      `${sym} image must exist locally`,
    );
  }
});
test("administrator photo updates supersede defaults without affecting another asset", () => {
  assert.equal(
    productPhoto({ sym: "AAPL", photo: "https://example.com/apple-new.jpg" }),
    productImages["AAPL"],
  );
  assert.equal(
    productPhoto({ sym: "AAPL", photo: "storage:products/apple.jpg" }),
    "/api/public/product-image?path=products%2Fapple.jpg",
  );
  assert.equal(productPhoto({ sym: "AMZN" }), productImages["AMZN"]);
});
test("unknown products use a local category fallback rather than a broken remote asset", () => {
  assert.equal(
    productPhoto({ sym: "NEW-ASSET", cls: "stocks" }),
    "/images/categories/invest-stocks.jpg",
  );
  assert.notEqual(productPhoto({ sym: "NEW-ASSET", cls: "stocks" }), productImages["AAPL"]);
  assert.equal(productPhoto({ sym: "AAPL", photo: "" }), productImages["AAPL"]);
});

test("trading and commodity products use local activity-specific photos", () => {
  const expected = [
    [productCategoryPhoto({ sym: "ETH/USDT", cls: "crypto" }), "/images/categories/invest-crypto.jpg"],
    [productCategoryPhoto({ sym: "EUR/USD", cls: "forex" }), "/images/categories/invest-forex.jpg"],
    [productCategoryPhoto({ sym: "XAU/USD", cls: "commodities" }), "/images/categories/invest-commodities.jpg"],
    [productCategoryPhoto({ sym: "COFFEE", cls: "commodities" }), "/images/categories/invest-agriculture.jpg"],
    [productCategoryPhoto({ sym: "WTI", cls: "commodities" }), "/images/categories/invest-energy.svg"],
  ];
  for (const [actual, path] of expected) {
    assert.equal(actual, path);
    assert.ok(existsSync(fileURLToPath(new URL(path.slice(1), new URL("../../public/", import.meta.url)))));
  }
  assert.equal(productCategoryPhoto({ sym: "AAPL", cls: "stocks" }), undefined);
});
