// Builder screen test for version 1.0.23 (owner's request and answers of 16 Dec 2026): a project is a "client project" or a "normal
// project"; a client project is finished through the done-deal step, which sends the client to the Clients page (done deal) or keeps a
// reason on the project (no deal).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/client-projects.mjs
// Signs in as TEST-STF (the made-up projects' owner) and TEST-LDR (a Leader) only (ask the owner before switching them on).
// Its made-up data: projects and clients whose names start with "TEST deal", owned by the two test accounts. Projects, clients and
// contracts have no number counters, so no real number is used up (LESSONS L-037).
// NOBODY REAL IS TOLD: the only notice the step sends goes to the client's account owner, which is TEST-STF here; no project has members.
// Each pass removes what it made before the next pass starts (L-044). CLEAN_TRIAL=1 needs no sign-in: it proves the clean-up (L-017).
import { admin, BASE, chromium, clickAndWaitResult, openExact, outsideOf, redrawn, seenText, signIn, sinceThen, standing, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const who = Object.fromEntries((await must(admin.from("profiles").select("id, name").in("id", [ldr.id, stf.id]))).map((p) => [p.id, p.name]));
const MINE = [stf.id, ldr.id];
const CLIENT = "TEST deal Client One", REASON = "TEST reason: the client chose another supplier", LATE = "The contract end date cannot be before its start date.";
// every row names every field the table needs (LESSONS L-017)
const proj = (name, more = {}) => ({ name, business: "icharge", owner_id: stf.id, status: "active", priority: "normal", description: null, start_date: null, due_date: null,
  created_by: stf.id, kind: "client", deal: null, deal_note: null, deal_at: null, deal_by: null, client_id: null, ...more });
const PROJECTS = {
  A: proj("TEST deal project A, done deal, new client"),
  B: proj("TEST deal project B, no deal"),
  C: proj("TEST deal project C, done deal, existing client"),
  N: proj("TEST deal project N, normal", { kind: "normal" }),
  L: proj("TEST deal project L, of the Leader", { owner_id: ldr.id, created_by: ldr.id }),
};
const madeUp = (table) => admin.from(table).select("id, name").like("name", "TEST deal%").in("owner_id", MINE);   // made-up names of test accounts only
const ids = async () => { const rows = await must(madeUp("projects")); return Object.fromEntries(Object.entries(PROJECTS).map(([k, p]) => [k, rows.find((r) => r.name === p.name)?.id])); };
const clean = async () => {
  const projects = (await must(madeUp("projects"))).map((r) => r.id), clients = (await must(madeUp("clients"))).map((r) => r.id);
  if (projects.length + clients.length === 0) return;
  await must(admin.from("notifications").delete().in("entity_id", [...projects, ...clients]).select("id"));
  if (projects.length) await must(admin.from("projects").delete().in("id", projects).select("id"));     // first: a project points at its client
  if (clients.length) await must(admin.from("clients").delete().in("id", clients).select("id"));        // contracts and Kiosk links go with the client
};
// What the two test accounts own. Only this test can change these numbers, whatever real people do meanwhile (LESSONS L-052).
const real = async () => ({
  projects: await count(admin.from("projects").select("id", { count: "exact", head: true }).in("owner_id", MINE)),
  clients: await count(admin.from("clients").select("id", { count: "exact", head: true }).in("owner_id", MINE)),
  contracts: await count(admin.from("contracts").select("id", { count: "exact", head: true }).in("created_by", MINE)),
  notifications: await count(admin.from("notifications").select("id", { count: "exact", head: true }).in("profile_id", MINE).in("kind", ["client_owner", "project_added"])),
});
// The real rows that stand now: they must stand unchanged at the end (rows real people add meanwhile are fine).
const stoodNow = async () => ({ projects: await standing("projects"), clients: await standing("clients") });
const project = async (id) => (await must(admin.from("projects").select("name, kind, status, deal, deal_note, deal_by, client_id").eq("id", id)))[0];
const clients = () => must(madeUp("clients"));
const client = async (id) => (await must(admin.from("clients").select("name, type, business, status, owner_id, contact_name, contact_phone, is_key_account").eq("id", id)))[0];
const contracts = (id) => must(admin.from("contracts").select("start_date, end_date, amount, auto_renew").eq("client_id", id).order("end_date"));
const kiosksOf = async (id) => (await must(admin.from("client_kiosks").select("kiosk_id").eq("client_id", id))).map((k) => k.kiosk_id).sort().join();
const notices = (id) => must(admin.from("notifications").select("profile_id, kind, title").eq("entity_id", id));

await clean();
const before = await real(), stood = await stoodNow();
console.log("before:", JSON.stringify(before));

if (process.env.CLEAN_TRIAL) {
  await must(admin.from("projects").insert(Object.values(PROJECTS)).select("id"));
  const id = await ids();
  const c = (await must(admin.from("clients").insert({ name: CLIENT, type: "mall", business: "icharge", owner_id: stf.id, contact_name: "TEST Contact", contact_phone: null, status: "active", is_key_account: false, created_by: stf.id }).select("id")))[0].id;
  await must(admin.from("contracts").insert({ client_id: c, start_date: "2027-01-01", end_date: "2027-12-31", auto_renew: false, notice_days: null, special_terms: null, amount: 1, created_by: stf.id }).select("id"));
  await must(admin.from("client_kiosks").insert({ client_id: c, kiosk_id: "TEST-K1" }).select("client_id"));
  await must(admin.from("projects").update({ status: "done", deal: "won", deal_at: new Date().toISOString(), deal_by: stf.id, client_id: c }).eq("id", id.A).select("id"));
  await must(admin.from("notifications").insert({ profile_id: stf.id, kind: "client_owner", title: "TEST notice", body: null, url: `/clients/${c}`, entity: "client", entity_id: c, urgent: false }).select("id"));
  check("trial: the made-up projects, a client with a contract and a Kiosk, and a notice are there", Object.values(id).every(Boolean) && (await contracts(c)).length === 1 && (await kiosksOf(c)) === "TEST-K1" && (await notices(c)).length === 1);
  await clean();
  check("trial: the clean-up removed them", (await must(madeUp("projects"))).length === 0 && (await clients()).length === 0 && (await contracts(c)).length === 0 && (await kiosksOf(c)) === "" && (await notices(c)).length === 0);
  const after = await real();
  check("trial: nothing of the test is left (what the test accounts own is as before)", JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  console.log(bad ? `${bad} FAILED` : "ALL PASS");
  process.exit(bad ? 1 : 0);
}

/** Click a save button and wait for the address the server sends the page to (the done-deal step is reached that way, without ?ok=). */
const clickTo = async (pg, selector) => {
  const answer = pg.waitForResponse((r) => r.request().method() === "POST" && r.headers()["x-action-redirect"] !== undefined, { timeout: 30000 });
  await pg.click(selector);
  return new URL((await answer).headers()["x-action-redirect"].replace(/;(push|replace)$/, ""), BASE);
};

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
    const sideways = (pg) => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const noName = (s) => s.replace(who[stf.id], "<Test Staff>").replace(who[ldr.id], "<Test Leader>");
    const value = (pg, sel) => pg.locator(sel).inputValue();
    const addKiosk = async (pg, kiosk) => { await pg.fill("[data-fin-form=won] [data-kiosk-find]", kiosk); await pg.press("[data-fin-form=won] [data-kiosk-find]", "Enter"); };
    const boxes = "[data-fin-form=won] input:not([type=hidden]), [data-fin-form=won] select, [data-fin-form=won] button, [data-fin-form=won] p";
    try {
      await must(admin.from("projects").insert(Object.values(PROJECTS)).select("id"));
      const id = await ids();
      const card = (k) => `article[data-project="${id[k]}"]`;

      // ── New project: the kind must be chosen; a client project asked as "Done" goes to the done-deal step instead ──
      await openExact(pS, "/projects/new", "[data-kind-choice]");
      const radios = await pS.locator("[data-kind-choice] input[type=radio]").evaluateAll((els) => els.map((e) => `${e.value}:${e.required}:${e.checked}`).join());
      check(`${W} New project: "client project" and "normal project" are offered, one must be chosen, none is chosen yet`, radios === "client:true:false,normal:true:false", radios);
      check(`${W} New project: the two choices and their help stay inside the form`, (await outsideOf(pS, "[data-kind-choice] label, [data-kind-choice] label span", "form:has([data-kind-choice])")).length === 0 && !(await sideways(pS)));
      await shot(pS, "deal-new-project");
      const madeName = `TEST deal project made at ${W}`;
      await pS.fill("form:has([data-kind-choice]) input[name=name]", madeName);
      await pS.check("[data-kind-choice] input[value=client]");
      await pS.selectOption("form:has([data-kind-choice]) select[name=business]", "icharge");
      await pS.selectOption("form:has([data-kind-choice]) select[name=status]", "done");
      const toMade = await clickTo(pS, "form:has([data-kind-choice]) > button");
      const made = (await must(admin.from("projects").select("id, kind, status, deal, owner_id").eq("name", madeName)))[0];
      check(`${W} New client project saved as "Done": it is saved, not Done, and the page goes on to the done-deal step`, !!made && made.kind === "client" && made.status !== "done" && made.deal === null && made.owner_id === stf.id && toMade.pathname === `/projects/${made?.id}/finish`, `${toMade.pathname.replace(made?.id, "<id>")} / ${made?.kind} / ${made?.status}`);
      await pS.waitForSelector("[data-fin-question]");
      check(`${W} the step asks the question, with two answers and no form yet`, await pS.locator("[data-fin-answer]").count() === 2 && await pS.locator("[data-fin-form]").count() === 0 && (await outsideOf(pS, "[data-fin-answer], [data-fin-answer] span", "[data-fin-question]")).length === 0);
      await shot(pS, "deal-question");

      // ── The board: a client project is tagged, a normal one is not; "Move to Done" goes to the step ──
      await openExact(pS, "/projects?view=board", "main h1");
      await pS.waitForSelector(card("A"));
      check(`${W} board: the client project carries the tag, the normal project does not`, (await seenText(pS, `${card("A")} [data-project-kind="client"]`)).join().length > 2 && await pS.locator(`${card("N")} [data-project-kind]`).count() === 0);
      check(`${W} board: the tag stays inside its card, nothing scrolls sideways`, (await outsideOf(pS, `${card("A")} [data-project-kind] span`, card("A"))).length === 0 && !(await sideways(pS)));
      check(`${W} board: somebody else's project is not shown to Test Staff`, await pS.locator(card("L")).count() === 0);
      await pS.selectOption(`${card("A")} [data-move-form] select`, "done");
      const toA = await clickTo(pS, `${card("A")} [data-move-form] button`);
      check(`${W} board: moving a client project to Done opens the done-deal step; the project is not Done yet`, toA.pathname === `/projects/${id.A}/finish` && (await project(id.A)).status === "active", toA.pathname.replace(id.A, "<A>"));

      // ── No deal: a reason is asked; the project is Done with the tag; nothing goes to Clients ──
      await openExact(pS, `/projects/${id.B}/finish`, "[data-fin-question]");
      await pS.click('[data-fin-answer="lost"]');
      await pS.waitForSelector('[data-fin-form="lost"]');
      const reasonBox = await pS.locator('[data-fin-form="lost"] textarea[name=reason]').evaluate((e) => `${e.required}:${e.minLength}:${e.maxLength}`);
      check(`${W} no deal: the chosen answer is marked, the reason must be typed (3 to 500 letters)`, (await pS.locator('[data-fin-answer="lost"]').getAttribute("aria-current")) === "true" && reasonBox === "true:3:500", reasonBox);
      check(`${W} no deal: the form stays inside its card`, (await outsideOf(pS, '[data-fin-form="lost"] textarea, [data-fin-form="lost"] button, [data-fin-form="lost"] p', '[data-fin-form="lost"]')).length === 0 && !(await sideways(pS)));
      await shot(pS, "deal-no");
      await pS.fill('[data-fin-form="lost"] textarea[name=reason]', REASON);
      const lost = await clickAndWaitResult(pS, '[data-fin-form="lost"] button');
      check(`${W} no deal: the save answers "finished as No deal"`, lost.get("ok") === "deal_lost" && !lost.get("error"), lost.toString());
      check(`${W} no deal: the page itself shows the result`, await redrawn(pS));
      await pS.waitForSelector('[data-deal-line="lost"]');
      const pB = await project(id.B);
      check(`${W} no deal: saved as Done / No deal with the reason, answered by Test Staff; no client was made`, pB.status === "done" && pB.deal === "lost" && pB.deal_note === REASON && pB.deal_by === stf.id && pB.client_id === null && (await clients()).length === 0, `${pB.status} / ${pB.deal} / ${(await clients()).length} clients`);
      check(`${W} no deal: the project page shows the tag and the reason, and no "Finish project" any more`, (await seenText(pS, 'main [data-project-deal="lost"]')).length === 1 && (await seenText(pS, "[data-deal-reason]")).join() === REASON && await pS.locator("[data-finish-link]").count() === 0);
      await shot(pS, "deal-no-project");

      // ── Done deal, new client: what was typed survives a refusal; then the client is on the Clients page ──
      await openExact(pS, `/projects/${id.A}`, "[data-finish-box]");
      check(`${W} client project page: it says how to finish, with "Finish project", inside its card`, (await pS.locator("[data-finish-link]").getAttribute("href")) === `/projects/${id.A}/finish` && (await outsideOf(pS, "[data-finish-box] span, [data-finish-link]", "aside section:has([data-finish-box])")).length === 0);
      await shot(pS, "deal-project-open");
      await openExact(pS, `/projects/${id.A}/finish?a=won`, '[data-fin-form="won"]');
      check(`${W} done deal: the client's name starts as the project's name; Test Staff has no existing client to choose`, (await value(pS, "[data-fin-form=won] input[name=name]")) === PROJECTS.A.name && await pS.locator("[data-fin-mode]").count() === 0);
      const ownerLine = (await seenText(pS, "[data-fin-owner]")).join();
      check(`${W} done deal: it says who becomes the account owner (the project's owner)`, ownerLine.includes(who[stf.id]), noName(ownerLine));
      const needed = await pS.locator("[data-fin-form=won] :is(input, select)[required]").evaluateAll((els) => els.map((e) => e.getAttribute("name")).sort().join());
      check(`${W} done deal: client name, type, contact person and both contract dates must be filled; phone and amount may stay empty`, needed === "contact_name,end_date,name,start_date,type", needed);
      check(`${W} done deal: every box and button stays inside the card`, (await outsideOf(pS, boxes, "[data-fin-won]")).length === 0 && !(await sideways(pS)), (await outsideOf(pS, boxes, "[data-fin-won]")).join());
      await pS.fill("[data-fin-form=won] input[name=name]", CLIENT);
      await pS.selectOption("[data-fin-form=won] select[name=type]", "mall");
      await pS.fill("[data-fin-form=won] input[name=contact_name]", "TEST Contact");
      await pS.fill("[data-fin-form=won] input[name=contact_phone]", "0917 000 0000");
      await pS.fill("[data-fin-form=won] input[name=amount]", "150000.5");
      await pS.fill("[data-fin-form=won] input[name=start_date]", "2027-12-31");
      await pS.fill("[data-fin-form=won] input[name=end_date]", "2027-01-01");
      await addKiosk(pS, "test-k1");
      check(`${W} done deal: a Kiosk typed by its ID is added`, (await pS.locator("[data-fin-form=won] [data-kiosk-count]").getAttribute("data-kiosk-count")) === "1");
      await shot(pS, "deal-yes-filled");
      const refused = await clickTo(pS, "[data-fin-form=won] > button");
      check(`${W} done deal with the end before the start: refused with the reason, back on the same choice`, refused.pathname === `/projects/${id.A}/finish` && refused.searchParams.get("error") === LATE && refused.searchParams.get("a") === "won" && refused.searchParams.get("m") === "new", refused.searchParams.get("error") ?? "");
      check(`${W} refused: no contact name or phone travels in the page address`, !/TEST(%20|\+| )Contact|0917/.test(refused.href));
      await pS.waitForSelector("p[role=alert]");
      const kept = [await value(pS, "[data-fin-form=won] input[name=name]"), await value(pS, "[data-fin-form=won] select[name=type]"), await value(pS, "[data-fin-form=won] input[name=contact_name]"), await value(pS, "[data-fin-form=won] input[name=contact_phone]"),
        await value(pS, "[data-fin-form=won] input[name=amount]"), await value(pS, "[data-fin-form=won] input[name=start_date]"), await pS.locator("[data-fin-form=won] [data-kiosk-count]").getAttribute("data-kiosk-count")].join(" | ");
      check(`${W} refused: everything typed is still in the boxes`, kept === `${CLIENT} | mall | TEST Contact | 0917 000 0000 | 150000.5 | 2027-12-31 | 1`, kept);
      check(`${W} refused: nothing was saved (project open, no client)`, (await project(id.A)).status === "active" && (await clients()).length === 0);
      await shot(pS, "deal-yes-refused");
      await pS.fill("[data-fin-form=won] input[name=start_date]", "2027-01-01");
      await pS.fill("[data-fin-form=won] input[name=end_date]", "2027-12-31");
      const won = await clickAndWaitResult(pS, "[data-fin-form=won] > button");
      check(`${W} done deal: the save answers "done deal"`, won.get("ok") === "deal_won" && !won.get("error"), won.toString());
      check(`${W} done deal: the page itself shows the result`, await redrawn(pS));
      await pS.waitForSelector("[data-deal-client] a");
      const made1 = await clients(), cid = made1[0]?.id, pA = await project(id.A), c1 = await client(cid), k1 = await contracts(cid);
      check(`${W} done deal: one client was made, Active, with the project's business and owner`, made1.length === 1 && c1.name === CLIENT && c1.type === "mall" && c1.business === "icharge" && c1.status === "active" && c1.owner_id === stf.id && c1.contact_name === "TEST Contact" && c1.contact_phone === "0917 000 0000" && c1.is_key_account === false, `${made1.length} / ${c1.status} / ${c1.business}`);
      check(`${W} done deal: its contract has the dates and the amount; its Kiosk is saved in capitals`, k1.length === 1 && k1[0].start_date === "2027-01-01" && k1[0].end_date === "2027-12-31" && Number(k1[0].amount) === 150000.5 && (await kiosksOf(cid)) === "TEST-K1", `${k1.length} / ${k1[0]?.amount} / ${await kiosksOf(cid)}`);
      check(`${W} done deal: the project is Done / Done deal and linked to the client; the owner who did it gets no notice`, pA.status === "done" && pA.deal === "won" && pA.client_id === cid && pA.deal_note === null && (await notices(cid)).length === 0, `${pA.status} / ${pA.deal} / ${(await notices(cid)).length} notices`);
      check(`${W} done deal: the project page shows the tag and links to the client`, (await seenText(pS, 'main [data-project-deal="won"]')).length === 1 && (await pS.locator("[data-deal-client] a").getAttribute("href")) === `/clients/${cid}` && (await seenText(pS, "[data-deal-client] a")).join() === CLIENT);
      check(`${W} done deal: the deal amount is not shown on the project page`, !(await pS.locator("main").innerText()).includes("150,000"));
      check(`${W} done deal: the typed values are no longer kept in the browser`, !(await ctxS.cookies()).some((c) => c.name === "oh_fin_draft"));
      await shot(pS, "deal-yes-project");
      await openExact(pS, `/clients/${cid}`, "[data-contract-amount]");
      check(`${W} Clients page of the new client: the Contract card shows the deal amount in pesos`, (await seenText(pS, "[data-contract-amount]")).join() === "₱150,000.50", (await seenText(pS, "[data-contract-amount]")).join());
      check(`${W} Clients page: nothing scrolls sideways`, !(await sideways(pS)));
      await shot(pS, "deal-client-page");
      await openExact(pS, `/projects/${id.A}/finish`, "[data-fin-blocked]");
      check(`${W} a finished project has no done-deal step any more`, await pS.locator("[data-fin-question]").count() === 0 && (await seenText(pS, "[data-fin-blocked]")).join().length > 5);

      // ── Done deal, existing client, by a Leader: the client is updated, gets one more contract, and its owner is told ──
      await openExact(pL, `/projects/${id.C}/finish?a=won`, "[data-fin-won]");
      check(`${W} Leader, done deal: "New client" and "Existing client" are offered`, await pL.locator("[data-fin-mode]").count() === 2);
      await pL.click('[data-fin-mode="old"]');
      await pL.waitForSelector("[data-fin-pick]");
      check(`${W} existing client: first the client is chosen; the boxes come after`, await pL.locator('[data-fin-form="won"]').count() === 0);
      await pL.click("[data-fin-pick] button[aria-haspopup=listbox]");
      await pL.locator("[data-fin-pick] [role=option]", { hasText: CLIENT }).click();
      check(`${W} existing client: the list and the button stay inside the card`, (await outsideOf(pL, "[data-fin-pick] button", "[data-fin-won]")).length === 0 && !(await sideways(pL)));
      await shot(pL, "deal-existing-pick");
      await pL.click("[data-fin-pick] > button");
      await pL.waitForSelector('[data-fin-form="won"]');
      const shown = [new URL(pL.url()).searchParams.get("c") === cid, (await seenText(pL, "[data-fin-client-name]")).join(), await pL.locator("[data-fin-form=won] input[name=name]").count(), await value(pL, "[data-fin-form=won] input[name=client_id]") === cid,
        await value(pL, "[data-fin-form=won] select[name=type]"), await value(pL, "[data-fin-form=won] input[name=contact_name]"), await value(pL, "[data-fin-form=won] input[name=amount]"), await pL.locator("[data-fin-form=won] [data-kiosk-count]").getAttribute("data-kiosk-count")].join(" | ");
      check(`${W} existing client: its name is fixed and its boxes show what the Clients page has (type, contact, its Kiosk); the amount is empty`, shown === `true | ${CLIENT} | 0 | true | mall | TEST Contact |  | 1`, shown);
      check(`${W} existing client: every box and button stays inside the card`, (await outsideOf(pL, boxes, "[data-fin-won]")).length === 0 && !(await sideways(pL)), (await outsideOf(pL, boxes, "[data-fin-won]")).join());
      await shot(pL, "deal-existing-form");
      await pL.fill("[data-fin-form=won] input[name=contact_name]", "TEST Contact Two");
      await pL.fill("[data-fin-form=won] input[name=contact_phone]", "");
      await pL.fill("[data-fin-form=won] input[name=start_date]", "2028-01-01");
      await pL.fill("[data-fin-form=won] input[name=end_date]", "2028-06-30");
      await addKiosk(pL, "TEST-K2");
      const won2 = await clickAndWaitResult(pL, "[data-fin-form=won] > button");
      const made2 = await clients(), c2 = await client(cid), k2 = await contracts(cid), pC = await project(id.C), n2 = await notices(cid);
      check(`${W} existing client: the save answers "done deal" and no second client was made`, won2.get("ok") === "deal_won" && made2.length === 1, `${won2.toString()} / ${made2.length} clients`);
      check(`${W} existing client: name and owner unchanged; contact as shown in the step; empty phone saved as empty`, c2.name === CLIENT && c2.owner_id === stf.id && c2.contact_name === "TEST Contact Two" && c2.contact_phone === null && c2.status === "active");
      check(`${W} existing client: one more contract, its amount empty (not 0); Kiosks as shown in the step`, k2.length === 2 && k2[1].start_date === "2028-01-01" && k2[1].amount === null && Number(k2[0].amount) === 150000.5 && (await kiosksOf(cid)) === "TEST-K1,TEST-K2", `${k2.length} / ${k2[1]?.amount} / ${await kiosksOf(cid)}`);
      check(`${W} existing client: the project is Done / Done deal, answered by the Leader; only the account owner (Test Staff) is told`, pC.status === "done" && pC.deal === "won" && pC.client_id === cid && pC.deal_by === ldr.id && n2.length === 1 && n2[0].profile_id === stf.id && n2[0].kind === "client_owner" && n2[0].title === `Done deal: ${CLIENT} is on your Clients page`, `${pC.status} / ${n2.length} notices`);
      await openExact(pL, `/clients/${cid}`, "[data-contract-amount]");
      check(`${W} Clients page: the newest contract has no amount and shows "—", not ₱0`, (await seenText(pL, "[data-contract-amount]")).join() === "—", (await seenText(pL, "[data-contract-amount]")).join());

      // ── Reopening: the project is open again without a result tag, and can be finished again ──
      await openExact(pL, `/projects/${id.B}`, "[data-move-form]");
      await pL.selectOption("[data-move-form] select", "active");
      const back = await clickAndWaitResult(pL, "[data-move-form] button");
      await openExact(pL, `/projects/${id.B}`, "[data-finish-link]");
      check(`${W} reopened: open again, no result tag, "Finish project" is back`, !back.get("error") && (await project(id.B)).status === "active" && await pL.locator("main [data-project-deal]").count() === 0, back.toString());

      // ── A normal project is finished as before, without the question ──
      await openExact(pS, `/projects/${id.N}`, "[data-move-form]");
      check(`${W} normal project: tagged "normal project", no "Finish project"`, await pS.locator('main [data-project-kind="normal"]').count() === 1 && await pS.locator("[data-finish-box]").count() === 0);
      await pS.selectOption("[data-move-form] select", "done");
      const toN = await clickTo(pS, "[data-move-form] button");
      const pN = await project(id.N);
      check(`${W} normal project: "Move to Done" finishes it at once, no question, no result`, toN.pathname === `/projects/${id.N}` && !toN.searchParams.get("error") && pN.status === "done" && pN.deal === null, `${toN.pathname.replace(id.N, "<N>")} / ${pN.status}`);
      await openExact(pS, `/projects/${id.N}/finish`, "[data-fin-blocked]");
      check(`${W} normal project: it has no done-deal step`, await pS.locator("[data-fin-question]").count() === 0);

      // ── Somebody who may not finish a project gets no step ──
      await pS.goto(`${BASE}/projects/${id.L}/finish?a=lost`, { waitUntil: "load" });
      check(`${W} Test Staff on the Leader's project: no done-deal step is shown, the project is untouched`, await pS.locator("[data-fin-question], [data-fin-form]").count() === 0 && (await project(id.L)).status === "active");

      check(`${W} the browser's own confirm box is never used`, dialogs.length === 0, dialogs.join(","));
      check(`${W} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await outS(); await outL(); await ctxS.close(); await ctxL.close(); await clean(); console.log(`${W} made-up projects, clients and notices removed`); }
  }
} finally { await b.close(); await clean(); }
const after = await real(), standNow = await stoodNow();
console.log("after: ", JSON.stringify(after));
check("nothing of the test is left: what the test accounts own is as before (projects, clients, contracts, notices)", JSON.stringify(after) === JSON.stringify(before));
const moved = { projects: sinceThen(stood.projects, standNow.projects), clients: sinceThen(stood.clients, standNow.clients) };
const changed = moved.projects.changed + moved.clients.changed;
if (changed) console.log(`RUN AGAIN: ${changed} real project or client row(s) were changed while the test ran (somebody is working in the app). The test cannot prove in this run that it left them alone.`);
else check("every real project and client that stood before the test stands unchanged", true, `added by real people meanwhile: ${moved.projects.added} projects, ${moved.clients.added} clients`);
console.log(bad ? `${bad} FAILED` : changed ? "RUN AGAIN" : "ALL PASS");
process.exit(bad ? 1 : changed ? 2 : 0);
