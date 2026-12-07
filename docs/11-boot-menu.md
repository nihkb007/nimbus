# Boot menu, tech codes and live updates: contract draft 5 (laptop, 2026-10-09; draft 4 2026-10-05)

Nick, 2026-10-05: "For now I want to build the claim code method, but I need a quick way for
devices to get imaged by techs as well by selecting task sequences. We shouldn't have to claim
everything remotely. I am not looking to add time to imaging from our current process." He also
asked that it be as close to real time as possible.

This replaces the CLAUDE.md rule "the device never decides, nothing is typed into the device".
The new rule: ServiceNow builds the menu, computes the name and checks every Start, and records who
started the job and from where. The tech picks on the device, like SCCM. The ISO still holds no
secrets. Product context: `docs/10-product-sketch.md`.

## Four ways to start a job

| Way | Where | What the tech does | Why ServiceNow trusts it |
|---|---|---|---|
| **Bench menu** (new) | Office network | Pick a task sequence, check the name, Start | The caller's address is an office egress address (`nimbus.hello.assigned_sources`, the same check the assigned path uses) |
| **Tech PIN** (new) | Anywhere | User ID and PIN, then the same menu | A personal PIN, stored as an HMAC, 5 wrong tries lock it |
| **Claim** (built) | Anywhere | Scan the QR or type the code in ServiceNow, pick there | ServiceNow sign-in (SSO and MFA), also from a phone |
| **Assigned** (built) | Anywhere | Nothing, a 30 second countdown | An assignment plus an office address, hardware UUID or lab serial |

The claim QR stays on the menu and PIN screens, so a tech who is not at the device can still
start it. Whichever starts first wins; the other gets `409 already_started`.

## Speed rules (never slower than SCCM)

- The menu comes in the hello answer itself, so there is no extra call before it shows. Target:
  the menu is on screen within 3 seconds of the network coming up.
- The recommended sequence for this model is preselected. Enter, Enter starts it when the site is
  known: two key presses, like SCCM's task sequence wizard.
- Everything works by keyboard (Up, Down, Enter, Esc, typing filters the list), mouse and touch.
- The wipe confirm is one press by default. `confirmHoldSeconds` (setting
  `nimbus.menu.confirm_hold_seconds`, default 0) turns on hold-to-confirm if Nick wants it.
- Owner and ticket are optional fields, never gates. Unknown site (UNK) is the only thing that
  blocks Start.
- The device logs `menuShownAt` and `startPressedAt` in its boot events, so the job page can show
  "time to start" next to SCCM's numbers.

## Contract draft 4 (additions only; draft 3 stays as is)

### POST boot/hello
New request field `"ui": 2` means the boot image has the menu screens. Older boot images (no
`ui`) keep getting `assigned` or `claim` only.

New statuses for `ui: 2`. Both carry the usual claim fields (`claimCode`, `claimToken`, `claimUrl`,
`expiresInSeconds`, `pollSeconds`) and `variables`, and the device keeps polling
`boot/claim/{code}` on these screens.

`"status": "menu"` (office address, menu on):
```json
{ "status": "menu", "claimCode": "K7Q-4MP", "claimToken": "...", "claimUrl": "...",
  "expiresInSeconds": 900, "pollSeconds": 3,
  "menu": {
    "startedBy": "Office network (NYC)",
    "naming": { "site": "NYC", "siteFrom": "subnet", "suffix": "-LPF4XK2M1",
                "sites": [ { "code": "NYC", "name": "Headquarters" } ] },
    "sequences": [ { "id": "...", "name": "Entra standard", "description": "...",
                     "windows": "Windows 11 Enterprise 24H2", "finish": "entra",
                     "minutes": 25, "recommended": true } ],
    "confirmHoldSeconds": 0, "askOwner": true, "askTicket": true } }
```
- `naming.site` is null when unknown (`siteFrom`: `owner`, `subnet` or `none`). The name shown is
  the picked site plus `suffix`; only the site can change.
- `sequences`: approved, menu-visible, and allowed for this model, chassis and site (and, after a
  PIN, for that tech). Empty means none apply: show the claim QR and "No task sequences are
  approved for this model".

