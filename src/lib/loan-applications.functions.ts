import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loanRequestSchema, loanDecisionSchema, loanListSchema, loanRowSchema } from "./loan-applications";

export const listLoanApplications = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), admin: z.boolean(), status: z.enum(["all", "pending", "approved", "declined"]), page: z.number().int().min(1).max(40001) }))
  .handler(async ({ data }) => {
    const { loanAction } = await import("./loan-applications.server");
    return loanListSchema.parse(await loanAction(data.token, "list", { status: data.status, offset: (data.page - 1) * 25 }, data.admin));
  });
export const submitLoanApplication = createServerFn({ method: "POST" })
  .inputValidator(loanRequestSchema)
  .handler(async ({ data }) => {
    const { loanAction } = await import("./loan-applications.server");
    return loanRowSchema.parse(await loanAction(data.token, "submit", { tier: data.tier, amount: data.amount, purpose: data.purpose, requestKey: data.requestKey }));
  });
export const decideLoanApplication = createServerFn({ method: "POST" })
  .inputValidator(loanDecisionSchema)
  .handler(async ({ data }) => {
    const { loanAction } = await import("./loan-applications.server");
    return loanRowSchema.parse(await loanAction(data.token, "decide", { id: data.id, status: data.status, note: data.note }, true));
  });