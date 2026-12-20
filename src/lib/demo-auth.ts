// Simple demo auth using localStorage. Not for production use.
import { detectLocation, type RegistrationLocation } from "@/lib/geo";
import { excludeClearedAccounts } from "./account-clearing";
import {
  LEGACY_SUPER_ADMIN_EMAILS,
  SUPER_ADMIN_EMAIL,
  isSuperAdmin,
  migrateSuperAdminIdentity,
} from "./super-admin";

export { LEGACY_SUPER_ADMIN_EMAILS, SUPER_ADMIN_EMAIL, isSuperAdmin };
export type { RegistrationLocation };
export type Role = "user" | "admin";

const KEY = "quantyra_demo_session";
const USERS_KEY = "quantyra_demo_users";

export type KycStatus = "unverified" | "pending" | "approved" | "rejected";

export type Kyc = {
  status: KycStatus;
  required: boolean; // admin can make KYC mandatory for this user
  idType?: "national_id" | "passport" | "drivers_license";
  idNumber?: string;
  country?: string;
  dob?: string;
  idFront?: string; // data URL
  idBack?: string; // data URL
  selfie?: string; // data URL (facial verification capture)
  faceMatchScore?: number;
  livenessPassed?: boolean;
  fingerprintEnrolled?: boolean;
  submittedAt?: string;
  reviewedAt?: string;
  reviewNote?: string;
};

export type BiometricKind = "fingerprint" | "face";

export type Biometrics = {
  fingerprint: boolean;
  face: boolean;
  faceTemplate?: string; // data URL of the enrolled face capture (demo)
};

export type AccountStatus = "active" | "suspended" | "disabled" | "deleted";

export type Account = {
  email: string;
  password: string;
  role: Role;
  name: string;
  username: string;
  phone?: string;
  avatar?: string; // data URL
  referralCode: string;
  referredBy?: string;
  kyc?: Kyc;
  biometrics?: Biometrics;
  /** ISO timestamp of when the account was created. */
  registeredAt?: string;
  /** Approximate location captured once, at registration. Admin-only data. */
  registrationLocation?: RegistrationLocation;
  /** Lifecycle status. Accounts are never physically removed for status changes. */
  status?: AccountStatus;
  /** Soft-delete metadata — set only when an admin intentionally deletes. */
  deletedAt?: string;
  deletedBy?: string;
  /** Set only by an intentional admin restore; lets a real restore beat an older tombstone during sync. */
  restoredAt?: string;
  /** Administrator-controlled profit transfer access and optional unlock threshold. */
  profitTransferEnabled?: boolean;
  profitTransferLimit?: number | null;
};

export type AuditEntry = {
  at: string;
  action: "soft-delete" | "restore" | "status-change";
  targetEmail: string;
  byEmail: string;
  detail?: string;
};

export function accountStatus(a: Account): AccountStatus {
  return a.status ?? "active";
}

export function isDeleted(a: Account): boolean {
  return accountStatus(a) === "deleted";
}

/**
 * Resolves lifecycle status when a local and a remote copy of the same account
 * disagree. A deletion is sticky: it is only lifted by a deliberate admin
 * restore (restoredAt newer than the tombstone), never by a stale "active"
 * record arriving from another device or the server. Accounts are likewise
 * never auto-deleted: deletion only wins when one side actually carries a
 * tombstone the other side has not intentionally overridden.
 */
export function resolveStatus(local: Account | undefined, remote: Account): Pick<Account, "status" | "deletedAt" | "deletedBy" | "restoredAt"> {
  if (!local) return { status: remote.status, deletedAt: remote.deletedAt, deletedBy: remote.deletedBy, restoredAt: remote.restoredAt };
  const localDeleted = isDeleted(local);
  const remoteDeleted = isDeleted(remote);
  if (!localDeleted && !remoteDeleted) {
    return { status: remote.status ?? local.status, restoredAt: remote.restoredAt ?? local.restoredAt };
  }
  if (localDeleted && remoteDeleted) {
    // Newest tombstone wins; the account stays deleted either way.
    const keepRemote = (remote.deletedAt ?? "") > (local.deletedAt ?? "");
    const src = keepRemote ? remote : local;
    return { status: "deleted", deletedAt: src.deletedAt, deletedBy: src.deletedBy, restoredAt: undefined };
  }
  const tombstone = localDeleted ? local : remote;
  const survivor = localDeleted ? remote : local;
  // Only an intentional restore recorded AFTER the deletion lifts it.
  if (survivor.restoredAt && tombstone.deletedAt && survivor.restoredAt > tombstone.deletedAt) {
    return { status: survivor.status ?? "active", restoredAt: survivor.restoredAt };
  }
  return { status: "deleted", deletedAt: tombstone.deletedAt, deletedBy: tombstone.deletedBy, restoredAt: undefined };
}


