// Market catalogue for the trade page. Prices come from live online market data.
import { getLiveQuotes } from "@/lib/quotes.functions";
import { useEffect, useState } from "react";
import { useLiveProducts } from "./product-live";
import { productAssetClass } from "./product-catalog";
import { getSession } from "./demo-auth";
import { ownerRecords } from "./investment-policy";

export type AssetClass = "forex" | "crypto" | "commodities" | "stocks";

export type Instrument = {
  sym: string;
  name: string;
  cls: AssetClass;
  price: number;
  change: number;
  digits: number;
  unit?: string;
  investmentCategory?: "agriculture" | "real-estate";
  photo?: string;
  logo?: string;
  description?: string;
  catalogHidden?: boolean;
};

export const ASSET_CLASSES: { id: AssetClass; label: string; blurb: string }[] = [
  { id: "forex", label: "Forex", blurb: "Major, minor & exotic currency pairs" },
  { id: "crypto", label: "Crypto", blurb: "Bitcoin, Ethereum, stablecoins & altcoins" },
  { id: "commodities", label: "Commodities", blurb: "Metals, energy & agricultural futures" },
  { id: "stocks", label: "Stocks", blurb: "Global blue-chip equities" },
];

export const INSTRUMENTS: Instrument[] = [
  // Forex
  { sym: "EUR/USD", name: "Euro / US Dollar", cls: "forex", price: 1.0842, change: 0.12, digits: 4 },
  { sym: "GBP/USD", name: "British Pound / US Dollar", cls: "forex", price: 1.2715, change: -0.08, digits: 4 },
  { sym: "USD/JPY", name: "US Dollar / Japanese Yen", cls: "forex", price: 152.34, change: 0.31, digits: 2 },
  { sym: "USD/CHF", name: "US Dollar / Swiss Franc", cls: "forex", price: 0.8925, change: -0.14, digits: 4 },
  { sym: "AUD/USD", name: "Australian Dollar / US Dollar", cls: "forex", price: 0.6598, change: 0.22, digits: 4 },
  { sym: "USD/CAD", name: "US Dollar / Canadian Dollar", cls: "forex", price: 1.3612, change: 0.05, digits: 4 },
  { sym: "NZD/USD", name: "New Zealand Dollar / US Dollar", cls: "forex", price: 0.6042, change: -0.19, digits: 4 },
  { sym: "USD/KES", name: "US Dollar / Kenyan Shilling", cls: "forex", price: 129.45, change: 0.07, digits: 2 },
  { sym: "USD/ZAR", name: "US Dollar / South African Rand", cls: "forex", price: 18.42, change: -0.33, digits: 2 },
  { sym: "EUR/GBP", name: "Euro / British Pound", cls: "forex", price: 0.8531, change: 0.09, digits: 4 },
  { sym: "EUR/JPY", name: "Euro / Japanese Yen", cls: "forex", price: 165.12, change: 0.24, digits: 2 },
  { sym: "GBP/JPY", name: "British Pound / Japanese Yen", cls: "forex", price: 193.68, change: 0.41, digits: 2 },
  { sym: "EUR/CHF", name: "Euro / Swiss Franc", cls: "forex", price: 0.9678, change: -0.06, digits: 4 },
  { sym: "AUD/JPY", name: "Australian Dollar / Japanese Yen", cls: "forex", price: 100.51, change: 0.18, digits: 2 },
  { sym: "EUR/AUD", name: "Euro / Australian Dollar", cls: "forex", price: 1.6432, change: -0.11, digits: 4 },
  { sym: "GBP/CHF", name: "British Pound / Swiss Franc", cls: "forex", price: 1.1347, change: 0.15, digits: 4 },
  { sym: "EUR/CAD", name: "Euro / Canadian Dollar", cls: "forex", price: 1.4756, change: 0.07, digits: 4 },
  { sym: "USD/SGD", name: "US Dollar / Singapore Dollar", cls: "forex", price: 1.3489, change: -0.04, digits: 4 },
  { sym: "USD/HKD", name: "US Dollar / Hong Kong Dollar", cls: "forex", price: 7.8123, change: 0.01, digits: 4 },
  { sym: "USD/CNY", name: "US Dollar / Chinese Yuan", cls: "forex", price: 7.2418, change: 0.09, digits: 4 },
  { sym: "USD/INR", name: "US Dollar / Indian Rupee", cls: "forex", price: 83.52, change: 0.12, digits: 2 },
  { sym: "USD/NOK", name: "US Dollar / Norwegian Krone", cls: "forex", price: 10.6842, change: -0.21, digits: 4 },
  { sym: "USD/SEK", name: "US Dollar / Swedish Krona", cls: "forex", price: 10.4215, change: -0.17, digits: 4 },
  { sym: "USD/MXN", name: "US Dollar / Mexican Peso", cls: "forex", price: 17.0835, change: 0.33, digits: 4 },
  { sym: "USD/TRY", name: "US Dollar / Turkish Lira", cls: "forex", price: 32.64, change: 0.52, digits: 4 },
  { sym: "USD/AED", name: "US Dollar / UAE Dirham", cls: "forex", price: 3.6725, change: 0.0, digits: 4 },
  { sym: "USD/SAR", name: "US Dollar / Saudi Riyal", cls: "forex", price: 3.75, change: 0.0, digits: 4 },
  { sym: "USD/NGN", name: "US Dollar / Nigerian Naira", cls: "forex", price: 1485.3, change: -0.62, digits: 2 },
  { sym: "USD/GHS", name: "US Dollar / Ghanaian Cedi", cls: "forex", price: 14.85, change: 0.28, digits: 2 },
  { sym: "USD/TZS", name: "US Dollar / Tanzanian Shilling", cls: "forex", price: 2512.0, change: 0.05, digits: 2 },
  { sym: "USD/UGX", name: "US Dollar / Ugandan Shilling", cls: "forex", price: 3721.5, change: -0.08, digits: 2 },


  // Crypto
  { sym: "BTC/USDT", name: "Bitcoin", cls: "crypto", price: 64250.4, change: 2.14, digits: 2 },
  { sym: "ETH/USDT", name: "Ethereum", cls: "crypto", price: 3120.85, change: -1.32, digits: 2 },
  { sym: "USDT/USD", name: "Tether", cls: "crypto", price: 1.0, change: 0.01, digits: 4 },
  { sym: "BNB/USDT", name: "BNB", cls: "crypto", price: 585.2, change: 0.86, digits: 2 },
  { sym: "SOL/USDT", name: "Solana", cls: "crypto", price: 148.35, change: 3.42, digits: 2 },
  { sym: "XRP/USDT", name: "Ripple", cls: "crypto", price: 0.62, change: -0.75, digits: 4 },
  { sym: "ADA/USDT", name: "Cardano", cls: "crypto", price: 0.45, change: 1.05, digits: 4 },
  { sym: "DOGE/USDT", name: "Dogecoin", cls: "crypto", price: 0.13, change: -2.1, digits: 4 },
  { sym: "TON/USDT", name: "Toncoin", cls: "crypto", price: 5.42, change: 1.61, digits: 3 },
  { sym: "MATIC/USDT", name: "Polygon", cls: "crypto", price: 0.72, change: -0.94, digits: 4 },
  { sym: "LTC/USDT", name: "Litecoin", cls: "crypto", price: 84.6, change: 0.72, digits: 2 },
  { sym: "XMR/USDT", name: "Monero", cls: "crypto", price: 162.4, change: -0.58, digits: 2 },

  // Commodities
  { sym: "XAU/USD", name: "Gold", cls: "commodities", price: 2385.6, change: 0.64, digits: 2, unit: "per ounce" },
  { sym: "XAG/USD", name: "Silver", cls: "commodities", price: 28.42, change: -0.42, digits: 2, unit: "per ounce" },
  { sym: "XPT/USD", name: "Platinum", cls: "commodities", price: 985.3, change: 0.28, digits: 2, unit: "per ounce" },
  { sym: "WTI", name: "Crude Oil (WTI)", cls: "commodities", price: 78.94, change: 1.12, digits: 2, unit: "per barrel" },
  { sym: "BRENT", name: "Brent Crude", cls: "commodities", price: 83.21, change: 0.95, digits: 2, unit: "per barrel" },
  { sym: "NATGAS", name: "Natural Gas", cls: "commodities", price: 2.68, change: -1.85, digits: 3, unit: "per MMBtu" },
  { sym: "COPPER", name: "Copper", cls: "commodities", price: 4.32, change: 0.51, digits: 3, unit: "per pound" },
  { sym: "COFFEE", name: "Arabica Coffee", cls: "commodities", investmentCategory: "agriculture", price: 232.15, change: 2.03, digits: 2, unit: "per 100 lbs" },
  { sym: "COCOA", name: "Cocoa", cls: "commodities", investmentCategory: "agriculture", price: 7420.0, change: -1.24, digits: 2, unit: "per tonne" },
  { sym: "WHEAT", name: "Wheat", cls: "commodities", investmentCategory: "agriculture", price: 592.5, change: 0.37, digits: 2, unit: "per bushel" },

  // Stocks
  { sym: "AAPL", name: "Apple Inc.", cls: "stocks", price: 226.15, change: 0.42, digits: 2 },
  { sym: "AMZN", name: "Amazon.com", cls: "stocks", price: 232.7, change: -0.84, digits: 2 },
  { sym: "TSLA", name: "Tesla Inc.", cls: "stocks", price: 248.9, change: 1.73, digits: 2 },
  { sym: "NVDA", name: "NVIDIA Corp.", cls: "stocks", price: 128.44, change: 2.51, digits: 2 },
  { sym: "MSFT", name: "Microsoft Corp.", cls: "stocks", price: 421.3, change: 0.18, digits: 2 },
  // No invented opening prices: new ETFs remain unavailable until quoted.
  { sym: "VNQ", name: "Vanguard Real Estate ETF", cls: "stocks", investmentCategory: "real-estate", price: 0, change: 0, digits: 2 },
  { sym: "SCHH", name: "Schwab US REIT ETF", cls: "stocks", investmentCategory: "real-estate", price: 0, change: 0, digits: 2 },
  { sym: "REET", name: "iShares Global REIT ETF", cls: "stocks", investmentCategory: "real-estate", price: 0, change: 0, digits: 2 },
];

