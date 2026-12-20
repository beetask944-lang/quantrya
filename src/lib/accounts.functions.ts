/**
 * Server-backed account storage.
 *
 * Accounts used to live only in the visitor's browser, so a user who signed up
 * on the deployed site was invisible to everyone else (including admins) and
 * vanished with the browser's storage. These server functions keep every
 * account in the platform database instead, and the browser keeps a cache.
 *
 * Access rules (enforced here, since the database tables deny all direct access):
 *  - anyone may register or sign in
 *  - a signed-in caller may save their own account
 *  - only an admin may list every account or save someone else's account
 */
import { createServerFn } from "@tanstack/react-start";
import { normalizeClearSelection } from "./account-clearing";
import { isSuperAdmin } from "./super-admin";
import { normalizeReferralCode, referralEligible, type ReferralPayment } from "./referral-policy";
import { z } from "zod";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type CloudAccount = {
  email: string;
  username: string;
  role: "user" | "admin";
  status?: string;
  phone?: string;
  profitTransferEnabled?: boolean;
  profitTransferLimit?: number | null;
  /** Everything else on the profile (name, avatar, KYC, referral, location...). */
  [key: string]: any;
};

type Row = {
  email: string;
  username: string;
  phone: string | null;
  role: string;
  status: string;
  data: Record<string, any>;
  created_at: string;
};

const SERVER_MANAGED_ACCOUNT_DATA_KEYS = ["profitTransferEnabled", "profitTransferLimit"] as const;

