import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { ArrowLeft, Crown, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Toggle } from "@/lib/admin-settings-ui";
import { getCloudToken } from "@/lib/demo-auth";
import { MEMBERSHIP_LEVELS, formatUsd } from "@/lib/membership";
import { membershipContentSchema, type MembershipContent } from "@/lib/membership-content";
import { membershipContentQuery } from "@/lib/membership-content-query";
import { saveMembershipContent } from "@/lib/membership-content.functions";

export const Route = createFileRoute("/admin/settings/membership")({
  head: () => ({ meta: [
    { title: "Membership Plans — Quantyra Admin" },
    { name: "description", content: "Manage Quantyra membership plan content and benefits." },
    { property: "og:title", content: "Membership Plans — Quantyra Admin" },
    { property: "og:description", content: "Manage Quantyra membership plan content and benefits." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(membershipContentQuery),
  component: MembershipSettings,
});

const comparisonFields = [
  ["fees", "Trading fees"], ["withdrawals", "Withdrawal speed"], ["aiInsights", "AI insights"],
  ["aiBot", "AI bot limit"], ["support", "Support"], ["extras", "Extras"],
] as const;

function PlanEditor({ plan }: { plan: MembershipContent }) {
  const [form, setForm] = useState(plan);
  const [benefits, setBenefits] = useState(plan.benefits.join("\n"));
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const savePlan = useServerFn(saveMembershipContent);
  const queryClient = useQueryClient();
  const tier = MEMBERSHIP_LEVELS.find(level => level.id === plan.id);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const token = getCloudToken();
    if (!token) { toast.error("Please sign in again."); return; }
    const parsed = membershipContentSchema.safeParse({ ...form, benefits: benefits.split("\n").map(line => line.trim()).filter(Boolean) });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message ?? "Check the plan details."); return; }
    lock.current = true;
    setSaving(true);
    try {
      await savePlan({ data: { token, plan: parsed.data } });
      await queryClient.invalidateQueries({ queryKey: membershipContentQuery.queryKey });
      toast.success("Membership plan saved.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Unable to save membership plan."); }
    finally { lock.current = false; setSaving(false); }
  }
  return <form onSubmit={save} className="min-w-0 space-y-5 border-t border-border pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Crown className="size-5 text-primary" />{tier?.name}</h2>
      <span className="text-xs text-muted-foreground">Approved deposits: {formatUsd(tier?.threshold ?? 0)}</span>
    </div>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <Field label="Plan name"><input className="input w-full min-w-0" required maxLength={60} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Displayed daily return (%)"><input className="input w-full min-w-0" type="number" required min={0} max={100} step="any" value={form.dailyReturn} onChange={e => setForm({ ...form, dailyReturn: e.target.valueAsNumber })} /></Field>
      <Field label="Tagline"><textarea className="input min-h-20 w-full min-w-0 resize-y" required maxLength={300} value={form.tagline} onChange={e => setForm({ ...form, tagline: e.target.value })} /></Field>
      <Field label="Fee badge"><input className="input w-full min-w-0" required maxLength={300} value={form.feeBadge} onChange={e => setForm({ ...form, feeBadge: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Benefits (one per line)"><textarea className="input min-h-36 w-full min-w-0 resize-y" required value={benefits} onChange={e => setBenefits(e.target.value)} /></Field></div>
      <Toggle label="Most Popular badge" desc="" checked={form.popular} onChange={popular => setForm({ ...form, popular })} />
    </div>
    <h3 className="text-sm font-semibold">Plan comparison</h3>
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">{comparisonFields.map(([key, label]) =>
      <Field key={key} label={label}><input className="input w-full min-w-0" required maxLength={300} value={form.compare[key]} onChange={e => setForm({ ...form, compare: { ...form.compare, [key]: e.target.value } })} /></Field>
    )}</div>
    <Button type="submit" disabled={saving} className="w-full sm:w-auto"><Save className="size-4" />{saving ? "Saving…" : "Save plan"}</Button>
  </form>;
}

function MembershipSettings() {
  const { data: plans } = useSuspenseQuery(membershipContentQuery);
  const [selected, setSelected] = useState("starter");
  const plan = plans.find(item => item.id === selected);
  return <div className="max-w-3xl min-w-0 space-y-5">
    <Link to="/admin/settings" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" />Back to settings</Link>
    <h1 className="text-2xl font-bold">Membership Plans</h1>
    <div role="tablist" aria-label="Membership plans" className="grid grid-cols-2 gap-2 sm:grid-cols-5">{plans.map(item =>
      <Button key={item.id} role="tab" aria-selected={selected === item.id} variant={selected === item.id ? "default" : "outline"} onClick={() => setSelected(item.id)} className="h-auto min-h-10 min-w-0 whitespace-normal break-words py-2">{item.name}</Button>
    )}</div>
    {plan && <PlanEditor key={plan.id} plan={plan} />}
  </div>;
}