export const emptyBiometrics: Biometrics = { fingerprint: false, face: false };

export const emptyKyc: Kyc = { status: "unverified", required: false };

export type Session = { email: string; role: Role; name: string };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateReferralCode(): string {
  // 8 characters, guaranteed to mix letters and numbers
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  const chars = [pick(letters), pick(letters), pick(digits), pick(digits)];
  while (chars.length < 8) chars.push(pick(ALPHABET));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Built-in sample accounts — their activity never waits for manual approval. */
const VIRTUAL_EMAILS = new Set(["user@demo.com", "admin@demo.com"]);

/**
 * True only for genuine, self-registered accounts. Built-in sample accounts and
 * generated/community activity bypass the manual approval queue.
 */
export function isRealUserEmail(email?: string | null): boolean {
  const key = (email ?? "").toLowerCase().trim();
  if (!key || VIRTUAL_EMAILS.has(key) || isSuperAdmin(key)) return false;
  const acc = findAccount(key);
  return !!acc && acc.role === "user";
}


export const SUPER_ADMIN_PASSWORD = "Weknd1994#";

const SUPER_ADMIN: Account = {
  email: SUPER_ADMIN_EMAIL, password: SUPER_ADMIN_PASSWORD, role: "admin",
  name: "Super Admin", username: "superadmin", referralCode: "QSUP2026",
};

/** Accounts that must never exist on the platform. */
const REMOVED_EMAILS = new Set(["admin@demo.com"]);

function dropRemoved(list: Account[]): Account[] {
  return list.filter(a => !REMOVED_EMAILS.has((a.email ?? "").toLowerCase().trim()));
}

const SEED: Account[] = [
  {
    email: "user@demo.com", password: "demo1234", role: "user",
    name: "Amani Mwangi", username: "amani", referralCode: "ZD4K7A2M",
  },
  SUPER_ADMIN,
];




const BACKUP_KEY = `${USERS_KEY}_backup`;
const CLEARED_KEY = "quantyra_cleared_accounts";

function clearedEmails(): string[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(CLEARED_KEY) ?? "[]") as string[]; } catch { return []; }
}

function rememberCleared(emails: string[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CLEARED_KEY, JSON.stringify([...new Set([...clearedEmails(), ...emails])]));
}
const AUDIT_KEY = "quantyra_user_audit";

function parseList(raw: string | null): Account[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Account[]).filter(a => a && typeof a.email === "string") : [];
  } catch {
    return [];
  }
}

/** Merge two stores by email, never dropping an account that exists in either. */
function mergeLists(primary: Account[], backup: Account[]): Account[] {
  const byEmail = new Map<string, Account>();
  for (const a of backup) byEmail.set(a.email.toLowerCase(), a);
  for (const a of primary) byEmail.set(a.email.toLowerCase(), a);
  return [...byEmail.values()];
}

/** Guarantees the immutable super admin account always exists. */
function ensureSuperAdminList(list: Account[]): Account[] {
  return list.some(a => isSuperAdmin(a.email)) ? list : [...list, SUPER_ADMIN];
}

function read(): Account[] {
  if (typeof window === "undefined") return SEED;
  let primary: Account[] = [];
  let backup: Account[] = [];
  try { primary = parseList(localStorage.getItem(USERS_KEY)); } catch { /* storage unavailable */ }
  try { backup = parseList(localStorage.getItem(BACKUP_KEY)); } catch { /* storage unavailable */ }

  // Recovery: if the primary store is missing or unreadable, fall back to the
  // mirror instead of resetting. Accounts are never dropped here.
  const merged = excludeClearedAccounts(dropRemoved(mergeLists(primary, backup)), clearedEmails());
  if (!merged.length) {
    // First run only — nothing has ever been stored.
    persist(SEED);
    return SEED;
  }
  const ensured = ensureSuperAdminList(migrateSuperAdminIdentity(merged, SUPER_ADMIN_PASSWORD));
  // Heal storage when the mirror held accounts the primary store had lost.
  if (ensured.length !== primary.length) persist(ensured);
  return ensured;
}

