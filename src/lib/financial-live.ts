import { getCloudToken } from "./demo-auth";

const listeners = new Set<() => void>();
let running = false;
let abort: AbortController | undefined;
export function notifyFinancialChange() { listeners.forEach(listener => listener()); }
export function subscribeFinancialChanges(listener: () => void) {
  listeners.add(listener);
  if (!running && typeof window !== "undefined") { running = true; void connect(); }
  return () => { listeners.delete(listener); if (!listeners.size) { running = false; abort?.abort(); } };
}
async function connect() {
  let revision = "";
  while (running) {
    const token = getCloudToken();
    if (!token) { await new Promise(resolve => setTimeout(resolve,1000)); continue; }
    abort = new AbortController();
    try {
      const response = await fetch("/api/public/live-finances", { method:"POST", headers:{ Authorization:`Bearer ${token}`, "Content-Type":"application/json" }, body:JSON.stringify({revision}), signal:abort.signal });
      if (!response.ok) throw new Error("Live connection unavailable");
      const result = await response.json();
      if (result.revision !== revision) { revision=result.revision; notifyFinancialChange(); }
    } catch { if (running) await new Promise(resolve=>setTimeout(resolve,1000)); }
  }
}
