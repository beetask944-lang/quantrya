import { LanguageSelector } from "@/components/LanguageSelector";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { registerAccount } from "@/lib/demo-auth";
import { PasswordInput } from "@/components/PasswordInput";
import { User, Mail, Phone, Ticket } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { PHONE_COUNTRIES, countryDialCode } from "@/lib/phone-countries";
import { normalizeReferralCode } from "@/lib/referral-policy";

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { ref?: string } => ({ ref: normalizeReferralCode(search.ref).slice(0, 8) }),
  head: () => ({
    meta: [
      { title: "Open an Account — Quantyra trading" },
      { name: "description", content: "Create your Quantyra trading account with a simple sign-up form. Referral codes are optional." },
      { property: "og:title", content: "Open an Account — Quantyra trading" },
      { property: "og:description", content: "Create your Quantyra trading account and start investing in crypto and equities." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", "content": "summary_large_image" },
    ],
  }),
  component: Register,
});

function Register() {
  const navigate = useNavigate();
  const router = useRouter();
  const search = Route.useSearch();
  const [form, setForm] = useState({
    name: "", username: "", phone: "", email: "", password: "", confirm: "",
    ref: search.ref ?? "",
  });
  const [country, setCountry] = useState("US");
  const [agreed, setAgreed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set(k: keyof typeof form, v: string) { setForm(f => ({ ...f, [k]: v })); }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setErr(null);
    if (form.password !== form.confirm) { setErr("Passwords do not match."); return; }
    if (!agreed) { setErr("Please agree to the Terms and Conditions to continue."); return; }
    setPending(true);
    const dial = countryDialCode(country);
    if (!dial) { setErr("Please select a country code."); setPending(false); return; }
    const phone = form.phone.trim().startsWith("+") ? form.phone.trim() : `${dial} ${form.phone.trim()}`;
    const res = await registerAccount({
      name: form.name, username: form.username, phone, email: form.email,
      password: form.password, referredByCode: form.ref,
    });
    if (!res.ok) { setErr(res.error); setPending(false); return; }
    router.options.context.queryClient.clear();
    await router.invalidate();
    navigate({ to: "/dashboard", replace: true });
  }

  return (
    <div className="auth-page register-page">
      <div className="auth-topbar"><LanguageSelector compact /></div>
      <Logo className="auth-brand flex-wrap justify-center" />
      <div className="auth-card">
        <div className="auth-tabs">
          <Link to="/login" className="auth-tab">Sign In</Link>
          <span className="auth-tab is-active">Sign Up</span>
        </div>

        <form onSubmit={onSubmit} className="register-form">
          <div className="register-pair">
            <div>
              <label className="auth-label">Full Name</label>
              <div className="auth-field">
                <User className="auth-input-icon size-4" />
                <input aria-label="Full Name" required value={form.name} onChange={e => set("name", e.target.value)}
                  placeholder="John Doe" autoComplete="name" className="auth-input" />
              </div>
            </div>
            <div>
              <label className="auth-label">Username</label>
              <div className="auth-field">
                <input aria-label="Username" required value={form.username} onChange={e => set("username", e.target.value)}
                  placeholder="johndoe" autoComplete="username" className="auth-input register-plain-input" />
              </div>
            </div>
          </div>

          <div>
            <label className="auth-label">Email <span className="auth-hint">(optional)</span></label>
            <div className="auth-field">
              <Mail className="auth-input-icon size-4" />
              <input aria-label="Email (optional)" type="email" value={form.email} onChange={e => set("email", e.target.value)}
                placeholder="you@example.com" autoComplete="email" className="auth-input" />
            </div>
          </div>

          <div className="register-pair">
            <div>
              <label className="auth-label">Password</label>
              <div className="auth-field">
                <PasswordInput required value={form.password} onChange={v => set("password", v)}
                  placeholder="Password" className="auth-input register-plain-input" autoComplete="new-password" />
              </div>
            </div>
            <div>
              <label className="auth-label">Confirm Password</label>
              <div className="auth-field">
                <PasswordInput required value={form.confirm} onChange={v => set("confirm", v)}
                  placeholder="Confirm" className="auth-input register-plain-input" autoComplete="new-password" />
              </div>
            </div>
          </div>

          <div>
            <label className="auth-label">Phone Number</label>
            <div className="auth-field register-pair">
              <select value={country} onChange={e => setCountry(e.target.value)} aria-label="Country code"
                autoComplete="tel-country-code" className="auth-input min-w-0 !pl-3 pr-2">
                {PHONE_COUNTRIES.map(c => <option key={c.id} value={c.id}>{c.name} ({c.dial})</option>)}
              </select>
              <div className="relative min-w-0">
                <Phone className="auth-input-icon size-4" />
                <input aria-label="Phone number" required type="tel" inputMode="tel" value={form.phone} onChange={e => set("phone", e.target.value)}
                  placeholder="Phone number" autoComplete="tel" className="auth-input" />
              </div>
            </div>
          </div>

          <div>
            <label className="auth-label">Referral code <span className="auth-hint">(optional)</span></label>
            <div className="auth-field">
              <Ticket className="auth-input-icon size-4" />
              <input aria-label="Referral code (optional)" value={form.ref} onChange={e => set("ref", normalizeReferralCode(e.target.value).slice(0, 8))}
                autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                placeholder="Referral code (optional)" className="auth-input uppercase" />
            </div>
          </div>

          <label className="register-terms flex items-start gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
              className="mt-0.5 size-4 accent-primary" />
            <span>I agree to the <span className="auth-link">Terms and Conditions</span></span>
          </label>

          {err && <p role="alert" className="register-error text-sm text-destructive">{err}</p>}
          <Button type="submit" disabled={pending} className="auth-submit transition-transform active:scale-[0.98]">
            {pending ? "Creating account…" : "Sign Up"}
          </Button>
        </form>

      </div>
      <div className="flex items-center justify-center gap-3"><Link to="/" className="text-sm text-muted-foreground hover:underline">← Back to home</Link></div>
    </div>
  );
}