function stripHeavy(list: Account[]): Account[] {
  return list.map(a => {
    const kyc = a.kyc ? { ...a.kyc, idFront: undefined, idBack: undefined, selfie: undefined } : undefined;
    const biometrics = a.biometrics ? { ...a.biometrics, faceTemplate: undefined } : undefined;
    return { ...a, avatar: undefined, kyc, biometrics };
  });
}

/** Persists accounts durably. Never loses records to a storage quota error. */
function persist(list: Account[]): boolean {
  if (typeof window === "undefined") return false;
  list = excludeClearedAccounts(list, clearedEmails());
  const payload = JSON.stringify(list);
  try {
    localStorage.setItem(USERS_KEY, payload);
    try { localStorage.setItem(BACKUP_KEY, payload); } catch { /* mirror is best effort */ }
    return true;
  } catch {
    // Storage is full (usually large uploaded images). Keep every account by
    // saving a lighter copy rather than letting the write — and the new user — fail.
    try {
      const light = JSON.stringify(stripHeavy(list));
      localStorage.setItem(USERS_KEY, light);
      try { localStorage.setItem(BACKUP_KEY, light); } catch { /* best effort */ }
      return true;
    } catch {
      return false;
    }
  }
}

function write(list: Account[]) {
  persist(list);
  void pushDirtyAccounts(list);
}

// ---------- Cloud sync ----------
// The browser store is a cache. The platform database is the source of truth,
// so accounts survive a cleared browser, a different device and a redeploy.

const TOKEN_KEY = "quantyra_cloud_token";

export function getCloudToken(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return localStorage.getItem(TOKEN_KEY) ?? undefined;
}

function setCloudToken(token: string | null | undefined) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

/** Fingerprint of the last version of each account sent to the server. */
const pushed = new Map<string, string>();

function accountPayload(a: Account) {
  const { password: _password, ...rest } = a;
  return rest as unknown as Record<string, unknown> & { email: string; username: string; role: Role };
}

async function pushDirtyAccounts(list: Account[]) {
  if (typeof window === "undefined") return;
  const { cloudSaveAccount } = await import("@/lib/accounts.functions");
  for (const a of list) {
    const payload = accountPayload(a);
    const fingerprint = JSON.stringify(payload);
    if (pushed.get(a.email) === fingerprint) continue;
    pushed.set(a.email, fingerprint);
    try {
      await cloudSaveAccount({ data: { token: getCloudToken(), account: payload } });
    } catch {
      // Offline or not signed in yet — the next sync retries.
      pushed.delete(a.email);
    }
  }
}

/**
 * Pulls every account the caller is allowed to see and merges it into the local
 * cache. Locally-known passwords are preserved; server records are never dropped.
 */
export async function syncAccountsFromCloud(): Promise<Account[]> {
  if (typeof window === "undefined") return read();
  await migrateLocalAccountsToCloud();
  const local = read();
  try {
    const { cloudListAccounts } = await import("@/lib/accounts.functions");
    const res = await cloudListAccounts({ data: { token: getCloudToken() } });
    if (!res.ok) return local;
    rememberCleared(res.clearedEmails);

    const byEmail = new Map<string, Account>();
    for (const a of local) byEmail.set(a.email.toLowerCase(), a);
    for (const remote of res.accounts as unknown as Account[]) {
      const key = remote.email.toLowerCase();
      const existing = byEmail.get(key);
      // Lifecycle status is resolved deliberately: a stale "active" record can
      // never resurrect an admin-deleted account, and deletions are never
      // invented by the merge.
      const statusFields = resolveStatus(existing, remote);
      byEmail.set(key, { ...existing, ...remote, ...statusFields, password: existing?.password ?? "" } as Account);
    }
    const merged = ensureSuperAdminList(
      migrateSuperAdminIdentity(excludeClearedAccounts(dropRemoved([...byEmail.values()]), res.clearedEmails), SUPER_ADMIN_PASSWORD),
    );
    persist(merged);
    return merged;
  } catch {
    return local;
  }
}

const MIGRATED_KEY = "quantyra_cloud_migrated";

/** One-time upload of accounts that were only ever stored in this browser. */
export async function migrateLocalAccountsToCloud(): Promise<void> {
  if (typeof window === "undefined") return;
  let done: string[] = [];
  try { done = JSON.parse(localStorage.getItem(MIGRATED_KEY) ?? "[]") as string[]; } catch { done = []; }
  // Admin-deleted accounts are never re-uploaded — migration must not resurrect them.
  const pending = read().filter(a => a.password && !isDeleted(a) && !done.includes(a.email));
  if (!pending.length) return;
  const { cloudRegister } = await import("@/lib/accounts.functions");
  for (const a of pending) {
    try {
      await cloudRegister({ data: { account: accountPayload(a), password: a.password } });
      done.push(a.email);
    } catch { /* retried next time */ }
  }
  try { localStorage.setItem(MIGRATED_KEY, JSON.stringify(done)); } catch { /* best effort */ }
}



