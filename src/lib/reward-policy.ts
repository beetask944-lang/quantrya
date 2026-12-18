export const REWARD_TYPES = ["bonus", "cashback", "referral", "loyalty", "promo", "profit"] as const;
export type RewardActor = { email: string; role: string };
export function requireRewardOwner(actor: RewardActor | null, email: string) {
  if (!actor || (actor.role !== "admin" && actor.email.trim().toLowerCase() !== email.trim().toLowerCase())) {
    throw new Error("Not authorised.");
  }
}
export function rewardCredit(status: string, amount: number) {
  if (status !== "assigned") return 0;
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid reward amount.");
  return Math.round(amount * 100) / 100;
}