# Nimbus production readiness (draft 1, 2026-12-04)

The owner, Friday 2026-12-04: "I want all this fully functional before next week, we will be migrating imaging to
production with all prebuilt task sequences we made. So its important we test test test and finish the UI!"

Imaging goes from dev straight to Prod (no TEST stop, owner 2026-11-13). Prod changes only through the update set the
owner imports, plus `servicenow/acl_background_script.js` as the fallback for ACLs. This document is the status, the
must-haves, the test matrix and the runbook. The owner's one-page summary is `docs/mockups/nimbus-prod-readiness.html`.
The test machine's share of the test matrix is HANDOFF (83).

Sources: the code and commits up to c177810, HANDOFF (58) to (82), and read-only REST checks on dev on 2026-12-04
(`GET /v1/sequences`, the job, version, media, setting and credential tables; names only, never values).

**Strict rule for this page:** Done means built and proven on a real device (or, for a page, clicked through in the
browser). Done, not device-proven means built and proven on lab VMs or by REST only. Not done means not built, not
finished, or switched off.

---

## 1. Feature status

Real jobs on dev: 95 on real hardware (lab serials left out), 76 Ready, 19 Cancelled, none open. The newest real job is
IMG0001452 (2026-12-03, Lenovo 21FB, Hybrid v17, claimed with a code, engine 0.14.36).

| Feature | Status | Evidence | What is left |
|---|---|---|---|
| Bench menu on the office network (no code) | Done | 49 real jobs, newest IMG0001212 (v13) | Prove once on v17 (code-free path has not run since v13) |
| Personal tech code at the device | Done | IMG0001425, 1426, 1427 (v16), 14 real jobs | Techs get new codes on Prod (codes are per instance) |
| Vendor or contractor code | Done | IMG0001418 (MEX, v16) | Vendor codes re-issued on Prod |
| Global tech password | Done | IMG0001218, 1221, 1222 (v12) | Set a new one on Prod, or leave it off |
| Phone scan unlock (app) | Done | IMG0001346, 1347 (v16) | Depends on the phone app reaching Prod (section 4.10) |
| Claim (QR and short code) | Done | IMG0001432, 1434, 1443, 1445, 1452 (v17) | None |
| Scheduled job (assigned before boot) | Done | IMG0001435, 1441, 1444 (v17) | None |
| Scheduled job card at the menu, one key (71) | Done, not device-proven | Lab IMG0001447; start screens 0.9.24 in engine 0.14.36 | One real scheduled job started from the card |
| Default task sequence preselected (78a) | Done, not device-proven | Server side live; device preselect asked in (78a), not confirmed | Test machine confirms; one real menu start |
| Start Over, undo before the wipe | Done | Proven in (64), (68); real claims since | None |
| Bulk Imaging (batches up to 100) | Done, not device-proven | Server and page on dev; REST proof BAT0000005, BAT0000007 (all lab, cancelled) | Device line "Batch for a technician" (81) not built; no lab batch to Ready; no real batch |
| Task sequences and the editor | Done | 4 real versions approved and run on real devices | UI click-through of every editor screen |
| Windows builds (catalog, New, Testing, Approved) | Done | Daily catalog job; 25H2 and W10 22H2 run on real jobs | Approve the same builds on Prod |
| Driver packs | Done | 17 real models imaged, 22 pack rows | None (packs come from the makers) |
| BIOS settings and passwords | Done | Never stops a job since 0.14.22; Dells fixed in 0.14.21 | None |
| Entra join (Entra only) | Done, current version not device-proven | Real Entra jobs up to IMG0001269 (v13); v14 (approved 11-13) has no real job | One real Lenovo and one real Dell on v14 |
| Hybrid join (offline domain join) | Done | v17: IMG0001432 to 1452, 8 of 8 Ready | None |
| ConfigMgr client (Hybrid) | Done | IMG0001435, 1441 installed by itself (0.14.33+), 81 MB package v3 | None |
| AD object move to Newly_Imaged | Done, not device-proven | (76e): no real move since IMG0001369 failed | Watch the next real move (not blocking) |
| Enrollment package (provisioning package) | Done | Every Entra and Hybrid job | It expires in January (see renewal) |
| Enrollment package renewal | Not done | ServiceNow side being built today (82); server side (54) unanswered | Test machine: (54) contract, sign-in prototype, icd.exe build |
| Dashboards and the kiosk sequence | Done, not device-proven | Dashboards list and page live; lab IMG0001450, 1451 (plan only) | Virtual Taskboard v1 awaits approval and must move to references (79g); no real kiosk |
| Wipe and Retire | Done, not device-proven | Real "Wipe and Retire" v1 approved 11-06; lab IMG0001054 (Oct 10) only; 0 real jobs | Lab run on engine 0.14.36, then one real retired device |
| Enrollment repair | Not done (switched off) | ServiceNow side live, page switch off; device steps not confirmed built (80) | Stays off for Prod |
| Offline media | Not done (planned) | docs/18-offline-media.md draft 3; server M1 build lane only | After Prod (production gives the sticks out) |
| Insights, Status, Overview | Done, not clicked through | Redesign built (48ab642, fe80169) | Laptop click-through, desktop and phone |
| Alerts and auto resolve | Done | Error groups resolved by real-job proof (e1a3216, cf81574), (75d) | None |
| Suggested subnets, learned addresses | Done | Learned the two company egress addresses from real jobs | Prod starts empty; copy typed office addresses (4.5) |
| Model learning (rules) | Done | Rules from s6 and s13, counts from real jobs (68f) | Rows copied to Prod or relearned |
| Models admin page | Not done | Mockup only (e75583b) | Can wait |
| Screenshots (Screen panel) | Done, not device-proven | Proven on lab VMs (64) | Check one real job's Screen panel |
| Power cut and restart pickup | Done, not device-proven | Lab IMG0001448 (cut in Apply Windows), restart pickup (64), (68a) | Lab runs at every phase (HANDOFF 83) |
| Remote reimage through Azure Boot | Done, not device-proven | QEMU Secure Boot lab (65a); Azure Boot test switched off (75f) | Not for week 1 |
| Boot media | Done | Boot 1.9.0 (dev) Current; 1.10.0 waiting | A Prod boot image (environment prod) must be built (4.8) |
| Phone app Imaging tab | Done | Routes live since 11-06; real scans above | The app's Prod build must have the tab (4.10) |
| Nimbus Bolt (stick writer) | Not done by us | A colleague builds it (E:\NimbusBolt) | Prod needs only the ISO download (4.9) |

