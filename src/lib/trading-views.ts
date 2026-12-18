export const BASIC_TRADING_VIEWS = ["all", "forex", "crypto", "commodities", "stocks", "agriculture", "real-estate"] as const;
export const ADVANCED_TRADING_VIEWS = ["forex", "crypto", "commodities", "stocks", "mining", "staking"] as const;
export function hasAdvancedBot(advanced: boolean, view: string): boolean {
  return advanced && ADVANCED_TRADING_VIEWS.some(category => category === view);
}
export function tradingViews(advanced: boolean): readonly string[] {
  return advanced ? ADVANCED_TRADING_VIEWS : BASIC_TRADING_VIEWS;
}