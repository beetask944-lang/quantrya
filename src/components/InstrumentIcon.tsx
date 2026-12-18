import type { Instrument } from "@/lib/markets";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { safeProductImageSource } from "@/lib/product-images";
import "flag-icons/css/flag-icons.min.css";

const FLAG: Record<string, string> = {
  EUR: "eu",
  USD: "us",
  GBP: "gb",
  JPY: "jp",
  CHF: "ch",
  AUD: "au",
  CAD: "ca",
  NZD: "nz",
  KES: "ke",
  ZAR: "za",
  SGD: "sg",
  HKD: "hk",
  CNY: "cn",
  INR: "in",
  NOK: "no",
  SEK: "se",
  MXN: "mx",
  TRY: "tr",
  AED: "ae",
  SAR: "sa",
  NGN: "ng",
  GHS: "gh",
  TZS: "tz",
  UGX: "ug",
};

const COMMODITY_IMAGE: Record<string, string> = {
  "XAU/USD": "/images/commodities/gold.png",
  "XAG/USD": "/images/commodities/silver.png",
  "XPT/USD": "/images/commodities/platinum.png",
  WTI: "/images/commodities/wti.png",
  BRENT: "/images/commodities/brent.png",
  NATGAS: "/images/commodities/natgas.png",
  COPPER: "/images/commodities/copper.png",
  COFFEE: "/images/commodities/coffee.png",
  COCOA: "/images/commodities/cocoa.png",
  WHEAT: "/images/commodities/wheat.png",
};

const BRAND: Record<string, string> = {
  BTC: "#f7931a",
  ETH: "#627eea",
  USDT: "#26a17b",
  BNB: "#c99400",
  SOL: "#6d44d8",
  XRP: "#23292f",
  ADA: "#0033ad",
  DOGE: "#c2a633",
  TON: "#0098ea",
  MATIC: "#8247e5",
  AAPL: "#111827",
  AMZN: "#ff9900",
  TSLA: "#cc0000",
  NVDA: "#76b900",
  MSFT: "#0078d4",
  EUR: "#174ea6",
  USD: "#16834b",
  GBP: "#7e22ce",
  JPY: "#c62828",
  CHF: "#d32f2f",
  AUD: "#0066a1",
  CAD: "#c62828",
  NZD: "#1d4ed8",
  XAU: "#b7791f",
  XAG: "#64748b",
  XPT: "#475569",
  WTI: "#a16207",
  BRENT: "#92400e",
  COFFEE: "#78350f",
  COCOA: "#6b3f2a",
  WHEAT: "#b7791f",
};

function Monogram({ code, size }: { code: string; size: number }) {
  return (
    <svg viewBox="0 0 100 100" className="size-full" role="img" aria-label={`${code} market icon`}>
      <rect width="100" height="100" rx="50" fill={BRAND[code] ?? "#64748b"} />
      <text
        x="50"
        y="53"
        fill="#fff"
        fontFamily="system-ui, sans-serif"
        fontSize={Math.max(28, Math.min(42, size * 0.85))}
        fontWeight="700"
        textAnchor="middle"
        dominantBaseline="middle"
      >
        {code.slice(0, 3)}
      </text>
    </svg>
  );
}

function CurrencyBadge({ code, size }: { code: string; size: number }) {
  const flag = FLAG[code];
  return (
    <span
      role={flag ? "img" : undefined}
      aria-label={flag ? `${code} flag` : undefined}
      className="grid size-full place-items-center overflow-hidden rounded-full ring-1 ring-border bg-background"
    >
      {flag ? (
        <span aria-hidden="true" className={`fi fi-${flag} fis block size-full rounded-full`} />
      ) : (
        <Monogram code={code} size={size} />
      )}
    </span>
  );
}

/** Market icons are rendered locally so quotes remain recognizable offline. */
export function InstrumentIcon({ inst, size = 40 }: { inst: Instrument; size?: number }) {
  const box = { width: size, height: size } as const;
  const logo = inst.logo ? safeProductImageSource(inst.logo) : "";

  if (logo) {
    return (
      <span
        className="grid shrink-0 place-items-center overflow-hidden rounded-md bg-background p-0.5 ring-1 ring-border"
        style={box}
      >
        <ImageWithFallback
          src={logo}
          alt={`${inst.name} logo`}
          className="size-full min-h-0 object-contain"
          fallback={<Monogram code={inst.sym} size={size} />}
        />
      </span>
    );
  }

  if (inst.cls === "forex") {
    const [base, quote] = inst.sym.split("/");
    const d = Math.round(size * 0.68);
    if (!quote) {
      return (
        <div className="shrink-0 overflow-hidden rounded-full" style={box}>
          <CurrencyBadge code={base} size={size} />
        </div>
      );
    }
    return (
      <div className="relative shrink-0" style={box}>
        <span
          className="absolute left-0 top-0 overflow-hidden rounded-full"
          style={{ width: d, height: d }}
        >
          <CurrencyBadge code={base} size={d} />
        </span>
        <span
          className="absolute bottom-0 right-0 overflow-hidden rounded-full ring-2 ring-background"
          style={{ width: d, height: d }}
        >
          <CurrencyBadge code={quote} size={d} />
        </span>
      </div>
    );
  }

  const code =
    inst.cls === "commodities"
      ? inst.sym.replace("/USD", "")
      : inst.cls === "crypto"
        ? inst.sym.split("/")[0]
        : inst.sym;

  const commodityImage = inst.cls === "commodities" ? COMMODITY_IMAGE[inst.sym] : undefined;
  if (commodityImage) {
    return (
      <span
        className="inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted ring-1 ring-border"
        style={box}
      >
        <ImageWithFallback
          src={commodityImage}
          alt={`${inst.name} icon`}
          className="size-full object-contain"
          fallback={<Monogram code={code} size={size} />}
        />
      </span>
    );
  }

  return (
    <span
      className="inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted ring-1 ring-border"
      style={box}
    >
      <Monogram code={code} size={size} />
    </span>
  );
}

export default InstrumentIcon;

/** Standalone local badge for a bare asset code used by the ticker and earn panels. */
export function AssetLogo({ code, size = 20 }: { code: string; size: number }) {
  const normalized = code.toUpperCase();
  const brandCode =
    normalized === "BITCOIN"
      ? "BTC"
      : normalized === "ETHEREUM"
        ? "ETH"
        : normalized === "TETHER"
          ? "USDT"
          : normalized;
  return (
    <span
      className="inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted"
      style={{ width: size, height: size }}
    >
      <Monogram code={brandCode} size={size} />
    </span>
  );
}
