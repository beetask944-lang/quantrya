import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Logo } from "@/components/Logo";
import { signIn, SUPER_ADMIN_EMAIL } from "@/lib/demo-auth";
import { Info, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin/login")({
  head: () => ({ meta: [
    {"title": "Admin Sign In \u2014 Quantyra trading"},
    {"name": "description", "content": "Admin Sign In for the Quantyra Trading platform."},
    {"property": "og:title", "content": "Admin Sign In \u2014 Quantyra trading"},
    {"property": "og:description", "content": "Admin Sign In for the Quantyra Trading platform."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setErr(null);
    setPending(true);
    try {
      const res = await signIn(email, password, "admin");
      if (!res.ok) { setErr(res.error); setPending(false); return; }
      navigate({ to: "/admin", replace: true });
    } catch {
      setErr("Invalid email or password.");
      setPending(false);
    }
  }

  return (
    <div className="admin-content min-h-screen flex items-center justify-center bg-muted/40 p-3 sm:p-6">
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl p-4 sm:p-8">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Logo className="admin-sidebar-brand min-w-0" />
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary bg-primary/10 px-2 py-1 rounded">
            <ShieldCheck className="size-3" /> ADMIN
          </span>
        </div>
        <h1 className="mt-6 text-2xl font-bold">Admin Portal</h1>
        <p className="mt-1 text-sm text-muted-foreground">Authorized personnel only.</p>

        <div className="mt-5 flex gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm">
          <Info className="size-4 text-primary shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Admin credentials</div>
            <div className="text-muted-foreground">Super admin: {SUPER_ADMIN_EMAIL}</div>
          </div>
        </div>

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label className="text-sm font-medium">Admin Email</label>
            <input value={email} onChange={e => setEmail(e.target.value)} type="email" required
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
          </div>
          <div>
            <label className="text-sm font-medium">Password</label>
            <input value={password} onChange={e => setPassword(e.target.value)} type="password" required
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
          </div>
          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
          <button type="submit" disabled={pending} className="w-full rounded-md bg-primary text-primary-foreground py-2.5 font-semibold hover:opacity-90 disabled:opacity-60">{pending ? "Signing in…" : "Sign In as Admin"}</button>
        </form>

        <div className="mt-6 text-sm text-center text-muted-foreground">
          <Link to="/login" className="hover:underline">User sign in</Link> · <Link to="/" className="hover:underline">Home</Link>
        </div>
      </div>
    </div>
  );
}
