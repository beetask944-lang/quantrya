import { Suspense, lazy } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { LanguageSelector } from "@/components/LanguageSelector";
import { useLiveMarkets } from "@/lib/markets";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  getSession, logout, findAccount, updateProfile, changePassword, getReferrals, getCloudToken,
  type Session, type Account,
} from "@/lib/demo-auth";
import {
  Bell, LogOut, Settings, Moon, Sun, Eye, EyeOff,
  TrendingDown, Lock, PiggyBank, Plus, PieChart, ArrowDownToLine, ArrowUpFromLine,
  Home, LineChart, Wallet, ListOrdered, User, Users, Camera, Copy, Share2, Gift, Landmark, Menu, ChevronRight, Pencil, ArrowLeft, ShieldCheck, Fingerprint, Crown, X,
} from "lucide-react";
import { MembershipBadge, MembershipPanel } from "@/components/MembershipPanel";
import { KycPanel, KycStatusBadge } from "@/components/KycPanel";
import { ImpersonationBar } from "@/components/ImpersonationBar";
import { SecurityPanel } from "@/components/SecurityPanel";
import { useNotifications } from "@/lib/notifications-store";
import LiveToasts from "@/components/LiveToasts";
import { AssetLogo } from "@/components/InstrumentIcon";
import { QuantyraMark } from "@/components/Logo";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { localImageSource } from "@/lib/local-image-source";
import { useFunds } from "@/lib/funds-store";
import { useWallet } from "@/lib/wallet-store";
import { useDashboardMessage } from "@/lib/dashboard-message";
import { Button } from "@/components/ui/button";
import { useDisplayCurrency } from "@/lib/currency-store";
import { useTradeApprovalSync } from "@/lib/trade-approval";
import { activeInvestmentCapital, emptyFinancialSnapshot, mainBalance, useUserFinancialSnapshot } from "@/lib/user-financials";
import { userUpdateOwnProfile } from "@/lib/accounts.functions";
import { useServerFn } from "@tanstack/react-start";

// Lazy-loaded components
const DashboardOverview = lazy(() => import("@/components/DashboardOverview").then(m => ({ default: m.DashboardOverview })));
const FundsLockPanel = lazy(() => import("@/components/FundsLockPanel").then(m => ({ default: m.FundsLockPanel })));
const AutoInvestPanel = lazy(() => import("@/components/AutoInvestPanel").then(m => ({ default: m.AutoInvestPanel })));
const TradePanel = lazy(() => import("@/components/TradePanel").then(m => ({ default: m.TradePanel })));
const WalletPanel = lazy(() => import("@/components/WalletPanel").then(m => ({ default: m.WalletPanel })));
const PortfolioPanel = lazy(() => import("@/components/PortfolioPanel").then(m => ({ default: m.PortfolioPanel })));
const CommunityPanel = lazy(() => import("@/components/CommunityPanel").then(m => ({ default: m.CommunityPanel })));
const NotificationsPanel = lazy(() => import("@/components/NotificationsPanel").then(m => ({ default: m.NotificationsPanel })));
const RewardsPanel = lazy(() => import("@/components/RewardsPanel").then(m => ({ default: m.RewardsPanel })));
const LoanPanel = lazy(() => import("@/components/LoanPanel").then(m => ({ default: m.LoanPanel })));

// Skeleton Placeholder
const PanelSkeleton = () => (
  <div className="space-y-4 p-4">
    <Skeleton className="h-8 w-1/3" />
    <Skeleton className="h-32 w-full" />
    <Skeleton className="h-32 w-full" />
  </div>
);



export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [
    { title: "Overview — Quantyra Trading" },
    { name: "description", content: "Your Quantyra account overview, wallet balance, portfolio and latest trading activity." },
    { property: "og:title", content: "Overview — Quantyra Trading" },
    { property: "og:description", content: "Track your Quantyra wallet, investments and account activity in one place." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Dashboard,
});

type Tab = "lock" | "autoinvest" | "home" | "trade" | "wallet" | "portfolio" | "account" | "community" | "notifications" | "rewards" | "loan" | "more";
type AccountView = "profile" | "edit" | "settings" | "password" | "kyc" | "security" | "membership";

/** Symbols shown in the scrolling tape, mapped to live market instruments. */
const TICKER_SYMS: { sym: string; instrument: string }[] = [
  { sym: "BTC", instrument: "BTC/USDT" },
  { sym: "ETH", instrument: "ETH/USDT" },
  { sym: "USDT", instrument: "USDT/USD" },
  { sym: "BNB", instrument: "BNB/USDT" },
  { sym: "SOL", instrument: "SOL/USDT" },
  { sym: "XRP", instrument: "XRP/USDT" },
  { sym: "ADA", instrument: "ADA/USDT" },
  { sym: "DOGE", instrument: "DOGE/USDT" },
  { sym: "AMZN", instrument: "AMZN" },
  { sym: "AAPL", instrument: "AAPL" },
];