/** Active + suspended + disabled accounts. Soft-deleted accounts are excluded. */
export function listAccounts(): Account[] {
  return read().filter(a => !isDeleted(a));
}

/** Every stored account, including admin soft-deleted ones. */
export function listAllAccounts(): Account[] {
  return read();
}

export function listDeletedAccounts(): Account[] {
  return read().filter(isDeleted);
}

export function readAuditLog(): AuditEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(AUDIT_KEY) ?? "[]") as AuditEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function audit(entry: AuditEntry) {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(AUDIT_KEY, JSON.stringify([entry, ...readAuditLog()].slice(0, 500))); } catch { /* best effort */ }
}

/** Admin-only soft delete: the record is kept with deletion metadata. */
export function adminDeleteUser(email: string, byEmail: string): { ok: true } | { ok: false; error: string } {
  if (isSuperAdmin(email)) return { ok: false, error: "The super admin account cannot be deleted." };
  const actor = findAccount(byEmail);
  if (!actor || actor.role !== "admin") return { ok: false, error: "Only an admin can delete an account." };
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  list[idx] = { ...list[idx], status: "deleted", deletedAt: new Date().toISOString(), deletedBy: actor.email };
  write(list);
  audit({ at: new Date().toISOString(), action: "soft-delete", targetEmail: list[idx].email, byEmail: actor.email });
  return { ok: true };
}

export function adminRestoreUser(email: string, byEmail: string): { ok: true } | { ok: false; error: string } {
  if (clearedEmails().includes(email.toLowerCase().trim())) return { ok: false, error: "This account was permanently cleared and cannot be restored." };
  const actor = findAccount(byEmail);
  if (!actor || actor.role !== "admin") return { ok: false, error: "Only an admin can restore an account." };
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  // restoredAt marks this as an intentional restore so sync honours it over
  // older tombstones — restores never happen implicitly.
  list[idx] = { ...list[idx], status: "active", deletedAt: undefined, deletedBy: undefined, restoredAt: new Date().toISOString() };
  write(list);
  audit({ at: new Date().toISOString(), action: "restore", targetEmail: list[idx].email, byEmail });
  return { ok: true };
}

export async function adminClearDeletedAccounts(emails: string[]) {
  const { cloudClearDeletedAccounts } = await import("./accounts.functions");
  const result = await cloudClearDeletedAccounts({ data: { token: getCloudToken(), emails } });
  if (!result.ok) return result;
  rememberCleared(result.emails);
  persist(excludeClearedAccounts(read(), result.emails));
  return result;
}

export function setAccountStatus(email: string, status: AccountStatus, byEmail: string):
  { ok: true; account: Account } | { ok: false; error: string } {
  if (status === "deleted") {
    const res = adminDeleteUser(email, byEmail);
    if (!res.ok) return res;
    return { ok: true, account: findAccountIncludingDeleted(email)! };
  }
  if (isSuperAdmin(email) && status !== "active") return { ok: false, error: "The super admin cannot be disabled." };
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  list[idx] = { ...list[idx], status, deletedAt: undefined, deletedBy: undefined };
  write(list);
  audit({ at: new Date().toISOString(), action: "status-change", targetEmail: list[idx].email, byEmail, detail: status });
  return { ok: true, account: list[idx] };
}

export function findAccountIncludingDeleted(email: string): Account | undefined {
  return read().find(a => a.email === email.toLowerCase().trim());
}


export function findAccount(email: string): Account | undefined {
  return read().find(a => a.email === email.toLowerCase().trim());
}

export function findByReferralCode(code: string): Account | undefined {
  return read().find(a => a.referralCode.toUpperCase() === code.toUpperCase().trim());
}

function clearFinancialCachesForAuthChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("quantyra-auth-change"));
  void Promise.all([
    import("./wallet-store").then(module => module.clearWalletCaches()),
    import("./holdings-store").then(module => module.clearHoldingsCache()),
    import("./asset-history").then(module => module.clearActivityCache()),
    import("./admin-store").then(module => module.clearUserFinancialCache()),
    import("./user-financials").then(module => module.clearCachedFinancialSnapshots()),
  ]).catch(error => {
    console.warn("Could not clear cached financial data", error instanceof Error ? error.message : "Unknown error");
  });
}

