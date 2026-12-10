import { NextResponse, type NextRequest } from "next/server";
import { toCsv } from "@/lib/csv";
import { downloadViewer } from "@/lib/export-guard";
import { FOLLOWUP_MARKS, UNPAID_AGES, unpaidOrders } from "@/lib/rentals";

const MARK: Record<string, string> = { contacted: "Contacted", promised: "Promised to pay", no_answer: "No answer", stopped: "Stopped following up" };

/** The follow-up list of orders waiting for payment, as shown on the page (opens in Excel). Leaders only, like the page. */
export async function GET(request: NextRequest) {
  const viewer = await downloadViewer();
  if (viewer instanceof NextResponse) return viewer;
  if (viewer.level !== "leader") return new NextResponse("Not allowed", { status: 403 });
  const q = request.nextUrl.searchParams;
  const age = (UNPAID_AGES as readonly string[]).includes(q.get("age") ?? "") ? q.get("age")! : "";
  const show = q.get("show") === "todo" || (FOLLOWUP_MARKS as readonly string[]).includes(q.get("show") ?? "") ? q.get("show")! : "";
  const list = await unpaidOrders(age, show, 5000, 0);
  const manila = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString().slice(0, 16).replace("T", " ") : "");
  const head = ["Order ID", "Rented (Philippine time)", "Kiosk", "Serial no.", "Customer no.", "Power bank ID", "Amount (PHP)", "Follow-up", "Note", "Marked by", "Marked (Philippine time)"];
  const csv = toCsv(head, list.rows.map((o) => [{ digits: o.order_id }, manila(o.ordered_at), o.rent_site, o.rent_sn, o.user_id, o.power_bank_id ?? "", o.order_amount, o.status ? MARK[o.status] : "Not followed up", o.note ?? "", o.marked_by ?? "", manila(o.marked_at)]));
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${list.last_day}_Unpaid-orders.csv"` } });
}
