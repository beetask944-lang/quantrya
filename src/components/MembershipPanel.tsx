import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, BadgePercent, Check, ChevronDown, Crown, Gem, Gift, Headphones, LineChart, Lock, Percent, ShieldCheck, Sparkles, Star, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MEMBERSHIP_LEVELS, membershipLevelFor, nextMembershipLevel, formatUsd, useApprovedDeposits, type MembershipLevel } from "@/lib/membership";
import mountainImg from "@/assets/membership-mountain.jpg";
import { useMembershipLevels } from "@/lib/membership-content-query";
import { ImageWithFallback } from "@/components/ImageWithFallback";

const LEVEL_ICONS = [Star, Star, Crown, Crown, Gem];

function LevelIcon({ level, size = "size-7" }: { level: MembershipLevel; size?: string }) {
  const idx = MEMBERSHIP_LEVELS.findIndex(l => l.id === level.id);
  const Icon = LEVEL_ICONS[idx] ?? Star;
  return (
    <span className={`grid ${size} place-items-center rounded-full border-2 bg-card`} style={{ borderColor: level.accent, color: level.accent }}>
      <Icon className="size-1/2" fill="currentColor" strokeWidth={1.5} />
    </span>
  );
}

/** Compact pill showing the user's current membership level, e.g. for the overview header. */
export function MembershipBadge({ email, onClick }: { email: string; onClick?: () => void }) {
  const approved = useApprovedDeposits(email);
  const levels = useMembershipLevels();
  const baseLevel = membershipLevelFor(approved);
  const level = levels.find(item => item.id === baseLevel.id) ?? baseLevel;
  return (
    <button
      onClick={onClick}
      title={`${level.name} membership — view levels`}
      className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold transition-opacity hover:opacity-80"
      style={{ borderColor: `${level.accent}66`, color: level.accent, background: `${level.accent}0f` }}
    >
      <LevelIcon level={level} size="size-5" />
      {level.name}
      <span className="font-semibold opacity-70">{level.dailyReturn}% daily</span>
    </button>
  );
}

