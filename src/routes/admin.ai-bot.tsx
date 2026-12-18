import { createFileRoute } from "@tanstack/react-router";
import { Bot } from "lucide-react";
import { useAdminStore, adminActions, SEGMENTS } from "@/lib/admin-store";

export const Route = createFileRoute("/admin/ai-bot")({
  head: () => ({
    meta: [
      { title: "AI Bot Trader — Quantyra Admin" },
      { name: "description", content: "Enable, name and tune the automated AI trader available to Quantyra clients." },
      { property: "og:title", content: "AI Bot Trader — Quantyra Admin" },
      { property: "og:description", content: "Enable, name and tune the automated AI trader available to Quantyra clients." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminAiBotPage,
});

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function AdminAiBotPage() {
  const store = useAdminStore();
  const bot = store.trading.aiBot;
  const input = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm";

  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Bot className="size-6 text-primary" /> AI Bot Trader</h1>
        <p className="text-muted-foreground text-sm">
          These settings apply to every client on the live site. Turn the bot off to hide it from the trading page.
        </p>
      </div>

      <div className="rounded-xl border border-border p-4 space-y-4">
        <label className="inline-flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={bot.enabled} onChange={e => adminActions.saveAiBot({ enabled: e.target.checked })} />
          AI bot available to clients
        </label>

        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Bot name">
            <input value={bot.name} onChange={e => adminActions.saveAiBot({ name: e.target.value })} className={input} />
          </Field>
          <Field label="Strategy">
            <select value={bot.strategy} onChange={e => adminActions.saveAiBot({ strategy: e.target.value as typeof bot.strategy })} className={input}>
              <option value="conservative">Conservative</option>
              <option value="balanced">Balanced</option>
              <option value="aggressive">Aggressive</option>
            </select>
          </Field>
          <Field label="Trades per day">
            <input type="number" min={1} value={bot.tradesPerDay} onChange={e => adminActions.saveAiBot({ tradesPerDay: Number(e.target.value) })} className={input} />
          </Field>
          <Field label="Target win rate %">
            <input type="number" min={0} max={100} value={bot.winRatePct} onChange={e => adminActions.saveAiBot({ winRatePct: Number(e.target.value) })} className={input} />
          </Field>
          <Field label="Max trade amount (USD)">
            <input type="number" min={1} value={bot.maxTradeAmount} onChange={e => adminActions.saveAiBot({ maxTradeAmount: Number(e.target.value) })} className={input} />
          </Field>
        </div>

        <div>
          <div className="text-xs font-medium text-muted-foreground mb-2">Markets the bot may trade</div>
          <div className="flex flex-wrap gap-2">
            {SEGMENTS.map(seg => {
              const on = bot.segments.includes(seg.id);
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
          <p className="mt-2 text-xs text-muted-foreground">Clients pick their own markets and durations from within this list.</p>
        </div>
      </div>
    </div>
  );
}
