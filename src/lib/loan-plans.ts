/** Informational loan tiers; these do not change membership or wallet eligibility. */
export const LOAN_PLANS = [
  { id: "basic", name: "Basic", limit: 5000, minBalance: 500, monthlyVolume: 0, verification: "Basic Verification", margin: "Standard Margin Rate" },
  { id: "elite", name: "Elite", limit: 25000, minBalance: 10000, monthlyVolume: 25000, verification: "Level 2 Verification", margin: "Reduced Margin Rate" },
  { id: "gold", name: "Gold", limit: 100000, minBalance: 50000, monthlyVolume: 100000, verification: "Advanced Verification", margin: "VIP Interest Rates" },
  { id: "diamond", name: "Diamond", limit: 500000, minBalance: 250000, monthlyVolume: 500000, verification: "Premium Verification", margin: "Lowest Margin Rates" },
] as const;