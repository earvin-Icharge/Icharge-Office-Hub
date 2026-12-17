// Builder screen test for version 1.0.24 (a teammate's request passed on by the owner, 16 Dec 2026): a task shows who gave it
// ("Assigned by"), who does it ("Assigned to", no longer "Owner") and the team head of that person; the "Assigned by me" list shows
// the team head and "Not acknowledged yet" on each line; a request that waits for the team head names the head.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/assigned-to.mjs
// Signs in as TEST-MGR (who gave the tasks) and TEST-STF (who does one). TEST-LDR must be switched on too: for the test it is
// Test Staff's supervisor, and a switched-off account is no team head. Ask the owner before switching them on.
// Its made-up data: 5 tasks (numbers -9621 to -9625, so no real task number is used up, LESSONS L-037), all given by TEST-MGR, and
// Test Staff's supervisor set to Test Leader for the time of the test (put back to "none" at the end of each pass).
// NOBODY REAL IS TOLD: the test presses no button. The rows are put in directly, so no notice is sent; the two waiting requests are
// made today, so today's reminder run leaves them alone. Each pass removes what it made (L-044). CLEAN_TRIAL=1 needs no sign-in (L-017).
import { readFileSync } from "fs";
import { admin, chromium, openExact, outsideOf, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const mgr = await testAccount("TEST-MGR"), stf = await testAccount("TEST-STF"), ldr = await testAccount("TEST-LDR"), hr = await testAccount("TEST-HR"), cs = await testAccount("TEST-CS");
const TEST_IDS = [mgr.id, stf.id, ldr.id, hr.id, cs.id];
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name, language, supervisor_id, department_id").in("id", TEST_IDS))).map((p) => [p.id, p]));
const REFS = { A: -9621, B: -9622, C: -9623, D: -9624, E: -9625 };
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
// every row names every field the table needs (LESSONS L-017)
const task = (ref, title, owner, more = {}) => ({ ref, title, owner_id: owner, assigned_by: mgr.id, business: "icharge", due_at: iso(now + 5 * DAY), status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null, ...more });
const TASKS = [
  task(REFS.A, "TEST assigned A given, not acknowledged", stf.id, { acknowledged_at: null }),
  task(REFS.B, "TEST assigned B given, acknowledged", hr.id),
  task(REFS.C, "TEST assigned C request, no team head", cs.id, { assign_state: "requested", acknowledged_at: null }),
  task(REFS.D, "TEST assigned D request, two team heads", stf.id, { assign_state: "requested", acknowledged_at: null }),
  task(REFS.E, "TEST assigned E own task", mgr.id),
];
const ALL = Object.values(REFS);
const ids = async () => Object.fromEntries((await must(admin.from("tasks").select("id, ref").in("ref", ALL))).map((t) => [t.ref, t.id]));
const setUp = async () => {
  await must(admin.from("profiles").update({ supervisor_id: ldr.id }).eq("id", stf.id).select("id"));
  await must(admin.from("tasks").insert(TASKS).select("id"));
};
const clean = async () => {
  await must(admin.from("profiles").update({ supervisor_id: who[stf.id].supervisor_id }).eq("id", stf.id).select("id"));   // as it was before the test
  const mine = Object.values(await ids());
  if (!mine.length) return;
  await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
  await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
  await must(admin.from("tasks").delete().in("id", mine).select("id"));
};
// The team heads the pages must show, worked out here from the tables as they stand at that moment (never typed here): the person's
// supervisor first, then the head of their department; only accounts that are switched on; never the person themself.
const headNames = async (person) => {
  const p = await must(admin.from("profiles").select("supervisor_id, department_id").eq("id", person).single());
  const dep = p.department_id ? await must(admin.from("departments").select("head_id").eq("id", p.department_id).single()) : { head_id: null };
  const hs = [...new Set([p.supervisor_id, dep.head_id].filter((h) => h && h !== person))];
  if (!hs.length) return [];
  const rows = await must(admin.from("profiles").select("id, name").in("id", hs).eq("active", true));
  return rows.sort((a, b) => (a.id === p.supervisor_id ? 0 : 1) - (b.id === p.supervisor_id ? 0 : 1) || a.name.localeCompare(b.name)).map((r) => r.name);
};
// What the test accounts own. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).in("owner_id", TEST_IDS)),
  given: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("assigned_by", mgr.id)),
  supervisor: (await must(admin.from("profiles").select("supervisor_id").eq("id", stf.id).single())).supervisor_id ?? "none",
});
const others = async () => count(admin.from("notifications").select("id", { count: "exact", head: true }).in("entity_id", Object.values(await ids())).not("profile_id", "in", `(${TEST_IDS.join(",")})`));

