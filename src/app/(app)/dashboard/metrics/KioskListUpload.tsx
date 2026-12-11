"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { readKioskList, type KioskListFile } from "@/lib/kiosk-list-file";
import { MissingColumnError } from "@/lib/rental-file";
import { NotExcelError, readSheet } from "@/lib/xlsx-read";
import { uploadKioskList } from "../actions";

const PART = 1000;                 // kiosks per request
const WAIT_MS = 90_000;            // one part never blocks the screen longer than this
const REASONS = ["no_kiosk", "bad_slots", "bad_type", "twice"];
type Totals = { read: number; added: number; updated: number; bad: { n: number; reason: string }[] };
type Stage = "idle" | "reading" | "ready" | "saving" | "done";

/**
 * Upload of the back office's kiosk list (owner's request, 11 Dec 2026): the list with screens, the list without, or both one after the other.
 * The Excel file is read here in the browser; the database works each kiosk's model out from its slots and screen.
 */
export function KioskListUpload() {
  const t = useTranslations("dash.k.up");
  const tr = useTranslations("dash.rent");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [picked, setPicked] = useState<KioskListFile & { name: string }>();
  const [sum, setSum] = useState<Totals>();
  const [error, setError] = useState<string>();
  const busy = stage === "reading" || stage === "saving";

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(undefined);
    setPicked(undefined);
    setSum(undefined);
    setStage("reading");
    await new Promise((r) => setTimeout(r, 30));          // let "Reading the file…" show before the heavy work
    try {
      const data = readKioskList(readSheet(new Uint8Array(await file.arrayBuffer())));
      if (data.rows.length === 0) { setError(t("empty")); setStage("idle"); }
      else { setPicked({ name: file.name, ...data }); setStage("ready"); }
    } catch (err) {
      console.error("Kiosk list file:", err);
      setError(err instanceof MissingColumnError ? t("column", { column: err.column }) : err instanceof NotExcelError ? tr("err.notExcel") : tr("err.unreadable"));
      setStage("idle");
    }
    if (input.current) input.current.value = "";
  }

  async function send() {
    if (!picked) return;
    setError(undefined);
    setStage("saving");
    let acc: Totals = { read: 0, added: 0, updated: 0, bad: [] };
    for (let i = 0; i < picked.rows.length; i += PART) {
      let r: Awaited<ReturnType<typeof uploadKioskList>>;
      try {
        r = await Promise.race([
          uploadKioskList(picked.rows.slice(i, i + PART)),
          new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), WAIT_MS)),
        ]);
      } catch (err) {
        console.error("Kiosk list upload:", err);
        r = { ok: false, error: t("failed") };
      }
      if (!r.ok) { setError(r.error); setStage("ready"); return; }      // safe to send again: a kiosk already saved is only brought up to date
      acc = { read: acc.read + r.read, added: acc.added + r.added, updated: acc.updated + r.updated, bad: [...acc.bad, ...r.bad] };
    }
    setSum(acc);
    setStage("done");
    router.refresh();
  }

  const btn = "min-h-11 w-fit rounded-[10px] px-5 py-2 text-left text-sm font-bold";
  return (
    <section className="flex max-w-[640px] flex-col gap-3 rounded-[14px] border border-line bg-white p-5" data-kiosk-upload={stage}>
      <h2 className="text-base font-bold">{t("title")}</h2>
      <p className="text-sm text-muted">{t("help")}</p>
      <label className={`inline-flex min-h-11 w-fit cursor-pointer items-center rounded-[10px] border border-field bg-white px-4 py-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-leaf ${busy ? "opacity-50" : ""}`}>
        {tr("choose")}
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" disabled={busy} onChange={onPick} data-kiosk-file />
      </label>
      {stage === "reading" && <p role="status" className="text-sm font-semibold">{tr("reading")}</p>}
      {picked && stage !== "done" && (
        <p className="text-sm [overflow-wrap:anywhere]" data-kiosk-found={`${picked.rows.length}/${picked.withScreen}/${picked.withoutScreen}`}>
          <b>{picked.name}</b><br />{t("found", { n: picked.rows.length, withScreen: picked.withScreen, without: picked.withoutScreen })}
        </p>
      )}
      {stage === "ready" && picked && <button type="button" onClick={send} data-kiosk-send className={`${btn} bg-charge text-forest`}>{t("uploadN", { n: picked.rows.length })}</button>}
      {stage === "saving" && picked && <p role="status" className="text-sm font-semibold">{t("saving", { n: picked.rows.length })}<br /><span className="text-xs font-normal text-muted">{tr("keepOpen")}</span></p>}
      {error && <p role="alert" className="rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm font-semibold text-danger">{error}</p>}
      {stage === "done" && sum && (
        <>
          <p role="status" data-kiosk-done={`${sum.added}/${sum.updated}/${sum.bad.length}`} className="rounded-[10px] border border-charge-line bg-charge-soft px-3 py-2.5 text-sm font-semibold">
            {t("done", { added: sum.added, updated: sum.updated, same: Math.max(0, sum.read - sum.added - sum.updated - sum.bad.length) })}
          </p>
          {sum.bad.length > 0 && (
            <div data-bad={sum.bad.length} className="flex flex-col gap-1 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm text-danger">
              <p className="font-semibold">{tr("badTitle", { n: sum.bad.length })}</p>
              <ul className="list-disc pl-5">
                {sum.bad.slice(0, 20).map((b) => <li key={b.n}>{tr("badLine", { n: b.n, reason: REASONS.includes(b.reason) ? t(`bad.${b.reason}`) : b.reason })}</li>)}
              </ul>
              {sum.bad.length > 20 && <p>{tr("badMore", { n: sum.bad.length - 20 })}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
