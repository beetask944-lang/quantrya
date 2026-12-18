import { createServerFn } from "@tanstack/react-start";
import { readLiveQuotes } from "./quotes.server";
export type { Quote, QuoteMap } from "./quotes.server";
export const getLiveQuotes = createServerFn({ method: "GET" }).handler(async () => readLiveQuotes());