---

## 2. Must have for Prod next week, and what can wait

Target: freeze Tuesday Dec 8, import Wednesday Dec 9 evening, first real Prod jobs Thursday Dec 10 (the owner picks
the day, decision D1). Owners: **Owner** (Nick), **Laptop** (this machine, ServiceNow), **Test** (TESTPC, devices and
Nimbus Server), **Techs** (real devices).

### Must have

| # | Must have | Owner | By | Why |
|---|---|---|---|---|
| M1 | The update set builder ships **every** Nimbus record: today it leaves out the 19 `intune_imaging_*` UI pages, the 2 scheduled jobs ("Nimbus: status check", "Nimbus: Windows catalog check") and the `intunesync.addons` menu entry; its version (2026.11.06.1) is a month old | Laptop | Mon Dec 7 | Without them Prod gets tables and REST but no pages, no menu and no status checks. **Built 12-04** (2026.12.08.1, 4.0): pages and jobs in the set, the menu as a merge script |
| M2 | A preview-only dry run of the update set on TEST (cloned from Prod tonight, 12-04 22:00): Preview, read every problem, do not commit | Owner, Laptop | Tue Dec 8 | TEST is a fresh copy of Prod, so its Preview shows Prod's collisions before Prod sees them. No imaging runs on TEST |
| M3 | The data move package: the approved real sequences and versions, their 9 content items, the Current engine row, approved Windows builds, sites and subnets, access rows, model rules, dashboards, variables, as XML that keeps dev's sys_ids; no lab rows | Laptop | Tue Dec 8 | Task sequences, content and the default sequence id are data, not update set records. **Built 12-04** (4.0): a background script loader with a dry run, proven on dev (all Present) |
| M4 | Nimbus Server topology for Prod decided and set up: one server per instance (it pins one ServiceNow signing certificate and reads one requests container) | Owner (decide Mon), Test (set up Wed) | Wed Dec 9 | Every Hybrid join file, driver pack link and boot image build comes from it |
| M5 | A Prod boot image (environment prod, the Prod API address) built and proven to the Prod menu, and the Azure Boot plan (4.8) | Test | Thu Dec 10 morning | Today's 1.9.0 and every USB stick talk to dev |
| M6 | Secrets typed on Prod by hand (4.6) | Owner | Wed Dec 9 | Never copied from dev; dev holds TEST-ONLY values for some |
| M7 | Real sequence proofs on lab VMs at every phase, with power cut and restart cases (HANDOFF 83) | Test | Mon Dec 7 | Proves every prebuilt sequence on engine 0.14.36 before it moves |
| M8 | Real device proofs on dev: Windows 11 Entra v14 on a Lenovo and a Dell, Hybrid v17 on each model family planned for week 1, one code-free bench start, one scheduled card start | Techs | Tue Dec 8 | v14 never ran on a real device; v17 is proven on 3 model families only |
| M9 | UI click-through of every Nimbus page, desktop and phone and in the app, with fixes | Laptop | Mon Dec 7 | "Finish the UI"; several pages were rebuilt this week |
| M10 | Bulk Imaging: either the device line (81) built and a lab batch to Ready, or the Bulk Imaging menu row hidden on Prod until it is | Test, Owner | Mon Dec 7 | A batch on Prod must not be its first run |
| M11 | Technician access on Prod: groups and people with the Nimbus roles, and new personal tech codes for every tech | Owner | Thu Dec 10 | Codes and access are per instance |
| M12 | A cutover window with no dev job open, and the rollback in 4.13 rehearsed in words | Owner, Laptop | Wed Dec 9 | Jobs in flight finish on the instance that started them |

