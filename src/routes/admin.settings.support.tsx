import { createFileRoute } from "@tanstack/react-router";
import { Field, SettingsPageShell, Toggle, useSettingsForm } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/support")({
  head: () => ({ meta: [
    {"title": "Support Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "Support Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Support Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Support Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: SupportSettings,
});

function SupportSettings() {
  const { form, setForm, saved, save } = useSettingsForm();
  const support = form.support;
  const patch = (p: Partial<typeof support>) => setForm({ ...form, support: { ...support, ...p } });

  return (
    <SettingsPageShell title="Support Channels" description="Add Telegram and WhatsApp support contacts for users." saved={saved} onSubmit={save}>
      <Field label="Support Email">
        <input type="email" value={form.supportEmail} onChange={e => setForm({ ...form, supportEmail: e.target.value })} className="input" />
      </Field>
      <Field label="Support Phone Number">
        <input value={support.phone ?? ""} onChange={e => patch({ phone: e.target.value })} className="input" placeholder="+254 700 000 000" />
      </Field>

      <Toggle label="Telegram Support" desc="Show a Telegram contact link to users."
        checked={support.telegramEnabled} onChange={v => patch({ telegramEnabled: v })} />
      <Field label="Telegram Username or Link">
        <input value={support.telegramHandle} onChange={e => patch({ telegramHandle: e.target.value })} className="input" placeholder="@quantyrasupport" />
      </Field>
      <div />

      <Toggle label="WhatsApp Support" desc="Show a WhatsApp chat link to users."
        checked={support.whatsappEnabled} onChange={v => patch({ whatsappEnabled: v })} />
      <Field label="WhatsApp Number (international format)">
        <input value={support.whatsappNumber} onChange={e => patch({ whatsappNumber: e.target.value })} className="input" placeholder="+15551234567" />
      </Field>
    </SettingsPageShell>
  );
}
