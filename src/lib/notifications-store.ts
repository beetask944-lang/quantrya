// Demo notification centre backed by localStorage. Admin publishes, users read.
import { useEffect, useState } from "react";

export type NoticeKind = "news" | "announcement" | "promotion" | "maintenance" | "alert";

export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  at: number;
  pinned?: boolean;
};

export const NOTICE_LABEL: Record<NoticeKind, string> = {
  news: "Market News",
  announcement: "Announcement",
  promotion: "Promotion",
  maintenance: "Maintenance",
  alert: "Alert",
};

const K = "quantyra_notices_v1";
const READ_K = "quantyra_notices_read_v1";

type Store = { notices: Notice[] };

function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

function seedStore(): Store {
  const now = Date.now();
  const notices: Notice[] = [
    {
      id: uid(), kind: "announcement", at: now - 15 * 60_000, pinned: true,
      title: "Welcome to the Quantyra notification centre",
      body: "All platform news, product updates and announcements from the Quantyra team will appear here. Check back regularly so you never miss an update.",
    },
    {
      id: uid(), kind: "news", at: now - 3 * 3_600_000,
      title: "Bitcoin holds above $64,000 as volatility cools",
      body: "BTC/USDT is consolidating near $64,250 after a 2.1% daily gain. Traders on short-duration contracts are seeing steady payouts across crypto pairs.",
    },
    {
      id: uid(), kind: "promotion", at: now - 26 * 3_600_000,
      title: "Higher payouts on $5,000+ contracts",
      body: "Contracts funded from $5,000 now earn a 30% return, and $10,000 and above earns 40%. Open a position from the Trade page to lock in the tier.",
    },
    {
      id: uid(), kind: "maintenance", at: now - 3 * 86_400_000,
      title: "Scheduled maintenance completed",
      body: "Withdrawal processing was briefly paused for a platform upgrade. All pending withdrawals have been released and processing times are back to normal.",
    },
  ];
  return { notices };
}

let state: Store | null = null;
const listeners = new Set<() => void>();

function read(): Store {
  if (typeof window === "undefined") return seedStore();
  try {
    const raw = localStorage.getItem(K);
    if (!raw) { const s = seedStore(); localStorage.setItem(K, JSON.stringify(s)); return s; }
    const parsed = JSON.parse(raw) as Store;
    if (!Array.isArray(parsed.notices)) return seedStore();
    return { notices: parsed.notices };
  } catch { return seedStore(); }
}
function get(): Store { if (!state) state = read(); return state; }
function set(updater: (s: Store) => Store) {
  state = updater(get());
  if (typeof window !== "undefined") localStorage.setItem(K, JSON.stringify(state));
  listeners.forEach(l => l());
}

function readIds(): string[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(READ_K) ?? "[]") as string[]; } catch { return []; }
}
function writeIds(ids: string[]) {
  if (typeof window !== "undefined") localStorage.setItem(READ_K, JSON.stringify(ids));
  listeners.forEach(l => l());
}

export function useNotifications() {
  const [, force] = useState(0);
  const [readIdsState, setReadIds] = useState<string[]>([]);
  useEffect(() => {
    const l = () => { setReadIds(readIds()); force(x => x + 1); };
    listeners.add(l);
    l();
    return () => { listeners.delete(l); };
  }, []);
  const notices = [...get().notices].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.at - a.at);
  const unread = notices.filter(n => !readIdsState.includes(n.id)).length;
  return { notices, readIds: readIdsState, unread };
}

export const noticeActions = {
  add(input: { kind: NoticeKind; title: string; body: string; pinned?: boolean }) {
    set(s => ({ notices: [{ id: uid(), at: Date.now(), ...input }, ...s.notices] }));
  },
  remove(id: string) { set(s => ({ notices: s.notices.filter(n => n.id !== id) })); },
  togglePin(id: string) {
    set(s => ({ notices: s.notices.map(n => (n.id === id ? { ...n, pinned: !n.pinned } : n)) }));
  },
  clear() { set(() => ({ notices: [] })); },
  reset() { set(() => seedStore()); },
  markRead(id: string) {
    const ids = readIds();
    if (!ids.includes(id)) writeIds([...ids, id]);
  },
  markAllRead() { writeIds(get().notices.map(n => n.id)); },
  markAllUnread() { writeIds([]); },
};

export function noticeTimeAgo(at: number) {
  const s = Math.max(1, Math.round((Date.now() - at) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)}d ago`;
}
