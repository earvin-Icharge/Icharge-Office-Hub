// Builder screen test for version 1.0.19 (owner's choice, 14 Dec 2026): "Upload new version" puts an edited copy in a file's place,
// so there is one current file; the older versions are kept in a fold under it.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/file-versions.mjs
// Signs in as TEST-STF (the made-up task's owner) and TEST-LDR only (ask the owner before switching them on).
// Its made-up data: one task (number -9401, so no real task number is used up, LESSONS L-037), given by TEST-LDR to TEST-STF, with
// made-up files in that task's own folder. Each pass removes what it made before the next pass starts (L-044).
// Since version 1.0.20 it also fakes the storage's answer for one upload and one new version (nothing is sent anywhere), to prove that a
// file that never arrived is not listed. Stored files cannot be removed with a database line (the storage refuses it); the clean-up removes them through the storage itself.
// CLEAN_TRIAL=1 needs no sign-in and no test account switched on: it makes the same rows and files directly, then removes them, to
// prove the clean-up before the timed test window (L-051).
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name").in("id", [ldr.id, stf.id]))).map((p) => [p.id, p.name]));
const REF = -9401, TASK = "TEST file versions task";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const V1 = "TEST plan.xlsx", V2 = "TEST plan edited with a long name that has to wrap inside the files card on a small phone.xlsx", V3 = "TEST plan final.xlsx", LATE = "TEST late copy.xlsx";
const file = (name, text) => ({ name, mimeType: XLSX, buffer: Buffer.from(text) });
const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
const bucket = admin.storage.from("attachments");
const stored = async (taskId) => (await must(bucket.list(`task/${taskId}`, { limit: 100 }))).map((o) => `task/${taskId}/${o.name}`);
const clean = async () => {
  const t = await must(admin.from("tasks").select("id").eq("ref", REF));
  for (const { id } of t) {
    const paths = await stored(id);
    if (paths.length) await must(bucket.remove(paths));
    await must(admin.from("attachments").delete().eq("entity", "task").eq("entity_id", id).select("id"));
    await must(admin.from("notifications").delete().eq("entity_id", id).select("id"));
    const left = await stored(id);
    if (left.length) throw new Error(`clean-up: ${left.length} made-up files are still stored`);
  }
  if (t.length) await must(admin.from("tasks").delete().eq("ref", REF).select("id"));
};
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
  files: await count(admin.from("attachments").select("id", { count: "exact", head: true })),
  current: await count(admin.from("attachments").select("id", { count: "exact", head: true }).is("superseded_at", null)),
  notifications: await count(admin.from("notifications").select("id", { count: "exact", head: true })),
});
// every row names every field the table needs (LESSONS L-017)
const makeTask = async () => (await must(admin.from("tasks").insert({ ref: REF, title: TASK, owner_id: stf.id, assigned_by: ldr.id, business: "icharge", due_at: iso(now + 5 * 86400000), status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null }).select("id")))[0];
const versions = async (taskId) => must(admin.from("attachments").select("id, name, path, file_key, version, superseded_at, uploaded_by, size_bytes").eq("entity", "task").eq("entity_id", taskId).order("version"));
const text = async (path) => Buffer.from(await (await must(bucket.download(path))).arrayBuffer()).toString();

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  const task = await makeTask();
  const p1 = `task/${task.id}/TEST-trial-v1.xlsx`, p2 = `task/${task.id}/TEST-trial-v2.xlsx`;
  await must(bucket.upload(p1, Buffer.from("v1"), { contentType: XLSX }));
  await must(bucket.upload(p2, Buffer.from("v2"), { contentType: XLSX }));
  const [a1] = await must(admin.from("attachments").insert({ entity: "task", entity_id: task.id, path: p1, name: V1, size_bytes: 2, mime: XLSX, uploaded_by: stf.id }).select("id"));
  await must(admin.rpc("replace_attachment", { p_old: a1.id, p_path: p2, p_name: V2, p_size: 2, p_mime: XLSX, p_by: ldr.id }));
  const v = await versions(task.id);
  check("trial: the made-up file has versions 1 (kept) and 2 (current)", v.length === 2 && v[0].superseded_at !== null && v[1].superseded_at === null && v[1].version === 2, v.map((x) => x.version).join(","));
  check("trial: both made-up files are stored", (await stored(task.id)).length === 2);
  await clean();
  check("trial: the clean-up removed the task, its file rows and its stored files", (await must(admin.from("tasks").select("id").eq("ref", REF))).length === 0
    && await count(admin.from("attachments").select("id", { count: "exact", head: true }).eq("entity_id", task.id)) === 0 && (await stored(task.id)).length === 0);
  const after = await real();
  check("trial: the real data is as before", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const opts = { viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 };
    const ctxS = await b.newContext(opts), ctxL = await b.newContext(opts);
    const pS = await ctxS.newPage(), pL = await ctxL.newPage();
    const errors = [], dialogs = [];
    for (const pg of [pS, pL]) { pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); }); }
    const outS = await signIn(ctxS, pS, stf), outL = await signIn(ctxL, pL, ldr);
    const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    const line = "[data-file-list] > li[data-file]";
    const card = (pg) => pg.locator("section", { has: pg.locator("[data-file-add]") });
    // what the files card shows, read from its own hooks
    const read = (pg) => card(pg).evaluate((el) => {
      const lines = [...el.querySelectorAll("[data-file-list] > li[data-file]")];
      const fits = (x) => x.scrollWidth <= x.clientWidth + 1;
      return {
        lines: lines.map((li) => ({
          version: li.dataset.fileVersion, name: li.querySelector(":scope > div [data-file-open]")?.innerText ?? "", tag: li.querySelector("[data-file-tag]")?.innerText ?? "",
          meta: li.querySelector(":scope > [data-file-meta]")?.innerText ?? "", replace: li.querySelectorAll(":scope > [data-file-replace]").length,
          older: li.querySelector("details[data-file-older]")?.dataset.fileOlder ?? "", olderLabel: li.querySelector("details[data-file-older] > summary")?.innerText ?? "",
          old: [...li.querySelectorAll("[data-file-old]")].map((o) => ({ version: o.dataset.fileOld, name: o.querySelector("[data-file-open]")?.innerText ?? "", meta: o.querySelector("p")?.innerText ?? "" })),
        })),
        help: el.querySelectorAll("[data-file-help]").length, none: !el.querySelector("[data-file-list]"), error: el.querySelector("[data-file-error]")?.innerText ?? "",
        inside: [...el.querySelectorAll("[data-file-list] *, [data-file-help]")].every((x) => { const r = x.getBoundingClientRect(), c = el.getBoundingClientRect(); return r.width === 0 || (r.left >= c.left - 1 && r.right <= c.right + 1); }),
        fits: [...el.querySelectorAll("[data-file-replace] label, [data-file-tag], [data-file-add] label")].every(fits), sideways: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    // the signed link a file name opens, as the browser asks for it (the address holds the stored file's path)
    const opens = async (pg, button) => {
      const asked = pg.waitForRequest((r) => r.url().includes("/storage/v1/object/sign/attachments/"), { timeout: 20000 });
      await button.click();
      const path = decodeURIComponent(new URL((await asked).url()).pathname.split("/object/sign/attachments/")[1]);
      await pg.waitForLoadState("commit").catch(() => {});
      return path;
    };
    try {
      const task = await makeTask();
      const page = `/tasks/${task.id}`;

      // ── Test Staff (the task's owner): a first upload, the ordinary way ──
      await openExact(pS, page, "[data-file-add]");
      let s = await read(pS);
      check(`${W} before any upload: no file list, no help line`, s.none && s.help === 0);

      // ── an upload that never arrives in storage (version 1.0.20): the storage's answer is faked, so the browser believes it went through ──
      const lost = "**/storage/v1/object/upload/sign/**";
      const lose = (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ Key: "attachments/TEST-never-stored" }) });
      await pS.route(lost, lose);
      await pS.setInputFiles("[data-file-add] input[type=file]", file("TEST lost upload.xlsx", "TEST never stored"));
      await pS.waitForSelector("[data-file-add] [data-file-error]");
      s = await read(pS);
      check(`${W} lost upload: "Upload file" says the upload did not finish`, s.error === "The upload did not finish. Please try again.", s.error);
      check(`${W} lost upload: nothing is listed and nothing is saved`, s.none && (await versions(task.id)).length === 0 && (await stored(task.id)).length === 0);
      await shot(pS, "files-lost");
      await pS.unroute(lost, lose);
      await pS.setInputFiles("[data-file-add] input[type=file]", file(V1, "TEST version one"));
      await pS.waitForSelector(line);
      s = await read(pS);
      let v = await versions(task.id);
      check(`${W} first upload: one file line, version 1, no version tag, no older versions`, s.lines.length === 1 && s.lines[0].version === "1" && s.lines[0].name === V1 && s.lines[0].tag === "" && s.lines[0].older === "", JSON.stringify(s.lines[0]).slice(0, 120));
      check(`${W} first upload: the line has its own "Upload new version" button and the help line shows once`, s.lines[0].replace === 1 && s.help === 1);
      check(`${W} first upload: the line says who uploaded it`, s.lines[0].meta.includes(who[stf.id]) && s.lines[0].meta.includes("KB"), s.lines[0].meta.replace(who[stf.id], "<Test Staff>"));
      check(`${W} first upload: saved as version 1, current`, v.length === 1 && v[0].version === 1 && v[0].superseded_at === null && v[0].uploaded_by === stf.id);

      // ── a new version that never arrives in storage: refused the same way, the file stays as it is ──
      await pS.route(lost, lose);
      await pS.setInputFiles(`${line} [data-file-replace] input[type=file]`, file("TEST lost version.xlsx", "TEST never stored"));
      await pS.waitForSelector(`${line} [data-file-error]`);
      s = await read(pS);
      check(`${W} lost new version: told that the upload did not finish; still version 1, one stored file`, s.error === "The upload did not finish. Please try again." && (v = await versions(task.id)).length === 1 && v[0].superseded_at === null && (await stored(task.id)).length === 1, s.error);
      await pS.unroute(lost, lose);
      await openExact(pS, page, line);

      // ── Test Leader opens the same page now; this tab goes stale when Test Staff uploads a new version ──
      await openExact(pL, page, line);
      check(`${W} Leader: sees the file with its "Upload new version" button`, (await read(pL)).lines[0]?.replace === 1);

      // ── Test Staff: "Upload new version" ──
      await pS.setInputFiles(`${line} [data-file-replace] input[type=file]`, file(V2, "TEST version two, edited"));
      await pS.waitForSelector(`${line}[data-file-version="2"]`);
      s = await read(pS);
      v = await versions(task.id);
      check(`${W} new version: still ONE file line (the copy took the file's place)`, s.lines.length === 1, `${s.lines.length} lines`);
      check(`${W} new version: the line shows the new name and the tag "Version 2"`, s.lines[0].name === V2 && s.lines[0].tag === "Version 2", `${s.lines[0].tag} / ${s.lines[0].name.slice(0, 30)}`);
      check(`${W} new version: the closed fold says "1 older version"`, s.lines[0].older === "1" && s.lines[0].olderLabel === "1 older version", s.lines[0].olderLabel);
      check(`${W} new version: saved as version 2 of the same file; version 1 is kept and marked replaced`, v.length === 2 && v[0].file_key === v[1].file_key && v[0].superseded_at !== null && v[1].version === 2 && v[1].superseded_at === null && v[1].uploaded_by === stf.id && v[1].name === V2);
      check(`${W} new version: both files are in storage with their own contents`, await text(v[0].path) === "TEST version one" && await text(v[1].path) === "TEST version two, edited");
      check(`${W} new version: everything stays inside the card, buttons fit their text, nothing scrolls sideways`, s.inside && s.fits && !s.sideways, `inside=${s.inside} fits=${s.fits} sideways=${s.sideways}`);
      await shot(pS, "files-v2-closed");
      await pS.locator(`${line} details[data-file-older] > summary`).click();
      s = await read(pS);
      check(`${W} older versions open: still inside the card`, s.inside && !s.sideways);
      check(`${W} older versions open: the fold holds version 1 with its old name and uploader`, s.lines[0].old.length === 1 && s.lines[0].old[0].version === "1" && s.lines[0].old[0].name === V1 && s.lines[0].old[0].meta.includes(who[stf.id]),
        s.lines[0].old.map((o) => `${o.version} ${o.name}`).join(","));
      await shot(pS, "files-v2-open");
      check(`${W} the older version's name opens the OLD file`, await opens(pS, pS.locator("[data-file-old] [data-file-open]")) === v[0].path);
      await openExact(pS, page, line);
      check(`${W} the file's name opens the NEW file`, await opens(pS, pS.locator(`${line} > div [data-file-open]`)) === v[1].path);

      // ── Test Leader's stale tab: replacing the version that was already replaced is refused, nothing is saved ──
      await pL.setInputFiles(`${line} [data-file-replace] input[type=file]`, file(LATE, "TEST late copy"));
      await pL.waitForSelector("[data-file-error]");
      let l = await read(pL);
      check(`${W} stale tab: told that the file already has a newer version`, l.error.startsWith("This file already has a newer version"), l.error);
      check(`${W} stale tab: nothing was saved (still 2 versions, version 2 current)`, (v = await versions(task.id)).length === 2 && v[1].superseded_at === null && v[1].name === V2);
      await shot(pL, "files-stale");

      // ── Test Leader reloads and uploads version 3 ──
      await openExact(pL, page, `${line}[data-file-version="2"]`);
      await pL.setInputFiles(`${line} [data-file-replace] input[type=file]`, file(V3, "TEST version three"));
      await pL.waitForSelector(`${line}[data-file-version="3"]`);
      await pL.locator(`${line} details[data-file-older] > summary`).click();   // names inside a closed fold are not on screen: open it, then read (LESSONS L-044)
      l = await read(pL);
      v = await versions(task.id);
      check(`${W} third version: one file line, "Version 3", uploaded by the Leader`, l.lines.length === 1 && l.lines[0].tag === "Version 3" && l.lines[0].name === V3 && l.lines[0].meta.includes(who[ldr.id]), l.lines[0].meta.replace(who[ldr.id], "<Test Leader>"));
      check(`${W} third version: the fold says "2 older versions", newest first, each with its uploader`, l.lines[0].olderLabel === "2 older versions" && l.lines[0].old.map((o) => o.version).join(",") === "2,1" && l.lines[0].old.every((o) => o.meta.includes(who[stf.id])),
        `${l.lines[0].olderLabel} / ${l.lines[0].old.map((o) => o.version).join(",")}`);
      check(`${W} third version: saved as 1 kept, 2 kept, 3 current`, v.map((x) => `${x.version}${x.superseded_at ? "k" : "c"}`).join(",") === "1k,2k,3c" && v[2].uploaded_by === ldr.id, v.map((x) => `${x.version}${x.superseded_at ? "k" : "c"}`).join(","));

      // ── a second, separate file stays a separate line ──
      await pL.setInputFiles("[data-file-add] input[type=file]", file("TEST other file.pdf", "TEST another file"));
      await pL.waitForFunction((q) => document.querySelectorAll(q).length === 2, line);
      l = await read(pL);
      check(`${W} "Upload file" still adds a separate file: 2 lines, the first is still version 3`, l.lines.length === 2 && l.lines[0].version === "3" && l.lines[1].version === "1" && l.lines[1].name === "TEST other file.pdf" && l.lines[1].replace === 1);
      check(`${W} with two files: everything stays inside the card, nothing scrolls sideways`, l.inside && l.fits && !l.sideways);
      await pL.locator(`${line} details[data-file-older] > summary`).first().click();   // the page was redrawn by the upload; open the fold again for the picture
      await shot(pL, "files-v3-open");

      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await outS(); await outL(); await ctxS.close(); await ctxL.close(); await clean(); console.log(`${W} made-up task, file rows and stored files removed`); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (tasks, files, current files, notifications)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
