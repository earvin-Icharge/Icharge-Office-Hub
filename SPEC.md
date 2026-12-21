# SPEC.md — iCharge Office Hub (Work + HR App)

## 1. Goal
One web app for Quanta Dance Inc. (iCharge Philippines) that:
- Assigns work and projects with **one clear owner and a due date** for every task.
- **Follows up automatically**: reminders, overdue alerts and escalation, so nobody has to chase.
- Logs **problems** (kiosk down, refunds, partner issues) with an owner and response-time targets.
- Keeps **HR records**: employees, attendance with location check, leave and disciplinary records.
- **Links work and HR**: leave blocks task assignment, departing staff must hand over tasks, and performance uses real task data.
- **Shows each person only what their job needs** (access levels, section 3).
- Gives **Business Development a client tracker**: each person's clients, contract end dates with renewal reminders, the agreed profit-sharing percentages and a log of what was discussed (section 4.8).
- Gives **Customer service** one place to follow every customer case from first message to refund, with each person's KPIs against targets (section 4.9).
- **Keeps the two businesses apart**: iCharge (power bank rentals) and iScreen (kiosk screen advertising), with a company view of both (section 4.1).

Users: iCharge employees only (Business Development – iCharge, Business Development – iScreen, Marketing, Business Operations and Administrations, Customer service, Finance, Tech). **Owner decision (10 Dec 2026):** Admin/HR and Operations are one department, "Business Operations and Administrations"; Business Development is two departments, one per business; "BD" is always spelled in whole. Internal use only, for work management and monitoring: no customer or public pages, and the app never contacts customers (no SMS, email or Viber to customers). Works **on the web** (computer) and **as an app on phones**, so staff can time in from the office, from home or in the field.

## 2. Tech stack
- Next.js 16 (App Router) + TypeScript + Tailwind CSS
- Supabase: Postgres, Auth, Storage (private buckets), Row Level Security, Realtime, cron (pg_cron)
- **Web and phone app (one codebase):**
  - **Phase 1, at launch:** one Progressive Web App (PWA). On a computer it opens in the browser. On a phone, staff install it from the browser ("Add to Home Screen" on iPhone, "Install app" on Android): it gets its own icon, opens full screen and can send push notifications. GPS, camera and push all work on iPhone and Android this way (on iPhone, push needs the Home Screen install).
  - **Phone layout** (screens narrower than 700 px): top bar with the logo, page name, bell and a **☰ menu** button that opens the full menu (every page the person may open), My profile and Sign out; bottom menu with My day, Tasks, a big round **Time in** button in the middle, Leave and Issues. The side menu is hidden. Wide tables show as cards on phones (Team, Audit log) or scroll sideways with a hint; fields use 16 px text so iPhone does not zoom; picking several people uses tick boxes.
  - **Updates over the air (OTA):** every release reaches all phones and computers without reinstalling. See 3.6 for the Update button.
  - **Works with weak signal:** a service worker keeps the app shell offline. A time-in or time-out made with no signal is saved on the phone (time, GPS point, selfie) and sent when back online (see 5.2).
  - **Phase 2, optional:** wrap the same code with Capacitor into Android and iPhone apps for staff only (screens and logic still update over the air; only changes to the native shell need a store update): iPhone as an unlisted App Store app or a Custom App through Apple Business Manager; Android through a closed Play Store track. This adds a fake-GPS (mock location) check on Android and more reliable notifications. Costs: Apple Developer Program US$99 a year, Google Play US$25 once.
