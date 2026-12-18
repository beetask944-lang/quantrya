import { productImagePath, savedProductImageUrl } from "./product-image-access.ts";

const symbolGroups: Record<string, string[]> = {
  stocks: ["AAPL", "AMZN", "TSLA", "NVDA", "MSFT", "VNQ", "SCHH", "REET"],
  crypto: [
    "BTC/USDT",
    "ETH/USDT",
    "USDT/USD",
    "BNB/USDT",
    "SOL/USDT",
    "XRP/USDT",
    "ADA/USDT",
    "DOGE/USDT",
    "TON/USDT",
    "MATIC/USDT",
    "LTC/USDT",
    "XMR/USDT",
  ],
  forex: [
    "EUR/USD",
    "GBP/USD",
    "USD/JPY",
    "USD/CHF",
    "AUD/USD",
    "USD/CAD",
    "NZD/USD",
    "USD/KES",
    "USD/ZAR",
    "EUR/GBP",
    "EUR/JPY",
    "GBP/JPY",
    "EUR/CHF",
    "AUD/JPY",
    "EUR/AUD",
    "GBP/CHF",
    "EUR/CAD",
    "USD/SGD",
    "USD/HKD",
    "USD/CNY",
    "USD/INR",
    "USD/NOK",
    "USD/SEK",
    "USD/MXN",
    "USD/TRY",
    "USD/AED",
    "USD/SAR",
    "USD/NGN",
    "USD/GHS",
    "USD/TZS",
    "USD/UGX",
    "EUR",
    "USD",
    "GBP",
    "JPY",
    "CHF",
    "AUD",
    "CAD",
    "NZD",
    "KES",
    "ZAR",
    "SGD",
    "HKD",
    "CNY",
    "INR",
    "NOK",
    "SEK",
    "MXN",
    "TRY",
    "AED",
    "SAR",
    "NGN",
    "GHS",
    "TZS",
    "UGX",
  ],
  commodities: [
    "XAU/USD",
    "XAG/USD",
    "XPT/USD",
    "WTI",
    "BRENT",
    "NATGAS",
    "COPPER",
    "COFFEE",
    "COCOA",
    "WHEAT",
  ],
};

const commodityImages: Record<string, string> = {
  "XAU/USD": "/images/commodities/gold.png",
  "XAG/USD": "/images/commodities/silver.png",
  "XPT/USD": "/images/commodities/platinum.png",
  WTI: "/images/commodities/wti.png",
  BRENT: "/images/commodities/brent.png",
  NATGAS: "/images/commodities/natgas.png",
  COPPER: "/images/commodities/copper.png",
  COFFEE: "/images/commodities/coffee.png",
  COCOA: "/images/commodities/cocoa.png",
  WHEAT: "/images/commodities/wheat.png",
};

const categoryImages = {
  crypto: "/images/categories/invest-crypto.jpg",
  forex: "/images/categories/invest-forex.jpg",
  stocks: "/images/categories/invest-stocks.jpg",
  commodities: "/images/categories/invest-commodities.jpg",
  agriculture: "/images/categories/invest-agriculture.jpg",
  "real-estate": "/images/categories/invest-real-estate.jpg",
} as const;

export const productImages: Record<string, string> = Object.fromEntries(
  Object.entries(symbolGroups).flatMap(([category, symbols]) =>
    symbols.map((symbol) => [
      symbol,
      commodityImages[symbol] ?? `/images/products/${symbol.toLowerCase().replace("/", "-")}.jpg`,
    ]),
  ),
);

export function isAllowedProductImage(value: string) {
  if (productImagePath(value)) return true;
  if (/^\/images\/[a-z0-9/_-]+\.(?:avif|jpe?g|png|svg|webp)$/i.test(value)) return true;
  if (value.startsWith("/api/public/product-image?")) {
    try {
      const path = new URL(value, "https://quantyra.invalid").searchParams.get("path") ?? "";
      return !!productImagePath(`storage:${path}`);
    } catch {
      return false;
    }
  }

  const configuredOrigin = import.meta.env?.VITE_SUPABASE_URL;
  if (!configuredOrigin) return false;
  try {
    const imageUrl = new URL(value);
    const supabaseUrl = new URL(configuredOrigin);
    return (
      imageUrl.origin === supabaseUrl.origin &&
      imageUrl.pathname.startsWith("/storage/v1/object/sign/investment-products/")
    );
  } catch {
    return false;
  }
}

export function safeProductImageSource(value: string) {
  return savedProductImageUrl(value) || (isAllowedProductImage(value) ? value : "");
}

type ProductInstrumentImage = {
  sym: string;
  photo?: string;
  cls?: "forex" | "crypto" | "commodities" | "stocks";
  investmentCategory?:
    "forex" | "crypto" | "commodities" | "stocks" | "agriculture" | "real-estate";
};

export function productImageFallback(instrument: ProductInstrumentImage) {
  const category =
    instrument.investmentCategory ??
    (instrument.cls === "commodities" ? "commodities" : instrument.cls) ??
    "crypto";
  return productImages[instrument.sym] ?? categoryImages[category];
}

export function productCategoryPhoto(instrument: ProductInstrumentImage) {
  const category =
    instrument.investmentCategory ??
    (instrument.cls === "commodities" ? "commodities" : instrument.cls);
  if (category === "forex" || category === "crypto") return categoryImages[category];
  if (category === "agriculture" || ["COFFEE", "COCOA", "WHEAT"].includes(instrument.sym)) {
    return categoryImages.agriculture;
  }
  if (category === "commodities") {
    if (["WTI", "BRENT", "NATGAS"].includes(instrument.sym)) return "/images/categories/invest-energy.svg";
    return categoryImages.commodities;
  }
  return undefined;
}

export function productPhoto(instrument: ProductInstrumentImage) {
  const image = instrument.photo?.trim();
  if (image) {
    const source = safeProductImageSource(image);
    if (source) return source;
  }
  return productImageFallback(instrument);
}
