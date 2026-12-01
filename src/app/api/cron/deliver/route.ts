import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPush } from "@/lib/push";
import { APP_ONLY_KINDS, sendEmail } from "@/lib/channels";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Quiet hours from Settings (Leader): only Urgent goes out between the two times (spec 7). */
function inQuietHours(start: string, end: string) {
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const ok = (x: string) => /^\d{2}:\d{2}/.test(x);
  const from = ok(start) ? start.slice(0, 5) : "21:00", to = ok(end) ? end.slice(0, 5) : "07:00";
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to; // the usual case runs past midnight
}
const MAX_EMAIL_TRIES = 5;

/**
 * Called every minute by the database (pg_cron + pg_net) with a shared secret.
 * Sends new notifications as push and email, and invite emails.
 * Notifications never carry restricted data; they link into the app.
 */
export async function POST(request: NextRequest) {
  if (!process.env.CRON_SECRET || request.headers.get("x-cron-secret") !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const db = createAdminClient();
  const base = process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https") ? process.env.NEXT_PUBLIC_SITE_URL : "https://icharge-office-hub.vercel.app";
  const { data: qs } = await db.from("app_settings").select("key, value").in("key", ["quiet_start", "quiet_end"]);
  const setting = (k: string) => String(qs?.find((x) => x.key === k)?.value ?? "");
  const quiet = inQuietHours(setting("quiet_start"), setting("quiet_end"));
  const { data: rows } = await db
    .from("notifications")
    .select("id, profile_id, kind, title, body, url, urgent, created_at, channels, email_tries, profile:profiles!notifications_profile_id_fkey(email, active, notify_email)")
    .is("delivered_at", null)
    .order("created_at")
    .limit(200);

  let sent = 0;
  for (const n of rows ?? []) {
    const p = n.profile as unknown as { email: string; active: boolean; notify_email: boolean } | null;
    const stale = Date.now() - new Date(n.created_at).getTime() > 24 * 3600_000;
    if (!stale && quiet && !n.urgent) continue; // wait for the end of quiet hours
    const channels: string[] = [...((n.channels as string[] | null) ?? [])];
    let retryEmail = false;
    if (!stale && p?.active) {
      const link = `${base}${n.url ?? "/today"}`;
      // Push goes once; a later run of the same alert is only an email retry.
      if (!channels.includes("push") && n.email_tries === 0 && (await sendPush(n.profile_id, { title: n.title, body: n.body ?? "", url: n.url ?? "/today" })) > 0) channels.push("push");
      if (!APP_ONLY_KINDS.has(n.kind) && p.notify_email) {
        const text = `${n.title}\n${n.body ? `${n.body}\n` : ""}\n${link}`;
        if (await sendEmail(p.email, n.title, `${text}\n\n— iCharge Office Hub`)) channels.push("email");
        else retryEmail = !!process.env.RESEND_API_KEY && n.email_tries + 1 < MAX_EMAIL_TRIES;
      }
    }
    // A failed email is tried again on the next runs (up to 5 times) instead of being marked as sent.
    await db.from("notifications").update(retryEmail ? { channels, email_tries: n.email_tries + 1 } : { delivered_at: new Date().toISOString(), channels }).eq("id", n.id);
    sent++;
  }

  // Invite emails: a failed one is tried again every hour for 14 days (for example while the mail domain is not verified yet).
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { data: emails } = await db.from("outbound_emails").select("id, to_email, subject, body, tries").is("sent_at", null).lt("tries", 336)
    .or(`last_try_at.is.null,last_try_at.lt.${hourAgo}`).limit(50);
  for (const e of emails ?? []) {
    const ok = await sendEmail(e.to_email, e.subject, e.body);
    await db.from("outbound_emails").update(ok ? { sent_at: new Date().toISOString(), error: null, tries: e.tries + 1, last_try_at: new Date().toISOString() }
      : { error: process.env.RESEND_API_KEY ? "send failed" : "email not set up yet", tries: e.tries + 1, last_try_at: new Date().toISOString() }).eq("id", e.id);
  }
  return NextResponse.json({ delivered: sent, emails: emails?.length ?? 0 });
}
