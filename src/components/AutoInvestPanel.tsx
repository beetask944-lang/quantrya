import { useEffect, useMemo, useRef, useState } from "react";
import { PiggyBank, ArrowLeft, CalendarClock, Bot, Lock, Play, Square } from "lucide-react";
import { useAdminStore } from "@/lib/admin-store";
import {
  INSTRUMENTS, MIN_TRADE, profitRate, loadPositions,
  accruedProfit, isMatured, type Position, type AssetClass,
} from "@/lib/markets";
import { actOnInvestment } from "@/lib/investments.functions";
import { getCloudToken, getSession } from "@/lib/demo-auth";
import { refreshBalance } from "@/lib/wallet-store";
import { notifyFinancialChange } from "@/lib/financial-live";
import { Button } from "@/components/ui/button";
import { loadPlan, savePlan, useFunds, availableFunds, lockedTotal, type AutoInvestPlan } from "@/lib/funds-store";
import { hasSufficientFunds } from "@/lib/funds-policy";

const money = (n: number) => `USD ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TRADEABLE: AssetClass[] = ["forex", "crypto", "commodities", "stocks"];

function poolFor(segments: string[]) {
  const classes = segments.filter(s => TRADEABLE.includes(s as AssetClass)) as AssetClass[];
  const pool = INSTRUMENTS.filter(i => classes.includes(i.cls));
  return pool.length ? pool : INSTRUMENTS;
}

/** Legacy dashboard hook: automatic timed deployment is retired; submissions are explicit. */
export function useAutoInvestEngine(_balance: number, _onSpend: (cost: number) => void) {}

export function AutoInvestPanel({ balance, onBack }: { balance: number; onBack: () => void }) {
  const store = useAdminStore();
  const cfg = store.trading.aiBot;
  const { locks, plan: saved } = useFunds();
  const locked = lockedTotal(locks);
  const available = Math.max(0, balance - locked);

  const [amount, setAmount] = useState(saved.amount ? String(saved.amount) : "");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Expose the admin-configured markets to the background engine.
  useEffect(() => {
    (window as unknown as { __quantyraAutoSegments?: string[] }).__quantyraAutoSegments = cfg.segments;
  }, [cfg.segments]);

  const autoTrades = useMemo(() => loadPositions().filter(p => p.source === "auto-invest"), [saved.lastRunAt]);
  const open = autoTrades.filter(p => !isMatured(p));
  const accrued = open.reduce((s, p) => s + accruedProfit(p), 0);

  async function schedule() {
    if (lock.current) return;
    const a = Number(amount);
    if (!Number.isFinite(a) || a < MIN_TRADE) { setMsg(`Minimum auto-invest amount is ${money(MIN_TRADE)}.`); return; }
    if (!hasSufficientFunds(a, available)) { setMsg("Insufficient funds."); return; }
    const pool = poolFor(cfg.segments);
    const inst = pool[Math.floor(Math.random() * pool.length)];
    if (!inst) return;
    lock.current = true; setBusy(true);
    try {
      await actOnInvestment({ data: { token: getCloudToken() ?? "", id: Date.now(), action: "submit", position: { sym: inst.sym, name: inst.name, cls: inst.cls, side: "BUY", amount: a, digits: inst.digits, source: "auto-invest" } } });
      savePlan({ enabled: false, amount: a, startAt: null, repeatDaily: false, lastRunAt: new Date().toISOString() });
      await refreshBalance(getSession()?.email ?? ""); notifyFinancialChange();
      setMsg("Pending");
    } catch (error) { setMsg(error instanceof Error ? error.message : "Unable to submit investment."); }
    finally { lock.current = false; setBusy(false); }
  }

  return (
    <section className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <ArrowLeft className="size-4" /> Back
      </button>

      <div className="overview-portfolio rounded-lg p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold"><PiggyBank className="size-5" /> Auto Invest</h2>
        <p className="mt-1 text-sm text-foreground/70">
          {cfg.name || "Quantyra AI trader"}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-background/70 p-3">
            <p className="text-xs text-muted-foreground flex items-center gap-1"><Lock className="size-3" /> Locked (protected)</p>
            <p className="font-bold">{money(locked)}</p>
          </div>
          <div className="rounded-2xl bg-background/70 p-3">
            <p className="text-xs text-muted-foreground">Available to the AI</p>
            <p className="font-bold">{money(available)}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <h3 className="font-bold">AI investment</h3>
        <div>
          <label className="text-xs text-muted-foreground">Amount the AI may trade (USD)</label>
          <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00"
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
          <button onClick={() => setAmount(available.toFixed(2))} className="mt-2 rounded-full border border-border px-3 py-1 text-xs font-semibold">
            Use all unlocked funds
          </button>
        </div>
        <Button disabled={busy} onClick={schedule} className="w-full rounded-full bg-primary text-primary-foreground py-3 font-bold inline-flex items-center justify-center gap-2">
          <Play className="size-4" /> {busy ? "Submitting…" : "Invest now"}
        </Button>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
          <Bot className="size-3" /> Pending
        </p>
      </div>

      {autoTrades.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-bold">AI trades placed for you</h3>
          <p className="text-xs text-muted-foreground">Accrued profit on open auto trades: {money(accrued)}</p>
          {autoTrades.slice(0, 8).map(p => (
            <div key={p.id} className="rounded-2xl bg-card border border-border p-3 flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold truncate">{p.sym} · {p.side}</p>
                <p className="text-xs text-muted-foreground">{new Date(p.openedAt).toLocaleString()}</p>
              </div>
              <p className="font-bold shrink-0">{money(p.amount)}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default AutoInvestPanel;
