import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, SlidersHorizontal, Wallet, Server, LifeBuoy, MessagesSquare, Package, Crown } from "lucide-react";
import { adminActions } from "@/lib/admin-store";

export const Route = createFileRoute("/admin/settings/")({
  head: () => ({ meta: [
    {"title": "Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: SettingsIndex,
});

const SECTIONS = [
  { to: "/admin/settings/membership", title: "Membership Plans", desc: "Plan names, daily returns, benefits and comparison content.", icon: Crown },
  { to: "/admin/settings/products", title: "Investment Products", desc: "Forex, crypto, commodities, stocks, agriculture and real estate.", icon: Package },
  { to: "/admin/settings/general", title: "General", desc: "Platform name and identity.", icon: SlidersHorizontal },
  { to: "/admin/settings/wallets", title: "Payout Wallets", desc: "USDT, BTC and ETH deposit/payout addresses.", icon: Wallet },
  { to: "/admin/settings/support", title: "Support", desc: "Support email, Telegram and WhatsApp channels.", icon: LifeBuoy },
  { to: "/admin/settings/live-chat", title: "Live Chat Widget", desc: "Widget visibility, agent name, messages and working hours.", icon: MessagesSquare },
  { to: "/admin/settings/financial", title: "Financial Limits & Fees", desc: "Deposit and withdrawal minimums, trading and withdrawal fees.", icon: Wallet },
  { to: "/admin/settings/system", title: "System", desc: "Maintenance mode and registrations.", icon: Server },
] as const;


function SettingsIndex() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold">Platform Settings</h1>
        <p className="text-muted-foreground text-sm">Tune global parameters that affect every user.</p>
      </div>

      <div className="rounded-xl bg-card border border-border divide-y divide-border overflow-hidden">
        {SECTIONS.map(s => (
          <Link key={s.to} to={s.to} className="flex items-center gap-3 p-5 hover:bg-muted/40 transition-colors">
            <s.icon className="size-5 text-primary shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{s.title}</div>
              <div className="text-xs text-muted-foreground">{s.desc}</div>
            </div>
            <ChevronRight className="size-4 text-muted-foreground shrink-0" />
          </Link>
        ))}
      </div>

      <button type="button" onClick={() => { if (confirm("Reset all platform data?")) { adminActions.reset(); location.reload(); } }}
        className="text-sm text-muted-foreground hover:text-destructive">Reset platform data</button>
    </div>
  );
}
