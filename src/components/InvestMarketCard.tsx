import { Button } from "@/components/ui/button";
import { InstrumentIcon } from "@/components/InstrumentIcon";
import { fmt, type Instrument } from "@/lib/markets";
import { ProductPhoto } from "@/components/ProductPhoto";
const labels = { crypto: "Crypto", forex: "Forex", commodities: "Commodities", stocks: "Stocks", agriculture: "Agriculture", "real-estate": "Real Estate" };
export function InvestMarketCard({ inst, held = 0, onInvest, onBuy, onSell, investLabel = "Invest", sellDisabled = false, investDisabled = false }: {
  inst: Instrument; held?: number; onInvest: () => void;
  // Buy/Sell buttons appear only on the dedicated buy/sell desks (crypto and
  // forex panels); the Invest page cards show Invest alone.
  onBuy?: () => void; onSell?: () => void;
  investLabel?: string; sellDisabled?: boolean; investDisabled?: boolean;
}) {
  const category = inst.investmentCategory ?? inst.cls;
  const quoted = Number.isFinite(inst.price) && inst.price > 0;
  const investActionClass = investLabel === "Convert" ? "trade-action-convert" : "trade-action-invest";
  return <article className="invest-market-card min-w-0 overflow-hidden rounded-lg border border-border bg-card">
    <div className="relative">
      <ProductPhoto inst={inst} className="aspect-[8/5] w-full" />
      <span className="absolute bottom-3 right-3 rounded-md bg-card px-2 py-1 text-[10px] font-semibold">{labels[category]}</span>
    </div>
    <div className="px-4 pb-4">
      <div className="relative -mt-5 mb-2 w-fit rounded-md border-4 border-card bg-card"><InstrumentIcon inst={inst} size={40} /></div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h3 className="overview-heading truncate text-lg" title={inst.name}>{inst.name}</h3><span className="text-[10px] text-muted-foreground">{inst.sym}</span></div>
      <p className="mt-1 text-xs text-muted-foreground">{held > 0 ? `${held.toLocaleString(undefined, { maximumFractionDigits: 6 })} held` : inst.description || (category === "real-estate" ? "Listed property fund · USD" : category === "agriculture" ? `Agricultural futures · ${inst.unit ?? "USD"}` : `${labels[category]} · USD`)}</p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border pt-3"><div><p className="text-[10px] text-muted-foreground">Market</p><p className="text-xs font-semibold">{inst.cls === "forex" ? "Currency exchange" : inst.cls === "crypto" ? "Crypto" : "Investment"}</p></div><div className="text-right"><p className="text-[10px] text-muted-foreground">Price now</p><p className="text-sm font-bold tabular-nums">{quoted ? `$${fmt(inst.price, inst.digits)}` : "Quote unavailable"}</p></div></div>
      {onBuy && onSell
        ? <div className="mt-3 grid grid-cols-3 gap-2"><Button className="trade-action-buy px-1 text-xs" onClick={onBuy} disabled={!quoted}>Buy</Button><Button className={`${investActionClass} px-1 text-xs`} onClick={onInvest} disabled={investDisabled || !quoted}>{investLabel}</Button><Button variant="destructive" className="trade-action-sell px-1 text-xs" onClick={onSell} disabled={sellDisabled || !quoted}>Sell</Button></div>
        : <div className="mt-3"><Button className={`${investActionClass} w-full px-1 text-xs`} onClick={onInvest} disabled={investDisabled || !quoted}>{investLabel}</Button></div>}
    </div>
  </article>;
}