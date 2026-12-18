// Membership levels. A user's level is derived from their total APPROVED
// deposits in the central database — never stored locally or editable by hand.
import { useEffect, useState } from "react";

export type MembershipLevel = {
  id: string;
  name: string;
  /** Total approved deposits (USD) required to reach this level. */
  threshold: number;
  tagline: string;
  /** Advertised daily return rate for the level, in percent. */
  dailyReturn: number;
  feeBadge: string;
  accent: string;
  popular?: boolean;
  benefits: string[];
  compare: {
    fees: string;
    withdrawals: string;
    aiInsights: string;
    aiBot: string;
    support: string;
    extras: string;
  };
};

export const MEMBERSHIP_LEVELS: MembershipLevel[] = [
  {
    id: "starter",
    name: "Starter",
    threshold: 0,
    tagline: "Begin your investment journey with the essentials.",
    dailyReturn: 0.5,
    feeBadge: "Standard trading fees",
    accent: "#64748b",
    benefits: ["Standard trading fees", "Access to core markets", "Real-time market data", "Email support"],
    compare: { fees: "Standard", withdrawals: "Within 72 hours", aiInsights: "1 a day", aiBot: "Up to $100 per trade", support: "Email support", extras: "Core markets" },
  },
  {
    id: "basic",
    name: "Basic",
    threshold: 500,
    tagline: "More tools. More opportunities.",
    dailyReturn: 3,
    feeBadge: "Standard trading fees",
    accent: "#16a34a",
    benefits: ["Flexible investing", "Withdrawals anytime", "AI market insights", "Portfolio tracking", "Personal account manager"],
    compare: { fees: "Standard", withdrawals: "Within 48 hours", aiInsights: "3 a day", aiBot: "Up to $500 per trade", support: "Standard support", extras: "Portfolio tracking" },
  },
  {
    id: "elite",
    name: "Elite",
    threshold: 3000,
    tagline: "Trade smarter with premium features.",
    dailyReturn: 7,
    feeBadge: "20% off trading fees",
    accent: "#2563eb",
    popular: true,
    benefits: ["Advanced trading tools", "Withdrawals anytime", "Priority support", "Market analysis & signals", "Personal account manager"],
    compare: { fees: "20% off", withdrawals: "Within 24 hours", aiInsights: "10 a day", aiBot: "Up to $3,000 per trade", support: "Priority support", extras: "Signals & analysis" },
  },
  {
    id: "gold",
    name: "Gold",
    threshold: 12000,
    tagline: "Advanced tools for greater potential.",
    dailyReturn: 15,
    feeBadge: "40% off trading fees",
    accent: "#d97706",
    benefits: ["Premium trading tools", "Withdrawals anytime", "Dedicated support", "Exclusive market insights", "Personal account manager"],
    compare: { fees: "40% off", withdrawals: "Within 12 hours", aiInsights: "30 a day", aiBot: "Up to $12,000 per trade", support: "Dedicated support", extras: "Exclusive insights" },
  },
  {
    id: "diamond",
    name: "Diamond",
    threshold: 50000,
    tagline: "The ultimate experience for serious investors.",
    dailyReturn: 25,
    feeBadge: "60% off trading fees",
    accent: "#0891b2",
    benefits: ["VIP trading tools", "Withdrawals anytime", "Dedicated account manager", "Priority support", "Exclusive events & bonuses"],
    compare: { fees: "60% off", withdrawals: "Same day", aiInsights: "100 a day", aiBot: "Up to $30,000 per trade", support: "Dedicated account manager", extras: "Events & bonuses" },
  },
];

/** The highest level whose threshold the approved-deposit total has reached. */
export function membershipLevelFor(approvedDeposits: number): MembershipLevel {
  let current = MEMBERSHIP_LEVELS[0];
  for (const level of MEMBERSHIP_LEVELS) if (approvedDeposits >= level.threshold) current = level;
  return current;
}

/** The next level above the current one, or null at the top. */
export function nextMembershipLevel(approvedDeposits: number): MembershipLevel | null {
  const current = membershipLevelFor(approvedDeposits);
  const idx = MEMBERSHIP_LEVELS.findIndex(l => l.id === current.id);
  return idx < MEMBERSHIP_LEVELS.length - 1 ? MEMBERSHIP_LEVELS[idx + 1] : null;
}

export function formatUsd(n: number): string {
  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

/** Total approved deposits (USD) for a user, polled from the central database. */
export function useApprovedDeposits(email: string) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const { getCloudToken } = await import("@/lib/demo-auth");
        const { listPayments } = await import("@/lib/balance.functions");
        const res = await listPayments({ data: { token: getCloudToken() } });
        if (!alive || !res.ok) return;
        const sum = res.payments
          .filter((p: any) => p.type === "deposit" && p.status === "approved" && (p.email ?? "").toLowerCase().trim() === email.toLowerCase().trim())
          .reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
        setTotal(sum);
      } catch { /* keep last known total */ }
    }
    void load();
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, 8000);
    return () => { alive = false; window.clearInterval(id); };
  }, [email]);
  return total;
}
