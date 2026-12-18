import { z } from "zod";
import { MEMBERSHIP_LEVELS, type MembershipLevel } from "./membership";

const text = z.string().trim().min(1).max(300);
export const membershipContentSchema = z.object({
  id: z.enum(["starter", "basic", "elite", "gold", "diamond"]),
  name: text.max(60),
  tagline: text,
  dailyReturn: z.number().finite().min(0).max(100),
  feeBadge: text,
  popular: z.boolean(),
  benefits: z.array(text).min(1).max(12),
  compare: z.object({ fees: text, withdrawals: text, aiInsights: text, aiBot: text, support: text, extras: text }),
}).strict();
export type MembershipContent = z.infer<typeof membershipContentSchema>;

export function defaultMembershipContent(): MembershipContent[] {
  return MEMBERSHIP_LEVELS.map(({ id, name, tagline, dailyReturn, feeBadge, popular, benefits, compare }) =>
    membershipContentSchema.parse({ id, name, tagline, dailyReturn, feeBadge, popular: !!popular, benefits: [...benefits], compare: { ...compare } }));
}

/** Presentation overrides never replace level IDs, eligibility thresholds or account balances. */
export function applyMembershipContent(content: MembershipContent[]): MembershipLevel[] {
  return MEMBERSHIP_LEVELS.map(level => {
    const saved = content.find(item => item.id === level.id);
    return saved ? { ...level, ...saved, id: level.id, threshold: level.threshold, accent: level.accent } : level;
  });
}