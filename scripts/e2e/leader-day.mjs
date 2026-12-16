// Builder screen test for version 1.0.13 (owner's request, 11 Dec 2026): My day for Leaders is the follow-up page for everybody's work
// (the story, what needs follow-up with a Nudge button, projects, people, latest updates, the Leader's own tasks one tap away).
// Managers and staff keep their own My day.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/leader-day.mjs
// Signs in as TEST-LDR, TEST-MGR and TEST-STF (ask the owner before switching them on).
// Its made-up data: 13 tasks named "TEST follow …" with their own numbers (-9101 to -9113), owned by test accounts only, so no real task
// number is used up (LESSONS L-037). They are made so that no reminder can reach a real person: all are acknowledged, the overdue one is
// one day late, and the heads of the test staff account are test accounts (checked at the start). The one nudge goes to TEST-STF.
// Everything is removed at the end.
import { admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR"), mgr = await testAccount("TEST-MGR"), stf = await testAccount("TEST-STF");
const names = Object.fromEntries((await must(admin.from("profiles").select("id, name, default_business").in("id", [ldr.id, mgr.id, stf.id]))).map((p) => [p.id, p]));
if (names[ldr.id].default_business !== "all") throw new Error("TEST-LDR must be on 'All business' for this test.");

// Nobody real may be asked: the heads of the test staff account must all be test accounts.
{
  const me = (await must(admin.from("profiles").select("supervisor_id, department:departments!profiles_department_id_fkey(head_id)").eq("id", stf.id)))[0];
  const heads = [me.supervisor_id, me.department?.head_id].filter(Boolean);
  const people = heads.length ? await must(admin.from("profiles").select("employee_id").in("id", heads)) : [];
  if (people.some((p) => !p.employee_id.startsWith("TEST-"))) throw new Error("A head of TEST-STF is a real person. This test would ask them; stop.");
  console.log(`heads of TEST-STF: ${people.map((p) => p.employee_id).join(", ") || "none"}`);
}

const REFS = { A: -9101, B: -9102, C: -9103, D: -9104, E: -9105, F: -9106, G: -9107 };
const EXTRA = [-9108, -9109, -9110, -9111, -9112, -9113];
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), DAY = 86400000;
const manilaDay = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const old = iso(now - 12 * DAY);                                                   // 12 days ago: more than 3 working days in any week of the year
const yesterdayNoon = `${manilaDay(now - DAY)}T12:00:00+08:00`, endOfToday = `${manilaDay(now)}T23:59:00+08:00`, later = iso(now + 5 * DAY);
const task = (ref, title, more = {}) => ({ ref, title, owner_id: stf.id, assigned_by: mgr.id, business: "icharge", due_at: later, status: "todo", assign_state: "accepted",
  acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null, ...more });   // every row names every field: a list saved in one go fills a field one row leaves out with "nothing"
const LONG = "TEST follow B quiet for many days, with a very long title that has to wrap on a small phone screen and must never run out of the page";
const TASKS = [
  task(REFS.A, "TEST follow A overdue", { due_at: yesterdayNoon, status: "in_progress", created_at: iso(now - 2 * DAY), updated_at: iso(now - 2 * DAY) }),
  task(REFS.B, LONG, { status: "in_progress", created_at: old, updated_at: old, acknowledged_at: old }),
  task(REFS.C, "TEST follow C waiting", { status: "waiting", waiting_on: "TEST supplier quote" }),
  task(REFS.D, "TEST follow D request", { assign_state: "requested", acknowledged_at: null }),
  task(REFS.E, "TEST follow E review", { status: "done", needs_approval: true, approval_state: "pending", completion_note: "TEST report sent", completed_at: iso(now) }),
  task(REFS.F, "TEST follow F fine"),
  task(REFS.G, "TEST follow G the Leader's own", { owner_id: ldr.id, assigned_by: ldr.id, due_at: endOfToday, created_at: old, updated_at: old, acknowledged_at: old }),
  ...EXTRA.map((ref, i) => task(ref, `TEST follow extra ${i + 1}`, { created_at: old, updated_at: old, acknowledged_at: old })),
];
const ALL_REFS = TASKS.map((t) => t.ref);
const ids = async () => (await must(admin.from("tasks").select("id, ref").in("ref", ALL_REFS)));
const clean = async () => {
  const mine = (await ids()).map((t) => t.id);
  if (!mine.length) return;
  await must(admin.from("notifications").delete().in("entity_id", mine).select("id"));
  await must(admin.from("reminder_log").delete().in("entity_id", mine).select("entity_id"));
  await must(admin.from("tasks").delete().in("id", mine).select("id"));           // history, comments and nudges go with them
};
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true })),
  history: await count(admin.from("task_history").select("id", { count: "exact", head: true })),
  comments: await count(admin.from("task_comments").select("id", { count: "exact", head: true })),
  nudges: await count(admin.from("task_nudges").select("id", { count: "exact", head: true })),
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true })),
  notifications: await count(admin.from("notifications").select("id", { count: "exact", head: true }).in("kind", ["nudge", "escalation_overdue", "escalation_ack", "task_request"])),
});

