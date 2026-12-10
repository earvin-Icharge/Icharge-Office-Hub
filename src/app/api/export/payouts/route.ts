import { NextResponse, type NextRequest } from "next/server";
import { payoutRows } from "@/lib/payouts";
import { downloadViewer } from "@/lib/export-guard";
import { toCsv } from "@/lib/csv";

/** Finance's monthly payout export (opens in Excel). */
export async function GET(request: NextRequest) {
  const viewer = await downloadViewer();
  if (viewer instanceof NextResponse) return viewer;
  if (!(viewer.level === "leader" || viewer.finance)) return new NextResponse("Not allowed", { status: 403 });
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new NextResponse("Bad month", { status: 400 });
  const rows = await payoutRows(month);
  // The Business Development share is visible only to the Business Development person and Leaders.
  const bd = viewer.level === "leader";
  const head = ["Client", "Business Development person", "Kiosks", "Rentals", "Sales (PHP)", "Venue share", "Venue share due (PHP)", ...(bd ? ["Business Development share", "Business Development share due (PHP)"] : [])];
  const csv = toCsv(head, rows.map((r) => [r.client, r.owner, r.kiosks, r.rentals, r.sales, r.venueRate, r.venueDue ?? "", ...(bd ? [r.bdRate, r.bdDue ?? ""] : [])]));
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${month}_Payouts.csv"` } });
}
