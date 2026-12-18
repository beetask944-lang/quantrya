import { createFileRoute } from "@tanstack/react-router";
import { LoanApplications } from "@/components/LoanApplications";

export const Route = createFileRoute("/admin/loans")({
  validateSearch: (search: Record<string, unknown>): { status?: string; page?: number } => ({
    ...(typeof search["status"] === "string" ? { status: search["status"] } : {}),
    ...(Number.isFinite(Number(search["page"])) ? { page: Number(search["page"]) } : {}),
  }),
  head: () => ({ meta: [
    { title: "Loan Applications — Quantyra Admin" },
    { name: "description", content: "Review Quantyra loan applicants, requested tiers and amounts, and approve or decline applications." },
    { property: "og:title", content: "Loan Applications — Quantyra Admin" },
    { property: "og:description", content: "Review and manage Quantyra loan applications." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex,nofollow" },
  ] }),
  component: AdminLoans,
});
function AdminLoans() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const status = search.status === "approved" || search.status === "declined" || search.status === "all" ? search.status : "pending";
  const page = Math.max(1,Math.min(40001,Math.trunc(search.page ?? 1)));
  return <div className="mx-auto max-w-7xl space-y-5">
    <div><h1 className="text-2xl font-bold">Loan Applications</h1><p className="mt-1 text-sm text-muted-foreground">Review applicant details, requested tiers and loan amounts.</p></div>
    <div className="flex flex-wrap gap-2" aria-label="Application status filters">{(["pending","approved","declined","all"] as const).map(value => <button key={value} aria-pressed={status===value} className={`rounded-md border border-border px-4 py-2 text-sm font-medium ${status===value ? "bg-primary text-primary-foreground" : "bg-card"}`} onClick={() => navigate({search:{status:value,page:1}})}>{{pending:"Pending",approved:"Approved",declined:"Declined",all:"All applications"}[value]}</button>)}</div>
    <LoanApplications admin status={status} page={page} onPage={next => navigate({search:{status,page:next}})} />
  </div>;
}