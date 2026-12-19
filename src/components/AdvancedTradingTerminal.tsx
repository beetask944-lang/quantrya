import { useState } from "react";
import { ArrowUpRight, Bot, ChartNoAxesCombined, ChevronRight, Expand, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { useHoldings } from "@/lib/holdings-store";
import { useAdminStore } from "@/lib/admin-store";
import { fmt, currencyRows, type Instrument } from "@/lib/markets";

const CHART_SYMBOLS: Record<string, string> = { "XAU/USD": "OANDA:XAUUSD", "XAG/USD": "OANDA:XAGUSD", "WTI": "TVC:USOIL", "BRENT": "TVC:UKOIL", "NATGAS": "NYMEX:NG1!", COFFEE: "ICEUS:KC1!", COCOA: "ICEUS:CC1!", WHEAT: "CBOT:ZW1!", VNQ: "AMEX:VNQ", SCHH: "AMEX:SCHH", REET: "AMEX:REET" };
function chartSymbol(inst: Instrument) {
  if (CHART_SYMBOLS[inst.sym]) return CHART_SYMBOLS[inst.sym];
  if (inst.cls === "crypto") return `BINANCE:${inst.sym.replace("/", "")}`;
  if (inst.cls === "forex") return `FX:${inst.sym.replace("/", "")}`;
  return `NASDAQ:${inst.sym}`;
}
export function AdvancedTradingTerminal({ markets, category, balance, email, onAction, onBot }: {
  markets: Instrument[]; category: string; balance: number; email: string;
  onAction: (inst: Instrument, side: "BUY" | "SELL", mode: "spot" | "futures", amount: string) => void;
  onBot: () => void;
}) {
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [interval, setInterval] = useState("60");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [mode, setMode] = useState<"spot" | "futures">("spot");
  const [amount, setAmount] = useState("100");
  const [expanded, setExpanded] = useState(false);
  const { unitsOf } = useHoldings(email);
  const store = useAdminStore();
  const options = markets.filter(i => i.cls === category && !i.catalogHidden);
  const selected = options.find(i => i.sym === symbol) ?? options[0];
  if (!selected) return <p className="py-8 text-sm text-muted-foreground">Market quotes are loading.</p>;
  const mine = store.trades.filter(t => t.email?.toLowerCase() === email.toLowerCase());
  const recent = [...mine].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);
  const botTrades = mine.filter(t => t.source === "ai-bot");
  const botClosed = botTrades.filter(t => t.status === "closed");
  const winRate = botClosed.length ? botClosed.filter(t => t.pnl > 0).length / botClosed.length * 100 : 0;
  const profit = mine.reduce((sum, t) => sum + t.pnl, 0);
  const held = unitsOf(selected.sym);
  const available = side === "SELL" && selected.cls === "crypto" && mode === "spot" ? held : balance;
  const blocked = selected.price <= 0 || (side === "SELL" && selected.cls === "crypto" && mode === "spot" && held <= 0);
  const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const chartUrl = `https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(chartSymbol(selected))}&interval=${interval}&theme=light&style=1&timezone=Etc%2FUTC&withdateranges=1&hide_side_toolbar=0&allow_symbol_change=0&save_image=0&locale=en`;
  const forex = markets.filter(i => ["EUR/USD", "GBP/USD", "USD/JPY", "GBP/JPY"].includes(i.sym));
  function submit() {
    const base = selected.sym.split("/")[0];
    const currency = base === "USD" ? selected.sym.split("/")[1] : base;
    const actual = selected.cls === "forex" ? currencyRows(markets).find(c => c.sym === currency) ?? selected : selected;
    onAction(actual, side, mode, amount);
  }
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{options.slice(0, 4).map(i => <Button key={i.sym} variant="outline" onClick={() => setSymbol(i.sym)} className={`terminal-quote h-auto min-w-0 justify-start gap-2 p-3 ${selected.sym === i.sym ? "border-primary" : ""}`}><InstrumentIcon inst={i} size={28} /><span className="min-w-0 flex-1 text-left"><span className="block text-[10px] text-muted-foreground">{i.sym}</span><span className="block truncate text-sm font-bold tabular-nums">{fmt(i.price, i.digits)}</span></span><span className={`text-[10px] ${i.change >= 0 ? "text-success" : "text-destructive"}`}>{i.change >= 0 ? "+" : ""}{i.change.toFixed(2)}%</span></Button>)}</div>
    <div className="grid grid-cols-2 divide-x divide-border rounded-lg border border-border bg-card xl:grid-cols-4">{forex.map(i => <Button key={i.sym} variant="ghost" onClick={() => { if (category === "forex") setSymbol(i.sym); }} className="h-auto min-w-0 justify-start gap-2 rounded-none p-3"><InstrumentIcon inst={i} size={24} /><span className="text-left"><span className="block text-[10px] text-muted-foreground">{i.sym}</span><span className="text-xs font-bold">{fmt(i.price, i.digits)}</span><span className={`ml-2 text-[10px] ${i.change >= 0 ? "text-success" : "text-destructive"}`}>{i.change >= 0 ? "+" : ""}{i.change.toFixed(2)}%</span></span></Button>)}</div>
    <div className={`terminal-workspace ${expanded ? "terminal-expanded" : ""}`}>
      <section className="terminal-chart min-w-0 overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center gap-2 border-b border-border p-2"><InstrumentIcon inst={selected} size={23} /><select aria-label="Chart market" value={selected.sym} onChange={e => setSymbol(e.target.value)} className="min-w-0 flex-1 bg-card text-xs font-semibold outline-none">{options.map(i => <option key={i.sym} value={i.sym}>{i.sym} · {i.name}</option>)}</select><Button size="icon" variant="ghost" className="size-7" title={expanded ? "Exit expanded chart" : "Expand chart"} aria-label={expanded ? "Exit expanded chart" : "Expand chart"} onClick={() => setExpanded(v => !v)}><Expand /></Button></div>
        <div className="flex items-center gap-1 border-b border-border px-2 py-1">{[["60", "1H"], ["240", "4H"], ["D", "1D"], ["W", "1W"], ["M", "1M"]].map(([id, label]) => <Button key={id} variant={interval === id ? "secondary" : "ghost"} size="sm" className="h-7 px-2 text-[10px]" onClick={() => setInterval(id)}>{label}</Button>)}<span className="ml-auto text-[10px] text-muted-foreground">{selected.name}</span></div>
        <iframe key={`${selected.sym}-${interval}`} title={`${selected.sym} live market chart`} src={chartUrl} className="terminal-chart-frame w-full border-0" loading="eager" allowFullScreen />
        <div className="flex justify-between border-t border-border px-3 py-2 text-[10px] text-muted-foreground"><span>Market chart · TradingView</span><span>UTC</span></div>
      </section>
      <section className="terminal-order flex min-w-0 flex-col rounded-lg border border-border bg-card p-3">
        <div className="grid grid-cols-2 gap-1 rounded-md border border-border p-1">{(["BUY", "SELL"] as const).map(s => <Button key={s} variant="ghost" className={`h-8 ${side === s ? s === "BUY" ? "invest-buy" : "bg-destructive text-destructive-foreground" : "text-muted-foreground"}`} onClick={() => setSide(s)}>{s === "BUY" ? "Buy" : "Sell"}</Button>)}</div>
        <label className="mt-4 text-[10px] text-muted-foreground" htmlFor="terminal-order-mode">Order type</label><select id="terminal-order-mode" aria-label="Order type" value={selected.cls === "crypto" ? mode : "spot"} onChange={e => setMode(e.target.value as typeof mode)} className="mt-1 h-9 w-full rounded-md border border-input bg-muted px-2 text-xs"><option value="spot">Market · spot (instant)</option>{selected.cls === "crypto" && <option value="futures">Futures · timed</option>}</select>
        <label className="mt-4 text-[10px] text-muted-foreground" htmlFor="terminal-amount">Amount ({side === "SELL" && selected.cls === "crypto" && mode === "spot" ? selected.sym.split("/")[0] : "USD"})</label><input id="terminal-amount" aria-label="Order amount" type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-input bg-muted px-2 text-sm font-semibold" />
        <p className="mt-2 break-words text-[10px] text-muted-foreground">{side === "SELL" && selected.cls === "crypto" && mode === "spot" ? `≈ ${money(Number(amount) * selected.price)}` : `≈ ${selected.price > 0 ? (Number(amount) / selected.price).toLocaleString("en-US", { maximumFractionDigits: 6 }) : "—"} ${selected.sym.split("/")[0]}`}</p>
        <input aria-label="Allocation percentage" type="range" min="0" max="100" value={available > 0 ? Math.min(100, Number(amount) / available * 100) : 0} onChange={e => setAmount((available * Number(e.target.value) / 100).toFixed(2))} className="mt-4 w-full accent-primary" />
        <div className="mt-2 grid grid-cols-4 gap-1">{[25, 50, 75, 100].map(n => <Button key={n} size="sm" variant="outline" className="h-6 px-0 text-[10px]" onClick={() => setAmount((available * n / 100).toFixed(2))}>{n}%</Button>)}</div>
        <dl className="mt-4 space-y-2 text-[10px]"><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Price now</dt><dd className="font-semibold">{fmt(selected.price, selected.digits)}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Available</dt><dd className="font-semibold">{money(balance)}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Held</dt><dd className="font-semibold">{held.toLocaleString("en-US", { maximumFractionDigits: 6 })}</dd></div><div className="flex justify-between gap-2"><dt className="text-muted-foreground">Order</dt><dd>{mode === "futures" && selected.cls === "crypto" ? "Timed contract" : "Market"}</dd></div></dl>
        {blocked && <p className="mt-3 text-[10px] text-destructive">{selected.price <= 0 ? "Live quote unavailable" : "No holdings available to sell"}</p>}
        <Button disabled={blocked || !(Number(amount) > 0)} className={`mt-6 w-full ${side === "BUY" ? "invest-buy" : "bg-destructive text-destructive-foreground"}`} onClick={submit}>{side === "BUY" ? "Buy" : "Sell"} {selected.sym.split("/")[0]}</Button>
        {selected.cls === "forex" && <Button variant="link" size="sm" className="mt-1" onClick={submit}>Currency exchange<ChevronRight /></Button>}
      </section>
      <aside className="terminal-bot flex min-w-0 flex-col rounded-lg border border-border bg-card p-4"><div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-md bg-accent text-primary"><Bot className="size-4" /></span><div><h2 className="text-sm font-semibold">AI Trading Bot</h2><p className="text-[10px] text-muted-foreground">{store.trading.aiBot.enabled ? "Available" : "Currently unavailable"}</p></div></div><div className="mt-5 border-y border-border py-4"><p className="text-[10px] text-muted-foreground">Strategy</p><p className="mt-1 text-sm font-semibold capitalize">{store.trading.aiBot.strategy}</p></div><dl className="mt-4 space-y-4 text-xs"><div><dt className="text-[10px] text-muted-foreground">Trade frequency</dt><dd className="mt-1 font-semibold">{store.trading.aiBot.tradesPerDay} / day</dd></div><div><dt className="text-[10px] text-muted-foreground">Maximum per trade</dt><dd className="mt-1 font-semibold">{money(store.trading.aiBot.maxTradeAmount)}</dd></div><div><dt className="text-[10px] text-muted-foreground">Bot trades</dt><dd className="mt-1 font-semibold">{botTrades.length}</dd></div></dl><Button disabled={!store.trading.aiBot.enabled} className="invest-primary mt-auto w-full" onClick={onBot}>Configure AI Bot<ArrowUpRight /></Button></aside>
    </div>
    <div className="grid gap-3 lg:grid-cols-[1fr_1.3fr_1fr]"><section className="rounded-lg border border-border bg-card p-4"><h2 className="text-xs font-semibold">Live Market Overview <span className="ml-1 text-success">• Live</span></h2><div className="mt-5 grid grid-cols-2 gap-4"><div><Wallet className="size-4 text-primary" /><p className="mt-2 text-[10px] text-muted-foreground">Available</p><p className="text-sm font-semibold">{money(balance)}</p></div><div><ChartNoAxesCombined className="size-4 text-primary" /><p className="mt-2 text-[10px] text-muted-foreground">Profit</p><p className={`text-sm font-semibold ${profit >= 0 ? "text-success" : "text-destructive"}`}>{money(profit)}</p></div></div></section><section className="rounded-lg border border-border bg-card p-4"><h2 className="text-xs font-semibold">Recent Trades</h2>{recent.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">No trades yet.</p> : <ul className="mt-3 divide-y divide-border">{recent.map(t => <li key={t.id} className="flex justify-between gap-2 py-2 text-xs"><span className="font-semibold">{t.symbol} · {t.side}</span><span className="capitalize text-muted-foreground">{t.status}</span></li>)}</ul>}</section><section className="rounded-lg border border-border bg-card p-4"><h2 className="text-xs font-semibold">AI Bot Performance</h2><div className="mt-4 flex gap-4"><div className="grid size-20 shrink-0 place-items-center rounded-full border-8 border-accent"><span className="text-lg font-semibold">{winRate.toFixed(0)}%</span></div><dl className="flex-1 space-y-2 text-[10px]"><div className="flex justify-between"><dt className="text-muted-foreground">Total trades</dt><dd>{botTrades.length}</dd></div><div className="flex justify-between"><dt className="text-muted-foreground">Closed trades</dt><dd>{botClosed.length}</dd></div><div className="flex justify-between"><dt className="text-muted-foreground">Profit</dt><dd>{money(botTrades.reduce((sum, t) => sum + t.pnl, 0))}</dd></div></dl></div></section></div>
  </div>;
}