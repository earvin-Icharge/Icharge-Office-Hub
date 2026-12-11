// Builder screen test (LESSONS L-049, 11 Dec 2026): "Sign in with Microsoft" must ask Microsoft to show its account list,
// so a person with two Microsoft accounts on one device (their own and a shared mailbox) can choose which one to use.
// Run against a local build:  npm run build && npx next start -p 3107   then   node scripts/e2e/microsoft-button.mjs
// Needs no account: it presses the button on the sign-in page and reads the address the browser is sent to at Microsoft.
// The address is read from the browser's own "request" event: a route() does not see the later hops of a redirect chain.
import { BASE, chromium } from "./helper.mjs";
let bad = 0;
const check = (name, ok, got = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${got !== "" ? `  [${got}]` : ""}`); if (!ok) bad++; };
const b = await chromium.launch();
try {
  for (const W of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: W, height: 800 } }); const pg = await ctx.newPage();
    let seen = null;
    pg.on("request", (r) => { if (!seen && r.url().startsWith("https://login.microsoftonline.com/") && r.url().includes("/authorize")) seen = r.url(); });
    await pg.goto(`${BASE}/login`, { waitUntil: "commit" });
    const button = pg.locator("form button", { hasText: "Microsoft" });
    await button.waitFor({ timeout: 20000 });
    await button.click();
    await pg.waitForRequest((r) => r.url().startsWith("https://login.microsoftonline.com/") && r.url().includes("/authorize"), { timeout: 30000 }).catch(() => {});
    const u = seen ? new URL(seen) : null;
    check(`${W} the button sends the browser to Microsoft`, !!u, u ? u.hostname : "never got there");
    check(`${W} Microsoft is asked to show the account list`, u?.searchParams.get("prompt") === "select_account", `prompt=${u?.searchParams.get("prompt") ?? "(nothing)"}`);
    await ctx.close();
  }
} finally { await b.close(); }
console.log(bad ? `${bad} FAILED` : "ALL PASS");
process.exit(bad ? 1 : 0);