`"status": "pin"` (not an office address, PIN on): claim fields plus `"pin": { "minLength": 6 }`.
`"status": "claim"` stays for when the menu is off or the PIN is off.

### POST boot/pin/{code}
`Authorization: Bearer <claimToken>`. Body `{ "user": "a7819", "pin": "123456" }`.
- 200: `{ "status": "menu", "menu": { ..., "startedBy": "Nick Butcher" } }`. The claim session is
  now that tech's until the code expires.
- 401 `bad_pin` with `"triesLeft": 3` in the error. An unknown user gets the same answer.
- 429 `locked` with `Retry-After`: 5 wrong tries lock the user for 15 minutes and burn the code
  (say hello again for a new one).

### GET boot/menu/{code}
`Authorization: Bearer <claimToken>`. The same `menu` object, for a refresh. 403 `pin_required`
when the address is not trusted and no PIN was given.

### POST boot/menu/{code}/start
`Authorization: Bearer <claimToken>`. Body:
`{ "sequenceId": "...", "site": "NYC", "owner": "a7819" | null, "ticket": "INC0012345" | null }`.
- 200: exactly the claimed answer from `boot/claim/{code}` (`status: claimed`, `jobId`,
  `jobToken`, `assignment` with `claimedBy` set to the tech or "Office network (NYC)",
  `countdownSeconds: 0`). From here the device runs the same code as a claim.