function startSession(u: Account): Session {
  const s: Session = { email: u.email, role: u.role, name: u.name };
  if (typeof window !== "undefined") {
    localStorage.setItem(KEY, JSON.stringify(s));
    clearFinancialCachesForAuthChange();
    // Backfill legacy accounts only; an existing registration location is never overwritten.
    void captureRegistrationLocation(u.email);
  }
  return s;
}

/**
 * Records the approximate location of the current device against an account,
 * but only when nothing has been stored yet. Runs in the background and never
 * throws, so sign-up/sign-in are never blocked by the lookup.
 */
export async function captureRegistrationLocation(email: string): Promise<void> {
  if (typeof window === "undefined") return;
  const existing = findAccount(email);
  if (!existing || existing.registrationLocation) return;
  const loc = await detectLocation();
  if (!loc) return;
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1 || list[idx].registrationLocation) return;
  list[idx] = { ...list[idx], registrationLocation: loc, registeredAt: list[idx].registeredAt ?? loc.capturedAt };
  write(list);
}

const digits = (s: string) => s.replace(/\D/g, "");

export function findByIdentifier(identifier: string): Account | undefined {
  const v = identifier.toLowerCase().trim();
  const d = digits(v);
  return read().find(a =>
    a.email === v ||
    a.username === v ||
    (!!d && !!a.phone && digits(a.phone) === d)
  );
}

/** Accounts that are disabled or admin-deleted cannot sign in, but are never removed. */
function canSignIn(u: Account): boolean {
  const s = accountStatus(u);
  return s === "active" || s === "suspended";
}

export function login(email: string, password: string, expectedRole?: Role): Session | null {
  const u = findAccount(email);
  if (!u || !canSignIn(u) || u.password !== password || (expectedRole && u.role !== expectedRole)) return null;
  return startSession(u);
}

/** Sign in with either an email or a username. */
export function loginWithIdentifier(identifier: string, password: string, expectedRole?: Role): Session | null {
  const u = findByIdentifier(identifier);
  if (!u || !canSignIn(u) || u.password !== password || (expectedRole && u.role !== expectedRole)) return null;
  return startSession(u);
}

/**
 * Sign-in used by the app. The platform database is checked first so an account
 * created on any device/browser can sign in here; the local store is the
 * fallback when the network is unavailable.
 */
export async function signIn(identifier: string, password: string, expectedRole?: Role):
  Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const { withTimeout } = await import("./async");
  try {
    const { cloudLogin } = await import("@/lib/accounts.functions");
    const res = await withTimeout(
      cloudLogin({ data: { identifier, password } }),
      8_000,
    );
    if (res.ok) {
      const remote = res.account as unknown as Account;
      if (expectedRole && remote.role !== expectedRole) return { ok: false, error: "Invalid email or password." };
      setCloudToken(res.token);
      const { seedInitialBalances } = await import("./user-financials");
      seedInitialBalances(
        remote.email,
        res.initialBalances.balance,
        res.initialBalances.profitBalance,
        remote,
      );
      const list = read();
      const idx = list.findIndex(a => a.email === remote.email.toLowerCase());
      // Never let a stale server copy silently restore a locally deleted account.
      const merged: Account = { ...(idx === -1 ? {} : list[idx]), ...remote, ...resolveStatus(idx === -1 ? undefined : list[idx], remote), password } as Account;
      if (idx === -1) list.push(merged); else list[idx] = merged;
      persist(list);
      if (!canSignIn(merged)) return { ok: false, error: "This account is not available. Contact support." };
      return { ok: true, session: startSession(merged) };
    }
    // A definitive server denial must never fall back to a stale browser account.
    return { ok: false, error: res.error };
  } catch { /* offline — fall back to the local store below */ }

  // Legacy account that only exists in this browser: sign in locally, then
  // upload it so it also lives on the server and gets a server session.
  const local = loginWithIdentifier(identifier, password, expectedRole);
  if (!local) return { ok: false, error: "Invalid email or password." };
  try {
    const acct = findAccount(local.email);
    if (acct) {
      const { cloudRegister, cloudLogin } = await import("@/lib/accounts.functions");
      await withTimeout(
        cloudRegister({ data: { account: accountPayload(acct), password } }),
        8_000,
      );
      const again = await withTimeout(
        cloudLogin({ data: { identifier, password } }),
        8_000,
      );
      if (again.ok) setCloudToken(again.token);
    }
  } catch { /* offline — the local session is still valid */ }
  return { ok: true, session: local };
}

