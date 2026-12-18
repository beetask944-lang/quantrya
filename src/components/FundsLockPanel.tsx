import { useEffect, useState } from "react";
import { Lock, Unlock, ShieldCheck, ArrowLeft, CalendarClock } from "lucide-react";
import { addLock, releaseLock, useFunds, isActiveLock } from "@/lib/funds-store";
import { Button } from "@/components/ui/button";

const money = (n: number) => `USD ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FundsLockPanel({ balance, onBack }: { balance: number; onBack: () => void }) {
  const { locks, locked } = useFunds();
  const available = Math.max(0, balance - locked);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const timer = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(timer); }, []);

  function lock() {
    const a = parseFloat(amount);
    if (isNaN(a) || a <= 0) { setMsg("Enter an amount to lock."); return; }
    if (a > available) { setMsg(`You can lock at most ${money(available)}.`); return; }
    addLock(Math.round(a * 100) / 100, note.trim() || "Locked funds", null);
    setAmount(""); setNote("");
    setMsg(`${money(a)} locked. Auto Invest and the AI bot can no longer use it.`);
  }

  return (
    <section className="space-y-4">
      <Button variant="ghost" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
        <ArrowLeft className="size-4" /> Back
      </Button>

      <div className="overview-portfolio rounded-lg p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold"><Lock className="size-5" /> Quantyra Lock</h2>
        <p className="mt-1 text-sm text-foreground/70">Lock a portion or all of your funds so Auto Invest and the AI trader can never touch them.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-background/70 p-3">
            <p className="text-xs text-muted-foreground">Locked</p>
            <p className="font-bold">{money(locked)}</p>
          </div>
          <div className="rounded-2xl bg-background/70 p-3">
            <p className="text-xs text-muted-foreground">Available to invest</p>
            <p className="font-bold">{money(available)}</p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-4 space-y-3">
        <h3 className="font-bold">Lock funds</h3>
        <div>
          <label className="text-xs text-muted-foreground">Amount (USD)</label>
          <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00"
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
          <div className="mt-2 flex flex-wrap gap-2">
            {[25, 50, 100].map(pct => (
              <button key={pct} onClick={() => setAmount((available * pct / 100).toFixed(2))}
                className="rounded-full border border-border px-3 py-1 text-xs font-semibold">{pct === 100 ? "All funds" : `${pct}%`}</button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground">Label (optional)</label>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Savings"
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" />
        </div>
        <button onClick={lock} className="w-full rounded-full bg-primary text-primary-foreground py-3 font-bold inline-flex items-center justify-center gap-2">
          <ShieldCheck className="size-4" /> Lock funds
        </button>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </div>

      <div className="space-y-2">
        <h3 className="font-bold">Your locks</h3>
        {locks.length === 0 && <p className="text-sm text-muted-foreground">No funds locked yet.</p>}
        {locks.map(l => {
          const active = isActiveLock(l);
          return (
            <div key={l.id} className="rounded-2xl bg-card border border-border p-4 flex items-center gap-3">
              <span className={`size-10 shrink-0 grid place-items-center rounded-xl ${active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                {active ? <Lock className="size-5" /> : <Unlock className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{l.note}</p>
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1">Locked until you release it
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold">{money(l.amount)}</p>
                <button onClick={() => releaseLock(l.id)} className="text-xs font-semibold text-destructive">Unlock</button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default FundsLockPanel;
