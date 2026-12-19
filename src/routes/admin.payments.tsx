import { createFileRoute } from "@tanstack/react-router";
import { ProfitCollectRequests } from "@/components/InvestmentPlans";
import { useCallback, useEffect, useState } from "react";
import { adminActions, useAdminStore, type Payment } from "@/lib/admin-store";
import { adminReviewProfitTransfer, listProfitTransfers, type ProfitTransfer } from "@/lib/balance.functions";
import { getCloudToken, getSession } from "@/lib/demo-auth";
import { notifyFinancialChange } from "@/lib/financial-live";
import { withTimeout } from "@/lib/async";
import {
  Check,
  X,
  ArrowDownRight,
  ArrowUpRight,
  FileText,
  Download,
  Search,
  Wallet,
  Clock3,
  TrendingUp,
} from "lucide-react";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export const Route = createFileRoute("/admin/payments")({
  head: () => ({
    meta: [
      { title: "Payments \u2014 Quantyra Admin" },
      { name: "description", content: "Payments for the Quantyra Trading platform." },
      { property: "og:title", content: "Payments \u2014 Quantyra Admin" },
      { property: "og:description", content: "Payments for the Quantyra Trading platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PaymentsPage,
});

function PaymentsPage() {
  const { payments } = useAdminStore();
  const [tab, setTab] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [type, setType] = useState<"all" | Payment["type"]>("all");
  const [method, setMethod] = useState<"all" | Payment["method"]>("all");
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<Payment | null>(null);

  const filtered = payments.filter(
    (p) =>
      (tab === "all" || p.status === tab) &&
      (type === "all" || p.type === type) &&
      (method === "all" || p.method === method) &&
      (!query.trim() ||
        [String(p.id), p.user, p.email, p.reference, p.method, p.destination].some((value) =>
          value?.toLowerCase().includes(query.trim().toLowerCase()),
        )),
  );

  const counts = {
    pending: payments.filter((p) => p.status === "pending").length,
    approved: payments.filter((p) => p.status === "approved").length,
    rejected: payments.filter((p) => p.status === "rejected").length,
    all: payments.length,
  };
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const approvedLast30Days = payments.filter((payment) => {
    if (payment.status !== "approved") return false;
    const raw = payment.createdAt.includes("T")
      ? payment.createdAt
      : payment.createdAt.replace(" ", "T");
    const timestamp = Date.parse(raw);
    return Number.isFinite(timestamp) && timestamp >= cutoff;
  });
  const deposits30d = approvedLast30Days
    .filter((p) => p.type === "deposit")
    .reduce((sum, p) => sum + p.amount, 0);
  const withdrawals30d = approvedLast30Days
    .filter((p) => p.type === "withdrawal")
    .reduce((sum, p) => sum + p.amount, 0);
  const netFlow30d = deposits30d - withdrawals30d;

  return (
    <div className="admin-payments-page space-y-5 max-w-7xl">
      <div className="admin-page-heading">
        <div>
          <div className="admin-overview-eyebrow">Quantyra / Finance</div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">
            Payments &amp; ledger
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review user deposits, approve withdrawal requests, and audit payment activity.
          </p>
        </div>
      </div>

      <div className="admin-page-stats">
        <PaymentsStat
          label="Deposits · 30 days"
          value={`$${deposits30d.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Approved deposits"
          tone="blue"
          icon={<ArrowDownRight className="size-4" />}
        />
        <PaymentsStat
          label="Withdrawals · 30 days"
          value={`$${withdrawals30d.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Approved withdrawals"
          tone="slate"
          icon={<ArrowUpRight className="size-4" />}
        />
        <PaymentsStat
          label="Pending approvals"
          value={counts.pending.toString()}
          detail="Awaiting review"
          tone="amber"
          icon={<Clock3 className="size-4" />}
        />
        <PaymentsStat
          label="Net platform flow"
          value={`${netFlow30d >= 0 ? "+" : "−"}$${Math.abs(netFlow30d).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Approved deposits less withdrawals"
          tone={netFlow30d >= 0 ? "green" : "coral"}
          icon={<TrendingUp className="size-4" />}
        />
      </div>

      <section className="admin-payments-ledger admin-page-panel">
        <div className="admin-page-panel-heading admin-payments-ledger-heading">
          <div>
            <h2>Transaction history &amp; approvals</h2>
            <p>Search and review payment activity by status and method.</p>
          </div>
          <div className="admin-payments-tools">
            <label className="admin-page-search">
              <Search className="size-4" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search TXN ID, user, or reference"
              />
            </label>
            <select
              aria-label="Filter payment type"
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
            >
              <option value="all">All types</option>
              <option value="deposit">Deposits</option>
              <option value="withdrawal">Withdrawals</option>
            </select>
            <select
              aria-label="Filter payment method"
              value={method}
              onChange={(e) => setMethod(e.target.value as typeof method)}
            >
              <option value="all">All methods</option>
              <option value="Crypto">Crypto</option>
              <option value="Bank">Bank</option>
              <option value="Card">Card</option>
            </select>
          </div>
        </div>
        <div className="admin-page-filter-row" role="tablist" aria-label="Payment status">
          {(["pending", "all", "approved", "rejected"] as const).map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={tab === status}
              onClick={() => setTab(status)}
              className={`admin-page-filter ${tab === status ? "is-active" : ""}`}
            >
              {status === "all"
                ? "All transactions"
                : status === "approved"
                  ? "Completed"
                  : status === "pending"
                    ? "Pending"
                    : "Rejected"}
              <span>{counts[status]}</span>
            </button>
          ))}
        </div>
        {tab === "pending" && counts.pending > 0 && (
          <div className="admin-payments-notice">
            <Clock3 className="size-4" /> Pending approvals are prioritized for review.
          </div>
        )}
        <div className="admin-table-wrap admin-payments-table-wrap">
          <table className="admin-table admin-payments-table w-full text-sm">
            <thead>
              <tr>
                <th>Transaction</th>
                <th>User</th>
                <th>Type</th>
                <th>Method / destination</th>
                <th>Amount</th>
                <th>Reference</th>
                <th>Receipt</th>
                <th>Date</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td data-label="Transaction" className="font-mono text-xs font-semibold">
                    #TXN-{p.id}
                  </td>
                  <td data-label="User">
                    <div className="admin-payment-user">
                      <span>
                        {p.user
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase())
                          .join("")}
                      </span>
                      <div>
                        <strong>{p.user}</strong>
                        <small>{p.email}</small>
                      </div>
                    </div>
                  </td>
                  <td data-label="Type">
                    <span
                      className={`admin-payment-type ${p.type === "deposit" ? "is-deposit" : "is-withdrawal"}`}
                    >
                      {p.type === "deposit" ? (
                        <ArrowDownRight className="size-3.5" />
                      ) : (
                        <ArrowUpRight className="size-3.5" />
                      )}
                      {p.type}
                    </span>
                  </td>
                  <td data-label="Method / destination">
                    <strong>{p.method}</strong>
                    {p.destination && (
                      <small className="admin-payment-destination">{p.destination}</small>
                    )}
                  </td>
                  <td data-label="Amount" className="font-semibold tabular-nums">
                    USD{" "}
                    {p.amount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td data-label="Reference" className="font-mono text-xs">
                    <span>{p.reference}</span>
                  </td>
                  <td data-label="Receipt">
                    {p.receipt ? (
                      <button
                        type="button"
                        onClick={() => setViewing(p)}
                        className="admin-payment-receipt"
                      >
                        {p.receipt.startsWith("data:image") ? (
                          <ImageWithFallback
                            src={p.receipt}
                            alt="Payment receipt"
                            className="size-9 rounded-md object-cover border border-border"
                            fallback={<FileText className="size-4" />}
                          />
                        ) : (
                          <FileText className="size-4" />
                        )}
                        View
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td data-label="Date" className="text-xs text-muted-foreground">
                    {p.createdAt}
                  </td>
                  <td data-label="Status">
                    <span className={`admin-payment-status is-${p.status}`}>
                      {p.status === "approved" ? "Completed" : p.status}
                    </span>
                  </td>
                  <td data-label="Actions">
                    {p.status === "pending" ? (
                      <div className="admin-payment-actions">
                        <button
                          type="button"
                          onClick={() => adminActions.decidePayment(p.id, true)}
                          aria-label={`Approve payment ${p.reference}`}
                        >
                          <Check className="size-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => adminActions.decidePayment(p.id, false)}
                          aria-label={`Reject payment ${p.reference}`}
                        >
                          <X className="size-3.5" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Resolved</span>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="admin-table-empty">
                    No payments match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="admin-payments-footer">
          Showing {filtered.length} of {payments.length} transactions
        </div>
      </section>

      <section className="admin-profit-requests">
        <div className="admin-page-panel-heading">
          <div>
            <h2>Investment collection requests</h2>
            <p>Review approved profit collection requests.</p>
          </div>
          <Wallet className="size-4 text-primary" />
        </div>
        <ProfitCollectRequests />
      </section>

      <AdminProfitTransfers />

      {viewing?.receipt && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setViewing(null)}
        >
          <div
            className="bg-card border border-border rounded-xl max-w-2xl w-full max-h-[90vh] overflow-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border flex items-center justify-between gap-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <div className="font-semibold text-sm">Payment receipt</div>
                <div className="text-xs text-muted-foreground">
                  {viewing.user} · {viewing.reference} · USD {viewing.amount.toLocaleString()}
                </div>
              </div>
              <button
                onClick={() => setViewing(null)}
                aria-label="Close"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="p-4">
              {viewing.receipt.startsWith("data:image") ? (
                <ImageWithFallback
                  src={viewing.receipt}
                  alt={`Receipt from ${viewing.user}`}
                  className="w-full rounded-lg border border-border"
                  fallback={
                    <p className="p-8 text-center text-sm text-muted-foreground">
                      Receipt preview unavailable.
                    </p>
                  }
                />
              ) : (
                <object
                  data={viewing.receipt}
                  type="application/pdf"
                  className="w-full h-[60vh] rounded-lg border border-border"
                >
                  <p className="text-sm text-muted-foreground">
                    Preview unavailable — use download below.
                  </p>
                </object>
              )}
            </div>
            <div className="p-4 border-t border-border flex flex-wrap gap-2">
              <a
                href={viewing.receipt}
                download={viewing.receiptName || `receipt-${viewing.reference}`}
                className="inline-flex items-center gap-2 rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold"
              >
                <Download className="size-4" /> Download
              </a>
              <a
                href={viewing.receipt}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm font-semibold"
              >
                Open in new tab
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminProfitTransfers() {
  const [transfers, setTransfers] = useState<ProfitTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const result = await listProfitTransfers({ data: { token: getCloudToken() ?? undefined } });
    if (!result.ok) {
      setError(result.error);
      setLoading(false);
      return;
    }
    setTransfers([...result.transfers].sort((a, b) =>
      Number(b.status === "pending") - Number(a.status === "pending") ||
      b.requestedAt.localeCompare(a.requestedAt),
    ));
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 8000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  async function decide(transfer: ProfitTransfer, approved: boolean) {
    if (processingId !== null) return;
    setProcessingId(transfer.id);
    setError(null);
    try {
      const result = await withTimeout(adminReviewProfitTransfer({
        data: {
          token: getCloudToken() ?? undefined,
          id: transfer.id,
          approved,
        },
      }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTransfers(current => current.map(item => item.id === transfer.id
        ? { ...item, status: approved ? "approved" : "rejected", reviewedAt: new Date().toISOString(), reviewedBy: getSession()?.email ?? null }
        : item));
      notifyFinancialChange();
      void refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review profit transfer.");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <section className="admin-page-panel">
      <div className="admin-page-panel-heading">
        <div>
          <h2>Profit transfer requests</h2>
          <p>Approve transfers from Profit Balance to Main Balance. Pending requests appear first.</p>
        </div>
        <Wallet className="size-4 text-primary" />
      </div>
      {error && <p role="alert" className="mb-3 text-sm font-semibold text-destructive">{error}</p>}
      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading profit transfer requests…</p>
      ) : error && transfers.length === 0 ? null : transfers.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No profit transfer requests.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="admin-table w-full min-w-[680px]">
            <thead>
              <tr>
                <th>User</th>
                <th>Amount</th>
                <th>Requested</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map(transfer => (
                <tr key={transfer.id}>
                  <td data-label="User" className="font-medium">{transfer.email}</td>
                  <td data-label="Amount" className="font-semibold tabular-nums">
                    USD {transfer.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td data-label="Requested" className="text-xs text-muted-foreground">
                    {new Date(transfer.requestedAt).toLocaleString()}
                  </td>
                  <td data-label="Status">
                    <span className={`admin-payment-status is-${transfer.status}`}>{transfer.status}</span>
                  </td>
                  <td data-label="Actions">
                    {transfer.status === "pending" ? (
                      <div className="admin-payment-actions">
                        <button
                          type="button"
                          disabled={processingId !== null}
                          onClick={() => void decide(transfer, true)}
                          aria-label={`Approve profit transfer ${transfer.id}`}
                        >
                          <Check className="size-3.5" />
                          {processingId === transfer.id ? "Updating…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={processingId !== null}
                          onClick={() => void decide(transfer, false)}
                          aria-label={`Reject profit transfer ${transfer.id}`}
                        >
                          <X className="size-3.5" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {transfer.reviewedAt ? new Date(transfer.reviewedAt).toLocaleString() : "Resolved"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PaymentsStat({
  label,
  value,
  detail,
  tone,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <article className={`admin-page-stat admin-page-stat-${tone}`}>
      <div className="admin-page-stat-top">
        <span>{label}</span>
        <i>{icon}</i>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}
