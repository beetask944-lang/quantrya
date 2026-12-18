import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { MessagesSquare, MessageCircle, ArrowUpRight, Send, X, Paperclip } from "lucide-react";
import { chatActions, chatGuestKey, readFileAsAttachment, useChatRead, useChatStore, type ChatAttachment } from "@/lib/chat-store";
import { unreadChatCount } from "@/lib/chat-policy";
import { ChatReadReceipt } from "@/components/ChatReadReceipt";
import { ChatAttachmentView } from "@/components/ChatAttachmentView";
import { ChatComposer } from "@/components/ChatComposer";
import { ChatText } from "@/components/ChatText";
import { getSession } from "@/lib/demo-auth";
import { SUPPORT_WHATSAPP_NUMBER, useAdminStore } from "@/lib/admin-store";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QuantyraMark } from "@/components/Logo";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { LegacyActivityArchive } from "@/components/LegacyActivityArchive";

const OPEN_EVENT = "quantyra:open-live-chat";


export function openLiveChat() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  }
}

function guestIdentity(): { id: string; name: string; email: string } {
  if (typeof window === "undefined") return { id: "guest", name: "Guest", email: "" };
  const gid = `guest:${chatGuestKey()}`;
  const name = localStorage.getItem("quantyra_guest_name") || "Guest";
  const email = localStorage.getItem("quantyra_guest_email") || "";
  return { id: gid, name, email };
}

