import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAdminStore } from "@/lib/admin-store";
import { listAccounts, syncAccountsFromCloud, type Account } from "@/lib/demo-auth";
import { Users, Wallet, TrendingUp, AlertCircle, ArrowUpRight, ArrowDownRight, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [
    {"title": "Overview \u2014 Quantyra Admin"},
    {"name": "description", "content": "Overview for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Overview \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Overview for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: Overview,
});

function Overview() {
  const store = useAdminStore();
  // Only real registered accounts count here — no simulated community feed data.
  const [accounts, setAccounts] = useState<Account[]>([]);
  useEffect(() => {
    setAccounts(listAccounts());
    // Pull the shared platform accounts so the overview matches every device.
    void syncAccountsFromCloud().then(all => setAccounts(all.filter(a => (a.status ?? "active") !== "deleted")));
  }, []);

  const realUsers = accounts.filter(a => a.role === "user");
  const admins = accounts.filter(a => a.role === "admin");
  const realEmails = new Set(realUsers.map(a => a.email.toLowerCase()));

  const users = store.users.filter(u => realEmails.has(u.email.toLowerCase()));
  const realNames = new Set([...realUsers.map(a => a.name), ...users.map(u => u.name)]);
  const payments = store.payments.filter(p => realEmails.has(p.email.toLowerCase()));
  const trades = store.trades.filter(t => realNames.has(t.user));

  const aum = users.reduce((s, u) => s + u.balance, 0);
  const pendingPayments = payments.filter(p => p.status === "pending");
  const pendingDeposits = pendingPayments.filter(p => p.type === "deposit");
  const pendingWithdrawals = pendingPayments.filter(p => p.type === "withdrawal");
  const openTrades = trades.filter(t => t.status === "open");
  const pendingTrades = trades.filter(t => t.status === "pending");
  const totalPnl = trades.reduce((s, t) => s + t.pnl, 0);

  const activeTraders = users.filter(u => u.status === "active").length;
  const pendingKyc = users.filter(u => u.kyc === "pending").length;
  const stats = [
    {
      label: "Assets under management",
      value: `USD ${aum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      detail: `USD ${pendingPayments.reduce((sum, payment) => sum + payment.amount, 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} pending`,
      icon: Wallet,
      tone: "blue",
    },
    { label: "Total users", value: realUsers.length, detail: `${admins.length} administrator accounts`, icon: Users, tone: "slate" },
    { label: "Active traders", value: activeTraders, detail: `${openTrades.length} open trades`, icon: TrendingUp, tone: "teal" },
    {
      label: "Platform P&L",
      value: `${totalPnl >= 0 ? "+" : "−"}USD ${Math.abs(totalPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      detail: "Across open and closed trades",
      icon: ShieldCheck,
      tone: totalPnl >= 0 ? "green" : "coral",
    },
  ];

  return (
    <div className="admin-overview min-w-0 space-y-5 sm:space-y-6 max-w-7xl">
      <div className="admin-overview-heading">
        <div>
          <div className="admin-overview-eyebrow">Quantyra / Administration</div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">Platform overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">A live snapshot of users, capital, payments, and trading activity.</p>
        </div>
        <div className="admin-overview-live hidden sm:flex">
          <span className="admin-overview-live-dot" />
          Live platform data
        </div>
      </div>

      <div className="admin-overview-stats">
        {stats.map(({ label, value, detail, icon: Icon, tone }) => (
          <article key={label} className={`admin-overview-stat admin-overview-stat-${tone}`}>
            <div className="flex items-start justify-between gap-3">
              <span className="text-xs font-medium">{label}</span>
              <span className="admin-overview-stat-icon"><Icon className="size-4" /></span>
            </div>
            <div className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums [overflow-wrap:anywhere]">{value}</div>
            <div className="mt-1 text-xs opacity-75">{detail}</div>
          </article>
        ))}
      </div>

      <section className="admin-overview-attention">
        <div className="admin-overview-attention-title"><AlertCircle className="size-4" /> Attention required</div>
        <Link to="/admin/payments" className="admin-overview-alert-chip">
          Pending approvals <strong>{pendingPayments.length}</strong>
        </Link>
        <Link to="/admin/trades" className="admin-overview-alert-chip">
          Pending trades <strong>{pendingTrades.length}</strong>
        </Link>
        <Link to="/admin/kyc" className={`admin-overview-alert-chip ${pendingKyc ? "is-warning" : ""}`}>
          KYC pending <strong>{pendingKyc}</strong>
        </Link>
      </section>

      <div className="admin-overview-grid">
        <Card title="Open trades" link="/admin/trades">
          {openTrades.length === 0 ? <Empty msg="No open trades" /> : openTrades.slice(0, 5).map(t => (
            <Row key={t.id} icon={<span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${t.side === "BUY" ? "bg-primary/15 text-primary" : "bg-destructive/15 text-destructive"}`}>{t.side}</span>}
              title={`${t.symbol} · ${t.user}`} subtitle={`${t.qty.toLocaleString(undefined, { maximumFractionDigits: 6 })} @ ${t.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}`}
              right={<span className={t.pnl >= 0 ? "text-primary" : "text-destructive"}>{t.pnl >= 0 ? "+" : ""}{t.pnl.toFixed(2)}</span>} />
          ))}
        </Card>
        <Card title="Performance">
          <div className="p-3 sm:p-5 space-y-3">
            <Metric label="Total P&L" value={`USD ${totalPnl.toLocaleString(undefined, { maximumFractionDigits: 2 })}`} positive={totalPnl >= 0} />
            <Metric label="Closed Trades" value={trades.filter(t => t.status === "closed").length.toString()} />
            <Metric label="Suspended Users" value={users.filter(u => u.status === "suspended").length.toString()} />
            <Metric label="KYC Pending" value={pendingKyc.toString()} />
            <Metric label="Active Accounts" value={activeTraders.toString()} />
            <Metric label="Admin Accounts" value={admins.length.toString()} />
          </div>
        </Card>
        <Card title="Pending deposits" link="/admin/payments">
          {pendingDeposits.length === 0 ? <Empty msg="No pending deposits" /> :
            pendingDeposits.slice(0, 5).map(p => (
              <Row key={p.id} icon={<ArrowDownRight className="size-4 text-primary" />} title={p.user} subtitle={`${p.method} · ${p.reference}`} right={`USD ${p.amount.toLocaleString()}`} />
            ))}
        </Card>
        <Card title="Pending withdrawals" link="/admin/payments">
          {pendingWithdrawals.length === 0 ? <Empty msg="No pending withdrawals" /> :
            pendingWithdrawals.slice(0, 5).map(p => (
              <Row key={p.id} icon={<ArrowUpRight className="size-4 text-destructive" />} title={p.user} subtitle={`${p.method} · ${p.reference}`} right={`USD ${p.amount.toLocaleString()}`} />
            ))}
        </Card>
      </div>
    </div>
  );
}

function Card({ title, link, children }: { title: string; link?: string; children: React.ReactNode }) {
  return (
    <section className="admin-overview-card min-w-0 rounded-lg bg-card border border-border">
      <div className="px-3 py-3 sm:px-5 sm:py-4 border-b border-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="min-w-0 text-sm sm:text-base font-semibold">{title}</h2>
        {link && <Link to={link} className="shrink-0 py-1 text-xs text-primary hover:underline">View all →</Link>}
      </div>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}
function Row({ icon, title, subtitle, right }: { icon: React.ReactNode; title: string; subtitle: string; right: React.ReactNode }) {
  return (
    <div className="admin-overview-row grid grid-cols-[minmax(0,1fr)_minmax(0,35%)] items-center gap-2 px-3 sm:px-5 py-3">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <div className="size-7 sm:size-8 shrink-0 rounded-full bg-muted flex items-center justify-center">{icon}</div>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-medium [overflow-wrap:anywhere]">{title}</div>
          <div className="mt-0.5 text-[10px] sm:text-xs text-muted-foreground [overflow-wrap:anywhere]">{subtitle}</div>
        </div>
      </div>
      <div className="min-w-0 text-right text-xs sm:text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{right}</div>
    </div>
  );
}
function Empty({ msg }: { msg: string }) { return <div className="p-4 sm:p-6 text-center text-xs sm:text-sm text-muted-foreground">{msg}</div>; }
function Metric({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-xs sm:text-sm">
      <span className="min-w-0 text-muted-foreground">{label}</span>
      <span className={`min-w-0 text-right font-semibold tabular-nums [overflow-wrap:anywhere] ${positive === true ? "text-primary" : positive === false ? "text-destructive" : ""}`}>{value}</span>
    </div>
  );
}
