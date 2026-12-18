import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { adminActions, useAdminStore } from "@/lib/admin-store";
import { Field, SettingsPageShell, Toggle } from "@/lib/admin-settings-ui";

export const Route = createFileRoute("/admin/settings/live-chat")({
  head: () => ({ meta: [
    {"title": "Live Chat Settings \u2014 Quantyra Admin"},
    {"name": "description", "content": "Live Chat Settings for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Live Chat Settings \u2014 Quantyra Admin"},
    {"property": "og:description", "content": "Live Chat Settings for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: LiveChatSettings,
});

function LiveChatSettings() {
  const { liveChat } = useAdminStore();
  const [form, setForm] = useState(liveChat);
  const [saved, setSaved] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    adminActions.saveLiveChat(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  }

  return (
    <SettingsPageShell title="Live Chat Widget" description="Configure the floating support chat widget shown to users and visitors." saved={saved} onSubmit={save}>
      <Toggle label="Live Chat Enabled" desc="Show the chat widget on the user app." checked={form.enabled} onChange={v => setForm({ ...form, enabled: v })} />

      <Field label="Agent Display Name">
        <input value={form.agentName} onChange={e => setForm({ ...form, agentName: e.target.value })} className="input" />
      </Field>
      <Field label="Avg. Response Time (min)">
        <input type="number" value={form.responseTimeMins} onChange={e => setForm({ ...form, responseTimeMins: +e.target.value })} className="input" />
      </Field>

      <div className="sm:col-span-2">
        <Field label="Welcome Message">
          <textarea value={form.welcomeMessage} onChange={e => setForm({ ...form, welcomeMessage: e.target.value })} rows={2} className="input" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Offline Message">
          <textarea value={form.offlineMessage} onChange={e => setForm({ ...form, offlineMessage: e.target.value })} rows={2} className="input" />
        </Field>
      </div>

      <Field label="Working Hours">
        <input value={form.workingHours} onChange={e => setForm({ ...form, workingHours: e.target.value })} className="input" placeholder="Mon–Sat, 8:00 — 20:00 EAT" />
      </Field>

      <Toggle label="Show on Landing Page" desc="Display the widget for visitors before sign in." checked={form.showOnLogin} onChange={v => setForm({ ...form, showOnLogin: v })} />
    </SettingsPageShell>
  );
}
