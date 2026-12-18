import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import COUNTRY_NAMES from "./phone-country-names.json";

// Fixed names keep server and browser output identical on every device.
const names = COUNTRY_NAMES as Record<string, string>;

// Keep country identity separate from dialing codes: many countries share +1 or +44.
export const PHONE_COUNTRIES = getCountries()
  .map(id => ({
    id,
    name: names[id] ?? id,
    dial: `+${getCountryCallingCode(id)}`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export function countryDialCode(country: string): string | undefined {
  return PHONE_COUNTRIES.find(option => option.id === country)?.dial;
}