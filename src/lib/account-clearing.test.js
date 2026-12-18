import { expect, test } from "bun:test";
import { excludeClearedAccounts, normalizeClearSelection } from "./account-clearing";

test("clearing selected deleted accounts retains every unselected account", () => {
  const accounts = [{ email: "deleted@example.com" }, { email: "other-deleted@example.com" }, { email: "active@example.com" }];
  expect(excludeClearedAccounts(accounts, ["DELETED@example.com "])).toEqual(accounts.slice(1));
});
test("cleared accounts cannot return from stale primary or backup copies", () => {
  expect(excludeClearedAccounts([{ email: "removed@example.com" }, { email: "REMOVED@example.com" }], ["removed@example.com"])).toEqual([]);
});
test("selection supports multiple accounts and deduplicates identifiers", () => {
  expect(normalizeClearSelection([" One@example.com ", "one@example.com", "two@example.com"])).toEqual(["one@example.com", "two@example.com"]);
});
test("the immutable administrator cannot be selected for clearing", () => {
  expect(() => normalizeClearSelection(["admin@quantyra.com"])).toThrow();
  expect(() => normalizeClearSelection(["ADMIN@Quantyra.com "])).toThrow();
  expect(() => normalizeClearSelection(["quantyra@admin"])).toThrow();
});
test("empty selections cannot execute clearing", () => {
  expect(() => normalizeClearSelection([])).toThrow();
});