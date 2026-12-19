import { useState } from "react";
import { Bell, CheckCheck, Megaphone, Newspaper, Gift, Wrench, TriangleAlert, Pin } from "lucide-react";
import {
  useNotifications, noticeActions, noticeTimeAgo, NOTICE_LABEL, type NoticeKind,
} from "@/lib/notifications-store";
import { clientFriendlyText } from "@/lib/financial-amounts";

const ICONS: Record<NoticeKind, React.ReactNode> = {
  news: <Newspaper className="size-5" />,
  announcement: <Megaphone className="size-5" />,
  promotion: <Gift className="size-5" />,
  maintenance: <Wrench className="size-5" />,
  alert: <TriangleAlert className="size-5" />,
};

const FILTERS: ("all" | NoticeKind)[] = ["all", "news", "announcement", "promotion", "maintenance", "alert"];

export function NotificationsPanel() {
  const { notices, readIds, unread } = useNotifications();
  const [filter, setFilter] = useState<"all" | NoticeKind>("all");
  const [open, setOpen] = useState<string | null>(null);

  const shown = notices.filter(n => filter === "all" || n.kind === filter);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold flex items-center gap-2 truncate">
            <Bell className="size-5 text-primary shrink-0" /> Notifications
          </h2>
          <p className="text-xs text-muted-foreground">
            {unread > 0 ? `${unread} unread update${unread === 1 ? "" : "s"}` : "You're all caught up"}
          </p>
        </div>
        <button onClick={() => noticeActions.markAllRead()}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold">
          <CheckCheck className="size-4" /> Mark all read
        </button>
      </div>

      <div className="flex flex-wrap gap-2 pb-1 -mx-1 px-1">
        {FILTERS.map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
            {f === "all" ? "All" : NOTICE_LABEL[f]}
          </button>
        ))}
      </div>

      {shown.length === 0 && (
        <div className="rounded-2xl bg-card border border-border p-8 text-center text-sm text-muted-foreground">
          No notifications here yet.
        </div>
      )}

      <div className="space-y-3">
        {shown.map(n => {
          const isRead = readIds.includes(n.id);
          const isOpen = open === n.id;
          return (
            <button key={n.id}
              onClick={() => { setOpen(isOpen ? null : n.id); noticeActions.markRead(n.id); }}
              className="w-full text-left rounded-2xl bg-card border border-border p-4 flex gap-3 hover:bg-accent/40 transition-colors">
              <span className={`size-10 shrink-0 grid place-items-center rounded-xl ${isRead ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
                {ICONS[n.kind]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{NOTICE_LABEL[n.kind]}</span>
                  {n.pinned && <Pin className="size-3 text-muted-foreground" />}
                  {!isRead && <span className="size-2 rounded-full bg-destructive" />}
                </span>
                <span className={`block mt-0.5 ${isRead ? "font-semibold" : "font-bold"}`}>{clientFriendlyText(n.title)}</span>
                <span className={`block text-sm text-muted-foreground mt-1 ${isOpen ? "" : "line-clamp-2"}`}>{clientFriendlyText(n.body)}</span>
                <span className="block text-xs text-muted-foreground mt-2">{noticeTimeAgo(n.at)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
