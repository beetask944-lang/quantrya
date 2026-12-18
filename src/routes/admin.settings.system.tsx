import { createFileRoute } from "@tanstack/react-router";
import { SettingsPageShell, Toggle, useSettingsForm } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/system")({
  head: () => ({ meta: [
    {"title": "System Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "System Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "System Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "System Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: SystemSettings,
});

function SystemSettings() {
  const { form, setForm, saved, save } = useSettingsForm();
  return (
    <SettingsPageShell title="System" description="Availability and registration controls." saved={saved} onSubmit={save}>
      <Toggle label="Maintenance Mode" desc="Take the platform offline for users." checked={form.maintenanceMode} onChange={v => setForm({ ...form, maintenanceMode: v })} />
      <Toggle label="Open Registrations" desc="Allow new users to sign up." checked={form.registrationsOpen} onChange={v => setForm({ ...form, registrationsOpen: v })} />
    </SettingsPageShell>
  );
}
