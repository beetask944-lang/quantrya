import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getPortfolioAdjustmentFn } from "./holdings.functions";
import { getCloudToken } from "./demo-auth";
import { subscribeFinancialChanges } from "./financial-live";

/** Central administrator adjustment to a user's portfolio value; live-synced. */
export function usePortfolioAdjustment(email?: string) {
  const fetchAdj = useServerFn(getPortfolioAdjustmentFn);
  const [amount, setAmount] = useState(0);
  const refresh = useCallback(async () => {
    const token = getCloudToken();
    if (!token) return;
    try { const r = await fetchAdj({ data: { token, email } }); if (r.ok) setAmount(r.amount); } catch { /* keep last */ }
  }, [fetchAdj, email]);
  useEffect(() => {
    void refresh();
    const off = subscribeFinancialChanges(() => void refresh());
    const id = setInterval(() => void refresh(), 4000);
    return () => { off(); clearInterval(id); };
  }, [refresh]);
  return { amount, refresh };
}
