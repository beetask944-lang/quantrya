import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { REWARD_TYPES, requireRewardOwner, rewardCredit } from "./reward-policy";
import type { Reward } from "./admin-store";

const access = z.object({ token: z.string().uuid().optional() });
const rewardSchema = z.object({
  id: z.number().int().positive().safe(), email: z.string().min(1).max(254).transform(e => e.toLowerCase().trim()),
  user: z.string().max(200), title: z.string().trim().min(1).max(200),
  type: z.enum(REWARD_TYPES),
  amount: z.number().positive().finite(), note: z.string().max(1000).optional(),
  status: z.enum(["assigned", "credited"]), createdAt: z.string().max(100),
});
async function rewardAccess(token?: string) {
  if (!token) throw new Error("Please sign in again.");
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: session } = await db.from("platform_sessions").select("email,role").eq("token", token).maybeSingle();
  if (!session) throw new Error("Please sign in again.");
  const { data: account } = await db.from("platform_accounts").select("email,role,status").eq("email", session.email).maybeSingle();
  if (!account || account.status !== "active" || account.role !== session.role) throw new Error("Not authorised.");
  return { db, actor: { email: account.email, role: account.role } };
}
export const listRewardsFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await rewardAccess(data.token);
    let query = db.from("platform_rewards").select("id,email,data,amount,status").neq("status", "deleted").order("created_at", { ascending: false });
    if (actor.role !== "admin") query = query.eq("email", actor.email.toLowerCase().trim());
    const rewards: Reward[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data: rows, error } = await query.range(offset, offset + 499);
      if (error) throw new Error("Could not load rewards.");
      for (const row of rows ?? []) rewards.push({ ...(row.data as unknown as Reward), id: Number(row.id), email: row.email, amount: Number(row.amount), status: row.status === "credited" ? "credited" : "assigned" });
      if (!rows || rows.length < 500) break;
    }
    return rewards;
  });
export const saveRewardsFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ rewards: z.array(rewardSchema).max(2000) }).parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await rewardAccess(data.token);
    if (actor.role !== "admin") throw new Error("Not authorised.");
    if (!data.rewards.length) return { ok: true };
    const { error } = await db.from("platform_rewards").upsert(data.rewards.map(r => ({
      id: r.id, email: r.email, amount: Math.round(r.amount * 100) / 100, data: r, status: r.status,
    })), { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error("Could not save rewards.");
    return { ok: true };
  });
export const collectRewardFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ id: z.number().int().positive().safe() }).parse(d))
  .handler(async ({ data }) => {
    if (!data.token) throw new Error("Please sign in again.");
    const { db, actor } = await rewardAccess(data.token);
    const { data: row } = await db.from("platform_rewards").select("email,amount,status").eq("id", data.id).maybeSingle();
    if (!row || row.status === "deleted") throw new Error("Reward not available.");
    requireRewardOwner(actor, row.email);
    rewardCredit(row.status, Number(row.amount));
    const { data: result, error } = await db.rpc("collect_platform_reward", { _token: data.token, _id: data.id });
    if (error) throw new Error("Could not collect reward. Please retry.");
    return result as { status: string; alreadyCollected: boolean; balance: number };
  });
export const deleteRewardFn = createServerFn({ method: "POST" })
  .inputValidator(d => access.extend({ id: z.number().int().positive().safe() }).parse(d))
  .handler(async ({ data }) => {
    const { db, actor } = await rewardAccess(data.token);
    if (actor.role !== "admin") throw new Error("Not authorised.");
    const { error } = await db.from("platform_rewards").update({ status: "deleted" }).eq("id", data.id);
    if (error) throw new Error("Could not delete reward.");
    return { ok: true };
  });