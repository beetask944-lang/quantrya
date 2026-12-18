import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { defaultMembershipContent, membershipContentSchema } from "./membership-content";

const keyFor = (id: string) => `membership-content:${id}`;

export const listMembershipContent = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const defaults = defaultMembershipContent();
  const { data, error } = await db.from("platform_settings").select("key,value").in("key", defaults.map(item => keyFor(item.id)));
  if (error) throw new Error("Unable to load membership plans.");
  return defaults.map(fallback => {
    const parsed = membershipContentSchema.safeParse(data?.find(row => row.key === keyFor(fallback.id))?.value);
    return parsed.success && parsed.data.id === fallback.id ? parsed.data : fallback;
  });
});

export const saveMembershipContent = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().uuid(), plan: membershipContentSchema }))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: session } = await db.from("platform_sessions").select("email,role").eq("token", data.token).maybeSingle();
    if (!session || session.role !== "admin") throw new Error("Not authorised.");
    const { data: account } = await db.from("platform_accounts").select("role,status").eq("email", session.email).maybeSingle();
    if (!account || account.role !== "admin" || account.status !== "active") throw new Error("Not authorised.");
    const { error } = await db.from("platform_settings").upsert({ key: keyFor(data.plan.id), value: data.plan, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error("Unable to save membership plan.");
    return { ok: true };
  });