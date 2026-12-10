import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Name of the department that kiosk problems are handed to (code "ops"), as it is named in Settings > Departments and heads.
 * Texts that name this department take it from here, so they follow a rename (owner's request 10 Dec 2026: always the full name, never "Ops").
 */
export const opsDepartmentName = cache(async (): Promise<string> => {
  const { data } = await (await createClient()).from("departments").select("name").eq("code", "ops").maybeSingle<{ name: string }>();
  return data?.name ?? "—";
});
