import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Search, TrendingDown, ArrowUpRight, ArrowDownRight, X, ChevronDown, Check, Repeat, SlidersHorizontal, ArrowLeft, Bot } from "lucide-react";
import {
  ASSET_CLASSES, fmt, useLiveMarkets,
  MIN_TRADE,
  currencyRows, INVESTMENT_DURATION_GROUPS, INVESTMENT_DURATIONS,
  type AssetClass, type Instrument, type InvestmentDurationGroupId, type InvestmentDurationRun, type Position,
} from "@/lib/markets";
import { submitTradeForApproval, recordInstantTrade } from "@/lib/trade-approval";
import { useHoldings, pullHoldings } from "@/lib/holdings-store";
import { sellHoldingFn, requestAssetExchangeFn } from "@/lib/holdings.functions";
import { refreshBalance } from "@/lib/wallet-store";
import { logActivity } from "@/lib/asset-history";


import { CryptoEarnPanel } from "@/components/CryptoEarnPanel";
import { MiningPanel } from "@/components/MiningPanel";

import { AiBotPanel, type BotMarket } from "@/components/AiBotPanel";
import { InvestMarketCard } from "@/components/InvestMarketCard";
import { Button } from "@/components/ui/button";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { ForexPanel } from "@/components/ForexPanel";
import { CryptoPanel } from "@/components/CryptoPanel";
import { AdvancedTradingTerminal } from "@/components/AdvancedTradingTerminal";
import { tradingViews, hasAdvancedBot } from "@/lib/trading-views";
import { actOnInvestment } from "@/lib/investments.functions";
import { patchCachedFinancialSnapshot } from "@/lib/user-financials";
import { hasSufficientFunds } from "@/lib/funds-policy";
import { getCloudToken } from "@/lib/demo-auth";
import { useServerFn } from "@tanstack/react-start";
import { withTimeout } from "@/lib/async";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/i18n/I18nProvider";


const TABS = [
  ...ASSET_CLASSES,
  { id: "agriculture", label: "Agriculture", blurb: "Agricultural commodity markets" },
  { id: "real-estate", label: "Real Estate", blurb: "Listed property funds and REITs" },
  { id: "staking", label: "Staking", blurb: "Earn daily APY on staked crypto" },
  { id: "mining", label: "Mining", blurb: "Cloud mining contracts with daily payouts" },
  { id: "aibot", label: "AI Bot", blurb: "Automated trading powered by the Quantyra AI Trader" },
];

function formatDuration(value: number, unit: "hour" | "day" | "week" | "month" | "year", locale: string) {
  if (locale.startsWith("en")) {
    const shortUnits = { hour: "hr", day: value === 1 ? "day" : "days", week: "wk", month: "mo", year: "yr" };
    return `${value} ${shortUnits[unit]}`;
  }
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value);
}

