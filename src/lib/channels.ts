import "server-only";

/** Email through Resend (needs RESEND_API_KEY on Vercel). Returns true when sent. */
export async function sendEmail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "iCharge Office Hub <onboarding@resend.dev>", to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`Email not sent (mail service answered ${res.status}): ${(await res.text()).slice(0, 200)}`);
    return res.ok;
  } catch (e) {
    console.error("Email not sent (mail service not reachable):", e); // the caller tries again later
    return false;
  }
}

/** Kinds that stay in the app (bell + push) only; everything else may also go by email (spec 7). */
export const APP_ONLY_KINDS = new Set(["task_comment", "task_done", "task_accepted", "task_cancelled", "task_reassigned", "task_request_decided", "task_due_changed", "mention"]);
