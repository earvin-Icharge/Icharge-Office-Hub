import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** What the database works out from the rental orders (rental_figures; Leaders only). Money is in pesos. */
export type RentalMonth = { month: string; rentals: number; sales: number; paid: number; customers: number; returning: number; kiosks: number; unpaid_n: number; unpaid_amount: number; days: number };
export type RentalNow = Omit<RentalMonth, "month">;
export type RentalMover = { sn: string; name: string; now_sales: number; before_sales: number; now_rentals: number; before_rentals: number; diff: number };
/**
 * A kiosk gone quiet. manager: its account manager, the owner of the iCharge client it belongs to (null when it has none).
 * task_*: the task to check it: the open one, or else the one finished since the kiosk went quiet (task_status "done", with its note).
 */
export type RentalQuiet = {
  sn: string; name: string; before: number; before_sales: number; last_day: string; manager_id: string | null; manager: string | null;
  task_id: string | null; task_ref: number | null; task_status: string | null; task_due: string | null; task_done_at: string | null; task_note: string | null; task_to: string | null;
  model: string | null; slots: number | null; screen: boolean | null;       // from the back office's kiosk list (version 1.0.16)
};
/** A quiet kiosk is checked within this many working days (the same number as in the database rule quiet_kiosk_check). */
export const QUIET_CHECK_DAYS = 3;
type Bucket = { n: number; amount: number };
export type RentalFigures = {
  has_data: true; first_day: string; last_day: string; last_at: string; month: string; from_day: string; to_day: string;
  /** The period shown: one month, or a whole year. "cur" is that period, "prev" the month or year before it (null when the orders do not go back that far). */
  period: "month" | "year"; year: number;
  cur: RentalNow;
  prev: { rentals: number; sales: number; customers: number; kiosks: number; days: number; from_day: string; to_day: string } | null;
  months: RentalMonth[];
  target: { rentals: number | null; sales: number | null; months: number };
  renting_now: number; office: number; no_name: number; free: number; source: Record<string, number>; returned: number; returned_elsewhere: number; median_minutes: number | null;
  money: { dividend: number; platform: number; branch: number; agent: number };
  days: { day: string; rentals: number; sales: number }[]; hours: number[]; weekdays: { dow: number; days: number; rentals: number }[];
  durations: Record<(typeof RENTAL_LENGTHS)[number], number>;
  kiosks: { sn: string; name: string; rentals: number; sales: number }[];
  kiosks_90: number;
  movers: { up: RentalMover[]; down: RentalMover[]; up_n: number; down_n: number };
  staff: { name: string; rentals: number; sales: number; kiosks: number }[];
  clients: { top: { id: string; name: string; kiosks: number; rentals: number; sales: number }[]; unlinked: { kiosks: number; sales: number }; linked: number };
  /** Things to act on are always as of the end of the orders, whatever period is shown. */
  unpaid_all: Bucket & { d30: Bucket; d90: Bucket; older: Bucket; marked: number };
  collected: Bucket;
  /** with_task: kiosks with an open task to check them. checked: the task is finished. no_manager: nothing open and no account manager. */
  quiet: { n: number; since: string; sales_before: number; with_task: number; checked: number; no_manager: number; all: RentalQuiet[] };
};
export const RENTAL_LENGTHS = ["under_1h", "h1_3", "h3_6", "h6_24", "over_24h"] as const;

/** What to show: a month ("2026-11"), a whole year ("2026"), or nothing for the latest month in the orders. */
export type RentalPeriod = { month?: string; year?: string };
export function readPeriod(sp: { month?: string; year?: string }): RentalPeriod {
  if (sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month)) return { month: sp.month };
  if (sp.year && /^\d{4}$/.test(sp.year)) return { year: sp.year };
  return {};
}

/** The figures for a period. Null when no order has been uploaded yet. */
export const rentalFigures = cache(async (month?: string, year?: string): Promise<RentalFigures | null> => {
  const { data, error } = await (await createClient()).rpc("rental_figures", { p_month: month ? `${month}-01` : null, p_year: !month && year ? Number(year) : null });
  if (error) { console.error("Rental figures:", error.message); throw new Error(error.message); }
  return (data as { has_data: boolean }).has_data ? (data as RentalFigures) : null;
});

export type UnpaidRow = { order_id: string; ordered_at: string; day: string; user_id: string; rent_site: string; rent_sn: string; power_bank_id: string | null; order_amount: number;
  status: string | null; note: string | null; marked_at: string | null; marked_by: string | null; age: "d30" | "d90" | "older" };
export type UnpaidList = { last_day: string; all: Bucket; ages: Partial<Record<"d30" | "d90" | "older", Bucket>>; marks: Record<string, number>; n: number; amount: number; rows: UnpaidRow[] };
export const UNPAID_AGES = ["d30", "d90", "older"] as const;
export const FOLLOWUP_MARKS = ["contacted", "promised", "no_answer", "stopped"] as const;

/** Orders waiting for payment, newest first (rental_unpaid; Leaders only). */
export async function unpaidOrders(age: string, show: string, limit: number, offset: number): Promise<UnpaidList> {
  const { data, error } = await (await createClient()).rpc("rental_unpaid", { p_age: age, p_show: show, p_limit: limit, p_offset: offset });
  if (error) { console.error("Unpaid orders:", error.message); throw new Error(error.message); }
  return data as UnpaidList;
}

export const peso = (n: number, digits = 0) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
/** "43.1" for an average a day; no decimals from 100 up. */
export const perDay = (total: number, days: number) => (days > 0 ? (total / days).toLocaleString("en-US", { maximumFractionDigits: total / days >= 100 ? 0 : 1 }) : "—");
export const daysInMonth = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

