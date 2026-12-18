import { useEffect, useMemo, useState } from "react";
import { Activity, TrendingUp, TrendingDown } from "lucide-react";
import { useLiveMarkets } from "@/lib/markets";

const ASSETS = [
  { symbol: "BTC/USD", name: "Bitcoin", base: 76743, volatility: 120, live: "BTC/USDT" },
  { symbol: "ETH/USD", name: "Ethereum", base: 3450, volatility: 18, live: "ETH/USDT" },
  { symbol: "EUR/USD", name: "Euro", base: 1.084, volatility: 0.002, decimals: 4, live: "EUR/USD" },
  { symbol: "GOLD", name: "Gold", base: 2340, volatility: 3, live: "XAU/USD" },
  { symbol: "MSFT", name: "Microsoft", base: 420, volatility: 2, live: "MSFT" },
];


function formatPrice(n: number, decimals = 2) {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function HeroLiveFeed() {
  const [prices, setPrices] = useState(ASSETS.map((a) => a.base));
  const [changes, setChanges] = useState(ASSETS.map(() => 0));
  const [now, setNow] = useState<Date | null>(null);

  // Deterministic seed so server and client render identical markup.
  const history = useMemo(() => {
    const h: number[] = [];
    let v = ASSETS[0].base;
    for (let i = 0; i < 40; i++) {
      v = v + Math.sin(i / 3) * ASSETS[0].volatility * 0.4;
      h.push(v);
    }
    return h;
  }, []);

  const [chartData, setChartData] = useState(history);
  const [seeded, setSeeded] = useState(false);

  const live = useLiveMarkets();

  // Real online market prices drive the numbers; the chart trails the moves.
  useEffect(() => {
    setPrices(ASSETS.map((a, i) => live.find(m => m.sym === a.live)?.price ?? prices[i] ?? a.base));
    setChanges(ASSETS.map((a, i) => live.find(m => m.sym === a.live)?.change ?? changes[i] ?? 0));
    const btc = live.find(m => m.sym === ASSETS[0].live)?.price;
    if (btc) {
      if (!seeded) {
        setSeeded(true);
        setChartData(history.map((v, i) => btc + (v - history[0]) * (btc / ASSETS[0].base)));
      } else {
        setChartData(prev => [...prev.slice(1), btc]);
      }
    }
    setNow(new Date());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);



  const main = ASSETS[0];
  const mainPrice = prices[0];
  const mainChange = changes[0];
  const mainDecimals = 2;

  const min = Math.min(...chartData);
  const max = Math.max(...chartData);
  const range = max - min || 1;
  const width = 600;
  const height = 140;
  const points = chartData
    .map((v, i) => {
      const x = (i / (chartData.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 24) - 12;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div className="relative overflow-hidden rounded-2xl bg-card/40 backdrop-blur-md">
      <div className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Activity className="size-4 text-primary" />
          Live Markets
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          <span suppressHydrationWarning>{now ? now.toLocaleTimeString("en-US", { hour12: false }) : "--:--:--"} UTC</span>
        </div>
      </div>

      <div className="px-5 py-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-sm text-muted-foreground">{main.name}</div>
            <div className="mt-1 text-4xl font-extrabold tracking-tight text-foreground">
              ${formatPrice(mainPrice, mainDecimals)}
            </div>
          </div>
          <div
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ${
              mainChange >= 0
                ? "bg-success/10 text-success"
                : "bg-destructive/10 text-destructive"
            }`}
          >
            {mainChange >= 0 ? (
              <TrendingUp className="size-4" />
            ) : (
              <TrendingDown className="size-4" />
            )}
            {mainChange >= 0 ? "+" : ""}
            {mainChange.toFixed(2)}%
          </div>
        </div>

        <div className="mt-6">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full"
            preserveAspectRatio="none"
            style={{ height: 140 }}
          >
            <defs>
              <linearGradient id="heroChartGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon
              points={`0,${height} ${points} ${width},${height}`}
              fill="url(#heroChartGrad)"
            />
            <polyline
              points={points}
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {ASSETS.slice(1).map((asset, idx) => {
            const price = prices[idx + 1];
            const change = changes[idx + 1];
            const decimals = asset.decimals ?? 2;
            return (
              <div
                key={asset.symbol}
                className="rounded-lg bg-background/60 p-3"
              >
                <div className="text-xs font-medium text-muted-foreground">
                  {asset.symbol}
                </div>
                <div className="mt-1 text-sm font-bold text-foreground">
                  ${formatPrice(price, decimals)}
                </div>
                <div
                  className={`mt-1 text-xs font-medium ${
                    change >= 0 ? "text-success" : "text-destructive"
                  }`}
                >
                  {change >= 0 ? "+" : ""}
                  {change.toFixed(2)}%
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
