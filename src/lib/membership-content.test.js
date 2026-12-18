import { expect, test } from "bun:test";
import { applyMembershipContent, defaultMembershipContent, membershipContentSchema } from "./membership-content";
import { membershipLevelFor } from "./membership";

test("editing plan content cannot change deposit membership eligibility", () => {
  const content = defaultMembershipContent().map(item => ({ ...item, name: "Updated plan", dailyReturn: 9 }));
  expect(applyMembershipContent(content).map(item => item.threshold)).toEqual([0, 500, 3000, 12000, 50000]);
  expect([0, 500, 3000, 12000, 50000].map(amount => membershipLevelFor(amount).id)).toEqual(["starter", "basic", "elite", "gold", "diamond"]);
});
test("content writes reject eligibility threshold and unknown plan changes", () => {
  const plan = defaultMembershipContent()[0];
  expect(membershipContentSchema.safeParse({ ...plan, threshold: 1 }).success).toBe(false);
  expect(membershipContentSchema.safeParse({ ...plan, id: "fake" }).success).toBe(false);
});