import { useEffect, useRef, useState } from "react";
import { Fingerprint, ScanFace, Lock, X, CheckCircle2, Loader2 } from "lucide-react";
import { verifyBiometric, findAccount, getBiometrics, type BiometricKind } from "@/lib/demo-auth";

type Method = "password" | "fingerprint" | "face";

/** Simulated fingerprint scan (demo). Resolves after a short scan animation. */
export function FingerprintScanner({
  label = "Touch the sensor",
  onDone,
}: { label?: string; onDone: (ok: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => { setBusy(true); setTimeout(() => { setBusy(false); onDone(true); }, 1400); }}
      className="mx-auto flex flex-col items-center gap-2 rounded-2xl border border-primary/30 bg-primary/5 px-8 py-6"
    >
      <span className={`grid place-items-center size-20 rounded-full bg-primary/10 text-primary ${busy ? "animate-pulse" : ""}`}>
        <Fingerprint className="size-12" />
      </span>
      <span className="text-sm font-semibold">{busy ? "Scanning…" : label}</span>
    </button>
  );
}

/** Simulated face recognition using the device camera (demo). */
export function FaceScanner({ onDone }: { onDone: (ok: boolean, snapshot?: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
      } catch {
        setError("Camera unavailable. Use another method.");
      }
    })();
    return () => { cancelled = true; streamRef.current?.getTracks().forEach(t => t.stop()); };
  }, []);

  function capture() {
    setBusy(true);
    const v = videoRef.current;
    let snapshot: string | undefined;
    if (v && v.videoWidth) {
      const c = document.createElement("canvas");
      c.width = 320; c.height = Math.round((v.videoHeight / v.videoWidth) * 320);
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
      snapshot = c.toDataURL("image/jpeg", 0.8);
    }
    setTimeout(() => {
      streamRef.current?.getTracks().forEach(t => t.stop());
      setBusy(false);
      onDone(true, snapshot);
    }, 1600);
  }

  return (
    <div className="space-y-3 text-center">
      <div className="mx-auto w-full max-w-xs aspect-square overflow-hidden rounded-full border-4 border-primary/30 bg-muted grid place-items-center">
        {error ? <ScanFace className="size-14 text-muted-foreground" /> : <video ref={videoRef} playsInline muted className="size-full object-cover" />}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p>
        : <p className="text-sm text-muted-foreground">{busy ? "Matching your face…" : "Centre your face in the circle"}</p>}
      <button type="button" disabled={!!error || busy} onClick={capture}
        className="w-full rounded-full bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ScanFace className="size-4" />} {busy ? "Verifying" : "Scan face"}
      </button>
    </div>
  );
}

/**
 * Verification modal used before sensitive actions (e.g. withdrawals).
 * Accepts password, fingerprint or face recognition.
 */
export function VerifyModal({
  email, title = "Verify it's you", description, onCancel, onVerified,
}: { email: string; title?: string; description?: string; onCancel: () => void; onVerified: (m: Method) => void }) {
  const bio = getBiometrics(email);
  const [method, setMethod] = useState<Method>(bio.fingerprint ? "fingerprint" : bio.face ? "face" : "password");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);

  function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    const a = findAccount(email);
    if (!a || a.password !== password) { setErr("Incorrect password."); return; }
    onVerified("password");
  }

  function biometricDone(kind: BiometricKind) {
    const res = verifyBiometric(email, kind);
    if (!res.ok) { setErr(res.error); return; }
    onVerified(kind);
  }

  const tabs: { id: Method; label: string; icon: typeof Lock }[] = [
    { id: "password", label: "Password", icon: Lock },
    { id: "fingerprint", label: "Fingerprint", icon: Fingerprint },
    { id: "face", label: "Face", icon: ScanFace },
  ];

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-card border border-border p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-lg">{title}</h3>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          <button onClick={onCancel} aria-label="Close" className="size-8 grid place-items-center rounded-lg bg-muted"><X className="size-4" /></button>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
          {tabs.map(t => (
            <button key={t.id} onClick={() => { setMethod(t.id); setErr(null); }}
              className={`rounded-lg py-2 text-xs font-semibold inline-flex items-center justify-center gap-1 ${method === t.id ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
              <t.icon className="size-3.5" />{t.label}
            </button>
          ))}
        </div>

        {method === "password" && (
          <form onSubmit={submitPassword} className="space-y-3">
            <input type="password" autoFocus value={password} onChange={e => { setPassword(e.target.value); setErr(null); }}
              placeholder="Account password"
              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring" />
            <button type="submit" className="w-full rounded-full bg-primary text-primary-foreground py-3 font-semibold">Confirm</button>
          </form>
        )}

        {method === "fingerprint" && (
          bio.fingerprint
            ? <FingerprintScanner onDone={() => biometricDone("fingerprint")} />
            : <p className="text-sm text-muted-foreground">Fingerprint is not enrolled. Enable it in Account → Sign-in &amp; security.</p>
        )}

        {method === "face" && (
          bio.face
            ? <FaceScanner onDone={() => biometricDone("face")} />
            : <p className="text-sm text-muted-foreground">Face recognition is not enrolled. Enable it in Account → Sign-in &amp; security.</p>
        )}

        {err && <p className="text-sm text-destructive">{err}</p>}
        <p className="text-xs text-muted-foreground inline-flex items-center gap-1"><CheckCircle2 className="size-3.5 text-primary" /> Biometrics verified on this device.</p>
      </div>
    </div>
  );
}
