/**
 * The platform's single immutable administrator identity.
 *
 * This module is deliberately free of browser storage and server imports so the
 * client, the server functions and the account-clearing rules can all agree on
 * who the super admin is without importing one another.
 */

/** The address the super admin signs in with. */
export const SUPER_ADMIN_EMAIL = "admin@quantyra.com";

/**
 * Addresses that used to identify the super admin. They are still recognised so
 * an old browser cache or a stale database row can never be treated as an
 * ordinary account that an admin may edit, disable, delete or clear.
 */
export const LEGACY_SUPER_ADMIN_EMAILS: readonly string[] = ["quantyra@admin"];

export const normalizeEmail = (email: string) => email.toLowerCase().trim();

/** True for the current super admin address and for every legacy address. */
export function isSuperAdmin(email?: string | null): boolean {
  const key = normalizeEmail(email ?? "");
  return key === SUPER_ADMIN_EMAIL || LEGACY_SUPER_ADMIN_EMAILS.includes(key);
}

/**
 * Rewrites a stored account list so the super admin is always the current
 * address with the current password, and never appears twice.
 *
 * Accounts that are not the super admin are returned untouched and in order.
 */
export function migrateSuperAdminIdentity<T extends { email: string; password?: string }>(
  list: T[],
  password: string,
): T[] {
  const out: T[] = [];
  let canonicalIndex = -1;

  for (const account of list) {
    const key = normalizeEmail(account.email);
    const isCanonical = key === SUPER_ADMIN_EMAIL;
    const isLegacy = LEGACY_SUPER_ADMIN_EMAILS.includes(key);
    if (!isCanonical && !isLegacy) {
      out.push(account);
      continue;
    }
    const migrated = { ...account, email: SUPER_ADMIN_EMAIL, password } as T;
    if (canonicalIndex === -1) {
      canonicalIndex = out.length;
      out.push(migrated);
    } else {
      // A legacy copy and the current copy both exist: keep one record only.
      out[canonicalIndex] = { ...out[canonicalIndex], ...migrated };
    }
  }

  return out;
}
