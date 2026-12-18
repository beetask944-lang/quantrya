import { test, expect } from "bun:test";
import { collectionPending, directWalletChangeAllowed, ownerRecords } from "./investment-policy";

test("one pending collection blocks another tap even while rows are refreshing", () => {
  expect(collectionPending({ collect_status: "pending", pending_collect: 0 })).toBe(true);
  expect(collectionPending({ collect_status: "approved", pending_collect: 20 })).toBe(true);
  expect(collectionPending({ collect_status: "approved", pending_collect: 0 })).toBe(false);
});
test("pending profits cannot enter the wallet through a generic credit", () => {
  expect(directWalletChangeAllowed(20)).toBe(false);
});
test("pending deposits cannot enter the wallet through a generic credit", () => {
  expect(directWalletChangeAllowed(500)).toBe(false);
});
test("pending closed trade capital cannot enter the wallet through a generic credit", () => {
  expect(directWalletChangeAllowed(120)).toBe(false);
  expect(directWalletChangeAllowed(-100)).toBe(true);
});
test("earnings belong only to the owner and unknown ownership is never inferred", () => {
  const rows = [{ ownerEmail: "alice@example.com", profit: 20 }, { ownerEmail: "bob@example.com", profit: 50 }, { profit: 999 }];
  expect(ownerRecords(rows, "Alice@Example.com")).toEqual([rows[0]]);
  expect(ownerRecords(rows, "bob@example.com")).toEqual([rows[1]]);
  expect(ownerRecords(rows, "")).toEqual([]);
});