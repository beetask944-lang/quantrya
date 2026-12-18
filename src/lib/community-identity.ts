import { getCountries } from "libphonenumber-js";

export type PublicCommunityIdentity = {
  countryCode?: string;
  avatar?: string;
};

// These identities belong only to the existing generated feed, never account records.
export const GENERATED_TRADERS = [
  { trader: "Amani Mwangi", countryCode: "KE" },
  { trader: "Cynthia Wairimu", countryCode: "KE" },
  { trader: "Brian Otieno", countryCode: "KE" },
  { trader: "Esther Njeri", countryCode: "KE" },
  { trader: "David Kiprop", countryCode: "KE" },
  { trader: "Felix Omondi", countryCode: "KE" },
  { trader: "Zainab Ali", countryCode: "KE" },
  { trader: "Peter Kamau", countryCode: "KE" },
  { trader: "Grace Achieng", countryCode: "KE" },
  { trader: "Samuel Mutiso", countryCode: "KE" },
  { trader: "Leila Hassan", countryCode: "KE" },
  { trader: "Noah Kimani", countryCode: "KE" },
  { trader: "Priya Shah", countryCode: "IN" },
  { trader: "Hugo Martins", countryCode: "PT" },
  { trader: "Chloe Dubois", countryCode: "FR" },
  { trader: "Yuki Tanaka", countryCode: "JP" },
  { trader: "Min-jun Park", countryCode: "KR" },
  { trader: "Mei Chen", countryCode: "CN" },
  { trader: "Arjun Sharma", countryCode: "IN" },
  { trader: "Isabella Santos", countryCode: "PH" },
  { trader: "Minh Nguyen", countryCode: "VN" },
  { trader: "Sirin Chaiyaporn", countryCode: "TH" },
  { trader: "Rizky Pratama", countryCode: "ID" },
  { trader: "Claire Lim", countryCode: "SG" },
  { trader: "Amir Rahman", countryCode: "MY" },
  { trader: "Emily Johnson", countryCode: "US" },
  { trader: "Daniel Brooks", countryCode: "CA" },
  { trader: "Valentina Herrera", countryCode: "MX" },
  { trader: "Rafael Silva", countryCode: "BR" },
  { trader: "Camila Torres", countryCode: "CO" },
  { trader: "Santiago Romero", countryCode: "AR" },
  { trader: "Charlotte Hughes", countryCode: "GB" },
  { trader: "Lukas Schneider", countryCode: "DE" },
  { trader: "Giulia Rossi", countryCode: "IT" },
  { trader: "Oliver Wilson", countryCode: "AU" },
  { trader: "Sofia Bennett", countryCode: "US" },
  { trader: "Gabriel Tremblay", countryCode: "CA" },
  { trader: "Lucia Mendoza", countryCode: "MX" },
  { trader: "Diego Vargas", countryCode: "CR" },
  { trader: "Beatriz Oliveira", countryCode: "BR" },
  { trader: "Mateo Alvarez", countryCode: "AR" },
  { trader: "Antonia Rojas", countryCode: "CL" },
  { trader: "Andres Castillo", countryCode: "PE" },
  { trader: "Elena Garcia", countryCode: "ES" },
  { trader: "Felix Weber", countryCode: "DE" },
  { trader: "Amelie Laurent", countryCode: "FR" },
  { trader: "Erik Lindstrom", countryCode: "SE" },
];

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const countryCodes: Set<string> = new Set(getCountries());

export function communityCountry(code?: string) {
  if (!code || !/^[a-z]{2}$/i.test(code)) return undefined;
  const normalized = code.toUpperCase();
  if (!countryCodes.has(normalized)) return undefined;
  const name = regions.of(normalized);
  return name && name !== normalized ? { code: normalized, name } : undefined;
}

export function communityIdentity(activity: PublicCommunityIdentity & { trader: string; pinned?: boolean }) {
  const index = activity.pinned ? -1 : GENERATED_TRADERS.findIndex(t => t.trader === activity.trader);
  return {
    avatar: activity.avatar,
    portraitIndex: index >= 0 ? index : undefined,
    country: communityCountry(activity.countryCode ?? (index >= 0 ? GENERATED_TRADERS[index]?.countryCode : undefined)),
  };
}