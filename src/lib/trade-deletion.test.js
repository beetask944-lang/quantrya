import { expect, test } from "bun:test";
import { removeDeletedPositions } from "./trade-deletion";
test("deleted ongoing trade removes its capital and profit, retaining other investments", () => {
  const positions = [{ id: 1, tradeId: 10, amount: 100, profit: 40 }, { id: 2, amount: 50, profit: 5 }];
  const remaining = removeDeletedPositions(positions, [{ id: 10, status: "deleted" }]);
  expect(remaining.reduce((sum, p) => sum + p.amount, 0)).toBe(50);
  expect(remaining.reduce((sum, p) => sum + p.profit, 0)).toBe(5);
});
test("deleted investment tombstones remove the matching investment id", () => {
  expect(removeDeletedPositions([{ id: 7, amount: 100 }], [{ id: 7, status: "deleted" }])).toEqual([]);
});
test("deleting a matching reference for another owner preserves this user's capital", () => {
  const positions = [{ id: 7, ownerEmail: "alice@example.com", amount: 100 }];
  expect(removeDeletedPositions(positions, [{ id: 7, email: "bob@example.com", status: "deleted" }])).toEqual(positions);
  expect(removeDeletedPositions(positions, [{ id: 7, email: "alice@example.com", status: "deleted" }])).toEqual([]);
});