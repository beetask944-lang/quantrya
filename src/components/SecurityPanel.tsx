import { useState } from "react";
import { ArrowLeft, Fingerprint, ScanFace, ShieldCheck } from "lucide-react";
import { getBiometrics, setBiometric } from "@/lib/demo-auth";
import { FingerprintScanner, FaceScanner } from "@/components/BiometricPrompt";

export function SecurityPanel({ email, onBack }: { email: string; onBack: () => void }) {
  const [bio, setBio] = useState(() => getBiometrics(email));
  const [enrolling, setEnrolling] = useState<null | "fingerprint" | "face">(null);
  const [msg, setMsg] = useState<string | null>(null);

  function disable(kind: "fingerprint" | "face") {
    setBiometric(email, kind, false);
    setBio(getBiometrics(email));
    setMsg(`${kind === "fingerprint" ? "Fingerprint" : "Face recognition"} disabled.`);
  }

  function finish(kind: "fingerprint" | "face", snapshot?: string) {
    setBiometric(email, kind, true, snapshot);
    setBio(getBiometrics(email));
    setEnrolling(null);
    setMsg(`${kind === "fingerprint" ? "Fingerprint" : "Face recognition"} enabled for sign-in and withdrawals.`);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label="Go back" className="size-9 grid place-items-center rounded-lg bg-muted text-foreground">
          <ArrowLeft className="size-5" />
        </button>
        <h2 className="text-lg font-bold">Sign-in &amp; security</h2>
      </div>

      <section className="rounded-2xl bg-card border border-border p-5">
        <p className="text-sm text-muted-foreground">
          Choose how you sign in and approve withdrawals. Username or email with password always works — add a biometric method for faster, safer access.
        </p>
      </section>

      {enrolling === "fingerprint" && (
        <section className="rounded-2xl bg-card border border-border p-5 space-y-3 text-center">
          <h3 className="font-bold">Enroll fingerprint</h3>
          <FingerprintScanner label="Place your finger to enroll" onDone={() => finish("fingerprint")} />
          <button onClick={() => setEnrolling(null)} className="w-full rounded-full border border-border py-2.5 font-semibold">Cancel</button>
        </section>
      )}

      {enrolling === "face" && (
        <section className="rounded-2xl bg-card border border-border p-5 space-y-3">
          <h3 className="font-bold text-center">Enroll face recognition</h3>
          <FaceScanner onDone={(ok, snap) => ok && finish("face", snap)} />
          <button onClick={() => setEnrolling(null)} className="w-full rounded-full border border-border py-2.5 font-semibold">Cancel</button>
        </section>
      )}

      {!enrolling && (
        <section className="rounded-2xl bg-card border border-border overflow-hidden divide-y divide-border">
          <Row
            icon={<Fingerprint className="size-5 text-primary" />}
            title="Fingerprint unlock"
            desc="Approve sign-in and withdrawals with your fingerprint"
            on={bio.fingerprint}
            onEnable={() => setEnrolling("fingerprint")}
            onDisable={() => disable("fingerprint")}
          />
          <Row
            icon={<ScanFace className="size-5 text-primary" />}
            title="Face recognition"
            desc="Use a live face scan instead of your password"
            on={bio.face}
            onEnable={() => setEnrolling("face")}
            onDisable={() => disable("face")}
          />
        </section>
      )}

      {msg && <p className="text-sm text-primary font-medium">{msg}</p>}

      <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
        <ShieldCheck className="size-3.5 text-primary" /> Biometrics are stored on this device only.
      </p>
    </div>
  );
}

function Row({ icon, title, desc, on, onEnable, onDisable }: {
  icon: React.ReactNode; title: string; desc: string; on: boolean; onEnable: () => void; onDisable: () => void;
}) {
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-xs text-muted-foreground">{desc}</span>
      </span>
      {on ? (
        <button onClick={onDisable} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold">Disable</button>
      ) : (
        <button onClick={onEnable} className="rounded-full bg-primary text-primary-foreground px-3 py-1.5 text-xs font-semibold">Enable</button>
      )}
    </div>
  );
}
