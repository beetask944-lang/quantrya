import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown, Building2, Bitcoin, Coins, CircleDollarSign } from "lucide-react";
import { Field, SettingsPageShell, useSettingsForm } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/wallets")({
  head: () => ({ meta: [
    {"title": "Payout Methods \u2014 Quantyra Admin"},
    {"name": "description", "content": "Payout Methods for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Payout Methods \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Payout Methods for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: WalletSettings,
});

type Key = "usdt" | "btc" | "eth" | "bank";

function WalletSettings() {
  const { form, setForm, saved, save } = useSettingsForm();
  const [open, setOpen] = useState<Key | null>(null);
  const wallets = form.payoutWallets;
  const enabled = form.payoutEnabled;
  const bank = form.bankPayout;

  const setWallet = (k: "usdt" | "btc" | "eth", v: string) =>
    setForm({ ...form, payoutWallets: { ...wallets, [k]: v }, payoutWallet: k === "usdt" ? v : form.payoutWallet });
  const setEnabled = (k: Key, v: boolean) => setForm({ ...form, payoutEnabled: { ...enabled, [k]: v } });
  const setBank = (k: keyof typeof bank, v: string) => setForm({ ...form, bankPayout: { ...bank, [k]: v } });

  const crypto: { key: "usdt" | "btc" | "eth"; label: string; hint: string; icon: React.ReactNode; ph: string }[] = [
    { key: "usdt", label: "USDT (TRC20)", hint: "Tether on Tron network", icon: <CircleDollarSign className="size-4" />, ph: "T..." },
    { key: "btc", label: "Bitcoin (BTC)", hint: "Native SegWit address", icon: <Bitcoin className="size-4" />, ph: "bc1..." },
    { key: "eth", label: "Ethereum (ERC20)", hint: "ETH & ERC20 tokens", icon: <Coins className="size-4" />, ph: "0x..." },
  ];

  return (
    <SettingsPageShell
      title="Payout Methods"
      description="Crypto wallets and bank payout details shown to users. Tap a method to edit it."
      saved={saved}
      onSubmit={save}
    >
      <div className="sm:col-span-2 grid gap-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Crypto</div>

        {crypto.map(c => (
          <Section
            key={c.key}
            icon={c.icon}
            label={c.label}
            hint={c.hint}
            open={open === c.key}
            onToggleOpen={() => setOpen(open === c.key ? null : c.key)}
            enabled={enabled[c.key]}
            onEnabledChange={v => setEnabled(c.key, v)}
          >
            <Field label={`${c.label} Address`}>
              <input value={wallets[c.key]} onChange={e => setWallet(c.key, e.target.value)} className="input" placeholder={c.ph} />
            </Field>
          </Section>
        ))}

        <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bank</div>

        <Section
          icon={<Building2 className="size-4" />}
          label="Bank Transfer"
          hint="Wire / local bank payouts"
          open={open === "bank"}
          onToggleOpen={() => setOpen(open === "bank" ? null : "bank")}
          enabled={enabled.bank}
          onEnabledChange={v => setEnabled("bank", v)}
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Bank Name">
              <input value={bank.bankName} onChange={e => setBank("bankName", e.target.value)} className="input" placeholder="e.g. Standard Bank" />
            </Field>
            <Field label="Account Name">
              <input value={bank.accountName} onChange={e => setBank("accountName", e.target.value)} className="input" placeholder="Quantyra Ltd" />
            </Field>
            <Field label="Account Number / IBAN">
              <input value={bank.accountNumber} onChange={e => setBank("accountNumber", e.target.value)} className="input" placeholder="0000000000" />
            </Field>
            <Field label="SWIFT / BIC">
              <input value={bank.swift} onChange={e => setBank("swift", e.target.value)} className="input" placeholder="ABCDUS33" />
            </Field>
            <Field label="Branch">
              <input value={bank.branch} onChange={e => setBank("branch", e.target.value)} className="input" placeholder="Branch name or code" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Transfer Instructions">
                <textarea value={bank.instructions} onChange={e => setBank("instructions", e.target.value)} className="input min-h-24" placeholder="Reference format, processing times, etc." />
              </Field>
            </div>
          </div>
        </Section>
      </div>
    </SettingsPageShell>
  );
}

function Section({
  icon, label, hint, open, onToggleOpen, enabled, onEnabledChange, children,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  open: boolean;
  onToggleOpen: () => void;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-background overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 sm:px-4 py-3">
        <button type="button" onClick={onToggleOpen} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-left">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-foreground">{icon}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{label}</span>
            <span className="block text-xs text-muted-foreground">{enabled ? hint : "Disabled — hidden from users"}</span>
          </span>
          <ChevronDown className={`shrink-0 size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button
          type="button"
          aria-label={`${enabled ? "Disable" : "Enable"} ${label}`}
          onClick={() => onEnabledChange(!enabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${enabled ? "bg-primary" : "bg-muted"}`}
        >
          <span className={`inline-block size-5 rounded-full bg-white shadow transform transition-transform mt-0.5 ${enabled ? "translate-x-5" : "translate-x-0.5"}`} />
        </button>
      </div>
      {open && (
        <div className={`border-t border-border p-4 ${enabled ? "" : "opacity-60"}`}>{children}</div>
      )}
    </div>
  );
}
