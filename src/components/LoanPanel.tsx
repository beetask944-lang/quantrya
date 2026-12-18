import { ArrowUpRight, BadgeCheck, Crown, Diamond, Landmark, MessageCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LOAN_PLANS } from "@/lib/loan-plans";
import { useState } from "react";
import { LoanApplicationForm } from "./LoanApplicationForm";
import { LoanApplications } from "./LoanApplications";

const icons = { basic: ShieldCheck, elite: BadgeCheck, gold: Crown, diamond: Diamond };
const usd = (value: number) => `$${value.toLocaleString("en-US")}`;

export function LoanPanel() {
  const [tier, setTier] = useState<typeof LOAN_PLANS[number]["id"] | null>(null);
  const [page, setPage] = useState(1);
  function contactSupport() {
    window.dispatchEvent(new CustomEvent("quantyra:open-live-chat"));
  }

  return (
    <section className="space-y-6 pb-4" aria-labelledby="loan-heading">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Landmark className="size-4" /><span>Account financing</span></div>
          <h1 id="loan-heading" className="overview-heading text-3xl">Loan</h1>
          <p className="max-w-xl text-sm text-muted-foreground">Explore loan limits and requirements across four account tiers.</p>
        </div>
        <Button variant="outline" onClick={contactSupport}><MessageCircle className="size-4" />Contact support</Button>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {LOAN_PLANS.map(plan => {
          const Icon = icons[plan.id];
          return (
            <article key={plan.id} className={`loan-tier loan-tier-${plan.id} flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card`} aria-label={`${plan.name} loan plan`}>
              <div className="loan-tier-heading flex items-center gap-3 border-b border-border p-5">
                <span className="loan-tier-emblem grid size-12 shrink-0 place-items-center rounded-lg"><Icon className="size-7" strokeWidth={1.5} /></span>
                <h2 className="text-xl font-bold">{plan.name}</h2>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-medium text-muted-foreground">Maximum loan limit</p>
                <p className="mt-1 break-words text-3xl font-bold tabular-nums" dir="ltr">{usd(plan.limit)}</p>
                <dl className="my-6 space-y-4 border-y border-border py-5 text-sm">
                  <div className="space-y-1"><dt className="text-muted-foreground">Minimum balance</dt><dd className="font-semibold" dir="ltr">{usd(plan.minBalance)}+</dd></div>
                  <div className="space-y-1"><dt className="text-muted-foreground">Monthly trading volume</dt><dd className="font-semibold" dir="ltr">{usd(plan.monthlyVolume)}</dd></div>
                </dl>
                <ul className="mb-6 space-y-3 text-sm">
                  {[plan.verification, plan.margin].map(feature => <li key={feature} className="flex items-start gap-2"><BadgeCheck className="loan-tier-icon mt-0.5 size-4 shrink-0" /><span>{feature}</span></li>)}
                </ul>
                <Button className="mt-auto w-full whitespace-normal" onClick={() => setTier(plan.id)}>Apply for a loan<ArrowUpRight className="size-4 shrink-0" /></Button>
              </div>
            </article>
          );
        })}
      </div>
      <LoanApplications page={page} onPage={setPage} />
      {tier && <LoanApplicationForm key={tier} tier={tier} onClose={() => { setTier(null); setPage(1); }} />}
      <div className="flex items-start gap-3 border-t border-border pt-5 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" />
        <p>Loan availability, verification, interest rates and repayment terms must be confirmed with support. These limits are not an approved loan or a wallet credit.</p>
      </div>
    </section>
  );
}