await clean();
const before = await real();
console.log("before:", JSON.stringify(before));

// What the real projects must show, worked out here from the tables themselves.
const running = await must(admin.from("projects").select("id, name, owner_id").is("deleted_at", null).in("status", ["planning", "active", "on_hold"]));
// Since 1.0.18 the projects are short lines filed under each project owner: who owns how many, from the tables themselves.
const ownerNames = Object.fromEntries((running.length ? await must(admin.from("profiles").select("id, name").in("id", [...new Set(running.map((p) => p.owner_id).filter(Boolean))])) : []).map((p) => [p.id, p.name]));
const ownerOf = (p) => (p.owner_id ? ownerNames[p.owner_id] ?? "" : "");
const wantOwners = {}; for (const p of running) wantOwners[ownerOf(p)] = (wantOwners[ownerOf(p)] ?? 0) + 1;

const b = await chromium.launch();
const tilesOf = (pg) => pg.locator("[data-leader-tiles] [data-tile]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-tile"), Number(e.querySelector("[data-n]").textContent)])));
const personOf = (pg, id) => pg.locator(`[data-person="${id}"] [data-stat]`).evaluateAll((els) => Object.fromEntries(els.map((e) => [e.getAttribute("data-stat"), Number(e.textContent)])));
const openAll = (pg) => pg.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
let made = false;
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const out = await signIn(ctx, pg, ldr);
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const text = async (sel) => ((await pg.locator(sel).first().textContent()) ?? "").trim();
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png`, fullPage: true }); };
    const row = (k) => `[data-leader-follow] [data-follow="${REFS[k]}"]`;
    try {
      let t0 = null, p0 = null, read0 = 0;
      if (!made) {
        // ── Before the made-up tasks: the Leader's page is there, and we keep its numbers ──
        await openExact(pg, "/today", "[data-leader-story]");
        read0 = Date.now();
        t0 = await tilesOf(pg); p0 = await personOf(pg, stf.id);
        console.log("before, tiles:", JSON.stringify(t0), "Test Staff:", JSON.stringify(p0));
        check(`${W} the Leader's My day has the story, six tiles, the follow-up list, projects, people and updates`,
          await pg.locator("[data-leader-story]").count() === 1 && Object.keys(t0).length === 6 && await pg.locator("[data-leader-follow]").count() === 1 && await pg.locator("[data-leader-projects]").count() === 1
          && await pg.locator("[data-leader-people]").count() === 1 && await pg.locator("[data-leader-updates]").count() === 1, Object.keys(t0).join(","));
        check(`${W} the list shows as many tasks as the first tile says`, await pg.locator("[data-leader-follow] [data-follow]").count() === t0.follow, `${await pg.locator("[data-leader-follow] [data-follow]").count()} / ${t0.follow}`);
        await shot("leader-day-real");

        const rows = await must(admin.from("tasks").insert(TASKS).select("id, ref, created_at"));
        made = true;
        for (const r of rows.filter((x) => Date.parse(x.created_at) < now - 3600000)) await must(admin.from("task_history").update({ at: r.created_at }).eq("task_id", r.id).select("id"));
        await must(admin.from("task_comments").insert({ task_id: rows.find((r) => r.ref === REFS.A).id, author_id: stf.id, body: "TEST still working on it" }).select("id"));
      }
      const idOf = Object.fromEntries((await ids()).map((t) => [t.ref, t.id]));

      // ── With the made-up tasks ──
      await openExact(pg, "/today", "[data-leader-story]");
      const t1 = await tilesOf(pg);
      // A real task whose due time falls between the two readings would change the tiles by itself (seen 14 Dec 2026: one was due in that very minute).
      // Then the comparison proves nothing: say so and stop, to be run again.
      const moved = t0 ? await must(admin.from("tasks").select("ref").gt("ref", 0).is("deleted_at", null).gte("due_at", iso(read0 - 60000)).lte("due_at", iso(Date.now() + 60000))) : [];
      if (moved.length) { console.log(`RUN AGAIN: real task ${moved.map((m) => `T-${m.ref}`).join(", ")} became due while the test was reading the tiles. Nothing is wrong with the app; the before/after comparison cannot be judged in this run.`); process.exitCode = 3; throw new Error("run again"); }
      if (t0) {
        const want = { follow: 12, overdue: 1, stale: 8, waiting: 1, review: 1, done: 1 };   // review: the tile added in version 1.0.22
        for (const k of Object.keys(want)) check(`${W} tile "${k}" went up by ${want[k]}`, t1[k] - t0[k] === want[k], `${t0[k]} -> ${t1[k]}`);
        const p1 = await personOf(pg, stf.id);
        const wantP = { open: 10, overdue: 1, stale: 7, done: 1 };
        for (const k of Object.keys(wantP)) check(`${W} people: Test Staff "${k}" went up by ${wantP[k]}`, p1[k] - p0[k] === wantP[k], `${p0[k]} -> ${p1[k]}`);
      }
      check(`${W} the story says "follow up now" (something is overdue)`, await pg.locator("[data-leader-story]").getAttribute("data-verdict") === "act", await pg.locator("[data-leader-story]").getAttribute("data-verdict"));
      check(`${W} the story names the number to follow up`, (await text("[data-leader-story] p")).includes(`${t1.follow} tasks need your follow-up`), (await text("[data-leader-story] p")).slice(0, 80));
      const total = await pg.locator("[data-leader-follow] [data-follow]").count();
      check(`${W} the list has every task of the first tile`, total === t1.follow, `${total} / ${t1.follow}`);
      const hidden = await pg.locator("details[data-follow-more]").getAttribute("data-follow-more");
      check(`${W} "Show N more tasks" says how many are folded away`, Number(hidden) === total - 8 && (await text("details[data-follow-more] summary")).includes(`${total - 8} more`), `${hidden} / ${await text("details[data-follow-more] summary")}`);
      check(`${W} the first task on the list is an overdue one`, (await pg.locator("[data-leader-follow] [data-follow]").first().getAttribute("data-why")).includes("overdue"));
      const whys = Object.fromEntries(await Promise.all(Object.keys(REFS).map(async (k) => [k, await pg.locator(row(k)).count() ? await pg.locator(row(k)).getAttribute("data-why") : "not listed"])));
      check(`${W} why each made-up task is listed`, whys.A === "overdue" && whys.B === "stale" && whys.C === "waiting" && whys.D === "requested" && whys.E === "review" && whys.F === "not listed" && whys.G === "stale", JSON.stringify(whys));
      await openAll(pg);
      check(`${W} the overdue task: 1 day late, its owner, not marked quiet (the owner wrote today)`, /1 day late/.test(await text(row("A"))) && (await text(row("A"))).includes(names[stf.id].name) && !/No update for/.test(await text(row("A"))), (await text(row("A"))).slice(0, 120));
      check(`${W} the quiet task says for how many working days`, /No update for \d+ working days/.test(await text(row("B"))), (await text(row("B"))).match(/No update for \d+ working days/)?.[0]);
      check(`${W} the waiting task says what it waits on`, (await text(row("C"))).includes("Waiting on: TEST supplier quote"));
      check(`${W} the nudge goes to the right person: owner, head, reviewer; none for the Leader's own task`,
        (W === 360 ? (await text(`${row("B")} [data-nudge]`)) === `Nudge ${names[stf.id].name}` : await pg.locator(`${row("B")} [data-asked]`).count() === 1) && (await text(`${row("D")} [data-nudge]`)) === `Nudge ${names[mgr.id].name}` && (await text(`${row("E")} [data-nudge]`)) === `Nudge ${names[mgr.id].name}`
        && await pg.locator(`${row("G")} [data-nudge]`).count() === 0, `${await text(`${row("D")} [data-nudge]`)} / ${await text(`${row("E")} [data-nudge]`)}`);   // at 1280 the quiet task was already nudged in the 360 run
      const box = await pg.locator(row("B")).boundingBox();
      check(`${W} the long title stays inside the page`, box.x >= 0 && box.x + box.width <= W + 1, `${Math.round(box.x)}..${Math.round(box.x + box.width)} of ${W}`);
      check(`${W} latest updates show the owner's comment and a new task`, await pg.locator('[data-leader-updates] [data-update="comment"]', { hasText: "TEST still working on it" }).count() === 1
        && await pg.locator('[data-leader-updates] [data-update="created"]', { hasText: "TEST follow F fine" }).count() === 1);
      const cards = await pg.locator("[data-leader-projects] [data-project]").count();
      check(`${W} projects: one short line for each running project`, cards === running.length, `${cards} / ${running.length}`);
      const okCards = await pg.locator('[data-leader-projects] [data-project="ok"]').count(), emptyCards = await pg.locator('[data-leader-projects] [data-project="empty"]').count();
      check(`${W} the story counts the projects the way the lines show them (LESSONS L-046)`, (await text("[data-leader-story] p")).includes(`${okCards} on track, ${emptyCards} with no tasks yet`), `${okCards} on track, ${emptyCards} with no tasks yet`);
      // Filed under each project owner (owner's request, 14 Dec 2026).
      const groups = await pg.locator("[data-leader-projects] [data-owner]").evaluateAll((els) => els.map((e) => ({ owner: e.getAttribute("data-owner"), n: Number(e.getAttribute("data-owner-n")), lines: e.querySelectorAll("[data-project]").length,
        said: e.firstElementChild?.textContent ?? "", more: e.querySelector("details[data-projects-more]")?.getAttribute("data-projects-more") ?? null, links: [...e.querySelectorAll("[data-project] a")].map((a) => a.getAttribute("href")) })));
      const gotOwners = Object.fromEntries(groups.map((g) => [g.owner, g.n]));
      const sortKeys = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
      check(`${W} projects: one group for each project owner, with that owner's number of projects`, sortKeys(gotOwners) === sortKeys(wantOwners), `${groups.length} owners, ${groups.reduce((n, g) => n + g.n, 0)} projects`);
      check(`${W} projects: each group shows as many lines as its number says (LESSONS L-046)`, groups.every((g) => g.lines === g.n && g.said.includes(`${g.n} project`)), groups.map((g) => `${g.lines}/${g.n}`).join(" "));
      check(`${W} projects: "Show N more" under an owner says how many are folded away`, groups.every((g) => (g.n > 6 ? Number(g.more) === g.n - 6 : g.more === null)), groups.map((g) => g.more ?? "-").join(" "));
      check(`${W} projects: every project sits under its own owner`, running.every((p) => groups.find((g) => g.owner === ownerOf(p))?.links.includes(`/projects/${p.id}`)));
      const lines = await pg.locator("[data-leader-projects] [data-project]").evaluateAll((els) => els.map((e) => ({ title: e.querySelector("a")?.textContent ?? "", tag: e.querySelector("[data-project-tag]")?.textContent ?? "", all: e.textContent ?? "" })));
      check(`${W} projects: a line is the title and a small status tag, nothing else`, lines.length > 0 ? lines.every((l) => l.title && l.tag && l.all === l.title + l.tag) : true, lines[0] ? `${lines[0].title.slice(0, 30)} | ${lines[0].tag}` : "no projects");
      check(`${W} projects: every title is the project's own name`, running.every((p) => lines.some((l) => l.title === p.name)));
      const inPage = await pg.locator("[data-leader-projects] [data-owner]").evaluateAll((els, w) => els.every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= w + 1; }), W);
      check(`${W} projects: every owner box stays inside the page`, inPage);
      check(`${W} the Leader's own tasks are one tap away`, await pg.locator('details[data-leader-mine] a', { hasText: "TEST follow G" }).count() >= 1 && (await text("details[data-leader-mine] summary")).includes("1 due today"), await text("details[data-leader-mine] summary"));
      check(`${W} My day does not scroll sideways (everything opened)`, !(await sideways()));
      await shot("leader-day-open");

      // ── The filter and the nudge ──
      await openExact(pg, "/today?why=stale", "[data-leader-follow]");
      const stale = await pg.locator("[data-leader-follow] [data-follow]").evaluateAll((els) => els.map((e) => e.getAttribute("data-why")));
      check(`${W} the "No update" choice shows only tasks with no update, all of them`, stale.length === t1.stale && stale.every((w) => w.includes("stale")), `${stale.length} / ${t1.stale}`);
      check(`${W} the filter does not scroll sideways`, !(await sideways()));
      await openAll(pg);
      if (W === 360) {
        const sent = await clickAndWaitResult(pg, `${row("B")} [data-nudge]`);
        check(`${W} nudge: the answer names who was asked and keeps the choice`, sent.get("nudged") === names[stf.id].name && sent.get("why") === "stale" && !sent.get("error"), sent.toString());
        check(`${W} nudge: the page itself says so`, await redrawn(pg) && (await text("p[role=status]")) === `Reminder sent to ${names[stf.id].name}.`, await text("p[role=status]").catch(() => "nothing"));
        const got = await must(admin.from("notifications").select("profile_id, title, body, url").eq("kind", "nudge").eq("entity_id", idOf[REFS.B]));
        check(`${W} nudge: one notification, to Test Staff only, with a link to the task`, got.length === 1 && got[0].profile_id === stf.id && got[0].title === `Update please: ${LONG}` && got[0].body === `${names[ldr.id].name} asks for an update on this task.` && got[0].url === `/tasks/${idOf[REFS.B]}`,
          `${got.length} / ${got[0]?.body}`);
        check(`${W} nudge: kept as one nudge of today`, (await must(admin.from("task_nudges").select("by_id, to_id").eq("task_id", idOf[REFS.B]))).length === 1);
      }
      await openExact(pg, "/today?why=stale", "[data-leader-follow]");
      await openAll(pg);
      check(`${W} after the nudge the task reads "Asked today" and has no second button`, await pg.locator(`${row("B")} [data-asked]`).count() === 1 && await pg.locator(`${row("B")} [data-nudge]`).count() === 0);
      check(`${W} a nudge is not an update: the task is still listed as quiet`, (await pg.locator(row("B")).getAttribute("data-why")) === "stale");
      await shot("leader-day-stale");
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await out(); await ctx.close(); }
  }

  // Managers and staff keep their own My day.
  for (const [who, acc] of [["TEST-MGR", mgr], ["TEST-STF", stf]]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 800 } }); const pg = await ctx.newPage(); const out = await signIn(ctx, pg, acc);
    try {
      await openExact(pg, "/today", "main h1");
      await pg.waitForSelector("main section > div > button[aria-pressed]", { timeout: 20000 });
      const html = await pg.content();
      check(`${who}: My day is the person's own page (no follow-up page, no nudge button)`, await pg.locator("[data-leader-story], [data-leader-follow], [data-nudge], details[data-leader-mine]").count() === 0
        && await pg.locator("main section > div > button[aria-pressed]").count() === 5, `${await pg.locator("main section > div > button[aria-pressed]").count()} tabs`);
      check(`${who}: nothing of another person's follow-up list is in the page`, !html.includes("TEST follow G") && !(await pg.locator("body").innerText()).includes("Needs follow-up"));   // data anywhere in the page, labels only on screen: the app's own text file travels with every page
      if (SHOTS) await pg.screenshot({ path: `${SHOTS}/my-day-${who}-360.png`, fullPage: true });
    } finally { await out(); await ctx.close(); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (tasks, history, comments, nudges, projects, notifications to heads)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
