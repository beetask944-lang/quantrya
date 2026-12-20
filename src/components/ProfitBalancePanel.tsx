import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Clock3, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCloudToken } from "@/lib/demo-auth";
import {
  getProfitTransferPolicy,
  listProfitTransfers,
  requestProfitTransfer,
  type ProfitTransfer,
  type ProfitTransferPolicy,
} from "@/lib/balance.functions";
import { patchCachedFinancialSnapshot } from "@/lib/user-financials";
import { notifyFinancialChange } from "@/lib/financial-live";
import { withTimeout } from "@/lib/async";
import { refreshProfitBalance } from "@/lib/wallet-store";

type Props = {
  email: string;
  balance: number;
  hidden?: boolean;
};

const money = (amount: number) =>
  `USD ${amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export function ProfitBalancePanel({ email, balance, hidden = false }: Props) {
  const [transfers, setTransfers] = useState<ProfitTransfer[]>([]);
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [policy, setPolicy] = useState<ProfitTransferPolicy | null>(null);
  const [policyLoading, setPolicyLoading] = useState(true);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const owner = email.toLowerCase().trim();

  const loadHistory = useCallback(async () => {
    const result = await listProfitTransfers({ data: { token: getCloudToken() ?? undefined } });
    if (!result.ok) {
      setHistoryError(result.error);
      setLoading(false);
      return;
    }
    setTransfers(result.transfers);
    setHistoryError(null);
    setLoading(false);
  }, []);

  const loadPolicy = useCallback(async () => {
    try {
      const result = await getProfitTransferPolicy({ data: { token: getCloudToken() ?? undefined } });
      if (!result.ok) {
        setPolicyError(result.error);
        setPolicyLoading(false);
        return;
      }
      setPolicy(result.policy);
      setPolicyError(null);
      setPolicyLoading(false);
    } catch (cause) {
      setPolicyError(cause instanceof Error ? cause.message : "Could not check transfer availability.");
      setPolicyLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    void loadPolicy();
    const historyTimer = window.setInterval(() => {
      if (!document.hidden) void loadHistory();
    }, 8000);
    const policyTimer = window.setInterval(() => {
      if (!document.hidden) void loadPolicy();
    }, 4000);
    const onFocus = () => {
      void loadHistory();
      void loadPolicy();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(historyTimer);
      window.clearInterval(policyTimer);
      window.removeEventListener("focus", onFocus);
    };
  }, [loadHistory, loadPolicy]);

  const pendingTotal = useMemo(
    () =>
      transfers
        .filter(
          (transfer) =>
            transfer.status === "pending" && transfer.email.toLowerCase().trim() === owner,
        )
        .reduce((sum, transfer) => sum + transfer.amount, 0),
    [owner, transfers],
  );
  const available = Math.max(0, balance - pendingTotal);
  const parsedAmount = Number(amount);
  const transferAllowed = !!policy && (
    policy.enabled ||
    (policy.limit !== null && balance >= policy.limit)
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!transferAllowed) {
      setError("Not yet time to transfer — trade more to unlock transfers.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > available) {
      setError("Enter an amount within your available Profit Balance.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const ref = crypto.randomUUID();
      const result = await withTimeout(requestProfitTransfer({
        data: {
          token: getCloudToken() ?? undefined,
          amount: parsedAmount,
          ref,
        },
      }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAmount("");
      setNotice("Transfer request submitted for review.");
      patchCachedFinancialSnapshot(owner, snapshot => ({
        ...snapshot,
        profitBalance: Math.max(0, snapshot.profitBalance - result.transfer.amount),
        profitTransfers: [{
          id: result.transfer.id,
          email: owner,
          amount: result.transfer.amount,
          status: result.transfer.status,
          request_ref: ref,
          requested_at: result.transfer.requestedAt,
          reviewed_at: null,
          reviewed_by: null,
        }, ...snapshot.profitTransfers.filter(row => row.id !== result.transfer.id)],
      }));
      notifyFinancialChange();
      void Promise.all([loadHistory(), refreshProfitBalance(owner)]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit transfer request.");
    } finally {
      setSubmitting(false);
    }
  }

  function displayAmount(value: number) {
    return hidden ? "••••" : money(value);
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold inline-flex items-center gap-2">
            <ArrowRightLeft className="size-4 text-primary" />
            Profit Balance
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Realized profits are separate from your spendable Main Balance.
          </p>
        </div>
        <p className="text-right font-bold tabular-nums">{displayAmount(balance)}</p>
      </div>

        {policyLoading ? (
          <p role="status" className="mt-4 text-sm text-muted-foreground">Checking transfer availability…</p>
        ) : policyError ? (
          <p role="alert" className="mt-4 text-sm font-semibold text-destructive">{policyError}</p>
        ) : transferAllowed ? (
          <p role="status" className="mt-4 text-sm font-semibold text-success">
            Available to transfer{policy?.enabled ? " — transfers enabled." : " — transfer threshold reached."}
          </p>
        ) : (
          <div role="status" className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p className="font-semibold">Not yet time to transfer — trade more.</p>
            {policy?.limit !== null && policy?.limit !== undefined ? (
              <p className="mt-1 text-muted-foreground">
                Transfers unlock when your Profit Balance reaches {displayAmount(policy.limit)}. Current Profit Balance: {displayAmount(balance)}.
              </p>
            ) : (
              <p className="mt-1 text-muted-foreground">Transfers are currently unavailable — continue trading to unlock them.</p>
            )}
          </div>
        )}

      <form
        onSubmit={submit}
        className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      >
        <label className="block text-sm font-semibold">
          Transfer to Main Balance (USD)
          <input
            type="number"
            min="0.01"
            max={available.toFixed(2)}
            step="0.01"
            value={amount}
            disabled={policyLoading || !!policyError || !transferAllowed}
            onChange={(event) => {
              setAmount(event.target.value);
              setError(null);
              setNotice(null);
            }}
            placeholder="0.00"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring"
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Available to request: {displayAmount(available)} · Pending requests remain reserved.
          </span>
        </label>
        <Button
          type="submit"
          disabled={
            submitting ||
              policyLoading ||
              !!policyError ||
              !transferAllowed ||
            available <= 0 ||
            !Number.isFinite(parsedAmount) ||
            parsedAmount <= 0 ||
            parsedAmount > available
          }
        >
          {submitting ? "Submitting…" : "Request transfer"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm font-semibold text-primary">
          {notice}
        </p>
      )}

      <div className="mt-5 border-t border-border pt-4">
        <h3 className="font-semibold inline-flex items-center gap-2">
          <History className="size-4 text-primary" />
          Profit transfer history
        </h3>
        {historyError && (
          <p role="alert" className="mt-3 text-sm font-semibold text-destructive">
            {historyError}
          </p>
        )}
        {loading ? (
          <p className="mt-3 text-sm text-muted-foreground">Loading transfer history…</p>
        ) : historyError ? null : transfers.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No transfer requests yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {transfers.map((transfer) => (
              <li
                key={transfer.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="font-semibold tabular-nums">{displayAmount(transfer.amount)}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(transfer.requestedAt).toLocaleString()}
                    {transfer.reviewedAt
                      ? ` · Reviewed ${new Date(transfer.reviewedAt).toLocaleString()}`
                      : ""}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                    transfer.status === "approved"
                      ? "bg-success/10 text-success"
                      : transfer.status === "rejected"
                        ? "bg-destructive/10 text-destructive"
                        : "bg-yellow-500/10 text-yellow-700 dark:text-yellow-300"
                  }`}
                >
                  {transfer.status === "pending" && <Clock3 className="size-3" />}
                  {transfer.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