- 400 `bad_request` (unknown site, bad ticket format), 401 (code expired or used), 403
  `pin_required` or `not_allowed` (the sequence is not on this device's menu), 409 `site_required`
  (UNK), 409 `name_in_use` (another device record holds the name; show it and go back), 409
  `already_started` (claimed in ServiceNow first: poll `boot/claim/{code}` once to get the job).

### POST job/{jobId}/event
The answer gains `"control": "none" | "retry" | "skip" | "abort"` when a command is waiting, so
commands arrive with the next event. Devices that ignore it keep polling `control` as today.

## Live updates (as close to real time as possible)

Today: the device posts an event at each step, the job page refreshes every 10 seconds, the jobs
list only on Refresh, and claims poll every 5 seconds.

Draft 4 targets:
- **Device:** an event at once on every step change, result or error. During long steps
  (download, apply, drivers) a `progress` event when the percent moves 2 points or every 10
  seconds, never more than one every 2 seconds.
- **ServiceNow:** progress events update the job's live percent and message, not new timeline
  rows (step changes, results and errors are rows). The job page asks every 3 seconds for events
  after the last `seq` it has (15 seconds when the tab is hidden, stops when the job is done).
  The jobs list and Overview refresh live rows every 10 seconds. Claims poll every 3 seconds
  (`nimbus.claim.poll_seconds`).
- **Result:** ServiceNow shows what the device shows within about 3 to 5 seconds. Retry, Skip or
  a claim reaches the device within about 3 to 5 seconds. ServiceNow pages cannot be pushed to
  from outside, so a small poll for only what changed is the dependable way to get there.

## Device screens to build (test machine), in the approved splash style

1. **Menu** (`status: menu`): device card on the left (as now). In the centre, "Choose a task
   sequence": cards with name, description, Windows, finish (Entra or Hybrid), about N minutes, and
   a "Recommended for this model" badge; the recommended one is preselected; typing filters. On the
   right, a small "Or start it from ServiceNow" QR and code (the claim).
2. **Device details:** the name as a site picker plus the locked suffix (`[NYC v] -LPF4XK2M1`),
   UNK blocks Start until a site is picked; optional Owner (user ID) and Ticket; the disk that will
   be erased (model and size); "Erase and install" (Enter). Esc goes back.
3. **Tech PIN** (`status: pin`): User ID and PIN (masked, digits), tries left, the locked message
   with minutes; the claim QR stays on the right.
4. **Errors** from start: show the message in the card, never leave the device stuck; 401 or an
   expired code says hello again.
5. Claim, Assigned, In progress, Needs attention and Ready stay as built.

## Device side: how the screens talk to the bootstrap (test machine, 2026-10-09)

Mockup: `docs/mockups/nimbus-bench-menu.html` (for Nick's approval). The splash is its own program and the
bootstrap runs hidden, so keys stay in the splash (no round trip: moving, filtering and the site picker react at
once) and only a decision crosses over.

- **Bootstrap to splash:** `splash.json` as today, with `state` `menu`, `details` or `pin`, plus `menu` (the object
  from hello, as is), `claim` (code and URL, shown on the right), `pin` (`minLength`, `triesLeft`, `lockedMinutes`)
  and `error` (a sentence for the card, or empty).
- **Splash to bootstrap:** `splash.json.input`, written whole and swapped in (never half a file), one action at a
  time: `{ "n": 7, "action": "start", "sequenceId", "site", "owner", "ticket" }`, `{ "n": 8, "action": "pin",
  "user", "pin" }` or `{ "n": 9, "action": "back" }`. The bootstrap reads it every quarter second next to the claim
  poll, deletes it at once and answers through `splash.json` (`error`, or the next state). `n` only grows, so a
  repeated key never starts twice.
- **The PIN** lives only in that file, in the boot image's RAM disk, for at most a quarter second; it is never
  written to a log, an event or `splash.json`.
- **Start** calls `boot/menu/{code}/start`; its answer is the claimed answer, so the device carries on exactly as a
  claimed device does (countdown 0). `409 already_started`: poll `boot/claim/{code}` once and carry on with that
  job. `name_in_use`, `site_required`, `not_allowed`: back to Device details with the message. `401`/`410`: say hello
  again (a new code).
- Events for live timing: `menuShownAt` (when the menu first drew) and `startPressedAt` (when Erase and Install
  was pressed) in the first job event's data, so ServiceNow can show time to start.

## Who does what

**Test machine (prebuild now, after the weekly reset on Thursday 2026-10-08, 13:00 Chicago,
unless Nick says otherwise; check usage first):**
1. Lab mock: the draft 4 statuses and endpoints, with lab settings to switch menu, PIN and claim,
   and a few fake sequences and sites (including an UNK case).
2. Bootstrap: send `ui: 2`, handle `menu` and `pin`, keep polling the claim on those screens,
   start through `boot/menu/{code}/start`, then the claimed path. Read `control` from event
   answers when present.
3. The screens above, at 1024x768 to 1920x1080, keyboard first.
4. Progress throttle in the engine as above, and the `menuShownAt` and `startPressedAt` events.
5. Contract test: menu from a trusted address, wrong PIN and lockout, UNK refused, the
   `already_started` race, an old boot image (no `ui`) still getting a claim.
6. Write anything that needs to change in this contract here and in the HANDOFF.

**Laptop (ServiceNow, after the reset):**
1. Hello statuses `menu` and `pin`, `boot/pin`, `boot/menu`, `boot/menu/{code}/start`, the
   `control` field on event answers, settings `nimbus.menu.enabled`, `nimbus.menu.pin_enabled`,
   `nimbus.menu.confirm_hold_seconds`.
2. Tech PINs: a table readable by nobody (HMAC with the claim pepper), lockout, and "My tech PIN"
   for each technician; admins reset and see lockouts on Access.
3. Task sequences: menu visible, model, chassis and site rules, recommended per model, then the
   Builder (`docs/10-product-sketch.md`).
4. Sites and naming: the SCCM subnets seeded on dev only, the name rule on every path.
5. Live updates on the job page, jobs list and Overview as above; "Started by" and "time to
   start" on the job page.
6. Tickets optional everywhere; the Claim page stays for phones.
7. Settings page: Company name (global variable `NimbusCompanyName`, shown beside the wordmark on
   every splash screen and on Windows' first sign-in screen; empty on dev on 2026-10-05, so the
   device default shows), plus the menu, PIN and Azure settings.

## Decided 2026-10-05: Imaging > Settings is built first

Nick approved its own page under the Imaging menu, not IntuneSync's Admin Centre (one access rule,
no IntuneSync change). Imaging Admin role only. Sections: health and expirations (signing
certificate, server links, server check-in, key set date, Data Lake on), Azure storage (key set or
not, by whom and when, Replace, a read-only Test of every container), Nimbus Server (download the
.cer, make and renew the server SAS links, each server's version and check-in), device secrets
(write only), splash company name, boot menu and PINs, change history (never values). Expiry
warnings also show on the Overview, amber at 14 days. It comes first after the reset because the
server install waits on the key, the certificate and the server links. The Azure side is done
(4 containers, Data Lake upgrade); Nick pastes key1 into the `azure-storage-key` credential.

## Contract draft 5 (laptop, 2026-10-09): the approved menu (mockup v4)

Nick approved `docs/mockups/nimbus-bench-menu.html` v4 ((design mockup, not public)) on 2026-10-09. These
change draft 4; everything not named here stays. All of it is live on dev.

### Tech codes instead of user ID and PIN
- Hello (`ui: 2`, not an office address, codes on): `"status": "code"` (was `pin`) with `"techCode": { "length": 6, "minutes": 5 }`
  plus the usual claim fields. The screen: "Enter your tech code", six boxes, tries left, the claim QR beside it.
- A technician gets the code in ServiceNow: Imaging Overview, **My Tech Code**, Get a Code (`POST /v1/tech/code`, signed in). Six
  digits, good for 5 minutes, on one device; a new code replaces the last one. No user ID: the code tells ServiceNow who it is.
- `POST boot/pin/{claimCode}` (Bearer claim token) body **`{ "techCode": "123456" }`**:
  - 200 `{ "status": "menu", "menu": { ..., "startedBy": "<the technician>" } }`; the code is used up.
  - 401 `bad_code` with `triesLeft` (wrong, expired or already used).
  - 429 `locked`: this claim's tries are used up (say hello again), or more than 20 wrong codes on the whole instance in 15 minutes
    ("Tech codes are paused for a few minutes"; the claim QR still works). `Retry-After` in seconds.
  - The old `{ "user", "pin" }` body still answers, for boot images built before this draft only.
- Splash input: `{ "n": 8, "action": "code", "techCode": "123456" }` replaces the `pin` action; the code lives only in that file
  for a quarter second and is never logged, as the PIN was.

### Menu object additions
- `sequences[].join`: `"entra"` or `"domain"` (Hybrid finishes show as Domain join); `windows` is the release label
  ("Windows 11 25H2", or "Newest Windows 11" for a sequence that follows new releases). Show both as tags.
- `device`: `{ "known": true, "lastName": "NYC-LPF4XK2M1", "lastImaged": "2026-03-14T15:02:00Z" | null }`. Known devices get the
  Reimage note ("Reimaging NYC-LPF4XK2M1 ... It keeps its name and owner"). "Name in Use" is gone (Nick: active devices are
  reimaged all the time); `name_in_use` can still come back from Start for a different device's name, shown as a message.
- `userFiles`: `{ "offered": true, "owner": "<last user>", "why": "Last used by ... (IntuneSync)" }`. The User Files switch is on
  by default when offered, and shown greyed with `why` when not.

### POST boot/menu/{code}/start
- Body adds **`"keepUserData": true | false`**. True needs `userFiles.offered`: the job's owner becomes that last user, and the job
  gets the variable `KeepUserData=true` (in `plan.variables`). 409 `no_user_files` (no earlier user known), 409 `owner_changed` (an
  owner was typed who is not the last user). Show the message on Device Details.
- The erase note reads "This erases every internal drive" and names the drive Windows goes on (the device knows its drives).


## Contract draft 6 (laptop, 2026-11-06, BUILT on ServiceNow dev; device side for the test machine): personal tech codes replace the global tech password

Nick, 2026-11-06: "What if we had tech's make there own code that can be changed every 90 days and its per user based? ... if not
set they can use the 5 minute code", then: "It should notify the user in the portal before expiration and should also say in the
boot image if used or expired or about to expire for that tech. This way instead of global passwords it will be tracked under each
image. This solves the mass imaging problem. They can line them up and use there own TECH code. The password expiration timeframe
of 90 days can be a changeable variable in the settings. We should also as admins be able to add vendors or contractors a tech code."

Nick approved the mockup (`docs/mockups/nimbus-tech-codes.html`) the same day; the ServiceNow side was built and tested on dev
on 2026-11-06 (section "Built on ServiceNow dev" at the end). What existed before: the draft 4 user ID and PIN path (`POST boot/pin/{code}`
with `{ user, pin }`, HMAC on a `u_intune_img_access` row of kind pin, 6 to 8 digits, repeats and runs refused, per-user lock,
`POST /v1/tech/pin`), the 5-minute code, the global tech password (Settings, Access), the per-device lock (5 wrong in 15 minutes,
IT alert) and the instance budget (20 wrong in 15 minutes pauses codes).

### The personal tech code (code only, revised the same day)
Nick, 2026-11-06: "They dont need the user ID typed in, just the code. That code is assigned to them in SNOW, in SNOW they can
change or update it. They shouldnt need to type a user ID."
- **Code only, no Tech ID.** The code alone says who it is, like the 5-minute code. The length tells them apart on the same screen:
  6 digits is a 5-minute code, 10 digits is a personal code (shown and typed as two groups of five, 48291 57306).
- **ServiceNow makes the code** (random, unique across every technician and vendor) and shows it on Imaging Overview, My Tech Code.
  **New Code** changes it at any time; the old one stops at once. Techs do not pick their own: a picked code could collide with
  someone else's, and "that code is taken" would reveal a working code. **Show My Code** shows it again to its owner only (kept
  encrypted for that, plus a keyed hash to find it at the device; never logged).
- **Why 10 digits:** with code only, a guess can match anyone's code. The instance budget (20 wrong codes in 15 minutes, then
  paused, with an IT alert) allows at most about 1,900 guesses a day; against 150 live codes that is about 1 chance in 100 per year
  of nonstop guessing at 10 digits, and that guessing pauses every code and alerts IT every 15 minutes, so it is seen at once. At 8
  digits it is about 1 in 12 a month.
