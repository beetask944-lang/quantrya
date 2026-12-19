import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { localImageSource } from "@/lib/local-image-source";
import { balanceOf, earningsOf, adminActions, useAdminStore, type FundsBucket, type TradeOutcomeTiming, type UserAccount } from "@/lib/admin-store";
import {
  listAllAccounts,
  syncAccountsFromCloud,
  accountStatus,
  adminDeleteUser,
  adminRestoreUser,
  adminClearDeletedAccounts,
  setAccountStatus,
  getSession,
  adminUpdateAccount,
  decideKyc,
  setKycRequired,
  getReferrals,
  impersonateUser,
  type Account,
} from "@/lib/demo-auth";
import { flagEmoji, shortLocation, regionLine, formatDate } from "@/lib/geo";
import { serverHoldingsOf } from "@/lib/admin-store";
import { InvestmentPlans } from "@/components/InvestmentPlans";
import { DeleteTradeButton } from "@/components/DeleteTradeButton";
import { usePortfolioAdjustment } from "@/lib/portfolio-adjustment";
import { setPortfolioAdjustmentFn, setDashboardMessageFn } from "@/lib/holdings.functions";
import { adminSetProfitTransferPolicy } from "@/lib/balance.functions";
import { adminUpdateUserAccount, type CloudAccount } from "@/lib/accounts.functions";
import { useDashboardMessage } from "@/lib/dashboard-message";
import { notifyFinancialChange } from "@/lib/financial-live";
import { getCloudToken } from "@/lib/demo-auth";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { REWARD_TYPES } from "@/lib/reward-policy";
import { useLiveMarkets, currencyRows, usdRate } from "@/lib/markets";
import {
  Search,
  Trash2,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Mail,
  Users,
  Wallet,
  TrendingUp,
  ShieldCheck,
  ShieldX,
  Ban,
  CheckCircle2,
  DollarSign,
  Plus,
  Minus,
  Pencil,
  EyeOff,
  Gift,
  X,
  Eye,
  MapPin,
} from "lucide-react";

export const Route = createFileRoute("/admin/users")({
  head: () => ({ meta: [
    {"title": "Users \u2014 Quantyra Admin"},
    {"name": "description", "content": "Users for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Users \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Users for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: UsersPage,
});

function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? "").join("");
}

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  suspended: "Suspended",
  disabled: "Disabled",
  deleted: "Deleted by Admin",
};

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "active" ? "is-active" :
    status === "suspended" ? "is-suspended" :
    "is-inactive";
  return <span className={`admin-status-badge ${tone}`}>{STATUS_LABEL[status] ?? status}</span>;
}

