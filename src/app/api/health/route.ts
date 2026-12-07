import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

/**
 * Health check for the outside uptime alert (.github/workflows/uptime.yml, LESSONS X-001).
 * 200 only when the site answers AND the database answers. Public: holds no private data.
 */
export async function GET() {
  let database = false;
  try {
    const read = createAdminClient().from("app_settings").select("key").limit(1);
    const timeout = new Promise<{ error: { message: string } }>((resolve) => setTimeout(() => resolve({ error: { message: "no answer in 8 seconds" } }), 8000));
    const { error } = await Promise.race([read, timeout]);
    if (error) console.error("Health check: database problem:", error.message);
    database = !error;
  } catch (e) {
    console.error("Health check: database problem:", e);
  }
  return NextResponse.json(
    { ok: database, site: true, database, version: APP_VERSION, time: new Date().toISOString() },
    { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
