import { useEffect, useState, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCloudToken } from "@/lib/demo-auth";
import { listLoanApplications, decideLoanApplication } from "@/lib/loan-applications.functions";
import { LOAN_PLANS } from "@/lib/loan-plans";
import { loanStatusLabel, type LoanApplication } from "@/lib/loan-applications";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function useLoanApplications(admin = false, status: "all" | "pending" | "approved" | "declined" = "all", page = 1) {
  const [token, setToken] = useState<string>();
  useEffect(() => { setToken(getCloudToken()); }, []);
  const list = useServerFn(listLoanApplications);
  const query = useQuery({ queryKey: ["loan-applications", token, admin, status, page],
    queryFn: () => list({ data: { token: token!, admin, status, page } }), enabled: !!token,
    refetchInterval: 5000, staleTime: 0,
  });
  return { ...query, token };
}

export function LoanApplications({ admin = false, status = "all", page = 1, onPage }: {
  admin?: boolean; status?: "all" | "pending" | "approved" | "declined"; page?: number; onPage?: (page: number) => void;
}) {
  const query = useLoanApplications(admin, status, page);
  const client = useQueryClient();
  const decide = useServerFn(decideLoanApplication);
  const [selected, setSelected] = useState<{ row: LoanApplication; status: "approved" | "declined" } | null>(null);
  const [note, setNote] = useState("");
  const lock = useRef(false);
  const mutation = useMutation({ mutationFn: decide, onSuccess: () => {
    setSelected(null); setNote(""); client.invalidateQueries({ queryKey: ["loan-applications"] });
  }, onSettled: () => { lock.current = false; } });
  const total = query.data?.total ?? 0;
  return (
    <section className="space-y-4" aria-label={admin ? "Loan application queue" : "My loan applications"}>
      {!admin && <h2 className="text-lg font-bold">My loan applications</h2>}
      {!query.token && <p className="text-sm text-muted-foreground">Please sign in to view loan applications.</p>}
      {query.token && query.isPending && <p role="status">Loading applications…</p>}
      {query.error && <div role="alert" className="text-sm text-destructive"><p>{query.error.message}</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>}
      {query.data && !query.data.rows.length && <div className="rounded-lg border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">No loan applications found.</div>}
      <div className="space-y-3">
        {query.data?.rows.map(row => (
          <article key={row.id} className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5" aria-label={`Loan application ${row.id}`}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0 space-y-1">
                <h3 className="font-bold" translate="no">{row.applicant_name || row.applicant_username}</h3>
                <p className="break-all text-sm text-muted-foreground" translate="no">{row.email}</p>
                <p className="text-sm" translate="no">{row.applicant_username} · {row.applicant_phone || "—"}</p>
                <p className="break-all font-mono text-[10px] text-muted-foreground" translate="no">{row.id}</p>
              </div>
              <dl className="grid min-w-0 grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">Requested tier</dt><dd className="font-semibold">{LOAN_PLANS.find(p => p.id === row.tier)?.name}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Requested amount</dt><dd className="font-semibold" dir="ltr">USD {row.amount.toLocaleString(undefined,{minimumFractionDigits:2})}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Submitted</dt><dd className="text-xs">{new Date(row.created_at).toLocaleString()}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Status</dt><dd className={`font-semibold ${row.status === "declined" ? "text-destructive" : row.status === "approved" ? "text-primary" : "text-muted-foreground"}`}>{loanStatusLabel[row.status]}</dd></div>
              </dl>
              {admin && row.status === "pending" && <div className="flex flex-wrap items-start gap-2"><Button disabled={mutation.isPending} onClick={() => { mutation.reset(); setSelected({row,status:"approved"}); setNote(""); }}>Approve</Button><Button disabled={mutation.isPending} variant="outline" onClick={() => { mutation.reset(); setSelected({row,status:"declined"}); setNote(""); }}>Decline</Button></div>}
            </div>
            {row.purpose && <div className="mt-3 border-t border-border pt-3 text-sm"><span className="text-xs text-muted-foreground">Purpose</span><p className="whitespace-pre-wrap break-words" translate="no">{row.purpose}</p></div>}
            {row.reviewed_at && <div className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground"><span>Reviewed</span> <span>{new Date(row.reviewed_at).toLocaleString()}</span>{admin && <span className="break-all" translate="no"> · {row.reviewed_by}</span>}{row.review_note && <p className="whitespace-pre-wrap break-words" translate="no">{row.review_note}</p>}</div>}
          </article>
        ))}
      </div>
      {onPage && <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{total} <span>applications</span></span><div className="flex items-center gap-2"><Button variant="outline" disabled={page<=1} onClick={() => onPage(page-1)}>Previous</Button><span>{page} / {Math.max(1,Math.ceil(total/25))}</span><Button variant="outline" disabled={page*25>=total} onClick={() => onPage(page+1)}>Next</Button></div></div>}
      {selected && <Dialog open onOpenChange={open => { if (!open && !mutation.isPending) setSelected(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>{selected.status === "approved" ? "Approve application" : "Decline application"}</DialogTitle>
        <p className="my-3 text-sm" translate="no">{selected.row.applicant_name} · {selected.row.tier} · USD {selected.row.amount.toLocaleString()}</p>
        <DialogDescription>This decision updates the application only. It does not credit or deduct wallet funds.</DialogDescription>
        <label className="text-sm font-medium" htmlFor="loan-review-note">Review note (optional)</label>
        <textarea id="loan-review-note" maxLength={500} value={note} onChange={e => setNote(e.target.value)} className="mt-2 min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm" />
        {mutation.error && <p role="alert" className="my-2 text-sm text-destructive">{mutation.error.message}</p>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="outline" disabled={mutation.isPending} onClick={() => setSelected(null)}>Cancel</Button><Button disabled={mutation.isPending || !query.token} onClick={() => {
          if (lock.current || !query.token) return; lock.current = true;
          mutation.mutate({data:{token:query.token,id:selected.row.id,status:selected.status,note}});
        }}>{mutation.isPending ? "Saving…" : "Confirm decision"}</Button></div>
      </DialogContent></Dialog>}
    </section>
  );
}