import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { InvestmentRecord } from "./investments.functions";

type FinancialJson =
  string | number | boolean | null | FinancialJson[] | { [key: string]: FinancialJson };
type FinancialData = { [key: string]: FinancialJson };

export type UserFinancialPayment = {
  id: number;
  email: string;
  status: "pending" | "approved" | "rejected";
  data: FinancialData;
  created_at: string;
};

export type UserFinancialLedgerEntry = {
  id: number;
  email: string;
  delta: number;
  balance_after: number;
  kind: string;
  ref: string | null;
  created_at: string;
};

export type UserEarningsLedgerEntry = {
  id: number;
  email: string;
  delta: number;
  amount_after: number;
  kind: string;
  ref: string;
  created_at: string;
};

export type UserProfitTransfer = {
  id: number;
  email: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  request_ref: string;
  requested_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
};

export type UserFinancialHolding = {
  email: string;
  sym: string;
  name: string;
  units: number;
  cost_usd: number;
  pnl_adjustment: number;
  updated_at: string;
};

export type UserFinancialTrade = {
  id: number;
  email: string;
  data: FinancialData;
  created_at: string;
};

export type UserFinancialAccount = {
  email: string;
  username: string;
  phone: string | null;
  role: "user";
  status: string;
  created_at: string;
  data: FinancialData;
};

export type UserFinancialSnapshot = {
  email: string;
  account: UserFinancialAccount;
  balance: number;
  profitBalance: number;
  investments: InvestmentRecord[];
  payments: UserFinancialPayment[];
  ledger: UserFinancialLedgerEntry[];
  earningsLedger: UserEarningsLedgerEntry[];
  profitTransfers: UserProfitTransfer[];
  holdings: UserFinancialHolding[];
  trades: UserFinancialTrade[];
};

export const getUserFinancialSnapshot = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("get_user_dashboard_snapshot", {
      _token: data.token,
    });
    if (error) {
      console.error("Could not load user financial snapshot", error.message);
      throw new Error(
        "Could not load live financial data. Confirm the accurate-user-financials SQL has been applied.",
      );
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      throw new Error("Could not load live financial data.");
    }
    const snapshot = result as UserFinancialSnapshot;
    if (
      typeof snapshot.email !== "string" ||
      typeof snapshot.balance !== "number" ||
      typeof snapshot.profitBalance !== "number" ||
      !snapshot.account ||
      !Array.isArray(snapshot.investments) ||
      !Array.isArray(snapshot.payments) ||
      !Array.isArray(snapshot.ledger) ||
      !Array.isArray(snapshot.earningsLedger) ||
      !Array.isArray(snapshot.profitTransfers) ||
      !Array.isArray(snapshot.holdings) ||
      !Array.isArray(snapshot.trades)
    ) {
      throw new Error("The live financial response has an invalid shape.");
    }
    return snapshot;
  });