### Can wait (after the move)

| Item | Why it can wait |
|---|---|
| Enrollment package renewal (82) | The package in use is valid into January; must be done before it expires, on Prod, not before the move |
| Wipe and Retire on real devices | Not needed to image; ship it with the menu off until a real proof (D5) |
| Virtual Taskboard and kiosk dashboards | Not proven on a device; needs service accounts decided (79i); ship after one real kiosk |
| Windows 10 22H2 (Entra) v6 | Menu off on dev, never run on a real device in its current version |
| Enrollment repair | Switched off; device side not proven |
| Offline media | Planned; production is where sticks are given out, so it follows the move |
| Models admin page | Learning works without it |
| Azure Boot remote reimage on real hardware | Switched off since (47); USB and the bench cover week 1 |
| Boot image 1.10.0 | Sticks already take start screens 0.9.24 from engine 0.14.36 |
| Imaging menu placed right after Hardware on Prod | Needs IntuneSync's 12-03 menu change in its Prod line; until then Imaging shows at the end of the menu |
| AD move rights (76e) | The device images fine; only its old OU stays |

---

## 3. Test matrix

### 3a. Real task sequences on dev (`GET /v1/sequences`, 2026-12-04)

| Sequence | Version | Finish | Menu | Real jobs Ready (this version) | Ships to Prod |
|---|---|---|---|---|---|
| Windows 11 25H2 (Hybrid), the default | v17 approved 11-30 | Hybrid | On | 8 of 8: IMG0001432, 1434, 1435, 1441, 1443, 1444, 1445, 1452 | Yes |
| Windows 11 25H2 | v14 approved 11-13 | Entra | On | 0 (v13: IMG0001250, 1267, 1269) | Yes, after M8 |
| Windows 10 22H2 (Hybrid) | v4 approved 11-30 | Hybrid | On | 0 (v2: IMG0001289, 1291) | Yes, after one real job |
| Windows 10 22H2 | v6 approved 11-13 | Entra | Off | 0 (v1: IMG0001082) | Decision D6 |
| Wipe and Retire | v1 approved 11-06 | Wipe | On | 0 (lab IMG0001054, Oct 10) | Decision D5 |
| Virtual Taskboard | v1 awaiting approval | Entra | On | 0 | Decision D7 |
| Windows 11 25H2 (Azure Boot test), (Drivers at first boot test), 25H2ET, 26H2, Dev hello path test | various | Entra | Off | Test sequences | No |

Every lab sequence (51 rows with Lab on) stays on dev.

### 3b. Paths (every path on every shipping sequence)

| Path | Proven on real devices | Lab proof still asked (Test) | Real proof still asked (Techs) |
|---|---|---|---|
| Bench menu, office network, no code | IMG0001212 (v13) | Each shipping sequence | One on v17 |
| Menu after a personal tech code | IMG0001425 to 1427 (v16) | Each shipping sequence | One on v17 |
| Menu after a vendor code, global password, phone scan | IMG0001418; 1218 to 1222; 1346, 1347 | One each on v17's lab twin | None needed for week 1 |
| Claim, QR or short code | v17 above | Each shipping sequence | None |
| Scheduled, assigned before boot | IMG0001435, 1441, 1444 (v17) | Each shipping sequence | None |
| Scheduled card at the menu, one key | None (lab IMG0001447) | Each shipping sequence | One real |
| Bulk Imaging batch | None (REST only) | (81e) batch of 3 to Ready, Cancel One mid-step, Cancel Batch | One small real batch (2 or 3) before it is offered |

