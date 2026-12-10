// Builder screen test: "no time-in and no leave = at work"; no late, undertime or absences anywhere (migration 20261210000037).
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/at-work.mjs
// Signs in as TEST-LDR (a test account; ask the owner before switching it on). It only reads pages; it saves nothing.
import { admin, chromium, openExact, signIn, testAccount } from "./helper.mjs";
const SHOTS = process.env.SHOTS;
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const ldr = await testAccount("TEST-LDR"), stf = await testAccount("TEST-STF");
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

// Who should count as at work today, worked out here from the records themselves (not through the list the pages use):
// switched on, within their start and end dates, a working day (their own days if HR typed them, else the company week),
// not a holiday, not on approved leave, and no time-in today.
const must = async (q) => { const { data, error } = await q; if (error) throw error; return data; };
const people = await must(admin.from("profiles").select("id").eq("active", true));
const recs = new Map((await must(admin.from("hr_records").select("profile_id, start_date, end_date, shift_days"))).map((r) => [r.profile_id, r]));
const timedIn = new Set((await must(admin.from("attendance").select("profile_id").eq("day", today))).map((a) => a.profile_id));
const onLeave = new Set((await must(admin.from("leave_requests").select("profile_id").eq("status", "approved").lte("start_date", today).gte("end_date", today))).map((l) => l.profile_id));
const holiday = (await must(admin.from("holidays").select("day").eq("day", today))).length > 0;
const week = (await must(admin.from("app_settings").select("value").eq("key", "work_days").single())).value;
const dow = new Date(`${today}T12:00:00Z`).getUTCDay() || 7;
const atWork = people.map((p) => p.id).filter((id) => {
  const r = recs.get(id);
  if (holiday || onLeave.has(id) || timedIn.has(id)) return false;
  if (r?.start_date && r.start_date > today) return false;
  if (r?.end_date && r.end_date < today) return false;
  return (r?.shift_days ?? week).map(Number).includes(dow);
});
const others = atWork.filter((id) => id !== ldr.id).length;
console.log(`INFO  today ${today}: ${people.length} active accounts, ${timedIn.size} timed in, ${atWork.length} at work without a time-in (${others} besides the test Leader)`);

const OLD = ["Not in yet", "Late days", "Late minutes", "Undertime minutes", "Absences", "min late", "min undertime", "Grace"];
const visibleText = (pg) => pg.evaluate(() => document.querySelector("main").innerText);
const noOld = async (pg, name) => { const text = await visibleText(pg); const found = OLD.filter((w) => text.includes(w)); check(`${name}: no old late / absence wording`, found.length === 0, found.join(", ")); return text; };

const b = await chromium.launch();
for (const [W, mobile] of [[360, true], [1280, false]]) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  const signOut = await signIn(ctx, pg, ldr);
  const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: `${SHOTS}/${n}-${W}.png`, fullPage: true }); };

  // Team: one pill per person. "At work" for everyone the database expects at work who has no time-in.
  await openExact(pg, "/team", "main h1");
  await noOld(pg, `${W} Team`);
  const pills = await pg.evaluate(() => [...document.querySelectorAll("main span")].filter((el) => el.textContent.trim() === "At work" && el.getClientRects().length > 0).length);
  check(`${W} Team shows "At work" for ${others} people`, pills === others, `page shows ${pills}`);
  await shot("team");

  // Dashboard: the "Attendance today" box counts them (the test Leader included)
  await openExact(pg, "/dashboard", "main h1");
  await noOld(pg, `${W} Dashboard`);
  const dash = await pg.evaluate(() => { const row = [...document.querySelectorAll("main p")].find((p) => p.querySelector("span")?.textContent.trim() === "At work (no time-in)"); return row ? row.querySelector("b")?.textContent.trim() : null; });
  check(`${W} Dashboard "At work (no time-in)" = ${atWork.length}`, dash === String(atWork.length), `page shows ${dash}`);
  await shot("dashboard");

  // Attendance: the count under the team list, and the note that time-in is for monitoring
  await openExact(pg, "/hr/attendance", "main h1");
  let text = await noOld(pg, `${W} Attendance`);
  check(`${W} Attendance shows "At work (no time-in): ${others}"`, text.includes(`At work (no time-in): ${others}`), (text.match(/At work \(no time-in\): \d+/) ?? ["line missing"])[0]);
  check(`${W} Attendance says time-in is for monitoring`, text.includes("for monitoring"));
  await shot("attendance");
  await openExact(pg, "/hr/attendance?tab=all", "main h1");
  await noOld(pg, `${W} Attendance, All tab`);

  // Performance: only "outside location" is left in the Attendance box
  await openExact(pg, "/performance", "main h1");
  text = await noOld(pg, `${W} Performance`);
  check(`${W} Performance keeps "Time-ins outside location"`, text.includes("Time-ins outside location"));
  await shot("performance");

  // Employee page: no Grace box; the help says the hours are for information
  await openExact(pg, `/hr/employees/${stf.id}`, "form input[name=shift_start]");
  text = await noOld(pg, `${W} Employee page`);
  check(`${W} Employee page has no Grace box`, (await pg.locator("input[name=shift_grace]").count()) === 0);
  check(`${W} Employee page says late and undertime are not counted`, text.includes("late and undertime are not counted"));
  await shot("employee");

  // Settings wording
  await openExact(pg, "/settings", "main h1");
  text = await visibleText(pg);
  check(`${W} Settings says late and undertime are not counted`, text.includes("Late and undertime are not counted"));

  // Downloads: no late or undertime columns
  const csv = async (url) => pg.evaluate(async (u) => { const r = await fetch(u); return `${r.status} ${(await r.text()).split("\n")[0].replace(/^﻿/, "").trim()}`; }, url);
  let head = await csv(`/api/export/attendance?month=${today.slice(0, 7)}`);
  check(`${W} Attendance download columns`, head === "200 Employee ID,Name,Date,Mode,Time in,Time out,Location,Flags", head);
  head = await csv(`/api/export/report?kind=attendance&from=${today.slice(0, 7)}-01&to=${today}`);
  check(`${W} Reports attendance download columns`, head === "200 Employee ID,Name,Date,Mode,Time in,Time out,Location,Flags", head);
  head = await csv(`/api/export/report?kind=performance&person=${ldr.id}&from=${today.slice(0, 7)}-01&to=${today}`);
  check(`${W} Reports performance download columns`, head === "200 Employee ID,Name,Month,Tasks completed,On time %,Overdue,Reopened,Issues handled,Issues within target %,Time-ins outside location", head);

  await signOut();
  await ctx.close();
}
await b.close();
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exitCode = bad ? 1 : 0;
