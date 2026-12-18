import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { listAccounts, decideKyc, setKycRequired, resetKyc, type Account } from "@/lib/demo-auth";
import { KycStatusBadge } from "@/components/KycPanel";
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  ScanFace,
  Fingerprint,
  IdCard,
  Search,
  ShieldCheck,
  Clock3,
} from "lucide-react";
import { ImageWithFallback } from "@/components/ImageWithFallback";

export const Route = createFileRoute("/admin/kyc")({
  head: () => ({
    meta: [
      { title: "KYC Verification \u2014 Quantyra Admin" },
      { name: "description", content: "KYC Verification for the Quantyra Trading platform." },
      { property: "og:title", content: "KYC Verification \u2014 Quantyra Admin" },
      {
        property: "og:description",
        content: "KYC Verification for the Quantyra Trading platform.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminKycPage,
});

type Filter = "all" | "pending" | "approved" | "rejected" | "unverified";

function AdminKycPage() {
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<Filter>("pending");
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const refresh = () => setTick((t) => t + 1);

  const accounts: Account[] = listAccounts().filter((a) => a.role === "user");
  const counts = {
    pending: accounts.filter((a) => (a.kyc?.status ?? "unverified") === "pending").length,
    approved: accounts.filter((a) => (a.kyc?.status ?? "unverified") === "approved").length,
    rejected: accounts.filter((a) => (a.kyc?.status ?? "unverified") === "rejected").length,
    unverified: accounts.filter((a) => (a.kyc?.status ?? "unverified") === "unverified").length,
  };
  const rows = accounts.filter((a) => {
    const status = a.kyc?.status ?? "unverified";
    const matchesFilter = filter === "all" || status === filter;
    const needle = query.trim().toLowerCase();
    const matchesQuery =
      !needle ||
      [a.name, a.username, a.email, a.kyc?.country].some((value) =>
        value?.toLowerCase().includes(needle),
      );
    return matchesFilter && matchesQuery;
  });
  const selected = rows.find((a) => a.email === selectedEmail) ?? rows[0];
  void tick;

  return (
    <div className="admin-kyc-page space-y-5 max-w-7xl">
      <div className="admin-page-heading">
        <div>
          <div className="admin-overview-eyebrow">Quantyra / Compliance</div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight">KYC verification</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review identity documents, verify accounts, and manage compliance status.
          </p>
        </div>
      </div>

      <div className="admin-page-stats">
        <KycStat
          label="Pending review"
          value={counts.pending}
          detail="Requires an administrator decision"
          tone="amber"
          icon={<Clock3 className="size-4" />}
        />
        <KycStat
          label="Verified users"
          value={counts.approved}
          detail="Identity checks approved"
          tone="green"
          icon={<ShieldCheck className="size-4" />}
        />
        <KycStat
          label="Rejected / resubmit"
          value={counts.rejected}
          detail="Returned for corrected documents"
          tone="coral"
          icon={<XCircle className="size-4" />}
        />
        <KycStat
          label="Mandatory KYC"
          value={accounts.filter((a) => a.kyc?.required).length}
          detail="Accounts requiring verification"
          tone="blue"
          icon={<ScanFace className="size-4" />}
        />
      </div>

      <div className="admin-kyc-layout">
        <section className="admin-kyc-queue admin-page-panel">
          <div className="admin-page-panel-heading">
            <div>
              <h2>Verification queue</h2>
              <p>Select an account to inspect its submission</p>
            </div>
          </div>
          <div className="admin-kyc-filter-row" role="tablist" aria-label="KYC status">
            {(
              [
                ["pending", "Pending", counts.pending],
                ["approved", "Verified", counts.approved],
                ["rejected", "Rejected", counts.rejected],
                ["unverified", "Not submitted", counts.unverified],
                ["all", "All", accounts.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`admin-page-filter ${filter === key ? "is-active" : ""}`}
              >
                {label}
                <span>{count}</span>
              </button>
            ))}
          </div>
          <label className="admin-page-search">
            <Search className="size-4" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, or country"
            />
          </label>
          <div className="admin-kyc-account-list">
            {rows.map((account) => {
              const status = account.kyc?.status ?? "unverified";
              const selectedRow = account.email === selected?.email;
              return (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => setSelectedEmail(account.email)}
                  className={`admin-kyc-account-row ${selectedRow ? "is-selected" : ""}`}
                >
                  <span className="admin-kyc-avatar">
                    {account.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase())
                      .join("")}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="admin-kyc-account-name">{account.name}</span>
                    <span className="admin-kyc-account-meta">
                      @{account.username} · {account.email}
                    </span>
                    <span className="admin-kyc-account-meta">
                      {account.kyc?.submittedAt
                        ? `Submitted ${new Date(account.kyc.submittedAt).toLocaleDateString()}`
                        : "No documents submitted"}
                    </span>
                  </span>
                  <KycStatusBadge status={status} />
                </button>
              );
            })}
            {rows.length === 0 && (
              <div className="admin-user-empty">No accounts match this filter.</div>
            )}
          </div>
        </section>

        <aside className="admin-kyc-inspector admin-page-panel">
          {selected ? (
            <KycInspector
              account={selected}
              note={notes[selected.email] ?? ""}
              onNoteChange={(value) =>
                setNotes((current) => ({ ...current, [selected.email]: value }))
              }
              onChanged={refresh}
            />
          ) : (
            <div className="admin-kyc-inspector-empty">
              <ScanFace className="size-8" />
              <strong>Select an account</strong>
              <span>Choose a user from the verification queue to inspect their details.</span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function KycStat({
  label,
  value,
  detail,
  tone,
  icon,
}: {
  label: string;
  value: number;
  detail: string;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <article className={`admin-page-stat admin-page-stat-${tone}`}>
      <div className="admin-page-stat-top">
        <span>{label}</span>
        <i>{icon}</i>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function KycInspector({
  account,
  note,
  onNoteChange,
  onChanged,
}: {
  account: Account;
  note: string;
  onNoteChange: (value: string) => void;
  onChanged: () => void;
}) {
  const kyc = account.kyc;
  const status = kyc?.status ?? "unverified";
  const docs = [
    ["Front of ID", kyc?.idFront],
    ["Back of ID", kyc?.idBack],
    ["Selfie", kyc?.selfie],
  ] as const;

  return (
    <>
      <div className="admin-page-panel-heading">
        <div>
          <h2>Identity document inspector</h2>
          <p>Review submitted profile information</p>
        </div>
        <KycStatusBadge status={status} />
      </div>
      <div className="admin-kyc-inspector-profile">
        <span className="admin-kyc-avatar admin-kyc-avatar-large">
          {account.name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join("")}
        </span>
        <div className="min-w-0">
          <strong>{account.name}</strong>
          <span>
            @{account.username} · {account.email}
          </span>
        </div>
      </div>
      <div className="admin-kyc-facts">
        <KycFact label="Document type" value={(kyc?.idType ?? "—").replace(/_/g, " ")} />
        <KycFact label="ID number" value={kyc?.idNumber || "—"} />
        <KycFact label="Document country" value={kyc?.country || "—"} />
        <KycFact
          label="Registration region"
          value={
            [
              account.registrationLocation?.city,
              account.registrationLocation?.region,
              account.registrationLocation?.country,
            ]
              .filter(Boolean)
              .join(" · ") || "—"
          }
        />
        <KycFact label="Date of birth" value={kyc?.dob || "—"} />
        <KycFact label="Liveness" value={kyc?.livenessPassed ? "Passed" : "Not run"} />
        <KycFact
          label="Face match"
          value={kyc?.faceMatchScore != null ? `${kyc.faceMatchScore}%` : "—"}
        />
        <KycFact
          label="Registration IP"
          value={account.registrationLocation?.ip || "Unavailable"}
        />
        <KycFact
          label="Submitted"
          value={kyc?.submittedAt ? new Date(kyc.submittedAt).toLocaleString() : "No submission"}
        />
      </div>
      <div className="admin-kyc-biometrics">
        <span>
          <Fingerprint className="size-4" />{" "}
          {kyc?.fingerprintEnrolled ? "Fingerprint enrolled" : "Fingerprint not enrolled"}
        </span>
        <span>
          <ScanFace className="size-4" />{" "}
          {kyc?.livenessPassed ? "Liveness passed" : "Liveness not run"}
        </span>
      </div>
      {kyc?.submittedAt ? (
        <div className="admin-kyc-document-grid">
          {docs.map(([label, src]) =>
            src ? (
              <figure key={label} className="admin-kyc-document">
                <ImageWithFallback
                  src={src}
                  alt={label}
                  className="admin-kyc-document-image"
                  fallback={
                    <span className="admin-kyc-document-fallback">
                      <IdCard className="size-5" /> Preview unavailable
                    </span>
                  }
                />
                <figcaption>{label}</figcaption>
              </figure>
            ) : null,
          )}
          {!docs.some(([, src]) => src) && (
            <div className="admin-kyc-no-documents">
              <IdCard className="size-5" /> No document images were attached.
            </div>
          )}
        </div>
      ) : (
        <div className="admin-kyc-no-documents">
          <IdCard className="size-5" /> This account has not submitted verification documents.
        </div>
      )}
      <label className="admin-kyc-mandatory-control">
        <span>
          <strong>Require KYC verification</strong>
          <small>Block access to restricted actions until verification is complete.</small>
        </span>
        <input
          type="checkbox"
          checked={!!kyc?.required}
          onChange={(event) => {
            setKycRequired(account.email, event.target.checked);
            onChanged();
          }}
        />
      </label>
      {status === "pending" && (
        <div className="admin-kyc-review-actions">
          <textarea
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            maxLength={500}
            placeholder="Reviewer note (shown to the user if rejected)"
          />
          <div>
            <button
              type="button"
              className="admin-kyc-approve"
              onClick={() => {
                decideKyc(account.email, true, note);
                onChanged();
              }}
            >
              <CheckCircle2 className="size-4" /> Approve KYC
            </button>
            <button
              type="button"
              className="admin-kyc-reject"
              onClick={() => {
                decideKyc(account.email, false, note || "Documents unclear.");
                onChanged();
              }}
            >
              <XCircle className="size-4" /> Reject with note
            </button>
          </div>
        </div>
      )}
      {status !== "pending" && kyc?.submittedAt && (
        <button
          type="button"
          className="admin-kyc-reset"
          onClick={() => {
            resetKyc(account.email);
            onChanged();
          }}
        >
          <RefreshCw className="size-4" /> Reset verification
        </button>
      )}
    </>
  );
}

function KycFact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
