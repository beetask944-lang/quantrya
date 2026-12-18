import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Play, Square, Activity, Target, Zap, CalendarClock, Check } from "lucide-react";
import { useAdminStore } from "@/lib/admin-store";
import {
  INSTRUMENTS, MIN_TRADE, useLiveMarkets, profitRate, loadPositions,
  accruedProfit, isMatured, STAKE_PLANS, MINING_COINS, loadStakes, saveStakes, loadMiners, saveMiners,
  titleForPower, type Position, type AssetClass, type Stake, type Miner,
} from "@/lib/markets";
import { actOnInvestment } from "@/lib/investments.functions";
import { getCloudToken, getSession } from "@/lib/demo-auth";
import { useServerFn } from "@tanstack/react-start";
import { refreshBalance } from "@/lib/wallet-store";
import { notifyFinancialChange } from "@/lib/financial-live";
import { hasSufficientFunds } from "@/lib/funds-policy";

// ---- Bot sessions (demo, localStorage) ----
export type BotSession = {
  id: number;
  amount: number;       // total USD allocated to the bot
  remaining: number;    // not yet deployed into trades
  startedAt: string;
  active: boolean;
  /** Markets the user picked for this session. */
  markets?: BotMarket[];
  /** Duration id for market trades. */
  durationId?: string;
  /** Duration id for staking & mining contracts. */
  earnDurationId?: string;
};

const BK = "quantyra_ai_bot_v1";