function UsersPage() {
  const store = useAdminStore();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"active" | "deleted">("active");
  const [tick, setTick] = useState(0);
  const [clearSelection, setClearSelection] = useState<string[]>([]);
  const [clearDialog, setClearDialog] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  useEffect(() => {
    setAccounts(listAllAccounts());
    // Accounts live in the platform database, so every registered user shows up
    // here regardless of the browser or device they signed up on.
    let mounted = true;
    const pull = () => void syncAccountsFromCloud().then(next => { if (mounted) setAccounts(next); });
    pull();
    const interval = window.setInterval(pull, 4000);
    return () => { mounted = false; window.clearInterval(interval); };
  }, [tick]);
  const refresh = () => setTick(t => t + 1);

  const realUsers = useMemo(() => accounts.filter(a => a.role === "user"), [accounts]);
  const liveUsers = realUsers.filter(u => accountStatus(u) !== "deleted");
  const deletedUsers = realUsers.filter(u => accountStatus(u) === "deleted");
  const source = view === "active" ? liveUsers : deletedUsers;
  const filtered = source.filter(u =>
    q === "" || u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()),
  );

  const account = selected ? realUsers.find(a => a.email.toLowerCase() === selected.toLowerCase()) : undefined;
  const selectedDeleted = clearSelection.filter(email => deletedUsers.some(user => user.email === email));
  const allSelected = filtered.length > 0 && filtered.every(user => selectedDeleted.includes(user.email));
  const clearAccounts = async () => {
    if (clearing || !selectedDeleted.length) return;
    setClearing(true);
    try {
      const result = await adminClearDeletedAccounts(selectedDeleted);
      if (!result.ok) { toast.error(result.error); return; }
      setAccounts(current => current.filter(user => !result.emails.includes(user.email.toLowerCase().trim())));
      setClearSelection([]);
      setClearDialog(false);
      toast.success(`${result.emails.length} account${result.emails.length === 1 ? "" : "s"} permanently cleared.`);
      refresh();
    } catch { toast.error("Could not clear accounts. Please try again."); }
    finally { setClearing(false); }
  };

  if (selected && account) {
    return (
      <UserDetail
        account={account}
        record={store.users.find(u => u.email.toLowerCase() === account.email.toLowerCase())}
        payments={store.payments.filter(p => p.email.toLowerCase() === account.email.toLowerCase())}
        trades={store.trades.filter(t => t.email?.toLowerCase() === account.email.toLowerCase() || !t.email && t.user === account.name)}
        onBack={() => setSelected(null)}
        onChanged={(nextEmail) => { if (nextEmail) setSelected(nextEmail); refresh(); }}
      />
    );
  }

  return (
    <div className="admin-users-page space-y-5 max-w-6xl">
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div>
          <div className="admin-overview-eyebrow">Quantyra / Accounts</div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">User management</h1>
          <p className="text-muted-foreground text-sm">Review trader profiles, account activity, and access status.</p>
        </div>
        <div className="relative">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name or email"
            className="admin-users-search pl-9 pr-3 py-2 rounded-md border border-input bg-background text-sm w-full sm:w-72" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
      <div className="admin-users-switch inline-flex rounded-lg border border-border p-1 gap-1 bg-card">
        {([["active", `Accounts (${liveUsers.length})`], ["deleted", `Deleted (${deletedUsers.length})`]] as const).map(([k, label]) => (
          <Button variant="ghost" size="sm" key={k} onClick={() => { setView(k); setClearSelection([]); }}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              view === k ? "admin-users-switch-active" : "text-muted-foreground hover:bg-muted"}`}>
            {label}
          </Button>
        ))}
      </div>
      {view === "deleted" && <Button variant="destructive" size="sm" disabled={!selectedDeleted.length || clearing} onClick={() => setClearDialog(true)}>
        <Trash2 className="size-4" /> Clear selected{selectedDeleted.length ? ` (${selectedDeleted.length})` : ""}
      </Button>}
      </div>

      {view === "deleted" && filtered.length > 0 && (
        <label className="flex items-center gap-3 px-4 text-sm w-fit">
          <Checkbox aria-label="Select all displayed deleted accounts" checked={allSelected ? true : filtered.some(user => selectedDeleted.includes(user.email)) ? "indeterminate" : false}
            onCheckedChange={checked => setClearSelection(current => checked ? [...new Set([...current, ...filtered.map(user => user.email)])] : current.filter(email => !filtered.some(user => user.email === email)))} />
          Select all{q ? " results" : ""}
        </label>
      )}

      <div className="admin-users-list rounded-xl bg-card border border-border divide-y divide-border overflow-hidden">
        {filtered.map(u => (
          <div key={u.email} className="flex items-center gap-3 px-4 hover:bg-muted/40 transition-colors">
          {view === "deleted" && <Checkbox aria-label={`Select ${u.email}`} checked={selectedDeleted.includes(u.email)}
            onCheckedChange={checked => setClearSelection(current => checked ? [...current, u.email] : current.filter(email => email !== u.email))} />}
          <Button variant="ghost" onClick={() => setSelected(u.email)}
            className="flex-1 h-auto min-w-0 flex items-center gap-3 py-4 px-0 text-left justify-start font-normal hover:bg-transparent whitespace-normal">
            <div className="size-10 rounded-full bg-primary/15 text-primary flex items-center justify-center text-sm font-bold overflow-hidden shrink-0">
              {localImageSource(u.avatar) ? <ImageWithFallback src={localImageSource(u.avatar)} alt={u.name} className="size-full object-cover" fallback={<span>{initials(u.name)}</span>} /> : initials(u.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 min-w-0">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{u.name}</span>
                <StatusBadge status={accountStatus(u)} />
              </div>
              <div className="text-xs text-muted-foreground truncate">{u.email}</div>
              <div className="text-xs text-muted-foreground truncate mt-0.5">
                {u.registrationLocation
                  ? `${flagEmoji(u.registrationLocation.countryCode)} ${shortLocation(u.registrationLocation)}`
                  : "Location unavailable"}
                {u.registeredAt ? ` · ${formatDate(u.registeredAt)}` : ""}
              </div>
            </div>
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEditingAccount(u)} className="shrink-0">
            <Pencil className="size-4" /> Edit User
          </Button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="p-8 text-center text-muted-foreground text-sm">
            {view === "deleted" ? "No accounts have been deleted by an admin." : "No registered users found."}
          </div>
        )}
      </div>
      <AlertDialog open={clearDialog} onOpenChange={open => { if (!clearing) setClearDialog(open); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently clear {selectedDeleted.length} account{selectedDeleted.length === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>The selected deleted accounts will be permanently removed and cannot be restored. Other accounts will not be affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-40 overflow-y-auto text-sm space-y-1">{selectedDeleted.map(email => <li key={email} className="break-all">{email}</li>)}</ul>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clearing}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={clearing || !selectedDeleted.length} onClick={() => void clearAccounts()}><Trash2 className="size-4" />{clearing ? "Clearing…" : "Permanently clear"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <EditUserModal
        account={editingAccount}
        onClose={() => setEditingAccount(null)}
        onSaved={updated => {
          setAccounts(current => current.map(user =>
            user.email.toLowerCase().trim() === editingAccount?.email.toLowerCase().trim()
              ? {
                  ...user,
                  email: updated.email,
                  username: updated.username,
                  phone: updated.phone,
                  name: String(updated.name ?? user.name),
                  status: updated.status as Account["status"],
                }
              : user,
          ));
          setEditingAccount(null);
          refresh();
        }}
      />
    </div>
  );
}


function UserDetail({
  account, record, payments, trades, onBack, onChanged,
}: {
  account: Account;
  record?: UserAccount;
  payments: ReturnType<typeof useAdminStore>["payments"];
  trades: ReturnType<typeof useAdminStore>["trades"];
  onBack: () => void;
  onChanged: (nextEmail?: string) => void;
}) {
  const kyc = account.kyc ?? { status: "unverified" as const, required: false };
  const status = accountStatus(account);
  const adminEmail = getSession()?.email ?? "";

  const balance = balanceOf(account.email);
  const deposits = payments.filter(p => p.type === "deposit" && p.status === "approved").reduce((s, p) => s + p.amount, 0);
  const withdrawals = payments.filter(p => p.type === "withdrawal" && p.status === "approved").reduce((s, p) => s + p.amount, 0);
  const onHold = payments.filter(p => p.status === "pending").reduce((s, p) => s + p.amount, 0);
  const pnl = trades.reduce((s, t) => s + t.pnl, 0);
  const openTrades = trades.filter(t => t.status === "open");
  const referrals = getReferrals(account.referralCode).length;
  const [tab, setTab] = useState<"overview" | "edit" | "funds" | "trades" | "transactions" | "rewards">("overview");
  const navigate = useNavigate();
  const netCashFlow = deposits - withdrawals;
  const signInMethods = [
    "Password",
    account.biometrics?.fingerprint ? "Fingerprint" : null,
    account.biometrics?.face ? "Face ID" : null,
  ].filter(Boolean).join(" · ");
  const userLocation = account.registrationLocation;

  return (
    <div className="admin-user-detail space-y-5 max-w-7xl">
      <button onClick={onBack} className="admin-user-back inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to users
      </button>

      <section className="admin-user-profile-card">
        <div className="admin-profile-header">
        <div className="admin-user-avatar size-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold overflow-hidden">
          {localImageSource(account.avatar) ? <ImageWithFallback src={localImageSource(account.avatar)} alt={account.name} className="size-full object-cover" fallback={<span>{initials(account.name)}</span>} /> : initials(account.name)}
        </div>
        <div className="admin-user-identity min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">{account.name}</h1>
            <span className="admin-user-account-type">Real account</span>
            <StatusBadge status={status} />
          </div>
          <div className="admin-user-contact">
            <span><Mail className="size-3.5" />{account.email}</span>
            <span>{account.phone || "No phone on file"}</span>
          </div>
          {status === "deleted" && (
            <p className="text-xs text-destructive mt-2">
              Deleted by {account.deletedBy || "an admin"}
              {account.deletedAt ? ` on ${formatDate(account.deletedAt)}` : ""} · record preserved
            </p>
          )}
        </div>
        <div className="admin-user-header-actions">
          {status !== "deleted" && (
            <button type="button" className="admin-user-primary-action" onClick={() => setTab("funds")}>
              <DollarSign className="size-4" /> Manage funds
            </button>
          )}
          {status !== "deleted" && (
            <button type="button" className="admin-user-secondary-action" onClick={async () => {
              const res = await impersonateUser(account.email);
              if (!res.ok) { alert(res.error); return; }
              navigate({ to: "/dashboard" });
            }}>
              <Eye className="size-4" /> Login as user
            </button>
          )}
        </div>
      </div>
      </section>

      <div className="admin-user-tabs">
        {([["overview", "Overview"], ["edit", "Edit Details"], ["funds", "Add Funds"], ["trades", "Trade History"], ["transactions", "Transactions"], ["rewards", "Rewards"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`admin-user-tab ${tab === k ? "is-active" : ""}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === "edit" && <EditUserPanel account={account} onSaved={onChanged} />}
      {tab === "trades" && <><InvestmentPlans admin email={account.email} /><UserTradesPanel account={account} trades={trades} /></>}
      {tab === "transactions" && <UserTransactionsPanel account={account} payments={payments} onChanged={onChanged} />}
      {tab === "rewards" && <UserRewardsPanel account={account} />}

      {tab === "funds" && (
        <ManageFundsPanel
          account={account}
          record={record}
          onClose={() => setTab("overview")}
          onChanged={onChanged}
        />
      )}

      {tab === "overview" && (
        <div className="admin-user-overview">
          <div className="admin-user-metrics">
            <article className="admin-user-metric admin-user-metric-amber">
              <span>Wallet balance</span>
              <strong>${balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              <small>On hold: ${onHold.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</small>
            </article>
            <article className="admin-user-metric admin-user-metric-teal">
              <span>Net cash flow</span>
              <strong className={netCashFlow < 0 ? "is-negative" : ""}>{netCashFlow < 0 ? "−" : ""}${Math.abs(netCashFlow).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              <small>${deposits.toFixed(2)} deposited · ${withdrawals.toFixed(2)} withdrawn</small>
            </article>
            <article className="admin-user-metric admin-user-metric-blue">
              <span>Trading activity</span>
              <strong>{openTrades.length} <small>open</small></strong>
              <small>{trades.length} total trades</small>
            </article>
            <article className={`admin-user-metric ${pnl >= 0 ? "admin-user-metric-green" : "admin-user-metric-coral"}`}>
              <span>Trading P&amp;L</span>
              <strong>{pnl >= 0 ? "+" : "−"}${Math.abs(pnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              <small>Across open and closed trades</small>
            </article>
          </div>

          <div className="admin-user-columns">
            <div className="admin-user-main-column">
              <section className="admin-user-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>Account overview</h2><p>Profile details and account activity</p></div>
                  <span className="admin-user-panel-icon"><Users className="size-4" /></span>
                </div>
                <div className="admin-user-fields">
                  <Field label="Username" value={`@${account.username}`} />
                  <Field label="Referral code" value={account.referralCode} />
                  <Field label="Referred by" value={account.referredBy || "—"} />
                  <Field label="Referrals" value={String(referrals)} />
                  <Field label="Account status" value={<StatusBadge status={record?.status ?? status} />} />
                  <Field label="Joined" value={account.registeredAt ? formatDate(account.registeredAt) : (record?.joined ?? "—")} />
                  <Field label="Open trades" value={String(openTrades.length)} />
                  <Field label="Total trades" value={String(trades.length)} />
                  <Field label="Sign-in methods" value={signInMethods} />
                </div>
              </section>

              <section className="admin-user-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>Recent payments</h2><p>Latest deposits and withdrawals</p></div>
                  <span className="admin-user-panel-icon"><Wallet className="size-4" /></span>
                </div>
                <div className="divide-y divide-border">
                  {payments.length === 0 && <div className="admin-user-empty">No payments yet.</div>}
                  {payments.slice(0, 6).map(p => (
                    <div key={p.id} className="admin-user-payment-row">
                      <div className="min-w-0">
                        <div className="font-semibold capitalize">{p.type} · {p.method}</div>
                        <div className="text-xs text-muted-foreground truncate">{p.reference} · {p.createdAt}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold tabular-nums">${p.amount.toLocaleString()}</div>
                        <div className="text-xs capitalize text-muted-foreground">{p.status}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="admin-user-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>Open positions</h2><p>Current active trades for this account</p></div>
                  <span className="admin-user-panel-icon"><TrendingUp className="size-4" /></span>
                </div>
                <div className="divide-y divide-border">
                  {openTrades.length === 0 && <div className="admin-user-empty">No open positions.</div>}
                  {openTrades.map(trade => (
                    <div key={trade.id} className="admin-user-position-row">
                      <div className="min-w-0">
                        <div className="font-semibold">{trade.symbol} <span className={trade.side === "BUY" ? "admin-user-trade-buy" : "admin-user-trade-sell"}>{trade.side}</span></div>
                        <div className="mt-1 text-xs text-muted-foreground">{trade.qty.toLocaleString(undefined, { maximumFractionDigits: 6 })} units · entry ${trade.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}</div>
                      </div>
                      <div className={`shrink-0 text-right text-xs font-bold tabular-nums ${trade.pnl >= 0 ? "text-primary" : "text-destructive"}`}>
                        {trade.pnl >= 0 ? "+" : "−"}${Math.abs(trade.pnl).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <aside className="admin-user-side-column">
              <section className="admin-user-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>KYC &amp; compliance</h2><p>Identity verification controls</p></div>
                  <span className="admin-user-panel-icon"><ShieldCheck className="size-4" /></span>
                </div>
                <div className="admin-user-compliance-status">
                  <span>Status</span>
                  <span className={`admin-kyc-badge is-${kyc.status}`}>{kyc.status}</span>
                </div>
                <div className="admin-user-control-row">
                  <button type="button" className="admin-user-approve" onClick={() => { decideKyc(account.email, true); onChanged(); }}>
                    <ShieldCheck className="size-3.5" /> Approve KYC
                  </button>
                  <button type="button" className="admin-user-reject" onClick={() => { decideKyc(account.email, false, "Rejected by admin"); onChanged(); }}>
                    <ShieldX className="size-3.5" /> Reject KYC
                  </button>
                </div>
                <button type="button" className="admin-user-kyc-toggle" onClick={() => { setKycRequired(account.email, !kyc.required); onChanged(); }}>
                  <span>{kyc.required ? "KYC is mandatory" : "Make KYC mandatory"}</span>
                  <span className={`admin-user-toggle ${kyc.required ? "is-on" : ""}`} aria-hidden="true"><span /></span>
                </button>
              </section>

              <section className="admin-user-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>Account &amp; security</h2><p>Registration information</p></div>
                  <span className="admin-user-panel-icon"><MapPin className="size-4" /></span>
                </div>
                <div className="admin-user-fields admin-user-security-fields">
                  <Field label="Registered in" value={userLocation ? `${flagEmoji(userLocation.countryCode)} ${shortLocation(userLocation)}` : "Location unavailable"} />
                  <Field label="Registration IP" value={userLocation?.ip || "Unavailable"} />
                  <Field label="Region" value={userLocation ? regionLine(userLocation) || "—" : "—"} />
                  <Field label="Registered" value={account.registeredAt || userLocation?.capturedAt ? formatDate(account.registeredAt ?? userLocation?.capturedAt) : "—"} />
                </div>
                <p className="admin-user-privacy-note">Location is approximate and reflects where the account was created, not the user's current location.</p>
              </section>

              {status !== "deleted" && (
                <ProfitTransferSettingsPanel account={account} onSaved={onChanged} />
              )}

              <section className="admin-user-danger-panel">
                <div className="admin-user-panel-heading">
                  <div><h2>Account access</h2><p>High-impact account controls</p></div>
                  <span className="admin-user-panel-icon"><ShieldX className="size-4" /></span>
                </div>
                {status !== "deleted" && (
                  <div className="flex flex-wrap gap-2">
                    <Action
                      icon={status === "active" ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
                      label={status === "active" ? "Suspend account" : "Activate account"}
                      onClick={() => {
                        const res = setAccountStatus(account.email, status === "active" ? "suspended" : "active", adminEmail);
                        if (!res.ok) { alert(res.error); return; }
                        if (record) adminActions.toggleUserStatus(record.id);
                        onChanged();
                      }} />
                    <Action icon={<Ban className="size-4" />} label={status === "disabled" ? "Enable account" : "Disable account"}
                      onClick={() => {
                        const res = setAccountStatus(account.email, status === "disabled" ? "active" : "disabled", adminEmail);
                        if (!res.ok) { alert(res.error); return; }
                        onChanged();
                      }} />
                  </div>
                )}
                {status === "deleted" ? (
                  <Action icon={<CheckCircle2 className="size-4" />} label="Restore account"
                    onClick={() => {
                      const res = adminRestoreUser(account.email, adminEmail);
                      if (!res.ok) { alert(res.error); return; }
                      onChanged();
                    }} />
                ) : (
                  <Action icon={<Trash2 className="size-4" />} label="Delete account" danger
                    onClick={() => {
                      if (!confirm(`Delete ${account.name}'s account?\n\nThe record is kept and marked "Deleted by Admin", and can be restored later.`)) return;
                      const res = adminDeleteUser(account.email, adminEmail);
                      if (!res.ok) { alert(res.error); return; }
                      onChanged(); onBack();
                    }} />
                )}
              </section>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}

/** Admin view of a user's current holdings with an exact USD profit/loss adjustment per holding. */
function UserHoldingsPanel({ account }: { account: Account }) {
  const markets = useLiveMarkets();
  const { holdingPnl } = useAdminStore();
  const [, force] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<"profit" | "loss">("profit");
  const [amount, setAmount] = useState("");

  // Holdings live in their own store; re-read them periodically so changes appear.
  useEffect(() => {
    const id = window.setInterval(() => force(x => x + 1), 4000);
    return () => window.clearInterval(id);
  }, []);

  const key = account.email.toLowerCase().trim();
  const currencies = currencyRows(markets);
  const rows = serverHoldingsOf(account.email).map(h => {
    const market = markets.find(m => m.sym === h.sym);
    const price = market?.price ?? usdRate(currencies, h.sym);
    const adj = h.pnlAdjustment || holdingPnl[key]?.[h.sym] || 0;
    const value = h.units * price;
    return { ...h, price, value, adj, pnl: value - h.costUsd + adj };
  });
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  const totalPnl = rows.reduce((s, r) => s + r.pnl, 0);

  const apply = (sym: string) => {
    const value = Number(amount) || 0;
    if (value <= 0) return;
    adminActions.setHoldingPnl(account.email, sym, outcome === "profit" ? value : -value);
    setEditing(null); setAmount("");
  };

  return (
    <section className="rounded-xl bg-card border border-border">
      <div className="flex items-center justify-between px-5 py-3 border-b border-border">
        <div className="font-semibold text-sm">Current Holdings — {account.name}</div>
        {rows.length > 0 && (
          <div className="text-right">
            <div className="font-bold text-sm tabular-nums">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div className={`text-xs font-semibold tabular-nums ${totalPnl >= 0 ? "text-primary" : "text-destructive"}`}>
              {totalPnl >= 0 ? "+" : "-"}${Math.abs(totalPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        )}
      </div>
      <div className="divide-y divide-border">
        {rows.length === 0 && <div className="p-5 text-sm text-muted-foreground text-center">No current holdings.</div>}
        {rows.map(h => (
          <div key={h.sym} className="px-5 py-3 text-sm space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold truncate">{h.sym} · {h.name}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {h.units.toLocaleString(undefined, { maximumFractionDigits: 8 })} units · cost ${h.costUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · price ${h.price.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-semibold tabular-nums">${h.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                <div className={`text-xs font-semibold tabular-nums ${h.pnl >= 0 ? "text-primary" : "text-destructive"}`}>
                  {h.pnl >= 0 ? "+" : "-"}${Math.abs(h.pnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                {h.adj !== 0 && (
                  <div className="text-[11px] text-muted-foreground">Adjustment {h.adj >= 0 ? "+" : "-"}${Math.abs(h.adj).toFixed(2)}</div>
                )}
                <button onClick={() => { setEditing(editing === h.sym ? null : h.sym); setOutcome((h.adj >= 0 ? "profit" : "loss")); setAmount(Math.abs(h.adj).toFixed(2)); }}
                  className="text-xs font-semibold text-primary hover:underline">
                  {editing === h.sym ? "Cancel" : h.adj !== 0 ? "Edit adjustment" : "Adjust profit"}
                </button>
              </div>
            </div>

            {editing === h.sym && (
              <div className="rounded-lg border border-border p-3 space-y-3 bg-muted/30">
                <div className="flex gap-2">
                  {(["profit", "loss"] as const).map(o => (
                    <button key={o} onClick={() => setOutcome(o)}
                      className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold border capitalize transition-colors ${
                        outcome === o ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
                      {o === "profit" ? "Add profit" : "Add loss"}
                    </button>
                  ))}
                </div>
                <Input label="Adjustment amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" />
                <div className="flex gap-2">
                  <button onClick={() => apply(h.sym)}
                    className="flex-1 rounded-md bg-primary text-primary-foreground py-2 text-sm font-semibold hover:opacity-90">
                    Apply adjustment
                  </button>
                  {h.adj !== 0 && (
                    <button onClick={() => { adminActions.setHoldingPnl(account.email, h.sym, 0); setEditing(null); setAmount(""); }}
                      className="rounded-md border border-border px-3 py-2 text-sm font-semibold hover:bg-muted">
                      Clear
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function UserTradesPanel({ account, trades }: {
  account: Account;
  trades: ReturnType<typeof useAdminStore>["trades"];
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<"profit" | "loss">("profit");
  const [amount, setAmount] = useState("");
  const [closeAfter, setCloseAfter] = useState(false);
  const [applyAt, setApplyAt] = useState<TradeOutcomeTiming>("now");

  const open = trades.filter(t => t.status === "open");
  const history = trades.filter(t => t.status !== "open");

  const apply = (id: number) => {
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      toast.error("Enter a positive outcome amount.");
      return;
    }
    const trade = open.find(row => row.id === id);
    const outcomeTimingSupported = !["asset-exchange", "asset-sale"].includes(
      trade?.position?.earnKind ?? "",
    );
    const timing = outcomeTimingSupported ? applyAt : "now";
    adminActions.setTradeOutcome(id, outcome, value, account.email, {
      applyAt: timing,
      close: timing === "now" && closeAfter,
    });
    setEditing(null); setAmount(""); setCloseAfter(false); setApplyAt("now");
  };

  const Row = ({ t, editable }: { t: (typeof trades)[number]; editable: boolean }) => (
    <div className="px-5 py-3 text-sm space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold truncate">{t.symbol} · {t.side}</div>
          <div className="text-xs text-muted-foreground truncate">
            {t.qty} @ ${t.price} · {t.createdAt} · <span className="capitalize">{t.status}</span>
            {t.segment ? ` · ${t.segment}` : ""}
          </div>
        </div>
        <div className="text-right shrink-0">
          <DeleteTradeButton id={t.id} email={t.email ?? ""} symbol={t.symbol} />
          <div className={t.pnl >= 0 ? "text-primary font-semibold" : "text-destructive font-semibold"}>
            {t.pnl >= 0 ? "+" : "-"}${Math.abs(t.pnl).toFixed(2)}
          </div>
          {typeof t.pendingProfitOverride === "number" && (
            <div className="text-[11px] font-medium text-muted-foreground">
              Scheduled at close: {t.pendingProfitOverride >= 0 ? "+" : "−"}$
              {Math.abs(t.pendingProfitOverride).toFixed(2)}
            </div>
          )}
          {editable &&
            !["asset-exchange", "asset-sale"].includes(t.position?.earnKind ?? "") && (
            <button onClick={() => { setEditing(editing === t.id ? null : t.id); setOutcome(t.pnl >= 0 ? "profit" : "loss"); setAmount(Math.abs(t.pnl).toFixed(2)); setApplyAt("now"); }}
              className="text-xs font-semibold text-primary hover:underline">
              {editing === t.id ? "Cancel" : "Set outcome"}
            </button>
          )}
        </div>
      </div>

      {editable && editing === t.id && (
        <div className="rounded-lg border border-border p-3 space-y-3 bg-muted/30">
          <div className="flex gap-2">
            {(["profit", "loss"] as const).map(o => (
              <button key={o} onClick={() => setOutcome(o)}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold border capitalize transition-colors ${
                  outcome === o ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
                {o === "profit" ? "Set profit" : "Set loss"}
              </button>
            ))}
          </div>
          <Input label={outcome === "profit" ? "Amount to earn ($)" : "Amount to lose ($)"} value={amount} onChange={setAmount} type="number" min="0.01" step="0.01" placeholder="0.00" />
          {!["asset-exchange", "asset-sale"].includes(t.position?.earnKind ?? "") ? (
            <label className="block space-y-1 text-xs text-muted-foreground">
              <span>Apply timing</span>
              <select
                value={applyAt}
                onChange={event => { setApplyAt(event.target.value as TradeOutcomeTiming); setCloseAfter(false); }}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                <option value="now">Immediately</option>
                <option value="close">When the trade closes</option>
              </select>
            </label>
          ) : (
            <p className="text-xs text-muted-foreground">
              This investment uses its existing approval and settlement flow.
            </p>
          )}
          {applyAt === "close" &&
          !["asset-exchange", "asset-sale"].includes(t.position?.earnKind ?? "") ? (
            <p className="text-xs text-muted-foreground">
              The selected amount will appear in the user's trade history when the trade is closed.
            </p>
          ) : (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={closeAfter} onChange={e => setCloseAfter(e.target.checked)} />
              Close the trade after applying
            </label>
          )}
          <button onClick={() => apply(t.id)}
            className="w-full rounded-md bg-primary text-primary-foreground py-2 text-sm font-semibold hover:opacity-90">
            Apply outcome
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4 max-w-2xl">
      <GeneratePastTradePanel account={account} />

      <PortfolioAdjustPanel email={account.email} />
      <DashboardMessagePanel email={account.email} />
      <UserHoldingsPanel account={account} />

      <section className="rounded-xl bg-card border border-border">
        <div className="px-5 py-3 border-b border-border font-semibold text-sm">
          Current Trades — {account.name}
        </div>
        <div className="divide-y divide-border">
          {open.length === 0 && <div className="p-5 text-sm text-muted-foreground text-center">No open trades.</div>}
          {open.map(t => <Row key={t.id} t={t} editable />)}
        </div>
      </section>

      <section className="rounded-xl bg-card border border-border">
        <div className="px-5 py-3 border-b border-border font-semibold text-sm">Trade History</div>
        <div className="divide-y divide-border">
          {history.length === 0 && <div className="p-5 text-sm text-muted-foreground text-center">No closed trades yet.</div>}
          {history.map(t => (
            <div key={t.id} className="flex items-start gap-2">
              <div className="flex-1"><Row t={t} editable={false} /></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Local <input type="datetime-local"> value for "now". */
function nowLocalInput() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** Converts the picker value into the store's "YYYY-MM-DD HH:mm" stamp. */
function toStamp(v: string) {
  return v ? v.replace("T", " ").slice(0, 16) : nowLocalInput().replace("T", " ");
}

const TRADE_SEGMENTS = ["forex", "crypto", "commodities", "stocks", "staking", "mining"] as const;

function GeneratePastTradePanel({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState("BTC/USD");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [segment, setSegment] = useState<(typeof TRADE_SEGMENTS)[number]>("crypto");
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("100");
  const [outcome, setOutcome] = useState<"profit" | "loss">("profit");
  const [pnl, setPnl] = useState("");
  const [status, setStatus] = useState<"closed" | "open" | "cancelled">("closed");
  const [applyAt, setApplyAt] = useState<TradeOutcomeTiming>("now");
  const [when, setWhen] = useState(nowLocalInput());
  const [msg, setMsg] = useState("");

  const create = () => {
    const q = Number(qty) || 0;
    const p = Number(price) || 0;
    if (q <= 0 || p <= 0 || !symbol.trim()) return;
    const value = Math.abs(Number(pnl) || 0);
    const signedPnl = outcome === "profit" ? value : -value;
    const scheduled = status === "open" && applyAt === "close";
    adminActions.addHistoricalTrade({
      user: account.name,
      email: account.email,
      symbol: symbol.trim().toUpperCase(),
      side,
      qty: q,
      price: p,
      status,
      pnl: status === "cancelled" || scheduled ? 0 : signedPnl,
      ...(status !== "cancelled" && scheduled
        ? { pendingProfitOverride: signedPnl, profitOverride: null }
        : status !== "cancelled"
          ? { profitOverride: signedPnl }
          : {}),
      createdAt: toStamp(when),
      segment,
      source: "manual",
    });
    setPnl("");
    setApplyAt("now");
    setMsg(`Past trade recorded for ${toStamp(when)}.`);
  };

  return (
    <div className="rounded-xl bg-card border border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-muted/40 transition-colors"
      >
        <div>
          <div className="font-semibold text-sm">Generate Past Trade</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            Create a back-dated trade record with your own date, time and outcome.
          </div>
        </div>
        <ChevronDown className={`size-5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-4 border-t border-border">
          <div className="pt-4" />
          <div className="grid sm:grid-cols-2 gap-3">
            <Input label="Symbol" value={symbol} onChange={setSymbol} placeholder="BTC/USD" />
            <Input label="Date & time" value={when} onChange={setWhen} type="datetime-local" />
            <Input label="Quantity / stake" value={qty} onChange={setQty} type="number" />
            <Input label="Entry price ($)" value={price} onChange={setPrice} type="number" />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Choice label="Side" options={[["BUY", "Buy"], ["SELL", "Sell"]]} value={side} onChange={v => setSide(v as "BUY" | "SELL")} />
            <Choice label="Status" options={[["closed", "Closed"], ["open", "Open"], ["cancelled", "Cancelled"]]} value={status} onChange={v => setStatus(v as typeof status)} />
          </div>

          <Choice label="Market" options={TRADE_SEGMENTS.map(s => [s, s[0]!.toUpperCase() + s.slice(1)] as [string, string])}
            value={segment} onChange={v => setSegment(v as typeof segment)} />

          <div className="grid sm:grid-cols-2 gap-3">
            <Choice label="Outcome" options={[["profit", "Profit"], ["loss", "Loss"]]} value={outcome} onChange={v => setOutcome(v as "profit" | "loss")} />
            <Input label={outcome === "profit" ? "Profit amount ($)" : "Loss amount ($)"} value={pnl} onChange={setPnl} type="number" placeholder="0.00" />
          </div>
          {status === "open" && (
            <Choice label="Apply outcome timing" options={[["now", "Immediately"], ["close", "When the trade closes"]]}
              value={applyAt} onChange={v => setApplyAt(v as TradeOutcomeTiming)} />
          )}

          {msg && <div className="text-xs font-medium text-primary">{msg}</div>}
          <button onClick={create}
            className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-sm font-semibold hover:opacity-90">
            Add past trade
          </button>
        </div>
      )}
    </div>
  );
}

function UserTransactionsPanel({ account, payments, onChanged }: {
  account: Account;
  payments: ReturnType<typeof useAdminStore>["payments"];
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"deposit" | "withdrawal">("deposit");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"Crypto" | "Bank" | "Card">("Crypto");
  const [status, setStatus] = useState<"approved" | "pending" | "rejected">("approved");
  const [reference, setReference] = useState("");
  const [destination, setDestination] = useState("");
  const [when, setWhen] = useState(nowLocalInput());
  const [msg, setMsg] = useState("");

  const create = () => {
    const value = Number(amount) || 0;
    if (value <= 0) return;
    adminActions.ensureUser({ name: account.name, email: account.email, phone: account.phone });
    adminActions.addHistoricalPayment({
      user: account.name,
      email: account.email,
      type, amount: value, method, status,
      createdAt: toStamp(when),
      reference: reference.trim(),
      destination: destination.trim(),
    });
    setAmount(""); setReference(""); setDestination("");
    setMsg(`Past ${type} recorded for ${toStamp(when)}.`);
    onChanged();
  };

  const sorted = [...payments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="rounded-xl bg-card border border-border overflow-hidden">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-muted/40 transition-colors"
        >
          <div>
            <div className="font-semibold text-sm">Generate Past Transaction</div>
            <div className="text-xs text-muted-foreground mt-0.5">
              Back-date a deposit or withdrawal — approved records adjust the wallet balance.
            </div>
          </div>
          <ChevronDown className={`size-5 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>

        {open && (
          <div className="px-5 pb-5 space-y-4 border-t border-border">
            <div className="pt-4" />
            <Choice label="Transaction type" options={[["deposit", "Deposit"], ["withdrawal", "Withdrawal"]]}
              value={type} onChange={v => setType(v as typeof type)} />

            <div className="grid sm:grid-cols-2 gap-3">
              <Input label="Amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" />
              <Input label="Date & time" value={when} onChange={setWhen} type="datetime-local" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Choice label="Method" options={[["Crypto", "Crypto"], ["Bank", "Bank"], ["Card", "Card"]]}
                value={method} onChange={v => setMethod(v as typeof method)} />
              <Choice label="Status" options={[["approved", "Approved"], ["pending", "Pending"], ["rejected", "Rejected"]]}
                value={status} onChange={v => setStatus(v as typeof status)} />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <Input label="Reference (optional)" value={reference} onChange={setReference} placeholder="Auto-generated" />
              <Input label={type === "deposit" ? "Network (optional)" : "Payout address (optional)"} value={destination} onChange={setDestination} placeholder="USDT TRC20" />
            </div>

            {msg && <div className="text-xs font-medium text-primary">{msg}</div>}
            <button onClick={create} disabled={(Number(amount) || 0) <= 0}
              className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-sm font-semibold hover:opacity-90 disabled:opacity-50">
              Add past transaction
            </button>
          </div>
        )}
      </div>

      <section className="rounded-xl bg-card border border-border">
        <div className="px-5 py-3 border-b border-border font-semibold text-sm">Transaction History</div>
        <div className="divide-y divide-border">
          {sorted.length === 0 && <div className="p-5 text-sm text-muted-foreground text-center">No transactions yet.</div>}
          {sorted.map(p => (
            <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium capitalize truncate">{p.type} · {p.method}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {p.reference} · {p.createdAt} · <span className="capitalize">{p.status}</span>
                  {p.destination ? ` · ${p.destination}` : ""}
                </div>
              </div>
              <span className={`font-semibold shrink-0 ${p.type === "deposit" ? "text-primary" : "text-destructive"}`}>
                {p.type === "deposit" ? "+" : "-"}${p.amount.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Choice({ label, options, value, onChange }: {
  label: string; options: [string, string][]; value: string; onChange: (v: string) => void;
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground mb-1.5">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map(([k, l]) => (
          <button key={k} onClick={() => onChange(k)}
            className={`rounded-md px-3 py-2 text-xs font-semibold border transition-colors ${
              value === k ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}



function UserRewardsPanel({ account }: { account: Account }) {
  const store = useAdminStore();
  const rewards = store.rewards.filter(r => r.email.toLowerCase() === account.email.toLowerCase());
  const [title, setTitle] = useState("Welcome bonus");
  const [type, setType] = useState<(typeof REWARD_TYPES)[number]>("bonus");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const [assigning, setAssigning] = useState(false);
  const assign = async () => {
    const value = Number(amount) || 0;
    if (!title.trim() || value <= 0) return;
    if (assigning) return;
    setAssigning(true);
    const saved = await adminActions.addReward({ email: account.email, user: account.name, title: title.trim(), type, amount: value, note: note.trim() });
    if (saved) { setAmount(""); setNote(""); }
    setAssigning(false);
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="rounded-xl bg-card border border-border p-5 space-y-4">
        <div className="flex items-center gap-2 font-semibold"><Gift className="size-4" /> Assign a Reward</div>
        <Input label="Reward title" value={title} onChange={setTitle} placeholder="Welcome bonus" />
        <div>
          <div className="text-xs text-muted-foreground mb-1.5">Reward type</div>
          <div className="flex flex-wrap gap-2">
            {REWARD_TYPES.map(t => (
              <Button key={t} onClick={() => setType(t)} size="sm" variant={type === t ? "default" : "outline"}
                className="capitalize text-xs" aria-pressed={type === t}>
                {t}
              </Button>
            ))}
          </div>
        </div>
        <Input label="Reward amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" />
        <Input label="Note (optional)" value={note} onChange={setNote} placeholder="Reason shown to the user" />
        <button onClick={assign} disabled={assigning || (Number(amount) || 0) <= 0}
          className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-sm font-semibold hover:opacity-90 disabled:opacity-50">
          Assign reward
        </button>
      </div>

      <section className="rounded-xl bg-card border border-border">
        <div className="px-5 py-3 border-b border-border font-semibold text-sm">Assigned Rewards</div>
        <div className="divide-y divide-border">
          {rewards.length === 0 && <div className="p-5 text-sm text-muted-foreground text-center">No rewards assigned yet.</div>}
          {rewards.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium truncate">{r.title}</div>
                <div className="text-xs text-muted-foreground truncate capitalize">
                  {r.type} · {r.createdAt} · {r.status}{r.note ? ` · ${r.note}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-semibold text-primary">${r.amount.toFixed(2)}</span>
                {r.status === "assigned" && (
                  <button onClick={() => void adminActions.creditReward(r.id).catch(() => window.alert("Could not credit reward. Please retry."))}
                    className="rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-muted">Credit</button>
                )}
                <button onClick={() => adminActions.deleteReward(r.id)}
                  className="text-destructive hover:opacity-80"><Trash2 className="size-4" /></button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}


function ProfitTransferSettingsPanel({ account, onSaved }: { account: Account; onSaved: () => void }) {
  const savePolicy = useServerFn(adminSetProfitTransferPolicy);
  const [enabled, setEnabled] = useState(account.profitTransferEnabled === true);
  const [limit, setLimit] = useState(account.profitTransferLimit == null ? "" : String(account.profitTransferLimit));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const currentLimit = typeof account.profitTransferLimit === "number" && account.profitTransferLimit > 0
    ? account.profitTransferLimit
    : null;
  const available = account.profitTransferEnabled === true ||
    (currentLimit !== null && earningsOf(account.email) >= currentLimit);
  const parsedLimit = limit.trim() === "" ? null : Number(limit);
  const invalidLimit = parsedLimit !== null && (
    !Number.isFinite(parsedLimit) || parsedLimit <= 0 || Math.round(parsedLimit * 100) === 0
  );

  useEffect(() => {
    setEnabled(account.profitTransferEnabled === true);
    setLimit(account.profitTransferLimit == null ? "" : String(account.profitTransferLimit));
  }, [account.email, account.profitTransferEnabled, account.profitTransferLimit]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (invalidLimit) {
      setMessage({ ok: false, text: "Enter a positive transfer unlock threshold or leave it empty." });
      return;
    }
    const token = getCloudToken();
    if (!token) {
      setMessage({ ok: false, text: "Please sign in again to change transfer settings." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await savePolicy({ data: { token, email: account.email, enabled, limit: parsedLimit } });
      if (!result.ok) {
        setMessage({
          ok: false,
          text: result.error === "User account not found." ? "User account not found." : result.error,
        });
        return;
      }
      setMessage({ ok: true, text: "Profit transfer settings saved." });
      onSaved();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : "Could not save transfer settings." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-user-panel">
      <div className="admin-user-panel-heading">
        <div><h2>Profit transfer</h2><p>Control this user's Profit Balance unlock</p></div>
        <span className="admin-user-panel-icon"><Wallet className="size-4" /></span>
      </div>
      <p className="text-sm text-muted-foreground">
        {available
          ? "Transfers are available to this user."
          : currentLimit !== null
            ? `Locked until Profit Balance reaches USD ${currentLimit.toFixed(2)}. Current: USD ${earningsOf(account.email).toFixed(2)}.`
            : "Transfers are locked until enabled or an unlock threshold is reached."}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Transfers unlock when enabled here or when Profit Balance reaches the optional threshold. Leave disabled and clear the threshold to keep transfers locked.
      </p>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={enabled} onCheckedChange={checked => setEnabled(checked === true)} />
          Enable transfers now
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Auto-enable at Profit Balance (USD) · optional
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={limit}
            onChange={event => setLimit(event.target.value)}
            placeholder="No threshold"
            className="h-9 w-full rounded-md border border-input bg-background px-3"
          />
        </label>
        {message && (
          <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-success" : "text-destructive"}`}>
            {message.text}
          </p>
        )}
        <Button type="submit" size="sm" disabled={busy || invalidLimit}>
          {busy ? "Saving…" : "Save transfer settings"}
        </Button>
      </form>
    </section>
  );
}

function EditUserPanel({ account, onSaved }: { account: Account; onSaved: (nextEmail?: string) => void }) {
  const update = useServerFn(adminUpdateUserAccount);
  const [name, setName] = useState(account.name);
  const [username, setUsername] = useState(account.username);
  const [email, setEmail] = useState(account.email);
  const [phone, setPhone] = useState(account.phone ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    if (saving) return;
    if (!name.trim() || !username.trim() || !email.trim()) {
      setMsg({ ok: false, text: "Full name, username and email are required." });
      return;
    }
    if (password && password.length < 6) {
      setMsg({ ok: false, text: "Password must be at least 6 characters." });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const result = await update({
        data: {
          token: getCloudToken(),
          targetEmail: account.email,
          newFullName: name,
          newEmail: email,
          newUsername: username,
          newPhone: phone,
          newPassword: password || undefined,
        },
      });
      if (!result.ok) {
        setMsg({ ok: false, text: result.error });
        return;
      }
      const local = adminUpdateAccount(account.email, {
        name: result.account.name,
        email: result.account.email,
        username: result.account.username,
        phone: result.account.phone ?? "",
        ...(password ? { password } : {}),
      });
      if (!local.ok) console.warn("Could not update local account cache", local.error);
      adminActions.updateUserIdentity(account.email, {
        name: result.account.name,
        email: result.account.email,
        phone: result.account.phone,
      });
      setPassword("");
      setMsg({ ok: true, text: "User details updated." });
      onSaved(result.account.email);
    } catch (error) {
      setMsg({ ok: false, text: error instanceof Error ? error.message : "Could not update user details." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl bg-card border border-border p-5 space-y-4 max-w-lg">
      <div className="flex items-center gap-2 font-semibold"><Pencil className="size-4" /> Edit User Details</div>
      <Input label="Full name" value={name} onChange={setName} />
      <Input label="Username" value={username} onChange={setUsername} />
      <Input label="Email address" value={email} onChange={setEmail} type="email" />
      <Input label="Phone number" value={phone} onChange={setPhone} placeholder="+1 555 000 0000" />
      <label className="block">
        <span className="text-xs text-muted-foreground">New password</span>
        <span className="relative mt-1 block">
          <input type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)}
            disabled={saving} placeholder="Leave blank to keep current"
            className="w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm" />
          <button type="button" onClick={() => setShowPassword(value => !value)} disabled={saving}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground">
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
      </label>
      {msg && (
        <div className={`text-xs font-medium ${msg.ok ? "text-primary" : "text-destructive"}`}>{msg.text}</div>
      )}
      <button onClick={() => void save()} disabled={saving} className="w-full rounded-md bg-primary text-primary-foreground py-2.5 text-sm font-semibold hover:opacity-90 disabled:opacity-60">
        {saving ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}

function EditUserModal({
  account,
  onClose,
  onSaved,
}: {
  account: Account | null;
  onClose: () => void;
  onSaved: (account: CloudAccount) => void;
}) {
  const update = useServerFn(adminUpdateUserAccount);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!account) return;
    setFullName(account.name);
    setUsername(account.username);
    setEmail(account.email);
    setPhone(account.phone ?? "");
    setPassword("");
    setShowPassword(false);
  }, [account]);

  if (!account) return null;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!fullName.trim() || !username.trim() || !email.trim()) {
      toast.error("Full name, username and email are required.");
      return;
    }
    if (password && password.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    setSaving(true);
    try {
      const result = await update({
        data: {
          token: getCloudToken(),
          targetEmail: account.email,
          newFullName: fullName,
          newEmail: email,
          newUsername: username,
          newPhone: phone,
          newPassword: password || undefined,
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const local = adminUpdateAccount(account.email, {
        name: result.account.name,
        email: result.account.email,
        username: result.account.username,
        phone: result.account.phone ?? "",
        ...(password ? { password } : {}),
      });
      if (!local.ok) {
        console.warn("Could not update local account cache", local.error);
      }
      toast.success("User details updated.");
      onSaved(result.account);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update user details.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-lg rounded-lg">
        <DialogHeader>
          <DialogTitle>Edit User</DialogTitle>
          <DialogDescription>Update this user&apos;s sign-in identity and contact details.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <label className="block">
            <span className="text-xs text-muted-foreground">Full name</span>
            <input value={fullName} onChange={event => setFullName(event.target.value)} disabled={saving}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">Username</span>
            <input value={username} onChange={event => setUsername(event.target.value)} disabled={saving}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">Email address</span>
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} disabled={saving}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            <span className="mt-1 block text-xs text-muted-foreground">
              If you change the email, enter a new password too. Password hashes are salted with the user&apos;s email.
            </span>
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">Phone number</span>
            <input value={phone} onChange={event => setPhone(event.target.value)} disabled={saving}
              placeholder="+1 555 000 0000"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          </label>
          <label className="block">
            <span className="text-xs text-muted-foreground">New password (optional)</span>
            <span className="relative mt-1 block">
              <input type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)}
                disabled={saving} placeholder="Leave blank to keep current"
                className="w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm" />
              <button type="button" onClick={() => setShowPassword(value => !value)} disabled={saving}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground">
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ManageFundsPanel({ account, record, onClose, onChanged }: {
  account: Account; record?: UserAccount; onClose: () => void; onChanged: () => void;
}) {
  const [mode, setMode] = useState<"add" | "deduct">("add");
  const [bucket, setBucket] = useState<FundsBucket>("balance");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const value = Number(amount);
  const validAmount = Number.isFinite(value) && value > 0;
  const balance = balanceOf(account.email);
  const currentAmount = bucket === "balance" ? balance : earningsOf(account.email);

  const apply = async () => {
    if (!validAmount || saving) return;
    setSaving(true);
    try {
      adminActions.ensureUser({ name: account.name, email: account.email, phone: account.phone });
      const applied = await adminActions.adjustFunds(account.email, bucket, mode === "add" ? value : -value);
      if (!applied) return;
      setAmount("");
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update balance.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl bg-card border border-border p-5 space-y-4 max-w-md">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-lg font-bold">Manage Funds</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            {account.name} — {bucket === "balance" ? "Balance" : "Today's Earnings"}: ${currentAmount.toFixed(2)}
          </div>
        </div>
        <button onClick={onClose} disabled={saving} className="text-muted-foreground hover:text-foreground disabled:opacity-50"><X className="size-4" /></button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={() => setMode("add")} disabled={saving}
          className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold border transition-colors ${
            mode === "add" ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
          <Plus className="size-4" /> Add Funds
        </button>
        <button onClick={() => setMode("deduct")} disabled={saving}
          className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold border transition-colors ${
            mode === "deduct" ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
          <Minus className="size-4" /> Deduct Funds
        </button>
      </div>

      <div>
        <div className="text-xs text-muted-foreground mb-1.5">Apply to</div>
        <div className="flex flex-wrap gap-2">
          {([["balance", "Balance"], ["earnings", "Today's Earnings"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setBucket(k)} disabled={saving}
              className={`rounded-md px-3 py-2 text-xs font-semibold border transition-colors ${
                bucket === k ? "bg-primary text-primary-foreground border-transparent" : "border-border hover:bg-muted"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <Input label="Amount ($)" value={amount} onChange={setAmount} type="number" placeholder="0.00" min="0.01" step="0.01" disabled={saving} />

      <div className="flex justify-end gap-2">
        <button onClick={onClose} disabled={saving} className="rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50">Cancel</button>
        <button onClick={() => void apply()} disabled={!validAmount || saving}
          className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold hover:opacity-90 disabled:opacity-50">
          {mode === "add" ? "Add" : "Deduct"} ${(Number.isFinite(value) ? value : 0).toFixed(2)}
        </button>
      </div>
    </div>
  );
}

function Input({ label, value, onChange, type = "text", placeholder, min, step, disabled }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
  min?: string; step?: string; disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs text-muted-foreground">{label}</span>
      <input type={type} value={value} placeholder={placeholder} min={min} step={step} disabled={disabled} onChange={e => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
    </label>
  );
}

function Field({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 ${strong ? "text-lg font-bold" : "font-medium"}`}>{value}</div>
    </div>
  );
}

function Action({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold hover:bg-muted transition-colors ${
        danger ? "border-destructive/40 text-destructive hover:bg-destructive/10" : "border-border"}`}>
      {icon}{label}
    </button>
  );
}

function DashboardMessagePanel({ email }: { email: string }) {
  const { message, refresh } = useDashboardMessage(email);
  const save = useServerFn(setDashboardMessageFn);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  async function apply(next: string) {
    setBusy(true);
    try {
      await save({ data: { token: getCloudToken() ?? "", email, message: next } });
      await refresh(); setValue("");
      toast.success(next ? "Message sent to dashboard" : "Dashboard message deleted");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Unable to update message."); }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-xl bg-card border border-border p-5 space-y-3">
      <div className="font-semibold text-sm">Dashboard message</div>
      <p className="text-xs text-muted-foreground">Scrolls in this user's dashboard in place of the currency carousel until you delete it.</p>
      {message && <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">Current: <b>{message}</b></div>}
      <form className="admin-detail-form flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (value.trim()) void apply(value); }}>
        <input aria-label="Dashboard message" maxLength={500} value={value} onChange={e => setValue(e.target.value)} placeholder="Type a message for this user" className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
        <Button size="sm" disabled={busy || !value.trim()}>{busy ? "Saving…" : "Send to dashboard"}</Button>
        <Button type="button" size="sm" variant="outline" className="text-destructive" disabled={busy || !message} onClick={() => void apply("")}>Delete message</Button>
      </form>
    </section>
  );
}

function PortfolioAdjustPanel({ email }: { email: string }) {
  const { amount, refresh } = usePortfolioAdjustment(email);
  const save = useServerFn(setPortfolioAdjustmentFn);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  async function apply(next: number) {
    setBusy(true);
    try {
      await save({ data: { token: getCloudToken() ?? "", email, amount: next } });
      await refresh(); notifyFinancialChange(); setValue("");
      toast.success("Portfolio balance updated");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Unable to update portfolio."); }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-xl bg-card border border-border p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-sm">Portfolio balance adjustment</div>
        <div className="text-sm tabular-nums">Current adjustment: <b>{amount >= 0 ? "+" : "−"}${Math.abs(amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
      </div>
      <p className="text-xs text-muted-foreground">Added to the user's Portfolio value on every device. Use a negative amount to reduce it. Does not change the cash balance.</p>
      <form className="admin-detail-form flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); const n = Number(value); if (value.trim() && Number.isFinite(n)) void apply(n); }}>
        <input aria-label="Portfolio adjustment (USD)" type="number" step="0.01" value={value} onChange={e => setValue(e.target.value)} placeholder="e.g. 250 or -100" className="w-40 rounded-md border border-input bg-background px-2 py-1.5 text-sm" />
        <Button size="sm" disabled={busy}>{busy ? "Saving…" : "Set adjustment"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || amount === 0} onClick={() => void apply(0)}>Reset</Button>
      </form>
    </section>
  );
}
