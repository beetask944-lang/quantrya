import { LanguageSelector } from "@/components/LanguageSelector";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { getSession, logout, type Session } from "@/lib/demo-auth";
import {
  LayoutDashboard, Users, ShieldCheck, Wallet, LineChart, Settings, Activity,
  MessagesSquare, LogOut, Menu, X, Users2, ScanFace, Bell, Bot, Landmark,
} from "lucide-react";
import { clearAdminUnreadChatCount, useAdminUnreadChatCount } from "@/lib/admin-chat-unread";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [
    {"title": "Admin \u2014 Quantyra trading"},
    {"name": "description", "content": "Admin for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Admin \u2014 Quantyra trading"},
    {"property": "og:description", "content": "Admin for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: AdminLayout,
});

const nav: { to: string; label: string; icon: typeof LayoutDashboard; exact?: boolean }[] = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/admin/users", label: "User Management", icon: Users },
  { to: "/admin/admins", label: "Admin Management", icon: ShieldCheck },
  { to: "/admin/kyc", label: "KYC Verification", icon: ScanFace },
  { to: "/admin/payments", label: "Payments", icon: Wallet },
  { to: "/admin/loans", label: "Loan Applications", icon: Landmark },
  { to: "/admin/trades", label: "Trades", icon: LineChart },
  { to: "/admin/ai-bot", label: "AI Bot Trader", icon: Bot },
  { to: "/admin/community", label: "Community Feed", icon: Users2 },
  { to: "/admin/notifications", label: "Notifications", icon: Bell },
  { to: "/admin/live-chat", label: "Live Chat", icon: MessagesSquare },
  { to: "/admin/settings", label: "Settings", icon: Settings },
];

function AdminLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname });
  const isLogin = pathname === "/admin/login";
  const shellTone = pathname === "/admin"
    ? "admin-shell-overview"
    : pathname.startsWith("/admin/users")
      ? "admin-shell-users"
      : "admin-shell-default";
  const [session, setSession] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const unreadChatCount = useAdminUnreadChatCount(!isLogin);

  useEffect(() => {
    if (isLogin) return;
    const s = getSession();
    if (!s || s.role !== "admin") { navigate({ to: "/login", replace: true }); return; }
    setSession(s);
  }, [navigate, isLogin]);

  if (isLogin) return <Outlet />;
  if (!session) return null;

  function signOut() { clearAdminUnreadChatCount(); logout(); setSession(null); navigate({ to: "/login", replace: true }); }

  return (
    <div className={`admin-shell ${shellTone} min-h-screen flex bg-muted/30`}>
      {/* Sidebar */}
      <aside className={`admin-sidebar fixed lg:static inset-y-0 left-0 z-40 w-64 shrink-0 max-w-[calc(100%-2rem)] border-r flex flex-col transition-transform ${open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}>
        <div className="h-16 flex items-center justify-between px-4 border-b border-border">
          <Logo className="admin-sidebar-brand min-w-0" />
          <Button variant="ghost" size="icon" className="lg:hidden shrink-0" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></Button>
        </div>
        <div className="admin-sidebar-profile px-4 py-3 border-b border-border">
          <div className="text-[10px] font-semibold text-primary bg-primary/10 inline-flex px-2 py-0.5 rounded uppercase tracking-wider">Admin Console</div>
          <div className="mt-2 text-sm font-semibold truncate">{session.name}</div>
          <div className="text-xs text-muted-foreground truncate">{session.email}</div>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {nav.map(item => (
            <Link
              key={item.to}
              to={item.to as "/admin"}
              onClick={() => setOpen(false)}
              activeOptions={{ exact: !!item.exact }}
              activeProps={{ className: "admin-nav-link-active" }}
              inactiveProps={{ className: "admin-nav-link-inactive" }}
              className="admin-nav-link flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors"
            >
              <item.icon className="size-4" />
              <span className="flex-1">{item.label}</span>
              {item.to === "/admin/live-chat" && unreadChatCount > 0 && (
                <span
                  aria-label={`${unreadChatCount} unread live chat message${unreadChatCount === 1 ? "" : "s"}`}
                  className="grid min-w-5 h-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
                >
                  {unreadChatCount > 9 ? "9+" : unreadChatCount}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <button onClick={signOut} className="admin-signout m-3 inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium">
          <LogOut className="size-4" /> Sign out
        </button>
      </aside>

      {open && <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setOpen(false)} />}

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="admin-topbar h-14 sm:h-16 border-b border-border grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 sm:px-4 lg:px-8 lg:flex lg:justify-between sticky top-0 z-20">
          <Button variant="ghost" size="icon" className="lg:hidden shrink-0" onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="size-5" /></Button>
          <div className="min-w-0 truncate text-sm sm:text-base font-semibold">{nav.find(n => n.exact ? pathname === n.to : pathname.startsWith(n.to))?.label ?? "Admin"}</div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <span className="admin-online-pill hidden sm:inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium">
              <Activity className="size-3.5" /> Admin session active
            </span>
            <span className="text-xs text-muted-foreground hidden lg:block">{new Date().toLocaleString()}</span>
            <LanguageSelector compact />
          </div>
        </header>
        <main className="admin-content min-w-0 flex-1 p-3 sm:p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
