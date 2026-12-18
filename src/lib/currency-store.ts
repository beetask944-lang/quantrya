// Display currency preference for the main balance. Balances stay in USD
// internally; this only controls how they are shown.
import { useCallback, useEffect, useState } from "react";

const K = "quantyra_display_currency_v1";

export type DisplayCurrency = "USD" | "EUR" | "GBP";
export const DISPLAY_CURRENCIES: { code: DisplayCurrency; name: string; symbol: string }[] = [
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
];

const listeners = new Set<() => void>();
let state: Record<string, DisplayCurrency> | null = null;

function read(): Record<string, DisplayCurrency> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(K);
    return raw ? (JSON.parse(raw) as Record<string, DisplayCurrency>) : {};
  } catch {
    return {};
  }
}
function get() {
  if (!state) state = read();
  return state;
}

export function useDisplayCurrency(email: string) {
  const key = email.toLowerCase().trim();
  const [, force] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const l = () => force(x => x + 1);
    listeners.add(l);
    setReady(true);
    return () => { listeners.delete(l); };
  }, []);

  // SSR/first paint always renders USD so hydration matches.
  const currency: DisplayCurrency = ready && key ? (get()[key] ?? "USD") : "USD";

  const setCurrency = useCallback((c: DisplayCurrency) => {
    if (!key) return;
    const next = { ...get(), [key]: c };
    state = next;
    try { localStorage.setItem(K, JSON.stringify(next)); } catch { /* storage unavailable */ }
    listeners.forEach(l => l());
  }, [key]);

  return { currency, setCurrency };
}
