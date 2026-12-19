import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { chatConversation, incomingChatSender, requireChatAdministrator, type ChatActor } from "./chat-policy";

const access = z.object({ token: z.string().uuid().optional(), guestKey: z.string().uuid().optional() });
const attachmentSchema = z.object({
  url: z.string().max(3000000).regex(/^data:(image\/(png|jpeg|gif|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/),
  name: z.string().max(255), type: z.enum(["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"]),
});

async function chatAccess(token?: string) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  let actor: ChatActor | null = null;
  if (token) {
    const { data: session, error } = await db
      .from("platform_sessions")
      .select("email,role,platform_accounts(email,role,status,data)")
      .eq("token", token)
      .maybeSingle();
    if (error || !session) throw new Error("Please sign in again to connect to chat.");
    const account = session.platform_accounts as { email: string; role: ChatActor["role"]; status: string; data: Record<string, unknown> } | null;
    if (!account || account.status !== "active" || account.role !== session.role) throw new Error("Chat access is not authorised.");
    const profile = account.data as Record<string, unknown>;
    actor = { email: account.email, role: account.role, name: String(profile.name || account.email) };
  }
  return { db, actor };
}

export const listChatFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    const id = chatConversation(actor, data.guestKey);
    let query = db
      .from("platform_chat_messages")
      .select("id,conversation_id,client_key,customer_name,customer_email,sender,body,attachment,created_at,deleted_at,deleted_by,seen_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (id) query = query.eq("conversation_id", id);
    const { data: rows, error } = await query.limit(50);
    if (error) throw new Error("Messages could not be loaded. Reconnecting…");
    return (rows ?? []).reverse();
  });

export const sendChatFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({
    conversationId: z.string().max(300).optional(), clientKey: z.string().max(100).min(1),
    name: z.string().max(200).default("Guest"), email: z.string().max(254).default(""),
    text: z.string().trim().max(10000), attachment: attachmentSchema.optional(),
  }).refine(d => Boolean(d.text || d.attachment), "Enter a message.").parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    const id = chatConversation(actor, data.guestKey, data.conversationId);
    if (!id) throw new Error("Select a conversation.");
    let name = actor?.name || data.name;
    let email = actor?.email || data.email;
    if (actor?.role === "admin") {
      const { data: customer } = await db.from("platform_chat_messages").select("customer_name,customer_email").eq("conversation_id", id).limit(1).maybeSingle();
      if (!customer) throw new Error("Conversation not found.");
      name = customer.customer_name; email = customer.customer_email;
    }
    const { error } = await db.from("platform_chat_messages").upsert({
      conversation_id: id, client_key: data.clientKey, customer_name: name, customer_email: email,
      sender: actor?.role === "admin" ? "agent" : "user", body: data.text, attachment: data.attachment ?? null,
    }, { onConflict: "conversation_id,client_key", ignoreDuplicates: true });
    if (error) throw new Error("Message not delivered. Please retry.");
    return { ok: true };
  });

export const markChatSeenFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ conversationId: z.string().min(1).max(300), ids: z.array(z.string().uuid()).min(1).max(500) }).parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    const id = chatConversation(actor, data.guestKey, data.conversationId);
    if (!id) throw new Error("Select a conversation.");
    const { error } = await db.from("platform_chat_messages")
      .update({ seen_at: new Date().toISOString() })
      .eq("conversation_id", id).eq("sender", incomingChatSender(actor?.role))
      .in("id", data.ids).is("seen_at", null).is("deleted_at", null);
    if (error) throw new Error("Message read status could not be saved.");
    return { ok: true };
  });

export const adminGetUnreadChatCountFn = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    if (actor?.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const { data: count, error } = await db.rpc("admin_get_unread_chat_count", {
      _token: data.token,
    });
    if (error || typeof count !== "number") {
      return { ok: false as const, error: "Could not load unread chat count." };
    }
    return { ok: true as const, count };
  });

export const adminMarkChatReadFn = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), userEmail: z.string().trim().min(1).max(254) }))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    if (actor?.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const { data: count, error } = await db.rpc("admin_mark_chat_read", {
      _token: data.token,
      _user_email: data.userEmail.toLowerCase().trim(),
    });
    if (error || typeof count !== "number") {
      return { ok: false as const, error: "Could not mark chat messages read." };
    }
    return { ok: true as const, count };
  });

export const editChatMessageFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ id: z.string().uuid(), text: z.string().trim().min(1).max(10000), originalText: z.string().max(10000) }).parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    requireChatAdministrator(actor, "edit");
    const { data: updated, error } = await db.from("platform_chat_messages")
      .update({ body: data.text }).eq("id", data.id).eq("body", data.originalText).is("deleted_at", null).select("id").maybeSingle();
    if (error) throw new Error("Message could not be updated.");
    if (!updated) throw new Error("This message has changed or was deleted. Reopen it to edit the latest version.");
    return { ok: true };
  });

export const deleteChatMessageFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await chatAccess(data.token);
    requireChatAdministrator(actor);
    const { error } = await db.from("platform_chat_messages").update({ deleted_at: new Date().toISOString(), deleted_by: actor?.email })
      .eq("id", data.id).is("deleted_at", null);
    if (error) throw new Error("Message could not be deleted.");
    return { ok: true };
  });