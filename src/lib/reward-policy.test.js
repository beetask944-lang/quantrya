import { test } from "node:test";
import assert from "node:assert/strict";
import { REWARD_TYPES, requireRewardOwner, rewardCredit } from "./reward-policy.ts";
import { z } from "zod";
test("profit is accepted as a reward type", () => {
  assert.equal(z.enum(REWARD_TYPES).parse("profit"), "profit");
  assert.equal(z.enum(REWARD_TYPES).safeParse("unknown").success, false);
});
test("collecting an assigned $20 reward credits exactly $20", () => {
  assert.equal(rewardCredit("assigned", 20), 20);
});
test("an already collected reward cannot credit the wallet again", () => {
  assert.equal(rewardCredit("credited", 20), 0);
});
test("one user's reward cannot be collected by another user", () => {
  assert.throws(() => requireRewardOwner({ email: "betty@example.com", role: "user" }, "analou@example.com"));
  assert.doesNotThrow(() => requireRewardOwner({ email: "Betty@example.com", role: "user" }, "betty@example.com"));
  assert.throws(() => requireRewardOwner(null, "betty@example.com"));
});