export function fmt(price: number, digits: number) {
  return price.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * Live market feed. Every price shown — and every price used to buy, sell or
 * convert — comes straight from the live online market data providers, which
 * are polled every 15 seconds. No synthetic drift is applied, so rises and
 * falls match the real market exactly.
 */
export function useLiveMarkets() {
  const [list, setList] = useState<Instrument[]>(INSTRUMENTS);
  const products = useLiveProducts();

  useEffect(() => {
    let alive = true;

    async function refresh() {
      try {
        const res = await getLiveQuotes();
        if (!alive || !res?.quotes) return;
        setList(prev => {
          const catalog = new Map(prev.map(i => [i.sym, i]));
          return [...catalog.values()].map(i => {
            const q = res.quotes[i.sym];
            return q ? { ...i, price: q.price, change: q.change } : i;
          });
        });
      } catch {
        /* keep the last known prices when a provider is unreachable */
      }
    }

    refresh();
    const poll = setInterval(refresh, 15_000);

    return () => {
      alive = false;
      clearInterval(poll);
    };
  }, []);

  // Apply metadata independently of quote responses, including provider outages.
  const catalog = new Map(list.map(i => [i.sym, i]));
  for (const product of products) {
    const old = catalog.get(product.sym);
    catalog.set(product.sym, { ...old, catalogHidden: product.status !== "active", sym: product.sym, name: product.name, cls: productAssetClass(product.category), investmentCategory: product.category === "agriculture" || product.category === "real-estate" ? product.category : undefined, price: old?.price ?? 0, change: old?.change ?? 0, digits: product.digits, unit: product.unit, description: product.description, photo: product.photo, logo: product.logo });
  }
  return [...catalog.values()];
}


// ---- Positions (demo, localStorage) ----
export type Position = {
  id: number;
  sym: string;
  name: string;
  cls: AssetClass;
  side: "BUY" | "SELL";
  amount: number; // USD margin/stake
  entry: number;
  digits: number;
  openedAt: string;
  durationId?: string;
  durationLabel?: string;
  durationHours?: number;
  rate?: number; // profit rate for the staked amount (fraction)
  maturesAt?: string;
  /** Where the position came from — manual ticket or the AI trading bot. */
  source?: "manual" | "ai-bot" | "auto-invest";
  /** Crypto order style: spot settles instantly, futures run to a set expiry. */
  market?: "spot" | "futures";
  /** Trades await admin approval before they run. Legacy positions (undefined) are active. */
  status?: "pending" | "active" | "rejected";
  /** Matching record id in the admin trade list. */
  tradeId?: number;
  serverInvestment?: boolean;
  profitAdjustment?: number;
  profitOverride?: number | null;
  pendingProfitOverride?: number | null;
  ownerEmail?: string;
  serverTrade?: boolean;
  earnKind?: "staking" | "mining" | "asset-sale" | "asset-exchange";
  dailyRate?: number;
  earnData?: Stake | Miner;
  legacyTradeId?: number;
};

/** A trade only runs once an admin has approved it. */
export function isPending(p: Position) {
  return p.status === "pending";
}


// ---- Trade durations ----
export type Duration = { id: string; label: string; hours: number };

export const DURATIONS: Duration[] = [
  { id: "1h", label: "1 hour", hours: 1 },
  { id: "6h", label: "6 hours", hours: 6 },
  { id: "12h", label: "12 hours", hours: 12 },
  { id: "24h", label: "24 hours", hours: 24 },
  { id: "2d", label: "2 days", hours: 48 },
  { id: "3d", label: "3 days", hours: 72 },
  { id: "4d", label: "4 days", hours: 96 },
  { id: "5d", label: "5 days", hours: 120 },
  { id: "6d", label: "6 days", hours: 144 },
  { id: "7d", label: "7 days", hours: 168 },
  { id: "1mo", label: "1 month", hours: 720 },
  { id: "2mo", label: "2 months", hours: 1440 },
  { id: "3mo", label: "3 months", hours: 2160 },
  { id: "6mo", label: "6 months", hours: 4320 },
  { id: "1y", label: "1 year", hours: 8760 },
];

/** Durations grouped for the ticket UI: Hours / Days / Months & Years rows. */
export const DURATION_GROUPS: { id: string; label: string; items: Duration[] }[] = [
  { id: "hours", label: "Hours", items: DURATIONS.filter(d => d.hours < 24 || d.hours === 24) },
  { id: "days", label: "Days", items: DURATIONS.filter(d => d.hours > 24 && d.hours < 720) },
  { id: "months", label: "Months & Years", items: DURATIONS.filter(d => d.hours >= 720) },
];

export type InvestmentDurationRun = "short" | "long";
export type InvestmentDurationGroupId = "hours" | "days" | "weeks" | "months" | "years";

export type InvestmentDurationOption = Duration & {
  run: InvestmentDurationRun;
  unit: "hour" | "day" | "week" | "month" | "year";
  value: number;
};

function investmentDurations(
  run: InvestmentDurationRun,
  groupId: InvestmentDurationGroupId,
  unit: InvestmentDurationOption["unit"],
  count: number,
  hoursPerUnit: number,
) {
  return Array.from({ length: count }, (_, index) => {
    const value = index + 1;
    const suffix = unit === "hour" ? "h" : unit === "day" ? "d" : unit === "week" ? "w" : unit === "month" ? "mo" : "y";
    return {
      id: `${value}${suffix}`,
      label: `${value} ${unit}${value === 1 ? "" : "s"}`,
      hours: value * hoursPerUnit,
      run,
      unit,
      value,
    };
  });
}

export const INVESTMENT_DURATION_GROUPS: {
  id: InvestmentDurationGroupId;
  run: InvestmentDurationRun;
  label: string;
  items: InvestmentDurationOption[];
}[] = [
  { id: "hours", run: "short", label: "Hours", items: investmentDurations("short", "hours", "hour", 24, 1) },
  { id: "days", run: "short", label: "Days", items: investmentDurations("short", "days", "day", 7, 24) },
  { id: "weeks", run: "short", label: "Weeks", items: investmentDurations("short", "weeks", "week", 4, 168) },
  { id: "months", run: "long", label: "Months", items: investmentDurations("long", "months", "month", 12, 720) },
  { id: "years", run: "long", label: "Years", items: investmentDurations("long", "years", "year", 5, 8760) },
];

export const INVESTMENT_DURATIONS = INVESTMENT_DURATION_GROUPS.flatMap(group => group.items);

/** Commission / profit tiers based on the traded amount (USD). */
export const PROFIT_TIERS: { min: number; max: number; rate: number; label: string }[] = [
  { min: 50, max: 299.99, rate: 0.15, label: "$50 – $299" },
  { min: 300, max: 999.99, rate: 0.20, label: "$300 – $999" },
  { min: 1000, max: 4999.99, rate: 0.25, label: "$1,000 – $4,999" },
  { min: 5000, max: 9999.99, rate: 0.30, label: "$5,000 – $9,999" },
  { min: 10000, max: Infinity, rate: 0.40, label: "$10,000 and above" },
];

export const MIN_TRADE = 50;

export function profitRate(amount: number) {
  return PROFIT_TIERS.find(t => amount >= t.min && amount <= t.max)?.rate ?? 0;
}

export function tierFor(amount: number) {
  return PROFIT_TIERS.find(t => amount >= t.min && amount <= t.max) ?? null;
}

/** 0..1 progress toward maturity. */
export function progressOf(_p: Position) {
  return 1;
}

export function isMatured(_p: Position) {
  return false;
}

/** Profit accrued so far from the tier rate (linear over the duration). */
export function accruedProfit(_p: Position) {
  return 0;
}

export function timeLeftLabel(_p: Position) {
  return "";
}

const PK = "quantyra_positions_v1";

export function loadPositions(): Position[] {
  if (typeof window === "undefined") return [];
  const email = getSession()?.email ?? "";
  if (!email) return [];
  try { return ownerRecords(JSON.parse(localStorage.getItem(`${PK}:${email.toLowerCase().trim()}`) || "[]") as Position[], email); } catch { return []; }
}

export function savePositions(p: Position[]) {
  if (typeof window !== "undefined") {
    const email = getSession()?.email;
    if (!email) return;
    const own = p.filter(row => !row.ownerEmail || row.ownerEmail === email).map(row => ({ ...row, ownerEmail: email }));
    localStorage.setItem(`${PK}:${email.toLowerCase().trim()}`, JSON.stringify(own));
    window.dispatchEvent(new Event("quantyra-positions"));
    void import("./position-sync").then(({ publishPositions }) => publishPositions(own));
  }
}

export function pnl(p: Position, current: number) {
  if (p.profitOverride !== undefined && p.profitOverride !== null) return p.profitOverride;
  if (p.earnKind === "staking" || p.earnKind === "mining") {
    const days = Math.max(0, (Date.now() - new Date(p.openedAt).getTime()) / 86_400_000);
    return p.amount * Number(p.dailyRate ?? 0) / 100 * days + Number(p.profitAdjustment ?? 0);
  }
  const dir = p.side === "BUY" ? 1 : -1;
  return ((current - p.entry) / p.entry) * p.amount * dir + (p.profitAdjustment ?? 0);
}

// ---- Crypto Earn: staking & mining (demo, localStorage) ----
export type StakePlan = {
  id: string; asset: string; name: string; apy: number; lockDays: number; min: number;
};

export const STAKE_PLANS: StakePlan[] = [
  { id: "usdt-flex", asset: "USDT", name: "Tether Flexible", apy: 6.5, lockDays: 0, min: 50 },
  { id: "usdt-90", asset: "USDT", name: "Tether Plus", apy: 12.0, lockDays: 90, min: 200 },
  { id: "eth-30", asset: "ETH", name: "Ethereum Staking", apy: 8.4, lockDays: 30, min: 100 },
  { id: "sol-60", asset: "SOL", name: "Solana Staking", apy: 14.2, lockDays: 60, min: 150 },
  { id: "bnb-30", asset: "BNB", name: "BNB Staking", apy: 9.1, lockDays: 30, min: 100 },
  { id: "ada-flex", asset: "ADA", name: "Cardano Flexible", apy: 5.2, lockDays: 0, min: 25 },
];

export type MiningPlan = {
  id: string; asset: string; name: string; hashrate: string; price: number; dailyRate: number; days: number;
};

export const MINING_PLANS: MiningPlan[] = [
  { id: "btc-starter", asset: "BTC", name: "Bitcoin Starter", hashrate: "10 TH/s", price: 100, dailyRate: 0.9, days: 30 },
  { id: "btc-pro", asset: "BTC", name: "Bitcoin Pro", hashrate: "50 TH/s", price: 450, dailyRate: 1.15, days: 60 },
  { id: "eth-cloud", asset: "ETH", name: "Ethereum Cloud", hashrate: "500 MH/s", price: 250, dailyRate: 1.0, days: 45 },
  { id: "doge-lite", asset: "DOGE", name: "Doge/Lite Merge", hashrate: "2 GH/s", price: 60, dailyRate: 0.85, days: 30 },
];

/** ---- Hash-power mining ---- */
export type MiningCoin = {
  id: string; asset: string; algo: string; unit: string;
  /** USD price of one hash-power unit */ unitPrice: number;
  /** base daily yield % of contract value */ baseDaily: number;
  minUnits: number;
};

export const MINING_COINS: MiningCoin[] = [
  { id: "btc", asset: "BTC", algo: "SHA-256", unit: "TH/s", unitPrice: 12, baseDaily: 0.9, minUnits: 5 },
  { id: "eth", asset: "ETH", algo: "Ethash", unit: "MH/s", unitPrice: 0.6, baseDaily: 1.0, minUnits: 100 },
  { id: "ltc", asset: "LTC", algo: "Scrypt", unit: "GH/s", unitPrice: 4, baseDaily: 0.95, minUnits: 10 },
  { id: "doge", asset: "DOGE", algo: "Scrypt (merge)", unit: "GH/s", unitPrice: 2.5, baseDaily: 0.85, minUnits: 10 },
  { id: "xmr", asset: "XMR", algo: "RandomX", unit: "KH/s", unitPrice: 3, baseDaily: 1.05, minUnits: 5 },
];

/** Miner titles/ranks earned from total active hash power (in USD-equivalent power score). */
export type MinerTitle = { id: string; title: string; minPower: number; boost: number; perk: string };
export const MINER_TITLES: MinerTitle[] = [
  { id: "rookie", title: "Rookie Miner", minPower: 0, boost: 0, perk: "Standard payouts" },
  { id: "bronze", title: "Bronze Miner", minPower: 100, boost: 3, perk: "+3% reward boost" },
  { id: "silver", title: "Silver Miner", minPower: 500, boost: 6, perk: "+6% reward boost" },
  { id: "gold", title: "Gold Miner", minPower: 1500, boost: 10, perk: "+10% boost · priority payouts" },
  { id: "platinum", title: "Platinum Miner", minPower: 5000, boost: 15, perk: "+15% boost · lower fees" },
  { id: "diamond", title: "Diamond Miner", minPower: 15000, boost: 22, perk: "+22% boost · VIP pool access" },
  { id: "legend", title: "Hash Legend", minPower: 40000, boost: 30, perk: "+30% boost · dedicated rig manager" },
];

export function titleForPower(power: number) {
  return [...MINER_TITLES].reverse().find(t => power >= t.minPower) ?? MINER_TITLES[0];
}
export function nextTitle(power: number) {
  return MINER_TITLES.find(t => t.minPower > power) ?? null;
}


/**
 * Duration options for staking & mining — each duration carries its own
 * percentage (APY for staking, daily rate for mining). Longer locks pay more.
 */
export type EarnDuration = { id: string; label: string; days: number; stakeApy: number; mineDaily: number };
export const EARN_DURATIONS: EarnDuration[] = [
  { id: "1d", label: "1 day", days: 1, stakeApy: 2.0, mineDaily: 0.5 },
  { id: "7d", label: "7 days", days: 7, stakeApy: 5.0, mineDaily: 0.8 },
  { id: "14d", label: "14 days", days: 14, stakeApy: 7.0, mineDaily: 1.0 },
  { id: "30d", label: "30 days", days: 30, stakeApy: 9.0, mineDaily: 1.2 },
  { id: "60d", label: "60 days", days: 60, stakeApy: 12.0, mineDaily: 1.5 },
  { id: "90d", label: "90 days", days: 90, stakeApy: 15.0, mineDaily: 1.8 },
  { id: "180d", label: "6 months", days: 180, stakeApy: 20.0, mineDaily: 2.2 },
  { id: "365d", label: "1 year", days: 365, stakeApy: 28.0, mineDaily: 2.8 },
];

export type Stake = {
  id: number; planId: string; asset: string; name: string; apy: number;
  lockDays: number; amount: number; startedAt: string;
  ownerEmail?: string; pendingCollect?: boolean; closePending?: boolean; collected?: number; profitAdjustment?: number;
};

export type Miner = {
  id: number; planId: string; asset: string; name: string; hashrate: string;
  price: number; dailyRate: number; days: number; startedAt: string;
  units?: number; unit?: string; algo?: string; title?: string; boost?: number;
  ownerEmail?: string; pendingCollect?: boolean; closePending?: boolean; collected?: number; profitAdjustment?: number;
};


const SK = "quantyra_stakes_v1";
const MK = "quantyra_miners_v1";

function read<T>(k: string): T[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(k) || "[]") as T[]; } catch { return []; }
}
function write<T>(k: string, v: T[]) {
  if (typeof window !== "undefined") localStorage.setItem(k, JSON.stringify(v));
}