- **Reusable on any number of devices until it expires** (the mass imaging case: line the devices up, each one gets the tech's
  code, each job records that tech). The bench memory (last site and sequence for 4 hours) makes each next device Enter, Enter.
- **Expires** `nimbus.techcode.expire_days` after it was made (Settings, default 90, 7 to 365). New Code starts a new period.
- **Warned before it expires** from `nimbus.techcode.warn_days` before (Settings, default 14): a banner on every Imaging page for
  that tech ("Your tech code expires in 9 days, on Nov 15. Get a New Code"), and on the device (below).
- **Checked live at every use:** the account is active and still holds the Technician role (site scope applied). A leaver's code
  stops that minute. An admin can reset or turn off anyone's code on Settings, Access.
- **Tracked per job:** `startedBy` is the tech, `startedWith` is `tech code` (personal), `5-minute code`, `claim`, `assigned`
  or `office menu`. The job page says "Started from the device menu by Pat Example with their tech code". My Tech Code lists
  the code's last 10 uses (job, device, time), so a tech can spot a use that was not theirs.
- **Also accepted on the Needs Attention screen** (Retry, Skip at the device), recorded the same way.
- **The 5-minute code stays** as the fallback for a tech with no code or an expired one; the claim QR stays.
- **The global tech password goes away:** once techs have codes, an admin removes it (Settings shows how many technicians have a
  current code). After removal only personal codes, 5-minute codes, claims and assignments start jobs.

