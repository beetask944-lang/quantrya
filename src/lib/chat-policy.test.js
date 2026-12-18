import { test } from "node:test";
import assert from "node:assert/strict";
import { chatConversation, incomingChatSender, unreadChatCount, requireChatAdministrator } from "./chat-policy.ts";

test("a customer can only access their own conversation", () => {
  assert.equal(chatConversation({ email: "First@example.com", role: "user", name: "First" }, undefined, "second@example.com"), "first@example.com");
});
test("only administrators can manually delete messages", () => {
  assert.throws(() => requireChatAdministrator({ email: "user@example.com", role: "user", name: "User" }));
  assert.throws(() => requireChatAdministrator(null));
  assert.doesNotThrow(() => requireChatAdministrator({ email: "admin@example.com", role: "admin", name: "Admin" }));
});
test("only administrators can edit live chat messages", () => {
  assert.throws(() => requireChatAdministrator({ email: "user@example.com", role: "user", name: "User" }, "edit"), /Only administrators can edit messages/);
  assert.throws(() => requireChatAdministrator(null, "edit"));
  assert.doesNotThrow(() => requireChatAdministrator({ email: "admin@example.com", role: "admin", name: "Admin" }, "edit"));
});
test("guest conversations require an unguessable capability", () => {
  assert.throws(() => chatConversation(null, "guest_123"));
  assert.equal(chatConversation(null, "81bb4f0c-02bb-4c80-9312-ae335004958d"), "guest:81bb4f0c-02bb-4c80-9312-ae335004958d");
});

test("only incoming unseen messages contribute to the recipient's count", () => {
  const messages = [{ from: "agent", seenAt: null }, { from: "agent", seenAt: "2026-11-29T03:45:00Z" }, { from: "user", seenAt: null }];
  assert.equal(unreadChatCount(messages, "user"), 1);
  assert.equal(unreadChatCount(messages, "admin"), 1);
});
test("opening messages clears the count when they are seen", () => {
  assert.equal(unreadChatCount([{ from: "agent", seenAt: "2026-11-29T03:45:00Z" }], "user"), 0);
});
test("customers and guests mark agent messages, administrators mark customer messages only", () => {
  assert.equal(incomingChatSender("user"), "agent");
  assert.equal(incomingChatSender(), "agent");
  assert.equal(incomingChatSender("admin"), "user");
});