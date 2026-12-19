import { ArrowLeft, Check, Gem, Crown, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MEMBERSHIP_LEVELS, membershipLevelFor, nextMembershipLevel, formatUsd, useApprovedDeposits, type MembershipLevel } from "@/lib/membership";
import { useMembershipLevels } from "@/lib/membership-content-query";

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
  const levelNumber = MEMBERSHIP_LEVELS.findIndex(item => item.id === level.id) + 1;

  return (
    <article
      className={`membership-tier-card flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-sm ${isCurrent ? "ring-2 ring-green-600" : ""}`}
      style={{
        borderColor: isCurrent || isNext ? level.accent : undefined,
        ["--tier-accent" as string]: level.accent,
      }}
    >
      <div
        className="membership-tier-chart relative h-36 overflow-hidden"
        style={{ background: `linear-gradient(180deg, ${level.accent}18, ${level.accent}08), var(--card)` }}
      >
        <svg aria-hidden="true" viewBox="0 0 320 150" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs>
            <linearGradient id={`tier-fill-${level.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={level.accent} stopOpacity=".28" />
              <stop offset="100%" stopColor={level.accent} stopOpacity=".03" />
            </linearGradient>
          </defs>
          <path d="M0 103 C35 92 53 112 86 90 C120 66 148 92 178 66 C205 42 224 79 250 53 C271 34 290 45 320 18 L320 150 L0 150 Z" fill={`url(#tier-fill-${level.id})`} />
          <path d="M0 103 C35 92 53 112 86 90 C120 66 148 92 178 66 C205 42 224 79 250 53 C271 34 290 45 320 18" fill="none" stroke={level.accent} strokeOpacity=".42" strokeWidth="2" />
          <path d="M0 126 C48 111 75 122 112 104 C151 85 172 104 205 86 C246 63 270 76 320 50" fill="none" stroke={level.accent} strokeOpacity=".18" strokeWidth="1.5" />
          {[56, 88, 120].map(y => <line key={y} x1="0" y1={y} x2="320" y2={y} stroke={level.accent} strokeOpacity=".08" />)}
          {[48, 96, 144, 192, 240, 288].map(x => <line key={x} x1={x} y1="0" x2={x} y2="150" stroke={level.accent} strokeOpacity=".08" />)}
        </svg>
        {(isCurrent || isNext) && (
          <span
            className="absolute right-3 top-3 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-white"
            style={{ background: isCurrent ? "#16a34a" : level.accent }}
          >
            {isCurrent ? "Current" : "Next level"}
          </span>
        )}
        <div className="absolute inset-x-0 bottom-3 flex justify-center"><LevelIcon level={level} size="size-12" /></div>
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
        <h3 className="text-base font-bold">Level {levelNumber} · {level.name}</h3>
        <p className="mt-1 min-h-10 text-xs leading-5 text-muted-foreground">{level.tagline}</p>
        <p className="mt-3 text-4xl font-extrabold tabular-nums" style={{ color: level.accent }}>{level.dailyReturn}%</p>
        <p className="text-[11px] font-semibold text-muted-foreground">Daily returns</p>
        <span className="mt-3 w-fit rounded-full border px-3 py-1 text-[11px] font-semibold" style={{ borderColor: `${level.accent}55`, color: level.accent, background: `${level.accent}0d` }}>
          {level.feeBadge}
        </span>

        <ul className="mt-4 space-y-2">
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
            <Button disabled className="mt-3 w-full bg-green-600 text-white">Current Level</Button>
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
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label="Go back" className="grid size-9 place-items-center rounded-lg bg-muted text-foreground">
          <ArrowLeft className="size-5" />
        </button>
        <h2 className="text-lg font-bold">Membership Tiers</h2>
      </div>

      <section>
        <h1 className="text-3xl font-extrabold tracking-tight">Membership Tiers</h1>
        <p className="mt-2 max-w-4xl text-sm text-muted-foreground">
          Upgrade your account level to unlock higher daily returns and trading discounts based on your total deposits.
          <span className="ml-2 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            Total Approved Deposits: {formatUsd(approved)}
          </span>
        </p>
      </section>

      {/* Tier cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {levels.map(level => (
          <TierCard key={level.id} level={level} approved={approved} onDeposit={onDeposit} />
        ))}
      </section>

    </div>
  );
}
