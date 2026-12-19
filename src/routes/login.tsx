import { LanguageSelector } from "@/components/LanguageSelector";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { signIn, loginWithBiometric } from "@/lib/demo-auth";
import { FingerprintScanner, FaceScanner } from "@/components/BiometricPrompt";
import { Lock, Fingerprint, ScanFace, Mail, MailCheck } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { requestPasswordReset } from "@/lib/accounts.functions";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [
    {"title": "Sign In — Quantyra trading"},
    {"name": "description", "content": "Sign in to your Quantyra Trading account to manage your investments and wallet."},
    {"property": "og:title", "content": "Sign In — Quantyra trading"},
    {"property": "og:description", "content": "Sign in to your Quantyra Trading account to manage your investments and wallet."},
    {"property": "og:type", "content": "website"},
    {"name": "twitter:card", "content": "summary"},
  ] }),
  component: LoginPage,
});

type Method = "password" | "fingerprint" | "face";
type LoginView = "sign-in" | "reset" | "reset-sent";

function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  useEffect(() => { void router.preloadRoute({ to: "/dashboard" }); }, [router]);
  const [method, setMethod] = useState<Method>("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [view, setView] = useState<LoginView>("sign-in");
  const [resetEmail, setResetEmail] = useState("");
  const [resetNotice, setResetNotice] = useState("");
  const requestReset = useServerFn(requestPasswordReset);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setErr(null);
    setPending(true);
    try {
      const res = await signIn(identifier, password);
      if (!res.ok) { setErr(res.error); setPending(false); return; }
      router.options.context.queryClient.clear();
      await router.invalidate();
      navigate({ to: res.session.role === "admin" ? "/admin" : "/dashboard", replace: true });
    } catch {
      setErr("Invalid email or password.");
      setPending(false);
    }
  }


  async function biometric(kind: "fingerprint" | "face") {
    if (pending) return;
    setErr(null);
    try {
      const res = loginWithBiometric(identifier, kind);
      if (!res.ok) { setErr(res.error); return; }
      setPending(true);
      router.options.context.queryClient.clear();
      await router.invalidate();
      navigate({ to: res.session.role === "admin" ? "/admin" : "/dashboard", replace: true });
    } catch {
      setErr("Invalid email or password.");
    }

  }

  async function sendResetLink(e: React.FormEvent) {
    e.preventDefault();
    await requestResetLink();
  }

  async function requestResetLink() {
    if (pending) return;
    setErr(null);
    setResetNotice("");
    setPending(true);
    try {
      const result = await requestReset({
        data: { email: resetEmail, origin: window.location.origin },
      });
      if (!result.ok) {
        setErr(result.error);
        return;
      }
      if (view === "reset-sent") {
        setResetNotice("A new password reset link has been sent.");
      }
      setView("reset-sent");
    } catch {
      setErr("Could not send a reset link. Please try again.");
    } finally {
      setPending(false);
    }
  }

  const tabs: { id: Method; label: string; icon: typeof Lock }[] = [
    { id: "password", label: "Password", icon: Lock },
    { id: "fingerprint", label: "Fingerprint", icon: Fingerprint },
    { id: "face", label: "Face ID", icon: ScanFace },
  ];

  return (
    <div className="auth-page">
      <div className="auth-topbar"><LanguageSelector compact /></div>
      <Logo className="auth-brand flex-wrap justify-center" />
      <div className="auth-card">
        <div className="auth-tabs">
          <span className="auth-tab is-active">Sign In</span>
          <Link to="/register" className="auth-tab">Sign Up</Link>
        </div>

        {view === "reset" ? (
          <form onSubmit={sendResetLink} className="space-y-4">
            <div>
              <h2 className="text-xl font-bold">Reset your password</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enter your account email to receive a secure reset link.</p>
            </div>
            <div>
              <label className="auth-label">Email address</label>
              <div className="auth-field">
                <Mail className="auth-input-icon size-4" />
                <input type="email" value={resetEmail} onChange={e => { setResetEmail(e.target.value); setErr(null); setResetNotice(""); }}
                  required autoComplete="email" placeholder="you@example.com" className="auth-input" />
              </div>
            </div>
            <Button type="submit" disabled={pending} className="auth-submit">
              {pending ? "Sending…" : "Send reset link"}
            </Button>
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <button type="button" onClick={() => { setView("sign-in"); setErr(null); setResetNotice(""); }}
              className="w-full text-sm font-semibold text-primary hover:underline">Back to Sign In</button>
          </form>
        ) : view === "reset-sent" ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary/10">
              <MailCheck className="size-10 text-primary" />
            </div>
            <div>
              <h2 className="text-2xl font-bold">Check your email</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                We sent a password reset link to <strong className="text-foreground">{resetEmail}</strong>.
                Please check your inbox and spam folder.
              </p>
            </div>
            <a href="mailto:" className="auth-submit flex items-center justify-center rounded-md">
              Open email app
            </a>
            <button type="button" onClick={requestResetLink} disabled={pending}
              className="w-full text-sm font-semibold text-primary hover:underline disabled:opacity-50">
              {pending ? "Sending…" : "Resend reset link"}
            </button>
            {resetNotice && <p role="status" className="text-sm text-primary">{resetNotice}</p>}
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <button type="button" onClick={() => { setView("sign-in"); setErr(null); setResetNotice(""); }}
              className="w-full text-sm font-semibold text-primary hover:underline">Back to Sign In</button>
          </div>
        ) : (
          <>
        <div className="mb-4 grid grid-cols-3 gap-1.5">
          {tabs.map(t => (
            <Button key={t.id} variant="outline" size="sm" type="button" aria-pressed={method === t.id} onClick={() => { setMethod(t.id); setErr(null); }}
              className={`auth-method ${method === t.id ? "is-active" : ""}`}>
              <t.icon className="size-3.5" />{t.label}
            </Button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="auth-label">Email, username or phone number</label>
            <p className="auth-hint">e.g. name@mail.com, johndoe or +1555 123 4567</p>
            <div className="auth-field">
              <Mail className="auth-input-icon size-4" />
              <input value={identifier} onChange={e => { setIdentifier(e.target.value); setErr(null); }} required
                autoComplete="username" placeholder="you@example.com or username"
                className="auth-input" />
            </div>
          </div>

          {method === "password" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <label className="auth-label">Password</label>
                  <button type="button" onClick={() => { setView("reset"); setErr(null); setResetNotice(""); }}
                    className="text-xs font-semibold text-primary hover:underline">Forgot password?</button>
                </div>
                <div className="auth-field">
                  <Lock className="auth-input-icon size-4" />
                  <PasswordInput value={password} onChange={setPassword} required autoComplete="current-password"
                    placeholder="Password" className="auth-input" />
                </div>
              </div>
              <Button type="submit" disabled={pending} className="auth-submit transition-transform active:scale-[0.98]">
                {pending ? "Signing in…" : "Sign In"}
              </Button>
            </>
          )}

          {method === "fingerprint" && (
            <div className="text-center space-y-2">
              <FingerprintScanner label="Touch to sign in" onDone={() => biometric("fingerprint")} />
              <p className="text-xs text-muted-foreground">Enroll your fingerprint in Account → Sign-in &amp; security first.</p>
            </div>
          )}

          {method === "face" && (
            <div className="space-y-2">
              <FaceScanner onDone={() => biometric("face")} />
              <p className="text-xs text-muted-foreground text-center">Enroll face recognition in Account → Sign-in &amp; security first.</p>
            </div>
          )}

          {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        </form>
          </>
        )}

        <p className="mt-5 text-center text-sm text-muted-foreground">
          New here? <Link to="/register" className="auth-link">Open an account</Link>
        </p>
      </div>
      <div className="flex items-center justify-center gap-3"><Link to="/" className="text-sm text-muted-foreground hover:underline">← Back to home</Link></div>
    </div>
  );
}