### 3c. Makers and model families seen in real jobs

| Maker, model (job table) | Real Ready jobs | Newest proof | Proven on v17 |
|---|---|---|---|
| Dell Pro 5 14 (P514260) | 17 of 21 | IMG0001444 (v17) | Yes |
| Dell Pro 5 16 (P516260) | 3 | IMG0001269 (Entra v13) | No |
| Dell Pro Precision 7 16 (PW716260) | 3 | IMG0001295 (v15) | No |
| Dell Pro Precision 9 T2 (PW9T2260) | 1 | IMG0001281 (v14) | No |
| Lenovo 20L8 | 18 of 21 | IMG0001182 (Entra v9) | No |
| Lenovo 20LA | 21 of 23 | IMG0001346 (v16) | No |
| Lenovo 20LC | 1 of 2 | IMG0001110 (Entra v6) | No |
| Lenovo 20QS | 0 of 1 | IMG0001369 cancelled | No |
| Lenovo 20SQ | 2 | IMG0001445 (v17) | Yes |
| Lenovo 21FB | 2 | IMG0001452 (v17) | Yes |
| Lenovo 21HE | 1 | IMG0001426 (v16) | No |
| Lenovo 21MM | 1 | IMG0001347 (v16) | No |
| Lenovo 21MQ (T16 Gen 3) | 1 | IMG0001418 (v16) | No |
| Lenovo 21QD | 1 | IMG0001076 (Entra v5) | No |
| Lenovo 21QG | 0 of 1 | Cancelled | No |
| Lenovo 10SK (desktop) | 1 | IMG0001195 (v12) | No |
| Lenovo 11U6 (desktop) | 3 | IMG0001294 (v15) | No |

Drivers and BIOS come from the engine, which is the same for every version, so an older version's Ready still counts for
drivers and BIOS. What v17 adds per model is the ConfigMgr client timing and the newer first-boot steps: the techs
should image at least one device of each family planned for week 1 on v17 (and one Lenovo and one Dell on Entra v14)
before the move. A model not proven before the move is imaged on Prod with a tech watching the first one.

### 3d. Who proves what

| Who | What | Where it is tracked |
|---|---|---|
| Test machine, lab VMs | Every shipping sequence's lab twin (or the real version with a lab serial, if ServiceNow allows it) on every path in 3b; power cut in Apply Windows, in drivers, in first boot and during the ConfigMgr install; a restart during first boot; the network pulled during the join (must stop at Needs Attention, Retry joins); the batch (81e); the repair proof (80b); the renewal (82) | HANDOFF (83) results table |
| Techs, real devices | 3c families on v17, Entra v14 on a Lenovo and a Dell, one code-free bench start, one scheduled card start, Windows 10 Hybrid v4 once, one small batch | Job numbers posted in HANDOFF by the laptop |
| Laptop, browser | Every page at 1366 x 900, phone, and inapp=1: Overview, Status, Insights, Image a Device, Bulk Imaging, Jobs, Job, Sequences, Sequence editor, New sequence, Steps, Content, Media, Enrollment Package, Dashboards, Wipes, Settings (every tab), Claim, Enrollment Repairs (switched off view) | Commits and HANDOFF |

---

## 4. The migration runbook

### 4.0 The owner's step by step (M1 and M3 built 2026-12-04)

