// Guard (LESSONS L-041, repeated 17 Dec 2026): one test account is used by one test at a time on this machine.
// A second test signing in as the same account ends the first one's sign-in, and the first then fails or, worse, "passes" on empty pages.
// Used by testAccount() in helper.mjs and by scripts/check-text-fits.mjs. Proof without any sign-in: node scripts/e2e/one-at-a-time.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const lockOf = (employeeId) => join(tmpdir(), `office-hub-test-${employeeId}.lock`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const mine = new Set();
// Second rule (LESSONS L-052, repeated 17 Dec 2026): an older test that still compares plain counts before and after ("alone") is thrown
// off by the made-up rows of any other test, so it runs alone. The whole-app scan only reads ("reads") and may run beside anything.
const kindOf = () => {
  if (process.env.OH_TEST_KIND) return process.env.OH_TEST_KIND;                       // only for this file's own proof
  let src = ""; try { src = readFileSync(process.argv[1], "utf8"); } catch { /* no script file: nothing to say */ }
  if ((process.argv[1] ?? "").endsWith("check-text-fits.mjs")) return "reads";
  return src.includes("JSON.stringify(after) === JSON.stringify(before)") && !src.includes("sinceThen(") ? "alone" : "ok";
};
const read = (file) => { const [pid, kind] = readFileSync(file, "utf8").trim().split(":"); return { pid: Number(pid), kind: kind || "ok" }; };

/** Take the test account for this test. Stops when another running test here has it. Given back by itself when the test ends. */
export function oneAtATime(employeeId) {
  if (!employeeId.startsWith("TEST-")) throw new Error("Tests use TEST- accounts only.");
  if (mine.has(employeeId)) return;
  const file = lockOf(employeeId);
  if (existsSync(file)) {
    const { pid } = read(file);
    if (pid && pid !== process.pid && alive(pid)) throw new Error(`STOP: ${employeeId} is in use by another test on this machine (process ${pid}). Never run two tests with one test account at the same time; wait for the other to end.`);
    rmSync(file, { force: true });                       // left by a test that has ended
  }
  const kind = kindOf();
  for (const f of readdirSync(tmpdir()).filter((n) => n.startsWith("office-hub-test-") && n.endsWith(".lock"))) {
    let o; try { o = read(join(tmpdir(), f)); } catch { continue; }
    if (!o.pid || o.pid === process.pid || !alive(o.pid)) continue;
    if ((kind === "alone" && o.kind !== "reads") || (o.kind === "alone" && kind !== "reads"))
      throw new Error(`STOP: a test that compares plain counts before and after must run alone, and another test is running on this machine (process ${o.pid}). Wait for it to end, or give the older test standing() and sinceThen() from scripts/e2e/helper.mjs.`);
  }
  writeFileSync(file, `${process.pid}:${kind}`, { flag: "wx" });
  mine.add(employeeId);
  process.on("exit", () => { try { if (read(file).pid === process.pid) rmSync(file, { force: true }); } catch { /* already gone */ } });
}

// Run directly: proves the guard with a made-up account name; no sign-in, no database.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const WHO = "TEST-LOCK-TRIAL";
  if (process.argv[2] === "hold") { oneAtATime(process.argv[3] ?? WHO); console.log("held"); setTimeout(() => process.exit(0), 3000); }
  else {
    let fails = 0;
    const check = (name, ok, note = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${note ? `  [${note}]` : ""}`); if (!ok) fails++; };
    rmSync(lockOf(WHO), { force: true });
    const other = spawn(process.execPath, [fileURLToPath(import.meta.url), "hold"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise((r) => other.stdout.once("data", r));
    let said = "";
    try { oneAtATime(WHO); } catch (e) { said = e.message; }
    check("a second test with the same test account is stopped while the first runs", said.startsWith("STOP:") && said.includes(String(other.pid)), said.slice(0, 70));
    await new Promise((r) => other.once("exit", r));
    check("the account is given back when the first test ends", !existsSync(lockOf(WHO)));
    said = ""; try { oneAtATime(WHO); } catch (e) { said = e.message; }
    check("after that, the next test gets the account", said === "" && existsSync(lockOf(WHO)));
    said = ""; try { oneAtATime(WHO); } catch (e) { said = e.message; }
    check("the same test may ask again", said === "");
    writeFileSync(lockOf("TEST-LOCK-OLD"), "999999999");
    said = ""; try { oneAtATime("TEST-LOCK-OLD"); } catch (e) { said = e.message; }
    check("a mark left by a test that has ended does not block", said === "");
    said = ""; try { oneAtATime("REAL-PERSON"); } catch (e) { said = e.message; }
    check("a name that is not a test account is refused", said.includes("TEST- accounts only"));
    // the second rule: an older test that compares plain counts runs alone; the scan, which only reads, may run beside it
    for (const n of [WHO, "TEST-LOCK-OLD", "TEST-LOCK-A", "TEST-LOCK-B", "TEST-LOCK-C", "TEST-LOCK-H1", "TEST-LOCK-H2"]) rmSync(lockOf(n), { force: true });   // also what this proof itself held so far
    const holder = (kind, who) => spawn(process.execPath, [fileURLToPath(import.meta.url), "hold", who], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, OH_TEST_KIND: kind } });
    let h = holder("alone", "TEST-LOCK-H1"); await new Promise((r) => h.stdout.once("data", r));
    process.env.OH_TEST_KIND = "ok"; said = ""; try { oneAtATime("TEST-LOCK-A"); } catch (e) { said = e.message; }
    check("beside a running test that compares plain counts, another test (another account) is stopped", said.includes("must run alone") && !existsSync(lockOf("TEST-LOCK-A")), said.slice(0, 60));
    process.env.OH_TEST_KIND = "reads"; said = ""; try { oneAtATime("TEST-LOCK-B"); } catch (e) { said = e.message; }
    check("the whole-app scan, which only reads, may run beside it", said === "");
    await new Promise((r) => h.once("exit", r));
    h = holder("ok", "TEST-LOCK-H2"); await new Promise((r) => h.stdout.once("data", r));
    process.env.OH_TEST_KIND = "alone"; said = ""; try { oneAtATime("TEST-LOCK-C"); } catch (e) { said = e.message; }
    check("a test that compares plain counts is stopped while any other test runs", said.includes("must run alone"), said.slice(0, 60));
    process.env.OH_TEST_KIND = "ok"; said = ""; try { oneAtATime("TEST-LOCK-C"); } catch (e) { said = e.message; }
    check("two tests that compare only their own rows may run side by side (different accounts)", said === "");
    await new Promise((r) => h.once("exit", r));
    console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exitCode = fails ? 1 : 0;
  }
}
