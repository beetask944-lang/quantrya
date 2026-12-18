import { Link } from "@tanstack/react-router";
import { ArrowLeft, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { adminActions, paymentMethodsReady, useAdminStore } from "@/lib/admin-store";
import { Button } from "@/components/ui/button";

export function useSettingsForm() {
  const { settings } = useAdminStore();
  const [form, setFormState] = useState(settings);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  // Show the latest central values (e.g. wallet addresses) until the admin starts editing.
  const ready = paymentMethodsReady();
  useEffect(() => { if (!dirty) setFormState(settings); }, [settings, dirty, ready]);
  const setForm = (next: typeof settings) => { setDirty(true); setFormState(next); };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = await adminActions.saveSettings(form);
    if (!ok) { toast.error("Could not save. Please check your connection and try again."); return; }
    setDirty(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  }
  return { form, setForm, saved, save };
}

export function SettingsPageShell({
  title, description, children, saved,
  onSubmit,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  saved: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-6 max-w-3xl">
      <Link to="/admin/settings" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to settings
      </Link>
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <section className="rounded-xl bg-card border border-border">
        <div className="p-5 grid sm:grid-cols-2 gap-4">{children}</div>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="h-auto py-2.5">
          <Save className="size-4" /> Save Changes
        </Button>
        {saved && <span className="text-sm text-primary font-medium">Saved ✓</span>}
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

export function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="sm:col-span-2 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-2">
      <div className="min-w-0">
        <div className="font-medium text-sm">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
      <Button variant="ghost" role="switch" aria-checked={checked} aria-label={label} type="button" onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 justify-start rounded-full p-0 transition-colors ${checked ? "bg-primary hover:bg-primary/90" : "bg-muted hover:bg-muted"}`}>
        <span className={`inline-block size-5 rounded-full bg-background shadow transform transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </Button>
    </div>
  );
}
