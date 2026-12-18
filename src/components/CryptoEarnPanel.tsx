import { useEffect, useState } from "react";
import { Coins, Cpu, Lock, Unlock, Zap, X } from "lucide-react";
import {
  STAKE_PLANS, MINING_PLANS, loadStakes, saveStakes, loadMiners, saveMiners,
  stakeEarned, minerEarned, stakeUnlocked, daysElapsed, EARN_DURATIONS,
  type Stake, type Miner, type StakePlan, type MiningPlan, type EarnDuration,
} from "@/lib/markets";
import { useHoldings } from "@/lib/holdings-store";
import { StakingDashboard } from "@/components/StakingDashboard";
import { Button } from "@/components/ui/button";
import { useEarnInvestments } from "@/lib/earn-investments";
import { InvestmentPlans } from "@/components/InvestmentPlans";
import { hasSufficientFunds } from "@/lib/funds-policy";

const usd = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function CryptoEarnPanel({ balance, onSpend, only, email = "" }: { balance: number; onSpend: (delta: number) => void; only?: "stake" | "mine"; email?: string }) {
  const { holdings } = useHoldings(email);
  const assetUnits = (asset: string) =>
    holdings.filter(h => h.sym.split("/")[0] === asset).reduce((a, h) => a + h.units, 0);
  const [mode, setMode] = useState<"stake" | "mine">(only ?? "stake");
  const { stakes, miners, run, busy } = useEarnInvestments();
  const [plan, setPlan] = useState<StakePlan | null>(null);
  const [minePlan, setMinePlan] = useState<MiningPlan | null>(null);
  const [amount, setAmount] = useState("100");
  const [msg, setMsg] = useState<string | null>(null);
  const [, tick] = useState(0);


  useEffect(() => { const id = setInterval(() => tick(t => t + 1), 5000); return () => clearInterval(id); }, []);

  async function confirmStake() {
    if (busy) return;
    if (!plan) return;
    if (assetUnits(plan.asset) <= 0) {
      setMsg(balance > 0
        ? `No ${plan.asset} in your portfolio — convert part of your USD balance into ${plan.asset} on the Crypto tab before staking.`
        : `No ${plan.asset} in your portfolio and no funds available — deposit first, then convert to ${plan.asset} before staking.`);
      return;
    }
    const a = parseFloat(amount);
    if (isNaN(a) || a < plan.min) { setMsg(`Minimum stake for this plan is USD ${plan.min}.`); return; }
    if (!hasSufficientFunds(a, balance)) { setMsg("Insufficient balance — deposit first."); return; }
    try {
      if (await run(Date.now(), "submit", { kind: "staking", planId: plan.id, amount: a })) {
        setPlan(null); setMsg("Submitted");
      }
    } catch (error) { setMsg(error instanceof Error ? error.message : "Unable to submit stake."); }
  }

  async function unstake(s: Stake) {
    if (s.closePending || busy) return;
    try { if (await run(s.id,"close")) setMsg("Closure pending"); }
    catch (error) { setMsg(error instanceof Error ? error.message : "Unable to request closure."); }
  }

  async function buyMiner() {
    if (busy) return;
    if (!minePlan) return;
    const p = minePlan;
    if (!hasSufficientFunds(p.price, balance)) { setMsg("Insufficient balance — deposit first."); return; }
    try {
      if (await run(Date.now(),"submit",{kind:"mining-plan",planId:p.id})) {
        setMinePlan(null); setMsg("Submitted");
      }
    } catch (error) { setMsg(error instanceof Error ? error.message : "Unable to submit contract."); }
  }

  async function collect(m: Miner) {
    if (busy || m.pendingCollect || m.closePending) return;
    if (minerEarned(m) <= 0) { setMsg("Nothing to collect yet."); return; }
    try { if (await run(m.id,"collect")) setMsg("Profit collection pending"); }
    catch (error) { setMsg(error instanceof Error ? error.message : "Unable to request collection."); }
  }

  const totalStaked = stakes.reduce((a, s) => a + s.amount, 0);
  const totalRewards = stakes.reduce((a, s) => a + stakeEarned(s), 0) + miners.reduce((a, m) => a + minerEarned(m), 0);

  return (
    <section className={only === "stake" ? "earn-dashboard space-y-5" : "rounded-lg bg-card border border-border p-5"}>
      {only !== "stake" && <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-lg">Earn on crypto</h2>
          <p className="mt-1 text-sm text-muted-foreground">Put idle balance to work with staking pools or cloud mining contracts.</p>
        </div>
        <Zap className="size-5 text-primary shrink-0" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted/60 p-3">
          <p className="text-xs text-muted-foreground">Total staked</p>
          <p className="font-bold tabular-nums">USD {usd(totalStaked)}</p>
        </div>
        <div className="rounded-xl bg-accent/60 p-3">
          <p className="text-xs text-muted-foreground">Accrued rewards</p>
          <p className="font-bold tabular-nums text-primary">USD {usd(totalRewards)}</p>
        </div>
      </div>

      {!only && (
      <div className="mt-4 flex gap-2">
        <button onClick={() => setMode("stake")}
          className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold border inline-flex items-center justify-center gap-1.5 transition ${mode === "stake" ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground/70"}`}>
          <Coins className="size-4" /> Staking
        </button>
        <button onClick={() => setMode("mine")}
          className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold border inline-flex items-center justify-center gap-1.5 transition ${mode === "mine" ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border text-foreground/70"}`}>
          <Cpu className="size-4" /> Mining
        </button>
      </div>
      )}

      {msg && <div className="mt-3 rounded-xl bg-accent/60 border border-primary/20 px-4 py-3 text-sm font-medium">{msg}</div>}

      {mode === "stake" ? (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {STAKE_PLANS.map(p => (
              <div key={p.id} className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm">{p.asset}</p>
                  <span className="text-xs font-bold text-primary tabular-nums">{p.apy}% APY</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{p.name}</p>
                <p className="mt-1 text-[11px] text-muted-foreground inline-flex items-center gap-1">
                  <Unlock className="size-3" />
                  Flexible · min USD {p.min}
                </p>
                <button onClick={() => { setPlan(p); setAmount(String(p.min)); setMsg(null); }}
                  className="mt-2 w-full rounded-lg bg-primary text-primary-foreground py-2 text-xs font-bold">Stake</button>
              </div>
            ))}
          </div>

          {stakes.length > 0 && (
            <div className="mt-5">
              <h3 className="font-bold text-sm">Your stakes</h3>
              <div className="mt-2 divide-y divide-border">
                {stakes.map(s => (
                  <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{s.asset} · {s.apy}% APY</p>
                      <p className="text-xs text-muted-foreground truncate">
                        USD {usd(s.amount)} · Active
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-muted-foreground">Earned</p>
                      <p className="font-semibold tabular-nums text-primary text-sm">USD {usd(stakeEarned(s))}</p>
                    </div>
                    <button disabled={busy || s.closePending} onClick={() => unstake(s)}
                      className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-bold">{s.closePending ? "Pending" : "Unstake"}</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {MINING_PLANS.map(p => (
              <div key={p.id} className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm">{p.asset} · {p.hashrate}</p>
                  <span className="text-xs font-bold text-primary tabular-nums">{p.dailyRate}%/day</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{p.name}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Contract price USD {p.price} · {p.dailyRate}%/day</p>
                <button onClick={() => { setMinePlan(p); setMsg(null); }}
                  className="mt-2 w-full rounded-lg bg-primary text-primary-foreground py-2 text-xs font-bold">Start mining</button>
              </div>
            ))}
          </div>

          {miners.length > 0 && (
            <div className="mt-5">
              <h3 className="font-bold text-sm">Active rigs</h3>
              <div className="mt-2 divide-y divide-border">
                {miners.map(m => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{m.asset} · {m.hashrate}</p>
                      <p className="text-xs text-muted-foreground truncate">{m.name}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-muted-foreground">Unclaimed</p>
                      <p className="font-semibold tabular-nums text-primary text-sm">USD {usd(minerEarned(m))}</p>
                    </div>
                    <button disabled={busy || m.pendingCollect || m.closePending} onClick={() => collect(m)}
                      className="shrink-0 rounded-lg bg-accent px-3 py-2 text-xs font-bold">{m.pendingCollect ? "Pending" : "Collect"}</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <p className="mt-4 text-[11px] text-muted-foreground">Rewards accrue automatically while your positions remain active.</p>

      </>}
      {only === "stake" && <StakingDashboard stakes={stakes} balance={balance} onStake={p => { setPlan(p); setAmount(String(p.min)); setMsg(null); }} onUnstake={unstake} />}
      {only === "stake" && msg && <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">{msg}</p>}

      <InvestmentPlans earnKind={mode === "stake" ? "staking" : "mining"} />

      {plan && (
        <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-card border border-border p-5 pb-8 max-h-[85dvh] overflow-y-auto overscroll-contain">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-lg">Stake {plan.asset}</h3>
                <p className="text-xs text-muted-foreground">{plan.name} · {plan.apy}% APY</p>
              </div>
              <Button aria-label="Close" onClick={() => setPlan(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                <X className="size-4" />
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Available</p>
                <p className="font-bold tabular-nums">USD {usd(balance)}</p>
              </div>
            </div>

            <label className="mt-4 block text-sm font-medium">Amount (USD)</label>
            <input type="number" min={plan.min} value={amount} onChange={e => setAmount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />
            <p className="mt-2 text-xs text-muted-foreground">
              Plan APY: {plan.apy}%
            </p>

            {assetUnits(plan.asset) <= 0 && (
              <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                <p className="font-bold">No {plan.asset} in your portfolio</p>
                <p className="mt-1 text-muted-foreground">
                  {balance > 0
                    ? `Convert part of your USD ${usd(balance)} balance into ${plan.asset} on the Crypto tab, then come back to stake.`
                    : `You have no funds available. Deposit first, then convert to ${plan.asset} before staking.`}
                </p>
              </div>
            )}

            <Button onClick={confirmStake} disabled={busy || assetUnits(plan.asset) <= 0}
              className="mt-5 w-full rounded-full py-3 font-bold bg-primary text-primary-foreground disabled:opacity-50">
              {assetUnits(plan.asset) <= 0 ? `${plan.asset} required` : "Confirm stake"}
            </Button>
          </div>
        </div>
      )}

      {minePlan && (
        <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-card border border-border p-5 pb-8 max-h-[85dvh] overflow-y-auto overscroll-contain">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-lg">Mine {minePlan.asset}</h3>
                <p className="text-xs text-muted-foreground">{minePlan.name} · {minePlan.hashrate}</p>
              </div>
              <Button aria-label="Close" onClick={() => setMinePlan(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                <X className="size-4" />
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Contract price</p>
                <p className="font-bold tabular-nums">USD {usd(minePlan.price)}</p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Available</p>
                <p className="font-bold tabular-nums">USD {usd(balance)}</p>
              </div>
            </div>

            <Button onClick={buyMiner} disabled={busy} className="mt-5 w-full rounded-full py-3 font-bold bg-primary text-primary-foreground">
              Confirm mining contract
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