// ---------- Biometrics (demo simulation) ----------

export function getBiometrics(email: string): Biometrics {
  return { ...emptyBiometrics, ...(findAccount(email)?.biometrics ?? {}) };
}

export function setBiometric(email: string, kind: BiometricKind, enabled: boolean, faceTemplate?: string):
  { ok: true; account: Account } | { ok: false; error: string } {
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  const current = { ...emptyBiometrics, ...(list[idx].biometrics ?? {}) };
  const next: Biometrics = kind === "fingerprint"
    ? { ...current, fingerprint: enabled }
    : { ...current, face: enabled, faceTemplate: enabled ? (faceTemplate ?? current.faceTemplate) : undefined };
  list[idx] = { ...list[idx], biometrics: next };
  write(list);
  return { ok: true, account: list[idx] };
}

/** Verifies a simulated biometric scan for an enrolled account. */
export function verifyBiometric(identifier: string, kind: BiometricKind):
  { ok: true; account: Account } | { ok: false; error: string } {
  const u = findByIdentifier(identifier);
  if (!u) return { ok: false, error: "No account found for that email or username." };
  const bio = { ...emptyBiometrics, ...(u.biometrics ?? {}) };
  if (kind === "fingerprint" && !bio.fingerprint) return { ok: false, error: "Fingerprint is not enrolled on this account." };
  if (kind === "face" && !bio.face) return { ok: false, error: "Face recognition is not enrolled on this account." };
  return { ok: true, account: u };
}

/** Biometric sign-in: identifier + a successful simulated scan. */
export function loginWithBiometric(identifier: string, kind: BiometricKind, expectedRole?: Role):
  { ok: true; session: Session } | { ok: false; error: string } {
  const res = verifyBiometric(identifier, kind);
  if (!res.ok) return res;
  if (expectedRole && res.account.role !== expectedRole) return { ok: false, error: "This account cannot sign in here." };
  return { ok: true, session: startSession(res.account) };
}

