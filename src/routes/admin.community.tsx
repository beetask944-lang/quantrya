import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  useCommunityStore, communityActions, KIND_LABEL, timeAgo, type ActivityKind,
} from "@/lib/community-store";
import { Trash2, Plus, Sparkles, RotateCcw } from "lucide-react";
import { PHONE_COUNTRIES } from "@/lib/phone-countries";
import { CommunityAvatar } from "@/components/CommunityAvatar";

export const Route = createFileRoute("/admin/community")({
  head: () => ({ meta: [
    {"title": "Community Feed \u2014 Quantyra Admin"},
    {"name": "description", "content": "Community Feed for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Community Feed \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Community Feed for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: CommunityAdmin,
});

const KINDS = Object.keys(KIND_LABEL) as ActivityKind[];

function CommunityAdmin() {
  const { activities, autoFeed } = useCommunityStore();
  const [trader, setTrader] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [kind, setKind] = useState<ActivityKind>("trade_completed");
  const [detail, setDetail] = useState("");
  const [amount, setAmount] = useState("");
  const [filter, setFilter] = useState<"all" | ActivityKind>("all");

  const shown = activities.filter(a => filter === "all" || a.kind === filter);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!trader.trim() || !detail.trim()) return;
    communityActions.add({
      trader: trader.trim(),
      countryCode: countryCode || undefined,
      kind,
      detail: detail.trim(),
      amount: Number(amount) || 0,
    });
    setTrader(""); setCountryCode(""); setDetail(""); setAmount("");
  }

  return (
    <div className="space-y-4 max-w-7xl">
      <div>
        <h1 className="text-2xl font-bold">Community Feed</h1>
        <p className="text-muted-foreground text-sm">Create or remove the trader activities shown in the user community page.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 items-start">
        <form onSubmit={submit} className="rounded-xl bg-card border border-border p-4 space-y-3">
          <h2 className="font-semibold">New activity</h2>
          <Field label="Trader name">
            <input value={trader} onChange={e => setTrader(e.target.value)} placeholder="e.g. Amani Mwangi"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
          </Field>
          <Field label="Activity type">
            <select value={kind} onChange={e => setKind(e.target.value as ActivityKind)}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </Field>
          <Field label="Country">
            <select value={countryCode} onChange={e => setCountryCode(e.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              <option value="">Not specified</option>
              {PHONE_COUNTRIES.map(country => <option key={country.id} value={country.id}>{country.name}</option>)}
            </select>
          </Field>
          <Field label="Description">
            <input value={detail} onChange={e => setDetail(e.target.value)} placeholder="closed BTC/USDT 7 days contract"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
          </Field>
          <Field label="Amount (USD)">
            <input value={amount} onChange={e => setAmount(e.target.value)} type="number" min="0" step="0.01" placeholder="250"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" />
          </Field>
          <button type="submit" className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary text-primary-foreground px-3 py-2 text-sm font-semibold">
            <Plus className="size-4" /> Publish activity
          </button>

          <div className="pt-3 border-t border-border space-y-2">
            <label className="flex items-center justify-between text-sm font-medium">
              Auto-generated live feed
              <input type="checkbox" checked={autoFeed} onChange={e => communityActions.setAutoFeed(e.target.checked)} className="size-4" />
            </label>
            <button type="button" onClick={() => communityActions.generate(5)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted">
              <Sparkles className="size-4" /> Generate 5 activities
            </button>
            <button type="button" onClick={() => communityActions.reset()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted">
              <RotateCcw className="size-4" /> Reset feed
            </button>
            <button type="button" onClick={() => communityActions.clear()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-destructive/40 text-destructive px-3 py-2 text-sm font-medium hover:bg-destructive/10">
              <Trash2 className="size-4" /> Delete all activities
            </button>
          </div>
        </form>

        <div className="lg:col-span-2 space-y-3">
          <div className="flex flex-wrap gap-2 pb-1">
            {(["all", ...KINDS] as const).map(k => (
              <button key={k} onClick={() => setFilter(k as "all" | ActivityKind)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                  filter === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                {k === "all" ? "All" : KINDS.includes(k as ActivityKind) ? KIND_LABEL[k as ActivityKind] : k}
              </button>
            ))}
          </div>

          <div className="rounded-xl bg-card border border-border admin-table-wrap">
            <table className="admin-table admin-community-table w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground border-b border-border">
                <tr>
                  <th className="p-3">Trader</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Description</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">When</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(a => (
                  <tr key={a.id} className="border-b border-border last:border-0">
                    <td data-label="Trader" className="p-3 font-medium whitespace-nowrap">
                      <span className="flex items-center gap-3"><CommunityAvatar activity={a} />{a.trader}{a.pinned && <span className="ml-2 rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-semibold">manual</span>}</span>
                    </td>
                    <td data-label="Type" className="p-3 whitespace-nowrap">{KIND_LABEL[a.kind]}</td>
                    <td data-label="Description" className="p-3 text-muted-foreground min-w-[220px]">{a.detail}</td>
                    <td data-label="Amount" className="p-3 whitespace-nowrap font-semibold">${a.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                    <td data-label="When" className="p-3 whitespace-nowrap text-muted-foreground">{timeAgo(a.at)}</td>
                    <td data-label="Actions" className="p-3 text-right">
                      <button onClick={() => communityActions.remove(a.id)} aria-label="Delete activity"
                        className="inline-flex items-center gap-1 rounded-md border border-destructive/40 text-destructive px-2 py-1 text-xs font-medium hover:bg-destructive/10">
                        <Trash2 className="size-3" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No activities.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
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
