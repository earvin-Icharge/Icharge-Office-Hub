import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Flash } from "@/components/Flash";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { decideRefund, markPaid } from "../actions";
import { SaveForm } from "@/components/SaveForm";

export const metadata = { title: "Refund requests" };
const field = "h-10 rounded-[10px] border border-field bg-white px-3 text-sm min-w-0";
const btn = "h-10 rounded-[10px] px-4 text-sm font-semibold";

/** Finance: view, approve and mark paid (spec 4.9). */
export default async function RefundsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (!viewer) notFound();
  const supabase = await createClient();
  const { data: lead } = await supabase.rpc("is_cs_lead");
  if (!(viewer.finance || lead || viewer.level === "leader")) notFound();
  const t = await getTranslations("cs");
  const format = await getFormatter();
  const sp = await searchParams;
  // Refunds still to approve or pay are always listed (oldest first); finished ones: the newest 200.
  const SEL = "id, case_id, case_ref, amount, payment_method, order_no, status, reference_no, created_at, requested_by";
  const [open, closed] = await Promise.all([
    supabase.from("cs_refund_requests").select(SEL).in("status", ["requested", "approved"]).order("created_at").limit(1000),
    supabase.from("cs_refund_requests").select(SEL).in("status", ["paid", "rejected"]).order("created_at", { ascending: false }).limit(200),
  ]);
  const rows = [...(open.data ?? []), ...(closed.data ?? [])] as { id: string; case_id: string; case_ref: string | null; amount: number; payment_method: string; order_no: string | null; status: string; reference_no: string | null; created_at: string; requested_by: string }[];
  const canAct = viewer.finance || viewer.level === "leader";
  return (
    <>
      <Link href="/cs" className="text-sm font-semibold text-leaf">← {t("title")}</Link>
      <h1 className="font-display text-[26px] font-bold min-[700px]:text-[30px]">{t("refunds")}</h1>
      <Flash ok={sp.ok ? t("ok.saved") : null} error={sp.error} />
      <section className="overflow-hidden rounded-[14px] border border-line bg-white">
        <ul>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 first:border-t-0">
              <span className="text-sm"><b>#{r.case_ref ?? "—"}</b> · ₱{r.amount} · {r.payment_method} · {r.order_no ?? "—"} · <span className="text-muted">{format.dateTime(new Date(r.created_at), { day: "numeric", month: "short" })}</span> · <b>{r.status}</b>{r.reference_no ? ` · ${r.reference_no}` : ""}</span>
              {canAct && r.requested_by !== viewer.id && r.status === "requested" && (
                <SaveForm action={decideRefund} className="flex gap-2"><input type="hidden" name="id" value={r.id} />
                  <button name="decision" value="approve" className={`${btn} bg-charge font-bold text-forest`}>{t("approve")}</button>
                  <button name="decision" value="reject" className={`${btn} border border-[#FCA5A5] bg-white text-danger`}>{t("reject")}</button></SaveForm>
              )}
              {canAct && r.requested_by !== viewer.id && r.status === "approved" && (
                <SaveForm action={markPaid} data-paid-form className="flex w-full flex-wrap gap-2"><input type="hidden" name="id" value={r.id} />
                  <input name="reference" required minLength={3} aria-label={t("reference")} placeholder={t("reference")} className={`${field} max-w-sm flex-1 basis-52`} />
                  <button className={`${btn} shrink-0 whitespace-nowrap bg-charge font-bold text-forest`}>{t("paid")}</button></SaveForm>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
