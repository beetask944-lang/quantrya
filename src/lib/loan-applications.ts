import { z } from "zod";
import { LOAN_PLANS } from "./loan-plans";

export const loanStatus = z.enum(["pending", "approved", "declined"]);
export const loanTier = z.enum(["basic", "elite", "gold", "diamond"]);
export const loanRequestSchema = z.object({
  token: z.string().uuid(), requestKey: z.string().uuid(), tier: loanTier,
  amount: z.number().finite().positive(), purpose: z.string().trim().max(500),
}).refine(value => value.amount <= LOAN_PLANS.find(plan => plan.id === value.tier)!.limit, {
  message: "Requested amount exceeds the tier limit.", path: ["amount"],
});
export const loanDecisionSchema = z.object({
  token: z.string().uuid(), id: z.string().uuid(), status: z.enum(["approved", "declined"]), note: z.string().trim().max(500),
});
export const loanRowSchema = z.object({
  id: z.string().uuid(), email: z.string(), applicant_name: z.string(), applicant_username: z.string(), applicant_phone: z.string(),
  tier: loanTier, amount: z.coerce.number(), purpose: z.string(), status: loanStatus, created_at: z.string(),
  reviewed_at: z.string().nullable(), reviewed_by: z.string().nullable(), review_note: z.string(),
});
export const loanListSchema = z.object({ rows: z.array(loanRowSchema), total: z.coerce.number() });
export type LoanApplication = z.infer<typeof loanRowSchema>;
export const loanStatusLabel = { pending: "Pending", approved: "Approved", declined: "Declined" } as const;