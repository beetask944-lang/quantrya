export type Benefit = {
  slug: string;
  title: string;
  summary: string;
  img: string;
  alt: string;
  body: string[];
  highlights: string[];
};

export const BENEFITS: Benefit[] = [
  {
    slug: "trade-global-markets",
    title: "Trade Global Markets",
    summary:
      "Access Forex, Crypto, Commodities, Indices, and more with fast execution and powerful trading tools.",
    img: "/images/slides/slide-32.png",
    alt: "Multi-screen trading desk showing global market charts and instruments",
    body: [
      "One account gives you access to the world's most traded markets. Move between currency pairs, digital assets, metals, energy and global indices without switching platforms.",
      "Orders are routed for fast execution so the price you see is the price you act on, even when markets move quickly.",
    ],
    highlights: [
      "Forex majors, minors and crosses",
      "Crypto including BTC, ETH, USDT and BNB",
      "Commodities such as gold, silver and crude oil",
      "Global indices and popular stocks",
    ],
  },
  {
    slug: "trade-with-confidence",
    title: "Trade With Confidence",
    summary:
      "Protect your account with secure technology designed to keep your trading activity and funds safe.",
    img: "/images/slides/slide-29.png",
    alt: "Multi-layered account protection workflow diagram",
    body: [
      "Security is layered through every step of your journey — from login, to data in transit, to the moment funds move.",
      "Continuous monitoring flags unusual activity, and every withdrawal passes through verification before it is released.",
    ],
    highlights: [
      "Two-factor authentication on every login",
      "Encrypted data transmission end to end",
      "Real-time monitoring for suspicious activity",
      "Verification loop on all fund movements",
    ],
  },
  {
    slug: "powerful-tools-simple-experience",
    title: "Powerful Tools, Simple Experience",
    summary:
      "Analyze markets, manage positions, and execute trades with intuitive tools built for traders of every level.",
    img: "/images/slides/slide-31.png",
    alt: "Trader analysing markets across multiple Quantyra trading screens",
    body: [
      "Depth when you want it, simplicity when you don't. Charts, order tickets and position management sit side by side in a layout that stays readable.",
      "Whether you are placing your first trade or running several positions at once, the workflow stays the same: find the market, size the trade, execute.",
    ],
    highlights: [
      "Live charts with clear price action",
      "Fast buy and sell order tickets",
      "Search across every asset class",
      "Duration-based trades with payout preview",
    ],
  },
  {
    slug: "stay-in-control",
    title: "Stay in Control",
    summary:
      "Monitor your positions, track your performance, and manage your portfolio from one seamless trading platform.",
    img: "/images/slides/slide-30.png",
    alt: "Mobile portfolio and performance dashboards",
    body: [
      "Your portfolio, profit and open exposure are always one tap away — on desktop or on the phone in your pocket.",
      "Track accruing profit on every position, review performance over time, and close or collect the moment you are ready.",
    ],
    highlights: [
      "Live profit and loss on open positions",
      "Performance history at a glance",
      "Collect matured trades in one tap",
      "Wallet, deposits and withdrawals in one place",
    ],
  },
  {
    slug: "discover-more-opportunities",
    title: "Discover More Opportunities",
    summary:
      "Explore global markets and find new trading opportunities with the tools and insights you need to make informed decisions.",
    img: "/images/slides/slide-33.png",
    alt: "Analysts reviewing market opportunities on large trading displays",
    body: [
      "Markets never stand still. Quantyra surfaces movement across asset classes so you can spot where the activity is before you commit capital.",
      "Combine market views with staking and mining options to keep your capital working even between trades.",
    ],
    highlights: [
      "Cross-market movers and heatmaps",
      "Staking pools with flexible and locked terms",
      "Cloud mining contracts with daily rewards",
      "Referral rewards for growing your network",
    ],
  },
];

export const getBenefit = (slug: string) => BENEFITS.find((b) => b.slug === slug);
