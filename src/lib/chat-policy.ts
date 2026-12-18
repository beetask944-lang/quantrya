export type ChatActor = { email: string; role: string; name: string };

export function incomingChatSender(role?: string): "user" | "agent" {
  return role === "admin" ? "user" : "agent";
}

export function unreadChatCount(messages: { from: string; seenAt?: string | null }[], role?: string) {
  const incoming = incomingChatSender(role);
  return messages.filter(message => message.from === incoming && !message.seenAt).length;
}

export function chatConversation(actor: ChatActor | null, guestKey?: string, requested?: string) {
  if (actor?.role === "admin") return requested;
  if (actor) return actor.email.toLowerCase().trim();
  if (!guestKey || !/^[0-9a-f-]{36}$/i.test(guestKey)) throw new Error("Start a new chat to connect.");
  return `guest:${guestKey}`;
}

export function requireChatAdministrator(actor: ChatActor | null, action: "delete" | "edit" = "delete") {
  if (actor?.role !== "admin") throw new Error(`Only administrators can ${action} messages.`);
}