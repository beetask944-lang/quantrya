import type { Json } from "@/integrations/supabase/types";

const errors: Record<string, string> = {
  NOT_AUTHORISED: "Please sign in with an authorised account.",
  LOAN_ALREADY_PENDING: "You already have a pending loan application.",
  LOAN_ALREADY_REVIEWED: "This application has already been reviewed. Refresh the queue.",
  LOAN_NOT_FOUND: "Loan application not found.",
  INVALID_LOAN_AMOUNT: "Enter an amount within the selected tier limit.",
};
export async function loanAction(token: string, action: string, payload: Json, adminOnly = false) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  if (adminOnly) {
    const { data: session } = await db.from("platform_sessions").select("email,role").eq("token", token).maybeSingle();
    if (!session || session.role !== "admin") throw new Error(errors["NOT_AUTHORISED"]);
    const { data: account } = await db.from("platform_accounts").select("role,status").eq("email", session.email).maybeSingle();
    if (!account || account.role !== "admin" || account.status !== "active") throw new Error(errors["NOT_AUTHORISED"]);
  }
  const { data, error } = await db.rpc("loan_application_action", { _token: token, _action: action, _payload: payload });
  if (error) throw new Error(errors[error.message] ?? "Could not update loan applications. Please retry.");
  return data;
}