### Vendors and contractors (admin)
- Settings, Access, **Vendor and Contractor Codes**: Add with name, company, optional email and phone, sites allowed, optionally
  which task sequences, and an end date (required, at most the expiry period).
- Their code is 10 digits made by ServiceNow like everyone's, shown to the admin to hand over (never emailed). New Code makes a new
  one. Turn Off ends it at once.
- Their jobs say "Started by Sam Vendor (Acme Services, contractor), code issued by <admin>". Expiry warnings go to the admins.

### Device (test machine, after the mockup)
- The code screen stays one field. 6 digits is a 5-minute code, 10 digits a personal code; the boxes grow to 10 as the tech types
  past 6 (or one field shown as 5 and 5). No Tech ID field.
- `POST boot/pin/{claimCode}` body `{ "techCode": "4829157306" }` (exists; hello already allows up to 12). New in the 200 answer,
  next to `menu`: `"techCode": { "name": "Pat Example", "kind": "personal", "expiresOn": "2027-02-04", "daysLeft": 90, "warn": false,
  "lastUsed": { "at": "...", "device": "NYC-LPF4XK2M1" } }`. The menu shows "Signed in as Pat Example. Code good until Feb 4" and,
  when `warn`, amber "Your tech code expires in 5 days. Get a new one in ServiceNow, My Tech Code."