Everything below runs on Prod in the browser, signed in as an admin. The files are on the laptop in
`E:\IntuneSync-Imaging\servicenow\dist\` (not in git; the laptop rebuilds them at the freeze, step 0). Every script is a
background script: System Definition, Scripts - Background, paste the whole file, Run script. Every script starts in
dry-run mode and only reports; you change one line to make it write.

| File | What it is |
|---|---|
| `Nimbus_addon_2026.12.08.1.xml` | The update set (1,114 records): 3 roles and 2 role links, 20 tables with 283 fields, 283 labels, 28 choice lists, the IMG and BAT numbers, 23 Script Includes, 5 business rules, the nimbus REST API with 142 resources, 105 ACLs with 113 role links, the 19 `intune_imaging_*` pages exactly as dev serves them, the 2 scheduled jobs, 83 setting names with no values |
| `Nimbus_addon_2026.12.08.1.manifest.json` | Every record in the update set: table, update name, sys_id |
| `Nimbus_acls_2026.12.08.1.background.js` | The roles and ACLs as a background script, for when the ACLs do not commit from the update set |
| `Nimbus_menu_2026.12.08.1.js` | Adds the three Imaging menu sections (Imaging, Imaging Setup, Imaging Admin: ids `nimbus`, `nimbus_build`, `nimbus_admin`) to the IntuneSync menu by merging them into `intunesync.addons`; every other add-on's entry is kept |
| `Nimbus_data_2026.12.08.1.js` | The data move: the shipping task sequences and versions, content, engine, Windows builds, sites, variables, model rules, driver packs and the default sequence (101 records and 1 setting value, dev's sys_ids kept) |
| `Nimbus_data_2026.12.08.1.manifest.json` | Every record in the data move, the blob files the content rows point at, and what was left out |

0. **Laptop, at the freeze (Tue Dec 8):** `node servicenow/tools/nim_push.js --check --dev` (no drift), then
   `node servicenow/tools/nim_build_updateset.js`, `node servicenow/tools/nim_push.js --acl-script servicenow/dist/Nimbus_acls_<version>.background.js`
   and `node servicenow/tools/nim_build_datamove.js --dry-dev` (the dry run against dev must say "would insert 0,
   conflicts 0, failed 0"). Rebuild with a new version (`servicenow/addon.json`) if anything changed after 12-08.
1. **Update set.** System Update Sets, Retrieved Update Sets, Import Update Set from XML, pick `Nimbus_addon_2026.12.08.1.xml`.
   Open it, Preview Update Set. Read every problem: a problem on a Nimbus record (`u_intune_img_*`, `IntuneImaging*`,
   `intune_imaging_*`, `x_intune_imaging*`, the nimbus API) can be accepted; a problem on anything else: stop and ask.
   Commit Update Set.
2. **ACL script, only if needed.** If the Preview or the commit skipped `sys_security_acl` records, or a user without a
   Nimbus role can still open a `u_intune_img_*` list: elevate to security_admin, run `Nimbus_acls_2026.12.08.1.background.js`
   (it also grants Nimbus Admin to you and to the account named in `nimbus.deploy.user`).
3. **Menu.** Run `Nimbus_menu_2026.12.08.1.js` as it is: it prints each Nimbus section it would add or replace and how many other
   add-on entries it keeps. To keep Bulk Imaging out of the menu (D10), set `var HIDE_PAGES = ['intune_imaging_bulk'];`.
   Then set `var DRY_RUN = false;` and run it again. Reload an IntuneSync page: the Imaging sections show at the end of the menu.
4. **Data move, dry run.** Run `Nimbus_data_2026.12.08.1.js` as it is. Every record must say "Would insert"; the summary must
   show 0 conflicts and 0 failed. A conflict means Prod already has a row with that name under another sys_id (for
   example the catalog job made a Windows build first): stop and ask, never delete it. To ship Wipe and Retire (D5) or
   Windows 10 22H2 Entra (D6), set `wipe` or `w10entra` to true in `var INCLUDE`.
5. **Data move, write.** Set `var DRY_RUN = false;` and run it again: "inserted 97" (more with the optional groups),
   0 failed. Run the dry run once more: everything reads Present.
6. **Approve the versions (D3).** The versions arrive as Awaiting Approval and no sequence has a current version yet, so the
   menu lists nothing until this step: Imaging, Task Sequences, open each shipping sequence, Approve its version (Windows 11
   25H2 (Hybrid) v17, Windows 11 25H2 v14, Windows 10 22H2 (Hybrid) v4, plus v1 Wipe and Retire or v6 Windows 10 22H2 if
   shipped). Approving makes it current. The default sequence setting already points at Windows 11 25H2 (Hybrid).
7. **Roles, secrets, settings, server, boot image:** 4.3 step 4, 4.6, 4.5, 4.7 and 4.8, then the checks in 4.11.

What the update set never carries: setting values (only names, types and descriptions; the built-in defaults apply), any
`nimbus.state.*` row, credentials, variables, task sequences, lab rows, jobs, the menu property itself, and dev's deploy
account (the scheduled jobs arrive with Run as empty, so they run as the system). What the data move never carries: lab
and test sequences (Azure Boot test, Drivers at first boot test, Dev hello path test, 25H2ET, 26H2), Virtual Taskboard
(D7) and the only dashboard on dev (a test board), the one lab model rule, a duplicate driver pack row, boot image rows,
access rows, credentials, jobs, and every reference to a dev user or dev job (cleared). Content files stay in Blob; the
rows point at the same paths (listed in the data manifest), so if Prod gets its own containers (D2) the files are copied
first.

### 4.1 Before the freeze (Mon Dec 7)
1. Laptop: extend `servicenow/tools/nim_build_updateset.js` (M1) to add `sys_ui_page` for every `intune_imaging_*` page
   built by `nim_pages.js` (the same HTML and client script dev has), `sysauto_script` for the two scheduled jobs
   (active, same schedule), and the `intunesync.addons` property with only the "nimbus" entry merged (or a short
   background script that merges it, since the property also holds other add-ons). Keep its rules: only Nimbus
   records, dev sys_ids kept, ASCII and well-formed XML, scripts round-trip byte for byte.
2. Laptop: run the ES3 check and the Jelly checks (raw `&` and `<`, boolean attributes, `]]>`, page size) on every
   script and page; bump `servicenow/addon.json` to `2026.12.08.1`; build; read the manifest.
3. Laptop: `node servicenow/tools/nim_push.js --check --dev` must show no drift (what is on dev equals the files).

### 4.2 What the update set contains, and must not contain
- **Contains:** the 3 roles and role links; the 20 `u_intune_img_*` tables, fields, labels, choices and the IMG
  and BAT numbers; the Script Includes (`IntuneImaging*`); the `Nimbus:` business rules; the `nimbus` Scripted REST
  API and its resources; every ACL and its role links; the setting names and descriptions with **no values**; after
  M1 also the UI pages, the two scheduled jobs and the menu entry.
- **Must not contain:** any credential or setting value; any `nimbus.state.*` row; task sequences (they move as
  data, 4.4); lab sequences, lab media rows and `NIMTEST*` or `NIMCONTRACT*` data; jobs, events, claims,
  assignments, batches, secret releases; dev's own users or groups; anything of IntuneSync's. The builder refuses
  non-Nimbus records already; the laptop greps the XML for `NIMTEST`, `TEST-ONLY`, `Lab ` and the dev host name
  before it is handed over.

### 4.3 The import (Wed Dec 9, owner)
1. Confirm no dev job is open (Jobs page, filter open) and tell techs to pause for the window.
2. Prod: System Update Sets, Retrieved Update Sets, Import Update Set from XML, `Nimbus_addon_2026.12.08.1.xml`.
   Preview; resolve nothing that touches a non-Nimbus record (stop and ask instead); Commit.
3. If ACLs did not commit (Preview problem on `sys_security_acl`): elevate to security_admin and run
   `servicenow/acl_background_script.js` in Scripts - Background. It also grants Nimbus Admin to the person running it
   and to the account in `nimbus.deploy.user`.
4. Grant the roles: Nimbus Admin to the admins; Nimbus Technician to the Deskside and Service Desk groups (Settings,
   Access, with site scope where needed); Nimbus Sequence Builder to whoever edits sequences.

### 4.4 The prebuilt task sequences, content and approved versions (data)
- The laptop exports from dev, as XML that keeps sys_ids (list Export XML on filtered lists, or a read-only export
  tool), and the owner imports with Import XML on Prod:
  - `u_intune_img_sequence` for the shipping sequences (3a) and every version row of them (approved ones and their
    history; drafts left out).
  - `u_intune_img_media` for the 9 content items they use: Dell Command Configure (WinPE x64) v1, Microsoft Office 365
    v1, InstallWallpapers v1, Lock screen v2, Wallpaper v2, Company BitLocker v2, Cisco Secure Client 5.1.18.314 v1,
    the Secure Client profile v1, ConfigMgr client v3; plus the Current engine row (0.14.36). Never the dev boot image
    rows (environment dev).
  - `u_intune_img_windows_version` rows the versions use (25H2 and W10 22H2, with their pinned SHA-256).
  - `u_intune_img_site` (23 sites and subnets), `u_intune_img_variable` (14), `u_intune_img_model_rule` (22),
    `u_intune_img_driver_pack` (22, optional: packs are found again), `u_intune_img_dashboard` (only if D7 ships).
  - Not `u_intune_img_access` (Prod's people differ; set in 4.3 step 4), not credentials, not jobs.
- Keeping sys_ids keeps every reference working: the content ids inside the steps, the default sequence id
  (`0c6ec0729384df144640f416dd03d67b`), the engine media id.
- **Approvals (decision D3):** either the approved versions arrive approved (fast; the approval names a dev user), or
  they arrive as Awaiting Approval and the owner approves the 4 to 6 versions on Prod (clean record; 10 minutes).
- The content files themselves stay in Blob; the rows point at them by path. If Prod gets its own containers (D2),
  the test machine copies the 9 files and the engine package to them first and checks size and SHA-256.

### 4.5 Settings that differ on Prod (owner types them in Settings, the laptop gives the list)

| Setting | Dev | Prod |
|---|---|---|
| `nimbus.lab.enabled` | true | **false** |
| `nimbus.boot.environment` | empty (from the instance name) | `prod` |
| `nimbus.boot.api_bases` | empty | empty (Prod only) or Prod plus the standby |
| `nimbus.azure.account`, `*_container` (media, requests, logs, engine, userstate) | examplenimbus, nimbus-* | per D2: same account with `-prod` containers, or the same containers |
| `nimbus.azure.key_credential` | a credential name | the Prod credential row's name |
| `nimbus.menu.default_sequence` | 0c6ec072... (Hybrid) | the same id (kept by 4.4) |
| `nimbus.menu.enabled`, `nimbus.menu.pin_enabled` | on | on after the first checks (4.11) |
| Office Network Addresses | the typed list | the same typed list; the owner may also type the two company egress addresses learned on dev (108.254.155.30, 64.16.31.186) so hand-overs work from day 1 |
| `nimbus.hello.learn_sources` | true | true (Prod learns its own) |
| `nimbus.subnets.ignore` | lab ranges | the same |
| `nimbus.repairs.page_enabled` | false | false |
| `nimbus.entra.cleanup_mode` | report | report |
| `nimbus.azureboot.loader` | off | off (D8) |
| `nimbus.ppkg.lab_serial`, `nimbus.ppkg.lab_sequence` | lab | leave empty (renewal tests run on dev) |
| `nimbus.links.claim_url`, `nimbus.links.job_url` | empty | empty (taken from the instance) |
| `nimbus.engine.version` | empty | empty (the Current engine) |
| Every `nimbus.state.*` | live state | never copied |

### 4.6 Secrets set by hand on Prod (never copied, never in the update set)
Credential rows (Settings, Device Secrets; Nimbus Admin only; nobody can read them back):
`localadmin` (the local admin default password), `bios-lenovo`, `bios-dell`, `bios-dell-old`, `bios-hp`,
`provisioning-package` (the .ppkg attached, the same file as dev's until the renewal), `azure-storage-key` (or the
key named by `nimbus.azure.key_credential`), `nimbus-signing-key` (a **new** key pair made on Prod; its certificate goes
to the Prod Nimbus Server, 4.7), `nimbus-claim-pepper` (created by itself on first use; leave it). Also a new global
tech password if one is used. Dev's `TEST-ONLY-...` values must never reach Prod.

### 4.7 Nimbus Server on Prod (test machine, owner)
- Today nimbus-srv01 runs one Nimbus Server 0.1.156 for dev: it pins dev's request-signing certificate and reads
  `nimbus-requests`. A server serves one instance (decision D4):
  - **A. A second server for Prod** (another Windows server on the work network, as the join account), dev keeps
    nimbus-srv01. Cleanest; needs a machine.
  - **B. Move nimbus-srv01 to Prod**, and dev gets a second server (or none: then dev lab Hybrid and boot builds stop).
- Either way: the Prod server pins Prod's signing certificate, Prod issues its server links (Status page, Set Links;
  the dev links run to 2028 and stay dev's), the heartbeat shows on Prod's Status page, `Test Azure` passes.
- Never both instances writing to the same requests container (the server state file and the request queue would
  mix).

### 4.8 Boot media and engine on Prod
- Prod asks its server for a boot image (environment prod, the Prod API address); the test machine proves it to the
  Prod menu on a VM with a lab serial (lab is off on Prod, so the proof stops at the menu and is cancelled), then the
  owner marks it Current on Prod.
- New USB sticks are written from the Prod ISO. **Every stick written so far talks to dev.** Label old sticks or
  rewrite them; until rewritten they keep imaging through dev (which is the rollback, 4.13).
- Engine: the Current engine row (0.14.36) moves as data (4.4); the engine package is the same file.
- Azure Boot serves one boot image per signing (`boot/<signing>/nimbus-boot.iso`), so the iPXE entry on every
  imaged device boots whichever environment was published last. For week 1 the Azure Boot test stays off (D8);
  when it goes on, the Prod image is the one published, and dev's lab Azure Boot proofs move to a lab path.

### 4.9 Nimbus Bolt
Bolt writes the boot ISO it is given. For Prod, Bolt's download points at the Prod boot ISO (the Media page's 1-hour
link on Prod). Until Bolt is finished, sticks are written as today from the Prod ISO.

### 4.10 Menu add-on and the phone app
- The `intunesync.addons` property on Prod gets the "nimbus" entry (M1). IntuneSync's Prod line already has the
  add-on hook in IntunePageGate (baseline 2026-11-06); the 12-03 "after" placement is dev only, so Imaging shows at the
  end of the menu on Prod until IntuneSync's next Prod package.
- The phone app's Imaging tab calls the instance the app signs in to. The IntuneSync session confirms that the Prod
  build of the app has the tab and that the Nimbus routes it calls are in this update set (they are: `tech/*`).

### 4.11 Checks right after the import (laptop read-only, owner in the browser)
1. `nim_push.js --check` pointed at Prod by the owner's `.env` (read only) or the owner opens: every Nimbus page loads
   with the menu, Settings shows every setting, ACLs refuse a user without the role (admin included).
2. Scheduled jobs: "Nimbus: status check" ran in the last 5 minutes; the Status page shows the Prod server online.
3. `GET /v1/sequences` on Prod lists only the shipping sequences, with the default marked; no lab rows.
4. Settings, Azure, Test Azure: every container reachable.
5. The Prod boot image (4.8) reaches the menu on a VM; the menu lists the shipping sequences.
6. First real job on Prod with a tech watching: Windows 11 25H2 (Hybrid) v17 on a Dell Pro 5 14 or a Lenovo 21FB
   (both proven), claimed with a code. Then one Entra v14.
7. The job page, Overview, Insights and the timeline show the job; the device appears in IntuneSync.

### 4.12 Risks
| Risk | How it is handled |
|---|---|
| The update set misses pages or jobs (today it does) | M1, M2 (the TEST preview shows anything missing) |
| A Preview problem on a non-Nimbus record | Stop; never skip; the laptop reads it |
| Sequences reference content or Windows rows that did not move | 4.4 keeps sys_ids; the check in 4.11.3 lists every step's content |
| A dev secret or test value reaches Prod | Builder has no values; grep before hand-over (4.2); secrets typed (4.6) |
| Old sticks and Azure Boot keep reaching dev | 4.8; dev stays up, so they still work |
| The Prod server cannot sign join files (wrong key) | 4.7 proof before the first Hybrid job |
| The enrollment package expires in January | Renewal (82) after the move, on Prod |
| Techs without codes or roles on day 1 | M11 |
| A model not proven on v17 fails on Prod | 3c; the first device of each family is watched; Retry and Skip work as on dev |
| ACLs missing, tables open | The ACL script (4.3.3); check 4.11.1 |
| Business rules (frozen versions) on imported data | Approve on Prod (D3) or check the rows read Approved after the import |

### 4.13 Rollback
- **Imaging keeps running on dev** the whole time: dev, its server and every existing stick stay as they are. If Prod
  misbehaves, the owner turns the Prod menu off (`nimbus.menu.enabled` false) and techs use dev sticks. Nothing is
  lost: jobs record where they ran.
- On Prod, turn off rather than remove: the scheduled jobs inactive, the menu entry removed from
  `intunesync.addons`, the sequences inactive. Backing out the update set is the last resort (it would remove the
  tables and their rows) and only with the owner's decision. Never delete records.
- Server: in option B the rollback is pointing nimbus-srv01 back at dev's certificate and links (the test machine keeps
  the dev config file).

---

## 5. Open decisions for the owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | The import day | Wed Dec 9 evening, first real Prod jobs Thu Dec 10 |
| D2 | Azure: Prod shares dev's containers, or its own `-prod` containers in the same account | Own containers (logs, requests and state kept apart); content copied once |
| D3 | Approved versions arrive approved, or the owner approves them again on Prod | Approve again on Prod (clean audit, 10 minutes) |
| D4 | Nimbus Server for Prod: a second server, or move nimbus-srv01 to Prod | A second server; dev keeps nimbus-srv01 for lab and builds |
| D5 | Ship Wipe and Retire in week 1 | Ship with the menu off until one lab run on 0.14.36 and one real device |
| D6 | Ship Windows 10 22H2 (Entra) v6 | Leave it on dev unless someone needs Windows 10 Entra |
| D7 | Virtual Taskboard and dashboards in week 1, and which service accounts (79i) | After the move, once one real kiosk is proven |
| D8 | Azure Boot remote reimage on Prod | Off for week 1 |
| D9 | A preview-only dry run of the update set on TEST (cloned from Prod tonight) | Yes: Preview only, no commit, nothing images there |
| D10 | Bulk Imaging in week 1 | Only after a lab batch reaches Ready and one real batch of 2 or 3; else hide its menu row on Prod |
| D11 | Copy the learned company egress addresses into Prod's Office Network Addresses | Yes, so scheduled hand-overs work on day 1 |
| D12 | Who are Nimbus Admins and Sequence Builders on Prod | The owner names them |
