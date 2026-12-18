import { productDb, readProducts } from "./products.server";
import { cleanQuotes, withFallbackQuotes, type QuoteMap } from "./quote-fallback";

/**
 * Live market quotes pulled from public market data sources:
 *  - Forex   : open.er-api.com spot rates + frankfurter previous close for % change
 *  - Crypto  : CoinGecko simple price (24h change included)
 *  - Metals, energy, agriculture and stocks : Yahoo Finance chart endpoint
 *
 * Results are cached in memory for 60s so the page can poll frequently
 * without hammering the upstream providers.
 */

export type { Quote, QuoteMap } from "./quote-fallback";

const CACHE_MS = 15_000;
let cache: { at: number; data: QuoteMap } | null = null;

const FX_PAIRS = [
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD",
  "USD/KES", "USD/ZAR", "EUR/GBP", "EUR/JPY", "GBP/JPY", "EUR/CHF", "AUD/JPY",
  "EUR/AUD", "GBP/CHF", "EUR/CAD", "USD/SGD", "USD/HKD", "USD/CNY", "USD/INR",
  "USD/NOK", "USD/SEK", "USD/MXN", "USD/TRY", "USD/AED", "USD/SAR", "USD/NGN",
  "USD/GHS", "USD/TZS", "USD/UGX",
];

const COINS: Record<string, string> = {
  "BTC/USDT": "bitcoin",
  "ETH/USDT": "ethereum",
  "USDT/USD": "tether",
  "BNB/USDT": "binancecoin",
  "SOL/USDT": "solana",
  "XRP/USDT": "ripple",
  "ADA/USDT": "cardano",
  "DOGE/USDT": "dogecoin",
  "TON/USDT": "the-open-network",
  "MATIC/USDT": "polygon-ecosystem-token",
  "LTC/USDT": "litecoin",
  "XMR/USDT": "monero",
};

/** Backup crypto source used when CoinGecko rate-limits or is unreachable. */
const BINANCE: Record<string, string> = {
  "BTC/USDT": "BTCUSDT",
  "ETH/USDT": "ETHUSDT",
  "BNB/USDT": "BNBUSDT",
  "SOL/USDT": "SOLUSDT",
  "XRP/USDT": "XRPUSDT",
  "ADA/USDT": "ADAUSDT",
  "DOGE/USDT": "DOGEUSDT",
  "TON/USDT": "TONUSDT",
  "LTC/USDT": "LTCUSDT",
  "XMR/USDT": "XMRUSDT",
};

const BINANCE_HOSTS = ["api.binance.com", "data-api.binance.vision"];
const COINBASE_CODES: Record<string, string> = { MATIC: "POL" };

const YAHOO: Record<string, string> = {
  "XAU/USD": "GC=F",
  "XAG/USD": "SI=F",
  "XPT/USD": "PL=F",
  WTI: "CL=F",
  BRENT: "BZ=F",
  NATGAS: "NG=F",
  COPPER: "HG=F",
  COFFEE: "KC=F",
  COCOA: "CC=F",
  WHEAT: "ZW=F",
  AAPL: "AAPL",
  AMZN: "AMZN",
  TSLA: "TSLA",
  NVDA: "NVDA",
  MSFT: "MSFT",
  VNQ: "VNQ",
  SCHH: "SCHH",
  REET: "REET",
};

async function getJson(url: string, timeoutMs = 12_000): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function rate(rates: Record<string, number>, code: string): number | null {
  if (code === "USD") return 1;
  const v = rates[code];
  return typeof v === "number" && v > 0 ? v : null;
}

/** Cross rate for BASE/QUOTE from USD-based rates. */
function cross(rates: Record<string, number>, pair: string): number | null {
  const [b, q] = pair.split("/");
  const rb = rate(rates, b);
  const rq = rate(rates, q);
  if (!rb || !rq) return null;
  return rq / rb;
}

async function loadForex(out: QuoteMap, pairs = FX_PAIRS) {
  const [spot, prev] = await Promise.all([
    getJson("https://open.er-api.com/v6/latest/USD"),
    getJson("https://api.frankfurter.dev/v1/latest?base=USD"),
  ]);
  const rates: Record<string, number> | undefined = spot?.rates;
  if (!rates) return;
  const prevRates: Record<string, number> = prev?.rates ?? {};
  for (const pair of pairs) {
    const price = cross(rates, pair);
    if (!price) continue;
    const before = Object.keys(prevRates).length ? cross(prevRates, pair) : null;
    const change = before ? ((price - before) / before) * 100 : 0;
    out[pair] = { price, change: Number(change.toFixed(2)) };
  }
}