export function loadBotSession(): BotSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${BK}:${getSession()?.email ?? "signed-out"}`);
    return raw ? (JSON.parse(raw) as BotSession) : null;
  } catch { return null; }
}
export function saveBotSession(s: BotSession | null) {
  if (typeof window === "undefined") return;
  if (s) localStorage.setItem(`${BK}:${getSession()?.email ?? "signed-out"}`, JSON.stringify(s));
  else localStorage.removeItem(`${BK}:${getSession()?.email ?? "signed-out"}`);
}

export type BotMarket = AssetClass | "staking" | "mining";

const TRADEABLE: AssetClass[] = ["forex", "crypto", "commodities", "stocks"];
const MARKET_OPTIONS: { id: BotMarket; label: string }[] = [
  { id: "forex", label: "Forex" },
  { id: "crypto", label: "Crypto" },
  { id: "commodities", label: "Commodities" },
  { id: "stocks", label: "Stocks" },
  { id: "staking", label: "Staking" },
  { id: "mining", label: "Mining" },
];
const STRATEGY_LABEL = { conservative: "Conservative", balanced: "Balanced", aggressive: "Aggressive" } as const;
const TICK_MS = 12_000; // bot evaluates the market every 12s

export function AiBotPanel({ balance, onSpend, initialMarket }: { balance: number; onSpend: (cost: number) => void; initialMarket?: BotMarket }) {
  const submit = useServerFn(actOnInvestment);
  const markets = useLiveMarkets();
  const submitting = useRef(false);
  const store = useAdminStore();
  const cfg = store.trading.aiBot;
  const [session, setSession] = useState<BotSession | null>(() => loadBotSession());
  const [amount, setAmount] = useState("250");
  const [msg, setMsg] = useState<string | null>(null);
  const [, tick] = useState(0);

  // Markets the admin allows this bot to touch.
  const allowed = useMemo<BotMarket[]>(() => {
    const set = cfg.segments as string[];
    const list = MARKET_OPTIONS.map(m => m.id).filter(id => set.includes(id));
    return list.length ? list : MARKET_OPTIONS.map(m => m.id);
  }, [cfg.segments]);

  const [picked, setPicked] = useState<BotMarket[]>(() => initialMarket && allowed.includes(initialMarket) ? [initialMarket] : allowed);
  // Keep picks inside what the admin allows.
  useEffect(() => {
    setPicked(prev => {
      const next = prev.filter(p => allowed.includes(p));
      return next.length ? next : allowed;
    });
  }, [allowed]);

  const botTrades = useMemo(
    () => loadPositions().filter(p => p.source === "ai-bot"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, tick],
  );

  const activeMarkets = (session?.markets?.length ? session.markets : picked).filter(m => allowed.includes(m));

  // Allowed instruments from the markets picked for this session.
  const pool = useMemo(() => {
    const classes = activeMarkets.filter(s => TRADEABLE.includes(s as AssetClass)) as AssetClass[];
    return markets.filter(i => classes.includes(i.cls) && !i.catalogHidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMarkets.join(","), markets]);

  const wantsStaking = activeMarkets.includes("staking");
  const wantsMining = activeMarkets.includes("mining");

  // Bot engine: periodically deploy the session allocation.
  useEffect(() => {
    if (!session?.active || !cfg.enabled) return;
    if (pool.length === 0 && !wantsStaking && !wantsMining) return;
    const id = setInterval(async () => {
      if (submitting.current) return;
      const cur = loadBotSession();
      if (!cur?.active) return;
      const perTrade = Math.min(cur.remaining, balance, cfg.maxTradeAmount, Math.max(MIN_TRADE, cur.amount / Math.max(1, cfg.tradesPerDay)));
      if (perTrade < MIN_TRADE) return;
      const amt = Math.floor(perTrade * 100) / 100;
      const lanes: BotMarket[] = [...(pool.length ? (cur.markets ?? []).filter(m => TRADEABLE.includes(m as AssetClass)) : []), ...(wantsStaking ? ["staking" as const] : []), ...(wantsMining ? ["mining" as const] : [])];
      const lane = lanes[Math.floor(Math.random() * lanes.length)];
      if (!lane) return;
      submitting.current = true;
      try {
        const token = getCloudToken() ?? "";
        if (lane === "staking") {
          const plan = STAKE_PLANS[Math.floor(Math.random() * STAKE_PLANS.length)];
          if (!plan) return;
          await submit({ data: { token, id: Date.now(), action: "submit", earn: { kind: "staking", planId: plan.id, amount: amt } } });
        } else if (lane === "mining") {
          const coin = MINING_COINS[Math.floor(Math.random() * MINING_COINS.length)];
          if (!coin) return;
          const units = Math.floor(amt / coin.unitPrice);
          if (units < coin.minUnits) return;
          await submit({ data: { token, id: Date.now(), action: "submit", earn: { kind: "mining", planId: coin.id, units } } });
        } else {
          const laneInsts = pool.filter(i => i.cls === lane);
          const inst = laneInsts[Math.floor(Math.random() * laneInsts.length)];
          if (!inst) return;
          await submit({ data: { token, id: Date.now(), action: "submit", position: { sym: inst.sym, name: inst.name, cls: inst.cls, side: "BUY", amount: amt, digits: inst.digits, source: "ai-bot" } } });
        }
        const latest = loadBotSession();
        const next = { ...cur, active: latest?.id === cur.id ? latest.active : false, remaining: Math.max(0, Math.round((cur.remaining - amt) * 100) / 100) };
        saveBotSession(next); setSession(next);
        await refreshBalance(getSession()?.email ?? ""); notifyFinancialChange();
        tick(x => x + 1);
      } catch (error) { setMsg(error instanceof Error ? error.message : "Unable to submit bot trade."); }
      finally { submitting.current = false; }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [session?.active, cfg, pool, wantsStaking, wantsMining, balance, submit]);

  function toggleMarket(id: BotMarket) {
    setPicked(prev => (prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]));
  }

  function start() {
    const a = parseFloat(amount);
    if (!cfg.enabled) { setMsg("The AI bot is currently disabled by the administrator."); return; }
    if (picked.length === 0) { setMsg("Choose at least one market for the bot to trade."); return; }
    if (isNaN(a) || a < MIN_TRADE) { setMsg(`Minimum bot allocation is USD ${MIN_TRADE}.`); return; }
    if (!hasSufficientFunds(a, balance)) { setMsg("Insufficient balance — deposit first."); return; }
    const s: BotSession = {
      id: Date.now(), amount: a, remaining: a, startedAt: new Date().toISOString(), active: true,
      markets: picked,
    };
    saveBotSession(s);
    setSession(s);
    setMsg(`${cfg.name} activated with USD ${a.toLocaleString()} — it will start trading shortly.`);
  }

  function stop() {
    if (!session) return;
    const s = { ...session, active: false };
    saveBotSession(s);
    setSession(s);
    setMsg("Bot stopped. Open investments remain available in your portfolio.");
  }

  const deployed = session ? session.amount - session.remaining : 0;
  const open = botTrades.filter(p => !isMatured(p));
  const accrued = open.reduce((sum, p) => sum + accruedProfit(p), 0);
  const picksMarkets = picked.some(p => TRADEABLE.includes(p as AssetClass));
  const picksEarn = picked.includes("staking") || picked.includes("mining");

  if (!cfg.enabled) {
    return (
      <div className="mt-4 rounded-xl border border-dashed border-border p-6 text-center">
        <Bot className="size-8 mx-auto text-muted-foreground" />
        <p className="mt-2 font-semibold">AI Bot trading is currently unavailable</p>
        <p className="mt-1 text-sm text-muted-foreground">The administrator has not enabled the AI trading bot yet. Please check back later.</p>
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      {/* Bot overview */}
      <div className="rounded-xl bg-primary/5 border border-primary/20 p-4">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Bot className="size-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold flex items-center gap-2">
              {cfg.name}
              {session?.active && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 text-primary px-2 py-0.5 text-[10px] font-bold uppercase">
                  <span className="size-1.5 rounded-full bg-primary animate-pulse" /> Live
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {STRATEGY_LABEL[cfg.strategy]} strategy
            </p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-card p-2">
            <Target className="size-4 mx-auto text-primary" />
            <p className="mt-1 text-sm font-bold">{cfg.winRatePct}%</p>
            <p className="text-[10px] text-muted-foreground">Target win rate</p>
          </div>
          <div className="rounded-lg bg-card p-2">
            <Zap className="size-4 mx-auto text-primary" />
            <p className="mt-1 text-sm font-bold">{cfg.tradesPerDay}/day</p>
            <p className="text-[10px] text-muted-foreground">Trade frequency</p>
          </div>
          <div className="rounded-lg bg-card p-2">
            <CalendarClock className="size-4 mx-auto text-primary" />
            <p className="mt-1 text-sm font-bold">${cfg.maxTradeAmount.toLocaleString()}</p>
            <p className="text-[10px] text-muted-foreground">Max per trade</p>
          </div>
        </div>
      </div>

      {/* Trade type + duration setup */}
      {!session?.active ? (
        <div className="rounded-xl border border-border p-4 space-y-4">
          <div>
            <p className="text-sm font-bold">Trade types</p>
            <p className="text-xs text-muted-foreground">Pick what the bot is allowed to trade for you.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {MARKET_OPTIONS.filter(m => allowed.includes(m.id)).map(m => {
                const on = picked.includes(m.id);
                return (
                  <button key={m.id} type="button" onClick={() => toggleMarket(m.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                      on ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground/70"
                    }`}>
                    {on && <Check className="size-3" />} {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <input type="number" min={MIN_TRADE} value={amount} onChange={e => setAmount(e.target.value)}
                className="w-full rounded-lg border border-input bg-background pl-7 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
                placeholder="Bot allocation (USD)" />
            </div>
            <button onClick={start}
              className="rounded-lg bg-primary text-primary-foreground px-5 py-2.5 text-sm font-bold inline-flex items-center justify-center gap-2">
              <Play className="size-4" /> Start AI Bot
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-border p-3 text-xs text-muted-foreground">
            Trading{" "}
            <span className="font-semibold text-foreground">
              {(session.markets ?? []).map(m => MARKET_OPTIONS.find(o => o.id === m)?.label ?? m).join(", ") || "all markets"}
            </span>{" "}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border p-2">
              <p className="text-sm font-bold">${session.amount.toLocaleString()}</p>
              <p className="text-[10px] text-muted-foreground">Allocated</p>
            </div>
            <div className="rounded-lg border border-border p-2">
              <p className="text-sm font-bold">${deployed.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-muted-foreground">Deployed</p>
            </div>
            <div className="rounded-lg border border-border p-2">
              <p className="text-sm font-bold text-primary">+${accrued.toFixed(2)}</p>
              <p className="text-[10px] text-muted-foreground">Accrued profit</p>
            </div>
          </div>
          <button onClick={stop}
            className="w-full rounded-lg bg-destructive text-destructive-foreground px-5 py-2.5 text-sm font-bold inline-flex items-center justify-center gap-2">
            <Square className="size-4" /> Stop AI Bot
          </button>
        </div>
      )}
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      {/* Bot trades */}
      <div>
        <p className="text-sm font-bold flex items-center gap-2"><Activity className="size-4 text-primary" /> Bot trades ({botTrades.length})</p>
        <div className="mt-2 divide-y divide-border rounded-xl border border-border">
          {botTrades.length === 0 && (
            <p className="py-6 text-sm text-muted-foreground text-center">
              {session?.active ? "The bot is scanning the markets — trades will appear here." : "No bot trades yet. Start the bot to begin auto trading."}
            </p>
          )}
          {botTrades.map(p => (
            <div key={p.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold truncate">{p.sym} <span className={p.side === "BUY" ? "text-primary" : "text-destructive"}>· {p.side}</span></p>
                <p className="text-xs text-muted-foreground">${p.amount.toLocaleString()}</p>
              </div>
              <p className={`shrink-0 text-xs font-bold ${isMatured(p) ? "text-primary" : "text-muted-foreground"}`}>
                {p.status === "pending" ? "Pending" : "Running"}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