- New `401 expired` (the code was right but has expired): "Your tech code expired on Nov 1. Get a new one in ServiceNow, or use a
  5-minute code." Only a right code gets this answer; a wrong one is `bad_code`.
- Lockouts and the device's code file rule (a quarter second in the RAM disk, never logged) stay as they are.

### Built on ServiceNow dev (laptop, 2026-11-06)
Where the build differs from the text above, this is what is live:
- **Storage:** one `u_intune_img_access` row per technician (kind `techcode`; kind `vendor` for vendors and contractors), separate from
  the kind `pin` row of the 5-minute code. Fields: `u_code_hash` (HMAC-SHA256 of `techcode:<code>` with the claim pepper), `u_code_copy`
  (password2 holding the code XOR a key stream derived from the pepper, the row and a nonce; only Show My Code opens it, for its owner),
  `u_code_made`, `u_code_by`, `u_code_uses` (last 10), and for vendors `u_vendor_name`, `u_vendor_company`, `u_vendor_email`,
  `u_vendor_phone`, `u_sites`, `u_sequences`, `u_ends_on` (the end of their last day). Jobs: `u_started_with` (personal, vendor,
  userpin, five_minute, global, office, lab), `u_tech_code` and, for a vendor, `u_started_by` (their name, company and the issuing
  admin, saved at Start). Claims: `u_menu_code` and `u_menu_code_made`, so New Code, Reset or Turn Off in ServiceNow also stops a device
  menu already opened with the old code; `u_menu_source` `userpin` for the old `{ user, pin }` body (`pin` is the 5-minute code).
- **The code rows are hidden** by a query business rule, "Nimbus: tech code rows stay hidden" (`business_rules/codeRowsHidden.js`): rows
  of kind techcode and vendor never come back from a list, a form, an export, a report, the Table API (list, direct GET or a dot-walk
  such as `u_tech_code.u_code_hash` from a job), for anyone, admins included. Only IntuneImagingMenu reads them, through
  `IntuneImagingMenu.accessGr()` (setWorkflow(false)). Checked live on dev on 2026-11-06. The six field ACLs (read denied on the hash
  and the copy, vendor email and phone admin only) are a second layer that **waits for Nick's import** of
  `servicenow/dist/Nimbus_acls_2026.11.06.1.xml` (built by `nim_build_updateset.js`; `servicenow/acl_background_script.js` is the
  security_admin fallback). Until then `nim_push --check` reports those 6 ACLs missing.
- **Last uses belong to the code, not the row:** each use carries the made time of the code it was typed with, so after New Code, Reset
  or Turn Off the owner card, Settings, Access and the device's `lastUsed` start empty.
- **One code row per technician:** the first New Code makes the row with a sys_id taken from the user's, so a double click or two tabs
  cannot make a second row with its own live code (the database refuses the second insert).
- **Days are counted in the system time zone** (US/Central on dev) for everyone: expiry days, `expiresOn`, `daysLeft` (whole calendar
  days, at least 1 while the code works) and a vendor's end. Settings sends the picked end day (`endsOn`, yyyy-MM-dd); ServiceNow checks
  it is today at the earliest and today plus `expire_days` at the latest, and the code stops at the end of that day.
- **Expiry:** personal codes stop `nimbus.techcode.expire_days` after `u_code_made`, counted live, so a changed number applies to every
  code. Vendor codes stop at the end of their end date (at most that many days ahead when added). Warned `nimbus.techcode.warn_days`
  before (1 to 60, fewer than a code lasts).
- **Technician endpoints:** `GET /v1/tech/techcode` (state, never the value: none, current, warn, expired or off, made, expires, days
  left, sites, last 10 uses), `POST /v1/tech/techcode/show` (the value, owner only, while it works), `POST /v1/tech/techcode/new` (a new
  code, the old one stops at once). Audit lines in the system log name the event and the person, never the value.
- **Admin endpoints (Settings, Access):** `GET /v1/admin/techcodes` (every technician with code state, sites and last use; the vendors;
  "N of M technicians have a current code"), `POST /v1/admin/techcodes/{id}/reset` (the code stops; the technician makes a new one),
  `/off` (stops it, and a technician cannot make another until `/on`; for a vendor, New Code turns it back on), `/on`,
  `POST /v1/admin/vendors` (name, company, optional email and phone, sites, optional sequences, `endsAt`; answers the code once) and
  `POST /v1/admin/vendors/{id}/code` (a new code, shown once; refused after the end date). Nothing is ever deleted.
