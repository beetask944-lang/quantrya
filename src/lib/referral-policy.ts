import { membershipLevelFor } from "./membership";

export function normalizeReferralCode(code: unknown): string {
  return typeof code === "string" ? code.normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF-]/g, "").toUpperCase() : "";
}

export type ReferralPayment = { email: string; status: string; data: { type?: unknown; amount?: unknown } };

/** Membership uses only this referrer's centrally approved USD deposits. */
export function referralEligible(email: string, payments: ReferralPayment[]): boolean {
  const owner = email.trim().toLowerCase();
  const total = payments.reduce((sum, payment) => {
    if (payment.email.trim().toLowerCase() !== owner || payment.status !== "approved" || payment.data.type !== "deposit") return sum;
    const amount = Number(payment.data.amount);
    return sum + (Number.isFinite(amount) && amount > 0 ? amount : 0);
  }, 0);
  return membershipLevelFor(total).id !== "starter";
}