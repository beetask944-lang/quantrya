import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { submitLoanApplication } from "@/lib/loan-applications.functions";
import { loanRequestSchema } from "@/lib/loan-applications";
import { LOAN_PLANS } from "@/lib/loan-plans";
import { useLoanApplications } from "./LoanApplications";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";

export function LoanApplicationForm({ tier, onClose }: { tier: typeof LOAN_PLANS[number]["id"]; onClose: () => void }) {
  const plan = LOAN_PLANS.find(p => p.id === tier)!;
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [error, setError] = useState("");
  const requestKey = useRef<string | undefined>(undefined);
  const lock = useRef(false);
  const query = useLoanApplications();
  const client = useQueryClient();
  const submit = useServerFn(submitLoanApplication);
  const mutation = useMutation({ mutationFn: submit, onSuccess: () => {
    client.invalidateQueries({ queryKey: ["loan-applications"] }); onClose();
  }, onSettled: () => { lock.current = false; } });
  const pending = query.data?.rows.some(row => row.status === "pending");
  return <Dialog open onOpenChange={open => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto">
      <DialogTitle>Apply for a loan</DialogTitle>
      <DialogDescription>Submit your requested amount and purpose. Your application will appear as Pending.</DialogDescription>
      <form className="space-y-4" onSubmit={e => {
        e.preventDefault(); if (lock.current || !query.token) return;
        requestKey.current ??= crypto.randomUUID();
        const parsed = loanRequestSchema.safeParse({token:query.token,requestKey:requestKey.current,tier,amount:Number(amount),purpose});
        if (!parsed.success) { setError("Enter an amount within the selected tier limit."); return; }
        setError(""); lock.current = true; mutation.mutate({data:parsed.data});
      }}>
        <div className="rounded-md bg-muted p-3 text-sm"><span>Requested tier</span>: <strong>{plan.name}</strong><p className="mt-1"><span>Maximum loan limit</span>: <span dir="ltr">USD {plan.limit.toLocaleString()}</span></p></div>
        <div><label htmlFor="loan-amount" className="text-sm font-medium">Requested amount (USD)</label><input id="loan-amount" type="number" inputMode="decimal" required min="0.01" max={plan.limit} step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-background p-3 text-sm" /></div>
        <div><label htmlFor="loan-purpose" className="text-sm font-medium">Purpose (optional)</label><textarea id="loan-purpose" maxLength={500} value={purpose} onChange={e => setPurpose(e.target.value)} className="mt-1 min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm" /></div>
        <p className="text-xs text-muted-foreground">Your account name, email, username and phone number accompany the application. Submitting does not change your wallet balance.</p>
        {pending && <p role="status" className="text-sm text-muted-foreground">You already have a pending loan application.</p>}
        {(error || mutation.error) && <p role="alert" className="text-sm text-destructive">{error || mutation.error?.message}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>Cancel</Button><Button type="submit" disabled={mutation.isPending || !query.token || pending}>{mutation.isPending ? "Submitting…" : "Submit application"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}