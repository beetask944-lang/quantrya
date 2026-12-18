// Floating toasts: latest community activity + unseen admin notifications.
import { useEffect, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import { CommunityAvatar } from "@/components/CommunityAvatar";
import { communityIdentity } from "@/lib/community-identity";
import { useCommunityStore, useAutoFeed, timeAgo, KIND_LABEL, type CommunityActivity } from "@/lib/community-store";
import { useNotifications, NOTICE_LABEL, noticeTimeAgo, type Notice } from "@/lib/notifications-store";
import { Button } from "@/components/ui/button";

type Toast =
  | { id: string; type: "activity"; activity: CommunityActivity }
  | { id: string; type: "notice"; notice: Notice };

const LIFETIME = 8000;

export default function LiveToasts({ onOpenNotifications, onOpenCommunity }: { onOpenNotifications?: () => void; onOpenCommunity?: () => void }) {
  useAutoFeed(7000);
  const { activities } = useCommunityStore();
  const { notices, readIds } = useNotifications();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef<Set<string>>(new Set());
  const started = useRef(false);

  function show(t: Toast) {
    setToasts(prev => [t, ...prev].slice(0, 2));
    setTimeout(() => setToasts(prev => prev.filter(x => x.id !== t.id)), LIFETIME);
  }

  function viewAll(t: Toast) {
    if (t.type === "notice") onOpenNotifications?.();
    else onOpenCommunity?.();
    setToasts(prev => prev.filter(x => x.id !== t.id));
  }

  // Latest community activity
  useEffect(() => {
    const latest = activities[0];
    if (!latest) return;
    if (!started.current) {
      // On mount show the most recent activity once, ignore the rest of the backlog.
      started.current = true;
      activities.forEach(a => seen.current.add(a.id));
      show({ id: latest.id, type: "activity", activity: latest });
      return;
    }
    if (seen.current.has(latest.id)) return;
    seen.current.add(latest.id);
    show({ id: latest.id, type: "activity", activity: latest });
  }, [activities]);

  // Unseen notifications
  useEffect(() => {
    const unseen = notices.filter(n => !readIds.includes(n.id) && !seen.current.has(`n-${n.id}`));
    if (!unseen.length) return;
    const next = unseen[0];
    if (!next) return;
    seen.current.add(`n-${next.id}`);
    show({ id: `n-${next.id}`, type: "notice", notice: next });
  }, [notices, readIds]);

  if (!toasts.length) return null;

  return (
    <div className="dashboard-live-toasts fixed left-4 right-4 bottom-24 md:bottom-6 md:left-auto md:right-6 md:w-96 z-40 flex flex-col gap-2 max-w-md mx-auto md:mx-0">
      {toasts.map(t => (
        <div
          key={t.id}
          className="rounded-lg bg-card border border-border shadow-lg p-3 flex items-start gap-2 animate-in fade-in slide-in-from-bottom-2"
        >
          {t.type === "activity" ? (
            <>
              <CommunityAvatar activity={t.activity} />
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{KIND_LABEL[t.activity.kind]}</p>
                <p className="text-xs text-foreground/80 line-clamp-2">
                  <span className="font-semibold">{t.activity.trader}</span>{communityIdentity(t.activity).country && <> from {communityIdentity(t.activity).country?.name}</>} {t.activity.detail} · USD{" "}
                  {t.activity.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{timeAgo(t.activity.at)}</p>
              </div>
            </>
          ) : (
            <>
              <Bell className="size-6 text-primary shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold truncate">{NOTICE_LABEL[t.notice.kind]}: {t.notice.title}</span>
                <p className="text-xs text-foreground/80 line-clamp-1">{t.notice.body}</p>
                <span className="block text-xs text-muted-foreground mt-0.5">{noticeTimeAgo(t.notice.at)}</span>
              </span>
            </>
          )}
          <Button variant="link" className="h-6 p-0 text-xs"
            type="button"
            onClick={() => viewAll(t)}
          >
            View all
          </Button>
          <Button variant="ghost" size="icon" className="size-5 shrink-0 text-muted-foreground"
            aria-label="Dismiss"
            onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}
