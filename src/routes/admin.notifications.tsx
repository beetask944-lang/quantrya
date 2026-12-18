import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Trash2, RotateCcw, Pin } from "lucide-react";
import {
  useNotifications, noticeActions, noticeTimeAgo, NOTICE_LABEL, type NoticeKind,
} from "@/lib/notifications-store";

export const Route = createFileRoute("/admin/notifications")({
  head: () => ({ meta: [
    {"title": "Notifications \u2014 Quantyra Admin"},
    {"name": "description", "content": "Notifications for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Notifications \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Notifications for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: NotificationsAdmin,
});

const KINDS = Object.keys(NOTICE_LABEL) as NoticeKind[];

function NotificationsAdmin() {
  const { notices } = useNotifications();
  const [kind, setKind] = useState<NoticeKind>("announcement");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [filter, setFilter] = useState<"all" | NoticeKind>("all");

  const shown = notices.filter(n => filter === "all" || n.kind === filter);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    noticeActions.add({ kind, title: title.trim(), body: body.trim(), pinned });
    setTitle(""); setBody(""); setPinned(false);
  }

  return (
    <div className="space-y-4 max-w-7xl">
      <div>
        <h1 className="text-2xl font-bold">Notifications</h1>
        <p className="text-muted-foreground text-sm">Publish news, announcements and alerts to every user's notification page.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <form onSubmit={submit} className="rounded-xl bg-card border border-border p-4 space-y-3">
          <h2 className="font-semibold">New notification</h2>
          <label className="block text-sm font-medium space-y-1">
            <span>Type</span>
            <select value={kind} onChange={e => setKind(e.target.value as NoticeKind)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal">
              {KINDS.map(k => <option key={k} value={k}>{NOTICE_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium space-y-1">
            <span>Title</span>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Platform update"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal" />
          </label>
          <label className="block text-sm font-medium space-y-1">
            <span>Message</span>
            <textarea value={body} onChange={e => setBody(e.target.value)} rows={5} placeholder="Write the announcement users will read…"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-normal" />
          </label>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />
            Pin to top of the feed
          </label>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground px-3 py-2 text-sm font-semibold">
            <Plus className="size-4" /> Publish notification
          </button>
          <div className="pt-3 border-t border-border flex gap-2">
            <button type="button" onClick={() => noticeActions.reset()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-semibold">
              <RotateCcw className="size-4" /> Reset
            </button>
            <button type="button" onClick={() => noticeActions.clear()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-semibold text-destructive">
              <Trash2 className="size-4" /> Clear all
            </button>
          </div>
        </form>

        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-wrap gap-2 pb-1">
            {(["all", ...KINDS] as ("all" | NoticeKind)[]).map(f => (
              <button key={f} onClick={() => setFilter(f)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${filter === f ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                {f === "all" ? "All" : NOTICE_LABEL[f]}
              </button>
            ))}
          </div>

          {shown.length === 0 && (
            <div className="rounded-xl bg-card border border-border p-8 text-center text-sm text-muted-foreground">No notifications published.</div>
          )}

          {shown.map(n => (
            <div key={n.id} className="rounded-xl bg-card border border-border p-4 flex gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{NOTICE_LABEL[n.kind]}</span>
                  <span className="text-xs text-muted-foreground">{noticeTimeAgo(n.at)}</span>
                  {n.pinned && <Pin className="size-3 text-muted-foreground" />}
                </div>
                <p className="font-semibold mt-0.5">{n.title}</p>
                <p className="text-sm text-muted-foreground mt-1">{n.body}</p>
              </div>
              <div className="flex flex-col gap-2 shrink-0">
                <button onClick={() => noticeActions.togglePin(n.id)} aria-label="Pin"
                  className={`size-8 grid place-items-center rounded-md border border-border ${n.pinned ? "text-primary" : "text-muted-foreground"}`}>
                  <Pin className="size-4" />
                </button>
                <button onClick={() => noticeActions.remove(n.id)} aria-label="Delete"
                  className="size-8 grid place-items-center rounded-md border border-border text-destructive">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
