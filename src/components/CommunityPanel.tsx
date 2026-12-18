import { useMemo, useState } from "react";
import { CommunityAvatar } from "@/components/CommunityAvatar";
import { communityIdentity } from "@/lib/community-identity";
import { Button } from "@/components/ui/button";
import {
  useCommunityStore, useAutoFeed, timeAgo, topTraders,
  KIND_LABEL, type ActivityKind,
} from "@/lib/community-store";
import {
  Users, Radio, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, LineChart,
  Coins, Pickaxe, Gift, Trophy, TrendingUp,
} from "lucide-react";

const ICONS: Record<ActivityKind, typeof Users> = {
  trade_completed: CheckCircle2,
  trade_opened: LineChart,
  deposit: ArrowDownToLine,
  withdrawal: ArrowUpFromLine,
  staking: Coins,
  mining: Pickaxe,
  bonus: Gift,
};

const FILTERS: { id: "all" | ActivityKind; label: string }[] = [
  { id: "all", label: "All Activity" },
  { id: "trade_completed", label: "Trade Completed" },
  { id: "trade_opened", label: "Trades" },
  { id: "withdrawal", label: "Withdraw" },
  { id: "deposit", label: "Deposit" },
  { id: "staking", label: "Staking" },
  { id: "mining", label: "Mining" },
  { id: "bonus", label: "Bonus" },
];

function usd(n: number) {
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CommunityPanel() {
  useAutoFeed(7000);
  const { activities } = useCommunityStore();
  const [filter, setFilter] = useState<"all" | ActivityKind>("all");

  const shown = useMemo(
    () => activities.filter(a => filter === "all" || a.kind === filter).slice(0, 40),
    [activities, filter],
  );

  const today = activities.filter(a => Date.now() - a.at < 24 * 3600_000);
  const members = new Set(activities.map(a => a.trader)).size;
  const trades = today.filter(a => a.kind === "trade_completed").length;
  const profit = today.filter(a => a.kind === "trade_completed").reduce((s, a) => s + a.amount, 0);
  const withdrawn = today.filter(a => a.kind === "withdrawal").reduce((s, a) => s + a.amount, 0);
  const leaders = topTraders(activities);

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="size-10 grid place-items-center rounded-xl bg-primary/10 text-primary"><Users className="size-5" /></span>
          <div>
            <h2 className="font-bold text-lg leading-tight">Community</h2>
            <p className="text-xs text-muted-foreground">Live activity from traders around the world</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 text-primary px-3 py-1 text-[11px] font-semibold uppercase tracking-wide">
          <Radio className="size-3 animate-pulse" /> Live feed
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active traders" value={members.toString()} icon={<Users className="size-3.5" />} />
        <Stat label="Trades closed today" value={trades.toString()} icon={<CheckCircle2 className="size-3.5" />} />
        <Stat label="Profit earned today" value={usd(profit)} icon={<TrendingUp className="size-3.5" />} />
        <Stat label="Withdrawn today" value={usd(withdrawn)} icon={<ArrowUpFromLine className="size-3.5" />} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-wrap gap-2 pb-1">
            {FILTERS.map(f => (
              <Button variant="ghost" key={f.id} onClick={() => setFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === f.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-accent"}`}>
                {f.label}
              </Button>
            ))}
          </div>

          <div className="space-y-2">
            {shown.map(a => {
              const Icon = ICONS[a.kind];
              const positive = a.kind !== "withdrawal" && a.kind !== "trade_opened";
              return (
                <article key={a.id} className="rounded-2xl bg-card border border-border p-4 flex items-start gap-3">
                  <CommunityAvatar activity={a} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 font-semibold">{a.trader}{communityIdentity(a).country && <span className="text-xs font-normal text-muted-foreground"> · {communityIdentity(a).country?.name}</span>}</p>
                      <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-foreground/70 inline-flex items-center gap-1">
                        <Icon className="size-3" />{KIND_LABEL[a.kind]}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{a.detail}</p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground">{timeAgo(a.at)}</span>
                      <span className={`text-sm font-bold ${positive ? "text-primary" : "text-foreground/70"}`}>
                        {positive ? "+" : "-"}{usd(a.amount)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
            {shown.length === 0 && (
              <p className="rounded-2xl bg-card border border-border p-6 text-center text-sm text-muted-foreground">
                No activity of this type yet.
              </p>
            )}
          </div>
        </div>

        <aside className="rounded-2xl bg-card border border-border p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <Trophy className="size-4 text-primary" /> Top traders today
          </h3>
          <ol className="mt-3 space-y-3">
            {leaders.map((l, i) => (
              <li key={l.trader} className="flex items-center gap-3">
                <span className={`size-6 shrink-0 grid place-items-center rounded-full text-xs font-bold ${
                  i < 3 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{i + 1}</span>
                <CommunityAvatar activity={activities.find(a => a.trader === l.trader) ?? l} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.trader}</span>
                <span className="shrink-0 text-sm font-bold text-primary">{usd(l.profit)}</span>
              </li>
            ))}
            {leaders.length === 0 && <li className="text-sm text-muted-foreground">No results yet.</li>}
          </ol>
          <p className="mt-4 rounded-xl bg-accent/60 p-3 text-xs text-foreground/80">
            <strong>Community tip:</strong> close your contracts at maturity to climb the leaderboard and unlock higher payout tiers.
          </p>
        </aside>
      </div>
    </section>
  );
}

function Stat({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-card border border-border p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{icon}{label}</p>
      <p className="mt-1.5 text-xl font-extrabold tracking-tight">{value}</p>
    </div>
  );
}