export async function registerAccount(input: {
  name: string; username: string; email?: string; phone: string; password: string; referredByCode?: string;
}): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const username = input.username.toLowerCase().trim();
  const phone = input.phone.trim();
  const list = read();
  if (!input.name.trim()) return { ok: false, error: "Enter your full name." };
  if (!username) return { ok: false, error: "Choose a username." };
  if (digits(phone).length < 7) return { ok: false, error: "Enter a valid phone number." };
  // Email is optional — no verification required. A local handle is generated when omitted.
  const email = (input.email?.toLowerCase().trim() || `${username}@quantyra.local`);
  if (input.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return { ok: false, error: "Enter a valid email address." };
  if (input.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
  const { normalizeReferralCode } = await import("./referral-policy");
  const referredBy = normalizeReferralCode(input.referredByCode) || undefined;
  let code = generateReferralCode();
  while (list.some(a => a.referralCode === code)) code = generateReferralCode();
  const acct: Account = {
    email, password: input.password, role: "user", phone,
    name: input.name.trim(), username, referralCode: code, referredBy,
    registeredAt: new Date().toISOString(),
    status: "active",
  };
  try {
    const { cloudRegister } = await import("@/lib/accounts.functions");
    const res = await cloudRegister({ data: { account: accountPayload(acct), password: input.password } });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    const stored = { ...acct, ...res.account } as Account;
    persist([...read().filter(a => a.email !== stored.email), stored]);
    setCloudToken(res.token);
    return { ok: true, session: startSession(stored) };
  } catch {
    return { ok: false, error: "Could not create your account. Please try again." };
  }
}


export function updateProfile(email: string, patch: Partial<Pick<Account, "name" | "username" | "phone" | "avatar">>):
  { ok: true; account: Account } | { ok: false; error: string } {
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  if (patch.username) {
    const uname = patch.username.toLowerCase().trim();
    if (list.some((a, i) => i !== idx && a.username === uname)) return { ok: false, error: "That username is taken." };
    patch = { ...patch, username: uname };
  }
  const updated: Account = { ...list[idx], ...patch };
  list[idx] = updated;
  write(list);
  if (typeof window !== "undefined") {
    const s = getSession();
    if (s && s.email === updated.email) {
      localStorage.setItem(KEY, JSON.stringify({ ...s, name: updated.name }));
    }
  }
  return { ok: true, account: updated };
}

export function changePassword(email: string, current: string, next: string):
  { ok: true } | { ok: false; error: string } {
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  if (list[idx].password !== current) return { ok: false, error: "Current password is incorrect." };
  if (next.length < 6) return { ok: false, error: "New password must be at least 6 characters." };
  list[idx] = { ...list[idx], password: next };
  write(list);
  return { ok: true };
}

// ---------- KYC ----------

export function getKyc(email: string): Kyc {
  return findAccount(email)?.kyc ?? emptyKyc;
}

function patchKyc(email: string, patch: Partial<Kyc>): { ok: true; account: Account } | { ok: false; error: string } {
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  const next: Kyc = { ...emptyKyc, ...(list[idx].kyc ?? {}), ...patch };
  list[idx] = { ...list[idx], kyc: next };
  write(list);
  return { ok: true, account: list[idx] };
}

export function submitKyc(email: string, data: Omit<Kyc, "status" | "required" | "submittedAt">):
  { ok: true; account: Account } | { ok: false; error: string } {
  if (!data.idNumber?.trim()) return { ok: false, error: "ID number is required." };
  if (!data.idFront) return { ok: false, error: "Upload the front of your ID." };
  if (!data.selfie) return { ok: false, error: "Complete facial verification." };
  return patchKyc(email, { ...data, status: "pending", submittedAt: new Date().toISOString() });
}

export function decideKyc(email: string, approve: boolean, note?: string) {
  return patchKyc(email, {
    status: approve ? "approved" : "rejected",
    reviewedAt: new Date().toISOString(),
    reviewNote: note,
  });
}

export function setKycRequired(email: string, required: boolean) {
  return patchKyc(email, { required });
}

export function enrollFingerprint(email: string, enrolled: boolean) {
  return patchKyc(email, { fingerprintEnrolled: enrolled });
}

export function resetKyc(email: string) {
  return patchKyc(email, { ...emptyKyc, required: getKyc(email).required });
}

export function getReferrals(code: string): Account[] {
  return read().filter(a => a.referredBy === code);
}

export function logout() {
  if (typeof window !== "undefined") {
    const token = getCloudToken();
    localStorage.removeItem(KEY);
    localStorage.removeItem("quantyra_admin_impersonation");
    setCloudToken(null);
    clearFinancialCachesForAuthChange();
    if (token) {
      void import("@/lib/accounts.functions")
        .then(m => m.cloudSignOut({ data: { token } }))
        .catch(() => { /* the local session is already cleared */ });
    }
  }
}


export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

// ---------- Admin impersonation ("Login as user") ----------
// The admin's own session is parked while they view a user's panel. Nothing is
// written to the user's account, so the visit leaves no trace for the user.

const IMPERSONATION_KEY = "quantyra_admin_impersonation";

export type Impersonation = {
  admin: Session;
  adminToken?: string;
  userToken?: string;
  userEmail: string;
  startedAt: string;
};

export function getImpersonation(): Impersonation | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(IMPERSONATION_KEY);
    return raw ? (JSON.parse(raw) as Impersonation) : null;
  } catch {
    return null;
  }
}

export function isImpersonating(): boolean {
  return !!getImpersonation();
}

/** Admin-only: swap the current session for the target user's session. */
export async function impersonateUser(email: string): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  if (typeof window === "undefined") return { ok: false, error: "Unavailable." };
  const admin = getSession();
  if (!admin || admin.role !== "admin") return { ok: false, error: "Only an admin can do this." };
  const adminToken = getCloudToken();
  if (!adminToken) return { ok: false, error: "Your session expired. Sign in again." };
  const target = findAccount(email);
  if (!target) return { ok: false, error: "Account not found." };
  if (target.role !== "user") return { ok: false, error: "That account is not a user account." };
  try {
    const { cloudImpersonateUser } = await import("@/lib/accounts.functions");
    const result = await cloudImpersonateUser({ data: { token: adminToken, email: target.email } });
    if (!result.ok) return { ok: false, error: result.error };
    const account = result.account as unknown as Account;
    const record: Impersonation = {
      admin,
      adminToken,
      userToken: result.token,
      userEmail: account.email,
      startedAt: new Date().toISOString(),
    };
    localStorage.setItem(IMPERSONATION_KEY, JSON.stringify(record));
    setCloudToken(result.token);
    const s: Session = { email: account.email, role: "user", name: account.name };
    localStorage.setItem(KEY, JSON.stringify(s));
    clearFinancialCachesForAuthChange();
    return { ok: true, session: s };
  } catch {
    return { ok: false, error: "Could not start the user session. Please try again." };
  }
}

