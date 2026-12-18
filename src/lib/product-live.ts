import { useEffect, useState } from "react";
import { listInvestmentProducts, productRevisionFn } from "./products.functions";
import type { InvestmentProduct } from "./product-catalog";

const EVENT = "quantyra:product-catalog-updated";
let products: InvestmentProduct[] = [];
let revision: string | undefined;
let loadedAt = 0;
let inFlight: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
async function refresh(force = false) {
  if (inFlight) { await inFlight; if (force) return refresh(true); return; }
  inFlight = (async () => {
    try {
      const next = await productRevisionFn();
      if (force || next !== revision || Date.now() - loadedAt > 45 * 60 * 1000) {
        products = await listInvestmentProducts();
        revision = next; loadedAt = Date.now(); listeners.forEach(l => l());
      }
    } catch { /* Keep the last confirmed catalog and retry on the next tick. */ }
  })().finally(() => { inFlight = null; });
  return inFlight;
}
const onUpdate = () => { void refresh(true); };
export function notifyProductUpdate() { window.dispatchEvent(new Event(EVENT)); }
export function useLiveProducts() {
  const [, render] = useState(0);
  useEffect(() => {
    const listener = () => render(n => n + 1);
    listeners.add(listener);
    if (!timer) {
      timer = setInterval(() => void refresh(), 1000);
      window.addEventListener("focus", onUpdate);
      window.addEventListener(EVENT, onUpdate);
    }
    void refresh();
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        clearInterval(timer); timer = undefined;
        window.removeEventListener("focus", onUpdate); window.removeEventListener(EVENT, onUpdate);
      }
    };
  }, []);
  return products;
}