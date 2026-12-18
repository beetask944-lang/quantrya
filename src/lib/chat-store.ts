// Durable messages live in Cloud; this store is only a session-scoped display mirror.
import { useEffect, useState } from "react";
import { getCloudToken, getSession } from "./demo-auth";
import { deleteChatMessageFn, editChatMessageFn, listChatFn, markChatSeenFn, sendChatFn } from "./chat.functions";
import { incomingChatSender } from "./chat-policy";

export type ChatAttachment = { url: string; name: string; type: string };
export type ChatMessage = { id: string; from: "user" | "agent"; text: string; at: number; seenAt?: string | null; attachment?: ChatAttachment };
export type Conversation = { id: string; name: string; email: string; messages: ChatMessage[]; updatedAt: number };
type Store = { conversations: Record<string, Conversation>; error: string };
const empty: Store = { conversations: {}, error: "" };
export const MAX_CHAT_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export function readFileAsAttachment(file: File): Promise<ChatAttachment> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_CHAT_ATTACHMENT_BYTES) return reject(new Error("File is too large. Maximum size is 2 MB."));
    if (!["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"].includes(file.type)) return reject(new Error("Choose a PNG, JPG, GIF, WebP or PDF file."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.onload = () => resolve({ url: String(reader.result), name: file.name, type: file.type });
    reader.readAsDataURL(file);
  });
}
export function chatGuestKey() {
  if (typeof window === "undefined") return "";
  let key = localStorage.getItem("quantyra_chat_guest_capability");
  if (!key) { key = crypto.randomUUID(); localStorage.setItem("quantyra_chat_guest_capability", key); }
  return key;
}
function access() {
  const token = getCloudToken() || undefined;
  return token ? { token } : { guestKey: chatGuestKey() };
}
const listeners = new Set<() => void>();
let state: Store = empty;
let scope = "";
let refreshTask: Promise<void> | null = null;
function emit() { listeners.forEach(l => l()); }
async function refresh() {
  const credentials = access();
  const currentScope = JSON.stringify(credentials);
  if (scope !== currentScope) { scope = currentScope; state = empty; emit(); }
  if (refreshTask) return refreshTask;
  refreshTask = (async () => {
    try {
      const rows = await listChatFn({ data: credentials });
      if (JSON.stringify(access()) !== currentScope) return;
      const conversations: Store["conversations"] = {};
      for (const row of rows) {
        const c = conversations[row.conversation_id] ?? { id: row.conversation_id, name: row.customer_name, email: row.customer_email, messages: [], updatedAt: 0 };
        const at = new Date(row.created_at).getTime();
        c.messages.push({ id: row.id, from: row.sender as "user" | "agent", text: row.body, at, seenAt: row.seen_at, ...(row.attachment ? { attachment: row.attachment as ChatAttachment } : {}) });
        c.updatedAt = Math.max(c.updatedAt, at); conversations[c.id] = c;
      }
      state = { conversations, error: "" }; emit();
    } catch (error) {
      if (JSON.stringify(access()) === currentScope) { state = { ...state, error: error instanceof Error ? error.message : "Chat disconnected. Reconnecting…" }; emit(); }
    }
  })().finally(() => { refreshTask = null; });
  return refreshTask;
}
// Recover old customer messages once, without importing demo/other customer conversations.
async function recoverLocalMessages() {
  const session = getSession();
  if (session?.role !== "user") return;
  const marker = `quantyra_chat_migrated:${session.email}`;
  if (localStorage.getItem(marker)) return;
  const old = JSON.parse(localStorage.getItem("quantyra_live_chat_v1") || "{\"conversations\":{}}") as { conversations?: Record<string, Conversation> };
  for (const m of old.conversations?.[session.email]?.messages ?? []) {
    if (m.from !== "user") continue;
    await sendChatFn({ data: { ...access(), clientKey: `legacy:${m.id}`, name: session.name, email: session.email, text: m.text, attachment: m.attachment } });
  }
  localStorage.setItem(marker, "1");
}
export function useChatStore() {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force(x => x + 1);
    listeners.add(listener);
    void recoverLocalMessages().catch(() => {}).finally(() => void refresh());
    const timer = window.setInterval(() => void refresh(), 1000);
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => { listeners.delete(listener); window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, []);
  return state;
}
let pendingKey: { fingerprint: string; key: string } | null = null;

export function useChatRead(conversation: Conversation | undefined, role: string, enabled: boolean) {
  const incoming = incomingChatSender(role);
  const ids = conversation?.messages.filter(m => m.from === incoming && !m.seenAt).map(m => m.id).join(",") ?? "";
  const id = conversation?.id;
  useEffect(() => {
    if (!enabled || !id || !ids) return;
    let inFlight = false;
    let cancelled = false;
    const mark = async () => {
      if (cancelled || inFlight || document.visibilityState !== "visible" || !document.hasFocus()) return;
      inFlight = true;
      try {
        const messageIds = ids.split(",");
        for (let offset = 0; offset < messageIds.length; offset += 500) {
          if (cancelled) break;
          await markChatSeenFn({ data: { ...access(), conversationId: id, ids: messageIds.slice(offset, offset + 500) } });
        }
        await refresh();
      } catch (error) {
        state = { ...state, error: error instanceof Error ? error.message : "Read status could not be saved." }; emit();
      } finally { inFlight = false; }
    };
    const onVisible = () => void mark();
    onVisible();
    const timer = window.setInterval(onVisible, 2000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener("focus", onVisible); document.removeEventListener("visibilitychange", onVisible); };
  }, [id, ids, enabled]);
}
async function send(id: string, name: string, email: string, text: string, attachment?: ChatAttachment) {
  const fingerprint = JSON.stringify([access(), id, text, attachment]);
  if (pendingKey?.fingerprint !== fingerprint) pendingKey = { fingerprint, key: crypto.randomUUID() };
  await sendChatFn({ data: { ...access(), conversationId: id, name, email, text, attachment, clientKey: pendingKey.key } });
  pendingKey = null;
  await refresh();
}
export const chatActions = {
  ensureConversation() { void refresh(); },
  sendUserMessage: send,
  sendAgentMessage(id: string, text: string, attachment?: ChatAttachment) { return send(id, "", "", text, attachment); },
  async deleteMessage(id: string) { await deleteChatMessageFn({ data: { ...access(), id } }); await refresh(); },
  async editMessage(id: string, text: string, originalText: string) { await editChatMessageFn({ data: { ...access(), id, text, originalText } }); await refresh(); },
};
