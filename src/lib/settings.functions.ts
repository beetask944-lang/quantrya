/**
 * Server-backed platform settings.
 *
 * Some settings (like the AI bot configuration) are set by an administrator but
 * must be visible to every visitor on the deployed site. Browser storage cannot
 * do that, so those settings live in the database instead.
 */
import { createServerFn } from "@tanstack/react-start";

/* eslint-disable @typescript-eslint/no-explicit-any */

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function isAdminToken(token: string | undefined) {
  if (!token) return false;
  const db = await admin();
  const { data } = await db.from("platform_sessions").select("role").eq("token", token).maybeSingle();
  return (data as { role: string } | null)?.role === "admin";
}

/** Public read of a settings key. */
export const cloudGetSetting = createServerFn({ method: "POST" })
  .inputValidator((d: { key: string }) => d)
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: row } = await db
      .from("platform_settings")
      .select("value")
      .eq("key", data.key)
      .maybeSingle();
    return { ok: true as const, value: ((row as { value: any } | null)?.value ?? null) as any };
  });

/** Admin-only write of a settings key. */
export const cloudSaveSetting = createServerFn({ method: "POST" })
  .inputValidator((d: { token?: string; key: string; value: any }) => d)
  .handler(async ({ data }) => {
    if (!(await isAdminToken(data.token))) return { ok: false as const, error: "Not authorised." };
    const db = await admin();
    const { error } = await db
      .from("platform_settings")
      .upsert({ key: data.key, value: data.value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });
