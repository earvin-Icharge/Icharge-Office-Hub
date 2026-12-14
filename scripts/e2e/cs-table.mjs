// Builder screen test for version 1.0.18 (owner's request, 14 Dec 2026): the Customer service list is a table on computer screens
// (Customer UID, Case, Status, Due date with an automatic "Overdue" or "Done" mark, Last update, Notes, Owner), with filters on top
// and a search by customer UID (also case number, order number and Kiosk ID). Phones keep cards.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/cs-table.mjs
// Signs in as TEST-CS and TEST-LDR (ask the owner before switching them on).
// Its made-up data: five cases with their own numbers (-9201 to -9205, so no real case number is used up, LESSONS L-037), owned by the
// two test accounts. It makes no case through the app (that would take a real number). Each pass removes its cases before the next (L-044).
import { execFileSync } from "child_process";
import { admin, chromium, clickAndWaitResult, openExact, redrawn, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const count = async (q) => { const { count: n, error } = await q; if (error) throw error; return n; };

const cs = await testAccount("TEST-CS"), ldr = await testAccount("TEST-LDR");
// The time allowed for each case type comes from the table itself, never from memory (LESSONS L-017).
const types = await must(admin.from("cs_case_types").select("code, fix_minutes").order("fix_minutes"));
const SHORT = types[0], LONGEST = types[types.length - 1];
const fix = Object.fromEntries(types.map((t) => [t.code, t.fix_minutes]));
const now = Date.now(), iso = (ms) => new Date(ms).toISOString(), MIN = 60000, DAY = 86400000;
if (SHORT.fix_minutes * MIN >= 2 * DAY || LONGEST.fix_minutes * MIN <= DAY) throw new Error("The case types' times changed; this test's made-up dates no longer fit.");

const REFS = { A: -9201, B: -9202, C: -9203, D: -9204, E: -9205 };
const UID = { A: "UTEST920001", B: "UTEST920002", C: "UTEST920003", E: "UTEST920005" };
const NOTE = "TEST note: the customer was called twice and asked to send a photo of the receipt; this note is long on purpose so the table has to cut it after the first lines and never push the page sideways on any screen.";
// every row names every field (LESSONS L-017)
const kase = (ref, more = {}) => ({ ref, channel: "hotline", customer_name: "TEST customer", customer_mobile: null, customer_uid: null, order_no: null, kiosk_id: null, location: null, amount: null, business: "icharge",
  type_code: LONGEST.code, status: "open", owner_id: cs.id, issue_id: null, created_at: iso(now), first_reply_at: null, solved_at: null, waiting_since: null, ...more });
const CASES = [
  kase(REFS.A, { customer_uid: UID.A, type_code: SHORT.code, created_at: iso(now - 2 * DAY) }),                                                   // open, past its time: Overdue
  kase(REFS.B, { customer_uid: UID.B }),                                                                                                          // open, new: no mark
  kase(REFS.C, { customer_uid: UID.C, status: "solved", created_at: iso(now - 40 * DAY), first_reply_at: iso(now - 40 * DAY + 5 * MIN), solved_at: iso(now - 39 * DAY) }),   // Done
  kase(REFS.D, { customer_name: "UTESTN920004", order_no: "TESTORD920004", kiosk_id: "TESTK920004", status: "waiting_customer", waiting_since: iso(now), first_reply_at: iso(now) }),   // no UID
  kase(REFS.E, { customer_uid: UID.E, owner_id: ldr.id, created_at: iso(now - 12 * DAY) }),                                                       // another owner, Overdue
];
const ALL = Object.values(REFS);
// The trail of a case is locked against deletion (a rule of the app), so the made-up cases go through the builder's clean-up script.
const clean = async () => {
  if (!(await must(admin.from("cs_cases").select("id").in("ref", ALL))).length) return;
  console.log(execFileSync("bash", [new URL("./clean-test-cases.sh", import.meta.url).pathname, ...ALL.map(String)], { encoding: "utf8" }).trim());
  if ((await must(admin.from("cs_cases").select("id").in("ref", ALL))).length) throw new Error("The made-up cases are still there.");
};
const real = async () => ({
  cases: await count(admin.from("cs_cases").select("id", { count: "exact", head: true })),
  trail: await count(admin.from("cs_case_events").select("id", { count: "exact", head: true })),
  top: (await must(admin.from("cs_cases").select("ref").order("ref", { ascending: false }).limit(1)))[0]?.ref ?? null,
});
const realCase = (await must(admin.from("cs_cases").select("ref").gt("ref", 0).is("deleted_at", null).order("ref").limit(1)))[0]?.ref ?? null;
const stamp = (d) => new Intl.DateTimeFormat("en", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date(d));
const flat = (s) => (s ?? "").replace(/[  \s]+/g, " ").trim();

await clean();
const before = await real();
console.log("before:", JSON.stringify(before), "| shortest type:", SHORT.code, SHORT.fix_minutes, "| longest:", LONGEST.code, LONGEST.fix_minutes);

const b = await chromium.launch();
try {
  for (const [who, acc, W] of [["TEST-CS", cs, 360], ["TEST-CS", cs, 1280], ["TEST-LDR", ldr, 1280]]) {
    const tag = `${who} ${W}`;
    const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: W < 700, hasTouch: W < 700, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    const errors = []; pg.on("pageerror", (e) => errors.push(e.message));
    const out = await signIn(ctx, pg, acc);
    const wide = W >= 1180, list = wide ? "[data-cs-table] tbody" : "[data-cs-cards]", line = wide ? "tr" : "li";
    const sideways = () => pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${name}-${who}-${W}.png`, fullPage: true }); };
    /** The cases on screen, made-up ones only unless every = true. */
    const rows = async (every = false) => (await pg.locator(`${list} > ${line}[data-case]`).evaluateAll((els) => els.map((e) => ({ ref: Number(e.getAttribute("data-case")), uid: e.getAttribute("data-uid"), mark: e.getAttribute("data-mark"),
      type: e.getAttribute("data-type"), owner: e.getAttribute("data-owner"), text: e.innerText, due: e.querySelector("[data-due]")?.textContent ?? "", last: e.querySelector("[data-last]")?.textContent ?? "", note: e.querySelector("[data-note]")?.textContent ?? "" }))))
      .filter((r) => every || r.ref < 0);
    const refs = (rs) => rs.map((r) => r.ref).sort((x, y) => y - x).join(",");
    const said = async () => Number(await pg.locator("[data-cs-count]").getAttribute("data-cs-count"));
    const open = (query) => openExact(pg, `/cs${query}`, "[data-cs-list]");
    try {
      const made = await must(admin.from("cs_cases").insert(CASES).select("id, ref"));
      const id = Object.fromEntries(made.map((r) => [r.ref, r.id]));
      const sysAt = iso(now - 10 * MIN);
      await must(admin.from("cs_case_events").insert([
        { case_id: id[REFS.A], at: iso(now - 60 * MIN), actor_id: cs.id, kind: "note", text: NOTE },
        { case_id: id[REFS.A], at: sysAt, actor_id: cs.id, kind: "system", text: "TEST system line" },
      ]).select("id"));
      const mine = who === "TEST-CS";

      // ── The list: table on a computer, cards on a phone ──
      await open("?tab=all");
      check(`${tag} the list is a ${wide ? "table" : "set of cards"} (the other form is hidden)`, await pg.locator("[data-cs-table]").isVisible() === wide && await pg.locator("[data-cs-cards]").isVisible() === !wide);
      let r = await rows();
      check(`${tag} "All": ${mine ? "my four made-up cases, not the other owner's" : "all five made-up cases"}`, refs(r) === (mine ? "-9201,-9202,-9203,-9204" : "-9201,-9202,-9203,-9204,-9205"), refs(r));
      check(`${tag} the number above the list is the number of cases shown (LESSONS L-046)`, await said() === (await rows(true)).length, `${await said()} / ${(await rows(true)).length}`);
      const A = r.find((x) => x.ref === REFS.A), B = r.find((x) => x.ref === REFS.B), C = r.find((x) => x.ref === REFS.C), D = r.find((x) => x.ref === REFS.D);
      check(`${tag} the customer UID shows on its case, "—" where there is none`, A.uid === UID.A && A.text.includes(UID.A) && D.uid === "" && !D.text.includes("UTEST92"), `${A.uid} / "${D.uid}"`);
      check(`${tag} marks are automatic: open past its time = Overdue, new = none, solved = Done`, A.mark === "overdue" && A.text.includes("Overdue") && B.mark === "" && !/Overdue|Done/.test(B.text) && C.mark === "done" && C.text.includes("Done") && D.mark === "", `${A.mark}|${B.mark}|${C.mark}|${D.mark}`);
      const dueA = stamp(now - 2 * DAY + fix[SHORT.code] * MIN), dueB = stamp(now + fix[LONGEST.code] * MIN);
      check(`${tag} the due date is the start plus the time of the case type`, wide ? flat(A.due) === flat(dueA) && flat(B.due) === flat(dueB) : flat(A.text).includes(flat(dueA)) && flat(B.text).includes(flat(dueB)), `${flat(dueA)} | ${flat(dueB)}`);
      check(`${tag} last update is the newest line of the trail`, wide ? flat(A.last) === flat(stamp(sysAt)) : flat(A.text).includes(flat(stamp(sysAt))), flat(stamp(sysAt)));
      const cut = `${NOTE.slice(0, 140).trimEnd()}…`;
      check(`${tag} notes show the latest note (not the system line), cut short`, (wide ? A.note === cut : A.text.includes(cut)) && !A.text.includes("TEST system line") && (wide ? B.note === "—" : true), (wide ? A.note : "card").slice(0, 50));
      if (wide) {
        const heads = await pg.locator("[data-cs-table] thead th").allTextContents();
        check(`${tag} columns: ${mine ? "six, no Owner column on my own cases" : "seven, with the Owner"}`, heads.join("|") === (mine ? "Customer UID|Case|Status|Due date|Last update|Notes" : "Customer UID|Case|Status|Due date|Last update|Notes|Owner"), heads.join("|"));
        const fits = await pg.locator("[data-cs-table]").evaluate((t) => { const r = t.getBoundingClientRect(), p = t.closest("section").getBoundingClientRect(); return r.left >= p.left - 1 && r.right <= p.right + 1; });
        check(`${tag} the table stays inside its card`, fits);
      }
      check(`${tag} the list does not scroll sideways`, !(await sideways()));
      await shot("cs-all");

      // ── No tab chosen: the cases to work on ──
      await open("");
      r = await rows();
      check(`${tag} first view: open cases only`, refs(r) === (mine ? "-9201,-9202" : "-9201,-9202,-9205"), refs(r));

      // ── The search ──
      await open(`?q=${UID.C}`);
      r = await rows(true);
      check(`${tag} search by UID finds the case, a solved one too, and nothing else`, r.length === 1 && r[0].ref === REFS.C && await said() === 1, refs(r));
      check(`${tag} the page says it looks in every case`, (await pg.locator("[data-cs-count]").innerText()).includes("looking in every case"));
      check(`${tag} the search box keeps what was typed`, await pg.locator("[data-cs-filters] input[name=q]").inputValue() === UID.C);
      await open(`?q=${UID.C.toLowerCase()}`);
      check(`${tag} small letters find it too`, refs(await rows(true)) === "-9203");
      await open("?q=UTEST9200");
      check(`${tag} part of a UID finds every case that has it`, refs(await rows(true)) === (mine ? "-9201,-9202,-9203" : "-9201,-9202,-9203,-9205"), refs(await rows(true)));
      await open("?q=TESTORD920004");
      check(`${tag} search by order number`, refs(await rows(true)) === "-9204");
      await open("?q=UTESTN920004");
      check(`${tag} a UID typed in the customer name box (as before 1.0.18) is found too`, refs(await rows(true)) === "-9204", refs(await rows(true)));
      await open("?q=TESTK920004");
      check(`${tag} search by Kiosk ID`, refs(await rows(true)) === "-9204");
      if (!mine && realCase) { await open(`?q=${realCase}`); check(`${tag} search by case number`, (await rows(true)).some((x) => x.ref === realCase), `case ${realCase}`); }
      await open(`?q=${UID.E}`);
      check(`${tag} ${mine ? "another person's case is not found in my own cases" : "the Leader finds a case of any owner"}`, refs(await rows(true)) === (mine ? "" : "-9205"), refs(await rows(true)));
      await open("?q=ZZZNOPE999");
      check(`${tag} nothing found: the page says so and offers Clear`, await pg.locator("[data-cs-none]").count() === 1 && (await pg.locator("[data-cs-none]").innerText()).includes("No case matches") && await pg.locator("[data-cs-clear]").count() === 1 && await said() === 0);
      await open(`?q=${UID.A}&tab=solved`);
      check(`${tag} a chosen tab narrows the search`, (await rows(true)).length === 0);

      // ── The filters ──
      await open(`?tab=all&type=${SHORT.code}`);
      r = await rows(true);
      check(`${tag} case type filter: only that type, my made-up one among them`, r.length > 0 && r.every((x) => x.type === SHORT.code) && r.some((x) => x.ref === REFS.A) && !r.some((x) => x.ref === REFS.B), `${r.length} cases`);
      await open(`?tab=all&q=utest9200&type=${SHORT.code}`);
      check(`${tag} the search and a filter together: exactly the one case that fits both`, refs(await rows(true)) === "-9201", refs(await rows(true)));
      await open("?tab=all&due=overdue");
      r = await rows(true);
      check(`${tag} "Overdue only": every case shown is overdue`, r.length > 0 && r.every((x) => x.mark === "overdue") && r.some((x) => x.ref === REFS.A) && !r.some((x) => [REFS.B, REFS.C, REFS.D].includes(x.ref)), `${r.length} cases`);
      check(`${tag} the owner filter is ${mine ? "not offered on my own cases" : "offered to the Leader"}`, (await pg.locator('[data-cs-filters] input[name="who"]').count() === 1) === !mine);
      if (!mine) {
        await open(`?tab=all&who=${cs.id}`);
        r = await rows(true);
        check(`${tag} owner filter: only that person's cases`, r.length > 0 && r.every((x) => x.owner === cs.id) && r.some((x) => x.ref === REFS.A) && !r.some((x) => x.ref === REFS.E), `${r.length} cases`);
      }

      // ── Using the bar by hand: type, pick, search; the tabs keep it; Clear empties it ──
      await open("?tab=all");
      await pg.fill("[data-cs-filters] input[name=q]", "utest9200");
      await pg.click('[data-cs-filters] button[aria-haspopup="listbox"] >> nth=0');
      await pg.locator('[data-cs-filters] [role="listbox"] >> nth=0').locator('[role="option"]').nth(types.length).waitFor();
      const optionTexts = await pg.locator('[data-cs-filters] [role="listbox"] >> nth=0').locator('[role="option"]').allTextContents();
      check(`${tag} the case type picker lists "All case types" and every type`, optionTexts.length === types.length + 1 && optionTexts[0] === "All case types", `${optionTexts.length} choices`);
      await shot("cs-picker");
      check(`${tag} the open picker does not push the page sideways`, !(await sideways()));
      await pg.locator('[data-cs-filters] [role="listbox"] >> nth=0').locator('[role="option"]').nth(1).click();
      const picked = await pg.locator('[data-cs-filters] input[name="type"]').inputValue();
      await Promise.all([pg.waitForURL((u) => u.searchParams.get("q") === "utest9200", { timeout: 20000 }), pg.click("[data-cs-search]")]);
      await pg.waitForSelector("[data-cs-list]");
      let at = new URL(pg.url());
      check(`${tag} Search sends the typed text, the picked type and the tab`, at.pathname === "/cs" && at.searchParams.get("q") === "utest9200" && at.searchParams.get("type") === picked && picked !== "" && at.searchParams.get("tab") === "all", at.search);
      r = await rows(true);
      check(`${tag} both together: the type and the search`, r.every((x) => x.type === picked && x.uid.includes("UTEST9200")), `${r.length} cases`);
      const solvedTab = await pg.locator(`[data-cs-list] nav a`).evaluateAll((els) => els.map((e) => e.getAttribute("href")).find((h) => h.includes("tab=solved")));
      check(`${tag} the tabs keep the search and the filter`, !!solvedTab && solvedTab.includes("q=utest9200") && solvedTab.includes(`type=${picked}`), solvedTab);
      await Promise.all([pg.waitForURL((u) => !u.searchParams.get("q") && !u.searchParams.get("type"), { timeout: 20000 }), pg.click("[data-cs-clear]")]);
      at = new URL(pg.url());
      check(`${tag} Clear empties the search and the filters, and keeps the tab`, at.searchParams.get("tab") === "all" && !at.searchParams.get("q") && !at.searchParams.get("type"), at.search);
      await shot("cs-filters");

      // ── The case page: the UID shows, and the person working the case can correct it ──
      if (W === 1280 || mine) {
        await openExact(pg, `/cs/${id[REFS.B]}`, "[data-case-uid]");
        check(`${tag} case page: the UID shows`, (await pg.locator("[data-case-uid]").innerText()) === UID.B);
        const NEW = mine ? "UTEST920009" : "UTEST920008";
        await pg.fill("form[data-uid-form] input[name=customer_uid]", ` ${NEW.toLowerCase()} `);
        const saved = await clickAndWaitResult(pg, "form[data-uid-form] button");
        check(`${tag} case page: saving a corrected UID answers "saved"`, saved.get("ok") === "uid" && !saved.get("error"), saved.toString());
        check(`${tag} case page: the page itself shows the new UID, in capitals`, await redrawn(pg) && (await pg.locator("p[role=status]").innerText()) === "Customer UID saved." && (await pg.locator("[data-case-uid]").innerText()) === NEW, await pg.locator("[data-case-uid]").innerText());
        const kept = (await must(admin.from("cs_cases").select("customer_uid").eq("id", id[REFS.B])))[0].customer_uid;
        const trail = await must(admin.from("cs_case_events").select("kind, text").eq("case_id", id[REFS.B]));
        check(`${tag} case page: kept in the database, with one line in the trail`, kept === NEW && trail.length === 1 && trail[0].kind === "system" && trail[0].text === `Customer UID set to ${NEW}`, `${kept} / ${trail.map((x) => x.text).join(";")}`);
        check(`${tag} case page: does not scroll sideways`, !(await sideways()));
        await shot("cs-case");
        await open(`?q=${NEW}`);
        check(`${tag} the corrected UID is found by the search`, refs(await rows(true)) === "-9202");
      }

      // ── The new-case form has the UID box (nothing is sent: a case made through the app would take a real number) ──
      await openExact(pg, "/cs/new", "main form");
      check(`${tag} new case: a Customer UID box, 40 characters at most`, await pg.locator('main form input[name="customer_uid"]').count() === 1 && (await pg.locator('main form input[name="customer_uid"]').getAttribute("maxlength")) === "40");
      check(`${tag} new case: does not scroll sideways`, !(await sideways()));
      await shot("cs-new");
      check(`${tag} no page errors`, errors.length === 0, errors.join(" | ").slice(0, 200));
    } finally { await out(); await ctx.close(); await clean(); }
  }
} finally { await b.close(); await clean(); }
const after = await real();
console.log("after: ", JSON.stringify(after));
check("the real data is as before (cases, trail lines, newest case number)", JSON.stringify(after) === JSON.stringify(before));
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