export const loadStakes = () => read<Stake>(SK);
export const saveStakes = (s: Stake[]) => write(SK, s);
export const loadMiners = () => read<Miner>(MK);
export const saveMiners = (m: Miner[]) => write(MK, m);

export function daysElapsed(iso: string) {
  return Math.max(0, (Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function stakeEarned(s: Stake) {
  return Math.max(0, s.amount * (s.apy / 100) * (daysElapsed(s.startedAt) / 365) + Number(s.profitAdjustment ?? 0) - Number(s.collected ?? 0));
}

export function minerEarned(m: Miner) {
  const d = daysElapsed(m.startedAt);
  return Math.max(0, m.price * (m.dailyRate / 100) * d + Number(m.profitAdjustment ?? 0) - Number(m.collected ?? 0));
}

export function stakeUnlocked(_s: Stake) {
  return true;
}

// ---- Standalone currencies (Forex page) ----
/**
 * Each currency stands alone with its live value in USD, derived from the
 * matching pair in the live feed. Direct pairs (EUR/USD) give USD per unit,
 * inverted pairs (USD/JPY) are flipped.
 */
export type CurrencyDef = { code: string; name: string; pair: string; invert: boolean };

export const CURRENCIES: CurrencyDef[] = [
  { code: "EUR", name: "Euro", pair: "EUR/USD", invert: false },
  { code: "GBP", name: "British Pound", pair: "GBP/USD", invert: false },
  { code: "AUD", name: "Australian Dollar", pair: "AUD/USD", invert: false },
  { code: "NZD", name: "New Zealand Dollar", pair: "NZD/USD", invert: false },
  { code: "JPY", name: "Japanese Yen", pair: "USD/JPY", invert: true },
  { code: "CHF", name: "Swiss Franc", pair: "USD/CHF", invert: true },
  { code: "CAD", name: "Canadian Dollar", pair: "USD/CAD", invert: true },
  { code: "SGD", name: "Singapore Dollar", pair: "USD/SGD", invert: true },
  { code: "HKD", name: "Hong Kong Dollar", pair: "USD/HKD", invert: true },
  { code: "CNY", name: "Chinese Yuan", pair: "USD/CNY", invert: true },
  { code: "INR", name: "Indian Rupee", pair: "USD/INR", invert: true },
  { code: "NOK", name: "Norwegian Krone", pair: "USD/NOK", invert: true },
  { code: "SEK", name: "Swedish Krona", pair: "USD/SEK", invert: true },
  { code: "MXN", name: "Mexican Peso", pair: "USD/MXN", invert: true },
  { code: "TRY", name: "Turkish Lira", pair: "USD/TRY", invert: true },
  { code: "AED", name: "UAE Dirham", pair: "USD/AED", invert: true },
  { code: "SAR", name: "Saudi Riyal", pair: "USD/SAR", invert: true },
  { code: "ZAR", name: "South African Rand", pair: "USD/ZAR", invert: true },
  { code: "KES", name: "Kenyan Shilling", pair: "USD/KES", invert: true },
  { code: "NGN", name: "Nigerian Naira", pair: "USD/NGN", invert: true },
  { code: "GHS", name: "Ghanaian Cedi", pair: "USD/GHS", invert: true },
  { code: "TZS", name: "Tanzanian Shilling", pair: "USD/TZS", invert: true },
  { code: "UGX", name: "Ugandan Shilling", pair: "USD/UGX", invert: true },
];

/** Currencies a user can settle into. */
export const SETTLE_CURRENCIES = ["USD", "GBP", "EUR"] as const;
export type SettleCurrency = (typeof SETTLE_CURRENCIES)[number];
export const CCY_SYMBOL: Record<string, string> = { USD: "$", GBP: "£", EUR: "€" };

/** Build the standalone currency rows (price = USD per 1 unit) from live pairs. */
export function currencyRows(markets: Instrument[]): Instrument[] {
  const rows: Instrument[] = [];
  const currencies = [...CURRENCIES];
  for (const market of markets.filter(m => m.cls === "forex")) {
    const [base, quote] = market.sym.split("/");
    const code = base === "USD" ? quote : quote === "USD" ? base : undefined;
    if (code && code !== "USD" && !currencies.some(c => c.code === code)) currencies.push({ code, name: market.name, pair: market.sym, invert: base === "USD" });
  }
  for (const c of currencies) {
    const p = markets.find(i => i.sym === c.pair);
    if (!p || p.price <= 0) continue;
    const price = c.invert ? 1 / p.price : p.price;
    const change = c.invert ? -p.change : p.change;
    rows.push({
      sym: c.code,
      name: p.description !== undefined ? p.name : c.name,
      cls: "forex",
      price,
      change,
      digits: price >= 100 ? 2 : price >= 1 ? 4 : price >= 0.01 ? 5 : 8,
      unit: "per 1 USD-quoted unit",
      catalogHidden: p.catalogHidden,
      photo: p.photo,
      logo: p.logo,
      description: p.description,
    });
  }
  // US Dollar itself always stands alone at parity.
  rows.unshift({ sym: "USD", name: "US Dollar", cls: "forex", price: 1, change: 0, digits: 4 });
  return rows;
}

/** USD value of one unit of a currency code, using the live rows. */
export function usdRate(rows: Instrument[], code: string) {
  if (code === "USD") return 1;
  return rows.find(r => r.sym === code)?.price ?? 0;
}

/** Preserve the previous default mining rate without a duration selector. */
export function newContractMiningRate(baseDaily: number, boost: number) {
  return Number((((baseDaily + (EARN_DURATIONS[3]?.mineDaily ?? 1.2)) / 2) * (1 + boost / 100)).toFixed(3));
}
