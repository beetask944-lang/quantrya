/** Price resolution when live market providers cannot be reached. */
export type Quote = { price: number; change: number };
export type QuoteMap = Record<string, Quote>;

function isQuote(value: unknown): value is Quote {
  if (!value || typeof value !== "object") return false;
  const { price, change } = value as { price?: unknown; change?: unknown };
  return typeof price === "number" && Number.isFinite(price) && price > 0 && typeof change === "number" && Number.isFinite(change);
}

/** Keep only usable quotes from untrusted input such as a saved record. */
export function cleanQuotes(value: unknown): QuoteMap {
  const out: QuoteMap = {};
  if (!value || typeof value !== "object") return out;
  for (const [sym, quote] of Object.entries(value as Record<string, unknown>)) {
    if (isQuote(quote)) out[sym] = { price: quote.price, change: quote.change };
  }
  return out;
}

/**
 * A live price always wins; otherwise the last price the market gave is used,
 * then the built-in reference price, so trading never stops during an outage.
 */
export function withFallbackQuotes(live: QuoteMap, lastKnown: QuoteMap, reference: QuoteMap): QuoteMap {
  return { ...cleanQuotes(reference), ...cleanQuotes(lastKnown), ...cleanQuotes(live) };
}

/**
 * USD value of one unit of a traded symbol: a market symbol as quoted, or a
 * standalone currency code derived from its USD pair (catalogue-added pairs included).
 */
export function priceInUsd(quotes: QuoteMap, sym: string, currencies: { code: string; pair: string; invert: boolean }[] = []): number | undefined {
  if (sym === "USD") return 1;
  const usable = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined);
  const known = currencies.find(c => c.code === sym);
  if (known) {
    const quote = usable(quotes[known.pair]?.price);
    if (quote) return known.invert ? 1 / quote : quote;
  }
  const direct = usable(quotes[sym]?.price) ?? usable(quotes[`${sym}/USD`]?.price);
  if (direct) return direct;
  const inverse = usable(quotes[`USD/${sym}`]?.price);
  return inverse ? 1 / inverse : undefined;
}