await clean();
const before = await real(), stood = await standing("tasks");   // the real tasks that stand now must stand unchanged at the end
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  await setUp();
  const id = await ids();
  check("trial: the five made-up tasks are there and Test Staff's supervisor is Test Leader", Object.keys(id).length === 5 && (await real()).supervisor === ldr.id);
  // Every look-up the timed run does outside the browser is run here once too, so a refused call shows before the test window (L-017).
  const looked = [await headNames(stf.id), await headNames(hr.id), await headNames(cs.id), await headNames(mgr.id)];
  check("trial: every look-up of the timed run works without a sign-in (team heads of the four accounts, notices to others)", looked.every(Array.isArray) && (await others()) === 0, looked.map((l) => l.join(", ")).join(" / "));
  await clean();
  check("trial: the clean-up removed the tasks", Object.keys(await ids()).length === 0);
  const after = await real();
  check("trial: nothing of the test is left (what the test accounts own, and the supervisor, are as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const run = async (account, steps) => {
      const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
      const pg = await ctx.newPage();
      const errors = [], dialogs = [];
      pg.on("pageerror", (e) => errors.push(e.message)); pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
      const out = await signIn(ctx, pg, account);
      try { await steps(pg, { errors, dialogs }); } finally { await out(); await ctx.close(); }
    };
    try {
      await setUp();
      const id = await ids();
      const words = JSON.parse(readFileSync(new URL(`../../messages/${who[mgr.id].language}.json`, import.meta.url), "utf8")).tasks;   // the app's own texts, in Test Manager's language
      const name = (p) => who[p].name;
      const hStf = await headNames(stf.id), hHr = await headNames(hr.id), hCs = await headNames(cs.id), hMgr = await headNames(mgr.id);
      console.log(`${W} team heads by the app's rule: Test Staff ${hStf.length}, Test HR ${hHr.length}, Test CS ${hCs.length}, Test Manager ${hMgr.length}`);
      check(`${W} the made-up team is as the test needs it: Test Staff has two heads (supervisor first), Test HR one, Test CS none`, hStf.length === 2 && hStf[0] === name(ldr.id) && hHr.length === 1 && hCs.length === 0, `${hStf.join(", ")} / ${hHr.join(", ")} / ${hCs.join(", ")}`);
      const line = (k) => `li[data-task="${REFS[k]}"]`;
      const one = async (pg, sel) => (await seenText(pg, sel)).join(" ").replace(/\s+/g, " ").trim();

      // ── Test Manager, who gave the tasks ──
      await run(mgr, async (pg, seen) => {
        const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true }); };
        const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

        // the "Assigned by me" list
        await openExact(pg, "/tasks?tab=assigned&q=TEST+assigned", line("A"));
        const listed = []; for (const k of ["A", "B", "C", "D", "E"]) listed.push(await pg.locator(line(k)).count());
        check(`${W} Assigned by me lists the four tasks given to others, not the own task`, listed.join() === "1,1,1,1,0", listed.join());
        // since version 1.0.26 the list is a table on a computer: the heading line says "Assigned to" once, a card on a smaller screen says it on each task
        const whoA = W >= 1280 ? `${(await seenText(pg, "[data-task-head] span"))[1]} / ${await one(pg, `${line("A")} [data-cell="who"]`)}` : await one(pg, `${line("A")} [data-cell="who"]`);
        check(`${W} line A says "Assigned to" and "Test Staff" in the app's own words, not "Owner"`, whoA === (W >= 1280 ? `${words.owner} / ${name(stf.id)}` : `${words.owner}${words.list.colon}${name(stf.id)}`) && (await one(pg, `${line("A")} [data-row-who="to"]`)) === name(stf.id) && words.owner !== "Owner", whoA);
        const headA = await one(pg, `${line("A")} [data-row-head="2"]`);
        check(`${W} line A names both team heads, supervisor first`, headA === words.rowHead.replace("{names}", hStf.join(", ")), headA);
        check(`${W} line A says it is not acknowledged yet`, (await one(pg, `${line("A")} [data-row-noack]`)) === words.notAcknowledged);
        const headB = await one(pg, `${line("B")} [data-row-head="1"]`);
        check(`${W} line B names its one team head and has no "not acknowledged" note`, headB === words.rowHead.replace("{names}", hHr.join(", ")) && await pg.locator(`${line("B")} [data-row-noack]`).count() === 0, headB);
        const headC = await one(pg, `${line("C")} [data-row-head="0"]`);
        check(`${W} line C (nobody is team head) says so, and has no "not acknowledged" note while it waits for acceptance`, headC === words.rowNoHead && await pg.locator(`${line("C")} [data-row-noack]`).count() === 0, headC);
        check(`${W} line D (a waiting request) names both team heads`, (await one(pg, `${line("D")} [data-row-head="2"]`)) === words.rowHead.replace("{names}", hStf.join(", ")));
        const out4 = []; for (const k of ["A", "B", "C", "D"]) out4.push(...await outsideOf(pg, `${line(k)} span, ${line(k)} a`, line(k)));
        check(`${W} every line stays inside the list; nothing scrolls sideways`, out4.length === 0 && !(await sideways()), out4.join(" | ").slice(0, 200));
        await shot("assigned-list");

        // "My tasks": the own task has no team head on its line
        await openExact(pg, "/tasks?tab=mine&q=TEST+assigned", line("E"));
        check(`${W} My tasks: the own task says who it is from and shows no team head`, await pg.locator(`${line("E")} [data-row-who="from"]`).count() === 1 && await pg.locator(`${line("E")} [data-row-head], ${line("E")} [data-row-noack]`).count() === 0);

        // the task page of A: who gave it, who does it, the team head
        await openExact(pg, `/tasks/${id[REFS.A]}`, "[data-assigned-to]");
        const labels = (await seenText(pg, "aside dl dt")).slice(0, 3).join(" / ");
        check(`${W} task A: the first three lines are "Assigned by", "Assigned to", "Team head" (the app's own words)`, labels === [words.assignedBy, words.owner, words.teamHead].join(" / "), labels);
        const pageA = [await one(pg, "[data-assigned-by]"), await one(pg, "[data-assigned-to]"), await one(pg, '[data-team-head="2"]')].join(" / ");
        check(`${W} task A: given by Test Manager, assigned to Test Staff, team heads Test Leader and Test Manager`, pageA === [name(mgr.id), name(stf.id), hStf.join(", ")].join(" / "), pageA);
        check(`${W} task A: the three lines stay inside their card`, (await outsideOf(pg, "aside dl dt, aside dl dd", "aside section:has([data-assigned-to])")).length === 0 && !(await sideways()));
        await shot("task-a");

        // a request that waits: the box names the team heads, or says that a Leader accepts
        await openExact(pg, `/tasks/${id[REFS.D]}`, "[data-request-body]");
        const boxD = await one(pg, '[data-request-body="2"]');
        check(`${W} task D: the request box names who asked, for whom, and both team heads`, boxD === words.requestBody.replace("{name}", name(mgr.id)).replace("{person}", name(stf.id)).replace("{heads}", hStf.join(", ")), boxD);
        check(`${W} task D: the box stays inside the page`, (await outsideOf(pg, "[data-request-body]", "section:has([data-request-body])")).length === 0 && !(await sideways()));
        await shot("task-d-request");
        await openExact(pg, `/tasks/${id[REFS.C]}`, "[data-request-body]");
        const boxC = await one(pg, '[data-request-body="0"]'), headLineC = await one(pg, '[data-team-head="0"]');
        check(`${W} task C: nobody is team head, so the box says a Leader accepts, and the line says "not set"`, boxC === words.requestBodyLeader.replace("{name}", name(mgr.id)).replace("{person}", name(cs.id)) && headLineC === words.teamHeadNone, `${boxC} / ${headLineC}`);
        await shot("task-c-request");

        // the own task: nobody is their own team head
        await openExact(pg, `/tasks/${id[REFS.E]}`, "[data-assigned-to]");
        const pageE = [await one(pg, "[data-assigned-by]"), await one(pg, "[data-assigned-to]"), await pg.locator("[data-team-head]").getAttribute("data-team-head")].join(" / ");
        check(`${W} task E (own task): given by and assigned to Test Manager; the head of the department is not shown as their own team head`, pageE === [name(mgr.id), name(mgr.id), String(hMgr.length)].join(" / ") && !hMgr.includes(name(mgr.id)), pageE);

        // the new task form: the box for the person is named "Assign to"
        await openExact(pg, "/tasks/new", 'select[name="owner_id"]');
        const box = (await pg.locator('label:has(select[name="owner_id"])').evaluate((el) => el.firstChild?.textContent ?? "")).trim();
        check(`${W} new task: the box for the person is named with the app's "Assign to" words, not "Owner"`, box === words.f.owner && !/owner/i.test(words.f.owner), box);

        check(`${W} Test Manager: the browser's own confirm box is never used`, seen.dialogs.length === 0, seen.dialogs.join(","));
        check(`${W} Test Manager: no page errors`, seen.errors.length === 0, seen.errors.join(" | ").slice(0, 200));
      });

      // ── Test Staff, who does task A: sees the same three lines; "My tasks" says who it is from ──
      await run(stf, async (pg, seen) => {
        const wordsS = JSON.parse(readFileSync(new URL(`../../messages/${who[stf.id].language}.json`, import.meta.url), "utf8")).tasks;
        await openExact(pg, `/tasks/${id[REFS.A]}`, "[data-assigned-to]");
        const pageA = [await one(pg, "[data-assigned-by]"), await one(pg, "[data-assigned-to]"), await one(pg, '[data-team-head="2"]')].join(" / ");
        check(`${W} Test Staff on task A: the same three lines`, pageA === [name(mgr.id), name(stf.id), hStf.join(", ")].join(" / "), pageA);
        await openExact(pg, "/tasks?tab=mine&q=TEST+assigned", line("A"));
        const from = W >= 1280 ? `${(await seenText(pg, "[data-task-head] span"))[1]} / ${await one(pg, `${line("A")} [data-cell="who"]`)}` : await one(pg, `${line("A")} [data-cell="who"]`);
        check(`${W} Test Staff, My tasks: line A says who assigned it; no team head and no note on the own line`, from === (W >= 1280 ? `${wordsS.assignedBy} / ${name(mgr.id)}` : `${wordsS.assignedBy}${wordsS.list.colon}${name(mgr.id)}`) && (await one(pg, `${line("A")} [data-row-who="from"]`)) === name(mgr.id) && await pg.locator(`${line("A")} [data-row-head], ${line("A")} [data-row-noack]`).count() === 0, from);
        check(`${W} Test Staff, My tasks: the request that still waits (D) is listed, C (for someone else) is not`, await pg.locator(line("D")).count() === 1 && await pg.locator(line("C")).count() === 0);
        check(`${W} Test Staff: no page errors`, seen.errors.length === 0, seen.errors.join(" | ").slice(0, 200));
      });

      check(`${W} nobody outside the test accounts got a notice about the made-up tasks`, (await others()) === 0);
    } finally { await clean(); console.log(`${W} made-up tasks removed, Test Staff's supervisor put back`); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test accounts own, and Test Staff's supervisor, are as before", JSON.stringify(after) === JSON.stringify(before));
const moved = sinceThen(stood, await standing("tasks"));
if (moved.changed) console.log(`RUN AGAIN: ${moved.changed} real task(s) were changed while the test ran (somebody is working in the app). The test cannot prove in this run that it left them alone.`);
else check("every real task that stood before the test stands unchanged", true, `added by real people meanwhile: ${moved.added}`);
console.log(bad ? `${bad} FAILED` : moved.changed ? "RUN AGAIN" : "ALL PASS");
process.exit(bad ? 1 : moved.changed ? 2 : 0);