- **Device answers:** hello `techCode` adds `personalLength: 10`. The 200 answer's `techCode` also carries `expiresAt` and `text` (the
  sentence for the signed-in card, already worded by ServiceNow). The expired answer is `401 expired` with `expiredOn`, `expiredAt` and
  `kind`; it does not count as a wrong try. On the Needs Attention screen the answers are `403 expired` and `403 not_allowed` (site scope).
- **Site scope:** a technician's grant sites apply at Start and at Retry or Skip; a vendor's menu lists only their sites (no typed new
  site) and, when set, their task sequences. On the Needs Attention screen a vendor code also only covers jobs of those task sequences
  (`403 not_allowed` otherwise).
- **Job page:** "Started from the device menu by <name> with their tech code, at site CHI."; vendors "<name> (<company>, contractor)
  with their tech code, issued by <the admin who made the code>, at site CHI." (read from the job, so a later New Code by another admin
  never changes it); also "with their user ID and PIN", "with a 5-minute code", "with the global tech password", "on the office
  network", each ending ", at site <code>.". Needs Attention events read "Retry pressed on the device by <name> with their tech code"
  (or "with a 5-minute code").
- **Pages:** Overview has My Tech Code (state chip, masked code, Show My Code and Hide, New Code confirmed in the page, made, last used,
  where it works), 5-Minute Code and Where My Code Was Used. Every Imaging page shows the amber banner from the page itself (two small
  queries in the chrome, no extra call). Settings, Access has Tech Codes (the two numbers, the meter, the global tech password with
  Change and Remove, the technician list with Reset, Turn Off and Turn On) and Vendor and Contractor Codes. The global tech password
  stays until an admin removes it.

## Contract draft 7 (laptop, 2026-11-09, BUILT on ServiceNow dev; device side for the test machine): scan to unlock
For bulk imaging: the tech scans the claim QR code with the phone app (signed in as them) and finishes on the device, in place of
typing a tech code. They still pick the task sequence, the site (a typed new site included, when their scope allows) and the rest
on the device. Tech codes, the global tech password and a claim in ServiceNow or the phone keep working exactly as before.

### POST tech/claims/{code}/unlock (phone app, technician role)
- No body. `{code}` is the 6-character claim code (the dash is optional).
- 200: `{ "unlocked": true, "serial": "...", "deviceName": "LAB-L1092107221", "model": "21HD", "expiresInSeconds": 899,
  "menuOnDevice": true, "unlockedBefore": null }`. `deviceName` is the name the device's menu suggests first for this tech (their
  bench site, else the naming rule), or "" while the site is UNK. `menuOnDevice` false: the device's boot image is older than ui 3,
  so it keeps its code screen; the tech types their tech code there, or claims the device from the phone. `unlockedBefore`: the
  name of another tech whose scan or tech code had opened this device's menu, now replaced (the newest scan wins), else null.
- Errors (the same as `GET start/code/{code}`): 400 `bad_request` "A code is 6 letters and digits, like K7Q-4MZ"; 404 `not_found`
  "No device is showing that code. Check it on the screen; codes change every 15 minutes."; 409 `already_started` "This device
  already started. Find it under Jobs."; 410 `expired` "That code expired. The device shows a new one; type that."; 403 `forbidden`
  without the Nimbus Technician role (or an inactive account); 401 when not signed in.
- On the claim: `u_menu_source` scan ("Phone scan"), `u_menu_user` the tech, `u_unlock_log` one line per scan, newest first
  ("2026-11-09 21:08 UTC: Unlocked by <name> with a phone scan, replacing <name>.").

### The gate: POST boot/hello `"ui": 3`
- `ui: 3` means the boot image also understands the claim poll's `status: menu` below. ServiceNow keeps the hello's ui on the claim
  (facts.ui). Everything else about ui 3 is the same as ui 2.
- Why a gate: today's bootstrap (Start-Nimbus.ps1, Wait-ForMenu and Wait-ForClaim) acts only on `claimed` and keeps polling on
  anything else, so it would not break, but it would sit on the code screen while the phone says the device is unlocked.
