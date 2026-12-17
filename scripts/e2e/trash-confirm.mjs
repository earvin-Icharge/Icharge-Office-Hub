// Builder screen test for version 1.0.18 (owner's request, 14 Dec 2026): "Move to Trash" asks once more before it moves anything,
// and so does "Delete permanently" on the Trash page. "Cancel", Esc and a tap beside the box send nothing.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/trash-confirm.mjs
// Signs in as TEST-LDR only (ask the owner before switching it on).
// Its made-up data: one task (number -9301, so no real task number is used up, LESSONS L-037) and one meeting, both made by and owned by
// TEST-LDR with nobody else on them, so nobody real is told anything. Each pass removes what it made before the next pass starts (L-044).
// On a real project page it only reads that the button is the asking kind; it clicks nothing there.
import { admin, chromium, clickAndWaitResult, openExact, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR");
const REF = -9301, TASK = "TEST trash task with a long title that has to wrap inside the question box on a small phone", MEETING = "TEST trash meeting";
const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
const clean = async () => {
  const t = await must(admin.from("tasks").select("id").eq("ref", REF));
  if (t.length) {
    await must(admin.from("notifications").delete().in("entity_id", t.map((x) => x.id)).select("id"));
    await must(admin.from("tasks").delete().eq("ref", REF).select("id"));
  }
  await must(admin.from("meetings").delete().eq("title", MEETING).eq("created_by", ldr.id).select("id"));
};
// What the test account owns. Only this test can change these numbers, whatever real people (or another test) do meanwhile (LESSONS L-052).
const real = async () => ({
  tasks: await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("owner_id", ldr.id)),
  meetings: await count(admin.from("meetings").select("id", { count: "exact", head: true }).eq("created_by", ldr.id)),
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true }).eq("owner_id", ldr.id)),
});
await clean();
const before = await real(), stoodT = await standing("tasks"), stoodM = await standing("meetings"), stoodP = await standing("projects");
console.log("before:", JSON.stringify(before));
const aProject = (await must(admin.from("projects").select("id").is("deleted_at", null).limit(1)))[0];

