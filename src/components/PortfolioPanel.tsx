import { useCallback, useMemo, useState } from "react";
import { ArrowUpRight, CheckCircle2, Clock3, Eye, EyeOff, Layers3, LineChart, Search, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { useLiveMarkets, currencyRows, usdRate, type AssetClass } from "@/lib/markets";
import { InvestmentPlans } from "@/components/InvestmentPlans";
import type { UserFinancialSnapshot } from "@/lib/user-financials.functions";

const CLASS_LABEL: Record<AssetClass, string> = { forex: "Forex", crypto: "Crypto", commodities: "Commodities", stocks: "Stocks" };
const CLASS_COLOR: Record<string, string> = { forex: "var(--overview-forex)", crypto: "var(--overview-blue)", commodities: "var(--overview-coral)", stocks: "var(--overview-violet)", assets: "var(--overview-green-light)", cash: "var(--overview-gold)", profit: "var(--overview-green-light)" };
const dateLabel = (date: string) => new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const number = (value: number, digits = 2) => value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function PortfolioPanel({ onTrade, balance = 0, profitBalance = 0, activeInvestedCapital = 0, email = "", onConvert, financialSnapshot }: { onTrade: () => void; onClosed: (credit: number) => void; balance?: number; profitBalance?: number; activeInvestedCapital?: number; email?: string; onConvert?: (sym: string) => void; financialSnapshot: UserFinancialSnapshot }) {
  const markets = useLiveMarkets();
  const [hide, setHide] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const [planCounts, setPlanCounts] = useState({ ongoing: 0, pending: 0, history: 0 });
  const updatePlanCounts = useCallback((counts: { ongoing: number; pending: number; history: number }) => setPlanCounts(counts), []);
  const currencies = useMemo(() => currencyRows(markets), [markets]);
  const money = (value: number) => hide ? "••••" : `$${number(value)}`;
  const signed = (value: number) => hide ? "••••" : `${value >= 0 ? "+" : "−"}$${number(Math.abs(value))}`;
  const holdings = financialSnapshot.holdings;
  const heldAssets = holdings.map(h => {
    const market = markets.find(m => m.sym === h.sym);
    const price = market?.price || usdRate(currencies, h.sym);
    const value = h.units * price;
    const adj = h.pnl_adjustment;
    return { sym: h.sym, name: h.name, units: h.units, costUsd: h.cost_usd, price, value: value + adj, change: value - h.cost_usd + adj, cls: market?.cls ?? "forex" as AssetClass };
  });
  const portfolioValue = balance + activeInvestedCapital + profitBalance;
  const matches = (sym: string, name = "") => `${sym} ${name}`.toLowerCase().includes(query.trim().toLowerCase());
  const investmentIds = new Set(financialSnapshot.investments.map(row => String(row.id)));
  const history = financialSnapshot.trades
    .filter(trade => {
      const status = trade.data.status;
      return (status === "closed" || status === "cancelled") && !investmentIds.has(String(trade.data.id ?? ""));
    })
    .map(trade => {
      const data = trade.data;
      const symbol = String(data.symbol ?? data.sym ?? "");
      const status = String(data.status ?? "closed");
      const amount = (Number(data.qty) || 0) * (Number(data.price) || 0);
      return {
        id: trade.id,
        ts: String(data.createdAt ?? trade.created_at),
        title: `Trade · ${symbol}`,
        symbol,
        usd: amount,
        pnl: Number(data.pnl) || 0,
        note: `${String(data.side ?? "")} · ${status === "cancelled" ? "cancelled" : "completed"}`,
      };
    })
    .filter(row => matches(row.symbol, row.note))
    .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
  const allocation: { cls: string; name: string; value: number }[] = [
    { cls: "cash", name: "Main Balance", value: balance },
    { cls: "profit", name: "Profit Balance", value: profitBalance },
    { cls: "assets", name: "Active investments", value: activeInvestedCapital },
  ];
  const allocationTotal = allocation.reduce((s, a) => s + Math.max(0, a.value), 0);

  return <section className="portfolio-content space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="overview-heading text-3xl">Portfolio</h1><p className="mt-1 text-sm text-muted-foreground">Your holdings, open trades and investment history.</p></div>
      <div className="flex items-center gap-2"><Button variant="outline" size="icon" onClick={() => setHide(v => !v)} aria-label={hide ? "Show portfolio values" : "Hide portfolio values"} title={hide ? "Show values" : "Hide values"}>{hide ? <Eye /> : <EyeOff />}</Button><Button className="invest-primary" onClick={onTrade}><LineChart />Start Trading<ArrowUpRight /></Button></div>
    </header>

    <div className="portfolio-summaries" aria-label="Portfolio summaries">
      <article className="portfolio-summary overview-wallet rounded-lg p-5"><p className="text-xs opacity-80">Portfolio value</p><p className="overview-heading portfolio-total mt-2 tabular-nums">{money(portfolioValue)}</p><p className="mt-3 text-xs opacity-80">Main Balance + active capital + Profit Balance</p></article>
      <article className="portfolio-summary rounded-lg border border-border bg-card p-5"><p className="text-xs text-muted-foreground">Active Invested Capital</p><p className="overview-heading portfolio-total mt-2 tabular-nums">{money(activeInvestedCapital)}</p><p className="mt-3 text-xs text-muted-foreground">{holdings.length} holdings · {financialSnapshot.investments.length} investments</p></article>
      <article className="portfolio-summary overview-gain rounded-lg p-5"><p className="text-xs opacity-80">Profit Balance</p><p className="overview-heading portfolio-total mt-2 tabular-nums">{money(profitBalance)}</p><p className="mt-3 text-xs opacity-80">Realized profits · not spendable</p></article>
      <article className="portfolio-summary overview-portfolio rounded-lg p-5"><p className="flex items-center gap-2 text-xs"><Wallet className="size-3.5" />Main Balance</p><p className="overview-heading portfolio-total mt-2 tabular-nums">{money(balance)}</p><p className="mt-3 text-xs opacity-80">Spendable wallet capital</p></article>
    </div>

    <section className="portfolio-markets border-y border-border bg-card" aria-label="Market holdings and current trading">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-5 sm:px-5"><SectionTitle title="Market Holdings & Current Trading" /><Button variant="link" className="h-8 px-0" onClick={onTrade}>Explore markets<ArrowUpRight /></Button></div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-5">
        <div className="flex min-w-0 gap-1" role="tablist" aria-label="Portfolio trades">{([["positions", "Ongoing", holdings.length + planCounts.ongoing], ["orders", "Pending", planCounts.pending], ["history", "History", history.length + planCounts.history]] as const).map(([id, label, count]) => <Button key={id} role="tab" aria-selected={tab === id} variant="ghost" onClick={() => setTab(id)} className={`portfolio-tab rounded-none px-2 sm:px-4 ${tab === id ? "is-active" : "text-muted-foreground"}`}>{label} ({count})</Button>)}</div>
        <label className="mb-2 flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 sm:w-56"><Search className="size-4 shrink-0 text-muted-foreground" /><input aria-label="Search portfolio" placeholder="Search your portfolio" value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-xs outline-none" />{query && <Button size="icon" variant="ghost" className="size-6" aria-label="Clear search" onClick={() => setQuery("")}><X /></Button>}</label>
      </div>
      <div className="portfolio-table" role="table" aria-label="Portfolio market holdings and trades">
        <div className="portfolio-table-head portfolio-market-row" role="row">{[["Asset / Trade", ""], ["Status", "Market"], ["Invested", "Capital"], ["Entry price", "Market Price"], ["Price now", "Current Market Price"], ["Profit", "Earned"], ["Actions", ""]].map(([title, subtitle]) => <div key={title} role="columnheader">{title}{subtitle && <span>{subtitle}</span>}</div>)}</div>
        {tab === "positions" && heldAssets.filter(h => matches(h.sym, h.name)).map(h => <div key={h.sym} className="portfolio-market-row" role="row">
          <div className="portfolio-row-asset" role="cell"><InstrumentIcon inst={{ sym: h.sym, name: h.name, cls: h.cls, price: h.price, change: 0, digits: 2 }} size={34} /><div><p className="font-semibold">{h.name || h.sym}</p><p className="text-xs text-muted-foreground">{CLASS_LABEL[h.cls]} · {h.sym}</p></div></div>
          <div role="cell" data-label="Status"><span className="portfolio-status">Holding</span><p className="mt-1 text-xs text-muted-foreground">{hide ? "••••" : h.units.toLocaleString("en-US", { maximumFractionDigits: 6 })} units</p></div>
          <div role="cell" data-label="Invested" className="font-semibold tabular-nums">{money(h.costUsd)}</div>
          <div role="cell" data-label="Entry price" className="tabular-nums">{hide ? "••••" : number(h.units > 0 ? h.costUsd / h.units : 0, h.price < 10 ? 4 : 2)}</div>
          <div role="cell" data-label="Price now" className="tabular-nums">{hide ? "••••" : number(h.price, h.price < 10 ? 4 : 2)}</div>
          <div role="cell" data-label="Profit" className={`font-semibold tabular-nums ${h.change >= 0 ? "text-success" : "text-destructive"}`}>{signed(h.change)}</div>
          <div role="cell" className="portfolio-row-actions">{(h.cls === "crypto" || h.cls === "forex") && onConvert && <Button size="sm" variant="outline" onClick={() => onConvert(h.sym)}>Convert</Button>}<Button size="sm" variant="outline" onClick={onTrade}>Trade<ArrowUpRight /></Button></div>
        </div>)}
        {tab === "history" && history.map(a => <div key={a.id} className="portfolio-market-row" role="row">
          <div role="cell" className="portfolio-row-asset"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-primary"><CheckCircle2 className="size-4" /></span><div><p className="font-semibold">{a.title}</p><p className="text-xs text-muted-foreground">{dateLabel(a.ts)}</p></div></div>
          <div role="cell" data-label="Status"><span className="portfolio-status">Closed</span>{a.note && <p className="mt-1 break-words text-xs text-muted-foreground">{a.note}</p>}</div>
          <div role="cell" data-label="Amount" className="font-semibold tabular-nums">{money(a.usd)}</div>
          <div role="cell" data-label="Entry price">—</div><div role="cell" data-label="Price now">—</div>
          <div role="cell" data-label="Profit" className={`font-semibold tabular-nums ${(a.pnl ?? 0) >= 0 ? "text-success" : "text-destructive"}`}>{a.pnl === undefined ? "—" : signed(a.pnl)}</div><div role="cell" className="portfolio-row-actions" />
        </div>)}
        <InvestmentPlans email={email} portfolioView={{ tab, query, hideValues: hide, onCounts: updatePlanCounts }} />
        {(tab === "positions" ? holdings.length + planCounts.ongoing : tab === "orders" ? planCounts.pending : history.length + planCounts.history) === 0 && <Empty icon={tab === "orders" ? <Clock3 /> : tab === "history" ? <CheckCircle2 /> : <Layers3 />} title={tab === "orders" ? "No pending trades" : tab === "history" ? "No past activity yet" : "No market holdings or ongoing trades"} detail="" onTrade={tab === "positions" ? onTrade : undefined} />}
      </div>
      <div className="flex justify-end border-t border-border px-4 py-3 sm:px-5"><Button variant="outline" size="sm" onClick={() => setTab(tab === "history" ? "positions" : "history")}>{tab === "history" ? "Current Trading" : "Trade History"}</Button></div>
    </section>

    <section className="border-t border-border pt-5"><SectionTitle title="Portfolio allocation" /><div className="mt-4 flex h-3 overflow-hidden rounded-full bg-muted" aria-label="Portfolio allocation">{allocation.filter(a => a.value > 0).map(a => <span key={a.cls} style={{ width: `${allocationTotal > 0 ? a.value / allocationTotal * 100 : 0}%`, background: CLASS_COLOR[a.cls] }} />)}</div><div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">{allocation.map(a => <div key={a.cls}><p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="size-2 shrink-0 rounded-full" style={{ background: CLASS_COLOR[a.cls] }} />{a.name}</p><p className="mt-1 text-sm font-semibold tabular-nums">{money(a.value)} <span className="text-xs font-normal text-muted-foreground">{allocationTotal > 0 ? number(Math.max(0, a.value) / allocationTotal * 100, 1) : "0"}%</span></p></div>)}</div></section>
  </section>;
}

function SectionTitle({ title, count }: { title: string; count?: number }) { return <h2 className="overview-heading text-xl">{title}{count !== undefined && <span className="ml-2 font-dm text-xs font-normal text-muted-foreground">({count})</span>}</h2>; }
function Empty({ icon, title, detail, onTrade }: { icon: React.ReactNode; title: string; detail: string; onTrade?: () => void }) { return <div className="flex min-h-44 flex-col items-center justify-center py-6 text-center"><span className="mb-3 grid size-11 place-items-center rounded-full bg-accent text-primary">{icon}</span><p className="text-sm font-semibold">{title}</p>{detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}{onTrade && <Button variant="link" className="mt-2" onClick={onTrade}>Explore investments<ArrowUpRight /></Button>}</div>; }
