import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const requestSchema = z.object({
  token: z.string().uuid(),
  email: z.string().email(),
});

const archiveSchema = z.object({
  sourceName: z.string(),
  sourceGeneratedAt: z.string(),
  sections: z.object({
    transactions: z.array(z.number().int().positive()),
    trades: z.array(z.number().int().positive()),
    chat: z.array(z.number().int().positive()),
  }),
  pages: z.array(
    z.object({
      pageNumber: z.number().int().positive(),
      text: z.string(),
    }),
  ),
});

export type LegacyHistoryArchive = z.infer<typeof archiveSchema>;
export type LegacyHistorySection = keyof LegacyHistoryArchive["sections"];

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const getLegacyHistoryArchive = createServerFn({ method: "POST" })
  .inputValidator((d) => requestSchema.parse(d))
  .handler(async ({ data }) => {
    const database = await db();
    const email = data.email.toLowerCase().trim();
    const { data: session, error: sessionError } = await database
      .from("platform_sessions")
      .select("email,role")
      .eq("token", data.token)
      .maybeSingle();
    if (sessionError) throw new Error("Could not verify your session.");
    if (!session || session.role !== "user" || session.email.toLowerCase().trim() !== email) {
      throw new Error("Not authorised.");
    }

    const { data: account, error: accountError } = await database
      .from("platform_accounts")
      .select("role,status,data")
      .eq("email", email)
      .maybeSingle();
    if (accountError) throw new Error("Could not verify your account.");
    if (!account || account.role !== session.role || account.status !== "active") {
      throw new Error("Account unavailable.");
    }

    const profileData = account.data as Record<string, unknown> | null;
    const rawArchive = profileData?.legacyHistoryArchive;
    return { archive: rawArchive == null ? null : archiveSchema.parse(rawArchive) };
  });
