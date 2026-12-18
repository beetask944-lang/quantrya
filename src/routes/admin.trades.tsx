import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  adminActions,
  useAdminStore,
  SEGMENTS,
  type SegmentId,
  type Trade,
  type TradeOutcomeTiming,
  type UserAccount,
} from "@/lib/admin-store";
import { isRealUserEmail, listAllAccounts, type Account } from "@/lib/demo-auth";

import { InvestmentPlans } from "@/components/InvestmentPlans";
import { DeleteTradeButton } from "@/components/DeleteTradeButton";
import { AdminTradeSection } from "@/components/AdminTradeSection";
import { Button } from "@/components/ui/button";
import { centralCustomerTrade } from "@/lib/trade-sync";
import {
  Activity,
  ArrowLeft,
  Clock3,
  Download,
  Plus,
  Search,
  Settings2,
  TrendingUp,
  Wallet,
} from "lucide-react";

export const Route = createFileRoute("/admin/trades")({
  head: () => ({
    meta: [
      { title: "Trades \u2014 Quantyra Admin" },
      { name: "description", content: "Trades for the Quantyra Trading platform." },
      { property: "og:title", content: "Trades \u2014 Quantyra Admin" },
      { property: "og:description", content: "Trades for the Quantyra Trading platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TradesPage,
});

function TradesPage() {
  const { trades: allTrades, trading, users } = useAdminStore();
  const [tab, setTab] = useState<"all" | Trade["status"]>("all");
  const [query, setQuery] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stab, setStab] = useState<"outcome" | "segments" | "bot" | "new">("outcome");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [outcomeTiming, setOutcomeTiming] = useState<TradeOutcomeTiming>("now");
  const [newTradeTiming, setNewTradeTiming] = useState<TradeOutcomeTiming>("now");
  const [selectedTrader, setSelectedTrader] = useState<{ email?: string; name: string } | null>(
    null,
  );
  const [form, setForm] = useState({
    user: "",
    symbol: "",
    segment: "forex" as SegmentId,
    side: "BUY" as Trade["side"],
    qty: "",
    price: "",
    pnl: "",
  });

  // Only genuine registered users' trades appear here. Demo/seed and generated
  // trades stay out of Trade Management (they surface in the community feed).
  const trades = useMemo(() => {
    const realNames = new Set(
      listAllAccounts()
        .filter((a) => a.role === "user")
        .map((a) => a.name.toLowerCase().trim()),
    );
    return allTrades.filter(
      (t) =>
        centralCustomerTrade(t) ||
        isRealUserEmail(t.email) ||
        realNames.has(t.user.toLowerCase().trim()),
    );
  }, [allTrades]);

  const filtered = trades.filter((t) => {
    const matchesTab = tab === "all" || t.status === tab;
    const needle = query.trim().toLowerCase();
    const matchesSearch =
      !needle ||
      [String(t.id), t.user, t.email, t.symbol, t.segment, t.status].some((value) =>
        value?.toLowerCase().includes(needle),
      );
    return matchesTab && matchesSearch;
  });
  const pendingCount = trades.filter((t) => t.status === "pending").length;
  const openTrades = trades.filter((t) => t.status === "open");
  const activeTraderCount = new Set(
    openTrades.map((t) => t.email?.toLowerCase() || t.user.toLowerCase()),
  ).size;

  function createTrade(e: React.FormEvent) {
    e.preventDefault();
    if (!form.user.trim() || !form.symbol.trim()) return;
    const acc = listAllAccounts().find(
      (a) => a.name.toLowerCase().trim() === form.user.trim().toLowerCase(),
    );
    const pnl = Number(form.pnl) || 0;
    const hasPnl = form.pnl.trim() !== "" && Number.isFinite(Number(form.pnl));
    const scheduled = hasPnl && newTradeTiming === "close";
    adminActions.addTrade({
      user: form.user.trim(),
      ...(acc ? { email: acc.email } : {}),
      symbol: form.symbol.trim().toUpperCase(),
      segment: form.segment,
      source: "manual",
      side: form.side,
      qty: Number(form.qty) || 0,
      price: Number(form.price) || 0,
      pnl: scheduled ? 0 : pnl,
      ...(hasPnl
        ? scheduled
          ? { pendingProfitOverride: pnl, profitOverride: null }
          : { profitOverride: pnl }
        : {}),
      status: "open",
    });
    setForm({
      user: "",
      symbol: "",
      segment: form.segment,
      side: "BUY",
      qty: "",
      price: "",
      pnl: "",
    });
    setNewTradeTiming("now");
  }

  const openExposure = openTrades.reduce((s, t) => s + t.qty * t.price, 0);
  const totalPnl = trades.reduce((s, t) => s + t.pnl, 0);

  if (selectedTrader) {
    const traderTrades = trades.filter((t) =>
      selectedTrader.email
        ? t.email?.toLowerCase() === selectedTrader.email.toLowerCase()
        : t.user.toLowerCase() === selectedTrader.name.toLowerCase(),
    );
    const account = listAllAccounts().find((a) =>
      selectedTrader.email
        ? a.email.toLowerCase() === selectedTrader.email?.toLowerCase()
        : a.name.toLowerCase() === selectedTrader.name.toLowerCase(),
    );
    const userRecord = users.find((user) =>
      selectedTrader.email
        ? user.email.toLowerCase() === selectedTrader.email?.toLowerCase()
        : user.name.toLowerCase() === selectedTrader.name.toLowerCase(),
    );

    return (
      <TraderDetailPage
        trader={selectedTrader}
        account={account}
        userRecord={userRecord}
        trades={traderTrades}
        onBack={() => setSelectedTrader(null)}
        onOpenTrade={() => {
          setForm((current) => ({ ...current, user: selectedTrader.name }));
          setStab("new");
          setSettingsOpen(true);
          setSelectedTrader(null);
        }}
      />
    );
  }

  return (
    <div className="admin-trades-page space-y-5 max-w-7xl">
      <div className="admin-page-heading admin-trades-heading">
        <div>
          <div className="admin-overview-eyebrow">Quantyra / Markets</div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">Trade management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor live positions, review approvals, and manage account trades.
          </p>
        </div>
        <div className="admin-trades-heading-actions">
          <Button
            variant="outline"
            onClick={() => setSettingsOpen((o) => !o)}
            className="h-10 gap-2"
          >
            <Settings2 className="size-4" /> {settingsOpen ? "Close settings" : "Trading settings"}
          </Button>
          <Button
            onClick={() => {
              setStab("new");
              setSettingsOpen(true);
            }}
            className="h-10 gap-2"
          >
            <Plus className="size-4" /> New admin trade
          </Button>
        </div>
      </div>

      <div className="admin-page-stats">
        <TradeStat
          label="Active trades"
          value={openTrades.length.toString()}
          detail={`Across ${activeTraderCount} active ${activeTraderCount === 1 ? "user" : "users"}`}
          tone="blue"
          icon={<Activity className="size-4" />}
        />
        <TradeStat
          label="Net platform P&L"
          value={`${totalPnl >= 0 ? "+" : "−"}$${Math.abs(totalPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Recorded across platform trades"
          tone={totalPnl >= 0 ? "green" : "coral"}
          icon={<TrendingUp className="size-4" />}
        />
        <TradeStat
          label="Open exposure"
          value={`$${openExposure.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Open quantity × entry price"
          tone="slate"
          icon={<Wallet className="size-4" />}
        />
        <TradeStat
          label="Pending approvals"
          value={pendingCount.toString()}
          detail="Trades awaiting review"
          tone="amber"
          icon={<Clock3 className="size-4" />}
        />
      </div>

      {settingsOpen && (
        <section className="admin-page-panel admin-trading-settings">
          <div>
            <h2 className="font-semibold">Trading settings</h2>
            <p className="text-xs text-muted-foreground">
              Global outcomes, per-market controls, the AI bot trader and new trades.
            </p>
          </div>

          <div className="admin-filters flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm w-fit">
            {(
              [
                ["outcome", "Global"],
                ["segments", "Markets"],
                ["bot", "AI Bot Trader"],
                ["new", "New Trade"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setStab(id)}
                className={`px-3 py-1.5 rounded-md font-medium ${stab === id ? "bg-background shadow" : "text-muted-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {stab === "outcome" && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="Outcome mode">
                  <select
                    value={trading.outcomeMode}
                    onChange={(e) =>
                      adminActions.saveTrading({
                        outcomeMode: e.target.value as typeof trading.outcomeMode,
                      })
                    }
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="manual">Manual</option>
                    <option value="profit">All trades profit</option>
                    <option value="loss">All trades loss</option>
                  </select>
                </Field>
                <Field label="Profit %">
                  <input
                    type="number"
                    step="0.1"
                    value={trading.profitPct}
                    onChange={(e) =>
                      adminActions.saveTrading({ profitPct: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Loss %">
                  <input
                    type="number"
                    step="0.1"
                    value={trading.lossPct}
                    onChange={(e) => adminActions.saveTrading({ lossPct: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
              </div>

              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2">
                  Markets this global outcome applies to{" "}
                  {trading.globalSegments.length === 0 && (
                    <span>(none selected = all markets)</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {SEGMENTS.map((seg) => {
                    const on = trading.globalSegments.includes(seg.id);
                    return (
                      <button
                        key={seg.id}
                        type="button"
                        onClick={() =>
                          adminActions.saveTrading({
                            globalSegments: on
                              ? trading.globalSegments.filter((x) => x !== seg.id)
                              : [...trading.globalSegments, seg.id],
                          })
                        }
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${on ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}
                      >
                        {seg.label}
                      </button>
                    );
                  })}
                  {trading.globalSegments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => adminActions.saveTrading({ globalSegments: [] })}
                      className="rounded-full px-3 py-1.5 text-xs font-semibold border border-border text-muted-foreground"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4 items-end">
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={trading.timeframeEnabled}
                    onChange={(e) =>
                      adminActions.saveTrading({ timeframeEnabled: e.target.checked })
                    }
                  />
                  Limit to a time frame
                </label>
                <Field label="From">
                  <input
                    type="datetime-local"
                    disabled={!trading.timeframeEnabled}
                    value={trading.timeframeFrom}
                    onChange={(e) => adminActions.saveTrading({ timeframeFrom: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-50"
                  />
                </Field>
                <Field label="To">
                  <input
                    type="datetime-local"
                    disabled={!trading.timeframeEnabled}
                    value={trading.timeframeTo}
                    onChange={(e) => adminActions.saveTrading({ timeframeTo: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm disabled:opacity-50"
                  />
                </Field>
              </div>

              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trading.autoApplyToNewTrades}
                    onChange={(e) =>
                      adminActions.saveTrading({ autoApplyToNewTrades: e.target.checked })
                    }
                  />
                  Auto-apply outcome to new trades
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trading.tradingEnabled}
                    onChange={(e) => adminActions.saveTrading({ tradingEnabled: e.target.checked })}
                  />
                  Trading enabled
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={onlyOpen}
                    onChange={(e) => setOnlyOpen(e.target.checked)}
                  />
                  Apply to open trades only
                </label>
              </div>

              <Field label="Apply outcome timing">
                <select
                  value={outcomeTiming}
                  onChange={(event) => setOutcomeTiming(event.target.value as TradeOutcomeTiming)}
                  className="w-full max-w-xs rounded-md border border-border bg-background px-3 py-2 text-sm"
                >
                  <option value="now">Immediately</option>
                  <option value="close">When the trade closes</option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  {outcomeTiming === "close"
                    ? "The selected profit or loss is held until each trade closes."
                    : "The selected profit or loss is reflected in open trades now."}
                </p>
              </Field>

              <div className="flex flex-wrap gap-2 pt-1 border-t border-border">
                <button
                  onClick={() =>
                    adminActions.applyOutcomeToAll({ onlyOpen, timing: outcomeTiming })
                  }
                  className="mt-3 rounded-md bg-primary text-primary-foreground px-3 py-2 text-xs font-semibold"
                >
                  Apply P&L to all trades
                </button>
                <button
                  onClick={() => adminActions.setAllTradesStatus("closed", { onlyOpen })}
                  className="mt-3 rounded-md border border-border px-3 py-2 text-xs font-semibold"
                >
                  Close all trades
                </button>
                <button
                  onClick={() => adminActions.setAllTradesStatus("cancelled", { onlyOpen })}
                  className="mt-3 rounded-md border border-border px-3 py-2 text-xs font-semibold"
                >
                  Cancel all trades
                </button>
              </div>
            </div>
          )}

          {stab === "segments" && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Each market is configured on its own. A market on “Manual” follows the global
                settings.
              </p>
              {SEGMENTS.map((seg) => {
                const s = trading.segments[seg.id];
                return (
                  <div key={seg.id} className="rounded-lg border border-border p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-semibold text-sm">{seg.label}</div>
                      <label className="inline-flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={s.enabled}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { enabled: e.target.checked })
                          }
                        />
                        Enabled
                      </label>
                    </div>
                    <div className="grid sm:grid-cols-4 gap-3">
                      <Field label="Outcome">
                        <select
                          value={s.outcomeMode}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, {
                              outcomeMode: e.target.value as typeof s.outcomeMode,
                            })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        >
                          <option value="manual">Manual</option>
                          <option value="profit">Profit</option>
                          <option value="loss">Loss</option>
                        </select>
                      </Field>
                      <Field label="Profit %">
                        <input
                          type="number"
                          step="0.1"
                          value={s.profitPct}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { profitPct: Number(e.target.value) })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        />
                      </Field>
                      <Field label="Loss %">
                        <input
                          type="number"
                          step="0.1"
                          value={s.lossPct}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { lossPct: Number(e.target.value) })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        />
                      </Field>
                      <Field label="Minimum (USD)">
                        <input
                          type="number"
                          step="1"
                          value={s.minAmount}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { minAmount: Number(e.target.value) })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        />
                      </Field>
                      <Field label="Time frame from">
                        <input
                          type="datetime-local"
                          value={s.fromAt ?? ""}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { fromAt: e.target.value })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        />
                      </Field>
                      <Field label="Time frame to">
                        <input
                          type="datetime-local"
                          value={s.toAt ?? ""}
                          onChange={(e) =>
                            adminActions.saveSegment(seg.id, { toAt: e.target.value })
                          }
                          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        />
                      </Field>
                    </div>
                    <button
                      onClick={() =>
                        adminActions.applyOutcomeToAll({
                          onlyOpen,
                          segment: seg.id,
                          timing: outcomeTiming,
                        })
                      }
                      className="rounded-md border border-border px-3 py-2 text-xs font-semibold"
                    >
                      Apply to {seg.label} trades
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {stab === "bot" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={trading.aiBot.enabled}
                    onChange={(e) => adminActions.saveAiBot({ enabled: e.target.checked })}
                  />
                  AI bot trader enabled (auto trade)
                </label>
              </div>
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="Bot name">
                  <input
                    value={trading.aiBot.name}
                    onChange={(e) => adminActions.saveAiBot({ name: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Strategy">
                  <select
                    value={trading.aiBot.strategy}
                    onChange={(e) =>
                      adminActions.saveAiBot({
                        strategy: e.target.value as typeof trading.aiBot.strategy,
                      })
                    }
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="conservative">Conservative</option>
                    <option value="balanced">Balanced</option>
                    <option value="aggressive">Aggressive</option>
                  </select>
                </Field>
                <Field label="Trades per day">
                  <input
                    type="number"
                    value={trading.aiBot.tradesPerDay}
                    onChange={(e) =>
                      adminActions.saveAiBot({ tradesPerDay: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Target win rate %">
                  <input
                    type="number"
                    value={trading.aiBot.winRatePct}
                    onChange={(e) => adminActions.saveAiBot({ winRatePct: Number(e.target.value) })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Max trade amount (USD)">
                  <input
                    type="number"
                    value={trading.aiBot.maxTradeAmount}
                    onChange={(e) =>
                      adminActions.saveAiBot({ maxTradeAmount: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
              </div>
              <div>
                <div className="text-xs font-medium text-muted-foreground mb-2">
                  Markets the bot may auto trade
                </div>
                <div className="flex flex-wrap gap-2">
                  {SEGMENTS.map((seg) => {
                    const on = trading.aiBot.segments.includes(seg.id);
                    return (
                      <button
                        key={seg.id}
                        onClick={() => adminActions.toggleAiBotSegment(seg.id)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold border ${on ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}
                      >
                        {seg.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {stab === "new" && (
            <form onSubmit={createTrade} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="User">
                  <input
                    list="admin-trade-users"
                    value={form.user}
                    onChange={(e) => setForm({ ...form, user: e.target.value })}
                    placeholder="User name"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                  <datalist id="admin-trade-users">
                    {users.map((u) => (
                      <option key={u.id} value={u.name} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Market">
                  <select
                    value={form.segment}
                    onChange={(e) => setForm({ ...form, segment: e.target.value as SegmentId })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    {SEGMENTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Symbol">
                  <input
                    value={form.symbol}
                    onChange={(e) => setForm({ ...form, symbol: e.target.value })}
                    placeholder="BTCUSD"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Side">
                  <select
                    value={form.side}
                    onChange={(e) => setForm({ ...form, side: e.target.value as Trade["side"] })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="BUY">BUY</option>
                    <option value="SELL">SELL</option>
                  </select>
                </Field>
                <Field label="Quantity">
                  <input
                    type="number"
                    step="any"
                    value={form.qty}
                    onChange={(e) => setForm({ ...form, qty: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Price (USD)">
                  <input
                    type="number"
                    step="any"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="P&L (USD)">
                  <input
                    type="number"
                    step="any"
                    value={form.pnl}
                    onChange={(e) => setForm({ ...form, pnl: e.target.value })}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </Field>
                <Field label="Apply outcome timing">
                  <select
                    value={newTradeTiming}
                    onChange={(e) => setNewTradeTiming(e.target.value as TradeOutcomeTiming)}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  >
                    <option value="now">Immediately</option>
                    <option value="close">When the trade closes</option>
                  </select>
                </Field>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-md bg-primary text-primary-foreground px-4 py-2 text-sm font-semibold"
                >
                  Create trade
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-md border border-border px-4 py-2 text-sm font-semibold"
                >
                  Close
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="admin-trade-ledger admin-page-panel">
        <div className="admin-page-panel-heading admin-trade-ledger-heading">
          <div>
            <h2>Active &amp; recent trades</h2>
            <p>Review and update user orders and positions.</p>
          </div>
          <label className="admin-page-search">
            <Search className="size-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order ID, trader, or asset"
            />
          </label>
        </div>
        <div className="admin-page-filter-row" role="tablist" aria-label="Trade status">
          {(
            [
              ["all", "All trades", trades.length],
              ["open", "Open", openTrades.length],
              ["closed", "Closed", trades.filter((t) => t.status === "closed").length],
              ["pending", "Pending", pendingCount],
              ["cancelled", "Cancelled", trades.filter((t) => t.status === "cancelled").length],
            ] as const
          ).map(([status, label, count]) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={tab === status}
              onClick={() => setTab(status)}
              className={`admin-page-filter ${tab === status ? "is-active" : ""}`}
            >
              {label}
              <span>{count}</span>
            </button>
          ))}
        </div>
        <div className="admin-table-wrap admin-trade-table-wrap">
          <table className="admin-table admin-trade-table w-full text-sm">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Trader</th>
                <th>Asset</th>
                <th>Direction</th>
                <th>Quantity</th>
                <th>Entry price</th>
                <th>Trade value</th>
                <th>P&amp;L</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((t) => (
                <tr key={`${t.email}:${t.id}`}>
                  <td data-label="Order ID" className="font-mono text-xs font-semibold">
                    #TRD-{t.id}
                  </td>
                  <td data-label="Trader">
                    <button
                      type="button"
                      className="admin-trade-user-link"
                      onClick={() => {
                        const account = listAllAccounts().find(
                          (a) =>
                            a.email.toLowerCase() === t.email?.toLowerCase() ||
                            a.name.toLowerCase() === t.user.toLowerCase(),
                        );
                        setSelectedTrader({ email: t.email ?? account?.email, name: t.user });
                      }}
                    >
                      <span className="admin-trade-avatar">
                        {t.user
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase())
                          .join("")}
                      </span>
                      <span>
                        <strong>{t.user}</strong>
                        <small>{t.email ?? "View trader activity"}</small>
                      </span>
                    </button>
                  </td>
                  <td data-label="Asset">
                    <strong>{t.symbol}</strong>
                    {t.segment && <small className="admin-trade-segment">{t.segment}</small>}
                    {t.source === "ai-bot" && <small className="admin-trade-ai">AI</small>}
                  </td>
                  <td data-label="Direction">
                    <span className={`admin-trade-direction is-${t.side.toLowerCase()}`}>
                      {t.side}
                    </span>
                  </td>
                  <td data-label="Quantity" className="tabular-nums">
                    {t.qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}
                  </td>
                  <td data-label="Entry price" className="tabular-nums">
                    ${t.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                  </td>
                  <td data-label="Trade value" className="tabular-nums">
                    $
                    {(t.qty * t.price).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td data-label="P&L">
                    <TradePnlInput trade={t} />
                  </td>
                  <td data-label="Status">
                    <span className={`admin-trade-status is-${t.status}`}>{t.status}</span>
                  </td>
                  <td data-label="Actions">
                    {t.status === "pending" ? (
                      <div className="admin-trade-actions">
                        <Button
                          size="sm"
                          onClick={() => adminActions.approveTrade(t.id, t.email ?? "")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => adminActions.rejectTrade(t.id, t.email ?? "")}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : t.status === "open" ? (
                      <div className="admin-trade-actions">
                        <Button
                          size="sm"
                          onClick={() => adminActions.closeTrade(t.id, t.email ?? "")}
                        >
                          Close
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => adminActions.cancelTrade(t.id, t.email ?? "")}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                    <DeleteTradeButton id={t.id} email={t.email ?? ""} symbol={t.symbol} />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="admin-table-empty">
                    No trades match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="admin-trades-footer">
          Showing {filtered.length} of {trades.length} trades
        </div>
      </section>

      <AdminTradeSection title="Investment plans & closure requests">
        <InvestmentPlans admin hideHeading />
      </AdminTradeSection>
    </div>
  );
}

function TradeStat({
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

function TraderDetailPage({
  trader,
  account,
  userRecord,
  trades,
  onBack,
  onOpenTrade,
}: {
  trader: { email?: string; name: string };
  account?: Account;
  userRecord?: UserAccount;
  trades: Trade[];
  onBack: () => void;
  onOpenTrade: () => void;
}) {
  const [tab, setTab] = useState<"all" | "open" | "closed" | "pending">("open");
  const [query, setQuery] = useState("");
  const openTrades = trades.filter((trade) => trade.status === "open");
  const closedTrades = trades.filter((trade) => trade.status === "closed");
  const pendingTrades = trades.filter((trade) => trade.status === "pending");
  const closedHistory = trades.filter(
    (trade) => trade.status !== "open" && trade.status !== "pending",
  );
  const activeExposure = openTrades.reduce((sum, trade) => sum + trade.qty * trade.price, 0);
  const openPnl = openTrades.reduce((sum, trade) => sum + trade.pnl, 0);
  const realizedPnl = closedTrades.reduce((sum, trade) => sum + trade.pnl, 0);
  const winRate = closedTrades.length
    ? `${((closedTrades.filter((trade) => trade.pnl > 0).length / closedTrades.length) * 100).toFixed(1)}%`
    : "—";
  const filtered = trades.filter((trade) => {
    const matchesTab =
      tab === "all" ||
      (tab === "open" && trade.status === "open") ||
      (tab === "pending" && trade.status === "pending") ||
      (tab === "closed" && trade.status !== "open" && trade.status !== "pending");
    const needle = query.trim().toLowerCase();
    const matchesSearch =
      !needle ||
      [String(trade.id), trade.symbol, trade.side, trade.status].some((value) =>
        value.toLowerCase().includes(needle),
      );
    return matchesTab && matchesSearch;
  });

  function exportTrades() {
    const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const csv = [
      [
        "Order ID",
        "Trader",
        "Symbol",
        "Direction",
        "Quantity",
        "Entry Price",
        "P&L",
        "Status",
        "Opened",
      ],
      ...trades.map((trade) => [
        trade.id,
        trader.name,
        trade.symbol,
        trade.side,
        trade.qty,
        trade.price,
        trade.pnl,
        trade.status,
        trade.createdAt,
      ]),
    ]
      .map((row) => row.map(escape).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `trades-${(trader.email ?? trader.name).replace(/[^a-z0-9-_]/gi, "-")}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="admin-trade-detail space-y-5 max-w-7xl">
      <div className="admin-trade-breadcrumb">
        <button type="button" onClick={onBack}>
          <ArrowLeft className="size-4" /> Back to trades
        </button>
        <span>Trades</span>
        <span aria-hidden="true">/</span>
        <strong>{trader.name}</strong>
      </div>

      <section className="admin-trader-profile">
        <div className="admin-trader-profile-main">
          <span className="admin-trade-avatar admin-trade-avatar-large">
            {trader.name
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join("")}
          </span>
          <div className="min-w-0">
            <h1>{trader.name}</h1>
            <div className="admin-trader-identity">
              <span>@{account?.username ?? trader.name.toLowerCase().replace(/\s+/g, "_")}</span>
              <span>Real account</span>
              <span
                className={`admin-trade-status is-${account?.status ?? userRecord?.status ?? "active"}`}
              >
                {account?.status ?? userRecord?.status ?? "active"}
              </span>
              {account?.kyc && (
                <span className={`admin-trade-kyc is-${account.kyc.status}`}>
                  KYC: {account.kyc.status}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="admin-trader-profile-actions">
          <Button variant="outline" onClick={exportTrades} className="h-10 gap-2">
            <Download className="size-4" /> Export user trades
          </Button>
          <Button onClick={onOpenTrade} className="h-10 gap-2">
            <Plus className="size-4" /> Open trade for user
          </Button>
        </div>
      </section>

      <div className="admin-page-stats">
        <TradeStat
          label="Trading balance"
          value={
            userRecord
              ? `$${userRecord.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : "—"
          }
          detail={userRecord ? "Account cash balance" : "Balance not available"}
          tone="blue"
          icon={<Wallet className="size-4" />}
        />
        <TradeStat
          label="Active exposure"
          value={`$${activeExposure.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail={`${openTrades.length} open ${openTrades.length === 1 ? "position" : "positions"}`}
          tone="slate"
          icon={<Activity className="size-4" />}
        />
        <TradeStat
          label="Unrealized P&L"
          value={`${openPnl >= 0 ? "+" : "−"}$${Math.abs(openPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          detail="Open trade P&L"
          tone={openPnl >= 0 ? "green" : "coral"}
          icon={<TrendingUp className="size-4" />}
        />
        <TradeStat
          label="Win rate & realized P&L"
          value={winRate}
          detail={`${realizedPnl >= 0 ? "+" : "−"}$${Math.abs(realizedPnl).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} realized`}
          tone="amber"
          icon={<Clock3 className="size-4" />}
        />
      </div>

      <div className="admin-trader-overview-grid">
        <section className="admin-page-panel">
          <div className="admin-page-panel-heading">
            <div>
              <h2>Open positions</h2>
              <p>Current active positions and entry values</p>
            </div>
            <span className="admin-trade-panel-count">{openTrades.length}</span>
          </div>
          <div className="admin-trader-position-list">
            {openTrades.map((trade) => (
              <div key={trade.id} className="admin-trader-position">
                <span className="admin-trader-position-icon">{trade.symbol.slice(0, 1)}</span>
                <div className="min-w-0 flex-1">
                  <strong>{trade.symbol}</strong>
                  <small>
                    {trade.segment ?? "Market"} ·{" "}
                    {trade.qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}{" "}
                    {trade.side.toLowerCase()}
                  </small>
                </div>
                <div className="text-right">
                  <strong>
                    $
                    {(trade.qty * trade.price).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                  <small>
                    Entry ${trade.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                  </small>
                </div>
                <span
                  className={`admin-trader-position-pnl ${trade.pnl >= 0 ? "is-positive" : "is-negative"}`}
                >
                  {trade.pnl >= 0 ? "+" : "−"}${Math.abs(trade.pnl).toFixed(2)}
                </span>
              </div>
            ))}
            {openTrades.length === 0 && (
              <div className="admin-user-empty">No open positions for this trader.</div>
            )}
          </div>
        </section>

        <section className="admin-page-panel admin-trader-account-summary">
          <div className="admin-page-panel-heading">
            <div>
              <h2>Account activity</h2>
              <p>Trade totals and recent performance</p>
            </div>
            <Activity className="size-4 text-primary" />
          </div>
          <div className="admin-trader-summary-row">
            <span>Open positions</span>
            <strong>{openTrades.length}</strong>
          </div>
          <div className="admin-trader-summary-row">
            <span>Pending orders</span>
            <strong>{pendingTrades.length}</strong>
          </div>
          <div className="admin-trader-summary-row">
            <span>Closed trades</span>
            <strong>{closedTrades.length}</strong>
          </div>
          <div className="admin-trader-summary-row">
            <span>Open exposure</span>
            <strong>
              $
              {activeExposure.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </strong>
          </div>
          <div className="admin-trader-summary-row">
            <span>Registration location</span>
            <strong>{account?.registrationLocation?.city ?? "Unavailable"}</strong>
          </div>
        </section>
      </div>

      <section className="admin-page-panel admin-trader-ledger">
        <div className="admin-page-panel-heading admin-trader-ledger-heading">
          <div>
            <h2>{trader.name}'s trade ledger</h2>
            <p>Manage current positions and review completed trades.</p>
          </div>
          <label className="admin-page-search">
            <Search className="size-4" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search order ID or asset"
            />
          </label>
        </div>
        <div className="admin-page-filter-row" role="tablist" aria-label="Trader trade history">
          {(
            [
              ["open", "Open positions", openTrades.length],
              ["closed", "Closed history", closedHistory.length],
              ["pending", "Pending orders", pendingTrades.length],
              ["all", "All trades", trades.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`admin-page-filter ${tab === key ? "is-active" : ""}`}
            >
              {label}
              <span>{count}</span>
            </button>
          ))}
        </div>
        <div className="admin-table-wrap admin-trade-table-wrap">
          <table className="admin-table admin-trade-table w-full text-sm">
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Asset</th>
                <th>Side</th>
                <th>Quantity</th>
                <th>Entry price</th>
                <th>P&amp;L</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((trade) => (
                <tr key={`${trade.email}:${trade.id}`}>
                  <td data-label="Order ID" className="font-mono text-xs font-semibold">
                    #TRD-{trade.id}
                  </td>
                  <td data-label="Asset">
                    <strong>{trade.symbol}</strong>
                    {trade.segment && (
                      <small className="admin-trade-segment">{trade.segment}</small>
                    )}
                  </td>
                  <td data-label="Side">
                    <span className={`admin-trade-direction is-${trade.side.toLowerCase()}`}>
                      {trade.side}
                    </span>
                  </td>
                  <td data-label="Quantity" className="tabular-nums">
                    {trade.qty.toLocaleString(undefined, { maximumFractionDigits: 8 })}
                  </td>
                  <td data-label="Entry price" className="tabular-nums">
                    ${trade.price.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                  </td>
                  <td data-label="P&L">
                    <TradePnlInput trade={trade} />
                  </td>
                  <td data-label="Status">
                    <span className={`admin-trade-status is-${trade.status}`}>{trade.status}</span>
                  </td>
                  <td data-label="Actions">
                    {trade.status === "pending" ? (
                      <div className="admin-trade-actions">
                        <Button
                          size="sm"
                          onClick={() => adminActions.approveTrade(trade.id, trade.email ?? "")}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => adminActions.rejectTrade(trade.id, trade.email ?? "")}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : trade.status === "open" ? (
                      <div className="admin-trade-actions">
                        <Button
                          size="sm"
                          onClick={() => adminActions.closeTrade(trade.id, trade.email ?? "")}
                        >
                          Close
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => adminActions.cancelTrade(trade.id, trade.email ?? "")}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Resolved</span>
                    )}
                    <DeleteTradeButton
                      id={trade.id}
                      email={trade.email ?? ""}
                      symbol={trade.symbol}
                    />
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="admin-table-empty">
                    No trades match this view.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="admin-trades-footer">
          Showing {filtered.length} of {trades.length} trades
        </div>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function TradePnlInput({ trade }: { trade: Trade }) {
  const scheduledPnl = typeof trade.pendingProfitOverride === "number" ? trade.pendingProfitOverride : null;
  const outcomeValue = scheduledPnl ?? trade.pnl;
  const [draft, setDraft] = useState(String(outcomeValue));
  const [dirty, setDirty] = useState(false);
  const [timing, setTiming] = useState<TradeOutcomeTiming>(scheduledPnl === null ? "now" : "close");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dirty) setDraft(String(outcomeValue));
  }, [outcomeValue, dirty]);

  useEffect(() => {
    setTiming(scheduledPnl === null ? "now" : "close");
  }, [scheduledPnl]);

  const canSchedule = trade.status === "open" || trade.status === "pending";
  const canEdit = !trade.investmentId || canSchedule;
  const commit = () => {
    const value = Number(draft);
    if (!draft.trim() || !Number.isFinite(value)) {
      setError("Enter a valid P&L amount.");
      return;
    }
    setDraft(String(value));
    setDirty(false);
    setError("");
    adminActions.setTradeOutcome(
      trade.id,
      value >= 0 ? "profit" : "loss",
      Math.abs(value),
      trade.email ?? "",
      { applyAt: canSchedule ? timing : "now" },
    );
  };

  return (
    <div className="space-y-1">
      <input
        type="number"
        step="0.01"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setDirty(true);
          setError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
        aria-label={`P&L for trade ${trade.id}`}
        disabled={!canEdit}
        className={`admin-trade-pnl-input ${Number(draft) >= 0 ? "is-positive" : "is-negative"}`}
      />
      <select
        value={canSchedule ? timing : "now"}
        onChange={(event) => setTiming(event.target.value as TradeOutcomeTiming)}
        aria-label={`Apply outcome timing for trade ${trade.id}`}
        disabled={!canSchedule || !canEdit}
        className="w-full max-w-[140px] rounded-md border border-border bg-background px-2 py-1 text-xs"
      >
        <option value="now">Immediately</option>
        <option value="close">When the trade closes</option>
      </select>
      <button
        type="button"
        onClick={commit}
        disabled={!canEdit}
        className="rounded-md border border-border px-2 py-1 text-xs font-semibold disabled:opacity-50"
      >
        Set outcome
      </button>
      {error && <small role="alert" className="block text-xs text-destructive">{error}</small>}
      {typeof trade.pendingProfitOverride === "number" && (
        <small className="block text-xs text-muted-foreground">
          Scheduled at close: {trade.pendingProfitOverride >= 0 ? "+" : "−"}$
          {Math.abs(trade.pendingProfitOverride).toFixed(2)}
        </small>
      )}
    </div>
  );
}
