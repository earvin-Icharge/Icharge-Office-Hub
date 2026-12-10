import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** What the database works out from the rental orders for one month (rental_figures; Leaders only). Money is in pesos. */
export type RentalMonth = { month: string; rentals: number; sales: number; paid: number; customers: number; returning: number; kiosks: number; unpaid_n: number; unpaid_amount: number; days: number };
export type RentalFigures = {
  has_data: true; first_day: string; last_day: string; last_at: string; month: string; from_day: string; to_day: string;
  months: RentalMonth[];
  renting_now: number; office: number; no_name: number; free: number; source: Record<string, number>; returned: number; returned_elsewhere: number; median_minutes: number | null;
  money: { dividend: number; platform: number; branch: number; agent: number };
  days: { day: string; rentals: number; sales: number }[]; hours: number[]; weekdays: { dow: number; days: number; rentals: number }[];
  durations: Record<(typeof RENTAL_LENGTHS)[number], number>;
  kiosks: { sn: string; name: string; rentals: number; sales: number }[];
  staff: { name: string; rentals: number; sales: number; kiosks: number }[];
  quiet: { n: number; since: string; list: { sn: string; name: string; before: number; last_day: string }[] };
};
export const RENTAL_LENGTHS = ["under_1h", "h1_3", "h3_6", "h6_24", "over_24h"] as const;

/** The figures for a month ("2026-11"), or for the latest month in the orders. Null when no order has been uploaded yet. */
export const rentalFigures = cache(async (month?: string): Promise<RentalFigures | null> => {
  const { data, error } = await (await createClient()).rpc("rental_figures", { p_month: month ? `${month}-01` : null });
  if (error) { console.error("Rental figures:", error.message); throw new Error(error.message); }
  return (data as { has_data: boolean }).has_data ? (data as RentalFigures) : null;
});

export const peso = (n: number, digits = 0) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
/** "43.1" for an average a day; no decimals from 100 up. */
export const perDay = (total: number, days: number) => (days > 0 ? (total / days).toLocaleString("en-US", { maximumFractionDigits: total / days >= 100 ? 0 : 1 }) : "—");
