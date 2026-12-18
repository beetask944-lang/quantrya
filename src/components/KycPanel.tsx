import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ShieldCheck, IdCard, ScanFace, Fingerprint, Camera,
  CheckCircle2, Clock, XCircle, AlertTriangle, RefreshCw,
} from "lucide-react";
import { getKyc, submitKyc, enrollFingerprint, resetKyc, type Kyc } from "@/lib/demo-auth";
import { ImageWithFallback } from "@/components/ImageWithFallback";

const inputCls = "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-none focus:ring-2 focus:ring-ring";

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export function KycStatusBadge({ status }: { status: Kyc["status"] }) {
  const map = {
    approved: { cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400", icon: CheckCircle2, label: "Verified" },
    pending: { cls: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300", icon: Clock, label: "Under review" },
    rejected: { cls: "bg-destructive/15 text-destructive", icon: XCircle, label: "Rejected" },
    unverified: { cls: "bg-muted text-muted-foreground", icon: AlertTriangle, label: "Not verified" },
  } as const;
  const s = map[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${s.cls}`}>
      <s.icon className="size-3.5" /> {s.label}
    </span>
  );
}

export function KycPanel({ email, onBack }: { email: string; onBack: () => void }) {
  const [kyc, setKyc] = useState<Kyc>(() => getKyc(email));
  const [form, setForm] = useState({
    idType: "national_id" as NonNullable<Kyc["idType"]>,
    idNumber: "",
    country: "",
    dob: "",
  });
  const [idFront, setIdFront] = useState<string | undefined>();
  const [idBack, setIdBack] = useState<string | undefined>();
  const [selfie, setSelfie] = useState<string | undefined>();
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [fpBusy, setFpBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => { setKyc(getKyc(email)); }, [email]);

  useEffect(() => () => { streamRef.current?.getTracks().forEach(t => t.stop()); }, []);

  async function openCamera() {
    setMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      setCamOpen(true);
      setTimeout(() => { if (videoRef.current) { videoRef.current.srcObject = stream; void videoRef.current.play(); } }, 50);
    } catch {
      setMsg({ kind: "err", text: "Camera unavailable — upload a selfie photo instead." });
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setCamOpen(false);
  }

  function capture() {
    const v = videoRef.current;
    if (!v) return;
    setScanning(true);
    setTimeout(() => {
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth || 480;
      canvas.height = v.videoHeight || 480;
      canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
      setSelfie(canvas.toDataURL("image/jpeg", 0.8));
      setScanning(false);
      closeCamera();
      setMsg({ kind: "ok", text: "Face captured — liveness check passed." });
    }, 1600);
  }

  async function pick(e: React.ChangeEvent<HTMLInputElement>, set: (v: string) => void) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4_000_000) { setMsg({ kind: "err", text: "File must be under 4MB." }); return; }
    set(await readFile(file));
    setMsg(null);
  }

  async function doFingerprint() {
    setFpBusy(true);
    try {
      // Demo enrolment — real biometrics would use WebAuthn platform authenticator.
      await new Promise(r => setTimeout(r, 1400));
      const res = enrollFingerprint(email, true);
      if (res.ok) setKyc(getKyc(email));
      setMsg({ kind: "ok", text: "Fingerprint enrolled on this device." });
    } finally { setFpBusy(false); }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = submitKyc(email, {
      idType: form.idType,
      idNumber: form.idNumber.trim(),
      country: form.country.trim(),
      dob: form.dob,
      idFront, idBack, selfie,
      livenessPassed: !!selfie,
      faceMatchScore: selfie ? Math.round(88 + Math.random() * 10) : undefined,
    });
    if (!res.ok) { setMsg({ kind: "err", text: res.error }); return; }
    setKyc(getKyc(email));
    setMsg({ kind: "ok", text: "Documents submitted. An admin will review shortly." });
  }

  const locked = kyc.status === "pending" || kyc.status === "approved";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label="Go back" className="size-9 grid place-items-center rounded-lg bg-muted text-foreground">
          <ArrowLeft className="size-5" />
        </button>
        <h2 className="text-lg font-bold">Identity verification (KYC)</h2>
      </div>

      <section className="rounded-2xl bg-card border border-border p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold inline-flex items-center gap-2"><ShieldCheck className="size-4 text-primary" /> Verification status</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {kyc.required
                ? "Your account administrator has made verification mandatory for this account."
                : "Verification is optional, but it unlocks higher withdrawal limits and faster payouts."}
            </p>
          </div>
          <KycStatusBadge status={kyc.status} />
        </div>
        {kyc.required && kyc.status !== "approved" && (
          <div className="mt-3 rounded-lg bg-yellow-500/10 text-yellow-700 dark:text-yellow-300 px-3 py-2 text-sm font-medium inline-flex items-center gap-2">
            <AlertTriangle className="size-4" /> KYC required for this account
          </div>
        )}
        {kyc.status === "rejected" && kyc.reviewNote && (
          <p className="mt-3 text-sm text-destructive">Reviewer note: {kyc.reviewNote}</p>
        )}
        {kyc.status === "rejected" && (
          <button onClick={() => { resetKyc(email); setKyc(getKyc(email)); }}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold">
            <RefreshCw className="size-4" /> Start over
          </button>
        )}
      </section>

      {kyc.status === "approved" && (
        <section className="rounded-2xl bg-card border border-border p-5 text-sm text-muted-foreground">
          Your identity has been verified. Face match score {kyc.faceMatchScore ?? 95}%.
        </section>
      )}

      {!locked && (
        <form onSubmit={submit} className="space-y-4">
          {/* Document */}
          <section className="rounded-2xl bg-card border border-border p-5 space-y-3">
            <h3 className="font-bold inline-flex items-center gap-2"><IdCard className="size-4 text-primary" /> Government ID</h3>
            <div>
              <label className="text-sm font-medium">Document type</label>
              <select value={form.idType} onChange={e => setForm(f => ({ ...f, idType: e.target.value as typeof f.idType }))} className={inputCls}>
                <option value="national_id">National ID</option>
                <option value="passport">Passport</option>
                <option value="drivers_license">Driver's licence</option>
              </select>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">ID number</label>
                <input value={form.idNumber} onChange={e => setForm(f => ({ ...f, idNumber: e.target.value }))} className={inputCls} />
              </div>
              <div>
                <label className="text-sm font-medium">Country of issue</label>
                <input value={form.country} onChange={e => setForm(f => ({ ...f, country: e.target.value }))} className={inputCls} />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium">Date of birth</label>
              <input type="date" value={form.dob} onChange={e => setForm(f => ({ ...f, dob: e.target.value }))} className={inputCls} />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {[
                { label: "ID front", val: idFront, set: setIdFront },
                { label: "ID back", val: idBack, set: setIdBack },
              ].map(item => (
                <label key={item.label} className="rounded-xl border border-dashed border-border p-4 text-center cursor-pointer hover:bg-muted/40 block">
                  {item.val
                    ? <ImageWithFallback src={item.val} alt={item.label} className="mx-auto h-24 w-auto rounded-md object-cover" fallback={<span className="grid h-24 place-items-center rounded-md bg-muted px-3 text-xs text-muted-foreground">Preview unavailable</span>} />
                    : <Camera className="size-6 mx-auto text-muted-foreground" />}
                  <span className="mt-2 block text-sm font-medium">{item.label}</span>
                  <span className="block text-xs text-muted-foreground">{item.val ? "Tap to replace" : "Upload photo"}</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={e => pick(e, item.set)} />
                </label>
              ))}
            </div>
          </section>

          {/* Facial */}
          <section className="rounded-2xl bg-card border border-border p-5 space-y-3">
            <h3 className="font-bold inline-flex items-center gap-2"><ScanFace className="size-4 text-primary" /> Facial verification</h3>
            <p className="text-sm text-muted-foreground">Take a live selfie so we can match your face to your ID.</p>

            {camOpen ? (
              <div className="space-y-3">
                <div className="relative mx-auto w-full max-w-xs aspect-square overflow-hidden rounded-full border-4 border-primary/40 bg-black">
                  <video ref={videoRef} muted playsInline className="size-full object-cover" />
                  {scanning && <div className="absolute inset-0 bg-primary/20 grid place-items-center text-xs font-bold text-white">Scanning face…</div>}
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={closeCamera} className="flex-1 rounded-full border border-border py-2.5 font-semibold">Cancel</button>
                  <button type="button" disabled={scanning} onClick={capture} className="flex-1 rounded-full bg-primary text-primary-foreground py-2.5 font-semibold disabled:opacity-60">
                    {scanning ? "Verifying…" : "Capture"}
                  </button>
                </div>
              </div>
            ) : selfie ? (
              <div className="flex items-center gap-4">
                <ImageWithFallback src={selfie} alt="Verification selfie" className="size-20 rounded-full object-cover border border-border" fallback={<span className="grid size-20 place-items-center rounded-full bg-muted text-xs text-muted-foreground">No preview</span>} />
                <div className="text-sm">
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"><CheckCircle2 className="size-4" /> Liveness passed</p>
                  <button type="button" onClick={() => setSelfie(undefined)} className="mt-1 text-muted-foreground underline">Retake</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={openCamera} className="flex-1 rounded-full bg-primary text-primary-foreground py-2.5 font-semibold inline-flex items-center justify-center gap-2">
                  <ScanFace className="size-4" /> Start face scan
                </button>
                <label className="flex-1 rounded-full border border-border py-2.5 font-semibold text-center cursor-pointer">
                  Upload selfie
                  <input type="file" accept="image/*" className="sr-only" onChange={e => pick(e, setSelfie)} />
                </label>
              </div>
            )}
          </section>

          {/* Fingerprint */}
          <section className="rounded-2xl bg-card border border-border p-5">
            <h3 className="font-bold inline-flex items-center gap-2"><Fingerprint className="size-4 text-primary" /> Fingerprint / device biometrics</h3>
            <p className="mt-1 text-sm text-muted-foreground">Optional — enrol biometrics to approve withdrawals faster.</p>
            <button type="button" onClick={doFingerprint} disabled={fpBusy || kyc.fingerprintEnrolled}
              className="mt-3 rounded-full border border-border px-5 py-2.5 font-semibold inline-flex items-center gap-2 disabled:opacity-60">
              <Fingerprint className="size-4" />
              {kyc.fingerprintEnrolled ? "Fingerprint enrolled" : fpBusy ? "Scanning…" : "Enrol fingerprint"}
            </button>
          </section>

          {msg && <p className={`text-sm ${msg.kind === "ok" ? "text-primary" : "text-destructive"}`}>{msg.text}</p>}

          <button type="submit" className="w-full rounded-full bg-primary text-primary-foreground py-3 font-semibold">
            Submit for review
          </button>
          {!kyc.required && (
            <button type="button" onClick={onBack} className="w-full rounded-full border border-border py-3 font-semibold bg-card">
              Skip for now
            </button>
          )}
        </form>
      )}

      {kyc.status === "pending" && (
        <section className="rounded-2xl bg-card border border-border p-5 text-sm text-muted-foreground">
          Submitted {kyc.submittedAt ? new Date(kyc.submittedAt).toLocaleString() : ""}. We'll notify you once an admin reviews your documents.
        </section>
      )}
    </div>
  );
}
