import { useEffect, useMemo, useState } from "react";
import { Cpu, Gauge, Trophy, X, Zap, Pickaxe } from "lucide-react";
import {
  MINING_COINS, MINER_TITLES, EARN_DURATIONS, newContractMiningRate, titleForPower, nextTitle,
  loadMiners, saveMiners, minerEarned, daysElapsed,
  type Miner, type MiningCoin, type EarnDuration,
} from "@/lib/markets";
import { useHoldings } from "@/lib/holdings-store";
import { MiningDashboard } from "@/components/MiningDashboard";
import { Button } from "@/components/ui/button";
import { useEarnInvestments } from "@/lib/earn-investments";
import { InvestmentPlans } from "@/components/InvestmentPlans";
import { hasSufficientFunds } from "@/lib/funds-policy";

const usd = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function MiningPanel({ balance, onSpend, email = "" }: { balance: number; onSpend: (delta: number) => void; email?: string }) {
  const { holdings } = useHoldings(email);
  const assetUnits = (asset: string) =>
    holdings.filter(h => h.sym.split("/")[0] === asset).reduce((a, h) => a + h.units, 0);
  const { miners, run, busy } = useEarnInvestments();
  const [coin, setCoin] = useState<MiningCoin | null>(null);
  const [units, setUnits] = useState(10);
  const dur = EARN_DURATIONS[3];
  const [msg, setMsg] = useState<string | null>(null);
  const [, tick] = useState(0);


  useEffect(() => { const id = setInterval(() => tick(t => t + 1), 5000); return () => clearInterval(id); }, []);

  const power = useMemo(() => miners.reduce((a, m) => a + m.price, 0), [miners]);
  const rank = titleForPower(power);
  const next = nextTitle(power);
  const unclaimed = miners.reduce((a, m) => a + minerEarned(m), 0);

  const cost = coin ? coin.unitPrice * units : 0;
  const dailyRate = coin ? newContractMiningRate(coin.baseDaily, rank.boost) : 0;

  async function start() {
    if (busy) return;
    if (!coin) return;
    if (assetUnits(coin.asset) <= 0) {
      setMsg(balance > 0
        ? `No ${coin.asset} in your portfolio — convert part of your USD balance into ${coin.asset} on the Crypto tab before mining.`
        : `No ${coin.asset} in your portfolio and no funds available — deposit first, then convert to ${coin.asset} before mining.`);
      return;
    }
    if (units < coin.minUnits) { setMsg(`Minimum hash power is ${coin.minUnits} ${coin.unit}.`); return; }
    if (!hasSufficientFunds(cost, balance)) { setMsg("Insufficient balance — deposit first."); return; }
    try {
      if (await run(Date.now(),"submit",{kind:"mining",planId:coin.id,units})) {
        setCoin(null); setMsg("Submitted");
      }
    } catch (error) { setMsg(error instanceof Error ? error.message : "Unable to submit contract."); }
  }

  async function collect(m: Miner) {
    if (busy || m.pendingCollect || m.closePending) return;
    if (minerEarned(m) <= 0) { setMsg("Nothing to collect yet."); return; }
    try { if (await run(m.id,"collect")) setMsg("Profit collection pending"); }
    catch (error) { setMsg(error instanceof Error ? error.message : "Unable to request collection."); }
  }

  async function stopRig(m: Miner) {
    if (busy || m.closePending) return;
    try { if (await run(m.id,"close")) setMsg("Closure pending"); }
    catch (error) { setMsg(error instanceof Error ? error.message : "Unable to request closure."); }
  }

  const progress = next ? Math.min(100, Math.round((power / next.minPower) * 100)) : 100;

  return (
    <div className="earn-dashboard space-y-5">
      <MiningDashboard miners={miners} busy={busy} onStart={c => { setCoin(c); setUnits(c.minUnits); setMsg(null); }} onCollect={collect} onStop={stopRig} />
      {msg && <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">{msg}</p>}

      <InvestmentPlans earnKind="mining" />

      {coin && (
        <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-card border border-border p-5 pb-8 max-h-[85dvh] overflow-y-auto overscroll-contain">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-lg inline-flex items-center gap-2"><Zap className="size-4 text-primary" /> Mine {coin.asset}</h3>
                <p className="text-xs text-muted-foreground">{coin.algo} · USD {coin.unitPrice} per {coin.unit}</p>
              </div>
              <Button aria-label="Close" onClick={() => setCoin(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                <X className="size-4" />
              </Button>
            </div>

            <label className="mt-4 block text-sm font-medium">Hash power ({coin.unit})</label>
            <input type="range" min={coin.minUnits} max={coin.minUnits * 100} step={coin.minUnits}
              value={units} onChange={e => setUnits(Number(e.target.value))} className="mt-2 w-full accent-primary" />
            <div className="mt-2 flex items-center gap-2">
              <input type="number" min={coin.minUnits} value={units} onChange={e => setUnits(Number(e.target.value) || 0)}
                className="w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />
              <span className="text-sm font-semibold text-muted-foreground">{coin.unit}</span>
            </div>

            <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-muted-foreground">Hash power</span><span className="font-semibold tabular-nums">{units} {coin.unit}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Contract cost</span><span className="font-semibold tabular-nums">USD {usd(cost)}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Title boost ({rank.title})</span><span className="font-semibold tabular-nums">+{rank.boost}%</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Effective daily rate</span><span className="font-semibold tabular-nums">{dailyRate}%</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Available</span><span className="font-semibold tabular-nums">USD {usd(balance)}</span></div>
            </div>

            {assetUnits(coin.asset) <= 0 && (
              <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                <p className="font-bold">No {coin.asset} in your portfolio</p>
                <p className="mt-1 text-muted-foreground">
                  {balance > 0
                    ? `Convert part of your USD ${usd(balance)} balance into ${coin.asset} on the Crypto tab, then come back to mine.`
                    : `You have no funds available. Deposit first, then convert to ${coin.asset} before mining.`}
                </p>
              </div>
            )}

            <Button onClick={start} disabled={busy || assetUnits(coin.asset) <= 0}
              className="mt-5 w-full rounded-full py-3 font-bold bg-primary text-primary-foreground disabled:opacity-50">
              {assetUnits(coin.asset) <= 0 ? `${coin.asset} required` : "Start mining"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
