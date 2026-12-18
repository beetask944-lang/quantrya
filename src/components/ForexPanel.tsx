import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Search, TrendingDown, ArrowUpRight, ArrowDownRight, X, Repeat } from "lucide-react";
import {
  fmt, useLiveMarkets, currencyRows, usdRate,
  SETTLE_CURRENCIES, CCY_SYMBOL, CURRENCIES,
  type Instrument, type SettleCurrency,
} from "@/lib/markets";
import { useHoldings, pullHoldings } from "@/lib/holdings-store";
import { sellHoldingFn, requestAssetExchangeFn } from "@/lib/holdings.functions";
import { getCloudToken } from "@/lib/demo-auth";
import { refreshBalance } from "@/lib/wallet-store";
import { logActivity } from "@/lib/asset-history";
import { recordInstantTrade } from "@/lib/trade-approval";
import { hasSufficientFunds } from "@/lib/funds-policy";

import { InvestMarketCard } from "@/components/InvestMarketCard";
import { InstrumentIcon } from "@/components/InstrumentIcon";

type Mode = "in" | "out";

const nameOf = (code: string) => CURRENCIES.find(c => c.code === code)?.name ?? code;
const money = (n: number, code: string) =>
  `${CCY_SYMBOL[code] ?? ""}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}${CCY_SYMBOL[code] ? "" : ` ${code}`}`;