function preserveServerManagedAccountData(next: Record<string, any>, current: Record<string, any> | null | undefined) {
  const preserved = { ...next };
  for (const key of SERVER_MANAGED_ACCOUNT_DATA_KEYS) {
    if (current && Object.prototype.hasOwnProperty.call(current, key)) preserved[key] = current[key];
    else delete preserved[key];
  }
  return preserved;
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function hash(email: string, password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`quantyra:${email.toLowerCase()}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function toAccount(row: Row): CloudAccount {
  const profileData = { ...(row.data ?? {}) };
  return {
    ...profileData,
    email: row.email,
    username: row.username,
    phone: row.phone ?? undefined,
    role: row.role as "user" | "admin",
    status: row.status,
  } as CloudAccount;
}

/** Splits an account object into the table's columns. The password never lands in `data`. */
function toRow(account: CloudAccount) {
  const { password: _pw, ...rest } = account as Record<string, unknown>;
  const profileData = rest as Record<string, any>;
  for (const key of SERVER_MANAGED_ACCOUNT_DATA_KEYS) delete profileData[key];
  return {
    email: String(account.email).toLowerCase().trim(),
    username: String(account.username).toLowerCase().trim(),
    phone: (account.phone as string | undefined) ?? null,
    role: account.role === "admin" ? "admin" : "user",
    status: (account.status as string | undefined) ?? "active",
    data: profileData,
    updated_at: new Date().toISOString(),
  };
}

const onlyDigits = (s: string) => s.replace(/\D/g, "");

async function sessionOwner(token: string | undefined) {
  if (!token) return null;
  const db = await admin();
  const { data } = await db
    .from("platform_sessions")
    .select("email,role,platform_accounts(role,status)")
    .eq("token", token)
    .maybeSingle();
  if (!data) return null;
  const account = data.platform_accounts as { role: string; status: string } | null;
  if (!account || account.role !== data.role || account.status === "deleted" || account.status === "disabled") return null;
  if (data.role === "admin" && account.status !== "active") return null;
  return data;
}

/** Registers an account centrally. Returns a session token plus the stored account. */
export const cloudRegister = createServerFn({ method: "POST" })
  .inputValidator((d: { account: CloudAccount; password: string }) => d)
  .handler(async ({ data }) => {
    const db = await admin();
    const row = toRow(data.account);
    const referral = normalizeReferralCode(data.account.referredBy);
    if (referral) {
      // Resolve the code centrally, not from the registering browser's cache.
      const { data: referrers, error: referralError } = await db.from("platform_accounts")
        .select("email,status,data").eq("role", "user")
        .ilike("data->>referralCode", referral.replace(/[\\%_]/g, "\\$&"));
      if (referralError) return { ok: false as const, error: "Could not validate referral code. Please try again." };
      const referrer = referrers?.find(a => {
        const profile = a.data as Record<string, unknown> | null;
        return normalizeReferralCode(profile?.referralCode) === referral && a.status !== "deleted" && a.status !== "disabled";
      });
      if (!referrer) return { ok: false as const, error: "Referral code not found." };
      const { data: payments, error: paymentError } = await db.from("platform_payments")
        .select("email,status,data").eq("email", referrer.email).eq("status", "approved").eq("data->>type", "deposit");
      if (paymentError) return { ok: false as const, error: "Could not validate referral code. Please try again." };
      if (!referralEligible(referrer.email, (payments ?? []) as ReferralPayment[]))
        return { ok: false as const, error: "Referral code unfulfilled, please use another code." };
      const profile = referrer.data as Record<string, unknown> | null;
      row.data.referredBy = normalizeReferralCode(profile?.referralCode);
    } else {
      delete row.data.referredBy;
    }
    const { data: cleared } = await db.from("platform_cleared_accounts").select("email").eq("email", row.email).maybeSingle();
    if (cleared) return { ok: false as const, error: "This account was permanently cleared and cannot be restored." };
    const phoneDigits = onlyDigits(row.phone ?? "");

    const { data: existing } = await db
      .from("platform_accounts")
      .select("email, username, phone");
    const all = (existing ?? []) as { email: string; username: string; phone: string | null }[];
    if (all.some(a => a.email === row.email)) return { ok: false as const, error: "An account with that email already exists." };
    if (all.some(a => a.username === row.username)) return { ok: false as const, error: "That username is taken." };
    if (phoneDigits && all.some(a => onlyDigits(a.phone ?? "") === phoneDigits))
      return { ok: false as const, error: "An account with that phone number already exists." };

    const { error } = await db.from("platform_accounts").insert({
      ...row,
      password_hash: await hash(row.email, data.password),
    });
    if (error) return { ok: false as const, error: "Could not create your account. Please try again." };

    const { data: session } = await db
      .from("platform_sessions")
      .insert({ email: row.email, role: row.role })
      .select("token")
      .single();

    return { ok: true as const, token: (session as { token: string } | null)?.token ?? null, account: { ...data.account, referredBy: row.data.referredBy } };
  });

/** Signs in with an email, username or phone number. */
export const cloudLogin = createServerFn({ method: "POST" })
  .inputValidator((d: { identifier: string; password: string }) => d)
  .handler(async ({ data }) => {
    const db = await admin();
    const id = data.identifier.toLowerCase().trim();
    const idDigits = onlyDigits(id);
    const identityQuery = db
      .from("platform_accounts")
      .select("email,username,phone,role,status,data,password_hash")
      .or(`email.eq.${id},username.eq.${id}`)
      .limit(1);
    const phoneQuery = idDigits
      ? db
          .from("platform_accounts")
          .select("email,username,phone,role,status,data,password_hash")
          .ilike("phone", `%${idDigits}%`)
          .limit(1)
      : Promise.resolve({ data: [] as (Row & { password_hash: string })[] });
    const [identityResult, phoneResult] = await Promise.all([identityQuery, phoneQuery]);
    const rows = [...(identityResult.data ?? []), ...(phoneResult.data ?? [])];
    const list = (rows ?? []) as (Row & { password_hash: string })[];
    const match = list.find(
      r => r.email === id || r.username === id || (!!idDigits && onlyDigits(r.phone ?? "") === idDigits),
    );
    if (!match) return { ok: false as const, error: "Invalid email or password." };
    if (match.password_hash !== (await hash(match.email, data.password)))
      return { ok: false as const, error: "Invalid email or password." };
    if (match.status === "disabled" || match.status === "deleted")
      return { ok: false as const, error: "This account is not available. Contact support." };

    const { data: session, error: sessionError } = await db
      .from("platform_sessions")
      .insert({ email: match.email, role: match.role })
      .select("token")
      .single();
    if (sessionError || !session?.token) {
      return { ok: false as const, error: "Could not start your session. Please try again." };
    }

    const [walletResult, earningsResult] = await Promise.all([
      db.from("platform_wallets").select("balance").eq("email", match.email).maybeSingle(),
      db.from("platform_earnings").select("amount").eq("email", match.email).maybeSingle(),
    ]);

    return {
      ok: true as const,
      token: session.token,
      account: toAccount(match),
      initialBalances: {
        balance: Number(walletResult.data?.balance ?? 0),
        profitBalance: Number(earningsResult.data?.amount ?? 0),
      },
    };
  });

/** Admin-only: every account on the platform, without passwords. */
export const cloudListAccounts = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    if (!actor || actor.role !== "admin") return { ok: false as const, error: "Not authorised." };
    const db = await admin();
    const [accountResult, clearedResult] = await Promise.all([
      db.from("platform_accounts")
        .select("email,username,phone,role,status,data,created_at")
        .order("created_at", { ascending: true }),
      db.from("platform_cleared_accounts").select("email"),
    ]);
    const { data: rows, error } = accountResult;
    const { data: cleared, error: clearError } = clearedResult;
    if (error || clearError) return { ok: false as const, error: "Could not load accounts." };
    return { ok: true as const, accounts: ((rows ?? []) as Row[]).map(toAccount), clearedEmails: (cleared ?? []).map(a => a.email) };
  });

/** Saves profile/KYC/status changes. Callers may save their own account; admins may save any. */
export const cloudSaveAccount = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; account: CloudAccount; newPassword?: string }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    const target = String(data.account.email).toLowerCase().trim();
    if (!actor || (actor.role !== "admin" && actor.email !== target))
      return { ok: false as const, error: "Not authorised." };

    const db = await admin();
    const row = toRow(data.account);

    // Deletion is sticky: once an account is deleted on the server, a stale
    // "active" copy from any device can never resurrect it. Only a payload
    // carrying an intentional restore (restoredAt newer than the tombstone)
    // may lift the deletion.
    const { data: current } = await db
      .from("platform_accounts")
      .select("status, data")
      .eq("email", target)
      .maybeSingle();
    if (!current) return { ok: false as const, error: "Account no longer exists and cannot be restored." };
    row.data = preserveServerManagedAccountData(row.data, (current as { data?: Record<string, any> }).data);
    if (current && (current as { status: string }).status === "deleted") {
      const tombstone = ((current as { data?: Record<string, any> }).data?.deletedAt as string | undefined) ?? "";
      const restored = (data.account.restoredAt as string | undefined) ?? "";
      if (!restored || restored <= tombstone) {
        row.status = "deleted";
        row.data = { ...row.data, deletedAt: (current as { data?: Record<string, any> }).data?.deletedAt, deletedBy: (current as { data?: Record<string, any> }).data?.deletedBy };
      }
    }

    const patch = data.newPassword
      ? { ...row, password_hash: await hash(target, data.newPassword) }
      : row;
    const { error } = await db.from("platform_accounts").update(patch).eq("email", target);
    if (error) return { ok: false as const, error: "Could not save the account." };
    return { ok: true as const };
  });

/** Changes the email (primary key) of an existing account. Admin or owner only. */
export const cloudRenameAccount = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; fromEmail: string; account: CloudAccount }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    const from = data.fromEmail.toLowerCase().trim();
    if (!actor || (actor.role !== "admin" && actor.email !== from))
      return { ok: false as const, error: "Not authorised." };
    const db = await admin();
    const { data: current } = await db.from("platform_accounts").select("password_hash,status,data").eq("email", from).maybeSingle();
    if (!current || current.status === "deleted") return { ok: false as const, error: "This account cannot be renamed." };
    const row = toRow(data.account);
    row.data = preserveServerManagedAccountData(row.data, (current as { data?: Record<string, any> }).data);
    if (isSuperAdmin(from) && row.email !== from) return { ok: false as const, error: "The super admin account cannot be renamed." };
    if (row.email !== from) {
      const { error: insertError } = await db.from("platform_accounts").insert({
        ...row,
        password_hash: (current as { password_hash: string } | null)?.password_hash ?? "",
      });
      if (insertError) return { ok: false as const, error: "Could not rename this account." };
      const { error } = await db.from("platform_accounts").delete().eq("email", from);
      if (error) return { ok: false as const, error: "Could not rename this account." };
    } else {
      await db.from("platform_accounts").update(row).eq("email", from);
    }
    return { ok: true as const };
  });

export const cloudSignOut = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string }) => d)
  .handler(async ({ data }) => {
    if (!data.token) return { ok: true as const };
    const db = await admin();
    await db.from("platform_sessions").delete().eq("token", data.token);
    return { ok: true as const };
  });

/** Admin-only: mint a real user session token for a target account. */
export const cloudImpersonateUser = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; email: string }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    if (!actor || actor.role !== "admin" || !data.token) {
      return { ok: false as const, error: "Not authorised." };
    }
    const db = await admin();
    const email = data.email.toLowerCase().trim();
    const { data: target, error } = await db
      .from("platform_accounts")
      .select("email,username,role,status,data")
      .eq("email", email)
      .maybeSingle();
    if (error || !target || target.role !== "user" || target.status !== "active") {
      return { ok: false as const, error: "User account not found or unavailable." };
    }
    const { data: session, error: sessionError } = await db
      .from("platform_sessions")
      .insert({ email: target.email, role: "user" })
      .select("token")
      .single();
    if (sessionError || !session) {
      return { ok: false as const, error: "Could not start the user session." };
    }
    return {
      ok: true as const,
      token: session.token as string,
      account: toAccount(target as Row),
    };
  });

export const cloudClearDeletedAccounts = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; emails: string[] }) => ({ ...d, emails: normalizeClearSelection(d.emails) }))
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    if (!actor || actor.role !== "admin" || !data.token) return { ok: false as const, error: "Not authorised." };
    const db = await admin();
    const { data: result, error } = await db.rpc("admin_clear_deleted_accounts", { _token: data.token, _emails: data.emails });
    if (error) return { ok: false as const, error: "Only deleted user accounts can be cleared. Refresh the list and try again." };
    return { ok: true as const, emails: (result as { emails: string[] }).emails };
  });

/** Administrator-only account edit. The database RPC owns uniqueness checks and password hashing. */
export const adminUpdateUserAccount = createServerFn({ method: "POST" })
  .inputValidator((d: {
    token?: string;
    targetEmail: string;
    newFullName: string;
    newEmail: string;
    newUsername: string;
    newPhone: string;
    newPassword?: string;
  }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    if (!actor || actor.role !== "admin" || !data.token) {
      return { ok: false as const, error: "Not authorised." };
    }
    const db = await admin();
    const { data: result, error } = await db.rpc("admin_update_user_account", {
      _token: data.token,
      _target_email: data.targetEmail.toLowerCase().trim(),
      _new_full_name: data.newFullName.trim(),
      _new_email: data.newEmail.toLowerCase().trim(),
      _new_username: data.newUsername.toLowerCase().trim(),
      _new_phone: data.newPhone.trim() || null,
      _new_password: data.newPassword || null,
    });
    if (error) {
      const message =
        error.message.includes("EMAIL_IN_USE") ? "Email already in use."
          : error.message.includes("USERNAME_IN_USE") ? "Username already in use."
            : error.message.includes("INVALID_EMAIL") ? "Enter a valid email address."
              : error.message.includes("INVALID_FULL_NAME") ? "Full name is required."
                : error.message.includes("INVALID_USERNAME") ? "Enter a valid username."
                : error.message.includes("INVALID_PASSWORD") ? "Password must be at least 6 characters."
                  : error.message.includes("NOT_AUTHORISED") ? "Not authorised."
                    : error.message.includes("TARGET_NOT_FOUND") ? "User not found."
                      : "Could not update user details.";
      return { ok: false as const, error: message };
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return { ok: false as const, error: "Could not update user details." };
    }
    return { ok: true as const, account: toAccount(result as Row) };
  });

/** Signed-in user profile/password update. The RPC verifies the current password before changing it. */
export const userUpdateOwnProfile = createServerFn({ method: "POST" })
  .inputValidator((d: {
    token?: string;
    currentPassword?: string;
    newFullName: string;
    newUsername: string;
    newPhone: string;
    newPassword?: string;
  }) => d)
  .handler(async ({ data }) => {
    const actor = await sessionOwner(data.token);
    if (!actor || actor.role !== "user" || !data.token) {
      return { ok: false as const, error: "Not authorised." };
    }
    const db = await admin();
    const { data: result, error } = await db.rpc("user_update_own_profile", {
      _token: data.token,
      _current_password: data.currentPassword || null,
      _new_full_name: data.newFullName.trim(),
      _new_username: data.newUsername.toLowerCase().trim(),
      _new_phone: data.newPhone.trim() || null,
      _new_password: data.newPassword || null,
    });
    if (error) {
      const message =
        error.message.includes("CURRENT_PASSWORD_INCORRECT") ? "Current password is incorrect."
          : error.message.includes("USERNAME_IN_USE") ? "Username already in use."
            : error.message.includes("INVALID_FULL_NAME") ? "Full name is required."
              : error.message.includes("INVALID_USERNAME") ? "Enter a valid username."
                : error.message.includes("INVALID_PASSWORD") ? "New password must be at least 6 characters."
                  : error.message.includes("NOT_AUTHORISED") ? "Not authorised."
                    : "Could not update profile.";
      return { ok: false as const, error: message };
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      return { ok: false as const, error: "Could not update profile." };
    }
    return { ok: true as const, account: toAccount(result as Row) };
  });

function resetOrigin(origin: string): string | null {
    try {
      const url = new URL(origin);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      url.hash = "";
      url.search = "";
      return url.origin;
    } catch {
      return null;
    }
}

/** Request a recovery link without revealing whether an account exists. */
export const requestPasswordReset = createServerFn({ method: "POST" })
    .inputValidator(z.object({
      email: z.string().trim().email().max(254),
      origin: z.string().min(1).max(2048),
    }))
    .handler(async ({ data }) => {
      const origin = resetOrigin(data.origin);
      if (!origin) return { ok: false as const, error: "Invalid recovery link origin." };
      const rawToken = `${crypto.randomUUID()}${crypto.randomUUID().replace(/-/g, "")}`;
      const db = await admin();
      const { data: created, error } = await db.rpc("create_password_reset_token", {
        _email: data.email.toLowerCase().trim(),
        _raw_token: rawToken,
      });
      if (error) {
        console.error("create_password_reset_token failed", error.message);
        return { ok: false as const, error: "Could not send a reset link. Please try again." };
      }
      if (created !== true) {
        return { ok: true as const };
      }
      const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const apiKey = process.env.RESEND_API_KEY;
      const from = process.env.RESEND_FROM_EMAIL || "Quantyra <onboarding@resend.dev>";
      if (!apiKey) {
        console.error("RESEND_API_KEY is not configured.");
        return { ok: false as const, error: "Could not send a reset link. Please try again." };
      }
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#0f172a">
          <h1 style="font-size:24px">Reset your Quantyra password</h1>
          <p>We received a request to reset your account password. This link expires in 15 minutes.</p>
          <p style="margin:28px 0"><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#16a34a;color:#fff;text-decoration:none;font-weight:bold">Reset Password</a></p>
          <p style="margin:20px 0 8px;font-size:14px;font-weight:bold">Recovery Token</p>
          <p style="margin:0;padding:12px;border-radius:8px;background:#f1f5f9;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5;overflow-wrap:anywhere;user-select:all">${rawToken}</p>
          <p style="margin:8px 0 20px;color:#64748b;font-size:13px">Copy this token if the Reset Password button does not open. It expires in 15 minutes.</p>
          <p>If the button does not work, copy and paste this link:</p>
          <p><a href="${resetUrl}">${resetUrl}</a></p>
          <p style="color:#64748b;font-size:13px">If you did not request this, you can safely ignore this email.</p>
        </div>
      `;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [data.email.toLowerCase().trim()],
          subject: "Reset your Quantyra password",
          html,
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        console.error("Resend password reset email failed", response.status, detail);
        return { ok: false as const, error: "Could not send a reset link. Please try again." };
      }
      return { ok: true as const };
    });

/** Complete a password reset using a valid 15-minute recovery token. */
export const resetPasswordWithToken = createServerFn({ method: "POST" })
    .inputValidator(z.object({
      token: z.string().trim().min(32).max(512),
      newPassword: z.string().min(6).max(128),
    }))
    .handler(async ({ data }) => {
      const db = await admin();
      const { data: result, error } = await db.rpc("complete_password_reset", {
        _raw_token: data.token,
        _new_password: data.newPassword,
      });
      if (error) {
        console.error("complete_password_reset RPC failed", {
          code: error.code,
          message: error.message,
          details: error.details,
        });
        const message =
          error.message.includes("INVALID_OR_EXPIRED_TOKEN") || error.message.includes("INVALID_RESET_TOKEN")
            ? "This reset link is invalid or expired. Request a new one."
            : error.message.includes("INVALID_PASSWORD")
              ? "Password must be at least 6 characters."
              : "The password reset service failed. Please try again.";
        return { ok: false as const, error: message };
      }
      if (!result || typeof result !== "object" || Array.isArray(result)) {
        console.error("complete_password_reset returned an invalid response", result);
        return { ok: false as const, error: "The password reset service returned an invalid response. Please try again." };
      }
      return { ok: true as const };
    });
