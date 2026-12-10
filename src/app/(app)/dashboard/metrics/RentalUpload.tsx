"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MissingColumnError, readRentalFile, type RentalRow } from "@/lib/rental-file";
import { NotExcelError, readSheet } from "@/lib/xlsx-read";
import { finishRentalUpload, uploadRentalPart } from "../actions";

const PART = 1000;                 // orders per request: about 0.3 MB, far below any upload limit
const WAIT_MS = 90_000;            // one part never blocks the screen longer than this
const REASONS = ["no_order_id", "no_user_id", "bad_date", "no_kiosk", "bad_amount", "bad_duration", "no_state", "not_php", "twice"];
type Picked = { id: string; name: string; rows: RentalRow[]; first: string | null; last: string | null };
type Totals = { read: number; added: number; updated: number; bad: { n: number; reason: string }[] };
const ZERO: Totals = { read: 0, added: 0, updated: 0, bad: [] };
type Stage = "idle" | "reading" | "ready" | "saving" | "stopped" | "done";

/**
 * Upload of the back office's rental order file (owner's request, 10 Dec 2026). The Excel file is read here in the browser and sent in
 * parts, so its size does not matter; a part that fails can be sent again without counting anything twice.
 */
export function RentalUpload() {
  const t = useTranslations("dash.rent");
  const format = useFormatter();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [picked, setPicked] = useState<Picked>();
  const [sent, setSent] = useState(0);
  const [sum, setSum] = useState<Totals>(ZERO);
  const [error, setError] = useState<string>();
  const busy = stage === "reading" || stage === "saving";
  const day = (s: string | null) => (s ? format.dateTime(new Date(`${s.replace(" ", "T")}+08:00`), { dateStyle: "medium", timeZone: "Asia/Manila" }) : "—");

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(undefined);
    setPicked(undefined);
    setSent(0);
    setSum(ZERO);
    setStage("reading");
    await new Promise((r) => setTimeout(r, 30));          // let "Reading the file…" show before the heavy work
    try {
      const data = readRentalFile(readSheet(new Uint8Array(await file.arrayBuffer())));
      if (data.rows.length === 0) { setError(t("err.empty")); setStage("idle"); }
      else { setPicked({ id: crypto.randomUUID(), name: file.name, ...data }); setStage("ready"); }
    } catch (err) {
      console.error("Rental order file:", err);
      setError(err instanceof MissingColumnError ? t("err.column", { column: err.column }) : err instanceof NotExcelError ? t("err.notExcel") : t("err.unreadable"));
      setStage("idle");
    }
    if (input.current) input.current.value = "";
  }

  async function send(from: number) {
    if (!picked) return;
    setError(undefined);
    setStage("saving");
    let acc = from === 0 ? ZERO : sum;                    // "Try again" goes on from the part that stopped
    for (let i = from; i < picked.rows.length; i += PART) {
      let r: Awaited<ReturnType<typeof uploadRentalPart>>;
      try {
        r = await Promise.race([
          uploadRentalPart(picked.id, picked.name, picked.rows.slice(i, i + PART)),
          new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), WAIT_MS)),
        ]);
      } catch (err) {
        console.error("Rental order upload:", err);
        r = { ok: false, error: t("stopped", { done: i, n: picked.rows.length }) };
      }
      if (!r.ok) { setError(r.error); setSent(i); setStage("stopped"); return; }
      acc = { read: acc.read + r.read, added: acc.added + r.added, updated: acc.updated + r.updated, bad: [...acc.bad, ...r.bad] };
      setSum(acc);
      setSent(Math.min(i + PART, picked.rows.length));
    }
    await finishRentalUpload().catch((err) => console.error("Rental order upload, refresh:", err));
    setStage("done");
    router.refresh();
  }

  const btn = "min-h-11 w-fit rounded-[10px] px-5 py-2 text-left text-sm font-bold";
  return (
    <section className="flex max-w-[640px] flex-col gap-3 rounded-[14px] border border-line bg-white p-5" data-stage={stage}>
      <h2 className="text-base font-bold">{t("title")}</h2>
      <p className="text-sm text-muted">{t("help")}</p>
      <label className={`inline-flex min-h-11 w-fit cursor-pointer items-center rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-leaf ${busy ? "opacity-50" : ""}`}>
        {t("choose")}
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={busy} onChange={onPick} />
      </label>
      {stage === "reading" && <p role="status" className="text-sm font-semibold">{t("reading")}</p>}
      {picked && stage !== "done" && (
        <p className="text-sm [overflow-wrap:anywhere]"><b>{picked.name}</b><br />{t("found", { n: picked.rows.length, first: day(picked.first), last: day(picked.last) })}</p>
      )}
      {stage === "ready" && picked && <button type="button" onClick={() => send(0)} className={`${btn} bg-charge text-forest`}>{t("uploadN", { n: picked.rows.length })}</button>}
      {stage === "saving" && picked && (
        <div className="flex flex-col gap-1.5">
          <p role="status" className="text-sm font-semibold">{t("saving", { done: sent, n: picked.rows.length })}</p>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={picked.rows.length} aria-valuenow={sent} className="h-3 overflow-hidden rounded-full border border-charge-line bg-charge-soft">
            <div className="h-full bg-charge" style={{ width: `${(sent / picked.rows.length) * 100}%` }} />
          </div>
          <p className="text-xs text-muted">{t("keepOpen")}</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-semibold text-danger">{error}</p>}
      {stage === "stopped" && <button type="button" onClick={() => send(sent)} className={`${btn} border border-field bg-white`}>{t("retry")}</button>}
      {stage === "done" && picked && (
        <>
          <p role="status" className="rounded-[10px] border border-charge-line bg-charge-soft px-3 py-2.5 text-sm font-semibold">
            {t("done", { added: sum.added, updated: sum.updated, same: Math.max(0, sum.read - sum.added - sum.updated - sum.bad.length) })}
          </p>
          {sum.bad.length > 0 && (
            <div data-bad={sum.bad.length} className="flex flex-col gap-1 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <p className="font-semibold">{t("badTitle", { n: sum.bad.length })}</p>
              <ul className="list-disc pl-5">
                {sum.bad.slice(0, 20).map((b) => <li key={b.n}>{t("badLine", { n: b.n, reason: REASONS.includes(b.reason) ? t(`bad.${b.reason}`) : b.reason })}</li>)}
              </ul>
              {sum.bad.length > 20 && <p>{t("badMore", { n: sum.bad.length - 20 })}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