- **Rule:** the claim poll answers `status: menu` only to a claim whose hello said ui 3 or later. A ui 2 (or older) device keeps
  getting `waiting`, the scan stays recorded on the claim, and a tech code typed on the device or a claim from the phone or
  ServiceNow works as before (proven on dev 2026-11-09).

### GET boot/claim/{code}: new status menu (ui 3 only)
- While the claim is open and unlocked by a scan: `{ "status": "menu", "expiresAt": "...", "menu": <the same menu object
  boot/pin returns for that tech, with naming.siteTypable, bench and waitingJob>, "techCode": { "name": "<name>", "kind": "scan" } }`.
- Checked live on every poll: the tech is still active and a Nimbus Technician, and the device menu is on. If not, the poll answers
  `waiting` again (and `boot/menu` and `boot/menu/{code}/start` answer 403 `pin_required` "The phone scan no longer works here.
  Scan the code again, or enter a tech code."). Their site scope applies to the typed site and at Start, as for a tech code.
- The answer repeats on every poll until Start, a claim, a tech code or the code's expiry. Show the menu on the first one and keep
  polling for `claimed` as on the code screen; a later `menu` with another `techCode.name` means another tech scanned (update the
  signed-in line). `GET boot/menu/{code}` also carries `techCode { name, kind: scan }` for a scan.
- Start is the usual `POST boot/menu/{code}/start`; a job set up in advance for this serial is taken over as in (19).

### Device screen (test machine)
- On `status: menu` from the poll: switch from the code screen to the menu, with the signed-in line "Unlocked by <name> with a phone
  scan." in place of the tech code card. The code field and the QR stay usable, so a tech code still works.
- Job page and audit: `u_started_with` scan; "Started from the device menu by <name> with a phone scan, at site XYZ."; the job event
  reads "Started from the device menu by <name> with a phone scan (site XYZ, from ...)".

## Contract draft 8 (laptop, 2026-11-13, BUILT on ServiceNow dev): "Are you sure?" on unusual picks (29c)
Each `menu.sequences[]` may carry `confirm`: plain words the device shows on Start, which then needs Enter twice. Absent when the pick is usual. Rules (lab devices compared with lab jobs, real ones with real jobs; Ready means state Ready or Closed):
- Windows 10 (release W10...) on a model (maker and model) with no Windows 10 Ready job in the last 180 days: "No 21NXTEST01 has been imaged with Windows 10 in the last 180 days. Are you sure you want Windows 10 on this device?"
- Hybrid at a site where most of the last 90 days' Ready jobs (at least 3) were cloud only, or the other way round: "Most devices imaged at NYC in the last 90 days were set up cloud only (Microsoft Entra), not hybrid. Are you sure you want a hybrid (domain) join?" / "... were joined to the domain (hybrid). Are you sure you want this device cloud only (Microsoft Entra)?"
- Wipe and Retire on a device with a Ready job in the last 30 days: "This device was imaged 12 days ago (IMG0001234), so it may be in use. Wipe and Retire erases it for good. Are you sure?"
One query per rule, only when a listed sequence needs it. A failure never breaks the menu (no `confirm`).

## Contract draft 9 (laptop, 2026-12-01, BUILT on ServiceNow dev; device side for the test machine): the scheduled job at the device (HANDOFF 71)

- Every menu answer carries `menu.scheduledJob`: null, or `{ number, sequenceId, sequence, scheduledBy, scheduledAt, site, deviceName, owner, ticket, software, wipe, startable, why }` for the serial's waiting serial assignment.
- `POST boot/menu/{code}/start { scheduledJob: "<number>", replace: false }` hands over that same job (assignment used, its sequence, site, owner, ticket and software kept). 409 `scheduled_job_gone`, 403 `not_allowed` (with `why`). A wipe still needs `confirmSerial`.
- Older start screens: `bench` and `naming.site` preselect the scheduled job; another sequence with `replace: false` answers `existingJob` with `state: "scheduled"`, `scheduled: true`; `replace: true` carries its site, owner, ticket and software into the new job and ends it as replaced.
- Start screens show it first as Scheduled for This Device (one key to start).
