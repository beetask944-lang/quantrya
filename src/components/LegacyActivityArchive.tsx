import { useEffect, useState } from "react";
import { Archive, AlertTriangle } from "lucide-react";
import { getCloudToken } from "@/lib/demo-auth";
import {
  getLegacyHistoryArchive,
  type LegacyHistoryArchive,
  type LegacyHistorySection,
} from "@/lib/legacy-history.functions";

const SECTION_TITLE: Record<LegacyHistorySection, string> = {
  transactions: "Imported transaction history",
  trades: "Imported trade and investment history",
  chat: "Previous customer-service conversation",
};

export function LegacyActivityArchive({
  email,
  section,
}: {
  email: string;
  section: LegacyHistorySection;
}) {
  const [archive, setArchive] = useState<LegacyHistoryArchive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const token = getCloudToken();
    if (!token) {
      setArchive(null);
      setLoading(false);
      setError("");
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setError("");
    void getLegacyHistoryArchive({ data: { token, email } })
      .then((result) => {
        if (cancelled) return;
        setArchive(result.archive);
      })
      .catch(() => {
        if (!cancelled) setError("Imported history could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [email]);

  if (loading)
    return (
      <p className="text-xs text-muted-foreground" role="status">
        Loading imported history…
      </p>
    );
  if (error)
    return (
      <p className="text-xs text-destructive" role="alert">
        {error}
      </p>
    );
  if (!archive) return null;

  const pageNumbers = new Set(archive.sections[section]);
  const pages = archive.pages.filter((page) => pageNumbers.has(page.pageNumber));
  if (!pages.length) return null;

  return (
    <details
      open={section === "chat"}
      className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
        <Archive className="size-4 text-amber-600" />
        {SECTION_TITLE[section]}
        <span className="ml-auto rounded-full border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
          Read-only archive
        </span>
      </summary>
      <div className="mt-3 space-y-3">
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-background/70 p-3 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <p>
            This is a historical snapshot from a supplied PDF, not verified live activity. It does
            not change balances, settlements, or the current support conversation. Statements in the
            archived chat are not current guidance.
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Source: <span translate="no">{archive.sourceName}</span> · Generated{" "}
          {new Date(archive.sourceGeneratedAt).toLocaleString()}
        </p>
        <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-border bg-background p-3">
          {pages.map((page) => (
            <article key={page.pageNumber}>
              <h4 className="mb-1 text-xs font-semibold text-muted-foreground">
                Source report page {page.pageNumber}
              </h4>
              <pre
                translate="no"
                className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-foreground"
              >
                {page.text}
              </pre>
            </article>
          ))}
        </div>
      </div>
    </details>
  );
}
