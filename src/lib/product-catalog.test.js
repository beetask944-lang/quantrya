import { describe, expect, test } from "bun:test";
import { PRODUCT_CATEGORIES, productAssetClass, productSchema, activeProducts, deletedProducts } from "./product-catalog";
describe("investment products", () => {
  test("supports the six requested investment categories", () => {
    expect(PRODUCT_CATEGORIES).toEqual(["forex", "crypto", "commodities", "stocks", "agriculture", "real-estate"]);
  });
  test("agriculture retains commodity settlement", () => { expect(productAssetClass("agriculture")).toBe("commodities"); });
  test("estate retains listed stock settlement", () => { expect(productAssetClass("real-estate")).toBe("stocks"); });
  test("rejects mismatched forex pricing symbols", () => {
    expect(productSchema.safeParse({ sym: "USD/BRL", name: "Brazilian Real", category: "forex", sourceSymbol: "EUR/USD", photo: "", logo: "", digits: 4 }).success).toBe(false);
  });
});
describe("product deletion", () => {
  const rows = [{sym:"BTC/USDT",status:"active"}, {sym:"AAPL",status:"deleted"}, {sym:"WTI",status:"cleared"}];
  test("deleted products leave the active catalog", () => { expect(activeProducts(rows).map(p => p.sym)).toEqual(["BTC/USDT"]); });
  test("only deleted products appear on the Deleted page", () => { expect(deletedProducts(rows).map(p => p.sym)).toEqual(["AAPL"]); });
  test("cleared products cannot reappear as builtin products", () => { expect(activeProducts([{sym:"WTI",status:"cleared"}])).toEqual([]); });
});
