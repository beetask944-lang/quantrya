import { useMemo, useState } from "react";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight, ArrowUpFromLine, Copy, Check, Eye, EyeOff, Lock, PiggyBank, PlusCircle, PieChart, TrendingUp } from "lucide-react";
import { Pie, PieChart as AllocationChart, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { AssetLogo, InstrumentIcon } from "@/components/InstrumentIcon";
import { useHoldings } from "@/lib/holdings-store";
import { useActivity, ACTIVITY_LABEL } from "@/lib/asset-history";
import { useAdminStore } from "@/lib/admin-store";
import { currencyRows, usdRate, type Instrument } from "@/lib/markets";
import { DISPLAY_CURRENCIES, type DisplayCurrency } from "@/lib/currency-store";
import { MembershipBadge } from "@/components/MembershipPanel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProfitBalancePanel } from "@/components/ProfitBalancePanel";

type Destination = "trade" | "wallet" | "portfolio" | "lock" | "autoinvest" | "account";
type Props = {
  email: string; name: string; accountId: string; balance: number; profitBalance: number; activeInvestedCapital: number; available: number;
  currency: DisplayCurrency; fxRate: number; hidden: boolean;
  onCurrency: (currency: DisplayCurrency) => void; onHide: () => void;
  onNavigate: (destination: Destination, mode?: "deposit" | "withdraw") => void;
  markets: Instrument[];
};

const allocationColors: Record<string, string> = {
  Cash: "var(--overview-gold)", Profit: "var(--overview-green-light)", Investments: "var(--overview-violet)", Forex: "var(--overview-forex)", Crypto: "var(--overview-blue)",
  Commodities: "var(--overview-coral)", Stocks: "var(--overview-violet)",
  Agriculture: "var(--overview-agriculture)", "Real Estate": "var(--overview-realestate)",
};
const labels: Record<string, string> = { forex: "Forex", crypto: "Crypto", commodities: "Commodities", stocks: "Stocks" };

export function DashboardOverview({ email, name, accountId, balance, profitBalance, activeInvestedCapital, available, currency, fxRate, hidden, onCurrency, onHide, onNavigate, markets }: Props) {
  const { holdings } = useHoldings(email);
  const activity = useActivity(email);
  const { payments, trades, holdingPnl } = useAdminStore();
  const myHoldingPnl = holdingPnl[email.toLowerCase().trim()] ?? {};
  const [copied, setCopied] = useState(false);
  const key = email.toLowerCase().trim();
  const mine = trades.filter(t => t.email?.toLowerCase().trim() === key);
  const open = mine.filter(t => t.status === "open" || t.status === "pending");
  const currencies = useMemo(() => currencyRows(markets), [markets]);
  const [transferOpen, setTransferOpen] = useState(false);
  const held = holdings.map(h => {
    const market = markets.find(m => m.sym === h.sym);
    const rate = market?.price ?? usdRate(currencies, h.sym);
    return { ...h, value: h.units * rate + (myHoldingPnl[h.sym] ?? 0), cls: market?.cls ?? "forex" };
  });
  const tradeValue = open.reduce((sum, t) => sum + t.qty * t.price, 0);
  const invested = held.reduce((sum, h) => sum + h.costUsd, 0) + tradeValue + activeInvestedCapital;
  const portfolioValue = balance + invested + profitBalance;
  const total = portfolioValue;
  const symbol = DISPLAY_CURRENCIES.find(c => c.code === currency)?.symbol ?? "$";
  const money = (value: number) => hidden ? "••••" : `${symbol}${(value * fxRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  // Bucket every holding/trade into one of the seven categories; agriculture and
  // real-estate instruments are tagged via investmentCategory on the market row.
  const categoryOf = (sym: string, fallback: string) => {
    const market = markets.find(m => m.sym === sym);
    if (market?.investmentCategory === "agriculture") return "Agriculture";
    if (market?.investmentCategory === "real-estate") return "Real Estate";
    return labels[market?.cls ?? fallback] ?? "Crypto";
  };
  const allocation = Object.keys(allocationColors).map(label => ({
    name: label,
    value: label === "Cash" ? balance : label === "Profit" ? profitBalance
      : label === "Investments" ? activeInvestedCapital
        : held.filter(h => categoryOf(h.sym, h.cls) === label).reduce((sum, h) => sum + h.costUsd, 0)
          + open.filter(t => categoryOf(t.symbol, "crypto") === label).reduce((sum, t) => sum + t.qty * t.price, 0),
  }));
  // Per-asset distribution: every product the user has money in, with its share.
  const assetRows = [
    ...(balance > 0 ? [{ sym: "CASH", name: "Main Balance", cls: "cash" as const, value: balance }] : []),
    ...(profitBalance > 0 ? [{ sym: "PROFIT", name: "Profit Balance", cls: "profit" as const, value: profitBalance }] : []),
    ...(activeInvestedCapital > 0 ? [{ sym: "INVESTMENTS", name: "Active investments", cls: "investments" as const, value: activeInvestedCapital }] : []),
    ...held.map(h => ({ sym: h.sym, name: h.name, cls: h.cls, value: h.costUsd })),
    ...open.map(t => {
      const market = markets.find(m => m.sym === t.symbol);
      return { sym: t.symbol, name: `${market?.name ?? t.symbol} (${t.side.toLowerCase()} trade)`, cls: market?.cls ?? "crypto", value: t.qty * t.price };
    }),
  ].filter(r => r.value > 0.004).sort((a, b) => b.value - a.value);
  const picked = ["BTC/USDT", "ETH/USDT", "AAPL"].map(sym => markets.find(m => m.sym === sym)).filter((m): m is Instrument => Boolean(m));
  const recent = [
    ...payments.filter(p => p.email.toLowerCase().trim() === key).map(p => ({
      id: `payment-${p.id}`, title: p.type === "deposit" ? "Deposit" : "Withdrawal", date: p.createdAt,
      detail: `${p.method} · ${p.reference}`, amount: p.type === "deposit" ? p.amount : -p.amount,
      status: p.status, destination: "wallet" as Destination,
    })),
    ...activity.map(a => ({ id: `activity-${a.id}`, title: ACTIVITY_LABEL[a.kind], date: a.ts,
      detail: `${a.sym}${a.note ? ` · ${a.note}` : ""}`, amount: ["sell", "convert-out", "trade-closed"].includes(a.kind) ? a.usd : -a.usd,
      status: "", destination: "portfolio" as Destination,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 6);

  async function copyId() {
    try { await navigator.clipboard.writeText(accountId); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard unavailable */ }
  }

  return <div className="overview-content space-y-5">
    <div className="hidden md:block">
      <h1 className="overview-heading text-3xl">Overview</h1>
      <p className="mt-1 text-sm text-muted-foreground">Hello, {name.split(" ")[0]}. Here’s how your money is doing.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <MembershipBadge email={email} onClick={() => onNavigate("account")} />
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs">
          <span className="text-muted-foreground">Account ID</span><span className="font-mono font-semibold">{accountId}</span>
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={copyId}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
        </span>
      </div>
    </div>

    <div className="md:hidden">
      <MembershipBadge email={email} onClick={() => onNavigate("account")} />
    </div>

    <div className="grid grid-cols-2 gap-3 md:grid-cols-[1.6fr_1fr_1fr] md:gap-4">
      <article className="overview-wallet col-span-2 min-w-0 rounded-lg p-5 md:col-span-1 md:p-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <p className="text-sm opacity-80">Main Balance</p>
          <div className="flex items-center gap-0.5">
            {DISPLAY_CURRENCIES.map(c => <Button key={c.code} variant="ghost" size="sm" title={c.name} aria-pressed={currency === c.code} onClick={() => onCurrency(c.code)} className={`overview-currency h-7 gap-1 px-1.5 text-[10px] ${currency === c.code ? "is-active" : ""}`}><AssetLogo code={c.code} size={12} />{c.code}</Button>)}
            <Button size="icon" variant="ghost" className="overview-currency size-7" aria-label={hidden ? "Show balance" : "Hide balance"} title={hidden ? "Show balance" : "Hide balance"} onClick={onHide}>{hidden ? <Eye /> : <EyeOff />}</Button>
          </div>
        </div>
        <p className="overview-heading overview-balance mt-3 tabular-nums">{money(balance)}</p>
        <p className="mt-1 text-xs opacity-80">{money(available)} available</p>
        <div className="mt-5 flex gap-2">
          <Button className="overview-deposit h-10 px-5 font-semibold" onClick={() => onNavigate("wallet", "deposit")}>Deposit</Button>
          <Button variant="outline" className="overview-withdraw h-10 px-5 font-semibold" onClick={() => onNavigate("wallet", "withdraw")}>Withdraw</Button>
        </div>
      </article>
      <article className="overview-portfolio min-w-0 rounded-lg p-4 md:p-5">
        <p className="text-xs font-medium opacity-90">Portfolio value</p>
        <p className="overview-heading overview-stat mt-1 tabular-nums">{money(portfolioValue)}</p>
        <p className="mt-1 text-xs opacity-90">{money(invested)} invested</p>
        <p className="mt-4 hidden text-xs md:block">{open.length} open trades · {holdings.length} holdings</p>
      </article>
      <article className="overview-gain min-w-0 rounded-lg p-4 md:p-5">
        <p className="text-xs font-medium opacity-90">Profit Balance</p>
        <p className="overview-heading overview-stat mt-1 tabular-nums">{money(profitBalance)}</p>
        <p className="mt-1 flex items-center gap-1 text-xs opacity-90"><TrendingUp className="size-3" />Realized profit · separate from Main Balance</p>
        <Button size="sm" variant="secondary" className="mt-3 h-8" onClick={() => setTransferOpen(true)}>Transfer to Main Balance</Button>
      </article>
    </div>

    <div className="grid grid-cols-4 gap-2 md:gap-4">
      {([{ label: "Invest", icon: PlusCircle, to: "trade" }, { label: "Deposit", icon: ArrowDownToLine, to: "wallet", mode: "deposit" }, { label: "Withdraw", icon: ArrowUpFromLine, to: "wallet", mode: "withdraw" }, { label: "Holdings", icon: PieChart, to: "portfolio" }] as const).map(action =>
        <Button key={action.label} variant="outline" className="overview-action h-24 min-w-0 flex-col gap-2 px-1 md:h-20" onClick={() => onNavigate(action.to, "mode" in action ? action.mode : undefined)}><action.icon className="size-6 text-primary" /><span className="text-xs md:text-sm">{action.label}</span></Button>)}
    </div>

    <section className="overview-section">
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="overview-heading text-xl">Picked for you</h2><Button variant="link" size="sm" onClick={() => onNavigate("trade")}>See all</Button></div>
      <div className="grid gap-3 md:grid-cols-3">
        {picked.map(m => <Button key={m.sym} variant="outline" className="overview-market h-auto min-w-0 justify-start gap-3 p-3 text-left" onClick={() => onNavigate("trade")}>
          <InstrumentIcon inst={m} size={36} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{m.name}</span><span className="block text-xs font-normal text-muted-foreground">{labels[m.cls]} · ${m.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span></span><span className={`shrink-0 text-xs font-semibold ${m.change >= 0 ? "text-success" : "text-destructive"}`}>{m.change >= 0 ? "+" : ""}{m.change.toFixed(2)}%</span>
        </Button>)}
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <Button variant="ghost" className="overview-feature h-14 justify-start gap-3 px-3" onClick={() => onNavigate("lock")}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><Lock /></span><span className="text-left"><span className="block text-sm font-semibold">Quantyra Lock</span><span className="block text-xs font-normal text-muted-foreground">Lock funds in your wallet</span></span></Button>
        <Button variant="ghost" className="overview-feature h-14 justify-start gap-3 px-3" onClick={() => onNavigate("autoinvest")}><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary"><PiggyBank /></span><span className="text-left"><span className="block text-sm font-semibold">Auto Invest</span><span className="block text-xs font-normal text-muted-foreground">Your AI investments</span></span></Button>
      </div>
    </section>

    <div className="grid items-stretch gap-5 lg:grid-cols-[0.9fr_1.2fr]">
      <section className="overview-section">
        <h2 className="overview-heading text-xl">Where your money is</h2>
        <div className="relative mx-auto my-4 h-56 w-full max-w-80">
          <ResponsiveContainer width="100%" height="100%"><AllocationChart><Pie data={total > 0 ? allocation.filter(a => a.value > 0) : [{ name: "No funds", value: 1 }]} dataKey="value" innerRadius={73} outerRadius={100} stroke="var(--card)" strokeWidth={2} isAnimationActive={false}>{(total > 0 ? allocation.filter(a => a.value > 0) : [{ name: "No funds", value: 1 }]).map(a => <Cell key={a.name} fill={allocationColors[a.name] ?? "var(--border)"} />)}</Pie>{!hidden && total > 0 && <Tooltip formatter={(v: number) => money(v)} />}</AllocationChart></ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><p className="text-xs text-muted-foreground">Total</p><p className="overview-heading mt-1 max-w-36 break-words text-center text-xl">{money(total)}</p></div>
        </div>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">{allocation.map(a => <span key={a.name} className="inline-flex items-center gap-1.5"><span className={`overview-dot allocation-${a.name.toLowerCase().replace(/\s+/g, "-")}`} />{a.name} <span>{total > 0 ? Math.round(a.value / total * 100) : 0}%</span></span>)}</div>
        <div className="mt-4 max-h-64 space-y-1 overflow-y-auto border-t border-border pt-3">
          {assetRows.length === 0 ? <p className="py-3 text-center text-xs text-muted-foreground">No funds distributed yet — make a deposit to get started.</p> : assetRows.map(r => {
            const market = markets.find(m => m.sym === r.sym);
            const pct = total > 0 ? (r.value / total * 100) : 0;
            return <div key={`${r.sym}-${r.name}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50">
              {r.cls === "cash" || r.cls === "profit" || r.cls === "investments" ? <span className={`grid size-8 place-items-center rounded-full bg-accent text-xs font-bold ${r.cls === "profit" ? "text-success" : "text-primary"}`}>{r.cls === "cash" ? symbol : r.cls === "profit" ? "%" : "I"}</span> : <InstrumentIcon inst={market ?? { sym: r.sym, name: r.name, cls: r.cls as Instrument["cls"], price: 0, change: 0, digits: 2 }} size={32} />}
              <div className="min-w-0"><p className="truncate text-sm font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.cls === "cash" ? "Main Balance" : r.cls === "profit" ? "Realized profits" : r.cls === "investments" ? "Active invested capital" : labels[r.cls] ?? r.cls} · {pct < 0.1 && pct > 0 ? "<0.1" : pct.toFixed(1)}%</p></div>
              <p className="text-sm font-semibold tabular-nums">{money(r.value)}</p>
            </div>;
          })}
        </div>
      </section>
      <section className="overview-section">
        <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="overview-heading text-xl">Recent activity</h2><Button variant="link" size="sm" onClick={() => onNavigate("wallet")}>View all</Button></div>
        {recent.length === 0 ? <div className="flex min-h-60 flex-col items-center justify-center text-center"><span className="mb-3 grid size-12 place-items-center rounded-full bg-muted text-primary"><ArrowDownLeft className="size-5" /></span><p className="text-sm font-semibold">No activity yet</p><p className="mt-1 text-xs text-muted-foreground">Your transactions will appear here.</p><Button variant="link" className="mt-2" onClick={() => onNavigate("wallet", "deposit")}>Make a deposit</Button></div> : <ul>{recent.map(r => <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border py-4 last:border-0">
          <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary">{r.amount >= 0 ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}</span><div className="min-w-0"><p className="text-sm font-semibold">{r.title}</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{new Date(r.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {r.detail}</p></div></div>
          <div className="text-right"><p className={`text-sm font-semibold tabular-nums ${r.amount >= 0 && r.status !== "pending" && r.status !== "rejected" ? "text-success" : "text-foreground"}`}>{r.amount >= 0 ? "+" : "−"}{money(Math.abs(r.amount))}</p><Button variant="link" className="h-5 px-0 text-[10px] capitalize" onClick={() => onNavigate(r.destination)}>{r.status || "Details"}</Button></div>
        </li>)}</ul>}
      </section>
    </div>
    <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>Transfer Profit Balance</DialogTitle>
          <DialogDescription>Requests are reviewed by an administrator. Approved transfers move to Main Balance.</DialogDescription>
        </DialogHeader>
        <ProfitBalancePanel email={email} balance={profitBalance} hidden={hidden} />
      </DialogContent>
    </Dialog>
  </div>;
}