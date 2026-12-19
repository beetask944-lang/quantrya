import { useRef, useState } from "react";
import { Wallet, ArrowDownToLine, ArrowUpFromLine, Copy, Check, ShieldCheck, Info, Upload, Clock, X, History, Landmark } from "lucide-react";
import { VerifyModal } from "@/components/BiometricPrompt";

import { adminActions, paymentMethodsReady, useAdminStore, type Payment } from "@/lib/admin-store";
import { isRealUserEmail } from "@/lib/demo-auth";
import { hasSufficientFunds } from "@/lib/funds-policy";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { ProfitBalancePanel } from "@/components/ProfitBalancePanel";
import type { UserFinancialSnapshot } from "@/lib/user-financials.functions";
import { isAdminBalanceAdjustment } from "@/lib/financial-amounts";

type PayoutMethod = { id: string; label: string; address: string };

function usePayoutMethods(): PayoutMethod[] {
  const { settings } = useAdminStore();
  const { payoutWallets: w, payoutEnabled: on, bankPayout: b } = settings;
  const bankLine = [b.bankName, b.accountName, b.accountNumber && `ACC ${b.accountNumber}`, b.swift && `SWIFT ${b.swift}`]
    .filter(Boolean).join(" · ");
  const all: (PayoutMethod & { on: boolean })[] = [
    { id: "usdt", label: "USDT (TRC20)", address: w.usdt, on: on.usdt },
    { id: "btc", label: "Bitcoin", address: w.btc, on: on.btc },
    { id: "eth", label: "Ethereum", address: w.eth, on: on.eth },
    { id: "bank", label: "Bank Transfer", address: bankLine || "Bank details available on request", on: on.bank },
  ];
  if (!paymentMethodsReady()) return [];
  return all.filter(m => m.on).map(({ on: _on, ...m }) => m);
}

function channelOf(id: string): Payment["method"] {
  return id === "bank" ? "Bank" : "Crypto";
}

function PaymentMethodMark({ id }: { id: string }) {
  if (id === "bank") return <Landmark aria-hidden="true" className="size-5 text-slate-600" />;
  if (id === "eth") return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
      <path d="m12 1.8-6.1 10.1L12 15.5l6.1-3.6L12 1.8Zm0 13.7-6.1-3.6L12 22.2l6.1-10.3-6.1 3.6Z" fill="#627EEA" />
    </svg>
  );
  const isBitcoin = id === "btc";
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
      <circle cx="12" cy="12" r="11" fill={isBitcoin ? "#F7931A" : "#26A17B"} />
      <text x="12" y="12.5" fill="#fff" fontFamily="system-ui, sans-serif" fontSize="13" fontWeight="700" textAnchor="middle" dominantBaseline="middle">
        {isBitcoin ? "₿" : "₮"}
      </text>
    </svg>
  );
}

const QUICK = [100, 500, 1000, 5000];

type Mode = "deposit" | "withdraw";

