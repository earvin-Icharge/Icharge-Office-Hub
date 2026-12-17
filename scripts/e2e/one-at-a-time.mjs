// Guard (LESSONS L-041, repeated 17 Dec 2026): one test account is used by one test at a time on this machine.
// A second test signing in as the same account ends the first one's sign-in, and the first then fails or, worse, "passes" on empty pages.
// Used by testAccount() in helper.mjs and by scripts/check-text-fits.mjs. Proof without any sign-in: node scripts/e2e/one-at-a-time.mjs
import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const lockOf = (employeeId) => join(tmpdir(), `office-hub-test-${employeeId}.lock`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const mine = new Set();

/** Take the test account for this test. Stops when another running test here has it. Given back by itself when the test ends. */
export function oneAtATime(employeeId) {
  if (!employeeId.startsWith("TEST-")) throw new Error("Tests use TEST- accounts only.");
  if (mine.has(employeeId)) return;
  const file = lockOf(employeeId);
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, "utf8").trim());
    if (pid && pid !== process.pid && alive(pid)) throw new Error(`STOP: ${employeeId} is in use by another test on this machine (process ${pid}). Never run two tests with one test account at the same time; wait for the other to end.`);
    rmSync(file, { force: true });                       // left by a test that has ended
  }
  writeFileSync(file, String(process.pid), { flag: "wx" });
  mine.add(employeeId);
  process.on("exit", () => { try { if (readFileSync(file, "utf8").trim() === String(process.pid)) rmSync(file, { force: true }); } catch { /* already gone */ } });
}

// Run directly: proves the guard with a made-up account name; no sign-in, no database.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const WHO = "TEST-LOCK-TRIAL";
  if (process.argv[2] === "hold") { oneAtATime(WHO); console.log("held"); setTimeout(() => process.exit(0), 3000); }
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
    console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exitCode = fails ? 1 : 0;
  }
}