export function LiveChatWidget() {
  const [hydrated, setHydrated] = useState(false);
  const [sending, setSending] = useState(false);
  const sendLock = useRef(false);
  const [open, setOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [text, setText] = useState("");
  const store = useChatStore();
  const pathname = useRouterState({ select: s => s.location.pathname });
  const session = typeof window !== "undefined" ? getSession() : null;
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ChatAttachment | null>(null);
  const [fileError, setFileError] = useState("");
  const { liveChat, settings } = useAdminStore();
  const whatsappNumber = settings.support.whatsappNumber || SUPPORT_WHATSAPP_NUMBER;
  // Widget shows only in the user panel (signed-in users) and on the
  // public landing/sign-in/sign-up pages (when enabled for landing).
  const isAdminArea = pathname.startsWith("/admin") || session?.role === "admin";
  const isUserPanel = !isAdminArea && session?.role === "user";
  const isPublicPage = !isAdminArea && (pathname === "/" || pathname === "/login" || pathname === "/register" || pathname.startsWith("/benefits"));
  const hidden = !liveChat.enabled || isAdminArea || (!isUserPanel && !(isPublicPage && liveChat.showOnLogin));

  const identity = session && session.role === "user"
    ? { id: session.email, name: session.name, email: session.email }
    : guestIdentity();

  const convo = store.conversations[identity.id];
  const messages = convo?.messages ?? [];
  const unread = unreadChatCount(messages, "user");
  useChatRead(convo, "user", hydrated && open && !hidden);

  useEffect(() => {
    setHydrated(true);
    const h = () => { setSupportOpen(false); setOpen(true); };
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  }, []);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, open]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sendLock.current || (!text.trim() && !pending)) return;
    sendLock.current = true; setSending(true);
    try {
      await chatActions.sendUserMessage(identity.id, identity.name, identity.email, text, pending ?? undefined);
      setText(""); setPending(null); setFileError("");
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

  if (!hydrated || hidden) return null;

  return (
    <>
      {!open && (
        <div className="fixed bottom-20 md:bottom-5 right-4 md:right-5 z-50">
          <Popover open={supportOpen} onOpenChange={setSupportOpen}>
            <PopoverTrigger asChild>
              <Button size="icon" aria-label="Open support" title="Support" className="relative size-14 rounded-full text-support-foreground bg-support-launcher shadow-lg hover:bg-support-launcher-hover flex items-center justify-center">
                <MessagesSquare className="size-6" />
                {unread > 0 && <span aria-label={`${unread} unread messages`} className="absolute -top-1 -right-1 flex min-w-5 h-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-bold text-destructive-foreground ring-2 ring-background">{unread}</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" sideOffset={12} aria-label="Support options" className="support-menu w-64 max-w-[calc(100vw-2rem)] p-2 text-support-text">
              <p className="px-3 py-2 text-sm font-semibold">Support</p>
              <Button variant="ghost" className="h-12 w-full justify-start rounded-md px-3 text-support-text" onClick={() => { setSupportOpen(false); setOpen(true); }}>
                <MessagesSquare />Live Chat
                {unread > 0 && <span className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs text-destructive-foreground">{unread}</span>}
              </Button>
              <Button asChild variant="ghost" className="h-12 w-full justify-start rounded-md px-3 text-support-text">
                <a href={`https://wa.me/${whatsappNumber.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" onClick={() => setSupportOpen(false)}>
                  <MessageCircle />WhatsApp<ArrowUpRight className="ml-auto" />
                </a>
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      )}

      {open && (
        <div className="support-chat fixed bottom-20 md:bottom-5 right-4 md:right-5 z-50 w-[min(340px,calc(100vw-2rem))] h-[480px] max-h-[80vh] rounded-md bg-card shadow-2xl flex flex-col overflow-hidden border border-border">
          {/* Header */}
          <div
            className="p-4 flex items-start justify-between bg-primary text-primary-foreground"
            
          >
            <div>
              <div className="flex items-center gap-2 font-extrabold text-[15px] tracking-wide text-primary-foreground">
                <QuantyraMark className="h-5 w-5 object-contain" />
                QUANTYRA CUSTOMER CARE
              </div>
              <div className="text-[12px] text-primary-foreground/80 mt-0.5">A hassle-free, seamless and secure investment</div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close" className="text-primary-foreground/80 hover:text-primary-foreground">
              <X className="size-5" />
            </button>
          </div>

          {!session && (!identity.name || identity.name === "Guest") && (
            <GuestForm onSaved={() => { chatActions.ensureConversation(); setText(t => t); setHydrated(true); }} />
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-card">
            {session?.role === "user" && <LegacyActivityArchive email={session.email} section="chat" />}
            {messages.map(m => (
              <div key={m.id} className={`flex ${m.from === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.from === "user" ? "text-primary-foreground bg-primary" : "bg-muted text-foreground"}`}
                  
                >
                  {m.attachment && (
                    <div className={m.text ? "mb-1" : ""}>
                      <ChatAttachmentView attachment={m.attachment} tone={m.from === "user" ? "dark" : "light"} />
                    </div>
                  )}
                  <ChatText text={m.text} />
                  {m.from === "user" && <ChatReadReceipt seenAt={m.seenAt} />}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {/* Powered by */}
          <div className="text-center text-[11px] text-muted-foreground py-1 bg-card">Powered by MetaTrader</div>

          {(store.error || fileError) && <div role="alert" className="px-3 py-2 text-xs text-destructive">{fileError || store.error}</div>}
          {(pending) && (
            <div className="px-3 py-2 border-t border-border bg-muted text-xs flex items-center gap-2">
              {pending ? (
                <>
                  {pending.type.startsWith("image/") && <ImageWithFallback src={pending.url} alt="" className="size-8 rounded object-cover" fallback={<span className="size-8 rounded bg-primary/10" />} />}
                  <span className="truncate text-foreground">{pending.name}</span>
                  <button type="button" onClick={() => setPending(null)} className="ml-auto text-muted-foreground hover:text-foreground">Remove</button>
                </>
              ) : (
                <span className="text-destructive">{fileError}</span>
              )}
            </div>
          )}

          {/* Composer */}
          <form onSubmit={send} className="px-3 py-2 border-t border-border flex items-end gap-1 bg-card">
            <ChatComposer value={text} onChange={setText} disabled={sending} placeholder="Type a message..." />
            <input ref={fileRef} type="file" accept="image/*,application/pdf" onChange={pickFile} className="hidden" />
            <Button type="button" variant="ghost" size="icon" disabled={sending} onClick={() => fileRef.current?.click()} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Attach">
              <Paperclip className="size-5" />
            </Button>
            <Button type="submit" disabled={sending || (!text.trim() && !pending)} variant="ghost" size="icon" aria-label="Send" className="p-1 text-muted-foreground hover:text-foreground">
              <Send className="size-5" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}

function GuestForm({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    localStorage.setItem("quantyra_guest_name", name.trim());
    localStorage.setItem("quantyra_guest_email", email.trim());
    onSaved();
  }
  return (
    <form onSubmit={save} className="p-4 space-y-2 border-b border-border bg-muted">
      <div className="text-xs font-medium text-foreground">Tell us who you are to start chatting</div>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm" />
      <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email (optional)" className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm" />
      <button className="w-full rounded-md py-2 text-sm font-semibold text-primary-foreground bg-primary" >Start chat</button>
    </form>
  );
}