export function WalletPanel({
  balance, profitBalance, email, name, available, initialMode = "deposit", financialSnapshot,
}: { balance: number; profitBalance: number; email: string; name?: string; available?: number; initialMode?: Mode; financialSnapshot: UserFinancialSnapshot }) {
  const withdrawable = available ?? balance;
  const [mode, setMode] = useState<Mode>(initialMode);
  const displayName = name || email;

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-primary text-primary-foreground p-5">
        <p className="text-sm opacity-90 inline-flex items-center gap-2"><Wallet className="size-4" /> Main Balance</p>
        <p className="mt-1 text-3xl font-extrabold">USD {balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-muted p-1">
        {(["deposit", "withdraw"] as Mode[]).map(m => (
          <button key={m} onClick={() => setMode(m)}
            className={`rounded-xl py-2.5 text-sm font-semibold capitalize inline-flex items-center justify-center gap-2 ${mode === m ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
            {m === "deposit" ? <ArrowDownToLine className="size-4" /> : <ArrowUpFromLine className="size-4" />}{m}
          </button>
        ))}
      </div>

      {mode === "deposit"
        ? <DepositPage email={email} name={displayName} />
        : <WithdrawPage balance={withdrawable} email={email} name={displayName} />}

      <ProfitBalancePanel email={email} balance={profitBalance} />
      <TransactionHistory snapshot={financialSnapshot} />
    </section>
  );
}

function TransactionHistory({ snapshot }: { snapshot: UserFinancialSnapshot }) {
  const payments = snapshot.payments.map(payment => {
    const data = payment.data;
    const type = data.type === "withdrawal" ? "withdrawal" : "deposit";
    return {
      id: `payment-${payment.id}`,
      category: type,
      title: type === "deposit" ? "Deposit" : "Withdrawal",
      amount: (type === "deposit" ? 1 : -1) * (Number(data.amount) || 0),
      status: payment.status,
      date: String(data.createdAt ?? payment.created_at),
      detail: [data.method, data.destination, data.reference].filter(Boolean).join(" · "),
      payment: {
        id: payment.id,
        user: String(data.user ?? snapshot.account.data.name ?? snapshot.email),
        email: payment.email,
        type,
        amount: Number(data.amount) || 0,
        method: data.method === "Bank" ? "Bank" as const : data.method === "Card" ? "Card" as const : "Crypto" as const,
        reference: String(data.reference ?? ""),
        status: payment.status,
        createdAt: String(data.createdAt ?? payment.created_at),
        receipt: typeof data.receipt === "string" ? data.receipt : undefined,
        receiptName: typeof data.receiptName === "string" ? data.receiptName : undefined,
        destination: typeof data.destination === "string" ? data.destination : undefined,
      } satisfies Payment,
    };
  });
  const adjustments = snapshot.ledger
    .filter(entry =>
      entry.kind !== "payment"
      && entry.kind !== "profit-transfer"
      && entry.kind !== "profit_transfer"
      && !isAdminBalanceAdjustment(entry.kind),
    )
    .map(entry => ({
      id: `ledger-${entry.id}`,
      category: "adjustment",
      title: `${entry.kind.replace(/[-_]/g, " ")} balance change`,
      amount: entry.delta,
      status: "approved",
      date: entry.created_at,
      detail: entry.ref ?? "Wallet ledger",
      payment: undefined,
    }));
  const earningsAdjustments = snapshot.earningsLedger
    .filter(entry =>
      entry.kind !== "profit-transfer"
      && entry.kind !== "profit_transfer"
      && !isAdminBalanceAdjustment(entry.kind),
    )
    .map(entry => ({
      id: `earnings-${entry.id}`,
      category: "adjustment",
      title: "Profit Balance adjustment",
      amount: entry.delta,
      status: "approved",
      date: entry.created_at,
      detail: entry.ref,
      payment: undefined,
    }));
  const transfers = snapshot.profitTransfers.map(transfer => ({
    id: `profit-transfer-${transfer.id}`,
    category: "profit-transfer",
    title: "Profit transfer",
    amount: transfer.amount,
    status: transfer.status,
    date: transfer.requested_at,
    detail: "Profit Balance to Main Balance",
    payment: undefined,
  }));
  const allRows = [...payments, ...adjustments, ...earningsAdjustments, ...transfers]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const [filter, setFilter] = useState<"all" | "deposit" | "withdrawal">("all");
  const [limit, setLimit] = useState(8);
  const [viewing, setViewing] = useState<Payment | null>(null);

  const mine = payments;
  const rows = allRows.filter(p => filter === "all" || p.category === filter);
  const shown = rows.slice(0, limit);

  const sum = (t: Payment["type"]) => mine
    .filter(p => p.category === t && p.status === "approved")
    .reduce((a, p) => a + Math.abs(p.amount), 0);

  return (
    <div className="rounded-2xl bg-card border border-border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold inline-flex items-center gap-2"><History className="size-4 text-primary" /> Transaction history</h3>
        <div className="flex gap-1 rounded-xl bg-muted p-1 text-xs font-semibold">
          {([["all", "All"], ["deposit", "Deposits"], ["withdrawal", "Withdrawals"]] as const).map(([id, label]) => (
            <button key={id} onClick={() => { setFilter(id); setLimit(8); }}
              className={`rounded-lg px-3 py-1.5 ${filter === id ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-accent/60 border border-primary/15 p-3">
          <p className="text-xs text-muted-foreground">Total deposited</p>
          <p className="font-extrabold">USD {sum("deposit").toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
        </div>
        <div className="rounded-xl bg-accent/60 border border-primary/15 p-3">
          <p className="text-xs text-muted-foreground">Total withdrawn</p>
          <p className="font-extrabold">USD {sum("withdrawal").toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No transactions yet. Your deposits and withdrawals will appear here.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {shown.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${p.amount >= 0 ? "bg-primary/15 text-primary" : "bg-muted text-foreground"}`}>
                  {p.amount >= 0 ? <ArrowDownToLine className="size-4" /> : <ArrowUpFromLine className="size-4" />}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">{p.title} · USD {Math.abs(p.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                  <p className="text-xs text-muted-foreground truncate">{p.detail} · {p.date}</p>
                  {p.payment?.receipt && (
                    <button onClick={() => setViewing(p.payment ?? null)} className="mt-0.5 text-xs font-semibold text-primary underline-offset-2 hover:underline">
                      View receipt
                    </button>
                  )}
                </div>
              </div>
              <span className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                p.status === "pending" ? "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300"
                  : p.status === "approved" ? "bg-primary/15 text-primary"
                  : "bg-destructive/15 text-destructive"}`}>
                {p.status === "pending" && <Clock className="size-3" />}
                {p.status === "pending" ? "Pending" : p.status === "approved" ? "Approved" : "Rejected"}
              </span>
            </li>
          ))}
        </ul>
      )}

      {rows.length > shown.length && (
        <button onClick={() => setLimit(l => l + 10)} className="mt-3 w-full rounded-full border border-border py-2 text-sm font-semibold">
          Show more
        </button>
      )}

      {viewing?.receipt && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl bg-card border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold truncate">{viewing.receiptName || "Payment receipt"}</p>
              <button aria-label="Close receipt" onClick={() => setViewing(null)} className="rounded-lg border border-border p-2">
                <X className="size-4" />
              </button>
            </div>
            {viewing.receipt.startsWith("data:image")
              ? <ImageWithFallback src={viewing.receipt} alt="Payment receipt" className="max-h-[60vh] w-full rounded-xl object-contain bg-muted" fallback={<p className="p-8 text-center text-sm text-muted-foreground">Receipt preview unavailable.</p>} />
              : <div className="grid h-40 place-items-center rounded-xl bg-muted text-sm font-semibold">PDF document</div>}
            <a href={viewing.receipt} download={viewing.receiptName || "receipt"}
              className="block w-full rounded-full bg-primary text-primary-foreground py-2.5 text-center text-sm font-bold">
              Download
            </a>
          </div>
        </div>
      )}
    </div>
  );
}


function ReceiptUpload({
  receipt, receiptName, onChange,
}: { receipt: string; receiptName: string; onChange: (data: string, fileName: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  function pick(file: File | undefined) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) { setError("Receipt must be smaller than 3MB."); return; }
    setError("");
    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result), file.name);
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <p className="text-sm font-semibold mb-1">Upload payment receipt</p>
      <input ref={ref} type="file" accept="image/*,application/pdf" className="hidden"
        onChange={e => pick(e.target.files?.[0])} />
      {receipt ? (
        <div className="flex items-center gap-3 rounded-xl border border-border p-3">
          {receipt.startsWith("data:image")
            ? <ImageWithFallback src={receipt} alt="Payment receipt preview" className="size-14 rounded-lg object-cover" fallback={<span className="grid size-14 place-items-center rounded-lg bg-muted text-[10px] text-muted-foreground">No preview</span>} />
            : <div className="size-14 grid place-items-center rounded-lg bg-muted text-xs font-semibold">PDF</div>}
          <p className="flex-1 truncate text-sm">{receiptName}</p>
          <button aria-label="Remove receipt" onClick={() => onChange("", "")} className="rounded-lg border border-border p-2">
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <button onClick={() => ref.current?.click()}
          className="w-full rounded-xl border border-dashed border-input py-4 text-sm font-semibold text-muted-foreground inline-flex items-center justify-center gap-2">
          <Upload className="size-4" /> Choose receipt image or PDF
        </button>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function DepositPage({ email, name }: { email: string; name: string }) {
  const METHODS = usePayoutMethods();
  const [method, setMethod] = useState<string>(METHODS[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [copied, setCopied] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = METHODS.find(x => x.id === method) ?? METHODS[0];
  const amt = parseFloat(amount);

  function copy() {
    if (!m) return;
    navigator.clipboard?.writeText(m.address);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  }

  async function submit() {
    if (!m || !receipt || submitting) return;
    setSubmitting(true); setError(null); setSubmitted(false);
    try {
      const req = await adminActions.submitPayment({
        user: name, email, type: "deposit", amount: amt,
        method: channelOf(m.id), receipt, receiptName, destination: m.label,
      });
      // Sample/virtual accounts are settled instantly; real users wait for admin approval.
      if (!isRealUserEmail(email)) adminActions.decidePayment(req.id, true);
      setAmount(""); setReceipt(""); setReceiptName(""); setStep(1);
      setSubmitted(true);
      setTimeout(() => setSubmitted(false), 6000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit request.");
    } finally { setSubmitting(false); }
  }

  if (!m) {
    return (
      <div className="rounded-2xl bg-card border border-border p-5 text-sm text-muted-foreground">
        Deposits are temporarily unavailable. Please contact support.
      </div>
    );
  }

  if (step === 2) {
    return (
      <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
        <div>
          <h2 className="font-bold text-lg">Complete your deposit</h2>
          <p className="text-sm text-muted-foreground">Send exactly the amount below using {m.label}.</p>
        </div>
        <div className="rounded-xl bg-accent/60 border border-primary/20 p-4 text-center">
          <p className="text-xs text-muted-foreground">Amount to deposit</p>
          <p className="text-3xl font-extrabold">USD {amt.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-wallet-address/35 bg-wallet-address/8 p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-wallet-address">
            {m.id === "bank" ? "Account details" : "Wallet address"}
          </p>
          <code className="mt-1.5 block break-all font-mono text-base font-extrabold leading-snug text-wallet-address sm:text-lg">
            {m.address}
          </code>
          <button onClick={copy}
            className="mt-3 w-full rounded-lg bg-primary text-primary-foreground px-3 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-1">
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy address"}
          </button>
        </div>
        <ol className="text-sm text-muted-foreground space-y-1 list-decimal pl-5">
          <li>Send the exact amount to the address above.</li>
          <li>Upload your transaction receipt below.</li>
          <li>Submit your deposit request.</li>
        </ol>
        <ReceiptUpload receipt={receipt} receiptName={receiptName}
          onChange={(d, n) => { setReceipt(d); setReceiptName(n); }} />
        <div className="flex gap-2">
          <button onClick={() => setStep(1)} className="flex-1 rounded-full border border-border py-3 font-semibold">Back</button>
          <button disabled={!receipt || submitting} onClick={submit}
            className="flex-1 rounded-full bg-primary text-primary-foreground py-3 font-bold disabled:opacity-50">{submitting ? "Submitting…" : "I have paid"}</button>
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
        {!receipt && <p className="text-xs text-muted-foreground">Attach your payment receipt to enable submission.</p>}
        <p className="text-xs text-muted-foreground inline-flex items-center gap-1"><ShieldCheck className="size-3.5 text-primary" /> Protected by 256-bit SSL encryption</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div className="md:col-span-2 rounded-2xl bg-card border border-border p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-lg">Make a deposit</h2>
          <span className="text-xs text-primary inline-flex items-center gap-1"><ShieldCheck className="size-3.5" /> Secure</span>
        </div>
        {submitted && (
          <p className="rounded-xl bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 px-3 py-2 text-sm font-semibold inline-flex items-center gap-2">
            <Clock className="size-4" /> Pending
          </p>
        )}
        <label className="block text-sm font-semibold">
          <span className="inline-flex items-center gap-2">Payment method {m && <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-xs"><PaymentMethodMark id={m.id} />{m.label}</span>}</span>
          <select value={method} onChange={e => setMethod(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring">
            {METHODS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Quick amounts</p>
          <div className="flex flex-wrap gap-2">
            {QUICK.map(q => (
              <button key={q} onClick={() => setAmount(String(q))}
                className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent/60">${q.toLocaleString()}</button>
            ))}
          </div>
        </div>
        <label className="block text-sm font-semibold">
          Amount to deposit (USD)
          <input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
        </label>
        <button disabled={!(amt > 0)} onClick={() => setStep(2)}
          className="w-full rounded-full bg-primary text-primary-foreground py-3 font-bold disabled:opacity-50">Proceed with deposit</button>
      </div>
      <div className="rounded-2xl bg-card border border-border p-5">
        <h3 className="font-bold">How to deposit</h3>
        <ol className="mt-2 text-sm text-muted-foreground space-y-2 list-decimal pl-5">
          <li>Choose your payment method</li>
          <li>Enter the deposit amount</li>
          <li>Complete the payment and upload your receipt</li>
          <li>Pending</li>
        </ol>
      </div>
    </div>
  );
}

function WithdrawPage({ balance, email, name }: { balance: number; email: string; name: string }) {
  const METHODS = usePayoutMethods();
  const [method, setMethod] = useState("");
  const [amount, setAmount] = useState("");
  const [dest, setDest] = useState("");
  const [done, setDone] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = METHODS.find(x => x.id === method);
  const amt = parseFloat(amount);
  const insufficient = balance <= 0 || (Number.isFinite(amt) && amt > 0 && !hasSufficientFunds(amt, balance));
  const valid = !!m && amt >= 50 && hasSufficientFunds(amt, balance) && dest.trim().length > 5;

  async function confirmWithdraw() {
    setVerifying(false);
    if (!m || submitting) return;
    if (!valid) {
      if (insufficient) setError("Insufficient funds — deposit first.");
      return;
    }
    setSubmitting(true); setError(null); setDone(false);
    try {
      const req = await adminActions.submitPayment({
        user: name, email, type: "withdrawal", amount: amt,
        method: channelOf(m.id), destination: `${m.label} · ${dest.trim()}`,
      });
      if (!isRealUserEmail(email)) adminActions.decidePayment(req.id, true);
      setAmount(""); setDest("");
      setDone(true);
      setTimeout(() => setDone(false), 6000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not submit request.");
    } finally { setSubmitting(false); }
  }

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div className="md:col-span-2 rounded-2xl bg-card border border-border p-5 space-y-4">
        <div>
          <h2 className="font-bold text-lg">Withdraw funds</h2>
          <p className="text-sm text-muted-foreground">Choose your preferred method for receiving funds.</p>
        </div>
        <label className="block text-sm font-semibold">
          <span className="inline-flex items-center gap-2">Payment method {m && <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-xs"><PaymentMethodMark id={m.id} />{m.label}</span>}</span>
          <select value={method} onChange={e => { setMethod(e.target.value); setError(null); }}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring">
            <option value="">Choose a withdrawal method</option>
            {METHODS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        {m && (
          <>
            <div className="rounded-xl bg-accent/60 border border-primary/20 p-4">
              <p className="inline-flex items-center gap-2 font-semibold"><PaymentMethodMark id={m.id} />{m.label} withdrawal</p>
              <p className="text-xs text-muted-foreground">Secure & encrypted transaction.</p>
            </div>
            <label className="block text-sm font-semibold">
              Amount to withdraw (USD)
              <input type="number" min="50" value={amount} onChange={e => { setAmount(e.target.value); setError(null); }} placeholder="Enter amount"
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
              <span className="block mt-1 text-xs font-normal text-muted-foreground">Available balance: USD {balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </label>
            {insufficient && <p role="alert" className="text-sm font-semibold text-destructive">Insufficient funds — deposit first.</p>}
            <label className="block text-sm font-semibold">
              {m.id === "bank" ? "Bank account details" : `${m.label} address`}
              <input value={dest} onChange={e => setDest(e.target.value)} placeholder={m.id === "bank" ? "Bank, account name & number" : "Enter wallet address"}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
              <span className="block mt-1 text-xs font-normal text-muted-foreground">Please double-check the details to avoid loss of funds.</span>
            </label>
            <button disabled={!valid || submitting} onClick={() => { setError(null); setVerifying(true); }}
              className="w-full rounded-full bg-primary text-primary-foreground py-3 font-bold disabled:opacity-50">{submitting ? "Submitting…" : "Complete withdrawal"}</button>
            <p className="text-xs text-muted-foreground inline-flex items-center gap-1"><ShieldCheck className="size-3.5 text-primary" /> Withdrawals require password, fingerprint or face verification.</p>
            {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
            {done && (
              <p className="text-sm font-semibold text-yellow-700 dark:text-yellow-300 inline-flex items-center gap-2">
                <Clock className="size-4" /> Pending
              </p>
            )}
            {verifying && (
              <VerifyModal
                email={email}
                title="Confirm withdrawal"
                description={`Confirm withdrawal of USD ${(amt || 0).toLocaleString()} via ${m.label}.`}
                onCancel={() => setVerifying(false)}
                onVerified={confirmWithdraw}
              />
            )}
          </>
        )}
      </div>
      <div className="rounded-2xl bg-card border border-border p-5">
        <h3 className="font-bold inline-flex items-center gap-2"><Info className="size-4 text-primary" /> Withdrawal information</h3>
        <ul className="mt-2 text-sm text-muted-foreground space-y-2">
          <li>Withdrawal requests are processed immediately and funds are deducted from your Main Balance pending approval.</li>
          <li>If a withdrawal is rejected, your funds will be automatically returned to your Main Balance.</li>
          <li>Minimum withdrawal amount: $50</li>
          <li>A 1% fee applies to all withdrawals.</li>
        </ul>
      </div>
    </div>
  );
}
