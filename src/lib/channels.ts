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
    return res.ok;
  } catch {
    return false; // mail service not reachable: the caller tries again later
  }
}

/** Kinds that stay in the app (bell + push) only; everything else may also go by email (spec 7). */
export const APP_ONLY_KINDS = new Set(["task_comment", "task_done", "task_accepted", "task_cancelled", "task_reassigned", "task_request_decided", "mention"]);