function greet() {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

function Dashboard() {
  const navigate = useNavigate();
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [dark, setDark] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [pendingConvert, setPendingConvert] = useState<string | undefined>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [walletMode, setWalletMode] = useState<"deposit" | "withdraw">("deposit");
  const { unread } = useNotifications();
  const [accountView, setAccountView] = useState<AccountView>("profile");
  const financial = useUserFinancialSnapshot(session?.email ?? "");
  const financialSnapshot = financial.snapshot ?? emptyFinancialSnapshot(session?.email ?? "");
  const balance = mainBalance(financialSnapshot);
  const profitBalance = financialSnapshot?.profitBalance ?? 0;
  const activeInvestedCapital = activeInvestmentCapital(financialSnapshot);
  const { setBalance } = useWallet(session?.email ?? "", balance);
  const { locked } = useFunds();
  const available = Math.max(0, balance - locked);
  useTradeApprovalSync();

  useEffect(() => {
    const s = getSession();
    if (!s || s.role !== "user") { navigate({ to: "/login", replace: true }); return; }
    setSession(s);
  }, [navigate]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const liveMarkets = useLiveMarkets();
  const { message: adminMessage } = useDashboardMessage();
  const tickerLoop = useMemo(() => {
    const rows = TICKER_SYMS.map(t => {
      const m = liveMarkets.find(i => i.sym === t.instrument);
      return { sym: t.sym, price: m?.price ?? 0, change: m?.change ?? 0 };
    });
    return [...rows, ...rows];
  }, [liveMarkets]);

  const { currency, setCurrency } = useDisplayCurrency(session?.email ?? "");
  const fxRate = useMemo(() => {
    if (currency === "USD") return 1;
    const pair = currency === "EUR" ? "EUR/USD" : "GBP/USD";
    const p = liveMarkets.find(i => i.sym === pair)?.price;
    return p && p > 0 ? 1 / p : 1;
  }, [currency, liveMarkets]);




  if (!session) return null;

  function signOut() {
    router.options.context.queryClient.clear();
    void router.invalidate();
    logout();
    setSession(null);
    navigate({ to: "/login", replace: true });
  }

  const pageTheme = tab === "account"
    ? {
      profile: "profile",
      edit: "account-edit",
      settings: "settings",
      password: "password",
      kyc: "verification",
      security: "security",
      membership: "membership",
    }[accountView]
    : tab === "home" ? "overview" : tab;

  return (
    <div className="dashboard-shell min-h-screen pb-32 md:pb-8 md:pl-56" data-user-page={pageTheme}>
      <ImpersonationBar />
      <header className="dashboard-header sticky top-0 z-40 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 md:flex md:justify-end md:border-0 md:px-7">
        <Button variant="outline" size="icon" aria-label="Open menu" onClick={() => setMenuOpen(true)} className="size-10 md:hidden"><Menu className="size-5" /></Button>
        <div className="flex min-w-0 items-center justify-center gap-1.5 md:hidden"><QuantyraMark className="size-7 object-contain" /><span translate="no" className="truncate text-sm font-bold">Quantyra trading</span></div>
        <div className="flex shrink-0 items-center gap-2">
          <LanguageSelector compact />
          <Button aria-label="Settings" title="Settings" variant="ghost" size="icon" onClick={() => { setTab("account"); setAccountView("settings"); }} className="hidden md:inline-flex"><Settings /></Button>
          <Button aria-label="Theme" title="Switch theme" variant="ghost" size="icon" onClick={() => setDark(d => !d)} className="hidden md:inline-flex">{dark ? <Sun /> : <Moon />}</Button>
          <Button aria-label="Notifications" title="Notifications" variant="outline" size="icon" onClick={() => setTab("notifications")} className="relative rounded-full">
            <Bell />{unread > 0 && <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">{unread}</span>}
          </Button>
          <Button aria-label="Profile" title="Profile" size="icon" className="rounded-full" onClick={() => { setTab("account"); setAccountView("profile"); }}>{session.name.charAt(0).toUpperCase()}</Button>
        </div>
      </header>

      {/* Ticker */}
      <div className="dashboard-ticker mx-4 mt-3 overflow-hidden rounded-full border border-border bg-card md:mx-6 md:mt-0">
        {adminMessage ? (
        <div className="dashboard-ticker-track flex w-max py-2 whitespace-nowrap" role="status">
          {[0, 1].map(i => (
            <div key={i} aria-hidden={i ? true : undefined} className="flex shrink-0 items-center gap-2 pr-16 pl-4 text-xs font-semibold md:text-sm">
              <Bell className="size-4 text-primary" />
              <span>{adminMessage}</span>
            </div>
          ))}
        </div>
        ) : (
        <div className="dashboard-ticker-track flex w-max py-2 whitespace-nowrap">
          {tickerLoop.map((t, i) => (
            <div key={i} aria-hidden={i >= TICKER_SYMS.length ? true : undefined} className="flex shrink-0 items-center gap-2 pr-6 text-xs md:text-sm">
              <AssetLogo code={t.sym} size={18} />
              <span className="font-bold">{t.sym}</span>

              <span className="text-foreground/80">USD {t.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              <span className={`flex items-center gap-0.5 font-semibold ${t.change >= 0 ? "text-primary" : "text-destructive"}`}>
                <TrendingDown className={`size-3 ${t.change >= 0 ? "rotate-180" : ""}`} />
                {Math.abs(t.change).toFixed(2)}%
              </span>
            </div>
          ))}
        </div>
        )}
      </div>

      <main className="user-panel-main mx-auto max-w-[1680px] space-y-4 px-4 pt-4 md:px-6">
        {financial.error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">
            <span className="text-destructive">{financial.error}</span>
            <Button size="sm" variant="outline" onClick={() => void financial.refresh()}>Retry</Button>
          </div>
        )}
        {tab === "home" && (
          <Suspense fallback={<PanelSkeleton />}>
            <DashboardOverview loading={financial.loading} email={session.email} name={session.name} accountId={financialSnapshot.account.data.referralCode?.toString() ?? "—"} balance={balance} profitBalance={profitBalance} activeInvestedCapital={activeInvestedCapital} available={available} currency={currency} fxRate={fxRate} hidden={hideBalance} onCurrency={setCurrency} onHide={() => setHideBalance(v => !v)} markets={liveMarkets} financialSnapshot={financialSnapshot} onNavigate={(next, mode) => { if (mode) setWalletMode(mode); if (next === "account") setAccountView("membership"); setTab(next); }} />
          </Suspense>
        )}

        {tab === "lock" && (
          <Suspense fallback={<PanelSkeleton />}>
            <FundsLockPanel balance={balance} onBack={() => setTab("home")} />
          </Suspense>
        )}

        {tab === "autoinvest" && (
          <Suspense fallback={<PanelSkeleton />}>
            <AutoInvestPanel balance={balance} onBack={() => setTab("home")} />
          </Suspense>
        )}

        {tab === "trade" && (
          <Suspense fallback={<PanelSkeleton />}>
            <TradePanel balance={available} email={session.email} onPlaced={(cost) => setBalance(b => b - cost)} onCredit={(amount) => setBalance(b => b + amount)} initialConvert={pendingConvert} onConvertHandled={() => setPendingConvert(undefined)} />
          </Suspense>
        )}

        {tab === "wallet" && (
          <Suspense fallback={<PanelSkeleton />}>
            <WalletPanel key={walletMode} initialMode={walletMode} balance={balance} profitBalance={profitBalance} email={session.email} name={session.name} available={available} financialSnapshot={financialSnapshot} />
          </Suspense>
        )}

        {tab === "portfolio" && (
          <Suspense fallback={<PanelSkeleton />}>
            <PortfolioPanel balance={balance} profitBalance={profitBalance} activeInvestedCapital={activeInvestedCapital} email={session.email} onTrade={() => setTab("trade")} onClosed={() => {}} onConvert={(sym) => { setPendingConvert(sym); setTab("trade"); }} financialSnapshot={financialSnapshot} />
          </Suspense>
        )}


        {tab === "account" && (
          <AccountTab
            email={session.email}
            financialSnapshot={financialSnapshot}
            balance={balance}
            profitBalance={profitBalance}
            activeInvestedCapital={activeInvestedCapital}
            onSignOut={signOut}
            onUpdated={(n) => setSession(s => s ? { ...s, name: n } : s)}
            view={accountView}
            setView={setAccountView}
            dark={dark}
            onToggleDark={() => setDark(d => !d)}
            hideBalance={hideBalance}
            onToggleHideBalance={() => setHideBalance(v => !v)}
            onDeposit={() => { setWalletMode("deposit"); setTab("wallet"); }}
          />
        )}

        {tab === "notifications" && (
          <Suspense fallback={<PanelSkeleton />}>
            <NotificationsPanel />
          </Suspense>
        )}

        {tab === "rewards" && (
          <Suspense fallback={<PanelSkeleton />}>
            <RewardsPanel email={session.email} />
          </Suspense>
        )}

        {tab === "loan" && (
          <Suspense fallback={<PanelSkeleton />}>
            <LoanPanel />
          </Suspense>
        )}

        {tab === "community" && (
          <Suspense fallback={<PanelSkeleton />}>
            <CommunityPanel />
          </Suspense>
        )}


        {tab === "more" && (
          <section className="space-y-3">
            <h2 className="font-bold text-lg">More</h2>
            {([
              { id: "home" as Tab, icon: <Home className="size-5" />, label: "Home", desc: "Balance, market status & activity" },
              { id: "trade" as Tab, icon: <LineChart className="size-5" />, label: "Trade", desc: "Forex, crypto, commodities & stocks" },
              { id: "wallet" as Tab, icon: <Wallet className="size-5" />, label: "Wallet", desc: "Deposit & withdraw funds" },
              { id: "portfolio" as Tab, icon: <ListOrdered className="size-5" />, label: "Portfolio", desc: "Open positions & P/L" },
              { id: "account" as Tab, icon: <User className="size-5" />, label: "Account", desc: "Profile, security & referral code" },
              { id: "rewards" as Tab, icon: <Gift className="size-5" />, label: "Rewards", desc: "Bonuses assigned to your account" },
              { id: "loan" as Tab, icon: <Landmark className="size-5" />, label: "Loan", desc: "Loan limits & account requirements" },
              { id: "community" as Tab, icon: <Users className="size-5" />, label: "Community", desc: "Connect with fellow traders" },
              { id: "notifications" as Tab, icon: <Bell className="size-5" />, label: "Notifications", desc: "News & announcements from Quantyra" },
            ]).map(item => (
              <button key={item.id} onClick={() => setTab(item.id)}
                className="w-full rounded-2xl bg-card border border-border p-4 flex items-center gap-3 text-left hover:bg-accent/50 transition-colors">
                <span className="size-10 shrink-0 grid place-items-center rounded-xl bg-primary/10 text-primary">{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold truncate">{item.label}</span>
                  <span className="block text-xs text-muted-foreground truncate">{item.desc}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
            <button onClick={signOut}
              className="w-full rounded-2xl bg-card border border-border p-4 flex items-center gap-3 text-left hover:bg-accent/50 transition-colors">
              <span className="size-10 shrink-0 grid place-items-center rounded-xl bg-destructive/10 text-destructive"><LogOut className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold truncate text-destructive">Sign out</span>
                <span className="block text-xs text-muted-foreground truncate">Log out of your Quantyra account</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </section>
        )}
      </main>

      {/* Live community activity + unseen notification toasts */}
      {tab === "home" && (
        <LiveToasts
          onOpenNotifications={() => setTab("notifications")}
          onOpenCommunity={() => setTab("community")}
        />
      )}

      <aside className="dashboard-sidebar fixed inset-y-0 left-0 z-50 hidden w-56 flex-col px-3 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2"><QuantyraMark className="size-7 shrink-0 object-contain" /><span className="text-sm font-bold">Quantyra trading</span></div>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          <p className="sidebar-label">Main</p>
          <NavBtn icon={<Home />} label="Overview" active={tab === "home"} onClick={() => setTab("home")} />
          <NavBtn icon={<LineChart />} label="Trade" active={tab === "trade"} onClick={() => setTab("trade")} />
          <NavBtn icon={<PieChart />} label="Portfolio" active={tab === "portfolio"} onClick={() => setTab("portfolio")} />
          <NavBtn icon={<Bell />} label="Notifications" active={tab === "notifications"} onClick={() => setTab("notifications")} />
          <p className="sidebar-label">Money</p>
          <NavBtn icon={<Wallet />} label="Wallet & history" active={tab === "wallet"} onClick={() => setTab("wallet")} />
          <NavBtn icon={<ArrowDownToLine />} label="Deposit" active={false} onClick={() => { setWalletMode("deposit"); setTab("wallet"); }} />
          <NavBtn icon={<ArrowUpFromLine />} label="Withdraw" active={false} onClick={() => { setWalletMode("withdraw"); setTab("wallet"); }} />
          <NavBtn icon={<Lock />} label="Lock funds" active={tab === "lock"} onClick={() => setTab("lock")} />
          <NavBtn icon={<PiggyBank />} label="Auto Invest" active={tab === "autoinvest"} onClick={() => setTab("autoinvest")} />
          <p className="sidebar-label">Account</p>
          <NavBtn icon={<Crown />} label="Membership" active={tab === "account" && accountView === "membership"} onClick={() => { setTab("account"); setAccountView("membership"); }} />
          <NavBtn icon={<ShieldCheck />} label="Verification" active={tab === "account" && accountView === "kyc"} onClick={() => { setTab("account"); setAccountView("kyc"); }} />
          <NavBtn icon={<Settings />} label="Settings & security" active={tab === "account" && accountView === "settings"} onClick={() => { setTab("account"); setAccountView("settings"); }} />
          <NavBtn icon={<User />} label="Profile" active={tab === "account" && accountView === "profile"} onClick={() => { setTab("account"); setAccountView("profile"); }} />
          <NavBtn icon={<Gift />} label="Rewards" active={tab === "rewards"} onClick={() => setTab("rewards")} />
          <NavBtn icon={<Landmark />} label="Loan" active={tab === "loan"} onClick={() => setTab("loan")} />
          <NavBtn icon={<Users />} label="Community" active={tab === "community"} onClick={() => setTab("community")} />
        </div>
        <div className="mt-4 border-t border-current/15 pt-4"><p className="truncate px-2 text-sm font-bold">{session.name}</p><p className="mt-1 px-2 font-mono text-[10px] opacity-60">{findAccount(session.email)?.referralCode}</p><NavBtn icon={<LogOut />} label="Sign out" active={false} onClick={signOut} /></div>
      </aside>
      {/* Mobile side drawer — full navigation, opened from the top menu button */}
      {menuOpen && (
        <div className="fixed inset-0 z-[60] md:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-foreground/40" onClick={() => setMenuOpen(false)} />
          <aside className="dashboard-sidebar absolute inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col px-3 py-5 shadow-2xl">
            <div className="mb-6 flex items-center justify-between gap-2 px-2">
              <div className="flex items-center gap-2"><QuantyraMark className="size-7 shrink-0 object-contain" /><span className="text-sm font-bold">Quantyra trading</span></div>
              <button aria-label="Close menu" onClick={() => setMenuOpen(false)} className="grid size-8 place-items-center rounded-lg bg-card/10"><X className="size-4" /></button>
            </div>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
              <p className="sidebar-label">Main</p>
              <NavBtn icon={<Home />} label="Overview" active={tab === "home"} onClick={() => { setTab("home"); setMenuOpen(false); }} />
              <NavBtn icon={<LineChart />} label="Trade" active={tab === "trade"} onClick={() => { setTab("trade"); setMenuOpen(false); }} />
              <NavBtn icon={<PieChart />} label="Portfolio" active={tab === "portfolio"} onClick={() => { setTab("portfolio"); setMenuOpen(false); }} />
              <NavBtn icon={<Bell />} label="Notifications" active={tab === "notifications"} onClick={() => { setTab("notifications"); setMenuOpen(false); }} />
              <p className="sidebar-label">Money</p>
              <NavBtn icon={<Wallet />} label="Wallet & history" active={tab === "wallet"} onClick={() => { setTab("wallet"); setMenuOpen(false); }} />
              <NavBtn icon={<ArrowDownToLine />} label="Deposit" active={false} onClick={() => { setWalletMode("deposit"); setTab("wallet"); setMenuOpen(false); }} />
              <NavBtn icon={<ArrowUpFromLine />} label="Withdraw" active={false} onClick={() => { setWalletMode("withdraw"); setTab("wallet"); setMenuOpen(false); }} />
              <NavBtn icon={<Lock />} label="Lock funds" active={tab === "lock"} onClick={() => { setTab("lock"); setMenuOpen(false); }} />
              <NavBtn icon={<PiggyBank />} label="Auto Invest" active={tab === "autoinvest"} onClick={() => { setTab("autoinvest"); setMenuOpen(false); }} />
              <p className="sidebar-label">Account</p>
              <NavBtn icon={<Crown />} label="Membership" active={tab === "account" && accountView === "membership"} onClick={() => { setTab("account"); setAccountView("membership"); setMenuOpen(false); }} />
              <NavBtn icon={<ShieldCheck />} label="Verification" active={tab === "account" && accountView === "kyc"} onClick={() => { setTab("account"); setAccountView("kyc"); setMenuOpen(false); }} />
              <NavBtn icon={<Settings />} label="Settings & security" active={tab === "account" && accountView === "settings"} onClick={() => { setTab("account"); setAccountView("settings"); setMenuOpen(false); }} />
              <NavBtn icon={<User />} label="Profile" active={tab === "account" && accountView === "profile"} onClick={() => { setTab("account"); setAccountView("profile"); setMenuOpen(false); }} />
              <NavBtn icon={<Gift />} label="Rewards" active={tab === "rewards"} onClick={() => { setTab("rewards"); setMenuOpen(false); }} />
              <NavBtn icon={<Landmark />} label="Loan" active={tab === "loan"} onClick={() => { setTab("loan"); setMenuOpen(false); }} />
              <NavBtn icon={<Users />} label="Community" active={tab === "community"} onClick={() => { setTab("community"); setMenuOpen(false); }} />
            </div>
            <div className="mt-4 border-t border-current/15 pt-4"><p className="truncate px-2 text-sm font-bold">{session.name}</p><p className="mt-1 px-2 font-mono text-[10px] opacity-60">{findAccount(session.email)?.referralCode}</p><NavBtn icon={<LogOut />} label="Sign out" active={false} onClick={signOut} /></div>
          </aside>
        </div>
      )}
      <nav aria-label="Mobile navigation" className="dashboard-mobile-nav fixed inset-x-3 bottom-4 z-50 grid grid-cols-5 items-center rounded-3xl px-2 py-2 md:hidden">
        <NavBtn icon={<Home />} label="Home" active={tab === "home"} onClick={() => setTab("home")} mobile />
        <NavBtn icon={<PieChart />} label="Portfolio" active={tab === "portfolio"} onClick={() => setTab("portfolio")} mobile />
        <Button aria-label="Trade" title="Trade" className="dashboard-trade-button mx-auto -mt-8 size-14 rounded-full border-4 border-card" onClick={() => setTab("trade")}><Plus className="size-6" /></Button>
        <NavBtn icon={<Wallet />} label="Wallet" active={tab === "wallet"} onClick={() => setTab("wallet")} mobile />
        <NavBtn icon={<Menu />} label="More" active={tab === "more"} onClick={() => setTab("more")} mobile />
      </nav>

    </div>
  );
}

function NavBtn({ icon, label, active, onClick, mobile = false }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void; mobile?: boolean }) {
  return <Button variant="ghost" onClick={onClick} className={`dashboard-nav-button ${active ? "is-active" : ""} ${mobile ? "h-14 min-w-0 flex-col gap-1 px-0 text-[10px]" : "h-9 w-full justify-start gap-3 px-3 text-xs"}`}>{icon}<span className="truncate">{label}</span></Button>;
}

const inputCls = "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring";

function AccountTab({ email, financialSnapshot, balance, profitBalance, activeInvestedCapital, onSignOut, onUpdated, view, setView, dark, onToggleDark, hideBalance, onToggleHideBalance, onDeposit }: {
  email: string;
  financialSnapshot: NonNullable<ReturnType<typeof useUserFinancialSnapshot>["snapshot"]>;
  balance: number;
  profitBalance: number;
  activeInvestedCapital: number;
  onSignOut: () => void;
  onUpdated: (name: string) => void;
  view: AccountView;
  setView: (v: AccountView) => void;
  dark: boolean;
  onToggleDark: () => void;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  onDeposit: () => void;
}) {
  const updateOwnProfile = useServerFn(userUpdateOwnProfile);
  const [acct, setAcct] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: "", username: "", phone: "" });
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pwMsg, setPwMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [prefs, setPrefs] = useState({ tradeAlerts: true, walletAlerts: true, community: true });
  

  useEffect(() => {
    const data = financialSnapshot.account.data;
    const a: Account = {
      ...data,
      email: financialSnapshot.account.email,
      password: "",
      role: "user",
      status: financialSnapshot.account.status as Account["status"],
      name: String(data.name ?? ""),
      username: financialSnapshot.account.username,
      phone: financialSnapshot.account.phone ?? undefined,
      referralCode: String(data.referralCode ?? ""),
      kyc: data.kyc as Account["kyc"],
      registeredAt: financialSnapshot.account.created_at,
    };
    setAcct(a);
    if (view !== "edit") setForm({ name: a.name, username: a.username, phone: a.phone ?? "" });
  }, [email, financialSnapshot.account, view]);

  if (!acct || acct.email.toLowerCase().trim() !== email.toLowerCase().trim()) return null;

  const kyc = acct.kyc ?? { status: "unverified" as const, required: false };
  const financialSummary = [
    { label: "Main Balance", amount: balance },
    { label: "Profit Balance", amount: profitBalance },
    { label: "Active Invested Capital", amount: activeInvestedCapital },
    { label: "Total Portfolio Value", amount: balance + activeInvestedCapital + profitBalance },
  ];
  const referrals = getReferrals(acct.referralCode);
  const shareLink = typeof window !== "undefined" ? `${window.location.origin}/register?ref=${acct.referralCode}` : "";

  function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) { setMsg({ kind: "err", text: "Image must be under 2MB." }); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const res = updateProfile(email, { avatar: String(reader.result) });
      if (res.ok) { setAcct(res.account); setMsg({ kind: "ok", text: "Profile photo updated." }); }
    };
    reader.readAsDataURL(file);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const result = await updateOwnProfile({
        data: {
          token: getCloudToken(),
          newFullName: form.name,
          newUsername: form.username,
          newPhone: form.phone,
        },
      });
      if (!result.ok) {
        setMsg({ kind: "err", text: result.error });
        return;
      }
      const local = updateProfile(email, {
        name: result.account.name,
        username: result.account.username,
        phone: result.account.phone,
      });
      if (!local.ok) {
        setMsg({ kind: "err", text: local.error });
        return;
      }
      setAcct(local.account);
      onUpdated(local.account.name);
      setMsg({ kind: "ok", text: "Profile saved." });
      setView("profile");
    } catch (error) {
      setMsg({ kind: "err", text: error instanceof Error ? error.message : "Could not update profile." });
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!acct) return;
    if (pw.next !== pw.confirm) { setPwMsg({ kind: "err", text: "New passwords do not match." }); return; }
    try {
      const result = await updateOwnProfile({
        data: {
          token: getCloudToken(),
          currentPassword: pw.current,
          newFullName: acct.name,
          newUsername: acct.username,
          newPhone: acct.phone ?? "",
          newPassword: pw.next,
        },
      });
      if (!result.ok) {
        setPwMsg({ kind: "err", text: result.error });
        return;
      }
      const local = changePassword(email, pw.current, pw.next);
      if (!local.ok) {
        setPwMsg({ kind: "err", text: local.error });
        return;
      }
      setPw({ current: "", next: "", confirm: "" });
      setPwMsg({ kind: "ok", text: "Password changed." });
    } catch (error) {
      setPwMsg({ kind: "err", text: error instanceof Error ? error.message : "Could not update password." });
    }
  }

  async function copyCode() {
    if (!acct) return;
    try {
      await navigator.clipboard.writeText(acct.referralCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable */ }
  }

  async function shareLinkOut() {
    if (navigator.share) {
      try { await navigator.share({ title: "Join Quantyra trading", text: `Use my referral code ${acct?.referralCode}`, url: shareLink }); return; } catch { /* cancelled */ }
    }
    try { await navigator.clipboard.writeText(shareLink); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* noop */ }
  }

  if (view === "membership") return <MembershipPanel email={email} onBack={() => setView("settings")} onDeposit={onDeposit} />;

  if (view === "security") return <SecurityPanel email={email} onBack={() => setView("settings")} />;

  if (view === "kyc") return <KycPanel email={email} onBack={() => { setView("settings"); setAcct(findAccount(email) ?? acct); }} />;

  if (view === "settings") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setView("profile")} aria-label="Go back" className="size-9 grid place-items-center rounded-lg bg-muted text-foreground">
            <ArrowLeft className="size-5" />
          </button>
          <h2 className="text-lg font-bold">Settings</h2>
        </div>

        <section className="rounded-2xl bg-card border border-border overflow-hidden divide-y divide-border">
          <p className="px-4 pt-4 pb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Security &amp; verification</p>
          <button onClick={() => setView("membership")} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40">
            <Crown className="size-5 text-primary shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">Membership levels</span>
              <span className="block text-xs text-muted-foreground">Grow your account — unlock lower fees &amp; faster withdrawals</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </button>
          <button onClick={() => setView("kyc")} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40">
            <ShieldCheck className="size-5 text-primary shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">Identity verification (KYC)</span>
              <span className="block text-xs text-muted-foreground">
                {kyc.required && kyc.status !== "approved" ? "Required by admin" : "Optional — ID, face & fingerprint"}
              </span>
            </span>
            <KycStatusBadge status={kyc.status} />
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </button>
          <button onClick={() => setView("security")} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40">
            <Fingerprint className="size-5 text-primary shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">Sign-in &amp; security</span>
              <span className="block text-xs text-muted-foreground">Fingerprint &amp; face recognition for login and withdrawals</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </button>
          <button onClick={() => { setPwMsg(null); setView("password"); }} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40">
            <Lock className="size-5 text-primary shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">Change password</span>
              <span className="block text-xs text-muted-foreground">Update your account password</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </button>
        </section>

        <section className="rounded-2xl bg-card border border-border overflow-hidden divide-y divide-border">
          <p className="px-4 pt-4 pb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Preferences</p>
          <SettingToggle
            icon={dark ? <Moon className="size-5 text-primary" /> : <Sun className="size-5 text-primary" />}
            title="Dark mode" desc="Switch between light and dark theme"
            on={dark} onChange={onToggleDark}
          />
          <SettingToggle
            icon={hideBalance ? <EyeOff className="size-5 text-primary" /> : <Eye className="size-5 text-primary" />}
            title="Hide balance" desc="Mask your balance on the home screen"
            on={hideBalance} onChange={onToggleHideBalance}
          />
          <SettingToggle
            icon={<Bell className="size-5 text-primary" />}
            title="Trade notifications" desc="Alerts when trades mature or close"
            on={prefs.tradeAlerts} onChange={() => setPrefs(p => ({ ...p, tradeAlerts: !p.tradeAlerts }))}
          />
          <SettingToggle
            icon={<Wallet className="size-5 text-primary" />}
            title="Wallet notifications" desc="Deposit and withdrawal updates"
            on={prefs.walletAlerts} onChange={() => setPrefs(p => ({ ...p, walletAlerts: !p.walletAlerts }))}
          />
          <SettingToggle
            icon={<Users className="size-5 text-primary" />}
            title="Community activity" desc="Show live activity from other traders"
            on={prefs.community} onChange={() => setPrefs(p => ({ ...p, community: !p.community }))}
          />
        </section>

        <section className="rounded-2xl bg-card border border-border p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Account</p>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Signed in as</span>
            <span className="font-semibold truncate max-w-[60%] text-right">{acct.email}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Display currency</span>
            <span className="font-semibold">USD ($)</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Referral code</span>
            <span className="font-semibold tracking-widest">{acct.referralCode}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">App version</span>
            <span className="font-semibold">1.0.0</span>
          </div>
        </section>

        <button onClick={onSignOut} className="w-full rounded-full border border-border py-3 font-semibold inline-flex items-center justify-center gap-2 bg-card">
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
    );
  }

  if (view === "password") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setView("settings")} aria-label="Go back" className="size-9 grid place-items-center rounded-lg bg-muted text-foreground">
            <ArrowLeft className="size-5" />
          </button>
          <h2 className="text-lg font-bold">Change password</h2>
        </div>
        <section className="rounded-2xl bg-card border border-border p-5">
          <form onSubmit={savePassword} className="space-y-3">
            <div>
              <label className="text-sm font-medium">Current password</label>
              <input type="password" required value={pw.current} onChange={e => setPw(p => ({ ...p, current: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-medium">New password</label>
              <input type="password" required value={pw.next} onChange={e => setPw(p => ({ ...p, next: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-medium">Confirm new password</label>
              <input type="password" required value={pw.confirm} onChange={e => setPw(p => ({ ...p, confirm: e.target.value }))} className={inputCls} />
            </div>
            {pwMsg && <p className={`text-sm ${pwMsg.kind === "ok" ? "text-primary" : "text-destructive"}`}>{pwMsg.text}</p>}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setView("settings")} className="flex-1 rounded-full border border-border py-2.5 font-semibold bg-card">Cancel</button>
              <button type="submit" className="flex-1 rounded-full bg-primary text-primary-foreground px-6 py-2.5 font-semibold">Update password</button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  if (view === "edit") {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <button onClick={() => setView("profile")} aria-label="Go back" className="size-9 grid place-items-center rounded-lg bg-muted text-foreground">
            <ArrowLeft className="size-5" />
          </button>
          <h2 className="text-lg font-bold">Edit profile</h2>
        </div>

        <section className="rounded-2xl bg-card border border-border p-5">
          <div className="relative mx-auto w-fit">
            {acct.avatar ? (
              <ImageWithFallback src={localImageSource(acct.avatar)} alt={`${acct.name} profile photo`} className="size-20 rounded-full object-cover" fallback={<span className="grid size-20 place-items-center rounded-full bg-primary/10 text-2xl font-bold text-primary">{acct.name.slice(0, 1)}</span>} />
            ) : (
              <div className="size-20 rounded-full bg-primary text-primary-foreground grid place-items-center font-bold text-3xl">
                {acct.name.charAt(0)}
              </div>
            )}
            <label className="absolute -bottom-1 -right-1 size-8 grid place-items-center rounded-full bg-primary text-primary-foreground cursor-pointer border-2 border-card">
              <Camera className="size-4" />
              <input type="file" accept="image/*" className="sr-only" onChange={onAvatar} />
              <span className="sr-only">Upload profile photo</span>
            </label>
          </div>
          <p className="mt-3 text-center text-sm text-muted-foreground">Tap the camera to change your photo</p>
        </section>

        <section className="rounded-2xl bg-card border border-border p-5">
          <form onSubmit={saveProfile} className="space-y-3">
            <div>
              <label className="text-sm font-medium">Full name</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-medium">Username</label>
              <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} required className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-medium">Phone</label>
              <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="+254…" className={inputCls} />
            </div>
            <div>
              <label className="text-sm font-medium">Email</label>
              <input value={acct.email} disabled className={`${inputCls} opacity-60`} />
            </div>
            {msg && <p className={`text-sm ${msg.kind === "ok" ? "text-primary" : "text-destructive"}`}>{msg.text}</p>}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setView("profile")} className="flex-1 rounded-full border border-border py-2.5 font-semibold bg-card">Cancel</button>
              <button type="submit" className="flex-1 rounded-full bg-primary text-primary-foreground px-6 py-2.5 font-semibold">Save changes</button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Profile header */}
      <section className="rounded-2xl bg-card border border-border p-5">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            {acct.avatar ? (
              <ImageWithFallback src={localImageSource(acct.avatar)} alt={`${acct.name} profile photo`} className="size-16 rounded-full object-cover" fallback={<span className="grid size-16 place-items-center rounded-full bg-primary/10 text-xl font-bold text-primary">{acct.name.slice(0, 1)}</span>} />
            ) : (
              <div className="size-16 rounded-full bg-primary text-primary-foreground grid place-items-center font-bold text-2xl">
                {acct.name.charAt(0)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate">{acct.name}</p>
            <p className="text-sm text-muted-foreground truncate">@{acct.username}</p>
            <p className="text-xs text-muted-foreground truncate">{acct.email}</p>
          </div>
          <button onClick={() => setView("edit")} aria-label="Edit profile" className="shrink-0 size-10 grid place-items-center rounded-lg bg-primary text-primary-foreground">
            <Pencil className="size-4" />
          </button>
        </div>
      </section>

      <section className="rounded-2xl bg-card border border-border p-5">
        <h2 className="font-bold text-lg">Financial summary</h2>
        <MembershipBadge email={email} onClick={() => setView("membership")} />
        <div className="mt-3 grid grid-cols-2 gap-3">
          {financialSummary.map(({ label, amount }) => (
            <div key={label} className="rounded-xl bg-muted/60 p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-bold tabular-nums">USD {amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <span>Account status: <strong className="capitalize text-foreground">{acct.status ?? "active"}</strong></span>
          <span>Verification: <strong className="capitalize text-foreground">{kyc.status.replace("_", " ")}</strong></span>
        </div>
      </section>

      {/* Referral */}
      <section className="rounded-2xl bg-card border border-border p-5">
        <h2 className="font-bold text-lg inline-flex items-center gap-2"><Gift className="size-4 text-primary" /> Your referral code</h2>
        <p className="mt-1 text-sm text-muted-foreground">Share this code — friends enter it when they register.</p>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex-1 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-center text-xl font-extrabold tracking-[0.3em]">
            {acct.referralCode}
          </div>
          <button onClick={copyCode} aria-label="Copy referral code" className="size-11 grid place-items-center rounded-lg bg-muted">
            <Copy className="size-4" />
          </button>
          <button onClick={shareLinkOut} aria-label="Share referral link" className="size-11 grid place-items-center rounded-lg bg-primary text-primary-foreground">
            <Share2 className="size-4" />
          </button>
        </div>
        {copied && <p className="mt-2 text-xs text-primary font-medium">Copied to clipboard.</p>}
        <p className="mt-3 text-sm text-muted-foreground">
          Referred friends: <span className="font-semibold text-foreground">{referrals.length}</span>
        </p>
      </section>

      {/* Settings */}
      <section className="rounded-2xl bg-card border border-border overflow-hidden">
        <button onClick={() => setView("settings")} className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/40">
          <Settings className="size-5 text-primary shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block font-semibold">Settings</span>
            <span className="block text-xs text-muted-foreground">KYC, sign-in &amp; security, password and preferences</span>
          </span>
          {kyc.required && kyc.status !== "approved" && <KycStatusBadge status={kyc.status} />}
          <ChevronRight className="size-4 text-muted-foreground shrink-0" />
        </button>
      </section>

      <button onClick={onSignOut} className="w-full rounded-full border border-border py-3 font-semibold inline-flex items-center justify-center gap-2 bg-card">
        <LogOut className="size-4" /> Sign out
      </button>
    </div>
  );
}

function SettingToggle({ icon, title, desc, on, onChange }: { icon: React.ReactNode; title: string; desc: string; on: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{desc}</span>
      </span>
      <button
        type="button" role="switch" aria-checked={on} aria-label={title} onClick={onChange}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-primary" : "bg-muted-foreground/30"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-background shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
