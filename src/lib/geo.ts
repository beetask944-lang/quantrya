// Approximate, one-time geolocation lookup used to record where an account was
// registered. City-level only — no GPS, no continuous tracking.

export type RegistrationLocation = {
  city?: string;
  region?: string;
  country?: string;
  countryCode?: string;
  ip?: string;
  capturedAt: string;
};

type Provider = { url: string; map: (j: any) => Omit<RegistrationLocation, "capturedAt"> | null };

const PROVIDERS: Provider[] = [
  {
    url: "https://ipapi.co/json/",
    map: (j) => (j?.country_code ? {
      city: j.city || undefined,
      region: j.region || undefined,
      country: j.country_name || undefined,
      countryCode: j.country_code || undefined,
      ip: j.ip || undefined,
    } : null),
  },
  {
    url: "https://ipwho.is/",
    map: (j) => (j?.success ? {
      city: j.city || undefined,
      region: j.region || undefined,
      country: j.country || undefined,
      countryCode: j.country_code || undefined,
      ip: j.ip || undefined,
    } : null),
  },
];

/** Best-effort approximate location for the current visitor. Never throws. */
export async function detectLocation(): Promise<RegistrationLocation | null> {
  if (typeof window === "undefined") return null;
  for (const p of PROVIDERS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(p.url, { signal: ctrl.signal });
      clearTimeout(t);
      if (!res.ok) continue;
      const mapped = p.map(await res.json());
      if (mapped) return { ...mapped, capturedAt: new Date().toISOString() };
    } catch {
      // try the next provider
    }
  }
  return null;
}

/** 🇰🇭 style flag from an ISO-3166 alpha-2 code. */
export function flagEmoji(code?: string): string {
  if (!code || code.length !== 2) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
}

/** "Phnom Penh, Cambodia" */
export function shortLocation(loc?: RegistrationLocation | null): string {
  if (!loc) return "Location unavailable";
  const parts = [loc.city, loc.country].filter(Boolean);
  return parts.length ? parts.join(", ") : "Location unavailable";
}

/** "Phnom Penh Municipality, Cambodia" */
export function regionLine(loc?: RegistrationLocation | null): string {
  if (!loc) return "";
  return [loc.region, loc.country].filter(Boolean).join(", ");
}

export function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}