export function ForexPanel({ initialAction, compact = false, balance, email = "", onSpend, onCredit }: {
  initialAction?: { inst: Instrument; action: "buy" | "sell" | "convert"; amount?: string };
  compact?: boolean;
  balance: number;
  email?: string;
  onSpend: (usd: number) => void;
  onCredit?: (usd: number) => void;
}) {
  const markets = useLiveMarkets();
  const { holdings, unitsOf, addUnits, removeUnits } = useHoldings(email);
  const rows = useMemo(() => currencyRows(markets).filter(r => r.sym !== "USD"), [markets]);

  const [q, setQ] = useState("");
  const [msg, setMsgRaw] = useState<string | null>(null);
  const [traded, setTraded] = useState(false);
  const lockRef = useRef(false);
  const setMsg = (text: string | null) => {
    setMsgRaw(text);
    if (!text) return;
    if (/^(Bought|Sold|Converted)/.test(text)) {
      toast.success(`Succeeded — ${text}`, { id: "trade-result" });
      lockRef.current = true; setTraded(true);
      setTimeout(() => { lockRef.current = false; setTraded(false); }, 1500);
    } else {
      toast.error(/^insufficient/i.test(text) ? text : /only hold|do not hold|no assets/i.test(text) ? `Insufficient funds — ${text}` : text, { id: "trade-result" });
    }
  };
  const [open, setOpen] = useState<{ inst: Instrument; mode: Mode; toggle: boolean } | null>(null);
  const [settle, setSettle] = useState<SettleCurrency>("USD");
  const [amount, setAmount] = useState("100");

  const list = rows.filter(r => !r.catalogHidden).filter(r =>
    !q || r.sym.toLowerCase().includes(q.toLowerCase()) || r.name.toLowerCase().includes(q.toLowerCase()));

  /** Available amount of a settlement currency: USD = cash balance, others = converted holdings. */
  function availableOf(code: string) {
    return code === "USD" ? balance : unitsOf(code);
  }

  function start(inst: Instrument, mode: Mode, toggle: boolean) {
    setOpen({ inst, mode, toggle });
    setSettle("USD");
    setAmount(mode === "in" ? "100" : String(Math.floor(unitsOf(inst.sym) * 100) / 100 || 0));
    setMsg(null);
  }

  useEffect(() => {
    if (!initialAction) return;
    start(initialAction.inst, initialAction.action === "sell" ? "out" : initialAction.action === "convert" && unitsOf(initialAction.inst.sym) > 0 ? "out" : "in", initialAction.action === "convert");
    if (initialAction.amount) setAmount(initialAction.amount);
  }, [initialAction]);

  async function confirm() {
    if (lockRef.current || !open) return;
    const { inst, mode } = open;
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) { setMsg("Enter an amount."); return; }
    const source = mode === "in" ? settle : inst.sym;
    const target = mode === "in" ? inst.sym : settle;
    const available = source === "USD" ? balance : unitsOf(source);
    if (!hasSufficientFunds(a, available)) { setMsg("Insufficient funds."); return; }
    lockRef.current = true; setTraded(true);
    try {
      if (target === "USD") {
        await sellHoldingFn({ data: { token: getCloudToken() ?? "", sym: source, units: a, ref: crypto.randomUUID() } });
      } else {
        await requestAssetExchangeFn({ data: { token: getCloudToken() ?? "", from: source, to: target, units: a, name: nameOf(target), cls: "forex", ref: crypto.randomUUID() } });
      }
      await Promise.all([pullHoldings(email), refreshBalance(email)]);
      setOpen(null);
      setMsgRaw("Pending");
      toast.success("Pending", { id: "trade-result" });
      setTimeout(() => { lockRef.current = false; setTraded(false); }, 1500);
    } catch (error) {
      lockRef.current = false; setTraded(false);
      setMsg(error instanceof Error ? error.message : "Unable to submit request.");
    }
  }

  return (
    <>
      {!compact && <>
      <div className="mt-3 relative">
        <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search currency"
          className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring" />
      </div>

      <div className="invest-grid mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map(i => <InvestMarketCard key={i.sym} inst={i} held={unitsOf(i.sym)} investLabel="Convert" sellDisabled={unitsOf(i.sym) <= 0} onBuy={() => start(i, "in", false)} onSell={() => start(i, "out", false)} onInvest={() => start(i, unitsOf(i.sym) > 0 ? "out" : "in", true)} />)}
        {list.length === 0 && <p className="col-span-full py-6 text-sm text-muted-foreground">No currencies match “{q}”.</p>}
      </div>

      </>}
      {msg && <div className="mt-3 rounded-xl bg-accent/60 border border-primary/20 px-4 py-3 text-sm font-medium">{msg}</div>}

      {!compact && holdings.filter(h => rows.some(r => r.sym === h.sym)).length > 0 && (
        <div className="mt-5 rounded-2xl border border-border p-4">
          <h3 className="font-bold">Your currencies</h3>
          <div className="mt-2 divide-y divide-border">
            {holdings.filter(h => rows.some(r => r.sym === h.sym)).map(h => {
              const rate = usdRate(rows, h.sym);
              const value = h.units * rate;
              const pl = value - h.costUsd;
              const inst = rows.find(r => r.sym === h.sym);
              if (!inst) return null;
              return (
                <div key={h.sym} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold">{h.sym}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {h.units.toLocaleString(undefined, { maximumFractionDigits: 4 })} {h.sym} · {h.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold tabular-nums">USD {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                    <p className={`text-xs font-semibold ${pl >= 0 ? "text-primary" : "text-destructive"}`}>
                      {pl >= 0 ? "+" : "-"}USD {Math.abs(pl).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <button onClick={() => start(inst, "out", true)}
                    className="trade-action-sell rounded-lg px-3 py-2 text-xs font-bold">Sell</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {open && (() => {
        const { inst, mode, toggle } = open;
        const rate = usdRate(rows, inst.sym);
        const sRate = settle === "USD" ? 1 : usdRate(rows, settle);
        const a = parseFloat(amount) || 0;
        const received = mode === "in"
          ? (rate > 0 ? (a * sRate) / rate : 0)
          : (sRate > 0 ? (a * rate) / sRate : 0);
        return (
          <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
            <div className="mb-24 flex max-h-[calc(92dvh-6rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card sm:mb-0 sm:max-h-[92dvh] sm:max-w-md sm:rounded-3xl">
              <div className="flex shrink-0 items-start justify-between px-5 pt-4">
                <div className="flex items-center gap-3">
                  <InstrumentIcon inst={inst} size={36} />
                  <div>
                    <h3 className="font-bold text-lg">{mode === "in" ? "Buy" : "Sell"} {inst.sym}</h3>
                    <p className="text-xs text-muted-foreground">{inst.name}</p>
                  </div>
                </div>
                <button aria-label="Close" onClick={() => setOpen(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
              {toggle && (
                <div className="mt-4 inline-flex rounded-full border border-border bg-background p-1">
                  {(["in", "out"] as Mode[]).map(m => (
                    <button key={m} type="button"
                      onClick={() => { setOpen({ inst, mode: m, toggle }); setAmount(m === "in" ? "100" : String(Math.floor(unitsOf(inst.sym) * 100) / 100 || 0)); }}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${mode === m ? "bg-primary text-primary-foreground" : "text-foreground/70"}`}>
                      {m === "in" ? `To ${inst.sym}` : `From ${inst.sym}`}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-4">
                <label className="block text-sm font-medium">{mode === "in" ? "Pay with" : "Receive in"}</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {SETTLE_CURRENCIES.map(c => (
                    <button key={c} type="button" onClick={() => setSettle(c)}
                      className={`rounded-full px-4 py-2 text-xs font-bold border transition ${
                        settle === c ? "bg-primary text-primary-foreground border-primary" : "border-border text-foreground/70"
                      }`}>{c}</button>
                  ))}
                </div>
                {mode === "in" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Available: {money(availableOf(settle), settle)}
                    {settle !== "USD" ? " (converted funds)" : " (cash balance)"}
                  </p>
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">Live rate</p>
                  <p className="font-bold tabular-nums">1 {inst.sym} = {fmt(rate, inst.digits)} USD</p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">You hold</p>
                  <p className="font-bold tabular-nums">
                    {unitsOf(inst.sym).toLocaleString(undefined, { maximumFractionDigits: 4 })} {inst.sym}
                  </p>
                </div>
              </div>

              {mode === "out" && unitsOf(inst.sym) <= 0 && (
                <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                  <p className="font-bold">You do not hold any {inst.sym}</p>
                  <p className="mt-1 text-muted-foreground">
                    You can only sell or convert a currency you hold. Buy {inst.sym} first
                    {balance > 0 ? ` — you have ${money(balance, "USD")} available.` : " — deposit funds first."}
                  </p>
                </div>
              )}
              {mode === "in" && availableOf(settle) <= 0 && (
                <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                  <p className="font-bold">No {settle} available</p>
                  <p className="mt-1 text-muted-foreground">
                    {settle === "USD"
                      ? "Your cash balance is empty — deposit funds before buying."
                      : `You hold no ${settle}. Buy or convert into ${settle} first.`}
                  </p>
                </div>
              )}

              <label className="mt-4 block text-sm font-medium">
                {mode === "in" ? `Amount (${settle})` : `Amount (${inst.sym})`}
              </label>
              <input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />
              <div className="mt-2 flex gap-2">
                {mode === "in"
                  ? [50, 100, 500, 1000].map(v => (
                      <button key={v} onClick={() => setAmount(String(v))}
                        className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">{v}</button>
                    ))
                  : (
                    <button onClick={() => setAmount(String(unitsOf(inst.sym)))}
                      className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">Max</button>
                  )}
              </div>

              <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">You receive</span>
                  <span className="font-semibold tabular-nums">
                    {mode === "in"
                      ? `${received.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${inst.sym}`
                      : money(received, settle)}
                  </span>
                </div>
                <p className="pt-1 text-xs text-muted-foreground">Pending</p>
              </div>

              </div>
              <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {(() => {
                const blocked = mode === "in" ? availableOf(settle) <= 0 : unitsOf(inst.sym) <= 0;
                return (
                  <button onClick={confirm} disabled={blocked || traded}
                    className={`w-full rounded-full py-3 font-bold disabled:opacity-50 ${mode === "in" ? "trade-action-buy" : "trade-action-sell"}`}>
                    {blocked
                      ? (mode === "in" ? `No ${settle} available` : `${inst.sym} required`)
                      : `Confirm ${mode === "in" ? "buy" : "sell"}`}
                  </button>
                );
              })()}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

export default ForexPanel;
