import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { chatActions, readFileAsAttachment, useChatRead, useChatStore, type ChatAttachment } from "@/lib/chat-store";
import { unreadChatCount } from "@/lib/chat-policy";
import { ChatReadReceipt } from "@/components/ChatReadReceipt";
import { Button } from "@/components/ui/button";
import { ChatAttachmentView } from "@/components/ChatAttachmentView";
import { markAdminChatRead } from "@/lib/admin-chat-unread";
import { ChatComposer } from "@/components/ChatComposer";
import { ChatText } from "@/components/ChatText";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MessagesSquare, Paperclip, Pencil, Send, Settings, Trash2 } from "lucide-react";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export const Route = createFileRoute("/admin/live-chat")({
  head: () => ({ meta: [
    {"title": "Live Chat \u2014 Quantyra Admin"},
    {"name": "description", "content": "Live Chat for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Live Chat \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Live Chat for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: LiveChatPage,
});

function LiveChatPage() {
  const chat = useChatStore();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendLock = useRef(false);
  const [msg, setMsg] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ChatAttachment | null>(null);
  const [fileError, setFileError] = useState("");
  const [editing, setEditing] = useState<{ id: string; originalText: string } | null>(null);
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);
  const editLock = useRef(false);
  const [editError, setEditError] = useState("");

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editText.trim() || editLock.current) return;
    editLock.current = true; setSaving(true); setEditError("");
    try {
      await chatActions.editMessage(editing.id, editText, editing.originalText);
      setEditing(null);
    } catch (error) { setEditError(error instanceof Error ? error.message : "Message could not be updated."); }
    finally { editLock.current = false; setSaving(false); }
  }

  const conversations = Object.values(chat.conversations).sort((a, b) => b.updatedAt - a.updatedAt);
  const active = activeId ? chat.conversations[activeId] : conversations[0];
  const activeKey = active?.id ?? null;
  useChatRead(active, "admin", true);

  useEffect(() => {
    if (active?.email) void markAdminChatRead(active.email);
  }, [active?.email]);

  useEffect(() => {
    if (!activeId && conversations[0]) setActiveId(conversations[0].id);
  }, [activeId, conversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [active?.messages.length, activeKey]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sendLock.current || (!msg.trim() && !pending) || !active) return;
    sendLock.current = true; setSending(true);
    try {
      await chatActions.sendAgentMessage(active.id, msg, pending ?? undefined);
      setMsg(""); setPending(null); setFileError("");
    } catch (error) { setFileError(error instanceof Error ? error.message : "Message not delivered. Please retry."); }
    finally { sendLock.current = false; setSending(false); }
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setPending(await readFileAsAttachment(file));
      setFileError("");
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "Could not attach that file.");
    }
  }

  return (
    <div className="space-y-6 max-w-7xl">
      <div>
        <h1 className="text-2xl font-bold">Live Chat</h1>
        <p className="text-muted-foreground text-sm">Reply to users in real time and configure the widget.</p>
      </div>

      {(chat.error || fileError) && <div role="alert" className="text-sm text-destructive">{fileError || chat.error}</div>}
      <div className="admin-chat-workspace grid grid-cols-[minmax(0,1fr)] grid-rows-[160px_minmax(0,1fr)] lg:grid-rows-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 h-[680px] lg:h-[520px]">
        <aside className="rounded-lg bg-card border border-border overflow-y-auto">
          <div className="p-4 border-b border-border font-semibold flex items-center gap-2">
            <MessagesSquare className="size-4 text-primary" /> Conversations
            <span className="ml-auto text-xs text-muted-foreground">{conversations.length}</span>
          </div>
          {conversations.length === 0 && (
            <div className="p-4 text-sm text-muted-foreground">No conversations yet.</div>
          )}
          {conversations.map(c => {
            const last = c.messages[c.messages.length - 1];
            return (
              <Button variant="ghost" key={c.id} onClick={() => { setActiveId(c.id); void markAdminChatRead(c.email); }}
                className={`block h-auto rounded-none w-full whitespace-normal text-left p-4 border-b border-border hover:bg-muted/50 ${activeKey === c.id ? "bg-muted/60" : ""}`}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
                  <div className="font-medium text-sm min-w-0 break-words">{c.name}</div>
                  {unreadChatCount(c.messages, "admin") > 0 && <span aria-label={`${unreadChatCount(c.messages, "admin")} unread messages`} className="ml-2 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">{unreadChatCount(c.messages, "admin")}</span>}
                  <div className="text-[10px] text-muted-foreground">{new Date(c.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <div className="text-xs text-muted-foreground truncate mt-0.5">{last ? last.text : "(no messages)"}</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">{c.email}</div>
              </Button>
            );
          })}
        </aside>
        <div className="rounded-lg bg-card border border-border flex flex-col min-h-0 min-w-0">
          <div className="admin-chat-header p-4 border-b border-border font-semibold [overflow-wrap:anywhere]">
            {active ? `${active.name} — ${active.email || "guest"}` : "Select a conversation"}
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {active?.messages.map(m => (
              <div key={m.id} className={`flex items-start gap-1 ${m.from === "agent" ? "justify-end" : "justify-start"}`}>
                <div className={`admin-chat-bubble max-w-[75%] rounded-2xl px-4 py-2 text-sm ${m.from === "agent" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  {m.attachment && (
                    <div className={m.text ? "mb-1" : ""}>
                      <ChatAttachmentView attachment={m.attachment} tone={m.from === "agent" ? "dark" : "light"} />
                    </div>
                  )}
                  <ChatText text={m.text} />
                  {m.from === "agent" && <ChatReadReceipt seenAt={m.seenAt} />}
                </div>
                <div className="flex shrink-0 flex-col">
                <Button variant="ghost" size="icon" className="size-8" aria-label="Edit message" title="Edit message" onClick={() => { setEditing({ id: m.id, originalText: m.text }); setEditText(m.text); setEditError(""); }}><Pencil className="size-4" /></Button>
                <Button variant="ghost" size="icon" className="size-8" aria-label="Delete message" title="Delete message" onClick={async () => {
                  if (!window.confirm("Delete this message for both parties?")) return;
                  try { await chatActions.deleteMessage(m.id); } catch (error) { setFileError(error instanceof Error ? error.message : "Could not delete message."); }
                }}><Trash2 className="size-4 text-destructive" /></Button>
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {(pending || fileError) && (
            <div className="px-3 py-2 border-t border-border text-xs flex items-center gap-2">
              {pending ? (
                <>
                  {pending.type.startsWith("image/") && <ImageWithFallback src={pending.url} alt="" className="size-8 rounded object-cover" fallback={<span className="size-8 rounded bg-primary/10" />} />}
                  <span className="truncate">{pending.name}</span>
                  <button type="button" onClick={() => setPending(null)} className="ml-auto text-muted-foreground hover:text-foreground">Remove</button>
                </>
              ) : (
                <span className="text-destructive">{fileError}</span>
              )}
            </div>
          )}
          <form onSubmit={send} className="admin-chat-composer p-3 border-t border-border flex items-end gap-2">
            <ChatComposer value={msg} onChange={setMsg} placeholder="Type a reply…" disabled={!active || sending} />
            <input ref={fileRef} type="file" accept="image/*,application/pdf" onChange={pickFile} className="hidden" />
            <Button variant="outline" type="button" disabled={!active} onClick={() => fileRef.current?.click()} aria-label="Attach file" size="icon"><Paperclip className="size-4" /></Button>
            <Button size="icon" aria-label={sending ? "Sending…" : "Send"} disabled={!active || sending || (!msg.trim() && !pending)} className="shrink-0"><Send className="size-4" /></Button>
          </form>
        </div>
      </div>

      <Dialog open={Boolean(editing)} onOpenChange={open => { if (!open && !saving) setEditing(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Edit message</DialogTitle></DialogHeader>
          <form onSubmit={saveEdit} className="space-y-4">
            <ChatComposer value={editText} onChange={setEditText} disabled={saving} placeholder="Edit message text" />
            {editError && <p role="alert" className="text-sm text-destructive">{editError}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(null)}>Cancel</Button><Button disabled={saving || !editText.trim()}>{saving ? "Saving…" : "Save changes"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <Link to="/admin/settings/live-chat" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
        <Settings className="size-4" /> Widget settings
      </Link>
    </div>
  );
}