- Hosting: Vercel (every push to `main` deploys). Vercel functions and the Supabase project both in **Singapore** (`sin1` / `ap-southeast-1`).
- i18n: `next-intl`, English and 简体中文 (`/messages/{en,zh-Hans}.json`); each user picks a language
- Notifications: in-app, phone and computer push (PWA web push), email (Supabase/Resend free tier). No Telegram.
- **Quick sign-in:** fingerprint / Face ID / Windows Hello through passkeys (WebAuthn, free `@simplewebauthn` library), or a 6-digit PIN. See 3.5.
- **Sign-in email (OTP codes):** Supabase Auth email OTP sent through **Resend** (custom SMTP in Supabase). Supabase's built-in email sends only a few emails an hour, so custom SMTP is required before launch. Resend needs the **icharge.com.ph** domain verified (3–4 DNS records added by whoever manages the domain) so codes arrive in the inbox, not spam. **During the build** (domain not verified yet), create the Resend account with **earvin@icharge.com.ph**: Resend's test sender then delivers codes to that address only, which is enough for testing. Domain verification is needed **before launch**, not before step 1a.
- No paid services required. Keep dependencies minimal.
- **Look and feel (iCharge theme):** iCharge lime `#8FD220`, dark green `#16210F` (menu, headings), iScreen violet `#6A4CF0`; buttons and tags in a dark leaf green `#2F6B0A` with white text (owner's requests 21 Dec 2026: version 1.0.30 "for comfort viewing" `#46820F`, then 1.0.31 "more darker"); since 1.0.32 (owner: "not really comfortable in the eyes using light green") no light green on light pages: bars, battery bars and tile edges in `#437822`, pale boxes in a soft grey-green, chart greens from `#A9C393` to `#2A5C08`; since 1.0.33 (owner: "make the logo green darker too") the logo circle and wordmark are a medium dark green `#4F8F1C` in the app, the website, the browser tab and the web app's home-screen icons (drawn by `node scripts/make-icons.mjs`; the Android app's own icon is unchanged until its next APK); the lime stays only on icons and highlights of the dark menu; Poppins for headings, Inter for text. Round lightning-bolt logo + "icharge" wordmark. Mascot images in `/public/mascot/` used for the greeting card, empty states, success messages and the "Charge tip" card in the menu. Menu items have line icons. Progress bars are drawn as batteries. Match the clickable preview: https://claude.ai/artifact/HQRaqAa9dAhZewqMJyz6RQ

## 3. Users and access levels

### 3.1 The five access groups
| Group | Who | In one line |
|---|---|---|
| **Leader** | CEO and the Special Assistant to the CEO | Sees and controls everything |
| **Manager** | Department heads | Runs their own team: work, approvals, attendance status |
| **HR** | HR officer(s) | Handles all employee records, attendance, leave and cases |
| **Finance** | Finance / payroll staff | Reads what payroll and money issues need; edits no HR data |
| **Staff** | Everyone else | Own work and own records |

Everyone is also an employee, so every group also gets the Staff basics for their own tasks, attendance, leave and HR file.

"Leader" in this spec means **every account with Leader level** (the CEO and the Special Assistant). Escalations and alerts that go "to the Leader" reach both.

**Department heads named in this spec:** the **Business Development head**, the **CS lead** and the **Ops head** are the Managers who head a Business Development department (there are two: iCharge and iScreen, each with its own Head), the Customer service department and the Business Operations and Administrations department (`departments.head_id`). "Ops" in this spec means the Business Operations and Administrations department. They are not separate access groups: they are Managers with the extra rights this spec gives them for their own area.

### 3.2 How access is stored
- Each account has one **level**: `leader`, `manager` or `staff`.
- Plus two optional switches: **HR access** and **Finance access**.
- Examples: HR head = Manager + HR access. Payroll clerk = Staff + Finance access. Finance head = Manager + Finance access.
- A Manager's **team** = everyone in the departments they head (`departments.head_id`) plus anyone whose `supervisor_id` is them.

### 3.3 Access table
✓ = full, — = no access. "Own" = the person's own records only.

| Area | Leader | Manager | HR | Finance | Staff |
|---|---|---|---|---|---|
| Own tasks, attendance, leave, own HR file | ✓ | ✓ | ✓ | ✓ | ✓ (HR file read only) |
| See tasks and projects | All | Own team + projects they belong to | Own + projects they belong to | Own + projects they belong to | Own + projects they belong to |
| Assign tasks | Anyone | Own team; anyone else as a request the other head must accept | Self + project members | Self + project members | Self + project members |
| Team workload page | All departments | Own team | — | — | — |
| Meetings | All | Meetings they attend or create | Meetings they attend or create | Meetings they attend or create | Meetings they attend |
| Issue log | All | Issue types owned by their department | Issue types assigned to HR | Refund, unpaid power bank and venue payout issues (incl. amounts) | Report any; see ones they reported or own |
| Client tracker (contracts, profit-sharing %, discussion log) | All | Business Development head: the clients of their own Business Development department (iCharge or iScreen), without the Business Development person's commission; other Managers: — | — | All clients, read only (for payouts), without the Business Development person's commission | Business Development staff: own clients only, incl. own commission; other staff: — |
| Customer service cases and KPIs | All | CS lead: the CS team's cases and KPIs; other Managers: cases handed to their department | — | Refund requests: view, approve, mark paid | CS staff: own cases and own KPIs; Ops staff: kiosk cases handed to them |
| Employee directory (name, position, department, work email, work phone) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Employment details (status, start date, shift, supervisor) | All | Own team | All (edit) | All (view) | Own |
| Address, emergency contact, documents, private HR notes | ✓ | — | ✓ (edit) | — | Own address and contact only; never private notes |
| Government ID numbers (SSS, PhilHealth, Pag-IBIG, TIN) | ✓ | — | ✓ (edit) | View only, for payroll | Own |
| Attendance times (time-ins made in the app) | All | Own team | All (edit, with reason) | All (view and export) | Own |
| GPS points and selfies | ✓ | Status only: "Location verified" or "3.4 km away" | ✓ | — | Own |
| Leave | All; approves Managers' and HR's leave | Approves own team | All; edits balances | Views balances and approved leave | Files own |
| Disciplinary cases | All; records decision | Files an incident report for own team; sees case status only | Handles cases | — | Own cases: acknowledge and respond |
| Performance snapshot and reviews | All | Own team; writes the review | All; HR sign-off | — | Own |
| Dashboard | Whole company. **Only Leaders see the Dashboard (owner's strict rule, 10 Dec 2026)** | — | — | — | — |
| Excel exports | All | Own team's tasks and attendance | HR data | Attendance and leave for payroll; finance issues | Own data |
| Accounts and access | Approves every access request, invite and access change | — | Proposes access (level, department) for requests and invites; deactivates Staff and Manager accounts | — | — |
| Settings | All, incl. App updates (3.6) | CS lead: CS KPI targets (with the Leader), quick replies, CS working hours. Ops head: field sites list (with HR). Other Managers: — | HR settings: leave types, holidays, field sites, checklists, location radius, retention; each person's working hours on the employee page (5.2) | — | Own language and notifications |
| Audit log | View all | — | View HR changes | — | — |
| Trash | Restore or delete permanently | — | — | — | — |

### 3.4 Access rules
- **HR proposes, the Leader approves:** every new account, invite and access change (level, HR access, Finance access) takes effect only after a Leader-level user approves it. HR can propose any level; the Leader can also propose and approve in one step.
- **Removing access is immediate:** HR or the Leader can deactivate a Staff or Manager account without waiting for approval (safety first); only the Leader can deactivate a Leader-level account.
- **Nobody can change their own access** or approve their own access request or proposal.
- **Conflict of interest:** an HR user's own leave, leave balance, attendance corrections and disciplinary cases are handled by the Leader, not by HR. A Finance user cannot approve their own refund or payout issues.
- **Approvals when someone is away:** if a Manager is on approved leave, their approvals go to their `backup_approver_id`, or to the Leader if none is set. Managers' and HR users' leave is approved by the Leader. The Special Assistant's leave is approved by the CEO. The CEO's own leave is recorded without approval.
- **Finance reads, never edits** HR records or attendance.
- **Sensitive views are logged:** every time someone opens government IDs, documents, private HR notes, GPS points or selfies, the audit log records who, whose record and when.
- **Changes take effect immediately:** a removed access stops working on the person's next page load; every access change is in the audit log.
- **Deactivated accounts** can't sign in; their records stay for HR (see 5.5).
- One user account = one employee record.

### 3.5 Sign-in and access requests
**Company email only**
- Only email addresses ending in **@icharge.com.ph** can sign in or request access. Any other address (Gmail, Yahoo, etc.) is refused with "Use your iCharge work email."
- The domain check runs on the server (Supabase Auth hook before a user is created), not only on the screen.
- Allowed domains are a list in Settings (Leader only), so a second company domain can be added later.

**One-time code (OTP) to the email, no passwords**
- Sign-in: type the work email → the app emails a **6-digit code** → type the code → signed in.
- The code works once and expires after **10 minutes**. After **5 wrong codes** the email is locked for **15 minutes**. A new code can be requested after 60 seconds.
- Receiving the code proves the person controls an iCharge mailbox.
- Staying signed in: **90 days** on the same phone or computer (setting), then a new code is needed. Signing out, deactivation or an access change ends the session. (Owner decision 1 Dec 2026: 90 days, was 30.)
- The code email is in English and 简体中文, from the Office Hub sender address, and contains only the code and its expiry time.

**Access requests (first sign-in)**
1. A new employee signs in with their work email and code.
2. They fill in a short form: full name, department, position, supervisor, mobile number.
3. This creates an **access request**. Until it is approved they see only a "Waiting for approval" page.
4. HR gets a notification, checks the person, and **proposes** the level (Staff, Manager or Leader) and the HR and Finance switches, or declines with a reason.
5. The Leader gets a notification and **approves** the proposal (or changes it, or sends it back to HR with a reason).
6. The employee gets an email "Your access is ready" and the employee record is created from the form.
- The Leader can also handle a request directly (propose and approve in one step).
- Requests not handled within 2 working days remind HR (no proposal yet) or the Leader (proposal waiting).
- HR can also **invite** someone in advance (email, level, department). The invite is sent only after the Leader approves it; the invited person then signs in with a code and gets access without waiting.
- Every request, approval, decline and invite is in the audit log.
- An approved or deactivated account, and any access change, ends that person's current session; they sign in again with a code.

**Quick sign-in: fingerprint or PIN**
- After the first sign-in with an email code, the app offers **"Set up quick sign-in"** on that phone or computer: fingerprint / Face ID / Windows Hello (passkey), or a **6-digit PIN**. Skippable; set up later in My profile.
- With quick sign-in set up, the app asks for the fingerprint or PIN when it is opened after being closed for more than **12 hours** (setting), instead of an email code.
- An email code is still needed: on a new phone or computer, every **90 days** per device (setting), after **5 wrong PINs**, after an access change, and after a PIN reset.
- The fingerprint never leaves the phone: the app only receives the device's yes/no (passkey). The PIN is stored only as a hash, per device.
- Each person sees and removes their own devices in My profile; HR and the Leader can remove all devices of a person (e.g., lost phone).
- PIN rules: 6 digits, not all the same digit, not 123456 or 654321.

### 3.6 App updates (OTA)
- **Everyone gets updates over the air:** a new version goes live when the builder pushes it to `main` (Vercel). No reinstall, no app store.
- **Update button for staff:** when a new version is ready, a banner shows **"New version ready · Update now"**. One tap saves any unsent time-in or form, reloads the app and shows **"What's new"** (2–5 lines, English and 简体中文). The box shows once for each version on each device, until "Got it" is tapped; an update with the same version number shows nothing, so every publish that changes what people see gets a new version number and its own What's new.
- **Never interrupts:** the banner waits while someone is in the middle of a time-in, selfie or form; nothing is lost.
- **Settings › App updates (Leader only):**
  - Current version, release date and "What's new" text (written by the builder with each release).
  - **"Ask everyone to update now"** button: sets the minimum version; older apps must update before they continue.
  - List of people still on an older version (name, device, last seen), with a **Remind** button.
- **Safe releases:** every change is first tested on a private Vercel test link; it goes live only when merged to `main`. If a release has a problem, the previous version is restored with Vercel's one-click Instant Rollback.
- Phase 2 store apps: screens and logic update the same way; only native shell changes need a store update.

## 4. Work module

### 4.1 Business lines: iCharge and iScreen
- Two business lines, plus Company for shared work:
  | Business | What | Color | Icon |
  |---|---|---|---|
  | **iCharge** | Power bank rentals | Lime `#8FD220` | Lightning bolt |
  | **iScreen** | Advertising on kiosk screens | Violet `#6A4CF0` | Screen |
  | **Company** | Shared work: HR, office, company-wide projects | Grey | none |
- **Business is on the work, not the person.** Departments (Marketing, Ops, Finance, Tech) work for both businesses. Business Development has one department per business (10 Dec 2026); a client's business is still chosen on the client.
- Every project, task, issue type and issue has a `business` field. A task keeps the business chosen for it, also inside a project (owner's report and answer "Task choice wins", 17 Dec 2026, version 1.0.25): on the New task form a chosen project fills the Business box with the project's business, the person can change it, and a line under the box says where the task will be filed; with no business chosen, the task takes its project's business. The one who gave the task, or a Leader, can change its business under "Edit task", and the task history keeps the old and the new business. The project keeps its own business, so an iScreen task can sit in an iCharge project. Before 1.0.25 a task inside a project always took the project's business and the choice on the form was dropped without a word. Rules confirmed by the owner on 17 Dec 2026 ("Choices are ok"): choosing another project on the form fills the Business box again; "No project" leaves the choice as it is; nobody gets a notice when a task's business is changed. An issue takes its issue type's business. Meeting action items carry their own business.
- **Business switch** (All business / iCharge / iScreen) on My day, Projects, Issues and the Dashboard. The choice is remembered for each user (`profiles.default_business`) and carries over between pages.
- Every task, project, issue and action item shows a business pill with the **icon and the name**, never color alone.
- Counts (tiles, tab counts, department table) follow the switch. Attendance and HR pages stay company-wide.
- Reports and Excel exports have a business filter.
- **Dashboard business panels** (Leaders only):
  - **Width (owner's request, 14 Dec 2026, version 1.0.17):** with "All business" the two panels sit side by side on a computer screen. With iCharge or iScreen chosen, that business's panel takes the whole width of the page: on a computer screen the iCharge story, tiles and repeat-customer rate are in the left half and the things to do in the right half; the iScreen slot meter is in the left half and its tiles in the right half. On a phone there is one column in both cases, same parts, same order. The cards under the panels are unchanged.
  - **iCharge:** a year and month filter, the story of the period in a few sentences with a verdict (growing, steady, slowing), the three most important things to do, then five tiles (kiosk locations, rentals a day, rental sales a day, kiosks with rentals, open kiosk and rental issues), the repeat-customer rate (battery meter) and a link to the Rentals page (section 8). Since version 1.0.12; before, it was tiles only.
  - **iScreen:** ad slots sold per 200-second loop (20 slots), proposals waiting, ad sales this month, open ad issues, a 20-box slot meter.
  - **Rental figures come from the back office's rental order file (owner's request, 10 Dec 2026, version 1.0.11).** A Leader uploads the Excel file (one line per order) on the figures page; the file is read in the browser and sent in parts, so its size does not matter. An order already in the app is brought up to date (never counted twice), and an older file never reopens a finished order. Since version 1.0.29 (owner's answer of 21 Dec 2026, "Remove automatically") a file also removes the orders it no longer lists between its own first and last order; orders outside that span are never touched. Nothing is removed, and the upload box says why, when a line of the file was not saved, when not every line arrived, when the app already has newer orders than the file (only the newest file removes), or when more than 50 would go at once (that looks like a filtered or cut file). The box lists the removed orders (day, state, paid amount); each one is kept as it stood in `rental_orders_removed`. These four safety rules and the limit of 50 were confirmed by the owner on 21 Dec 2026 ("Choices are ok"). Rentals a day, sales a day, repeat customers, kiosks with rentals and orders waiting for payment are worked out from the orders, for the latest month in them or for any month or whole year the Leader picks (version 1.0.12). Before 1.0.11 these were typed by hand, and the upload box took only a small hand-made list.
  - Kiosk locations and the three iScreen figures are still typed by a Leader each month (`business_metrics` table; Leaders only since 10 Dec 2026, before: Finance or Ops). There is no live connection to the Besitter back office: an automatic daily fetch of the orders needs a data link (API) from Besitter or Juugo and is not built (asked for by the owner on 10 Dec 2026; until then the story warns when the orders are 3 or more days old).

### 4.2 Tasks
Fields: title, description, owner (exactly one), assigned by, watchers, project (optional), due date and time, priority (Low / Normal / High / Urgent), status, checklist items, attachments, comments with @mentions.
File versions (owner's choice, 14 Dec 2026, version 1.0.19; the rules below were confirmed by the owner the same day; the same on tasks, projects, issues, a client's contract files and disciplinary records): each file has an "Upload new version" button. The new copy takes the file's place, so the list shows one current file instead of copies side by side; the line shows "Version N", the date, the size and who uploaded it. Older versions are kept in a fold under the file ("N older versions") and can still be opened by everyone who can see the record. Whoever may add a file to the record may upload a new version. A version that was already replaced cannot be replaced again: the second person is told to reload. Limit 20 MB, as for any upload. Since version 1.0.20 an ordinary "Upload file" is listed only when the file really arrived in storage; if it did not, the person sees "The upload did not finish. Please try again." and nothing is listed.

Task files on the project (owner's request, 17 Dec 2026, version 1.0.27: "Uploaded items in the tasks should automatically reflect in its project umbrella and no need to reupload. As much as possible upload in task rather than project so that when leaders check its specific to the task. Suggest to employees when uploading a document in project to upload in task if any."): the Files card of a project shows two parts. "Uploaded on this project": the files uploaded on the project itself, with "Upload file" and "Upload new version" as before. "From this project's tasks": every file uploaded on one of the project's tasks, filed under its task (T-number and title, a link to the task's Files card), current version first with the older versions in the fold. A task's file is uploaded once, on the task; nothing is copied or stored twice (reader `project_task_files`). When the project has tasks, a hint under the project's "Upload file" suggests uploading on the task instead and offers the project's tasks to jump to (tasks still open first). Choices confirmed by the owner on 17 Dec 2026 ("Choices are ok"): a person sees a task's files on the project only if that person can see the task (the same rule as on the Tasks page); "Upload new version" for a task's file is done on the task, not on the project page; files of tasks in the Trash are not listed, files of finished tasks are; uploading on the project itself stays possible (the hint only suggests); no notice is sent when a task's file appears on the project.

A save is sent once (owner's report, 17 Dec 2026, version 1.0.28: one internal note on a customer service case was saved three times on a slow connection, "remove the duplicate maybe due the internet thats why it was sent many times"): every form that saves something takes no second press while its save is on its way and dims its buttons meanwhile (`src/components/SaveForm.tsx`; forms that only open a file or a map, the Microsoft sign-in button and search or filter forms stay as they are). A message on a customer service case also carries a one-time key, and the database saves a message with the same key once (`add_case_message`, column `client_key`), so a form that arrives twice adds one line to the trail. After a message is saved the message box of the case is empty again. The two extra copies of the reported note were removed from the trail; one copy stays. Choices confirmed by the owner on 17 Dec 2026 ("Choices are ok"): the first copy of the note was kept; buttons dim while saving, with no extra "Saving…" text; the one-time key is on customer service messages only (that trail cannot be edited), other forms rely on the press block; forms that only open a file or a map, the Microsoft sign-in button and search or filter forms stay as they were.
Statuses: To do → In progress → Waiting → Done (or Cancelled).
Rules:
- A task cannot be saved without an owner and a due date.
- **Words on screen** (a teammate's request passed on by the owner, owner's answer "Assigned by / Assigned to", 16 Dec 2026, version 1.0.24): a task shows **Assigned by** (who gave it) and **Assigned to** (who does it; this is the "owner" of this spec). The word "Owner" is no longer used on tasks, in the app's texts and in its notices, because it read as if giving a task to someone took it away from the one who gave it. Nothing changed in what is saved: both people were always kept.
- **Team head on a task** (same request, owner's answer "Both names", version 1.0.24): every task page has the line **Team head**: the team head of the person the task is assigned to (their supervisor first, then the head of their department; never the person themself; "Not set (a Leader accepts requests)" when there is none). The "Assigned by me" lists show the team head on each line, and "Not acknowledged yet" until the person acknowledges the task. A request that waits for the team head names the team head, or says that a Leader must accept it. A switched-off account is no team head: when a team has no active team head, the Leaders accept the request and get its notice, its reminder and the nudge (before 1.0.24 such a request waited with nobody told). Rules confirmed by the owner on 16 Dec 2026 ("the rules you chose are ok"): the team head line is on every task (own tasks too) and visible to everyone who can open the task; the "Not acknowledged yet" note on the lines of "Assigned by me"; the "Reassign" label under "Edit task" keeps its name; the new-task form does not show the team head.
- Who can assign to whom follows the access table (section 3.3).
- **Waiting** requires "waiting on whom/what".
- **Done** requires a short completion note (photo/file optional).
- If "needs checking and approval" is ticked, the finished task waits until it is **Approved** or **Reopened (with reason)**. Who approves (owner's answer "Any Leader", 16 Dec 2026, version 1.0.22): a task given to someone else is approved by the one who gave it (a Leader may too); a task a person made for themselves is approved by **any Leader**, and all Leaders get the notice. Nobody approves their own work. Before 1.0.22 the one who made the task always approved, so an employee's own ticked task had only the employee as approver and Leaders could not tell it from a normal task. Every task shows which kind it is: the tag "For Leader approval" or "For approval by [name]" on task lists, on the task's page and on the Leader's My day; a task without the tick has no tag and its page says "Approval: Not needed (normal task)". A finished task that waits for approval stays on the Tasks lists until it is approved. Rules confirmed by the owner on 16 Dec 2026 ("the rules for 1.0.21 and 1.0.22 are ok too"): a Leader's own ticked task is approved by another Leader; the words "Accept / Accepted / review" became "Approve / Approved / approval" everywhere; the reminder and the morning digest about waiting approvals go to the same people.
- Recurring tasks: daily, weekly or monthly (e.g., "Monday back-office export").
- Every change is kept in the task history (who, what, when).
- **The owner can change the due date** (the team's request, owner's answer "Owner changes it freely", 14 Dec 2026, version 1.0.21): on the task's page the person doing the task has "Change due date"; the new date is saved at once, the one who assigned the task gets a notice (who moved it, from which date to which date; in the app and as a push notice, not by email), and the task history keeps the old and the new date. Rules confirmed by the owner on 16 Dec 2026 ("the rules for 1.0.21 and 1.0.22 are ok too"): only on an open task that was accepted (not Done, Cancelled or still waiting to be accepted); no reason is asked; any date can be picked, as under "Edit task"; saving the same date again tells nobody; the leave warning shows when the owner is on leave on the new date. The assigner and Leaders keep changing the date under "Edit task". The owner still cannot change the rest of the task (title, owner, priority).

### 4.3 Delegation and follow-up
- New task → owner must tap **Acknowledge** within 4 working hours (setting).
- Reminders: 1 day before due, 9:00 am on the due date, then daily while overdue.
- Not acknowledged after 1 working day, or overdue 2 working days → notify the owner's Manager.
- Overdue 5 working days → notify the Leader.
- Assigner can set a **follow-up date** → reminder to the assigner.
- Reassigning keeps the full history and notifies both people.

### 4.4 Projects
Fields: name, department(s), owner, members, start and due dates, status (Planning / Active / On hold / Done), priority, description, milestones, attachments.
- **Client project or normal project** (owner's request and answers, 16 Dec 2026, version 1.0.23): every project has a kind. A **client project** brings in money and belongs to iCharge or iScreen; a **normal project** is any other. The kind is chosen when the project is made and can be changed under "Edit project"; the board shows the tag "Client project". Projects made before 1.0.23 are normal projects until somebody changes them.
- **Done-deal step**: a client project cannot simply be moved to Done. "Finish project" (also reached by choosing Done) asks: is it a done deal? **Done deal**: the person fills in the client (name, type, contact person, phone, Kiosks, deal amount in pesos, contract start and end) and the client goes to the Clients page (section 4.8) as **Active**, with a contract holding the dates and the amount; the client's business and account owner are the project's. An existing client of the same business can be chosen instead: it is updated and gets one more contract. The account owner gets a notice when somebody else finished the project. **No deal**: a reason is typed; the project is Done with the tag "No deal" and nothing goes to Clients. The project page shows the result (and the reason, or a link to the client for people who may open it); the deal amount shows on the client page only. Rules confirmed by the owner on 16 Dec 2026 ("the rules you chose are ok"): the owner, their Manager or a Leader finishes a project; required are client name, type, contact person and both contract dates; phone, deal amount and Kiosks may stay empty; the client's name starts as the project's name and can be changed; a second new client with the same name is refused; reopening a finished client project keeps the old answer until the step is answered again.
Views: Kanban board by status, list, calendar. Progress = done tasks ÷ all tasks.

### 4.5 My day and team views
- **My day**: Today, This week, Overdue, Waiting on others, Assigned by me.
- **Tasks page** (owner's request and plan approved by him, 17 Dec 2026, version 1.0.26: "it looks very messy and hard to look for task. Add a filter."). Tabs as before: My tasks, Assigned by me, My team (not for staff), All (Leaders), Done; the business switch; "+ New task". **Layout**: on a computer (from 1280 px wide) a table with fixed columns: Task (title, T-number, business tag; under it one small line with the approval tag, the team head and "Not acknowledged yet", and the "Waiting on" note), Assigned to (on "My tasks": Assigned by), Project, Due (date, time under it; the year when it is not this year; red when late), Priority, Status. On smaller screens one tidy card per task with the same facts in the same order (from 700 px: due date, priority and status on the right). **Groups** by due date with a count each, when the list is in due-date order: Overdue, Today, This week (to Sunday night, Manila time), Later, and last "Waiting for approval" (finished tasks that wait for approval). **Filters** (kept in the page address, so a filtered list can be reopened): Assigned to (on "My tasks": Assigned by; only people who have a task on that tab), Project (or "No project"), Status (To do, In progress, Waiting, Finished and waiting for approval; on Done: Done, Cancelled), Priority, Due (Overdue, Today, This week, Next week), Sort by (Due date, Priority, Newest first; "Priority" lists the highest first), "Apply" and "Clear filters"; on a phone the boxes sit behind a "Filters" button. **Search** looks in the title, the T-number and the project's name. A count line says "12 of 34 tasks"; the list draws at most 200 tasks and says so when there are more. Who may see which task is unchanged. Choices confirmed by the owner on 17 Dec 2026 ("Choices are ok"): finished tasks that wait for approval form the last group; choosing another tab clears the filters; the filters apply when "Apply" is pressed (not at each choice); no "No due date" group, because every task has a due date.
- **My day for Leaders** (owner's request, 11 Dec 2026, version 1.0.13: "a Leader's main job is to follow up on existing projects and tasks"). A Leader's My day is the follow-up page for everybody's work; Managers and staff keep the My day above. From the top: **the team today** in a few sentences with a verdict (follow up now, keep an eye on, all on track) and the business switch; five tiles (to follow up, overdue, no update, waiting on someone, finished this week); **Needs follow-up**, most urgent first, eight open and the rest one tap away, with a choice by reason; **Projects** (every project that is planning, active or on hold; since version 1.0.18, owner's request of 14 Dec 2026 ("big and messy… make it small and show only the title, file the projects according to employee"): one short line per project, its title and a small status tag, filed under each project owner, owners with a late or at-risk project first; progress, due date and last movement are on the project's own page); **People** (each active person: open, overdue, no update, done this week, last update; those who need attention first); **Latest updates** (new tasks, started, waiting, finished with the completion note, reopened, cancelled, due date moved, passed on, comments, since the working day before today); and, closed until opened, the Leader's own tasks. The database refuses the page's numbers to anyone who is not a Leader.
  - **A task needs follow-up when** it is overdue; or its owner has made no update for **3 working days** (owner decision; an update is a change or a comment by the owner on that task, counted from the day the task was made or handed to them; working days and hours follow Settings and the holidays); or it is waiting on someone; or it is not yet accepted (the assignment still waits for the team head, or the owner has not acknowledged it after one working day); or it is finished and waiting for review.
  - **Nudge** (owner decision): one tap sends a notification asking for an update ("Update please: …", with a link to the task). It goes to the owner; for an assignment that waits for the team head, to that head; for finished work that waits for review, to the person who reviews. One nudge a day per task and Leader: the task then reads "Asked today". A nudge does not count as an update, and it is never sent by itself.
  - **Project health:** past its due date = late (red); overdue tasks, or open tasks and nothing moved for 3 working days = at risk (amber); otherwise on track (green); no tasks yet and on hold are shown in grey.
- **Team workload** (Managers for their team, Leader for all): open and overdue tasks per person, who is on leave today, and each person's time-in or "At work" (5.2).
- **Calendar**: tasks, project milestones, approved leave, holidays (each person sees what their access allows). Switch **"Colour tasks by status"** (owner's request, 16 Dec 2026, version 1.0.23): on, each task shows as New (not started), Ongoing (in progress or waiting), Overdue (past its due date and not done) or Done, each in its own colour with a key above the month, and finished tasks show too (on their due date); off, the Calendar is as before (open tasks only, one colour). The switch is remembered on the device. The four colours were checked so that people who cannot tell red from green can still tell them apart; a done task also has a tick and an overdue one an exclamation mark. These rules (what counts as Ongoing and Overdue, done tasks on their due date, the switch kept per device, the colours) were confirmed by the owner on 16 Dec 2026.

### 4.6 Meetings and action items
- Create a meeting: date, attendees, agenda, notes.
- Add action items in the meeting → each becomes a task with owner and due date.
- One click sends the meeting notes and action list to attendees (in-app, push and email).

### 4.7 Issue log (problem handling)
Issue types (editable in Settings by the Leader), each with an owning department, a default owner, a backup, a response target and a fix target:
| Type | Default team | Respond within | Fix within |
|---|---|---|---|
| Kiosk offline, empty or screen down | Ops | 1 hour | 24 hours |
| Customer charged / deposit not refunded | Ops + Finance | 1 hour | 3 days |
| Unpaid or unreturned power bank | Finance + Ops | 1 day | 7 days |
| Venue partner issue | Business Development + Finance | 4 hours | 3 days |
| App or payment error | Tech + Ops | 1 hour | 2 days |
| iScreen ad issue (iScreen) | Marketing + Ops | 4 hours | 1 day |
| Advertiser request: proof of play, schedule change (iScreen) | Marketing | 4 hours | 2 days |
All other types above are iCharge.
Fields: type, title, source (hotline, email, Viber, social media, partner, staff), location/kiosk ID (text), severity, owner, amount (₱, optional; visible to Leader, Finance and the owning department), notes, attachments, linked tasks.
Statuses: New → Acknowledged → In progress → Resolved → Closed.
- Anyone can report an issue. Who can see it afterwards follows the access table.
- Timers turn amber at 75% of the target and red when missed; red notifies backup, Manager, then the Leader.
- Weekly report: issues by type and location, repeat problems (same location 3+ times in 30 days).

### 4.8 Client tracker (Business Development)
For Business Development to keep track of their own clients: iCharge venue partners (malls, hospitals, resorts, SMEs) and iScreen advertisers.

**Who owns a client**
- Each client has one owner: the Business Development person who first registered it (same rule as the Business Development commission plan).
- Only the Business Development head can change the owner. The change is logged.

**Client record**
- Name, type (Mall / Hospital / Resort / SME / Transport / Advertiser / Other), business (iCharge or iScreen), owner, contact person and number, kiosks (count and kiosk IDs), linked issues and tasks.
- Status: Prospect → Proposal sent → Negotiating → Waiting for signature → Active → Renewal talks → Renewed or Ended.
- Contract: start date, end date, deal amount in pesos (version 1.0.23; may stay empty, shown as "—"), auto-renew (yes/no), notice period, signed contract file (private bucket), special terms (e.g., "pull-out after 3 months with zero usage", "voucher is a ceiling, not a commitment").

**Profit sharing (the agreed terms)**
- **iCharge venues:** the venue's share in % and its basis (gross rental sales or gross operating profit) and payout timing.
- **iScreen advertisers:** what the client pays (₱ per kiosk per month or package) and the term.
- **Business Development person's profit share:** filled in from the Business Development commission plan: 2% for small accounts (1–9 kiosks), 5% for 10+ kiosks, 10% for key or multi-branch accounts, of gross operating profit, paid while the kiosks stay online. iScreen ad commission: [X]% of the first 3 months of the ad contract (Finance to confirm). A different rate needs a Leader's approval. **Who sees it:** the Business Development person's commission is visible only to that Business Development person (own clients) and Leaders — not the Business Development head, Finance or other staff. **Owner decision (1 Dec 2026):** only a Leader marks a client as a key or multi-branch account; a Business Development share is saved without approval only at the plan rate, in percent, on the plan's basis.
- **History is never lost:** every change to a percentage keeps the old value, the new value, the date, who changed it and why.

**What was discussed**
- A dated log per client: who, what was said, and an optional tag for the percentage talk ("They asked", "We offered", "Agreed", "Changed").
- Notes can be added at any time but not deleted, and they can be edited only within 24 hours.

**Reminders and alerts**
- 90 days before the end date: a renewal task is created for the owner ("Start the renewal talk with [client]").
- Reminders again at 60 and 30 days. At 30 days the Business Development head of the owner's department is also alerted.
- End date passed with no renewal: flagged red to the owner, the Business Development head and the Leader.
- **Zero usage:** from the kiosk usage per month, a client whose kiosks had zero rentals for 3 months gets an alert pointing to the pull-out clause. Since version 1.0.12 the usage (rentals and paid amount per kiosk and month) is filled from the rental orders by itself at every upload; the small usage upload on Clients > Kiosk usage stays for months that have no orders. A client's kiosks are picked from the kiosks known from the orders (search by name or serial number); a kiosk that is not in the orders can still be typed.
- Countdown colors: green over 90 days, amber 31–90 days, red 30 days or less.

**Screens**
- Clients page: My clients / My team (Business Development head) switch, business switch, tiles (clients, renewals in 90 days, not signed yet, zero-usage alerts), renewal reminder banner, client list, client detail with the two percentages side by side, contract, special terms and the discussion log.
- Finance gets a monthly payout export: per client, the venue share due. The Business Development share due per Business Development person is in the Leader's export only. **Owner decision (1 Dec 2026):** a month is paid at the rate in force on the last day of that month, not today's rate.


### 4.9 Customer service: cases and KPIs
For each Customer service (CS) person to follow every customer transaction they handle, and to see their own KPIs.

**Case record**
- Case ID, channel (Hotline / Viber / Facebook / App / Email / Walk-in), customer name and mobile, order number, kiosk or location, amount (₱), business (iCharge by default; iScreen for screen or ad complaints), owner, linked issue.
- Case types: Charged but no power bank released · Deposit refund not received · Power bank not returned · App or payment error · Kiosk problem · Question · Complaint · Other. Each type has a reply target and a fix target (same as the matching issue types in 4.7, e.g., refund cases: fix within 3 days; unreturned power bank: 7 days).
- Status: Open → Waiting on customer / Waiting on Finance / Sent to Business Operations and Administrations → Solved (→ Reopened within 7 days if the customer comes back).

**Transaction trail**
- Every customer message, CS reply, action, handoff and system notice is saved on the case with the time. Entries can't be deleted.
- **Quick replies** (set by the CS lead) in English and Filipino; using one logs it on the trail.
- **Ask Finance to refund:** creates a refund request (amount, order number, payment method). Finance approves and marks it paid with the reference number; the case updates. Office Hub never contacts the customer (that is a separate process).
- **Send kiosk problem to Business Operations and Administrations** (the button, the status and the case history show the department's full name as it is set in Settings, never "Ops"; owner decision 10 Dec 2026): creates or links an issue in the issue log (4.7). Three or more cases at the same kiosk within 30 days create a repeat-problem alert.
- **Mark solved:** closes the case. The customer's 1–5 rating, collected in the separate customer process, is entered by CS.

**KPIs (per person and for the team, per month)**
| KPI | How it is counted | Default target |
|---|---|---|
| Reply within 15 min | % of cases with a first reply within 15 working minutes (email: 4 working hours) | 90% or more |
| Solved within target | % of cases solved within their type's fix target | 90% or more |
| Average time to solve | Working hours from case created to solved | 8 h or less |
| Customer rating | Average of the 1–5 ratings after solving | 4.5 or more |
| Reopened cases | % of solved cases reopened within 7 days | 5% or less |
| Cases handled | Count of cases solved | No target |
- Fair counting: the clock stops while a case is "Waiting on customer", and messages that arrive outside CS working hours (setting) count from the next working start.
- Each KPI shows its value, its target and a battery bar: green on target, amber close (within 10%), red below.
- Targets are set in Settings by the Leader and the CS lead.
- CS KPIs flow into the person's performance snapshot (5.6). The CS lead also reviews 5 random cases per person per month (1–5 quality score).

**Screens**
- Customer service page: My cases / CS team switch (CS lead), KPI panel with a 7-day case chart, case list with tabs (Needs my reply / Waiting / Solved / All) and reply or fix timers; since version 1.0.18 (owner's request and answers, 14 Dec 2026) the list is a table on wide computer screens (1180 px and up: Customer UID, Case, Status, Due date, Last update, Notes, and Owner in the team view) and cards on smaller screens, with a filter bar on top (search, case type, owner in the team view, "Overdue only"); the search takes a customer UID, a case number, an order number or a Kiosk ID, also finds a UID typed in the customer name box, and looks in every case, solved ones too, unless a tab is chosen; the due date is the start of the case plus the time of its case type, and the list marks a case "Overdue" when it is open past that time and "Done" when it is solved (nobody picks a priority; the statuses stay as they are); case detail with the customer and transaction box, transaction trail, quick replies and actions.

**Version 1 limits**
- Cases are created by CS (hotline, walk-in, Viber, Facebook copied in). Emails sent to the CS address can create cases automatically if the email service allows it.
- Order details are typed in from the Besitter back office. An automatic order lookup needs a Besitter connection (phase 2; ask Besitter or Juugo whether an API is available).

**Privacy**
- Customer names and mobile numbers are shown in full only to the case owner, the CS lead and the Leader; others see them masked.
- Customer details are anonymized after 2 years (setting).

## 5. HR module

### 5.1 Employee records (201 file)
Fields: employee ID, name, position, department, supervisor, employment status (Probationary / Regular / Contractual / Project-based / Resigned), start date, regularization date, end date, work setup (Office / WFH / Hybrid), own working hours (start, end, working days; information only, 5.2), contact details, emergency contact.
- **Restricted fields** (address, government IDs, documents, private HR notes) follow the access table: Leader and HR full; Finance views government ID numbers only; Managers none.
- Reminder to HR and the Manager 30 days before a probationary period ends (default 6 months, setting).
- Documents stored in a private bucket; opened only through short-lived signed links.

### 5.2 Attendance and location check
- Time in / time out from the app, marked **Office**, **WFH** or **Field**.
- **Field work** (kiosk visits, venue meetings, client sites):
  - The employee picks where they are working: a site from the **field sites list** (kiosks and venues), the site of a task due today, or **Other** with a reason.
  - The GPS point is compared with that site's pin (default 200 m). Within range → "Location verified". Out of range → saved and flagged for HR, as for WFH.
  - **Other** is always flagged for HR review with the reason.
- **Order at time-in:** step 1 location check, step 2 live selfie. Time-in is saved only after both.
- **Location check at time-in and time-out:** the app reads the phone's GPS once and compares it with the employee's registered location.
  - Office → the office pin. WFH → the employee's registered home pin (set by HR in the employee record).
  - Within the allowed radius (default 200 m, setting) → "Location verified".
  - Outside the radius → time-in is still saved but **flagged for HR review**, with the distance shown. The employee can add a reason (e.g., "working from client site").
  - Location permission off → WFH and Field time-in are blocked, with on-screen steps to turn location on.
  - Saved per time-in: latitude, longitude, GPS accuracy, distance from the registered pin.
- **Selfie at time-in (protects against fake-GPS apps):**
  - Time-in requires a photo taken live with the front camera inside the app. Uploading from the gallery is not allowed.
  - The photo is saved with the time, GPS point and distance, and shown next to the time-in record.
  - HR spot-checks photos and reviews them whenever a time-in is flagged. No automatic face recognition in version 1.
  - Camera permission off → time-in is blocked, with on-screen steps to turn the camera on.
  - Photos are visible to the employee, HR and the Leader only, and deleted after 90 days (setting).
- **Managers see status only** ("Location verified" or the distance), never GPS points or selfies.
- **Location is read only at the moment of time-in and time-out.** No tracking during the day.
- A change of WFH address needs HR approval before the new pin is used.
- **The app's time-in is for monitoring, not the official timing system (owner decisions, 10 Dec 2026).** It is mostly used on field work. A person with no time-in and no approved leave on one of their working days counts as **at work**: Team, Dashboard and Attendance show "At work", and no time record is made for that day. Late, undertime and absences are **not counted** anywhere (pages, downloads, Performance). A working day is one of the person's own working days if HR typed them, otherwise a day of the company's working week; never a holiday; only between the person's start and end dates. Working hours per employee are information only: there is no list of shifts; HR (or a Leader) types each person's own start time, end time and working days on the employee page; the times must be from 8:00 am to 8:00 pm. **Owner decisions (1 Dec 2026), still in force:** when the phone is online the time kept is the server's clock (the phone's time is kept only for a record saved without signal, which is flagged for HR); HR can correct a time-in or time-out, with a reason.
- Missing time-out is flagged for the employee and HR.
- **No signal:** the time-in is stored on the phone with the phone's time, GPS point and selfie, and uploaded when the connection returns. The record keeps both the phone time and the time the server received it; a gap over 30 minutes (setting) is flagged for HR.
- HR can correct an attendance record only with a reason; the correction is in the audit log.
- Flags are for HR review only: the app never marks AWOL by itself.
- Monthly attendance export for payroll (Excel), available to HR, Finance and the Leader.

### 5.3 Leave
- Leave types and yearly balances are set in Settings by HR. **Owner decision (26 Nov 2026):** everyone gets **5 days of Service Incentive Leave a year** and no other leave to file, except the legal leaves for those who qualify (Maternity, Paternity, Solo Parent). Incentive leave cannot go over what is left (approved + pending). Unused days are paid in cash at year end: on 31 December HR and Finance are reminded to download the unused-days list for payroll; every 1 January starts again at 5 days (no carry-over). **Owner decisions (1 Dec 2026):** the 5 days start once the person is a **regular** employee (employment status Regular; from the regularization date); leave types are **locked** (nobody edits them in the app; HR can still add or remove days for one person with a note); **HR or a Leader can cancel approved leave** and the days return; leave for a past year cannot be filed.
- Employee files leave → their Manager approves or declines (with reason) → HR sees it and the balance updates. Managers' and HR users' leave goes to the Leader.
- Finance sees balances and approved leave for payroll, read only.
- Holidays (regular and special non-working) are maintained in Settings and skipped in leave and reminder counts.
- **Assigning a task due during someone's approved leave shows a warning.** When leave is approved, the app lists that person's tasks due during the leave and suggests reassigning them.

### 5.4 Disciplinary records
- Case types: incident report, notice to explain (NTE), verbal warning (record), written warning, decision.
- Each case: employee, date, description, attachments, response due date (default 5 calendar days), employee acknowledgment of receipt (in-app button with timestamp), employee's written response, decision.
- A Manager can **file an incident report** for their own team; HR then handles the case. The Manager sees only the case status afterwards, not the employee's response or attachments.
- Visible in full to the employee (own cases), HR and the Leader. Finance has no access. Cases about an HR user are handled by the Leader.
- The app records the process; it does not decide outcomes.

### 5.5 Onboarding and offboarding
- Checklists (editable by HR) that create tasks automatically, e.g., create accounts, issue equipment, orientation.
- **Offboarding: an employee cannot be deactivated while they still own open tasks, projects or issues**: they must be reassigned first. Then: deactivate login, collect equipment, clearance. Records stay for HR.

### 5.6 Performance snapshot
Per employee per month, built from real data:
- Tasks completed, % on time, overdue count, reopened count
- For CS staff: the CS KPIs in 4.9 and the monthly quality score
- Issues handled within target (%)
- Attendance: time-ins outside the registered location (late, undertime and absences are not counted, 5.2)
Quarterly review form: simple 1–5 ratings plus comments, written by the Manager, signed off by HR. Visible to the employee, their Manager, HR and the Leader.

## 6. How Work and HR connect
- Department and supervisor fields in the employee record decide each Manager's team, who approves leave, and the escalation path.
- Leave shows in workload views and assignment warnings.
- Offboarding blocks deactivation until work is handed over.
- Performance snapshot combines tasks, issues and attendance.
- Managers get one Team page: workload + attendance status today + pending leave.

## 7. Notifications
- In-app bell for everything; phone and computer push (PWA web push; on iPhone after the Home Screen install) and email (per user setting) for assignments, reminders, escalations and approvals.
- Notifications never include restricted data (no government IDs, GPS points, case details or profit-sharing percentages in push or email); they link into the app.
- **Client renewal reminders** at 90, 60 and 30 days before a contract ends (section 4.8).
- **Daily digest at 8:30 am**: my tasks today, overdue, approvals waiting.
- **Monday summary** to Managers (their team) and the Leader (all): overdue by person, issues past target, repeat problems, leave next week.
- Quiet hours: no notifications from 9:00 pm to 7:00 am except Urgent.

## 8. Dashboards
**Only Leaders see the Dashboard (owner's strict rule, 10 Dec 2026).** The menu item, the page and the database numbers behind it are closed to everyone else, Managers, HR and Finance included.
- **Leader:** iCharge and iScreen business panels (section 4.1) with the business switch, then open and overdue tasks by department, on-time %, project status, issues past target by type, attendance today (in office / WFH / field / on leave / at work with no time-in), pending approvals.
- The Leader's Dashboard also shows what the old HR and Finance views had: flags waiting for review, pending leave, probation reviews due; open refund, unpaid power bank and venue payout issues with amounts; the attendance export for payroll.
- **Rentals page** (`/dashboard/rentals`, Leaders only; version 1.0.11, rebuilt in 1.0.12 on the owner's request "tell me a story, not just figures", in iCharge green shades: the stronger the green, the higher the number; amber and red only on things that need action). From the top: a **year and month filter** (a whole year, or one month; the latest month by default); **the story** (what happened in the period, the average a day against the period before, where the month will end at this pace, and the targets as pace bars); **"What to do now"**, most important first, four open and the rest one tap away (orders 3 or more days old: upload a newer file; money waiting for payment; kiosks gone quiet; kiosks earning less than before; behind or ahead of target; kiosks earning more; payments that came in; no target set; kiosks not linked to a client; the busiest day and hour); four tiles (rentals, paid sales, customers, kiosks with rentals); one chart (day by day for a month, month by month for a year; tap a bar to read it); top 10 kiosks by sales; **kiosks up and down** against the period before, at the same number of days; **kiosks gone quiet** (no rental in the last 30 days of the file but rentals in the 60 days before; five open, the rest one tap away), each with its account manager and a Send button that asks that person to check it; **rental sales by client**; when people rent (hour, best and slowest day); and, closed until opened, "More figures": rentals and sales for the last 13 months, average by day of the week, rental length, by staff named in the file, how the paid amount is split, and other counts (average per paid rental, waiting for payment in the period, free rentals, returned to a different kiosk, typical length, app or web page, power banks out now, Main Office orders).
  - **Owner decisions (10 Dec 2026):** orders rented at the company's own office kiosks (kiosk name contains "Main Office" or "iCharge office") are tests: they are kept, left out of every figure and counted in one line of their own. "Repeat customers" = customers of the month who already rented in an earlier month. The file's "Customer service staff" names are shown with their rentals and sales ("Name/iCharge" counts under the name; no name counts under iCharge). Sales = the payment amount; "waiting for payment" = orders in the state "Pending payment", at their order amount. A kiosk is one serial number; its name is the latest one in the file.
  - **Owner decisions for version 1.0.12 (10 Dec 2026):** the list of orders waiting for payment is for Leaders only (a Leader downloads it and hands it on). A kiosk gone quiet is sent only when a Leader taps Send (one kiosk, or the 10 that earned the most before); nothing is sent by itself. Kiosk usage for venue payouts counts the paid amount. Colours: iCharge green shades.
  - **Owner decisions for version 1.0.15 (11 Dec 2026), replacing the issue of 1.0.12:** a kiosk gone quiet goes to **its account manager, who investigates**. The account manager is the owner of the iCharge client the kiosk belongs to (a client that has ended or is in the trash does not count, nor an owner who is switched off; a kiosk on two such clients: the active client first, then the newest). It is sent as a **task** ("Check quiet kiosk: …", with the last rental day and the numbers of the 60 days before), **due at the end of the 3rd working day** after the day it is sent (the day of sending is not counted); the account manager writes what was found in the note when marking it done. **A kiosk with no account manager: the Leader picks the person** from the list of active people before sending; for "send the 10 biggest" one pick covers all the ones with no account manager, and a kiosk that has one always goes to that person. A kiosk with an open task of this kind is not sent twice; the list shows the task and who has it, and after the report it shows the result and can be sent again. The task follows the normal task rules, so it shows on the Leader's My day (4.5).
  - **Kiosk models** (`/dashboard/rentals/kiosks`, Leaders only, version 1.0.16; owner's request and answers of 11 Dec 2026: "identify what models are the kiosks used in each location", to decide which kiosk to move where). The model follows from the back office's kiosk list (the "Stations" export: one file with screens, one without; a Leader uploads them on the figures page, the same way as the rental orders): **4 slots = iCharge 4, 6 = iCharge 6, 8 = 8 Plus, 12 without a screen = iCharge 12, 12 with a screen = 12 Pro**. 24 slots is a **24 Max or a 24 Pro Max**; the list cannot tell them apart, so these show "24 Max or 24 Pro Max" until the owner's list of which is which is loaded (kept per kiosk as a model given by hand, which wins over the rule). The page shows one line per kind (in the list, with rentals, gone quiet), a filter by kind, a search by place or serial number, and for each kiosk its place, model, screen, online or offline as the list said, and last rental. The model also shows on each kiosk gone quiet (Rentals page) and on a client's kiosks (client page, for everyone who may open the client).
  - **Orders waiting for payment** (`/dashboard/rentals/unpaid`, Leaders only, version 1.0.12): every order in the state "Pending payment" outside the Main Office kiosks, newest first, 50 a page, with the totals by age (rented in the last 30 days, 31 to 90 days ago, more than 90 days ago). A Leader marks what happened (contacted, promised to pay, no answer, stopped following up) with a note; the list can be narrowed by age and by mark and downloaded for Excel as shown (the 16-digit order number stays whole). An order leaves the list by itself when a newer file shows it as paid.
  - **Targets** (version 1.0.12): a Leader sets a target for rentals and for rental sales per month on the figures page (both empty removes it). The story then shows the pace: for a running month where it will end against the target, for a finished month or a year the result (a year adds up its months' targets).
- **Manager, HR, Finance:** no Dashboard. Their work pages are unchanged (HR: Attendance with the flags tab and the payroll export, Leave; Finance: Issues, refund requests on the Customer service page, the payroll export on Attendance; Managers: Team).

## 9. Reports and export
Excel export: tasks, projects, issues, attendance, leave balances, performance snapshot. Filters by department, person and date range. Each person can export only what the access table lets them see.

## 10. Security and privacy
- **Row Level Security on every table**, written from the access table in section 3.3. The app UI hides what a person can't see, but the database is the real guard: changing an ID in the URL or calling the API directly must return nothing.
- Helper SQL functions used by all policies: `is_leader()`, `has_hr()`, `has_finance()`, `is_manager_of(profile_id)`, `in_my_team(profile_id)`.
- Restricted columns (address, government IDs, private notes, GPS points, selfie paths) live in separate tables (`hr_records`, `hr_private`, `attendance_location`) so policies can protect them as a whole.
- Audit log of every HR change, every access change, every task/issue status change, and every view of sensitive data (who, what, when, old → new).
- Soft delete: items go to Trash for 30 days; only the Leader restores or deletes permanently. Since version 1.0.18 (owner's request, 14 Dec 2026: "another confirmation to avoid accidents") "Move to Trash" on a task, project or meeting, and "Delete permanently" on the Trash page, ask once more in the app's own box, naming the item; "Cancel", Esc or a tap beside the box sends nothing.
- Sign-in uses one-time codes to @icharge.com.ph email only, plus optional fingerprint (passkey) or PIN (section 3.5); no passwords are stored, PINs only as hashes, and fingerprints never leave the phone.
- Data Privacy Act (RA 10173): privacy notice and consent on first sign-in; each group sees only what its job needs.
- The privacy notice states that location is read only at time-in and time-out, and a selfie is taken at time-in, for attendance only. Location data is deleted after 1 year and selfies after 90 days (settings). Both are visible to the employee, HR and the Leader only.
- Selfies are stored in a private bucket and opened only through short-lived signed links.
- Weekly backup: the Leader can download all tables as Excel/CSV.

## 11. Settings
- **Leader:** departments, positions, issue types and targets, reminder and escalation timings, office location pin, access levels, allowed email domains, sign-in session length, quick sign-in rules (lock after 12 h, email code every 90 days), App updates (3.6), everything below.
- **CS lead:** CS KPI targets (with the Leader), quick replies, CS working hours.
- **Ops head:** field sites list (kiosk and venue pins), shared with HR.
- **HR:** working days and hours of the company week (task reminders and working-day counts; each person's own hours are typed on the employee page, 5.2), field sites list (kiosk and venue pins, shared with the Ops head), holidays, leave types and balances, onboarding/offboarding checklists, location check radius, selfie required (on/off), location and selfie retention periods.
- **Everyone:** own language and notification channels; quick sign-in (fingerprint or PIN) and own devices in My profile.

## 12. Pages
`/login` (email → code), `/welcome` (access request form), `/pending` (waiting for approval), `/unlock` (fingerprint or PIN), `/profile` (quick sign-in, my devices), `/today`, `/tasks`, `/tasks/[id]`, `/projects`, `/projects/[id]`, `/calendar`, `/meetings`, `/meetings/[id]`, `/issues`, `/issues/[id]`, `/clients`, `/clients/[id]`, `/cs`, `/cs/[id]`, `/team`, `/hr/employees`, `/hr/employees/[id]`, `/hr/attendance`, `/hr/leave`, `/hr/discipline`, `/reports`, `/dashboard`, `/dashboard/metrics` (rental order upload, figures typed by hand), `/dashboard/rentals`, `/dashboard/rentals/unpaid` (orders waiting for payment), `/settings`, `/settings/access` (HR proposals, Leader approvals, invites, levels), `/settings/updates` (App updates), `/audit`, `/trash`
Menu items a person can't use are hidden.

## 13. Data model (main tables)
- `profiles` (id, employee_id, name, email, phone, department_id, position, supervisor_id, **access_level** (leader / manager / staff), **hr_access** (bool), **finance_access** (bool), **backup_approver_id**, **default_business** (all / icharge / iscreen), language, notify_email, active)
- `access_requests` (id, user_id, email, full_name, department_id, position, supervisor_id, mobile, requested_level, requested_hr, requested_finance, proposed_level, proposed_hr, proposed_finance, proposed_by, proposed_at, approved_by, approved_at, status (pending / proposed / approved / declined / sent_back), decline_reason, created_at)
- `invites` (id, email, access_level, hr_access, finance_access, department_id, invited_by, approved_by, approved_at, created_at, used_at)
- `access_changes` (id, profile_id, old/new level and switches, proposed_by, approved_by, status, reason, created_at) — every change after day one
- `user_devices` (id, profile_id, device_name, passkey_credential_id, passkey_public_key, pin_hash, failed_pins, last_email_code_at, last_seen_at, app_version, created_at, removed_at)
- `app_releases` (version, released_at, whats_new_en, whats_new_zh, min_required (bool), created_by)
- `allowed_email_domains` (domain, added_by, created_at) — starts with `icharge.com.ph`
- `business` is an enum used below: `icharge`, `iscreen`, `company`
- `business_metrics` (id, month, business, metric, value, note, entered_by) — dashboard figures typed by a Leader; read by Leaders only
- `rental_orders` (order_id, user_id, source, ordered_at, duration_seconds, rent_site, rent_sn, return_site, return_sn, power_bank_id, staff, order_amount, payment_amount, state, dividend, platform_profit, agent_share, agent_share_2, branch_share, currency, upload_id; worked out: day, month, is_office) — one line per rental order from the back office's file; `user_id` is the back office's customer number (no name or phone is kept); read by Leaders only, written only through the upload
- `rental_uploads` (id, file_name, uploaded_by, started_at, rows_read, rows_new, rows_updated, rows_bad; since 1.0.29 also finished_at, rows_missing, rows_removed, removal = none, done, bad_lines, incomplete, older_file or too_many) — the upload log; Leaders only
- `rental_orders_removed` (order_id, upload_id, removed_at, ordered_at, state, order_amount, payment_amount, kept = the whole order line) — the orders a file removed, as they stood (version 1.0.29); read by Leaders only, written only by the upload's last step. `rental_orders.seen_upload_id` holds the last upload that listed each order
- `rental_kiosks` (kiosk_id, name, first_day, last_day) — the kiosks known from the rental orders (serial number, latest name), brought up to date at every upload; read by Leaders, Finance, Business Development and the Operations head (for the kiosk picker)
- `rental_targets` (month, rentals, sales, set_by, set_at) — a month's targets; Leaders only
- `rental_followups` (order_id, status, note, by_id, at) — the follow-up mark of an order waiting for payment; Leaders only
- `tasks.quiet_kiosk` — the kiosk (serial number) a task asks to check for having gone quiet; set only when a Leader sends a quiet kiosk (version 1.0.15)
- `kiosk_list` (kiosk_id, slots, has_screen, model_set, model, site, online, listed_at, uploaded_by) — the back office's kiosk list; `model` is worked out from slots and screen unless `model_set` gives it by hand; read by the client tracker's users, written only by a Leader's upload (version 1.0.16)
- `departments` (id, name, head_id)
- `projects` (… **business**), `project_members`, `milestones`
- `tasks` (id, project_id, parent_task_id, title, description, owner_id, assigned_by, due_at, priority, status, waiting_on, needs_approval, acknowledged_at, completed_at, completion_note, follow_up_at, recurrence_rule, meeting_id, issue_id, **business**, created_at)
- `task_watchers`, `task_comments`, `task_history`, `attachments` (… **file_key** shared by all versions of one file, **version**, **superseded_at** set when a newer version takes its place; version 1.0.19)
- `task_nudges` (task_id, by_id, to_id, day, at) — a Leader asked for an update from My day; one per task, Leader and day (version 1.0.13)
- `meetings`, `meeting_attendees`
- `issue_types` (id, name, department_id, default_owner_id, backup_id, respond_minutes, fix_minutes, is_finance, **business**)
- `issues` (id, type_id, **business**, title, source, location, severity, owner_id, reported_by, amount, status, reported_at, acknowledged_at, resolved_at, closed_at, notes)
- `hr_records` (profile_id, employment_status, start_date, regularization_date, end_date, work_setup, shift_start, shift_end, shift_days, emergency_contact) — Leader, HR; Manager for own team; Finance view
- `hr_private` (profile_id, address, wfh_lat, wfh_lng, gov_ids, private_notes) — Leader and HR; Finance may read gov_ids only (through a view)
- `documents` — Leader and HR
- `field_sites` (id, name, business, lat, lng, radius_m, active)
- `attendance` (profile_id, date, time_in, time_out, mode (office / wfh / field), field_site_id, field_other_reason, device_time_in, received_at, sent_late, in_distance_m, out_distance_m, location_ok, employee_reason, flags)
- `attendance_location` (attendance_id, in_lat, in_lng, in_accuracy_m, out_lat, out_lng, selfie_path) — employee (own), HR and Leader only
- `leave_types`, `leave_balances`, `leave_requests` (status, approver_id, reason)
- `holidays`
- `clients` (id, name, type, business, owner_id, contact_name, contact_phone, status, created_by, created_at)
- `client_kiosks` (client_id, kiosk_id)
- `contracts` (id, client_id, start_date, end_date, amount, auto_renew, notice_days, file_path, special_terms)
- `client_terms` (id, client_id, kind (venue_share / client_price / bd_share), value, basis, valid_from, valid_to, set_by, approved_by, reason) — full history, never overwritten
- `client_notes` (id, client_id, author_id, noted_on, text, tag (asked / offered / agreed / changed), created_at, edited_at)
- `kiosk_usage_monthly` (kiosk_id, month, rentals, sales) — rentals and paid amount per kiosk and month; filled from the rental orders at every upload since version 1.0.12 (a kiosk with no rental in a month gets a line with 0), and from the small usage upload for months without orders
- `cs_cases` (id, channel, customer_uid, customer_name, customer_mobile, order_no, kiosk_id, location, amount, business, type, status, owner_id, issue_id, created_at, first_reply_at, solved_at, reopened_at, rating)
- `cs_case_events` (id, case_id, at, actor_id, kind (customer / reply / action / handoff / system), text) — never deleted
- `cs_refund_requests` (id, case_id, amount, payment_method, requested_by, approved_by, paid_at, reference_no, status)
- `cs_quick_replies` (id, language, text, active)
- `cs_targets` (kpi, target, set_by, valid_from), `cs_quality_reviews` (profile_id, month, case_id, score, note)
- `disciplinary_cases` (profile_id, type, date, description, filed_by, response_due, acknowledged_at, response, decision, status)
- `checklists`, `reviews`, `notifications`, `push_subscriptions` (profile_id, device_id, endpoint, keys, created_at), `audit_log` (actor_id, action, table, record_id, subject_profile_id, old, new, at)

## 14. Build order (one step per Claude Code session)
1. Setup, split into three sessions:
   - **1a. Foundation:** Next.js, Supabase (Singapore), **iCharge theme** (colors, fonts, logo, mascot, menu icons), languages (English / 简体中文), departments, profiles, **business lines**, **access levels and the RLS helper functions**, **sign-in with @icharge.com.ph email + one-time code** (Resend SMTP, server-side domain check), the test accounts in 14.1 and the `test-login` script, first deploy to Vercel.
   - **1b. Access requests:** `/welcome` form, `/pending` page, HR proposal and Leader approval, invites, access changes, deactivation, audit log entries for all of these (section 3.5).
   - **1c. Phone app and updates:** PWA (install, offline shell, push), phone layout with the bottom menu, quick sign-in with fingerprint or PIN and My devices (3.5), **App updates: Update button, What's new, minimum version** (3.6).
2. Tasks: create, assign, acknowledge, statuses, comments, attachments, My day.
3. Reminders and escalation (pg_cron), notifications (in-app, push, email), daily digest. Includes the access emails from 1b: "Your access is ready", the invite email, and the 2-working-day reminders for unhandled access requests (3.5).
4. Projects: Kanban, calendar, milestones, recurring tasks.
5. Meetings and action items.
6. Issue log with targets, timers and escalation. **Business Development client tracker**: clients, contracts, profit-sharing terms with history, discussion log, renewal reminders and zero-usage alerts. **Customer service**: cases, transaction trail, quick replies, refund requests to Finance, handoffs to Ops, ratings and KPIs.
7. HR employee records, documents, onboarding/offboarding.
8. Attendance: Office, WFH and Field modes, GPS check, live selfie, offline save-and-send.
9. Leave and holidays, linked to task assignment.
10. Disciplinary records with acknowledgment.
11. Performance snapshot, team page, the Leaders' dashboard (with iCharge and iScreen panels and `business_metrics` entry/upload), reports, Excel export.
12. Audit log, Trash, backups, **access test run with all five test accounts (14.1)**, **deactivate the four plus-address test accounts**, **install test on one iPhone and one Android phone**, deploy to Vercel.
13. (Optional, phase 2) Capacitor phone apps for Android and iPhone with the mock-location check; staff-only distribution. **Android done (26 Nov 2026): direct download** (`/download`, no Play Store): a Capacitor app that shows the live web app in its own window (no browser), so it is always in sync with the website; camera and location for Time in, Excel exports to Downloads. Phone alerts in the app through Firebase Cloud Messaging (turned on in My profile; signing out stops them on that phone). iPhone stays Add to Home Screen until the Apple Developer account.

### 14.1 Test accounts
- **Main tester:** earvin@icharge.com.ph (the Special Assistant's real account, Leader level).
- **One test account per group**, using plus addresses of the same mailbox (they pass the @icharge.com.ph check):

  | Group | Test email |
  |---|---|
  | Leader | earvin@icharge.com.ph |
  | Manager | earvin+manager@icharge.com.ph |
  | HR | earvin+hr@icharge.com.ph |
  | Finance | earvin+finance@icharge.com.ph |
  | Staff | earvin+staff@icharge.com.ph |
  | Business Development (Manager) | earvin+bd@icharge.com.ph |
  | Customer service (Staff) | earvin+cs@icharge.com.ph |
  | Leader, for automated tests only (added 7 Dec 2026, so tests never sign in as a real person) | earvin+leader@icharge.com.ph |

- Created by a seed script in step 1a (department, supervisor and level already set), so testing does not depend on the approval flow.
- **Getting a code for a test account:** if the company mail delivers plus addresses to earvin@, the code arrives there. If not (or while Resend only sends to earvin@), the builder runs a **local test script** (`npm run test-login <group>`) that prints a one-time sign-in link for that test account using the Supabase admin key. The script runs only on the builder's computer, is never deployed, and works only for the plus addresses above.
- Before launch: all plus-address accounts are deactivated (kept in the audit log); earvin@ stays as the real Leader-level account. **Done 10 Dec 2026:** all seven are switched off and signed out.

## 15. Acceptance checks

### Work and HR
- A task without an owner or due date cannot be saved.
- The owner of an open task changes its due date on the task's page; the assigner gets one notice with the old and the new date, and the history shows both. Somebody who is neither owner, assigner nor Leader cannot change it.
- An unacknowledged task reminds the owner after 4 working hours and notifies their Manager after 1 working day.
- An overdue task appears in the owner's and Manager's digest the next morning.
- A staff member finishes an own task that has the approval tick: every Leader gets "Please check and approve", the staff member has no Approve button and is refused if they try, and a Leader approves or reopens it from My day › "Check and approve". A task without the tick is finished at once and nobody is asked.
- Assigning a task due during approved leave shows a warning.
- Deactivating an employee who owns open tasks, projects or issues is blocked until they are reassigned.
- An issue past its response target turns red and notifies the backup and the Manager.
- A WFH time-in more than 200 m from the registered home pin is saved, flagged for HR review, and never marked AWOL automatically.
- WFH time-in is blocked when location permission is off.
- No location is recorded between time-in and time-out.
- Time-in cannot be saved without a live selfie, and a gallery photo cannot be used.
- Selfies older than 90 days and location data older than 1 year are deleted automatically.
- "Upload new version" on a file puts the new copy in that file's place: the list still shows one line for the file, marked "Version 2", and the fold under it holds version 1, which still opens. Uploading a new version of a file that someone else has just replaced is refused with "This file already has a newer version" and saves nothing.
- An upload (a new file or a new version) that never arrived in storage is not listed: the person sees "The upload did not finish. Please try again."
- All pages work on a 320px-wide phone screen: the side menu is hidden, the ☰ menu reaches every page, and the bottom menu with the Time in button shows.
- The app installs to the Home Screen on an iPhone and on an Android phone, opens full screen, and receives a push notification on both.
- A Field time-in within 200 m of the chosen site is verified; one further away is saved and flagged; "Other" is always flagged with its reason.
- Field time-in is blocked when location permission is off.
- With the phone offline, a time-in is saved on the phone and uploaded when back online; HR sees the phone time and the received time, and a gap over 30 minutes is flagged.

### Customer service
- A CS staff member sees only their own cases and KPIs; the CS lead sees the whole CS team; the Leader sees all.
- Every reply, action and handoff appears on the case's transaction trail with the time, and can't be deleted.
- "Ask Finance to refund" creates a refund request for Finance; when Finance marks it paid with a reference number, the case updates (no message is sent to the customer).
- "Send kiosk problem to Business Operations and Administrations" (the department's full name from Settings) creates or links an issue; 3 cases at the same kiosk within 30 days raise a repeat-problem alert.
- The reply timer stops while a case is waiting on the customer, and out-of-hours messages count from the next working start.
- KPI values match a manual count on a test month of 20 sample cases.
- Customer mobile numbers are masked for anyone who isn't the case owner, the CS lead or the Leader.
- The customer UID (the customer's number in the iCharge app: capitals, no spaces, 40 characters at most) is typed on a new case and can be corrected on the case by its owner, the CS lead or a Leader; each change writes a line on the trail. It is hidden from anyone who sees a case only through its issue, and the yearly clean-up of old cases clears it together with the name and the mobile number.
- Searching a UID finds its cases, solved ones too; a CS staff member's search never finds another person's case; a case open past its due time is marked "Overdue" and a solved one "Done"; the number above the list is the number of cases shown.

### Client tracker
- A Business Development staff member sees only their own clients; a Business Development head sees the clients of their own department (iCharge or iScreen) and not the other one's; Finance sees all clients read only; other staff see no clients.
- 90 days before a contract ends, a renewal task is created for the owner; reminders follow at 60 and 30 days, and the Business Development head of the owner's department is alerted at 30 days.
- Changing a percentage keeps the old value with the date, who changed it and why.
- A Business Development profit share outside the commission plan can't be saved without a Leader's approval.
- The Business Development person's commission (rate, plan rate, history, payout) is visible only to that Business Development person and Leaders: not to the Business Development head, Finance or anyone else.
- A discussion note can't be deleted, and can be edited only within 24 hours.
- A client whose kiosks had zero rentals for 3 months shows a zero-usage alert.
- Renewal emails and push messages name the client and the end date but never the percentages.

### Business lines
- A project, task or issue cannot be saved without a business (a task with a project takes the project's).
- Switching to iScreen on My day, Projects, Issues or the Dashboard shows only iScreen items, and the tile and tab counts match.
- A Leader's My day lists every task that is overdue, has no update from its owner for 3 working days, is waiting on someone, is not yet accepted or is waiting for review; a Manager's or staff member's My day shows only their own tasks, and the database refuses them the follow-up numbers and the nudge.
- A Leader's My day files every running project under its owner as one short line (title and status tag); the number beside each owner is the number of lines shown.
- "Move to Trash" and "Delete permanently" ask first; after "Cancel" nothing is sent and the item stays where it was.
- A nudge sends one notification to the right person; a second tap on the same day sends nothing, and the task stays on the list until its owner updates it.
- The switch choice carries over to the next page and is still there after logging in again.
- Every task, project, issue and action item shows its business pill with icon and name.
- The Dashboard shows the iCharge panel, the iScreen panel, or both, following the switch. One business chosen: its panel is as wide as the page; both: side by side on a computer screen, half each.
- Only a Leader has the Dashboard in the menu. A Manager, HR, Finance or Staff user who opens `/dashboard`, `/dashboard/metrics`, `/dashboard/rentals`, `/dashboard/rentals/kiosks` or `/dashboard/rentals/unpaid` gets "not found" (and the download of the unpaid list is refused), and the database refuses them the Dashboard numbers, the monthly figures, the rental orders and the rental figures (10 Dec 2026).
- A Leader uploads the back office's kiosk list (with screens, without screens, or both one after the other): the page says how many kiosks it found, saves them, and names each line it could not read. The same file again changes nothing. Every kiosk then shows its model on the Kiosk models page, on the quiet list and on its client (version 1.0.16).
- A Leader uploads the back office's rental order Excel file: the page says how many orders it found, saves them, and shows how many were new, brought up to date or unchanged. Uploading the same file again changes nothing. An order the newest full file no longer lists is removed and named in the box; when a safety rule stops that, the box says how many orders are not in the file and why none was removed (version 1.0.29). A line that cannot be read is named with its line number and the rest is saved. A file that is not the rental order file is refused with the reason (not Excel, or the missing column's name).
- The Dashboard's rentals a day, sales a day, repeat customers and kiosks with rentals match the orders of the latest month in the file, or of the year or month picked; orders at the Main Office kiosks are not counted.
- The Dashboard and the Rentals page open with a story in sentences and "What to do now"; picking a year shows the whole year, picking a month that month. No card or bar on them is dark: bars are iCharge green, stronger for higher numbers.
- A Leader marks an order waiting for payment as "Promised to pay" with a note: the order shows the mark, the note and who marked it, the "Promised to pay" view and the download show it, and the mark can be taken back.
- A Leader taps Send on a kiosk gone quiet: its account manager (the owner of the client it belongs to) gets a task with the kiosk, its last rental day and its numbers, due at the end of the 3rd working day; the kiosk then shows the task and who has it instead of the button. Sending it again opens no second task.
- A kiosk gone quiet with no account manager cannot be sent until the Leader picks a person; the task then goes to that person.
- A Leader sets a month's targets: the story of that month shows both as a pace bar. A target of 0 is refused with the reason.
- A kiosk added to a client from the picker shows on the client with its name, and its rental sales show under that client on the Rentals page.
- Excel exports can be filtered by business.

### Sign-in and access requests
- An email not ending in @icharge.com.ph is refused, on the screen and when calling Supabase Auth directly.
- A code works once, expires after 10 minutes, and 5 wrong codes lock the email for 15 minutes.
- No password field exists anywhere in the app.
- A new person with a pending request sees only the "Waiting for approval" page and gets nothing from the API.
- An access request, invite or access change proposed by HR has no effect until a Leader-level user approves it; HR alone can never give access.
- HR or the Leader can deactivate a Staff or Manager account at once, and it stops working on the next page load.
- Nobody can approve their own request.
- An invited email gets access right after its first code, with the level set in the invite.
- A deactivated employee cannot get a code or sign in.
- The Special Assistant's account (earvin@icharge.com.ph) passes every Leader check below.
- The test-login script is not in the deployed app and refuses any email outside the 4 plus addresses.
- After quick sign-in is set up, reopening the app after 12 hours asks for fingerprint or PIN, not an email code; a new device or day 91 asks for an email code.
- 5 wrong PINs remove the PIN on that device and ask for an email code.
- No fingerprint data or plain PIN is stored on the server.

### App updates
- After a new version is pushed to `main`, an open app shows "New version ready · Update now" within 5 minutes; tapping it loads the new version and shows What's new.
- The banner does not appear during a time-in, selfie or unsaved form; an unsent time-in is still sent after the update.
- After the Leader taps "Ask everyone to update now", an app on an older version can't continue until it updates.
- Settings › App updates lists who is still on an older version.

### Access (test each with the five test accounts, in the app and by calling the API directly)
- Staff cannot open another employee's HR file, attendance or leave, even by changing the ID in the URL.
- A Manager can see their own team's tasks, attendance status and leave, but nothing from another department.
- A Manager sees "Location verified" or the distance, never GPS points or selfies.
- A Manager cannot see government IDs, documents, private HR notes, or the content of a disciplinary case.
- Finance can view government ID numbers, attendance and leave balances, but cannot edit any HR record or attendance.
- Finance cannot see selfies, GPS points, documents, private HR notes or disciplinary cases.
- HR can only propose access; nothing changes until the Leader approves. Nobody can change their own access.
- An HR user's own leave, balance, attendance corrections and disciplinary cases go to the Leader.
- When a Manager is on leave, their team's approvals go to their backup approver (or the Leader).
- Opening government IDs, documents, private notes, GPS points or selfies creates an audit log entry.
- Removing someone's access takes effect on their next page load and is recorded in the audit log.
- Email and push notifications never contain government IDs, GPS points or case details.
- Every HR change is in the audit log with who and when.

## 16. Not in version 1
Payroll calculation, BIR/SSS/PhilHealth/Pag-IBIG filing, biometric devices, Telegram notifications, in-app chat (use Viber), customer-facing pages, store versions of the phone app (phase 2, section 2), connection to the Besitter kiosk back office.