export function TradePanel({ balance, onPlaced, email = "", onCredit, initialConvert, onConvertHandled }: {
  balance: number;
  onPlaced: (cost: number) => void;
  email?: string;
  onCredit?: (amount: number) => void;
  /** Symbol to open the convert sheet for (from the portfolio holdings). */
  initialConvert?: string;
  onConvertHandled?: () => void;
}) {
  const markets = useLiveMarkets();
  const { lang } = useLanguage();
  const investmentAction = useServerFn(actOnInvestment);
  const [placing, setPlacing] = useState(false);
  const [traded, setTraded] = useState(false);
  const lockRef = useRef(false);
  const { holdings, unitsOf, addUnits, removeUnits } = useHoldings(email);
  const [convert, setConvert] = useState<{ inst: Instrument; dir: "in" | "out" } | null>(null);
  const [convAmount, setConvAmount] = useState("100");
  const [view, setView] = useState<AssetClass | "agriculture" | "real-estate" | "all" | "staking" | "mining" | "aibot">("all");
  const [advanced, setAdvanced] = useState(false);
  const [botOpen, setBotOpen] = useState(false);
  const cls = (view === "staking" || view === "mining" || view === "aibot" ? "crypto" : view) as AssetClass;
  const [marketAction, setMarketAction] = useState<{ inst: Instrument; action: "buy" | "sell" | "convert"; amount?: string } | undefined>();
  const [q, setQ] = useState("");
  // The ticket flag distinguishes investment requests from asset purchases, never expiry.
  const [ticket, setTicket] = useState<{ inst: Instrument; side: "BUY" | "SELL"; timed?: boolean } | null>(null);
  const [durationRun, setDurationRun] = useState<InvestmentDurationRun>("short");
  const [durationGroupId, setDurationGroupId] = useState<InvestmentDurationGroupId>("hours");
  const [investmentDurationId, setInvestmentDurationId] = useState<string | null>(null);
  const selectedDurationButtonRef = useRef<HTMLButtonElement>(null);
  const [amount, setAmount] = useState("100");
  const [cryptoMode, setCryptoMode] = useState<"spot" | "futures">("spot");
  const [payWith, setPayWith] = useState<"cash" | "converted">("cash");
  const [msg, setMsg] = useState<string | null>(null);

  const isEarn = view === "staking" || view === "mining";
  const meta = TABS.find(c => c.id === view) ?? { label: "All markets", blurb: "" };
  const selectedDuration = INVESTMENT_DURATIONS.find(d => d.id === investmentDurationId);
  const visibleDurationGroups = INVESTMENT_DURATION_GROUPS.filter(group => group.run === durationRun);
  const durationGroup = visibleDurationGroups.find(group => group.id === durationGroupId) ?? visibleDurationGroups[0];
  const durationIndex = Math.max(0, durationGroup.items.findIndex(duration => duration.id === investmentDurationId));
  const durationProgress = durationGroup.items.length > 1 ? durationIndex / (durationGroup.items.length - 1) * 100 : 100;
  const rows = useMemo(() => markets
    .filter(i => !i.catalogHidden)
    .filter(i => view === "all" || (view === "agriculture" || view === "real-estate" ? i.investmentCategory === view : i.cls === cls))
    .filter(i => !q || i.sym.toLowerCase().includes(q.toLowerCase()) || i.name.toLowerCase().includes(q.toLowerCase())),
    [markets, cls, view, q]);

  function openMarket(inst: Instrument, action: "buy" | "sell" | "convert") {
    if (!Number.isFinite(inst.price) || inst.price <= 0) { setMsg("Market quote unavailable — please try again shortly."); return; }
    setMsg(null);
    if (inst.cls === "forex" || inst.cls === "crypto") { setMarketAction({ inst, action }); setView(inst.cls); }
    else openTicket(inst, action === "sell" ? "SELL" : "BUY"); // instant market order
  }

  function openTicket(inst: Instrument, side: "BUY" | "SELL", timed = false) {
    if (timed) {
      setDurationRun("short");
      setDurationGroupId("hours");
      setInvestmentDurationId(null);
    }
    setTicket({ inst, side, timed });
    setMsg(null);
  }

  useEffect(() => {
    selectedDurationButtonRef.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [investmentDurationId]);

  // Convert is launched from the portfolio for held crypto/forex only. Crypto
  // converts the holding back to USD (or USD into it when nothing is held);
  // forex opens the exchange sheet in the held direction.
  useEffect(() => {
    if (!initialConvert) return;
    const inst = markets.find(m => m.sym === initialConvert) ?? currencyRows(markets).find(m => m.sym === initialConvert);
    if (inst) {
      if (inst.cls === "crypto") {
        const heldUsd = unitsOf(inst.sym) * inst.price;
        setConvert({ inst, dir: heldUsd > 0 ? "out" : "in" });
        setConvAmount(heldUsd > 0 ? String(Math.floor(heldUsd * 100) / 100) : "100");
        setMsg(null);
      } else openMarket(inst, "convert");
    }
    onConvertHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConvert]);

  function fail(text: string) { setMsg(text); toast.error(text, { id: "trade-result" }); }
  function succeed(text: string) {
    setTraded(true);
    setMsg(text);
    toast.success(text, { id: "trade-result" });
    setTicket(null);
    setPayWith("cash");
    setTimeout(() => { setTraded(false); lockRef.current = false; }, 1500);
  }

  async function place() {
    if (lockRef.current || placing || traded) return;
    if (!ticket) return;
    lockRef.current = true;
    let ok = false;
    try { ok = await placeInner(); } finally { if (!ok) lockRef.current = false; }
  }

  async function placeInner(): Promise<boolean> {
    if (!ticket) return false;
    if (ticket.timed && !selectedDuration) { fail("Choose an investment duration before continuing."); return false; }
    const a = parseFloat(amount);
    if (isNaN(a) || a < MIN_TRADE) { fail(`Minimum trade amount is USD ${MIN_TRADE}.`); return false; }
    const base = ticket.inst.sym.split("/")[0];
    const heldUsd = unitsOf(ticket.inst.sym) * ticket.inst.price;
    const useConverted = payWith === "converted" && heldUsd > 0;
    if (ticket.side === "SELL") {
      // A user can only sell what they own — never more than the current
      // value of their holding in this asset.
      if (heldUsd <= 0) { fail(`Insufficient funds — you do not hold any ${base} to sell.`); return false; }
      if (a > heldUsd) { fail(`Insufficient funds — you can sell up to USD ${heldUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} of ${base} — the value of your holding.`); return false; }
    } else if (useConverted) {
      if (a > heldUsd) { fail(`Insufficient funds — not enough converted ${base}.`); return false; }
    } else if (!hasSufficientFunds(a, balance)) {
      fail("Insufficient funds — deposit first.");
      return false;
    }
    const isSpot = ticket.timed !== true;
    const pos: Position = {
      id: Date.now(),
      sym: ticket.inst.sym,
      name: ticket.inst.name,
      cls: ticket.inst.cls,
      side: ticket.side,
      amount: a,
      entry: ticket.inst.price,
      digits: ticket.inst.digits,
      openedAt: new Date().toISOString(),
      // Market trades pay real price movement — fixed percentages belong to
      // staking and mining only.
      rate: 0,
      ...(ticket.inst.cls === "crypto" ? { market: cryptoMode } : {}),
      ...(ticket.timed && selectedDuration ? {
        durationId: selectedDuration.id,
        durationLabel: selectedDuration.label,
        durationHours: selectedDuration.hours,
      } : {}),
    };
    if (!isSpot) {
      setPlacing(true);
      try {
        const result = await withTimeout(investmentAction({ data: { token: getCloudToken() ?? "", id: pos.id, action: "submit", position: pos } }));
        if (result.result) {
          patchCachedFinancialSnapshot(email, snapshot => ({
            ...snapshot,
            balance: Math.max(0, snapshot.balance - a),
            investments: [{
              id: pos.id,
              email,
              data: pos,
              status: "pending",
              opened_at: pos.openedAt ?? new Date().toISOString(),
              ends_at: null,
              collected: 0,
              profit_adjustment: 0,
              close_status: null,
            }, ...snapshot.investments.filter(row => row.id !== pos.id)],
          }));
        }
        setPlacing(false);
        succeed("Pending");
        void refreshBalance(email);
        return true;
      } catch (error) {
        setPlacing(false);
        const m = error instanceof Error ? error.message : "Unable to invest.";
        fail(/insufficient|balance/i.test(m) ? "Insufficient funds — deposit first." : m);
        return false;
      }
    }
    if (ticket.side === "SELL") {
      setPlacing(true);
      try {
        const units=a/ticket.inst.price;
        const result=await withTimeout(sellHoldingFn({data:{token:getCloudToken()??"",sym:ticket.inst.sym,units,ref:crypto.randomUUID()}}));
        void Promise.all([pullHoldings(email),refreshBalance(email)]);
        logActivity(email,{kind:"sell",sym:pos.sym,units,usd:result.proceeds,pnl:result.profit,note:"Pending"});
                succeed("Pending");return true;
      } catch (error) { fail(error instanceof Error ? error.message : "Unable to sell asset.");return false; }
      finally {setPlacing(false);}
    }
    setPlacing(true);
    try {
      await withTimeout(requestAssetExchangeFn({ data: { token: getCloudToken() ?? "", from: "USD", to: pos.sym, units: a, name: pos.name, cls: pos.cls, ref: crypto.randomUUID() } }));
      void Promise.all([pullHoldings(email), refreshBalance(email)]);
      succeed("Pending");
    } catch (error) {
      fail(error instanceof Error ? error.message : "Unable to submit purchase.");
      return false;
    } finally { setPlacing(false); }

    return true;

  }


  return (
    <div className="trade-services-page space-y-4" data-market-page={view}>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="overview-heading trade-page-title text-3xl">{advanced ? "Advanced trading" : "Invest"}</h1><span className="text-xs text-muted-foreground">USD {balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} available</span></div>
        {!advanced && <div className="flex justify-end"><Button variant="outline" size="sm" className="trade-action-trade rounded-full text-xs" onClick={() => { setAdvanced(true); setView("crypto"); setQ(""); setMarketAction(undefined); }}><SlidersHorizontal className="size-4" />Advanced trading</Button></div>}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Investment markets">
          {advanced && <Button variant="outline" size="sm" className="rounded-full" onClick={() => { setAdvanced(false); setView("all"); setQ(""); setMarketAction(undefined); }}><ArrowLeft />Go back to basic</Button>}
          {[{ id: "all", label: "All" }, ...TABS].filter(c => tradingViews(advanced).includes(c.id)).map(c => <Button key={c.id} role="tab" aria-selected={view === c.id} variant={view === c.id ? "default" : "outline"} className="trade-market-tab rounded-full px-4 text-xs" onClick={() => { setView(c.id as typeof view); setQ(""); setMarketAction(undefined); }}>{c.label}</Button>)}
          {hasAdvancedBot(advanced, view) && <Button variant="outline" size="sm" className="rounded-full" onClick={() => setBotOpen(true)}><Bot />AI Bot</Button>}
        </div>

        {!advanced && view === "crypto" && (
          <div className="mt-3">
            <div className="inline-flex rounded-full border border-border bg-background p-1">
              {([["spot", "Spot"], ["futures", "Futures"]] as const).map(([id, label]) => (
                <Button key={id} type="button" variant="ghost" onClick={() => { setCryptoMode(id); setMarketAction(undefined); }}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    cryptoMode === id ? `${id === "spot" ? "trade-action-trade" : "trade-action-invest"} hover:bg-primary` : "bg-transparent text-foreground/70"
                  }`}>{label}</Button>
              ))}
            </div>
          </div>
        )}

        {advanced && !isEarn && view !== "aibot" && <AdvancedTradingTerminal key={view} markets={markets} category={view} balance={balance} email={email} onBot={() => setBotOpen(true)} onAction={(inst, side, mode, value) => {
          setCryptoMode(mode); setAmount(value); setMsg(null);
          if (inst.cls === "forex" || inst.cls === "crypto" && mode === "spot") setMarketAction({ inst, action: side === "BUY" ? "buy" : "sell", amount: value });
          else openTicket(inst, side, inst.cls === "crypto" && mode === "futures");
        }} />}
        {advanced && isEarn && view === "staking" && <div className="mt-4"><CryptoEarnPanel balance={balance} onSpend={onPlaced} only="stake" email={email} /></div>}
        {advanced && isEarn && view !== "staking" && <div className="mt-4"><MiningPanel balance={balance} onSpend={onPlaced} email={email} /></div>}

        {hasAdvancedBot(advanced, view) && <Dialog open={botOpen} onOpenChange={setBotOpen}><DialogContent aria-describedby={undefined} className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-lg"><DialogHeader><DialogTitle>AI Bot · {meta.label}</DialogTitle></DialogHeader><AiBotPanel key={view} initialMarket={view as BotMarket} balance={balance} onSpend={onPlaced} /></DialogContent></Dialog>}
        {view === "forex" && (
          <ForexPanel compact={advanced} initialAction={marketAction} balance={balance} email={email} onSpend={onPlaced} onCredit={onCredit} />
        )}
        {view === "crypto" && (
          <CryptoPanel compact={advanced} initialAction={marketAction} balance={balance} email={email} markets={markets} onSpend={onPlaced} onCredit={onCredit}
            futures={!advanced && cryptoMode === "futures"}
            onTrade={(inst, side) => { setCryptoMode("futures"); openTicket(inst, side, true); }} />
        )}
        {!advanced && !isEarn && view !== "aibot" && view !== "forex" && view !== "crypto" && (<>


        <div className="mt-3 relative">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${meta.label.toLowerCase()}`}
            className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring" />
        </div>

        <div className="invest-grid mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(view === "all" ? [...rows.filter(i => i.cls !== "forex"), ...currencyRows(markets).filter(i => i.sym !== "USD" && !i.catalogHidden)].filter(i => !q || `${i.name} ${i.sym}`.toLowerCase().includes(q.toLowerCase())).sort((a,b) => {
            const featured = ["BTC/USDT", "AAPL", "VNQ", "XAU/USD", "COFFEE", "EUR", "ETH/USDT", "NATGAS"];
            return (featured.includes(a.sym) ? featured.indexOf(a.sym) : 99) - (featured.includes(b.sym) ? featured.indexOf(b.sym) : 99);
          }) : rows).map(i => <InvestMarketCard key={i.sym} inst={i} held={unitsOf(i.sym)}
            investLabel="Invest"
            onInvest={() => { setCryptoMode("futures"); openTicket(i, "BUY", true); }}
            onBuy={() => openMarket(i, "buy")}
            onSell={() => openMarket(i, "sell")}
            sellDisabled={unitsOf(i.sym) <= 0} />)}
          {rows.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">No markets match “{q}”.</p>}
        </div>
        </>)}
      </section>

      {!isEarn && msg && (
        <div className="rounded-xl bg-accent/60 border border-primary/20 px-4 py-3 text-sm font-medium">{msg}</div>
      )}

      {!advanced && !isEarn && view !== "all" && view !== "forex" && view !== "crypto" && holdings.filter(h => markets.some(i => i.sym === h.sym)).length > 0 && (
        <section className="rounded-2xl bg-card border border-border p-5">
          <h2 className="font-bold text-lg">Converted funds</h2>
          <p className="mt-1 text-sm text-muted-foreground">Funds you converted from your balance. Sell any of them back to USD at the live price.</p>
          <div className="mt-3 divide-y divide-border">
            {holdings.filter(h => markets.some(i => i.sym === h.sym)).map(h => {
              const inst = markets.find(i => i.sym === h.sym);
              const price = inst?.price ?? 0;
              const value = h.units * price;
              const pl = value - h.costUsd;
              return (
                <div key={h.sym} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold truncate">{h.sym.split("/")[0]}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {h.units.toLocaleString(undefined, { maximumFractionDigits: 6 })} units · {h.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold tabular-nums">USD {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                    <p className={`text-xs font-semibold ${pl >= 0 ? "text-primary" : "text-destructive"}`}>
                      {pl >= 0 ? "+" : "-"}USD {Math.abs(pl).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <button disabled={!inst}
                    onClick={() => { if (inst) { setConvert({ inst, dir: "out" }); setConvAmount(String(Math.floor(value))); setMsg(null); } }}
                    className="trade-action-sell rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50">
                    Sell
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Order ticket */}
      {ticket && (
        <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
          <div className="mb-24 flex max-h-[calc(92dvh-6rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card sm:mb-0 sm:max-h-[92dvh] sm:max-w-md sm:rounded-3xl">
            <div className="flex shrink-0 items-start justify-between px-5 pt-4">
              <div className="flex items-center gap-3">
                <InstrumentIcon inst={ticket.inst} size={36} />
                <div>
                  <h3 className="font-bold text-lg">{ticket.timed ? "Invest now" : ticket.side} {ticket.inst.sym}</h3>
                  <p className="text-xs text-muted-foreground">{ticket.inst.name}</p>
                </div>
              </div>

              <button aria-label="Close" onClick={() => setTicket(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">Price now</p>
                <p className="font-bold tabular-nums">{fmt(ticket.inst.price, ticket.inst.digits)}</p>
              </div>
              <div className="rounded-xl bg-muted/60 p-3">
                <p className="text-xs text-muted-foreground">{ticket.side === "SELL" ? "Your holding" : "Available"}</p>
                <p className="font-bold tabular-nums">USD {(ticket.side === "SELL" ? unitsOf(ticket.inst.sym) * ticket.inst.price : balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
              </div>
            </div>

            {ticket.side === "BUY" && (() => {
              const base = ticket.inst.sym.split("/")[0];
              const convUsd = unitsOf(ticket.inst.sym) * ticket.inst.price;
              if (convUsd <= 0) return null;
              return (
                <div className="mt-4">
                  <label className="block text-sm font-medium">Pay with</label>
                  <div className="mt-1 inline-flex rounded-full border border-border bg-background p-1">
                    {([["cash", `Cash balance`], ["converted", `Converted ${base}`]] as const).map(([id, label]) => (
                      <button key={id} type="button" onClick={() => setPayWith(id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${payWith === id ? "bg-primary text-primary-foreground" : "text-foreground/70"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {payWith === "converted" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Converted {base} value: USD {convUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  )}
                </div>
              );
            })()}

            <label className="mt-4 block text-sm font-medium">Amount (USD)</label>
            <input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />
            <div className="mt-2 flex gap-2">
              {[50, 100, 500, 1000].map(v => (
                <button key={v} onClick={() => setAmount(String(v))}
                  className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">{v}</button>
              ))}
            </div>

            {ticket.timed && (
              <section className="investment-timeline-card mt-4 rounded-3xl border p-4 sm:p-5">
                <h4 className="text-sm font-bold">Investment timeline</h4>
                <p className="mt-1 text-xs text-muted-foreground">Choose a duration before investing.</p>
                <div className="investment-run-switch mt-4 inline-flex gap-2" role="group" aria-label="Investment timeline">
                  {(["short", "long"] as const).map(run => (
                    <button key={run} type="button" aria-pressed={durationRun === run}
                      onClick={() => {
                        if (durationRun !== run) setInvestmentDurationId(null);
                        setDurationRun(run);
                        setDurationGroupId(run === "short" ? "hours" : "months");
                      }}
                      className={`rounded-full px-4 py-2 text-xs font-semibold transition ${durationRun === run ? "is-active" : ""}`}>
                      {run === "short" ? "Short run" : "Long run"}
                    </button>
                  ))}
                </div>
                <div className="investment-unit-tabs mt-3 flex flex-wrap gap-2" role="group" aria-label="Duration">
                  {visibleDurationGroups.map(group => (
                    <button key={group.id} type="button" aria-pressed={durationGroupId === group.id}
                      onClick={() => {
                        if (durationGroupId !== group.id) setInvestmentDurationId(null);
                        setDurationGroupId(group.id);
                      }}
                      className={`rounded-full px-4 py-2 text-xs font-semibold transition ${durationGroupId === group.id ? "is-active" : ""}`}>
                      {group.label}
                    </button>
                  ))}
                </div>
                <div className="investment-duration-options mt-3 flex snap-x gap-3 overflow-x-auto pb-2" role="group" aria-label="Duration">
                  {durationGroup.items.map(duration => {
                    const selected = investmentDurationId === duration.id;
                    const label = formatDuration(duration.value, duration.unit, lang);
                    return (
                      <button key={duration.id} ref={selected ? selectedDurationButtonRef : null} type="button" aria-label={label} aria-pressed={selected}
                        onClick={() => setInvestmentDurationId(duration.id)}
                        className={`investment-duration-option min-w-[132px] snap-center rounded-2xl border px-4 py-3 text-sm font-semibold tabular-nums transition ${selected ? "is-selected" : ""}`}>
                        {label}
                      </button>
                    );
                  })}
                </div>
                <input aria-label="Duration" type="range" min={0} max={durationGroup.items.length - 1} value={durationIndex}
                  onChange={event => {
                    const selected = durationGroup.items[Number(event.target.value)];
                    if (selected) setInvestmentDurationId(selected.id);
                  }}
                  style={{ background: `linear-gradient(to right, var(--investment-accent) 0%, var(--investment-accent) ${durationProgress}%, var(--investment-track) ${durationProgress}%, var(--investment-track) 100%)` }}
                  className="investment-duration-slider mt-2 w-full" />
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  Chosen timelines are informational. Positions remain open until closure is approved.
                </p>
              </section>
            )}

            {(() => {
              const a = parseFloat(amount) || 0;
              const spot = ticket.timed !== true;
              const units = ticket.inst.price > 0 ? a / ticket.inst.price : 0;
              return (
                <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Order type</span>
                    <span className="font-semibold">
                      {spot ? "Market · instant" : ticket.inst.cls === "crypto" ? "Futures" : "Investment"}
                    </span>
                  </div>
                  {ticket.timed && selectedDuration && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Duration</span>
                      <span className="font-semibold tabular-nums">{formatDuration(selectedDuration.value, selectedDuration.unit, lang)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{spot ? "Estimated size" : "Contract size"}</span>
                    <span className="font-semibold tabular-nums">
                      {units.toLocaleString(undefined, { maximumFractionDigits: 6 })} {ticket.inst.sym.split("/")[0]}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Status</span>
                    <span className="font-bold">Pending</span>
                  </div>
                </div>
              );
            })()}


            </div>
            <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button disabled={placing || traded || (ticket.timed === true && !selectedDuration)} onClick={place} variant={ticket.side === "BUY" ? "default" : "destructive"} className={`w-full rounded-full py-3 font-bold ${ticket.timed ? "trade-action-invest" : ticket.side === "BUY" ? "trade-action-buy" : "trade-action-sell"}`}>
                {traded ? "Already traded" : placing ? "Submitting…" : ticket.timed ? "Invest now" : `Confirm ${ticket.side}`}
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Convert ticket */}
      {convert && (() => {
        const inst = convert.inst;
        const base = inst.sym.split("/")[0];
        const held = unitsOf(inst.sym);
        const heldUsd = held * inst.price;
        const a = parseFloat(convAmount) || 0;
        const units = inst.price > 0 ? a / inst.price : 0;
        const doConvert = async () => {
          if (lockRef.current) return;
          if (a <= 0) { setMsg("Enter an amount to convert."); return; }
          if (convert.dir === "in") {
            if (!hasSufficientFunds(a, balance)) { fail("Insufficient funds — deposit first."); return; }
            lockRef.current = true; setPlacing(true);
            try {
              await requestAssetExchangeFn({ data: { token: getCloudToken() ?? "", from: "USD", to: inst.sym, units: a, name: inst.name, cls: inst.cls, ref: crypto.randomUUID() } });
              await Promise.all([pullHoldings(email), refreshBalance(email)]);
              toast.success("Pending");
              setMsg("Pending");
            } catch (error) { fail(error instanceof Error ? error.message : "Unable to submit conversion."); return; }
            finally { lockRef.current = false; setPlacing(false); }
          } else {
            if (a > heldUsd) { setMsg(`You only have USD ${heldUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} of converted ${base}.`); return; }
            const held0 = holdings.find(x => x.sym === inst.sym);
            const costPart = held0 && held0.units > 0 ? held0.costUsd * (units / held0.units) : 0;
            lockRef.current=true;setPlacing(true);
            try {
              await sellHoldingFn({data:{token:getCloudToken()??"",sym:inst.sym,units,ref:crypto.randomUUID()}});
              await Promise.all([pullHoldings(email),refreshBalance(email)]);
            } catch (error) { fail(error instanceof Error ? error.message : "Unable to sell asset.");return; }
            finally {lockRef.current=false;setPlacing(false);}
            logActivity(email, { kind: "sell", sym: inst.sym, units, usd: a, note: "Pending" });

            setMsg(`Sold ${units.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${base} for USD ${a.toLocaleString(undefined, { maximumFractionDigits: 2 })}.`);
          }
          setConvert(null);
        };
        return (
          <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-foreground/40 p-0 sm:p-4">
            <div className="mb-24 flex max-h-[calc(92dvh-6rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card sm:mb-0 sm:max-h-[92dvh] sm:max-w-md sm:rounded-3xl">
              <div className="flex shrink-0 items-start justify-between px-5 pt-4">
                <div className="flex items-center gap-3">
                  <InstrumentIcon inst={inst} size={36} />
                  <div>
                    <h3 className="font-bold text-lg">Convert {base}</h3>
                    <p className="text-xs text-muted-foreground">{inst.name}</p>
                  </div>
                </div>
                <button aria-label="Close" onClick={() => setConvert(null)} className="size-8 grid place-items-center rounded-lg bg-muted">
                  <X className="size-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
              <div className="mt-4 inline-flex rounded-full border border-border bg-background p-1">
                {([["in", `USD to ${base}`], ["out", `${base} to USD`]] as const).map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setConvert({ inst, dir: id })}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${convert.dir === id ? "bg-primary text-primary-foreground" : "text-foreground/70"}`}>
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">Rate</p>
                  <p className="font-bold tabular-nums">{fmt(inst.price, inst.digits)}</p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">{convert.dir === "in" ? "Available" : `Converted ${base}`}</p>
                  <p className="font-bold tabular-nums">
                    USD {(convert.dir === "in" ? balance : heldUsd).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </p>
                </div>
              </div>

              <label className="mt-4 block text-sm font-medium">Amount (USD)</label>
              <input type="number" min="1" value={convAmount} onChange={e => setConvAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-ring" />

              <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">You {convert.dir === "in" ? "receive" : "sell"}</span>
                  <span className="font-semibold tabular-nums">{units.toLocaleString(undefined, { maximumFractionDigits: 6 })} {base}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{convert.dir === "in" ? "Taken from balance" : "Credited to balance"}</span>
                  <span className="font-semibold tabular-nums">USD {a.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                </div>
                <p className="pt-1 text-xs text-muted-foreground">Conversions settle instantly at the live market rate.</p>
              </div>

              </div>
              <div className="shrink-0 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button onClick={doConvert} className="w-full rounded-full py-3 font-bold bg-primary text-primary-foreground">
                  Confirm conversion
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
