import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Search, TrendingDown, ArrowUpRight, ArrowDownRight, X, Repeat, LineChart } from "lucide-react";
import {
  fmt, currencyRows, usdRate, SETTLE_CURRENCIES, CCY_SYMBOL, CURRENCIES,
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

const nameOf = (code: string) => CURRENCIES.find(c => c.code === code)?.name ?? code;
const money = (n: number, code: string) =>
  `${CCY_SYMBOL[code] ?? ""}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}${CCY_SYMBOL[code] ? "" : ` ${code}`}`;
const qty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 6 });

type Mode = "buy" | "sell" | "convert";

/**
 * Crypto spot desk: buy coins with the USD/EUR/GBP funds the user actually has,
 * sell them back into any of those currencies, and convert one held asset
 * straight into another coin. Every action is limited by real available funds.
 */
export function CryptoPanel({ initialAction, compact = false, futures = false, balance, email = "", markets, onSpend, onCredit, onTrade }: {
  initialAction?: { inst: Instrument; action: "buy" | "sell" | "convert"; amount?: string };
  compact?: boolean;
  futures?: boolean;
  balance: number;
  email?: string;
  markets: Instrument[];
  onSpend: (usd: number) => void;
  onCredit?: (usd: number) => void;
  onTrade: (inst: Instrument, side: "BUY" | "SELL") => void;
}) {
  const { holdings, unitsOf, addUnits, removeUnits } = useHoldings(email);
  const fx = useMemo(() => currencyRows(markets), [markets]);
  const coins = useMemo(() => markets.filter(i => i.cls === "crypto" && !i.catalogHidden), [markets]);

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
  const [open, setOpen] = useState<{ inst: Instrument; mode: Mode } | null>(null);
  const [settle, setSettle] = useState<SettleCurrency>("USD");
  const [from, setFrom] = useState<string>("");
  const [amount, setAmount] = useState("100");

  const list = coins.filter(i =>
    !q || i.sym.toLowerCase().includes(q.toLowerCase()) || i.name.toLowerCase().includes(q.toLowerCase()));

  /** USD value of one unit of any symbol the user can hold. */
  function unitUsd(sym: string) {
    const coin = markets.find(i => i.sym === sym);
    if (coin) return coin.price;
    return usdRate(fx, sym);
  }
  const nameFor = (sym: string) =>
    markets.find(i => i.sym === sym)?.name ?? holdings.find(h => h.sym === sym)?.name ?? nameOf(sym);

  /** Everything the user can spend: cash balance plus every non-zero holding. */
  const sources = useMemo(
    () => holdings.filter(h => h.units > 0 && unitUsd(h.sym) > 0),
    [holdings, markets, fx],
  );
  const availableOf = (code: string) => (code === "USD" ? balance : unitsOf(code));

  function start(inst: Instrument, mode: Mode) {
    if (futures && mode !== "convert") { onTrade(inst, mode === "sell" ? "SELL" : "BUY"); return; }
    setOpen({ inst, mode });
    setSettle("USD");
    setMsg(null);
    if (mode === "convert") {
      const first = sources.find(s => s.sym !== inst.sym);
      setFrom(first?.sym ?? "");
      setAmount(first ? String(Math.floor(first.units * 1e6) / 1e6) : "0");
    } else if (mode === "sell") {
      setAmount(String(Math.floor(unitsOf(inst.sym) * 1e6) / 1e6 || 0));
    } else {
      setAmount("100");
    }
  }

  useEffect(() => {
    if (initialAction) { start(initialAction.inst, initialAction.action); if (initialAction.amount) setAmount(initialAction.amount); }
  }, [initialAction]);

  async function confirm() {
    if (lockRef.current || !open) return;
    const { inst, mode } = open;
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) { setMsg("Enter an amount."); return; }
    const source = mode === "buy" ? settle : mode === "sell" ? inst.sym : from;
    const target = mode === "sell" ? settle : inst.sym;
    const available = source === "USD" ? balance : unitsOf(source);
    if (!hasSufficientFunds(a, available)) { setMsg("Insufficient funds."); return; }
    lockRef.current = true; setTraded(true);
    try {
      if (target === "USD") {
        await sellHoldingFn({ data: { token: getCloudToken() ?? "", sym: source, units: a, ref: crypto.randomUUID() } });
      } else {
        await requestAssetExchangeFn({ data: { token: getCloudToken() ?? "", from: source, to: target, units: a, name: nameFor(target), cls: "crypto", ref: crypto.randomUUID() } });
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
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search crypto"
          className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring" />
      </div>

      <div className="invest-grid mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map(i => <InvestMarketCard key={i.sym} inst={i} held={unitsOf(i.sym)} sellDisabled={!futures && unitsOf(i.sym) <= 0} onBuy={() => start(i, "buy")} onSell={() => start(i, "sell")} onInvest={() => onTrade(i, "BUY")} />)}
        {list.length === 0 && <p className="col-span-full py-6 text-sm text-muted-foreground">No crypto matches “{q}”.</p>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">{sources.map(h => <button key={h.sym} onClick={() => { const inst = coins.find(i => i.sym !== h.sym); if (inst) start(inst, "convert"); }} className="rounded-full border border-border bg-card px-3 py-2 text-xs">Convert {h.sym.split("/")[0]}</button>)}</div>
      </>}

      {msg && <div className="mt-3 rounded-xl bg-accent/60 border border-primary/20 px-4 py-3 text-sm font-medium">{msg}</div>}

      {!compact && sources.length > 0 && (
        <div className="mt-5 rounded-2xl border border-border p-4">
          <h3 className="font-bold">Your assets</h3>
          <div className="mt-2 divide-y divide-border">
            {sources.map(h => {
              const value = h.units * unitUsd(h.sym);
              const pl = value - h.costUsd;
              return (
                <div key={h.sym} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold">{h.sym.split("/")[0]}</p>
                    <p className="text-xs text-muted-foreground truncate">{qty(h.units)} · {h.name}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold tabular-nums">USD {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                    <p className={`text-xs font-semibold ${pl >= 0 ? "text-primary" : "text-destructive"}`}>
                      {pl >= 0 ? "+" : "-"}USD {Math.abs(pl).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {open && (() => {
        const { inst, mode } = open;
        const base = inst.sym.split("/")[0];
        const a = parseFloat(amount) || 0;
        const sRate = settle === "USD" ? 1 : usdRate(fx, settle);
        const held = unitsOf(inst.sym);
        const fromHeld = from ? unitsOf(from) : 0;
        const fromLabel = from ? from.split("/")[0] : "";
        const received = mode === "buy"
          ? (inst.price > 0 ? (a * sRate) / inst.price : 0)
          : mode === "sell"
            ? (sRate > 0 ? (a * inst.price) / sRate : 0)
            : (inst.price > 0 ? (a * unitUsd(from)) / inst.price : 0);
        const blocked =
          mode === "sell" ? held <= 0
          : mode === "convert" ? !from || fromHeld <= 0
          : availableOf(settle) <= 0;

        return (
          <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
            <div className="mb-24 flex max-h-[calc(92dvh-6rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card sm:mb-0 sm:max-h-[92dvh] sm:max-w-md sm:rounded-3xl">
              <div className="flex shrink-0 items-start justify-between px-5 pt-4">
                <div className="flex items-center gap-3">
                  <InstrumentIcon inst={inst} size={36} />
                  <div>
                    <h3 className="font-bold text-lg">
                      {mode === "buy" ? "Buy" : mode === "sell" ? "Sell" : "Convert to"} {base}
                    </h3>
                    <p className="text-xs text-muted-foreground">{inst.name}</p>
                  </div>
                </div>
                <button aria-label="Close" onClick={() => setOpen(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
              <div className="mt-4 inline-flex rounded-full border border-border bg-background p-1">
                {(["buy", "sell", "convert"] as Mode[]).map(m => (
                  <button key={m} type="button" onClick={() => start(inst, m)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize transition ${mode === m ? "bg-primary text-primary-foreground" : "text-foreground/70"}`}>
                    {m}
                  </button>
                ))}
              </div>

              {mode !== "convert" && (
                <div className="mt-4">
                  <label className="block text-sm font-medium">{mode === "buy" ? "Pay with" : "Receive in"}</label>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {SETTLE_CURRENCIES.map(c => (
                      <button key={c} type="button" onClick={() => setSettle(c)}
                        className={`rounded-full px-4 py-2 text-xs font-bold border transition ${
                          settle === c ? "bg-primary text-primary-foreground border-primary" : "border-border text-foreground/70"
                        }`}>{c}</button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {mode === "buy"
                      ? `Available: ${money(availableOf(settle), settle)}${settle === "USD" ? " (cash balance)" : " (your holdings)"}`
                      : `You hold ${qty(held)} ${base}`}
                  </p>
                </div>
              )}

              {mode === "convert" && (
                <div className="mt-4">
                  <label className="block text-sm font-medium">Convert from</label>
                  {sources.length === 0 ? (
                    <div className="mt-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                      <p className="font-bold">You hold no assets yet</p>
                      <p className="mt-1 text-muted-foreground">
                        You can only convert an asset you already hold. Buy {base} or another coin or currency first
                        {balance > 0 ? ` — you have ${money(balance, "USD")} available.` : " — deposit funds first."}
                      </p>
                    </div>
                  ) : (
                    <>
                      <select value={from} onChange={e => { setFrom(e.target.value); setAmount(String(Math.floor(unitsOf(e.target.value) * 1e6) / 1e6)); }}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-ring">
                        {sources.map(s => (
                          <option key={s.sym} value={s.sym} disabled={s.sym === inst.sym}>
                            {s.sym.split("/")[0]} — {qty(s.units)} held
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-muted-foreground">You hold {qty(fromHeld)} {fromLabel}</p>
                    </>
                  )}
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">Price now</p>
                  <p className="font-bold tabular-nums">1 {base} = {fmt(inst.price, inst.digits)} USD</p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">You hold</p>
                  <p className="font-bold tabular-nums">{qty(held)} {base}</p>
                </div>
              </div>

              {mode === "sell" && held <= 0 && (
                <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
                  <p className="font-bold">You do not hold any {base}</p>
                  <p className="mt-1 text-muted-foreground">Buy {base} first — you can only sell an asset you hold.</p>
                </div>
              )}

              <label className="mt-4 block text-sm font-medium">
                {mode === "buy" ? `Amount (${settle})` : mode === "sell" ? `Amount (${base})` : `Amount (${fromLabel || "asset"})`}
              </label>
              <input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />
              <div className="mt-2 flex gap-2">
                {mode === "buy"
                  ? [50, 100, 500, 1000].map(v => (
                      <button key={v} onClick={() => setAmount(String(v))}
                        className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">{v}</button>
                    ))
                  : (
                    <button onClick={() => setAmount(String(mode === "sell" ? held : fromHeld))}
                      className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">Max</button>
                  )}
              </div>

              <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">You receive</span>
                  <span className="font-semibold tabular-nums">
                    {mode === "sell" ? money(received, settle) : `${qty(received)} ${base}`}
                  </span>
                </div>
                <p className="pt-1 text-xs text-muted-foreground">Pending</p>
              </div>

              </div>
              <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button onClick={confirm} disabled={blocked || traded}
                  className={`w-full rounded-full py-3 font-bold disabled:opacity-50 ${
                    mode === "sell" ? "trade-action-sell" : mode === "buy" ? "trade-action-buy" : "trade-action-convert"
                  }`}>
                  {blocked && mode === "sell" ? `${base} required`
                    : blocked && mode === "convert" ? "No asset to convert"
                    : blocked ? `No ${settle} available`
                    : mode === "buy" ? `Confirm buy` : mode === "sell" ? "Confirm sell" : "Confirm conversion"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}

export default CryptoPanel;
