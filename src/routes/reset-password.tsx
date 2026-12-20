import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { resetPasswordWithToken } from "@/lib/accounts.functions";
import { PasswordInput } from "@/components/PasswordInput";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === "string" ? search.token : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Reset Password — Quantyra trading" },
      { name: "description", content: "Set a new password for your Quantyra account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const reset = useServerFn(resetPasswordWithToken);
  const [token, setToken] = useState(search.token ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (search.token) setToken(search.token);
  }, [search.token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError("");
    if (!token.trim()) {
      setError("Paste your reset token to continue.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    try {
      const result = await reset({ data: { token: token.trim(), newPassword: password } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      navigate({ to: "/login", replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The password reset request failed. Please try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth-page">
      <Logo className="auth-brand flex-wrap justify-center" />
      <div className="auth-card">
        <h1 className="text-2xl font-bold">Set a new password</h1>
        <p className="mt-1 text-sm text-muted-foreground">Use the reset link from your email, or paste its token below.</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {!search.token && (
            <div>
              <label className="auth-label">Recovery Token</label>
              <input value={token} onChange={e => setToken(e.target.value)} required
                autoComplete="off" autoCapitalize="none" spellCheck={false}
                placeholder="Paste your recovery token" className="auth-input" />
              <p className="mt-1 text-xs text-muted-foreground">
                Copy the token shown beneath the Reset Password button in your email.
              </p>
            </div>
          )}
          <div>
            <label className="auth-label">New password</label>
            <PasswordInput value={password} onChange={setPassword} required
              autoComplete="new-password" placeholder="New password" className="auth-input" />
          </div>
          <div>
            <label className="auth-label">Confirm new password</label>
            <PasswordInput value={confirm} onChange={setConfirm} required
              autoComplete="new-password" placeholder="Confirm new password" className="auth-input" />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={pending} className="auth-submit">
            {pending ? "Updating…" : "Update password"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm">
          <Link to="/login" className="auth-link">Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