async function loadCrypto(out: QuoteMap, coins = COINS) {
  const ids = Object.values(coins).join(",");
  const data = await getJson(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
  );
  if (data) {
    for (const [sym, id] of Object.entries(coins)) {
      const row = data[id];
      if (!row || typeof row.usd !== "number") continue;
      out[sym] = {
        price: row.usd,
        change: Number((row.usd_24h_change ?? 0).toFixed(2)),
      };
    }
  }

  // Fill anything CoinGecko didn't return from Binance's public ticker,
  // trying its market-data mirror when the main host refuses the server.
  const missing = Object.entries(BINANCE).filter(([sym]) => !out[sym]);
  if (missing.length > 0) {
    const symbols = encodeURIComponent(JSON.stringify(missing.map(([, binSym]) => binSym)));
    for (const host of BINANCE_HOSTS) {
      const tickers = await getJson(`https://${host}/api/v3/ticker/24hr?symbols=${symbols}`, 8_000);
      if (!Array.isArray(tickers)) continue;
      const bySymbol = new Map<string, any>(tickers.map((t: any) => [t.symbol, t]));
      for (const [sym, binSym] of missing) {
        const t = bySymbol.get(binSym);
        const price = Number(t?.lastPrice);
        // A ticker with no bids is a delisted market showing a stale price.
        if (!Number.isFinite(price) || price <= 0 || !(Number(t?.bidPrice) > 0)) continue;
        out[sym] = { price, change: Number((Number(t?.priceChangePercent) || 0).toFixed(2)) };
      }
      break;
    }
  }

  // Third source: Coinbase USD exchange rates (units of each coin per dollar).
  const unpriced = Object.keys(coins).filter(sym => !out[sym] && /\/USDT?$/.test(sym));
  if (unpriced.length > 0) {
    const rates = (await getJson("https://api.coinbase.com/v2/exchange-rates?currency=USD", 8_000))?.data?.rates;
    if (rates && typeof rates === "object") {
      for (const sym of unpriced) {
        const base = sym.split("/")[0] ?? "";
        const perDollar = Number(rates[COINBASE_CODES[base] ?? base]);
        if (Number.isFinite(perDollar) && perDollar > 0) out[sym] = { price: 1 / perDollar, change: 0 };
      }
    }
  }
  // USDT is a dollar stablecoin; anchor it when no source supplied a price.
  if (!out["USDT/USD"]) out["USDT/USD"] = { price: 1, change: 0 };
}

async function loadYahoo(out: QuoteMap, tickers = YAHOO) {
  await Promise.all(
    Object.entries(tickers).map(async ([sym, ticker]) => {
      const data = await getJson(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`,
      );
      const meta = data?.chart?.result?.[0]?.meta;
      const price = meta?.regularMarketPrice;
      if (typeof price !== "number") return;
      const prev = meta?.chartPreviousClose ?? meta?.previousClose;
      const change = typeof prev === "number" && prev > 0 ? ((price - prev) / prev) * 100 : 0;
      out[sym] = { price, change: Number(change.toFixed(2)) };
    }),
  );
}

const LAST_QUOTES_KEY = "market-quotes:last";
const SAVE_EVERY_MS = 60_000;

/** Last prices the market gave, shared by every server instance and kept through outages. */
async function readLastQuotes(): Promise<{ at: number; quotes: QuoteMap }> {
  try {
    const db = await productDb();
    const { data } = await db.from("platform_settings").select("value").eq("key", LAST_QUOTES_KEY).maybeSingle();
    const value = (data?.value ?? {}) as { at?: unknown; quotes?: unknown };
    return { at: typeof value.at === "number" ? value.at : 0, quotes: cleanQuotes(value.quotes) };
  } catch {
    return { at: 0, quotes: {} };
  }
}

async function saveLastQuotes(quotes: QuoteMap) {
  try {
    const db = await productDb();
    await db.from("platform_settings").upsert({ key: LAST_QUOTES_KEY, value: { at: Date.now(), quotes }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  } catch {
    /* an unsaved snapshot only shortens the fallback history */
  }
}

/** Built-in catalogue prices, used only when a market has never returned a price. */
async function referenceQuotes(): Promise<QuoteMap> {
  try {
    const { INSTRUMENTS } = await import("./markets");
    return Object.fromEntries(INSTRUMENTS.map(i => [i.sym, { price: i.price, change: i.change }]));
  } catch {
    return {};
  }
}

export async function readLiveQuotes() {
  // A catalogue read failure must not stop built-in markets from being priced.
  const products = await readProducts().catch(() => []);
  const signature = JSON.stringify(products.map(p => [p.sym, p.category, p.sourceSymbol]));
  if (signature !== catalogSignature) { cache = null; catalogSignature = signature; }
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return { quotes: cache.data, at: cache.at };
  }
  const out: QuoteMap = {};
  const pairs = [...FX_PAIRS];
  const coins = { ...COINS };
  const tickers = { ...YAHOO };
  for (const product of products) {
    if (product.category === "forex") { if (!pairs.includes(product.sym)) pairs.push(product.sym); }
    else if (product.category === "crypto") coins[product.sym] = product.sourceSymbol;
    else tickers[product.sym] = product.sourceSymbol;
  }
  const [last, reference] = await Promise.all([
    readLastQuotes(),
    referenceQuotes(),
    loadForex(out, pairs), loadCrypto(out, coins), loadYahoo(out, tickers),
  ]);
  const live = cleanQuotes(out);
  // Trading continues through provider outages on the last known price.
  const lastKnown: QuoteMap = { ...last.quotes, ...(cache?.data ?? {}) };
  const merged = withFallbackQuotes(live, lastKnown, reference);
  if (Object.keys(live).length > 0 && Date.now() - last.at > SAVE_EVERY_MS) {
    await saveLastQuotes({ ...last.quotes, ...live });
  }
  cache = { at: Date.now(), data: merged };
  return { quotes: merged, at: cache.at };
}
let catalogSignature = "";
