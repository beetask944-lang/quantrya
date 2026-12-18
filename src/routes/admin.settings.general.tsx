import { createFileRoute } from "@tanstack/react-router";
import { Field, SettingsPageShell, useSettingsForm } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/general")({
  head: () => ({ meta: [
    {"title": "General Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "General Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "General Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "General Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: GeneralSettings,
});

function GeneralSettings() {
  const { form, setForm, saved, save } = useSettingsForm();
  return (
    <SettingsPageShell title="General" description="Platform identity." saved={saved} onSubmit={save}>
      <Field label="Platform Name"><input value={form.platformName} onChange={e => setForm({ ...form, platformName: e.target.value })} className="input" /></Field>
      <Field label="Support Email"><input type="email" value={form.supportEmail} onChange={e => setForm({ ...form, supportEmail: e.target.value })} className="input" /></Field>
    </SettingsPageShell>

  );
}