/** Restore the parked admin session and end the visit. */
export function stopImpersonation(): Session | null {
  if (typeof window === "undefined") return null;
  const record = getImpersonation();
  localStorage.removeItem(IMPERSONATION_KEY);
  if (!record) return null;
  localStorage.setItem(KEY, JSON.stringify(record.admin));
  setCloudToken(record.adminToken);
  clearFinancialCachesForAuthChange();
  return record.admin;
}

// Back-compat for any legacy references
export const DEMO_USERS: Record<string, { password: string; role: Role; name: string }> = Object.fromEntries(
  SEED.map(a => [a.email, { password: a.password, role: a.role, name: a.name }]),
);

// ---------- Admin account editing ----------

export function adminUpdateAccount(
  email: string,
  patch: { name?: string; username?: string; phone?: string; email?: string; password?: string },
): { ok: true; account: Account } | { ok: false; error: string } {
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };

  const next: Account = { ...list[idx] };
  if (patch.name !== undefined) {
    if (!patch.name.trim()) return { ok: false, error: "Name cannot be empty." };
    next.name = patch.name.trim();
  }
  if (patch.phone !== undefined) next.phone = patch.phone.trim();
  if (patch.username !== undefined) {
    const username = patch.username.toLowerCase().trim();
    if (!username) return { ok: false, error: "Username cannot be empty." };
    if (list.some((a, i) => i !== idx && a.username === username)) return { ok: false, error: "That username is already in use." };
    next.username = username;
  }
  if (patch.email !== undefined) {
    const e = patch.email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, error: "Enter a valid email address." };
    if (list.some((a, i) => i !== idx && a.email === e)) return { ok: false, error: "That email is already in use." };
    next.email = e;
  }
  if (patch.password !== undefined && patch.password !== "") {
    if (patch.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
    next.password = patch.password;
  }

  list[idx] = next;
  write(list);

  if (typeof window !== "undefined") {
    const s = getSession();
    if (s && s.email === email.toLowerCase().trim()) {
      localStorage.setItem(KEY, JSON.stringify({ ...s, email: next.email, name: next.name }));
    }
  }
  return { ok: true, account: next };
}

// ---------- Admin accounts ----------

export function listAdminAccounts(): Account[] {
  return read()
    .filter(a => a.role === "admin")
    .sort((a, b) => Number(isSuperAdmin(b.email)) - Number(isSuperAdmin(a.email)));
}

export function createAdminAccount(input: { name: string; email: string; password: string; username?: string }):
  { ok: true; account: Account } | { ok: false; error: string } {
  const email = input.email.toLowerCase().trim();
  const list = read();
  if (!input.name.trim()) return { ok: false, error: "Name is required." };
  if (!email) return { ok: false, error: "Email is required." };
  if (list.some(a => a.email === email)) return { ok: false, error: "An account with that email already exists." };
  if (input.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
  let username = (input.username || email.split("@")[0]).toLowerCase().trim();
  while (list.some(a => a.username === username)) username = `${username}1`;
  let code = generateReferralCode();
  while (list.some(a => a.referralCode === code)) code = generateReferralCode();
  const acct: Account = {
    email, password: input.password, role: "admin",
    name: input.name.trim(), username, referralCode: code,
  };
  write([...list, acct]);
  return { ok: true, account: acct };
}

export function updateAdminAccount(
  email: string,
  patch: { name?: string; email?: string; password?: string },
): { ok: true; account: Account } | { ok: false; error: string } {
  if (isSuperAdmin(email)) {
    if (patch.email !== undefined && !isSuperAdmin(patch.email)) {
      return { ok: false, error: "The super admin email cannot be changed." };
    }
    const { email: _ignored, ...rest } = patch;
    return adminUpdateAccount(email, rest);
  }
  return adminUpdateAccount(email, patch);
}

/** Soft delete: the admin record is retained with deletion metadata. */
export function deleteAdminAccount(email: string, byEmail?: string): { ok: true } | { ok: false; error: string } {
  if (isSuperAdmin(email)) return { ok: false, error: "The super admin account cannot be deleted." };
  const actor = byEmail ?? getSession()?.email ?? "";
  const list = read();
  const idx = list.findIndex(a => a.email === email.toLowerCase().trim());
  if (idx === -1) return { ok: false, error: "Account not found." };
  list[idx] = { ...list[idx], status: "deleted", deletedAt: new Date().toISOString(), deletedBy: actor };
  write(list);
  audit({ at: new Date().toISOString(), action: "soft-delete", targetEmail: list[idx].email, byEmail: actor });
  return { ok: true };
}