function TierCard({ level, approved, onDeposit }: { level: MembershipLevel; approved: number; onDeposit: () => void }) {
  const current = membershipLevelFor(approved);
  const unlocked = approved >= level.threshold;
  const isCurrent = current.id === level.id;
  const next = nextMembershipLevel(approved);
  const isNext = next?.id === level.id;
  const remaining = Math.max(0, level.threshold - approved);

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm ${isCurrent ? "ring-2" : ""}`}
      style={{ borderColor: isCurrent || isNext ? level.accent : undefined, ["--tw-ring-color" as any]: isCurrent ? level.accent : undefined }}
    >
      <div className="relative h-24">
        <ImageWithFallback src={mountainImg} alt="" aria-hidden="true" loading="lazy" width={1248} height={528} className="absolute inset-0 h-full w-full object-cover" fallback={<span className="absolute inset-0 bg-gradient-to-br from-primary/30 to-muted" />} />
        <div className="absolute inset-0" style={{ background: `linear-gradient(180deg, ${level.accent}22 0%, transparent 70%)` }} />
        {level.popular && !isCurrent && !isNext && (
          <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white" style={{ background: level.accent }}>
            Most popular
          </span>
        )}
        {(isCurrent || isNext) && (
          <span
            className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
            style={{ background: isCurrent ? "#16a34a" : level.accent }}
          >
            {isCurrent ? "Current" : "Next level"}
          </span>
        )}
        <div className="absolute inset-x-0 -bottom-5 flex justify-center"><LevelIcon level={level} size="size-11" /></div>
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5 pt-8 text-center">
        <h3 className="text-lg font-bold" style={{ color: level.accent }}>{level.name}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{level.tagline}</p>
        <p className="mt-3 text-4xl font-extrabold tabular-nums" style={{ color: level.accent }}>{level.dailyReturn}%</p>
        <p className="text-[11px] font-semibold text-muted-foreground">Daily returns</p>
        <span className="mx-auto mt-3 rounded-full border px-3 py-1 text-[11px] font-semibold" style={{ borderColor: `${level.accent}55`, color: level.accent, background: `${level.accent}0d` }}>
          {level.feeBadge}
        </span>

        <ul className="mt-4 space-y-2 text-left">
          {level.benefits.map(b => (
            <li key={b} className="flex items-start gap-2 text-xs">
              <Check className="mt-0.5 size-3.5 shrink-0" style={{ color: level.accent }} />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-5">
          <p className="text-2xl font-extrabold">{formatUsd(level.threshold)}</p>
          <p className="text-[11px] text-muted-foreground">{level.threshold === 0 ? "Free · every account" : "in total deposits"}</p>
          {isCurrent ? (
            <Button disabled variant="outline" className="mt-3 w-full">Current level</Button>
          ) : unlocked ? (
            <Button disabled variant="outline" className="mt-3 w-full border-green-600/40 text-green-700 dark:text-green-400">
              <Check className="size-4" /> Unlocked
            </Button>
          ) : (
            <Button onClick={onDeposit} className="mt-3 h-auto w-full whitespace-normal px-2 py-2.5 text-center text-xs leading-tight text-white" style={{ background: level.accent }}>
              Deposit {formatUsd(remaining)} to unlock
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

export function MembershipPanel({ email, onBack, onDeposit }: { email: string; onBack: () => void; onDeposit: () => void }) {
  const approved = useApprovedDeposits(email);
  const levels = useMembershipLevels();
  const baseCurrent = membershipLevelFor(approved);
  const baseNext = nextMembershipLevel(approved);
  const current = levels.find(item => item.id === baseCurrent.id) ?? baseCurrent;
  const next = levels.find(item => item.id === baseNext?.id) ?? null;
  const [upgradeId, setUpgradeId] = useState("");
  const [compareOpen, setCompareOpen] = useState(false);

  const progress = useMemo(() => {
    if (!next) return 100;
    const span = next.threshold - current.threshold;
    return Math.min(100, Math.max(0, ((approved - current.threshold) / span) * 100));
  }, [approved, current, next]);

  const upgradeLevel = levels.find(l => l.id === upgradeId) ?? next;
  const upgradeRemaining = upgradeLevel ? Math.max(0, upgradeLevel.threshold - approved) : 0;

  const perks = [
    { icon: Percent, title: "Lower fees", desc: "Up to 60% off trading fees" },
    { icon: Zap, title: "Faster withdrawals", desc: "Down to same day" },
    { icon: Sparkles, title: "More AI insights", desc: "Up to 100 a day" },
    { icon: Headphones, title: "Priority support", desc: "Personal account manager" },
  ];
  const benefitTiles = [
    { icon: LineChart, title: "Higher AI bot limits", desc: "Trade larger amounts" },
    { icon: Gift, title: "Exclusive extras", desc: "Briefings, reviews & early access" },
    { icon: BadgePercent, title: "Advanced tools", desc: "Pro charts & alerts" },
    { icon: ShieldCheck, title: "Personal support", desc: "Dedicated account manager" },
  ];
  const compareRows: { label: string; key: keyof MembershipLevel["compare"] }[] = [
    { label: "Trading fees", key: "fees" },
    { label: "Withdrawal speed", key: "withdrawals" },
    { label: "AI insights", key: "aiInsights" },
    { label: "AI bot limit", key: "aiBot" },
    { label: "Support", key: "support" },
    { label: "Extras", key: "extras" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label="Go back" className="grid size-9 place-items-center rounded-lg bg-muted text-foreground">
          <ArrowLeft className="size-5" />
        </button>
        <h2 className="text-lg font-bold">Membership Levels</h2>
      </div>

      {/* Header */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
          <div className="flex flex-1 items-start gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-amber-600 text-white shadow-md">
              <Crown className="size-7" fill="currentColor" strokeWidth={1} />
            </span>
            <div>
              <h1 className="text-2xl font-extrabold text-primary">Membership Levels</h1>
              <p className="text-sm font-semibold">Grow your account. Unlock more possibilities.</p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Your level rises automatically as your approved deposits grow — no monthly fee. Each level unlocks lower fees, faster withdrawals and more support.
              </p>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-3">
            {perks.map(p => (
              <div key={p.title} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border text-primary"><p.icon className="size-4" /></span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-bold">{p.title}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{p.desc}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Your level + progress */}
        <div className="mt-5 rounded-xl border border-border p-4">
          <div className="flex flex-wrap items-center gap-3">
            <LevelIcon level={current} size="size-10" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Your level</p>
              <p className="text-base font-extrabold" style={{ color: current.accent }}>{current.name}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Total approved deposits <span className="font-bold text-foreground">{formatUsd(approved)}</span>
            </p>
            {next && (
              <p className="text-xs font-semibold" style={{ color: next.accent }}>
                {formatUsd(next.threshold - approved)} more to reach {next.name}
              </p>
            )}
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, background: next ? next.accent : current.accent }} />
          </div>
        </div>
      </section>

      {/* Tier cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {levels.map(level => (
          <TierCard key={level.id} level={level} approved={approved} onDeposit={onDeposit} />
        ))}
      </section>

      {/* Upgrade + benefits */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-base font-bold"><Crown className="size-5 text-primary" /> Upgrade your membership</h3>
          <p className="mt-1 text-xs text-muted-foreground">Pick a level, then deposit the difference. It unlocks as soon as your deposit is approved.</p>
          <label className="mt-4 block text-xs font-semibold" htmlFor="membership-upgrade-level">Choose a level</label>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row">
            <select
              id="membership-upgrade-level"
              value={upgradeLevel?.id ?? ""}
              onChange={e => setUpgradeId(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              {levels.filter(l => l.threshold > approved).map(l => (
                <option key={l.id} value={l.id}>{l.name} — {formatUsd(l.threshold)} total deposits</option>
              ))}
            </select>
            {upgradeLevel && (
              <Button onClick={onDeposit} className="shrink-0 bg-primary text-primary-foreground">
                Deposit {formatUsd(upgradeRemaining)} <ArrowRight className="size-4" />
              </Button>
            )}
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1"><Lock className="size-3" /> Secure deposits</span>
            <span>·</span><span>Unlocks on approval</span>
            <span>·</span><span>No monthly fee</span>
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-base font-bold"><Gift className="size-5 text-primary" /> Membership benefits</h3>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {benefitTiles.map(b => (
              <div key={b.title} className="rounded-xl border border-border p-4 text-center">
                <span className="mx-auto grid size-10 place-items-center rounded-full border border-border text-primary"><b.icon className="size-4" /></span>
                <p className="mt-2 text-xs font-bold">{b.title}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{b.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Compare all benefits */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <button onClick={() => setCompareOpen(v => !v)} className="flex w-full items-center justify-between p-4 text-left text-sm font-bold">
          Compare all benefits
          <ChevronDown className={`size-4 transition-transform ${compareOpen ? "rotate-180" : ""}`} />
        </button>
        {compareOpen && (
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="p-3 font-semibold text-muted-foreground">Benefit</th>
                  {levels.map(l => (
                    <th key={l.id} className="p-3 font-bold" style={{ color: l.accent }}>{l.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border">
                  <td className="p-3 font-semibold">Total deposits</td>
                  {levels.map(l => <td key={l.id} className="p-3 font-bold">{formatUsd(l.threshold)}</td>)}
                </tr>
                {compareRows.map(row => (
                  <tr key={row.key} className="border-b border-border last:border-0">
                    <td className="p-3 font-semibold">{row.label}</td>
                    {levels.map(l => <td key={l.id} className="p-3 text-muted-foreground">{l.compare[row.key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
