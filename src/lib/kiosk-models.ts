import { createClient } from "@/lib/supabase/server";

/**
 * Each kiosk's model (version 1.0.16, owner's request and answers of 11 Dec 2026). The database works the model out from the back office's
 * kiosk list: 4 slots = iCharge 4, 6 = iCharge 6, 8 = 8 Plus, 12 without a screen = iCharge 12, 12 with a screen = 12 Pro.
 * 24 slots is a 24 Max or a 24 Pro Max; the list cannot tell them apart, so "model" stays empty until the owner's list is loaded.
 */
export type KioskModelRow = { sn: string; name: string; slots: number | null; screen: boolean | null; model: string | null; online: boolean | null; last_day: string | null; quiet: boolean };
export type KioskModels = { listed: number; listed_at: string | null; rows: KioskModelRow[] };
type Kind = { model: string | null; slots: number | null };
type Words = (key: "unknown" | "model24" | "slots" | "screen" | "noScreen", values?: { n: number }) => string;

/** Every kiosk the app knows, with its model (kiosk_models; Leaders only). */
export async function kioskModels(): Promise<KioskModels> {
  const { data, error } = await (await createClient()).rpc("kiosk_models");
  if (error) { console.error("Kiosk models:", error.message); throw new Error(error.message); }
  return data as KioskModels;
}

/** The model as shown: its name, or what is known when the name is not ("24 Max or 24 Pro Max", "0 slots", "Model not known"). */
export const modelName = (t: Words, k: Kind) => k.model ?? (k.slots == null ? t("unknown") : k.slots === 24 ? t("model24") : t("slots", { n: k.slots }));
/** The model and, for a kiosk in the back office's list, whether it has a screen: "8 Plus · with screen". */
export const modelAndScreen = (t: Words, k: Kind & { screen: boolean | null }) => `${modelName(t, k)}${k.slots == null ? "" : ` · ${k.screen ? t("screen") : t("noScreen")}`}`;
/** One key per kind of kiosk, for the summary and its filter links: the model (or the slots) and the screen. */
export const groupKey = (k: Kind & { screen: boolean | null }) => `${k.model ?? (k.slots == null ? "unknown" : `slots-${k.slots}`)}${k.screen ? "+screen" : ""}`;