const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const dialogs = []; pg.on("dialog", (d) => { dialogs.push(d.type()); d.dismiss(); });
    let posts = 0; pg.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) posts++; });
    const out = await signIn(ctx, pg, ldr);
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${W}.png` }); };
    const ask = "form[data-trash-form] [data-confirm-ask]", box = "[data-confirm]";
    const openEdit = () => pg.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
    const gone = () => pg.locator(box).waitFor({ state: "detached", timeout: 5000 }).then(() => true, () => false);
    const shown = () => pg.locator(box).waitFor({ timeout: 5000 }).then(() => true, () => false);
    try {
      // every row names every field the table needs (LESSONS L-017)
      const [task] = await must(admin.from("tasks").insert({ ref: REF, title: TASK, owner_id: ldr.id, assigned_by: ldr.id, business: "icharge", due_at: iso(now + 5 * 86400000), status: "todo", assign_state: "accepted",
        acknowledged_at: iso(now), created_at: iso(now), updated_at: iso(now), waiting_on: null, needs_approval: false, approval_state: "none", completion_note: null, completed_at: null }).select("id"));
      const [meeting] = await must(admin.from("meetings").insert({ title: MEETING, meeting_at: iso(now + 5 * 86400000), location: null, agenda: null, notes: null, created_by: ldr.id }).select("id"));
      const taskGone = async () => (await must(admin.from("tasks").select("deleted_at").eq("id", task.id)))[0]?.deleted_at ?? null;
      const meetingGone = async () => (await must(admin.from("meetings").select("deleted_at").eq("id", meeting.id)))[0]?.deleted_at ?? null;

      // ── A task: the question, and the three ways to say no ──
      await openExact(pg, `/tasks/${task.id}`, "main h1");   // the button sits in the closed "Edit" fold: open the fold, then look for it
      await openEdit(); await pg.waitForSelector(ask);
      check(`${W} task: the Trash button asks first (it cannot send the form by itself)`, (await pg.locator(ask).getAttribute("type")) === "button" && await pg.locator("form[data-trash-form] button[type=submit], form[data-trash-form] button:not([type])").count() === 0);
      posts = 0;
      await pg.click(ask);
      check(`${W} task: the question opens`, await shown());
      const q = await pg.locator(box).evaluate((el) => { const r = el.firstElementChild.getBoundingClientRect(); return { text: el.innerText, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight,
        focusNo: document.activeElement?.hasAttribute("data-confirm-no") ?? false, sideways: document.documentElement.scrollWidth > innerWidth + 1 }; });
      check(`${W} task: the question names the task`, q.text.includes(TASK) && q.text.includes("Move to the Trash?"), q.text.replace(/\s+/g, " ").slice(0, 90));
      check(`${W} task: the box is whole on the screen, nothing scrolls sideways`, q.left >= 0 && q.right <= q.w + 1 && q.top >= 0 && q.bottom <= q.h + 1 && !q.sideways, `${Math.round(q.left)}..${Math.round(q.right)} of ${q.w}`);
      check(`${W} task: "Cancel" is the button in focus (Enter cannot move it by accident)`, q.focusNo);
      await shot("trash-ask-task");
      await pg.click("[data-confirm-no]");
      check(`${W} task: "Cancel" closes the question`, await gone());
      await pg.click(ask); await shown(); await pg.keyboard.press("Escape");
      check(`${W} task: Esc closes the question`, await gone());
      await pg.click(ask); await shown(); await pg.mouse.click(4, 4);
      check(`${W} task: a tap beside the box closes the question`, await gone());
      check(`${W} task: after three times "no" nothing was sent and the task is not in the Trash`, posts === 0 && await taskGone() === null, `${posts} sent`);

      // ── Yes moves it ──
      await pg.click(ask); await shown();
      const moved = await clickAndWaitResult(pg, "[data-confirm-yes]");
      check(`${W} task: "Move to Trash" in the question moves it`, moved.get("ok") === "deleted" && await taskGone() !== null, moved.toString());

      // ── The Trash page: "Delete permanently" asks too ──
      await openExact(pg, "/trash", "main h1");
      const row = pg.locator("main li", { hasText: TASK });
      check(`${W} Trash: the made-up task is listed`, await row.count() === 1);
      posts = 0;
      await row.locator("[data-confirm-ask]").click();
      check(`${W} Trash: "Delete permanently" asks first and names the task`, await shown() && (await pg.locator(box).innerText()).includes(TASK), (await pg.locator(box).innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 90));
      await shot("trash-ask-forever");
      await pg.click("[data-confirm-no]");
      check(`${W} Trash: "Cancel" sends nothing, the task is still in the Trash`, await gone() && posts === 0 && await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("id", task.id)) === 1);
      await row.locator("[data-confirm-ask]").click(); await shown();
      const erased = await clickAndWaitResult(pg, "[data-confirm-yes]");
      check(`${W} Trash: "Delete permanently" in the question removes it for good`, erased.get("ok") === "1" && await count(admin.from("tasks").select("id", { count: "exact", head: true }).eq("id", task.id)) === 0, erased.toString());

      // ── A meeting ──
      await openExact(pg, `/meetings/${meeting.id}`, "main h1");
      await openEdit(); await pg.waitForSelector(ask);
      posts = 0;
      await pg.click(ask);
      check(`${W} meeting: the question opens and names the meeting`, await shown() && (await pg.locator(box).innerText()).includes(MEETING));
      await pg.click("[data-confirm-no]");
      check(`${W} meeting: "Cancel" sends nothing`, await gone() && posts === 0 && await meetingGone() === null);
      await pg.click(ask); await shown();
      const m = await clickAndWaitResult(pg, "[data-confirm-yes]");
      check(`${W} meeting: "Move to Trash" in the question moves it`, !m.get("error") && await meetingGone() !== null, m.toString());

      // ── A project page: read only, nothing is clicked on a real project ──
      if (aProject) {
        await openExact(pg, `/projects/${aProject.id}`, "main h1");
        const n = await pg.locator(ask).count();
        check(`${W} project: the Trash button is the asking kind`, n === 1 && (await pg.locator(ask).getAttribute("type")) === "button" && await pg.locator("form[data-trash-form] button[type=submit], form[data-trash-form] button:not([type])").count() === 0, `${n} button`);
      } else console.log("no project to read");
      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await out(); await ctx.close(); await clean(); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test account owns is as before", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
const tNow = sinceThen(stoodT, await standing("tasks")), mNow = sinceThen(stoodM, await standing("meetings")), pNow = sinceThen(stoodP, await standing("projects"));
if (tNow.changed || mNow.changed || pNow.changed) { console.log(`RUN AGAIN: ${tNow.changed} real task(s), ${mNow.changed} real meeting(s) and ${pNow.changed} real project(s) were changed by someone while the test ran; the test only adds and removes its own made-up rows.`); process.exit(2); }
check("every real task, meeting and project that stood before the test stands unchanged", true, `added meanwhile: ${tNow.added} task(s), ${mNow.added} meeting(s), ${pNow.added} project(s)`);
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
