import { createFileRoute } from "@tanstack/react-router";
import { Field, SettingsPageShell, useSettingsForm } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/financial")({
  head: () => ({ meta: [
    {"title": "Financial Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "Financial Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Financial Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Financial Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: FinancialSettings,
});

function FinancialSettings() {
  const { form, setForm, saved, save } = useSettingsForm();
  return (
    <SettingsPageShell title="Financial Limits & Fees" description="Control deposit, withdrawal and fee parameters." saved={saved} onSubmit={save}>
      <Field label="Minimum Deposit (USD)"><input type="number" value={form.minDeposit} onChange={e => setForm({ ...form, minDeposit: +e.target.value })} className="input" /></Field>
      <Field label="Minimum Withdrawal (USD)"><input type="number" value={form.minWithdrawal} onChange={e => setForm({ ...form, minWithdrawal: +e.target.value })} className="input" /></Field>
      <Field label="Trading Fee (%)"><input type="number" step="0.01" value={form.tradingFeePct} onChange={e => setForm({ ...form, tradingFeePct: +e.target.value })} className="input" /></Field>
      <Field label="Withdrawal Fee (%)"><input type="number" step="0.01" value={form.withdrawalFeePct} onChange={e => setForm({ ...form, withdrawalFeePct: +e.target.value })} className="input" /></Field>
    </SettingsPageShell>
  );
}
