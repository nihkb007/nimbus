# Mockup round 3: build spec (judge, 2026-10-03)

Winner: Design 1: Familiarity for SCCM users (step tree, Properties and Options tabs, Add menu, conditions on the tree)

## Why

Scores (1 to 5) on the six criteria: fit with the mockup and IntuneSync look / ease for Deskside and Service Desk (SCCM users) / safety / speed for common edits / completeness / implementability in one vanilla-JS file.

Design 1 (SCCM familiarity): 5 / 5 / 4.5 / 3 / 5 / 3.5 = 26. Its tree with Properties and Options tabs is the SCCM task sequence editor most technicians and imaging admins already know, its five fixed phases match the job page rail word for word, and it is the most complete against all four deliverables (Windows versions page, Access page and site picker are the most precise of the three). Weaknesses: common edits take hunting through the tree, and it is keyboard and drag heavy for a mockup.

Design 2 (guided SaaS lanes): 4.5 / 4 / 5 / 3 / 4.5 / 4 = 25. Safest and very readable, with locked built-in steps shown in place, the finish fixed per sequence and good guards on Access. But step cards in lanes are less familiar to SCCM users than a tree, and its rollback without a new approval weakens the approval rule.

Design 3 (speed with guardrails): 4 / 3.5 / 4.5 / 5 / 4.5 / 2.5 = 24. Best for speed (At a glance strip, one-click test and submit) and best at explaining change (one set of plain-language change sentences reused everywhere, warnings acknowledged by name, a real approver view). But its 'After sign-in' group needs an engine change and breaks the 5-phase parity with the job page, list-row quick edits create drafts behind the user's back, and three always-on columns are hard below 1440px.

Design 1 wins and keeps its tree editor, lifecycle rail, Windows picker in the Install Windows step, Ready check tab, Windows versions page, Access page and site picker. Grafts close its gaps: Design 3's At a glance strip (adapted so its buttons jump to the step field instead of opening separate editors, keeping one place to edit), plain-language change sentences from one template set, named warning acknowledgement at submit, a Review tab for approvers, 'submit when the test passes', the script library tab and a third rail pane; Design 2's locked built-in rows, finish fixed at creation, the secret guard on script parameters, the 'View as' role switch for the mockup and the Access guards. Rejected: the 'After sign-in' group (engine change), silent list-row quick edits, rollback without approval, approving a Windows build without a lab test, and switching the finish inside a draft (the data model stores the finish on the sequence, not the version).

Required fix none of the designs had: architecture 4a (Nick, 2026-10-02) adds a third role, Nimbus Sequence Builder (x_intune_imaging_builder). The spec puts it into the builder, the Windows versions page and Access. The spec also follows the real data model (version states draft, awaiting_approval, approved, retired; u_windows_release or a pinned build; u_gate; u_lab; conditions with all or any only) and fixes sample-data contradictions in the designs: an author approving their own version, a draft edited after its passing lab test, and ready check minutes that did not add up.

## Grafted from the other designs

- Design 3: 'At a glance' strip in the builder (Windows, Finish, Required apps, Ready check), with buttons that jump to the right step and field (2 to 3 clicks for the common edits)
- Design 3: one set of plain-language change sentences rendered from one data object and reused in the Changes rail, Submit dialog, Review tab and History compare
- Design 3: warnings acknowledged by name at Submit; errors block Test and Submit with the reason shown
- Design 3: approver Review tab (what changes, lab evidence and what a VM cannot test, who it affects, acknowledged warnings, the author's note)
- Design 3: 'Submit for approval when the test passes' option in the Test dialog
- Design 3: lab test result tied to a revision number; any edit after the test makes it out of date (undo back to the tested content restores it)
- Design 3: Script library tab on the Task sequences page
- Design 3: Windows 10 22H2 needs a deliberate acknowledgement checkbox in a draft
- Design 3: third right-hand pane (Changes and Problems) that collapses into a drawer below 1600px
- Design 2: built-in steps shown locked in the tree (wipe, download, stage first boot, ready check, restarts) with a 'Show built-in steps' toggle
- Design 2: finish chosen when a sequence is made and read-only afterwards; copy the sequence to change it (matches u_finish on the sequence table)
- Design 2: secret guard on Run script parameters ('This looks like a password')
- Design 2: 'Check a device' line inside the condition builder
- Design 2: 'View as' role switch in the sidebar foot for previewing role states (mockup only)
- Design 2: Access guards (no removing your own admin access or the last Nimbus Admin grant); people grants through small Nimbus groups
- Design 2 and 3: gate time limit setting ('If sign-in is still held after 60 min, show Needs attention')
- Architecture 4a (none of the designs): the third role Nimbus Sequence Builder in the builder, Windows versions and Access

## Build spec

# Nimbus ServiceNow mockup, round 3: build spec

Base: Design 1 (SCCM-familiar builder). Grafts are marked [G2] (from Design 2) and [G3] (from Design 3). Things the architecture requires that no design had are marked [ARCH].

---

## 0. Ground rules

- **File.** Edit `C:\Users\a7819\AppData\Local\Temp\claude\E--\17580c4b-f503-4b43-88f6-c09bac7d91e9\scratchpad\nimbus-servicenow.html` in place. Today it is identical to `E:\IntuneSync-Imaging\docs\mockups\nimbus-servicenow.html`. Keep the file's format:
  - no doctype, html, head or body tags;
  - `<title>` then `<style>` at the top;
  - the SVG sprite;
  - one `<script>` IIFE at the end.
- **Off limits.** Do not open `E:\IntuneSync-Dev`.
- **Copy rules.** These apply to every string: labels, hints, tooltips, aria-labels, toasts and code comments.
  - No em dashes and no en dashes. Use commas, periods or parentheses, and "to" for ranges.
  - Plain words, written from the user's side.
  - Controls say exactly what they do.
  - Never write "it's not X, it's Y".
  - Sentence case. No exclamation marks.
- **Tokens.** Use only the existing `:root` tokens, which have light values plus dark values in two places (the prefers-color-scheme block and `:root[data-theme="dark"]`). Add no new color tokens. Make tints with `color-mix()`, as the file already does. Check every new component in both themes with the Theme button.
- **Reuse.** Use the existing components: .ph (ph-top, ph-bot, ph-tag, feed, pip), .card/.card-h/.card-b, .grid.cols, .stats/.stat, .pill (run, att, ok, err, wait), .chip, .btn (pri, ghost, danger), .opts/.opt, .seg, .field, .kv, .tw tables, .infobox, .okline, .alertline, .banner, .tl, .gate, .dot, .toast, .devcard, .wz, .wz-foot, .appchk and .placeholder.
- **JS.**
  - Vanilla JS in one IIFE. No libraries, no network calls.
  - `localStorage` holds only the "Show SCCM names" preference, wrapped in try/catch.
  - Every view renders from one data object `D` (section 4). That keeps the tree, diff sentences, ready check, history, list and Windows page in agreement [G3].
- **Disabled actions.** Every disabled primary action shows its reason as visible text beside or under it (class `.why`), linked with `aria-describedby`. A tooltip alone is never enough.
- **Nothing is deleted.** Drafts are abandoned, versions and builds are retired, and access is removed. All of it stays in history.
- **No subnet lists anywhere in the file.** A page may show only the device's own /24 (for example 192.168.14.x).
- **Size.** Aim for under 220 KB. Render repeated markup (tree rows, table rows) from data.
- **Screenshots.** Take them in the Browser pane, never in a headless browser (CLAUDE.md, endpoint alerts).

## 1. What the architecture requires [ARCH]

1. **Three roles** (architecture 4a, Nick 2026-10-02):
   - Nimbus Technician (`x_intune_imaging`).
   - Nimbus Sequence Builder (`x_intune_imaging_builder`). Builders create sequences, edit drafts, run lab tests, move a Windows build from New to Testing, and submit or withdraw versions.
   - Nimbus Admin (`x_intune_imaging_admin`), which contains both other roles. Only Admins approve, retire, set the Lab only flag, and open Settings (Access, credentials, sites).
2. **Version states** are draft, awaiting_approval, approved and retired. The sequence points at one current approved version, which the UI calls **Production**.
   - An abandoned draft is shown as "Abandoned". It is stored as retired with a note.
   - Older approved versions show as "Retired".
3. **The finish is stored on the sequence** (`u_finish`), not on the version. The finish is picked when a sequence is made and is read-only after that. To change it, copy the sequence [G2].
4. **A version holds:**
   - `u_windows_release` (follow a release) or `u_windows_version` (pin one build);
   - `u_gate` (the ready check);
   - `u_variables`;
   - `u_engine_version`.

   A sequence has `u_lab` (Lab only, admin only).
5. **Conditions** (`when`) support "all" and "any", with these tests: equals, not equals, matches, is one of, exists. Offer "all" and "any" only. Leave "none" out, because "is not" covers it.
6. **Engine variables:** Manufacturer, Model, ModelName, Vendor (lenovo, dell, other), FormFactor, Serial, DeviceName, WindowsRelease, WindowsBuild, Finish, Phase, SequenceName, SequenceVersion, JobNumber. Variables are logged, so they never hold secrets.

## 2. Mock world (sample data, consistent everywhere)

- **Now:** Thursday, October 1, 2026, about 9:30 AM. This matches the existing Overview, where the provisioning token expires Oct 22, in 21 days. ESU year 1 ends Oct 13, 2026, in 12 days.
- **Default viewer:** Nick B., Nimbus Admin.
- **People:**
  - Nick B. and Ravi Kumar: Nimbus Admin, through the Imaging Engineering group.
  - Dana Park and Omar Haddad: Nimbus Sequence Builder, through the Nimbus Sequence Builders group.
  - Wei Tan, Sam Ortiz and Priya Raman: Technicians, through Global Service Delivery or Service Desk.
  - Lena Fischer (MIL), Arjun Mehta (SNG, JAK), Carlos Ruiz (MEX, also in Service Desk), Hannah Wright (all sites, ends Dec 31, 2026) and Tomas Silva (SAV, CHI): Technicians, through the Nimbus Technicians group.
  - Owners: Alex Kim (location MEX), Jordan Ellis (no office location), Casey Morgan (NYC).
- **Lab VMs:**
  - NIMTEST-01: free.
  - NIMTEST-02: free. Last ran Standard Laptop (Entra) v4, passed 8:41 AM.
  - NIMTEST-03: busy, testing build 26200.6899 with Lab Workstation (Entra) v2, 46%, started 9:05 AM by Omar Haddad.
- **Sites:** BEJ BIS CYP EDM CHI JAK JEB MEL MEX MIL MOS NIV SAV SLC SNG STA SWI NYC VCR.
- **Fleet models:** ThinkPad T14 Gen 5, T14s Gen 4, X1 Carbon Gen 12, T16 Gen 3, L13 Gen 2, Latitude 7450, Latitude 5450, OptiPlex 7020, plus more (41 models in all).
  - 430 devices have the agent.
  - 39 of 41 models have a Windows 11 24H2 driver pack. Missing: ThinkPad L13 Gen 2 (9 devices) and Latitude 5420 (3).
  - 9 models have no Windows 10 driver pack: ThinkPad T14 Gen 5 (41 devices), X1 Carbon Gen 12 (22), Latitude 7450 (18), T16 Gen 3 (9), OptiPlex 7020 (6), and 4 more.

## 3. Navigation, views and routes

### 3.1 Sidebar

- The Imaging order is unchanged: Overview, Jobs, Reimage a device, Claim a device, Task sequences, Windows versions, Assignments, Agents, Boot media, Settings.
- **Task sequences:** `data-go="sequences"`. Badge `.n` shows the count of versions waiting for this viewer's approval. Hidden at 0; shows 1 on #builder-review.
- **Windows versions:** `data-go="windows"`, badge `.n.warn` "1" (builds in New).
- **Assignments:** rename "Assignments and codes" to "Assignments" (label and data-name). Assignments, Agents and Boot media stay `data-go="later"`.
- **Settings:** `data-go="settings"`. Hidden when viewing as Builder or Technician.
- **Placeholder (v-later):** sub "Designed in a later round.", card "This page is designed in a later round." Remove the old sentence that lists codes.
- **Sidebar foot, second row (mockup only)** [G2]: label "View as" and a compact select `#viewAs` styled for the navy background. Options: "Nimbus Admin (Nick B.)", "Sequence Builder (Dana Park)", "Technician (Wei Tan)". Changing it re-renders the current view and rewrites the hash suffix.

### 3.2 Views and show()

- New sections: `v-sequences`, `v-builder`, `v-windows`, `v-settings`.
- `show(v)` marks the nav button whose data-go equals v. The exception is `builder`, which marks Task sequences.
- It scrolls to top, closes the mobile sidebar, and closes any open dialog, drawer or menu.

### 3.3 Routing

- A hash is a route plus an optional role suffix: `.admin`, `.builder` or `.tech`. The default is admin.
- Each route runs a setup function that:
  1. resets all mock state to the canonical sample, so states never leak between routes;
  2. sets the route's own state;
  3. renders.
- `hashchange` re-runs the setup.
- Every route must show its final state on load with no clicks. Timers stay frozen on routes, for example #builder-testing stays at 46%.

| Route | Shows |
|---|---|
| #overview, #job, #new, #new-1 to #new-4 | Existing views, with the section 10 fixes |
| #new-2 | Reimage step 2 with the site picker: MEX from Alex Kim's location |
| #new-2-unk | Step 2 with UNK. Next is disabled |
| #new-4 | Review, with the name built from the picked site |
| #claim | Claim with the site picker: NYC from the network |
| #claim-unk | UNK. Start imaging is disabled |
| #claim-home | Home-router caution |
| #claim-taken | SLC picked, name in use, Start disabled |
| #claim-limited | Viewer Lena Fischer (MIL only). NYC is outside her access |
| #sequences | Task sequences list |
| #sequences-scripts | Script library tab |
| #sequences-new | New task sequence dialog open |
| #builder | Standard Laptop (Entra) v4 Draft. Lab test passed on revision 12. Windows Update selected. Changes from v3 on |
| #builder-root | Sequence properties (root) selected |
| #builder-win | Install Windows selected (Windows version picker) |
| #builder-join | Join selected |
| #builder-vendor | Vendor updates selected |
| #builder-apps | Install required apps selected |
| #builder-script | Run script: Set-PowerPlan selected |
| #builder-options | Wait for condition: AC power connected, Options tab |
| #builder-catalog | Add menu open, inserting below Branding bundle |
| #builder-preview | Preview for a device drawer, NYC-LPF4XK2M1 |
| #builder-gate | Ready check tab |
| #builder-history | History tab, comparing v3 with v4 |
| #builder-test | Test on lab VM dialog |
| #builder-testing | Lab test running: 46%, Install Windows |
| #builder-failed | Lab test failed at Vendor updates |
| #builder-changed | Edited after the test (revision 13). Submit disabled |
| #builder-submit | Submit for approval dialog |
| #builder-waiting.builder | Awaiting approval, as the author Dana Park sees it |
| #builder-review | Awaiting approval, as Nick B. sees it, on the Review tab |
| #builder-legacy | Windows 10 Legacy (Hybrid) v1 Production, read-only, Install Windows selected |
| #builder-hybrid | Engineering Workstation (Hybrid) v2 Production, read-only, Join selected |
| #builder.tech | Technician view: Standard Laptop (Entra) v3 Production, read-only |
| #windows | Windows versions, with 26100.6899 New |
| #windows-test | Test dialog for 26100.6899 |
| #windows-tested | 26100.6899 passed its lab test. Approve enabled |
| #windows-approve | Approve dialog (tested state) |
| #windows-build | Build drawer for 26100.6899 |
| #windows-retired | Show retired releases on |
| #windows.builder | Builder view: Approve and Retire disabled, with reasons |
| #settings, #access | Settings, Access tab |
| #access-check | Check a person result for Wei Tan |
| #access-grant | Grant access drawer: Mateo Rossi, MIL |
| #access-overlap | Grant drawer with Carlos Ruiz (overlap warning) |
| #access-remove | Remove access dialog for Lena Fischer |
| #access.builder | Infobox "Settings are for Nimbus Admins." and nothing else |

## 4. Data object `D` (outline)

- **`D.builds`** (release, build, status, found, approved, size, support end):
  - 25H2 26200.6899: Testing 46% on NIMTEST-03. Found today 6:12 AM. 4.7 GB.
  - 25H2 26200.6584: Approved, latest. Approved Sep 18 by Nick B. Found Sep 10.
  - 24H2 26100.6899: New. Found today 6:12 AM. 4.7 GB.
  - 24H2 26100.6584: Approved, latest. Approved Sep 16 by Nick B. Found Sep 10. 4.6 GB.
  - 24H2 26100.4946: Retired Sep 30. 151 jobs ran on it.
  - 10 22H2 19045.6332: Approved, latest. Approved Aug 14 by Nick B. Found Aug 12. 4.1 GB.
  - Retired release 11 23H2: build 22631.5909, retired Jul 9.
  - Support ends: 25H2 Oct 10, 2028. 24H2 Oct 12, 2027. 23H2 Nov 10, 2026. Windows 10 ended Oct 14, 2025, with ESU year 1 to Oct 13, 2026.
- **`D.seqs`**: id, name, finish (entra or hybrid), OU (hybrid), description, versions keyed by number, current (Production) number, open version number, and stats (jobs in 30 days, ready rate, median minutes to sign-in).
  - Write Standard Laptop v3 and v4 in full (section 6.7).
  - Derive the others from v3 in JS with overrides:
    - Engineering Workstation v2: Hybrid, OU Engineering Workstations, Enrolled in Intune not held.
    - Shared Device v1: pinned to 26100.6584, plus Run script Set-KioskShell 2.0.
    - Lab Workstation v2: follows 25H2, with no Desktops only group.
    - Windows 10 Legacy v1: Hybrid, OU Legacy Workstations, pinned to 19045.6332, Windows Update set to All updates.
- **Step object:** `{id, type, name, phase, parent, builtin, required, off, offWhy, cont, retry, retryGap, timeout, hold, gateText, when:{match:'all'|'any', rules:[{field, op, values}]}, params:{...}}`.
- **`D.scripts`**: name, version, runs in (Old Windows, Boot image, First boot), what it does, signed date, used by.
- **`D.grants`**, **`D.accessHistory`**, **`D.activity`**, **`D.labVMs`**.
- **Diff** compares two versions by step id:
  - added: in the new version only;
  - removed: in the old version only;
  - moved: phase or parent changed;
  - changed: any field differs.
- **Sentences [G3].** Render each diff with one template set, used in the rail, the Submit dialog, the Review tab and the History compare:
  - "Added {name} to {phase}. {summary}."
  - "Removed {name} from {phase}."
  - "Moved {name} from {phase} to {phase}."
  - "{name}: {setting} changed from {old} to {new}."
  - "{name} now runs only when {condition}."
  - "{name}: if it fails, now {behaviour}."
  - "{name} is turned off."
  - "Ready check: {item} no longer holds the sign-in screen." (or "now holds")
  - "Windows: changed from {old} to {new}."
- **Revisions [G3].** Each saved change bumps the revision. A lab test result stores the content fingerprint it tested (`JSON.stringify` of the steps, variables and gate). The test counts as valid while the current fingerprint equals the tested one, so an undo back to the tested content restores "Passed".
- **Undo.** A stack of snapshots, up to 30.
- **Save status.** "Saving..." for 400 ms, then "Saved 9:31 AM". The mock clock advances one minute per save.

## 5. Task sequences page (#sequences)

**Header (.ph)**
- Tile i-list, eyebrow "Imaging", title "Task sequences".
- Sub: "5 sequences in Production. 1 draft open. Jobs only use Production versions."
- Controls: btn ghost "Windows versions" (goes to #windows) and btn pri "New task sequence" with i-plus. The New button is for Builders and Admins.
- ph-bot "Waiting on you" feeds:
  - green pip: "Standard Laptop (Entra) v4 passed its lab test. Ready to submit" (goes to #builder);
  - blue pip: "New Windows build: 24H2 26100.6899" (goes to #windows);
  - amber pip: "Windows 10 Legacy (Hybrid) runs Windows 10 (out of support)" (goes to #builder-legacy).
- Technician view: no ph-bot, no New button. Sub: "The task sequences you can pick on a request, and what each one does."

**Body: one card**
- `.tabs`: "Sequences 5" and "Script library 6".
- Sequences tab, filter row:
  - search "Find a sequence or step". It also matches step names, so "BitLocker" finds every sequence with that step, and the row then shows a second line "Has step: BitLocker";
  - .seg "All 5 | Entra 3 | Hybrid 2 | Draft open 1";
  - checkbox "Show retired".

**Table columns:** Sequence (bold name plus a 12px text2 description) | Production | Open version | Windows | Finish | To sign-in | Last 30 days | actions (chevron and a kebab).

| Sequence | Production | Open version | Windows | Finish | To sign-in | Last 30 days |
|---|---|---|---|---|---|---|
| Standard Laptop (Entra). "Most laptops and desktops. Works on any network." | pill ok v3, "Sep 12, Nick B." | pill run "v4 Draft", "Dana Park. Lab test passed" | Windows 11 24H2. "Latest approved, 26100.6584", chip "New build found" | Entra only | About 38 min, 7 checks | 212 jobs, 96% ready |
| Engineering Workstation (Hybrid). "Domain-joined engineering desktops and laptops." | v2, "Aug 20, Nick B." | None (muted) | Windows 11 24H2, latest approved, 26100.6584 | Hybrid, "Engineering Workstations" | About 52 min, 6 checks | 41 jobs, 93% |
| Shared Device (Entra). "No primary user. Kiosks and shared benches." | v1, "Jul 8, Ravi Kumar" | None | Windows 11 24H2, i-lock "Pinned 26100.6584" | Entra only | About 35 min, 6 checks | 9 jobs, 100% |
| Lab Workstation (Entra). "Training and test labs. Windows 11 25H2 pilot." | v2, "Sep 18, Nick B." | None | Windows 11 25H2, latest approved, 26200.6584 | Entra only | About 33 min, 6 checks | 6 jobs, 100% |
| Windows 10 Legacy (Hybrid). "Machines that must stay on Windows 10 for now." | v1, "Jun 3, Nick B." | None | Windows 10 22H2, pinned 19045.6332, pill att "Out of support" | Hybrid, "Legacy Workstations" | About 61 min, 6 checks | 4 jobs, 75% |

- The Windows 10 row gets the 3px amber left bar used by `.job.att`.
- Rows use the surface2 hover background.
- **Row click:**
  - Admins and Builders open the builder on the open version if there is one, otherwise on Production (read-only).
  - Technicians always open Production read-only.
- **Kebab menu** (Builders and Admins):
  - "Open".
  - "Create a draft". Disabled with the reason "Draft v4 is already open" when a draft exists.
  - "Copy as a new sequence". Opens the New dialog prefilled.
  - "Retire sequence" (Admins only). Disabled with the reason "2 scheduled jobs use it" while jobs use it. Its confirm reads: "Retire Engineering Workstation (Hybrid)? It stays in History and is no longer offered for new jobs. Nothing is deleted." Button "Retire sequence".
- **Technician columns:** hide Open version.

**Below the card: .grid.cols**
- Left: "Recent changes" card, a .kv list:
  - "Oct 1, 8:41 AM: Standard Laptop (Entra) v4 passed its lab test on NIMTEST-02"
  - "Sep 30: Windows 11 24H2 build 26100.4946 retired"
  - "Sep 18: Lab Workstation (Entra) v2 approved by Nick B."
  - "Sep 16: 2 sequences moved to 26100.6584 when Nick B. approved it"
  - "Sep 12: Standard Laptop (Entra) v3 approved by Nick B."
- Right: "Lab VMs" card. One row per VM with a pip: NIMTEST-01 free; NIMTEST-02 free, "last: Standard Laptop (Entra) v4, passed 8:41 AM"; NIMTEST-03 busy, "Testing build 26200.6899, 46%" with a .bar.

**Script library tab (#sequences-scripts)** [G3]
- Card header: "Script library", sub "Signed with the Nimbus code signing certificate. Run script steps use these only, pinned by version and hash." Button ghost "Upload a signed script" (Builders and Admins), with the toast "The upload form is designed in a later round."
- Columns: Script | Version | Runs in | What it does | Signed | Used by.

| Script | Version | Runs in | What it does | Signed | Used by |
|---|---|---|---|---|---|
| Export-OldDeviceInfo | 1.2 | Old Windows | Saves the old device's app list and hardware facts to the job before the wipe | Aug 20 | Standard Laptop v3, v4; Engineering Workstation v2 |
| Set-PowerPlan | 1.1 (1.0 retired) | First boot | Sets the power plan from the PowerPlan variable | Sep 2 | Standard Laptop v3, v4 |
| Remove-ConsumerApps | 2.0 | Boot image | Removes consumer Store apps from the image | Sep 25 | Shared Device v1 |
| Disable-FastStartup | 1.0 | First boot | Turns off Fast Startup | Jun 2 | Standard Laptop v3 (removed in v4) |
| Set-KioskShell | 2.0 | First boot | Sets the kiosk shell for shared devices | Jul 10 | Shared Device v1 |
| Set-TimeZoneBySite | 1.0 | First boot | Sets the time zone from the site | Sep 5 | Lab Workstation v2 |

- Footnote: "There are no inline command lines. Passwords never go in a script or its parameters; they stay in Settings, Credentials."

## 6. Task sequence builder (#builder)

### 6.1 Header (.ph)

- **Eyebrow:** a link-styled button "Task sequences" with i-back, which goes to #sequences.
- **Title:** "Standard Laptop (Entra)", then an inline pill run "v4 Draft". The pill follows the state: Draft is run, Awaiting approval is att, Production is ok, Retired and Abandoned are wait.
- **Sub:** "Entra only. Windows 11 24H2, latest approved build (26100.6584 today). 14 steps, 7 hold the sign-in screen. About 31 min to sign-in (Production v3: 38 min). Saved 8:20 AM by Dana Park, revision 12."
- **Controls, in order:**
  1. Version button: btn ghost "v4 Draft" with a chevron. It opens a .menu:
     - "v4 Draft, Dana Park, open"
     - "v3 Production since Sep 12"
     - "v2 Retired"
     - "v1 Retired"
     - a separator
     - "Compare versions" (opens History)

     Picking a version loads it read-only.
  2. btn ghost "Preview for a device".
  3. btn with i-flask "Test on lab VM".
  4. btn pri "Submit for approval".
  5. btn ghost i-more "More", whose menu has "Copy as a new sequence", "Download as JSON" (toast), and "Abandon draft". Abandon opens a confirm: "Abandon Draft v4? It stays in History as Abandoned. Production v3 does not change." Buttons "Abandon draft" (danger) and "Keep editing".
- **Lifecycle rail in .ph-bot (`.lc`):** label `.ph-wo` "Version 4", then four stages, each with a pip, a bold name and one status line:
  - Draft (done, green): "Saved 8:20 AM by Dana Park, revision 12".
  - Lab test (done, green): "Passed 8:41 AM on NIMTEST-02, revision 12, 13 min 40 s", plus a link "Lab job".
  - Approval (to do, hollow): "Not submitted. A Nimbus Admin approves it."
  - Production (to do): "v3 stays until v4 is approved".
  - Right-aligned muted text: "Production now: v3, 212 jobs in 30 days, 96% ready".
- **Lifecycle states and buttons:**

| State | Lab test stage | Approval stage | Buttons |
|---|---|---|---|
| Draft, not tested | hollow "Not run on revision 12" | hollow | Test on lab VM (pri). Submit disabled, why "Needs a passed lab test of this revision" |
| Lab test running (#builder-testing) | blue "Running on NIMTEST-02: Install Windows, 46%", link Lab job | hollow | ph-tag "Lab test 46%". btn ghost "Cancel lab test". Submit disabled, why "Wait for the lab test". Editing is paused (infobox) |
| Passed, unchanged (#builder) | green as above | hollow | "Test again" (ghost). Submit (pri) |
| Changed since test (#builder-changed) | amber "Changed since the lab test (tested revision 12, now 13)" | hollow | Test on lab VM (pri). Submit disabled, why "Test revision 13 first" |
| Failed (#builder-failed) | red "Failed at Vendor updates on NIMTEST-02" | hollow | Amber .banner (section 6.2). Submit disabled |
| Has errors | any | any | Test and Submit disabled, why "1 problem to fix" (opens Problems) |
| Awaiting approval (#builder-waiting, #builder-review) | green | amber "Waiting for Nick B. or Ravi Kumar since 9:20 AM" | Author and Builders: btn ghost "Withdraw" (back to Draft). An Admin who did not edit or submit it: Review tab, "Approve and make Production" (pri), "Send back to draft" (ghost). An Admin who edited or submitted it: why "You worked on this version. Another Nimbus Admin approves it." |
| Approved (after Approve) | green | green "Approved 9:35 AM by Nick B." | Production stage green "v4 since 9:35 AM". btn "Create Draft v5" |
| Viewing Production with a draft open | stages show that version's own record (v3: Draft Sep 8 Dana Park, Lab test passed Sep 9, Approved Sep 12 Nick B., Production since Sep 12) | | Infobox (section 6.2) |
| Production with no draft | as above | | btn pri "Create Draft v2" (Builders and Admins) |

### 6.2 Banners (above the glance strip, .infobox unless stated)

- **Viewing Production while a draft is open:** "Production v3 is read only. Edits go into Draft v4." Button "Open Draft v4".
- **Technician:** "View only. Sequence Builders and Nimbus Admins edit task sequences."
- **Lab test running:** "Editing is paused while revision 12 is tested. Cancel the lab test to edit."
- **Awaiting approval, author:** "Editing is locked while it waits for approval. Withdraw it to edit."
- **Lab test failed (.banner, amber):**
  - Title: "Lab test failed at Vendor updates on NIMTEST-02".
  - Text: "Lenovo System Update stopped with exit code 1. Nothing else ran after it."
  - Buttons: "Open lab job" and "Test again".
- **Sent back (.banner, info variant, after Send back):** "Nick B. sent v4 back: {note}".

### 6.3 At a glance strip [G3, adapted]

A .card with 4 cells (grid, dividers). Each cell has:
- a label (the .stat .k style);
- a value (14.5px, 700, heading);
- a 12px text2 detail;
- a btn.sm ghost.

The buttons select the matching step or tab and focus the right field, so there is still one place to edit.

| Cell | Value | Detail | Button |
|---|---|---|---|
| Windows | "Windows 11 24H2, latest approved" | "26100.6584 today. 26100.6899 found today, not approved yet." | "Change": selects Install Windows and focuses the Release select |
| Finish | "Entra only", with i-lock | "Provisioning package per job. Token expires Oct 22." | "View": selects Join |
| Required apps | "2 apps" | "Microsoft 365 Apps, Cisco Secure Client" | "Add app": selects Install required apps and opens the app search |
| Ready check | "7 checks hold sign-in" | "About 31 min to sign-in (v3: 38)" | "Edit": opens the Ready check tab |

### 6.4 Tabs

- `.tabs` inside the builder card: "Steps 14", "Ready check 7", "History 4", "Jobs 212".
- When the version is awaiting approval and the viewer is an Admin who did not work on it, a first tab "Review" appears and is selected (section 6.17).

### 6.5 Steps tab: layout (`.tsgrid`)

There are three panes:
- **Tree** (left);
- **Editor** (center);
- **Rail** (right): two sections, "Changes from Production v3" and "Problems".

Panes are separated by 1px var(--line) borders. Tree and rail are `position:sticky; top:12px; max-height:calc(100vh - 24px); overflow:auto`.

| Viewport | Layout |
|---|---|
| 1600px and wider (1920) | `grid-template-columns: 360px minmax(0,1fr) 320px` |
| 1100 to 1599px (1366) | `340px minmax(0,1fr)`. The rail becomes a right drawer (400px, scrim), opened by two buttons in the tree toolbar: "Changes 4" and "Problems 2" |
| 900 to 1099px (1024) | `280px minmax(0,1fr)`. Rail in the drawer |
| under 900px (375) | One column with the tree full width. Choosing a step opens the editor as a full-screen sheet (fixed, inset 0, z 45) with a sticky top bar: btn ghost i-back "Back to steps", the step name, and Properties/Options tabs. The rail drawer is full screen. No drag on phones |

### 6.6 Tree (left pane)

**Toolbar**
- Row 1:
  - btn "Add" with a chevron. It opens the step catalog and inserts below the selected row, as SCCM's Add menu does.
  - btn ghost "New group".
  - Icon buttons i-up and i-down, aria-labels "Move up" and "Move down".
  - btn ghost "Remove".
  - A divider.
  - btn ghost i-undo "Undo".
- Row 2:
  - search "Find a step";
  - checkbox "Show built-in steps" (on);
  - checkbox "Changes from v3" (on for drafts, off for Production views);
  - below 1600px, the "Changes 4" and "Problems 2" buttons.

**Structure (role=tree)**
- A root row: the i-list icon plus "Standard Laptop (Entra)". Selecting it shows the sequence properties.
- Five fixed phase rows. They cannot be moved, removed, renamed or turned off. They match the job page rail.
  - Each phase row uses the .tl .grp style: an uppercase 11px label, a muted note saying where it runs, a step count, and an i-plus icon button "Add a step to {phase}".
  - Selecting a phase shows a phase card in the editor: where it runs, what the built-in rows do, and "Add a step here".
- Footer note: "Logs upload at the end of every phase and on any failure."
- Problems footer, when the rail is a drawer: a one-line summary "0 errors, 2 warnings" that opens it.

**Row anatomy**
- 32px tall, 13.5px text.
- Grid columns: 3px diff gutter | indent (18px per level) | 14px caret (groups only) | 16px type icon | name (ellipsis, full name in `title`) | badges | 24px hover kebab.
- Badges, always in this order (`.tb`: 18px tall, 600 11px, radius 5px):
  - "If" (blue outline, transparent; tooltip = the plain-words condition);
  - "Continue" (warn fill);
  - "Holds" with a lock glyph (ok fill);
  - "Required" or "Built in" (muted);
  - "Off" (muted);
  - "Remote only" (muted);
  - "Windows 10" (warn fill, on Install Windows when it picks Windows 10);
  - a diff chip "Added" (ok), "Changed" (info fill), "Removed" (err) or "Moved" (muted);
  - a problem dot, red for an error and amber for a warning.
- Gutter colors: added green, changed blue, removed red, moved cyan. They are only shown while "Changes from v3" is on.

**Row states**
- Selected: info-bg plus an inset 1px blue ring.
- Built in: text2 name, i-lock icon, no kebab.
- Off: 55% opacity and the name struck through.
- Removed ghost: shown only when changes are on, at its old position. 60% opacity, struck through. Selecting it shows "Removed in v4" with a "Restore" button (Builders and Admins, drafts only).

**Interactions**
- Click selects.
- Arrow Up and Down move the selection. Left and Right collapse and expand. Home and End jump.
- Alt+Up and Alt+Down move the step. An aria-live region announces "Moved Set-PowerPlan to Apps and policies".
- Delete removes the step, with the toast "Removed BitLocker. Undo".
- Ctrl+Z undoes. Ctrl+F focuses Find.
- **Drag (desktop):** HTML5 drag on hover handles. Allowed drops follow the placement rules (section 6.8). An invalid target shows a red guide and the tooltip "Install Windows can only be in the Install Windows phase".
- **Row kebab:** Add step below, Add group around this, Duplicate, Move to phase (submenu), Turn off this step, Remove.
- **Required steps:** no Remove and no Turn off. They move only within their phase.
- **Built-in steps:** cannot move.
- **Groups:** nest at most two levels inside a phase. Children show an outlined "If" badge for an inherited condition.
- **Find:** filters rows and keeps their parents. Esc clears it.
- **Read-only versions:** no toolbar edit buttons, no drag, no kebab edits.

### 6.7 Sample tree: Standard Laptop (Entra) v4 Draft

Build v3 by taking v4, removing s1, restoring s15, and setting s8 to All updates and s11 to bundle 2026.06.2.

**PREPARE**, "old Windows on remote jobs, the boot image on walk-up jobs"
- Built in: Pre-flight checks (free space, battery).
- Built in: Download and check Windows and the driver pack. Remote only.
- s1 Wait for condition: AC power connected. [If] [Added]
- s2 Run script: Export-OldDeviceInfo 1.2. [Continue] [Remote only]
- Built in: Suspend BitLocker, restart into Nimbus. Remote only.

**INSTALL WINDOWS**, "Nimbus boot image"
- Built in: Wipe the disk and create partitions.
- s3 Install Windows. [Required] [Holds]
- s4 Apply OEM driver pack. [Holds]
- s5 Join: Entra only. [Required] [Holds]
- s6 Set name. [Required]
- Built in: Recreate the Nimbus partition, stage first boot.
- Built in: Restart into first boot.

**DRIVERS AND FIRMWARE**, "first boot"
- s7 Vendor updates. [Holds]. Retry 2, so 3 attempts, matching the job page.
- s8 Windows Update: only updates that need a restart. [Holds] [Changed]
- s9 Restart, only if needed.

**APPS AND POLICIES**, "first boot"
- s10 Set LocalAdmin default password. [Required]
- s11 Branding bundle 2026.10.1. [Changed]
- g1 Group: Desktops only. [If]
  - s12 Run script: Set-PowerPlan 1.1.
- s13 Install required apps. [Holds]
- s14 BitLocker. [Continue]
- (ghost) s15 Run script: Disable-FastStartup 1.0. [Removed]

**VERIFY**, "first boot"
- Built in: Ready check (7 checks).
- Built in: Restart to the sign-in screen.

Totals: 14 steps, 1 group, 8 built in.

### 6.8 Step catalog (Add menu)

- **Popover (`.menu.cat`)**, 560 by 440px, anchored to Add.
  - A search box at the top.
  - Two columns below it: categories on the left, items on the right.
  - Bottom line: "Adds below Branding bundle in Apps and policies".
  - Under 900px it becomes a full-screen sheet with search and one grouped list.
- **Each item shows** its icon, its name, a one-line description, "Fits in: {phases}", and its SCCM name (when "Show SCCM names" is on).
- **Items not allowed at the insert point** are greyed, with the reason and a fix link. Examples:
  - "Already in this sequence. Only one allowed."
  - "Runs in the boot image. Select a step in Install Windows first.", with the link "Add it to Install Windows instead".
- **Keyboard:** type to search, arrows move, Enter adds, Esc closes.
- **Adding** inserts the step, selects it, marks it Added, and focuses its first empty required field.

| Step (category) | In SCCM | Phases | Per sequence | Ready check item (default) |
|---|---|---|---|---|
| Install Windows (Windows) | Apply Operating System Image | Install Windows | exactly 1, required | "Windows installed", always holds |
| Apply OEM driver pack (Drivers and firmware) | Apply Driver Package | Install Windows, after Install Windows | 0 or 1 | "Drivers", on |
| Join (Windows) | Apply Network Settings (domain join) | Install Windows | exactly 1, required | "Joined to Microsoft Entra" or "Joined to the domain", always holds. "Enrolled in Intune": on for Entra, off for Hybrid |
| Set name (Windows) | OSDComputerName from OSDNameComputer.ps1 | Install Windows | exactly 1, required | none |
| Vendor updates (Drivers and firmware) | Run Command Line | Drivers and firmware | 0 or 1 | "BIOS and firmware", on |
| Windows Update (Updates) | Install Software Updates | Drivers and firmware, or Apps and policies | 0 or 1 | "Windows updates", on |
| Set LocalAdmin default password (Settings) | Apply Windows Settings | Apps and policies | exactly 1, required | "Local administrator", off |
| Branding bundle (Settings) | SCCM customization script | Apps and policies | 0 or 1 | "Lock screen and wallpaper", off |
| Install required apps (Software) | Install Application | Apps and policies | 0 or 1 | "Required apps", on |
| BitLocker (Settings) | Enable BitLocker | Apps and policies, or Verify | 0 or 1 | "BitLocker on", off (not recommended) |
| Run script (General) | Run PowerShell Script | any phase, if the script's "Runs in" matches (Prepare: Old Windows or Boot image; Install Windows: Boot image; later phases: First boot) | many | its own name, off |
| Restart (General) | Restart Computer | Drivers and firmware, Apps and policies, Verify | many | cannot hold |
| Wait for condition (General) | none (people loop a Run Command Line) | any phase | many | its own name, off |
| Group (General) | Group | any phase, 2 levels deep | many | n/a |

### 6.9 Editor (center pane): shell

- **Header:**
  - a 32px type tile (the .ph-tile look, smaller);
  - an editable name input labelled "Name on the splash and the job page";
  - a type line, for example "Vendor updates. In SCCM: Run Command Line". The "In SCCM" hints hide when the "Show SCCM names" checkbox at the bottom of the pane is off. That preference is stored in localStorage inside try/catch.
- **Changed strip** [G3], shown when the step differs from Production. An info strip: "Changed from Production v3: updates to install was All updates." with a "Revert to v3" link.
- **Tabs:** "Properties | Options", with SCCM's names. Options shows a count, for example "Options 1", when a condition, Continue, retry or turn-off is set.
- **Body:** stacked .field blocks, max-width 760px, gap 16px. Properties ends with a "Description" textarea.
- **Footer:** the save status ("Saved 8:20 AM" or "Read only").
- **Diff hints:** with Changes on, each changed field shows a 12px text2 line under it, "Was: All updates".
- **Validation:** invalid fields show red text under the field and put a red dot on the tree row.
- **Built-in steps:** read-only, with an i-lock line "Nimbus always does this. It cannot be moved, turned off or removed." plus a short description. Pre-flight checks still have two editable fields: "Minimum free space [15] GB (remote jobs)" and "Minimum battery [40] %".

### 6.10 Properties per step type

**Root (sequence properties)**
- Name input "Standard Laptop", followed by a read-only suffix chip "(Entra)".
- Description.
- Finish, read-only with i-lock: "Entra only. Set when the sequence was made. To change it, copy the sequence." Button "Copy as a new sequence".
- Checkbox "Lab only: runs only on lab VMs (NIMTEST-*)". Admins only. For Builders it is disabled, with the why "Only a Nimbus Admin changes this."
- **Variables table** with columns Name | Value | Description and a remove x on each row. Rows:
  - OSDUILanguage = en-US
  - OSDInputLocale = 0409:00000409
  - PowerPlan = Balanced ("Used by Set-PowerPlan")

  btn ghost "Add variable". Hint: "Use a variable in a step as {{Name}}. Variables are logged, so never put a password in one."
- **Built-in variables**, a read-only table with SCCM equivalents:
  - Manufacturer (_SMSTSMake)
  - Model (_SMSTSModel)
  - Vendor (lenovo, dell or other)
  - FormFactor
  - Serial
  - DeviceName (OSDComputerName)
  - WindowsRelease
  - WindowsBuild
  - Phase (like _SMSTSInWinPE)
  - Site and StartedFrom (Remote or Walk-up), added by ServiceNow
- Naming rule, read-only: "SITE-{L|D|T}{last 10 of serial}. The technician picks the site on the job."
- Engine, read-only: "0.6.0, pinned for this version".

**Install Windows**
- The Windows version picker (section 6.11).
- Disk, read-only: "Wipes the one internal disk (the job names it when there are more). Microsoft's UEFI layout plus the Nimbus partition."

**Apply OEM driver pack**
- Read-only: "Picked for each model and Windows release from the Lenovo and Dell catalogs."
- Coverage: "39 of 41 models in your fleet have a Windows 11 24H2 pack." Link "See the 2 without", which opens a small table: Model | Maker | Devices | Pack.
- Radio "If the model has no pack":
  - "Use Windows Update drivers and flag the model" (default);
  - "Stop and wait for IT".
- Line: "Lab VMs skip this step."

**Join (Entra)** (section 6.12).

**Set name**, read-only .kv:
- Rule: SITE-{L|D|T}{last 10 of serial}.
- Site: "Picked by the technician on the job (owner location, then the network, then UNK)."
- Letter: "L laptop (chassis 8, 9, 10, 14, 31, 32), T tablet (11, 30), D everything else."
- Check: "Free in the CMDB, Intune, Entra (and AD for Hybrid)."
- Lab VMs: "Keep their NIMTEST name."

**Vendor updates**
- Two .devcard maker blocks.
  - Lenovo: checkbox "Lenovo System Update", plus categories BIOS, Firmware, Drivers (all on) and a select "Critical and recommended".
  - Dell: the same with "Dell Command Update".
- Line: "Other makers and VMs skip this step."
- i-lock line: "BIOS passwords are fetched for each job from Settings, Credentials (bios-lenovo, bios-dell). They are never stored in the sequence or on the device."

**Windows Update**
- Three .opt cards:
  - "Only updates that need a restart" with a chip "Recommended": "The rest install after sign-in through Intune update rings."
  - "All updates": "Slower: adds about 7 min (v3 median)."
  - "None": "The device signs in without this month's security update until Windows Update runs."
- Checkbox "Also take drivers from Windows Update", with the hint "Always on for models with no driver pack."
- "Give up after [45] min".

**Restart**
- Read-only: "Restarts into Windows and the sequence carries on."
- Checkbox "Only if an earlier step asked for a restart" (on for s9).
- "Text on the splash": "Restarting to finish updates".

**Set LocalAdmin default password**, read-only .kv:
- Account: LocalAdmin.
- Password: "The default in Settings, Credentials. Released once for this job, never shown, never logged."
- Then: "Intune LAPS rotates it after sign-in. The job closes when it does."
- There is no password field anywhere in the builder.

**Branding bundle**
- .seg "Latest published | Pin a bundle".
- Latest: "Today 2026.10.1, published Sep 28 on Boot media."
- Pin: a select with 2026.10.1 and 2026.06.2.
- Checkboxes Wallpaper, Lock screen, Default user pictures (all on).
- Link "Boot media, Branding bundles".

**Install required apps**
- "Required": locked chips Microsoft 365 Apps and Cisco Secure Client, each removable with an x in drafts. btn ghost "Add a mapped app" opens a search over IntuneSync mapped applications.
- "Offered on the request", each with a "Ticked by default" checkbox: Adobe Acrobat (ticked), Minitab 22, Microsoft Visio, SolidWorks 2024, EZTol. These match the existing request screens.
- "Wait up to [45] min for the required apps".
- Infobox: "IntuneSync deploys these when the rebuilt device shows up. Only required apps hold the sign-in screen. Offered apps arrive after sign-in."

**Run script**
- Select "Script", from the library only, filtered by the phase's "Runs in". Options look like "Set-PowerPlan 1.1, first boot, signed Sep 2". Retired versions are disabled: "Set-PowerPlan 1.0 (retired)".
- "Parameters" (mono): `-Plan {{PowerPlan}}`.
- "Success codes": `0 3010`.
- "Time limit [30] min".
- Read-only: "Runs as SYSTEM."
- **Secret guard [G2]:** if Parameters matches /pass(word)?|pwd|secret|token/i followed by a value, show the error "This looks like a password. Secrets stay in Settings, Credentials, never in a sequence." It blocks Test and Submit.
- **Unknown variable:** a missing {{Name}} shows the error "No variable named PowerPlna. Add it on the sequence or fix the name."

**BitLocker**
- Select "Encryption" (XTS-AES 256 or XTS-AES 128).
- Checkbox "Used space only" (on).
- Read-only: "Protector: TPM".
- Read-only: "Recovery key saved to Microsoft Entra ID" (Hybrid: "to AD and Microsoft Entra ID").
- Hint: "Encryption carries on after sign-in."

**Wait for condition**
- Select "Wait until": AC power connected; Enrolled in Intune; Joined to Microsoft Entra; Domain controller reachable (Hybrid); A required app is installed; Registry value (key, name, data); File exists (path).
- "Check every [15] s".
- "Give up after [15] min, then", a select: "Wait for IT (Needs attention)" or "Go on".
- "Text on the splash": "Plug in the charger to continue".

**Group**
- Name and description.
- Its Options apply to every step inside.

### 6.11 Windows version picker (Install Windows; #builder-win, #builder-legacy)

**Mode:** two .opt radio cards side by side, stacked under 900px.
- "Follow a release", with a chip "Recommended": "Uses the release's latest approved build. When a Nimbus Admin approves a newer build, this sequence moves to it without a new version."
- "Pin one build": "Stays on one exact build until a new version changes it."

**Follow mode:** a "Release" select.
- optgroup "Windows 11":
  - "Windows 11 25H2 (latest approved 26200.6584)"
  - "Windows 11 24H2 (latest approved 26100.6584)", selected
- optgroup "Out of support":
  - "Windows 10 22H2 (latest approved 19045.6332), needs ESU"
- A release with no approved build shows disabled.

**Pin mode:** a "Build" select listing approved builds, newest first.
- "26200.6584, Windows 11 25H2, approved Sep 18"
- "26100.6584, Windows 11 24H2, approved Sep 16"
- "19045.6332, Windows 10 22H2, approved Aug 14"
- Disabled: "26100.6899, 24H2 (new, not tested)", "26200.6899, 25H2 (testing)", "26100.4946 (retired)".
- Switching modes keeps the current build: Follow 24H2 becomes Pin 26100.6584.

**Details:**
- Read-only .kv: Edition "Enterprise, always" (i-lock); Language "English (United States), en-us"; Architecture "x64"; Source "Microsoft business media from the catalog, hash checked".
- A "Today this installs" box (.devcard): "Windows 11 Enterprise 24H2, build 26100.6584, en-us. 4.6 GB from Microsoft, checked against the catalog's SHA-1."
- Infobox: "Build 26100.6899 was found today and is not approved yet. Once a Nimbus Admin approves it, this sequence moves to it." Link "Windows versions".

**Windows 10 22H2 picked:** the tree row gets the amber "Windows 10" chip at once.
- Alertline 1: "Windows 10 22H2 reached end of support on October 14, 2025. Devices need Extended Security Updates (ESU) to keep getting security fixes. ESU year 1 ends October 13, 2026."
- Alertline 2: "Newer Lenovo and Dell models often have no Windows 10 driver pack. Nimbus then uses Windows Update drivers and flags the model on the job. 9 models in your fleet have none." Button ghost "See models".
- Required checkbox in a draft [G3]: "This sequence is only for devices that must stay on Windows 10". Until it is ticked there is an error in Problems.
- On read-only Legacy v1 the checkbox shows as "Acknowledged by Nick B., Jun 3".

Windows 10 is never preselected anywhere.

### 6.12 Join and the finish (#builder-join, #builder-hybrid)

- Type line: "Join. In SCCM: Apply Network Settings (domain join)".
- **Finish card, read-only:**
  - "Entra only: provisioning package, fetched for this job. Works on any network." Below it, an alertline: "Token expires Oct 22, 2026 (21 days). New Entra jobs fail after that." Admins see a button "Renew in Settings, Credentials" (toast).
  - "Hybrid: offline domain join file made on nimbus-srv01 for this job, then Microsoft Entra hybrid join."
- **Hybrid fields:**
  - Domain, read-only: "corp.local (sample)".
  - Select "OU": "Engineering Workstations", "Standard Workstations", "Legacy Workstations". The full DN shows in mono below, for example `OU=Engineering Workstations,OU=Computers,DC=corp,DC=local`.
  - Note: "The connector on nimbus-srv01 makes the join file for each job with the existing join account. The first sign-in needs a domain controller: office network or VPN."
  - With no OU picked, an error: "Join: pick an OU."
- **Ready check items this step offers:**
  - "Joined to Microsoft Entra" (or "Joined to the domain"): always holds.
  - "Enrolled in Intune": on for Entra. Off for Hybrid, with the hint "Hybrid devices enroll after Entra Connect syncs them, often after the first sign-in. Holding for it can add 30 min or more."

### 6.13 Options tab (#builder-options)

Sections in SCCM's order:

1. **Turn off.** Checkbox "Turn off this step", hint "It stays in the sequence and never runs." When it is ticked, a "Why it is off" input appears. Its text becomes the tree row tooltip, with the name of who turned it off and when.
2. **Continue on error.** Checkbox "Continue on error".
3. **Retry and time limit.**
   - "Retry up to [0] times, [1] min apart". The default is 0; Vendor updates uses 2.
   - "Stop the step after [30] min".
4. **Hold the sign-in screen.**
   - Checkbox "Hold the sign-in screen until this step finishes", then "Shown on the splash as", a text input with 32 characters max.
   - Locked on for Install Windows and Join: "Always holds."
   - Disabled for Restart: "Restarts do not hold the sign-in screen."
5. **"If it fails"** box (.infobox). A live sentence computed from Continue and Hold:

| Hold | Continue on error | Sentence |
|---|---|---|
| off | off | "The device waits on the Needs attention screen until IT retries or skips it." |
| on | off | "The device waits on the Needs attention screen until IT retries or skips it. Sign-in stays locked." |
| on | on | "The rest of the sequence runs, then the device waits for IT before sign-in." |
| off | on | "It is logged, the job carries on and finishes with a warning." |

6. **Conditions.**
   - Header: "Run this step [Always | Only if]". With Only if: "[all | any] of these are true".
   - Each condition is a sentence row: type, operator, values, and a remove x.
   - Condition types:
     - Chassis: is, is not. Values Laptop, Desktop, Tablet (multi). Hint "From the naming rule's chassis letter."
     - Make and model: Make (Lenovo, Dell, Other), plus an optional Model "is one of" or "starts with", picked from fleet models.
     - Site: is one of, is not one of. Site codes.
     - Variable: a name from the sequence or built-in variables, with equals, not equals, exists, matches, and a value.
   - "Add condition" menu: Chassis, Make and model, Site, Variable, "Group of conditions (all or any)". Only one nested level.
   - Plain-words summary, for example "Runs on laptops only."
   - Reach line: "Matches 318 of 430 devices with the agent."
   - "Check a device" [G2]: a serial or name input. Example result: "NYC-LPF4XK2M1 (ThinkPad T14 Gen 5, laptop, NYC): runs."
   - A rule set no device can match gives a warning: "No device matches these conditions, so this step never runs."
   - A condition change updates the tree tooltip and the reach line, debounced 300 ms.
   - A child of a group shows: "Also applies: the group Desktops only runs only if Chassis is Desktop."
7. **Required steps** show only Retry and time limit, with the line "Required steps always run and always stop the job when they fail."

Sample (#builder-options): s1 Wait for condition: AC power connected. Only if, all: Chassis is Laptop. Continue off. Retry 0. Stop after 15 min. Not held. Summary "Runs on laptops only. Matches 318 of 430 devices."

### 6.14 Rail: Changes and Problems [G3]

**"Changes from Production v3"**
- Sub "4 changes".
- Sentence rows: a diff chip, one sentence, an optional time chip, and links "Show" (selects the step) and "Revert" (drafts only). Rows:
  - Added: "Added Wait for condition: AC power connected to Prepare. Laptops only. Waits up to 15 min, then Needs attention."
  - Changed: "Windows Update: updates to install changed from All updates to Only updates that need a restart." Chip "-7 min".
  - Changed: "Branding bundle: changed from 2026.06.2 to 2026.10.1."
  - Removed: "Removed Run script: Disable-FastStartup 1.0 from Apps and policies."
- Muted line: "No changes to Windows (both follow 24H2), the ready check, variables or sequence settings."
- Footer: "About 31 min to sign-in (v3 median 38 min)."

**"Problems"**
- An okline "No errors" when there are none.
- Otherwise rows with a red or amber dot. Each row selects its step.
- **Errors** (block Test and Submit):
  - Hybrid with no OU.
  - A script retired from the library or unsigned.
  - A parameter that looks like a password.
  - An unknown {{variable}}.
  - A pinned build that is no longer Approved.
  - Windows 10 without the acknowledgement.
  - An empty required field.
- **Warnings** (acknowledged by name at Submit):
  - Continue on error on BitLocker or on a step that holds sign-in.
  - Windows Update set to All updates.
  - Windows 10 22H2.
  - Models without a driver pack for the chosen release.
  - A changed step a VM cannot test (driver pack, vendor updates).
  - Provisioning token within 30 days.
  - Conditions that match no device.
- Sample v4: 0 errors and 2 warnings:
  - "BitLocker has Continue on error. A failure only shows on the job page."
  - "The provisioning package token expires Oct 22 (21 days). New Entra jobs fail after that."

### 6.15 Ready check tab (#builder-gate)

**Intro and chips**
- Intro: "The device goes to the sign-in screen when every item here is done. Speed first: hold only what a user needs at the first sign-in."
- Chips: "7 checks" and "About 31 min to sign-in (v3 median 38 min over 212 jobs)".

**Layout:** .grid.cols.
- Left card "Holds the sign-in screen". Row columns: hold checkbox | "Shown on the splash as" (input, 32 max) | From step (a link that opens the step) | Median time it adds | a lock badge where it always holds. Rows follow step order:

| Item | From step | Median | Hold |
|---|---|---|---|
| Windows installed | Install Windows | 14 min | always (lock) |
| Drivers | Apply OEM driver pack | 2 min | on |
| Joined to Microsoft Entra | Join | 1 min | always (lock) |
| Enrolled in Intune | Join | 2 min | on |
| BIOS and firmware | Vendor updates | 5 min | on |
| Windows updates | Windows Update | 4 min (v3: 11 with All updates) | on |
| Required apps | Install required apps | 3 min | on |
| Local administrator | Set LocalAdmin default password | under 1 min | off |
| Lock screen and wallpaper | Branding bundle | under 1 min | off |
| BitLocker on | BitLocker | 8 min, "Not recommended: encryption carries on after sign-in" | off |
| Desktop power plan | Run script: Set-PowerPlan | under 1 min | off |

  The "on" rows add up to 31 min. Off rows use text2.
- Under the list, a setting: "If sign-in is still held after [60] min, the device shows Needs attention" [G2, G3].
- Right column:
  - Card "Never holds the sign-in screen", with lock rows:
    - "LAPS rotates LocalAdmin. The job closes when it does."
    - "Optional apps picked on the job"
    - "Intune policies and compliance"

    Hint: "These finish after sign-in in every sequence."
  - Card "On the device": a splash preview reusing the job page's `.gate` list. It lists the held items' text in step order, each with a wait dot.
- Toggling a row updates the estimate, the tree's Holds badges, the step's Options checkbox, the glance strip and the Changes rail, all together. Editing the text updates the preview live. There is no separate ordering.

### 6.16 History tab (#builder-history)

**Versions card:** a table with a compare checkbox on each row.

| Version | State | Windows | Changes | Made by | Lab test | Approved | In Production | Jobs | Ready rate |
|---|---|---|---|---|---|---|---|---|---|
| v4 | Draft | 24H2, latest approved | 4 changes | Dana Park, Sep 30 | Passed Oct 1 8:41 AM | | | 1 lab job | |
| v3 | Production | 24H2, latest approved | 3 changes | Dana Park, Sep 8 | Passed Sep 9 | Nick B., Sep 12 | Sep 12 to now | 212 (30 days) | 96% |
| v2 | Retired | pinned 26100.4946 | 2 changes | Nick B., Jul 28 | Passed Jul 30 | Ravi Kumar, Aug 4 | Aug 4 to Sep 12 | 340 | 94% |
| v1 | Retired | pinned 26100.4351 | First version | Nick B., Jun 30 | Passed Jul 1 | Ravi Kumar, Jul 1 | Jul 1 to Aug 4 | 88 | 91% |

- Button "Compare selected". It needs two ticks; the default compares v3 with v4.
- Old versions have "Copy to a new draft". It is disabled while a draft is open, with the why "Finish or abandon Draft v4 first". A rollback is a new version and goes through approval.

**Compare card**
- Header "v3 Production compared with v4 Draft", with a .seg "Changes only | Whole sequence".
- Lines are grouped by phase and use the same sentences and chips as the rail, each with "Show in editor".
- Whole sequence: two aligned columns. Unchanged rows are plain, changed rows info-bg, added rows ok-bg on the right, removed rows err-bg on the left.

**Bottom (.grid.cols)**
- "Windows builds this sequence used" (.tl style):
  - "Jul 1: v1 pinned 26100.4351"
  - "Aug 4: v2 pinned 26100.4946"
  - "Sep 12: v3 follows 24H2, on 26100.4946"
  - "Sep 16: moved to 26100.6584 when Nick B. approved it"
- "Activity":
  - "Oct 1, 8:41 AM: Lab test passed on NIMTEST-02 (revision 12)"
  - "8:27 AM: Dana Park started a lab test"
  - "8:20 AM: Dana Park changed Windows Update to Only updates that need a restart"
  - "8:12 AM: Dana Park changed Branding bundle to 2026.10.1"
  - "Sep 30, 5:05 PM: Dana Park removed Disable-FastStartup"
  - "4:58 PM: Dana Park added Wait for condition: AC power connected"
  - "4:50 PM: Dana Park created Draft v4 from v3"

### 6.17 Review tab (#builder-review) [G3]

- **Header state:** pill att "v4 Awaiting approval". Header buttons: "Approve and make Production" (pri), "Send back to draft" (ghost), "Compare with v3" (ghost).
- **Info .banner:** "Dana Park asks to make v4 Production." Below it, her note quoted: "Two v3 jobs lost power mid-image, so laptops now wait for the charger. Installing only updates that need a restart cuts about 7 min. New lock screen branding. Fast Startup is now off by Intune policy."
- **Layout:** .grid.cols.
  - Left: "What changes from Production v3". The 4 sentences, each with a Was | Now mini table and "Show step". Footer "About 31 min to sign-in (v3 median 38 min)".
  - Right column:
    - "Lab test": okline "Passed 8:41 AM on NIMTEST-02, revision 12, 13 min 40 s, 42 events." Line: "A VM skips the OEM driver pack and vendor updates. This version does not change them." Link "Open lab job".
    - "Who it affects": "Production v3 ran 212 jobs in 30 days. 2 scheduled jobs use v3 (MEX-LPF3XZ9Q1 tonight, CHI-L6TY3R9 Friday). Dana Park chose to keep them on v3. Running jobs always finish on their version."
    - "Acknowledged warnings": the 2 warnings, each with "Dana Park, 9:20 AM".
- The Steps tab opens with Changes on.

### 6.18 Jobs tab

A table with columns Device | Version | Windows build | Time to sign-in | Result | Finished. Reuse the Overview's Finished today rows: NYC-LPF2MK7Q4 Ready, MEX-LPF1RT8W2 Ready, NYC-LPF0QW3E5 Rolled back. Link "All jobs" goes to #job.

### 6.19 Dialogs and drawers

All are `.dlg` (centered, max 560px, `.wide` 720px), or `.drawer` (right side, 480px), over a `.scrim`. Under 560px they become full-screen sheets. Focus is trapped inside, Esc closes, and focus returns to the opener.

**Test on lab VM (#builder-test)**
- Title: "Test Draft v4 on a lab VM".
- Select "Lab VM": "Any free lab VM" (default), "NIMTEST-01, free", "NIMTEST-02, free", "NIMTEST-03, busy until about 9:40 AM" (disabled).
- .seg "Start as: Remote (agent) | Walk-up (boot menu)".
- "Act as this device": Make (Lenovo), Model (ThinkPad T14 Gen 5), Chassis (Laptop), Site (NYC). Hint: "Steps with conditions run as they would on this device. The VM itself stays a VM."
- Read-only: "Windows: 26100.6584 (what this draft gets today). Revision 12."
- Alertline: "VMs skip Apply OEM driver pack and Vendor updates; they show Skipped on VM. Prove drivers and BIOS on a physical Lenovo or Dell."
- Checkbox, off by default [G3]: "Submit for approval when the test passes". Ticking it reveals the Submit fields below (Why, warning acknowledgements, When approved), and the button becomes "Start lab test, submit when it passes".
- Footer: "Cancel" and "Start lab test".
- Starting runs a time lapse of about 5 s from 0 to 100%, through the phase names, then "Passed". Toast: "Lab test passed on NIMTEST-02 in 13 min 40 s." On #builder-testing the progress is frozen.

**Submit for approval (#builder-submit)**
- Title: "Submit Draft v4 for approval".
- "What changed from v3": the 4 sentences, read-only.
- Okline: "Lab test passed 8:41 AM on NIMTEST-02, revision 12."
- "Why": a required textarea. The sample is Dana's note.
- "Warnings to acknowledge": one required checkbox per warning, for example "I know BitLocker has Continue on error." and "I know the provisioning token expires Oct 22."
- Radio "When approved":
  - "v4 becomes Production. The 2 scheduled jobs keep v3." (default)
  - "v4 becomes Production and the 2 scheduled jobs that have not started move to v4."
- Read-only: "Approver: a Nimbus Admin who did not work on this version (Nick B. or Ravi Kumar). They get a notice."
- Footer: "Cancel" and "Submit for approval". The button stays disabled until Why is filled and every box is ticked, with the why "Fill in Why and tick each warning".
- Toast: "Submitted. Nick B. and Ravi Kumar were asked to approve v4." When Nick submits, the line names Ravi Kumar only.

**Approve**
- Title: "Approve Standard Laptop (Entra) v4?"
- Bullets:
  - "v4 becomes Production for new jobs."
  - "v3 is retired and kept in History."
  - "The 2 scheduled jobs keep v3."
  - "Running jobs finish on their version."
- Required checkbox: "I checked the changes and the lab test."
- Optional note.
- Footer: "Cancel" and "Approve and make Production".
- Toast: "v4 is now Production. New jobs use it. v3 is kept in History." The list row then shows Production v4 and Open version None.

**Send back to draft**
- A required note. Button "Send back to Dana Park".
- Toast: "Sent back to Dana Park with your note."

**Withdraw**
- Confirm: "Withdraw v4 from approval? It goes back to Draft and the approvers' request is closed." Button "Withdraw".

**New task sequence (#sequences-new, and Copy as a new sequence)**
- Name input, with a live read-only suffix "(Entra)" or "(Hybrid)". Duplicate names show an error: "A sequence with this name already exists."
- Description.
- Finish .opt cards:
  - "Entra only": "Provisioning package fetched for each job. Works on any network."
  - "Hybrid": "Offline domain join file from nimbus-srv01. Needs an OU. The first sign-in needs the office network or VPN." Picking it reveals the OU select.
- Note: "The finish is set for the life of the sequence. To change it later, copy the sequence."
- "Start from" radio:
  - "A copy of" (default), with a select of Production versions defaulting to Standard Laptop (Entra) v3.
  - "Nimbus standard steps" (every required step with safe defaults).
- "Windows": the Release select, defaulting to "Windows 11 24H2, latest approved". Windows 10 22H2 is last, under "Out of support". Picking it shows the warning and the acknowledgement.
- Footer: "Cancel" and "Create Draft v1". It opens the builder on v1 with the root selected, and the toast "Created Field Laptop (Entra) Draft v1. Test it on a lab VM before you submit it."

**Preview for a device (#builder-preview)**
- A .drawer with a search "Serial, device name or model".
- Result header: "NYC-LPF4XK2M1. ThinkPad T14 Gen 5, Lenovo, laptop (chassis 10), NYC".
- Every step is marked "Runs" (green dot) or "Skipped" (hollow dot) with its reason. Examples: "Group Desktops only: skipped, Chassis is Desktop". "Export-OldDeviceInfo: runs on remote jobs only".
- Resolved values:
  - Windows 26100.6584.
  - Driver pack "Lenovo ThinkPad T14 Gen 5, Windows 11 24H2".
  - Vendor tool "Lenovo System Update. BIOS password bios-lenovo fetched at run time".
  - Name "NYC-LPF4XK2M1 (site picked on the job)".
  - The 7 ready check items.
- Footnote: "Preview only. Nothing is sent to the device."
- On Windows 10 Legacy, "Dell Latitude 7450" shows "No Windows 10 driver pack. Windows Update drivers, model flagged."

### 6.20 Role differences in the builder

| Role | What it can do |
|---|---|
| Technician | Production only, read-only. Technician banner. No toolbar edits, no Test, Submit or More. Version menu lists Production only. Ready check and History tabs read-only |
| Sequence Builder | Edit drafts, Create draft, Test, Submit, Withdraw, Abandon. No Approve. On the Review state they see "Only a Nimbus Admin approves. Waiting for Nick B. or Ravi Kumar." The Lab only checkbox is disabled with its why |
| Nimbus Admin | Everything. Approve only versions they did not edit or submit |

## 7. Windows versions (#windows)

**Header (.ph)**
- Tile i-grid, eyebrow "Imaging", title "Windows versions".
- Sub: "Found automatically: the connector on nimbus-srv01 reads Microsoft's catalog every day. Enterprise edition only. Jobs only get Approved builds."
- Controls: ph-tag with a green pip "Catalog read today 6:12 AM". The pip turns amber when the last read is more than 36 hours old. btn ghost "Read the catalog now" (Builders and Admins), with the toast "Asked nimbus-srv01 to read the catalog. New builds show here in about a minute."
- ph-bot "Waiting on you" feeds:
  - blue "1 new build to test";
  - blue "1 lab test running";
  - amber "Windows 10 22H2: ESU year 1 ends Oct 13".

**New build card:** a .card with a 3px blue left bar.
- Title: "New build found: Windows 11 Enterprise 24H2, build 26100.6899".
- Text: "Found today at 6:12 AM in Microsoft's catalog. en-us, x64, 4.7 GB, SHA-1 recorded. When it is approved, the 2 sequences that follow 24H2 move to it: Standard Laptop (Entra) and Engineering Workstation (Hybrid). Shared Device (Entra) is pinned to 26100.6584 and stays."
- A mini stage row: "New (now)", "Lab test (about 14 min)", "Approve".
- Buttons:
  - pri "Test on lab VM" (Builders and Admins).
  - "Approve", disabled, with the why "Approve after a passed lab test".
  - ghost "Retire this build" (Admins).
- Tested state (#windows-tested):
  - Okline: "Lab test passed 9:30 AM on NIMTEST-01 with Standard Laptop (Entra) v3, 13 min 52 s."
  - Approve becomes pri; Test becomes ghost "Test again".
- Builder view: Approve and Retire are disabled, with the why "Only a Nimbus Admin approves or retires builds."
- Technician view: text only, no buttons.

**Lifecycle legend:** four pills joined by i-chev.
- New (pill run): "Found by the connector".
- Testing (pill att): "A lab VM images with it".
- Approved (pill ok): "Jobs can get it".
- Retired (pill wait): "Kept for history, cannot be picked".

**Filter row**
- .seg "All | New 1 | Testing 1 | Approved 3 | Retired 1".
- Select "Release: All releases".
- Checkbox "Show retired releases".

**Table**
- Columns: Build (mono, bold) | Status | Edition | Language | Found | Used by | Support ends | Actions.
- Release group header rows span the table.
- "Used by" cells name each sequence with a "follows" or "pinned" chip.
- Support ends coloring: normal when more than 12 months away, amber within 12 months, red when passed.

Group **"Windows 11 25H2. Latest approved 26200.6584. Followed by 1 sequence."**
- 26200.6899 | pill att "Testing 46%, NIMTEST-03" | Enterprise | en-us | Today 6:12 AM | "None yet. 1 sequence moves to it when approved." | Oct 10, 2028 | "View test".
- 26200.6584 | pill ok "Approved" plus chip "Latest" ("Sep 18, Nick B.") | Enterprise | en-us | Sep 10 | "Lab Workstation (Entra) v2, follows" | Oct 10, 2028 | kebab.

Group **"Windows 11 24H2. Latest approved 26100.6584. Followed by 2, pinned by 1."**
- 26100.6899 | pill run "New" | Enterprise | en-us | Today 6:12 AM | "None yet. 2 sequences move to it when approved." | Oct 12, 2027 | btn "Test on lab VM". The row is tinted info-bg.
- 26100.6584 | Approved, Latest ("Sep 16, Nick B.") | Enterprise | en-us | Sep 10 | "Standard Laptop (Entra) v3 and Draft v4, follow. Engineering Workstation (Hybrid) v2, follows. Shared Device (Entra) v1, pinned." | Oct 12, 2027 | kebab.
- 26100.4946 | pill wait "Retired Sep 30" | Enterprise | en-us | Jul 9 | "None. 151 jobs ran on it" | Oct 12, 2027.

Group **"Windows 10 22H2"**, with a warn-tinted header: "Out of support since October 14, 2025. Extended Security Updates needed. Newer models may have no Windows 10 driver pack. Never the default for a new sequence."
- 19045.6332 | Approved, Latest ("Aug 14, Nick B.") | Enterprise | en-us | Aug 12 | "Windows 10 Legacy (Hybrid) v1, pinned" | pill err "Ended Oct 14, 2025" above amber "ESU year 1 to Oct 13, 2026".
- Under it, a ghost button "See the 9 models without a Windows 10 driver pack".

With "Show retired releases" (#windows-retired): group "Windows 11 23H2, retired release", row 22631.5909 | Retired Jul 9 | None | Nov 10, 2026.

**Interactions**
- A row click opens the build drawer.
- Retire is blocked while a sequence pins the build: "Pinned by Shared Device (Entra) v1. Change the pin in a new version first."
- Retiring the only approved build that sequences follow is also blocked, with the sequences named.

**Build drawer (#windows-build)**
- Title "Windows 11 24H2, 26100.6899" with its status pill.
- .kv: Edition Enterprise; Language en-us; Architecture x64; Image name "Windows 11 Enterprise"; Size 4.7 GB; SHA-1 (mono, truncated, with a "Copy" button that shows a toast); Download "Microsoft's ESD host over HTTP, accepted only when the hash matches"; Found "Oct 1, 6:12 AM, by the connector on nimbus-srv01"; Support ends Oct 12, 2027.
- Then a status history (.tl): Found, then later Lab test started, Passed, Approved. Then lab tests, "Used by", and jobs on this build.

**Test dialog (#windows-test)**
- Title: "Test 26100.6899 on a lab VM".
- Select "Sequence to run": defaults to "Standard Laptop (Entra) v3, the most used sequence that follows 24H2".
- Select "Lab VM".
- Note: "The VM installs this build in place of the sequence's own. Real jobs are not affected."
- Button "Start lab test". The row becomes Testing with a percent.

**Approve dialog (#windows-approve)**
- Title: "Approve Windows 11 24H2, build 26100.6899".
- Okline with the lab result.
- "What happens":
  - "2 sequences that follow 24H2 move to it: Standard Laptop (Entra) and Engineering Workstation (Hybrid)."
  - "2 scheduled jobs that have not downloaded Windows yet get it (MEX-LPF3XZ9Q1 tonight, CHI-L6TY3R9 Friday)."
  - "Jobs already running keep 26100.6584."
  - "Shared Device (Entra) v1 is pinned and stays on 26100.6584."
  - "26100.6584 stays Approved for pins and fallback."
- Optional note.
- Footer: "Cancel" and "Approve build 26100.6899".
- Toast: "Approved. 2 sequences now use 26100.6899." The Latest chip moves, the sidebar badge drops, the list's Windows column updates, and each affected sequence's History records the move.

**Retire dialog**
- "Retire 26100.4946? It stays in this list for history and can no longer be picked."
- Required reason. Button "Retire build".

**Responsive:** at 1024 hide Edition and Language; they show in the drawer and in the group header "Enterprise, en-us". Under 900px keep Build, Status and Used by; rows open the drawer. The new build card's buttons wrap below the text, like `.banner`.

## 8. Settings, Access (#settings, #access)

**Header (.ph)**
- Tile i-shield, eyebrow "Imaging", title "Settings".
- Sub: "Who can use Nimbus, approval rules, sites and credentials. Nimbus Admins only. Every change is recorded."

**Tabs:** Access | Approval rules | Sites and naming | Credentials | Agents and check-in | Notifications. Only Access is designed. The other tabs show `.placeholder` "Designed in a later round."

**Access tab, top to bottom:**

1. **`.stats`** (4 cells):
   - "Technicians: 84 people", "2 groups and 5 people, counted once";
   - "Sequence Builders: 2 people", "Dana Park, Omar Haddad";
   - "Nimbus Admins: 2 people", "Nick B., Ravi Kumar";
   - "Changes in 30 days: 11".
2. **Card "Who has access"** (full width).
   - Header actions: search "Check a person" and btn pri "Grant access".
   - Check a person result (#access-check), inline under the header: "Wei Tan: Nimbus Technician through Global Service Delivery. All sites. Not a Sequence Builder or Nimbus Admin." For a person with several grants: "Access adds up: the widest grant wins."
   - Table columns: Granted to | Role | Sites | Members | Granted by | Reason | Ends | Actions ("Edit", "Remove access").

| Section | Granted to | Role | Sites | Members | Granted by | Reason | Ends |
|---|---|---|---|---|---|---|---|
| Groups | Global Service Delivery | Nimbus Technician | All sites | 48 | Nick B., Sep 30 | RITM0045002, Nimbus rollout | none |
| | Service Desk | Nimbus Technician | All sites | 31 | Nick B., Sep 30 | RITM0045002 | none |
| | Imaging Engineering | Nimbus Admin | All sites | 2 (Nick B., Ravi Kumar) | Nick B., Sep 30 | Imaging engineering | none |
| People, through Nimbus Sequence Builders (2) | Dana Park | Sequence Builder | All sites | | Nick B., Sep 30 | Imaging engineer | none |
| | Omar Haddad | Sequence Builder | All sites | | Nick B., Sep 30 | Imaging engineer | none |
| People, through Nimbus Technicians (5) | Lena Fischer | Technician | MIL | | Nick B., Oct 1 | RITM0045301, Milan local IT | none |
| | Arjun Mehta | Technician | SNG, JAK | | Ravi Kumar, Sep 30 | RITM0045288 | none |
| | Carlos Ruiz | Technician | MEX, plus warn chip "Also in Service Desk, so all sites apply" | | Nick B., Oct 1 | RITM0045310 | none |
| | Hannah Wright | Technician | All sites | | Ravi Kumar, Oct 1 | Contractor, imaging rollout | Dec 31, 2026 |
| | Tomas Silva | Technician | SAV, CHI | | Nick B., Oct 1 | RITM0045330 | none |

3. **.grid.cols**
   - Left: card "Change history".
     - .seg "All | Grants | Removals | Site changes" and btn ghost "Download CSV" (toast).
     - Columns: When | Who | Change | Details. Rows:
       - Oct 1, 4:12 PM, Nick B.: "Granted Nimbus Technician to Lena Fischer", "Site MIL. RITM0045301."
       - Oct 1, 2:30 PM, Ravi Kumar: "Granted Nimbus Technician to Hannah Wright", "All sites, ends Dec 31, 2026."
       - Oct 1, 11:02 AM, Nick B.: "Changed sites for Carlos Ruiz", "MEX (was MEX, MIL)."
       - Oct 1, 9:05 AM, Nick B.: "Granted Nimbus Technician to Tomas Silva", "SAV, CHI. RITM0045330."
       - Sep 30, 4:02 PM, Nick B.: "Removed Nimbus Technician from Jamie Cole", "Left the company. Removed from Nimbus Technicians."
       - Sep 30, 3:48 PM, Ravi Kumar: "Granted Nimbus Technician to Arjun Mehta", "SNG, JAK."
       - Sep 30, 3:44 PM, Nick B.: "Granted Nimbus Sequence Builder to Dana Park and Omar Haddad"
       - Sep 30, 3:40 PM, Nick B.: "Granted Nimbus Technician to Global Service Delivery and Service Desk", "All sites."
       - Sep 30, 3:35 PM, Nick B.: "Granted Nimbus Admin to Imaging Engineering"
     - Footer: "History cannot be edited."
   - Right: card "What each role can do" (.kv):
     - Nimbus Technician: "Request and start jobs, assign serials, claim walk-up devices, pick the site for names, retry or skip failed steps."
     - Nimbus Sequence Builder: "Builds and tests task sequences and Windows versions, and submits versions for approval. Cannot approve, retire, or change settings, credentials or access."
     - Nimbus Admin: "Everything both roles do, plus approving and retiring sequence versions and Windows builds, boot media, settings, credentials, access and sites. Approves bulk jobs."
     - Note: "A technician limited to some sites only sees those sites in the site picker."
   - Right: card "When approval is needed" (read-only, architecture 4a):

| Job | Approval |
|---|---|
| Walk-up, claimed at the device | None. The claim is the approval |
| Remote, the ticket's caller is the current user, or nobody signed in for 14 days | None. Nimbus checks it |
| Remote, no match or no ticket | A second technician, not the requester |
| Bulk, more than 10 devices | A Nimbus Admin |
| New task sequence version | A Nimbus Admin who did not work on it |

     Footer: "Set on the Approval rules tab (later round)."

**Grant access drawer (#access-grant)**
- Title "Grant access".
- .seg "Grant to: A group | A person".
- Search over ServiceNow groups or users. The result shows as a card: "Mateo Rossi, Milan, Local IT", or "Global Service Delivery, 48 members".
- Person infobox: "Mateo Rossi is added to the Nimbus Technicians group, so the grant is listed here and every change is in the history."
- Overlap alertline (#access-overlap): "Carlos Ruiz is already a Technician through Service Desk (all sites). A site limit here has no effect while he is in that group."
- Role: three .opt cards (Nimbus Technician, Nimbus Sequence Builder, Nimbus Admin), using the role card texts.
  - Admin adds the line "The other Nimbus Admins get a notice."
  - People get the Builder or Admin role through the Nimbus Sequence Builders or Imaging Engineering group.
- Sites: radio "All sites" or "Only these sites". The second shows toggle chips for the 19 codes.
  - Hint: "Limited technicians only see these sites in the site picker."
  - Disabled for Builder and Admin, with the why "Only technicians can be limited to sites."
- Ends: radio "No end date" or "On", with a date input.
- Required "Reason or ticket": "RITM0045342, Milan local IT backup".
- Summary (.infobox): "Mateo Rossi becomes a Nimbus Technician for MIL from his next sign-in. Recorded in the change history."
- Sticky footer: "Cancel" and pri "Grant Nimbus Technician to Mateo Rossi". The label follows the choices. The button stays disabled until a grantee and a reason are filled in.
- Granting adds the row with a 2 s highlight, adds a history row, and shows the toast "Mateo Rossi is now a Nimbus Technician for MIL."

**Edit:** opens the drawer prefilled, with the button "Save changes". A reason is required.

**Remove access (#access-remove)**
- "Remove Nimbus Technician from Lena Fischer? She is removed from the Nimbus Technicians group. Jobs she already started keep running. This stays in the change history."
- Required reason. Button "Remove access" (danger).
- For a group, it adds "48 people lose access unless another grant covers them."

**Guards** [G2]
- "You cannot remove your own Nimbus Admin access."
- "Imaging Engineering is the only Nimbus Admin grant. Add another before you remove it."
- When an end date passes, the grant ends on its own and a history line reads "Access ended (end date)".

**Responsive:** at 1024 hide Members and Granted by (they fold into the name cell). Under 900px rows stack: name, role pill and site chips, with actions in a kebab. The drawer is full screen.

## 9. Site picker (Reimage #devName, Claim #claimName)

**Control (`.sitepick`)**
- One bordered row, 36px tall (44px with 16px text under 900px):
  - a native `<select>` (mono 600 14px, 104px wide, square right corners);
  - joined to a read-only `<output>` suffix (surface2, mono, i-lock 12px, no focus stop, `aria-label="Fixed part of the name: L for laptop, then the serial PF3XZ9Q1"`).
- The group has role=group and the label "New name" (Reimage) or "Name" (Claim), plus a chip "Naming rule".
- An aria-live region announces the full name.
- Under 900px the select takes the full width minus the suffix.

**Options**
- The 19 site codes only, alphabetical.
- "UNK (pick a site)" is a disabled placeholder, shown only when the site is unknown.
- A site-limited technician sees their codes, with the others in a disabled optgroup "Outside your access".

**Lines under the control**
1. **Fixed part:** "Only the site can change. L means laptop (chassis type 10), then the serial PF3XZ9Q1." A tooltip on L: "L laptops (chassis 8, 9, 10, 14, 31, 32), T tablets (11, 30), D everything else."
2. **Source.** Show only the device's own /24, never other subnets.
   - Reimage: "Site from Alex Kim's location (MEX)."
   - Same owner: "Site from Sam Ortiz's location (MEX)."
   - Claim: "NYC from the network (192.168.14.x). Jordan Ellis has no office location."
   - Claim, owner Casey Morgan: "NYC from Casey Morgan's location."
   - Claim, shared device: "NYC from the network (192.168.14.x)."
   - After a manual pick: "Picked by you. Suggested: MEX from Alex Kim's location.", with the link "Use MEX".
3. **Name status** (aria-live polite).
   - Checking: spinner, "Checking the CMDB, Intune, Entra and AD". Lasts 600 ms.
   - Current name (ok), Reimage: "MEX-LPF3XZ9Q1 is this device's current name. No other device uses it."
   - Current name (ok), Claim: "NYC-LPF4XK2M1 is this device's current name. Its old records are replaced by this job." This fixes the old "Name is free" copy.
   - Free (ok): "CHI-LPF4XK2M1 is free in the CMDB, Intune, Entra and AD."
   - Taken (err, #claim-taken, picking SLC): "SLC-LPF4XK2M1 is in use in Entra by another device. Pick another site or ask a Nimbus Admin." Start is disabled.
   - Outside access (warn, #claim-limited): "NYC is outside your access (MIL). Ask a NYC technician or a Nimbus Admin." Start is disabled.

**Unknown site** (#claim-unk, #new-2-unk)
- The select shows "UNK" with an amber border and warn-bg.
- Claim devcard: "...on a network that is not an office (10.211.5.x)."
- Source: "No site found. The owner has no office location and 10.211.5.x is not an office network. Pick the site."
- Status: "Pick a site to check the name."
- Claim: "Start imaging" is disabled, with the why "Pick a site for the name to start".
- Reimage: Next on step 2 and "Schedule job" on step 4 are disabled, with the same why. The step 2 tab gets an amber dot.

**Home router** (#claim-home)
- Source: "BEJ from the network (192.168.86.x)."
- Amber alertline: "Some home routers use this range too (Google Nest Wifi, for one). Check the device is really at BEJ."
- Start stays enabled.

**Elsewhere**
- Changing the site re-runs the check and changes the source line to "Picked by you".
- Changing the owner (New, Same) re-suggests the site unless the technician picked one by hand.
- Review step 4 shows the name as "MEX-LPF3XZ9Q1 (site MEX from Alex Kim's location)". The plan line "...at the sign-in screen as MEX-LPF3XZ9Q1" uses the computed name.
- Lab VMs replace the control with read-only text: "NIMTEST-03. Lab VMs keep their own names."

## 10. Fixes to existing screens

- Reimage header sub: "Pick the device, what it gets and when. Most jobs need no approval; unusual ones go to a second technician or a Nimbus Admin."
- Reimage step 3: remove the checkbox "Also issue a timed code for a technician".
- Overview job row: "Boot menu, timed code by Sam Ortiz" becomes "Boot menu, claimed by Sam Ortiz".
- Reimage step 2: delete the old #devName hint ("You can change it"). The site picker replaces the input.
- Claim: #claimName and its hint are replaced by the site picker.
- Placeholder copy, per 3.1.

## 11. Responsive summary

The sidebar becomes off-canvas under 900px (existing). Pages never scroll sideways; only `.tw` tables scroll inside their card. Side gutter is 16px under 900px (existing).

| View | 1920 | 1366 | 1024 | 375 |
|---|---|---|---|---|
| Sequences | Full table. Recent changes and Lab VMs side by side | Full table, 2-line cells | Finish and To sign-in fold into the name cell | Sequence, Production and Open version only; Windows and the 30-day line fold under the name. Cards stack |
| Builder | 3 panes. Glance strip 4 across. Lifecycle stages in one row | Tree and editor; rail in a drawer | Tree 280px and editor; glance strip 2x2 | Tree only; editor as a full-screen sheet; stages stacked vertically; glance strip 2x2; header buttons: version, Test and Submit stay, the rest go under More |
| Ready check, History | .cols side by side | side by side | stacked | stacked; tables scroll in their card |
| Windows | All columns | All columns, Used by wraps | Edition and Language hidden | Build, Status and Used by; the drawer is full screen |
| Access | Stats 4 across, grants full width, .cols below | same | Stats 2x2, 2 columns hidden, cards stacked | Stacked rows, kebab actions, full-screen drawer |
| Claim and Reimage | unchanged layout | | | Site picker full width, 44px, native select |

## 12. Accessibility and keyboard

- **Tabs:** role=tablist/tab/tabpanel, aria-selected, arrow keys.
- **Tree:** role=tree/treeitem with aria-level, aria-expanded, aria-selected and a roving tabindex.
- **Menus:** role=menu, arrow keys, Esc.
- **Dialogs:** role=dialog, aria-modal, aria-labelledby.
- **Toasts:** role=status.
- Never use color alone; every badge has text.
- `:focus-visible` uses the existing outline.
- Hit targets are at least 32px on desktop and 44px on phones.
- `prefers-reduced-motion` stops the spinner and slide animations.

## 13. Acceptance click-through (run it before calling the build done)

1. #sequences, then click the Standard Laptop row. The builder opens on Draft v4, with Windows Update selected and Changes on.
2. Pick "All updates". You should see: "Saving..." then "Saved", revision 13, the Lab test stage amber, Submit disabled with its reason, the rail sentence gone, the estimate at 38 min, and a new warning. Undo restores revision 12 content, and the lab test shows Passed again.
3. Add, then Run script below Branding bundle. Problems shows an error until a script is picked. Type "-Password abc" into Parameters: the error appears and Test is disabled. Clear it and the error goes. Remove the step, then use Undo in the toast.
4. Open Install Windows and pick Windows 10 22H2. The warnings appear, plus the acknowledgement error and the tree chip. Switch back to 24H2.
5. On Ready check, turn BitLocker on: +8 min, a Holds badge appears and the Options checkbox follows. Turn it off.
6. Test on lab VM, then Start. The time lapse ends in Passed. Submit for approval: fill Why, tick both warnings, Submit. The state is Awaiting approval, and the Approve area names Ravi Kumar only, because Nick submitted.
7. Open #builder-review and Approve. v4 becomes Production and the header shows "Create Draft v5". #sequences shows Production v4 and Open version None.
8. #windows: Test on lab VM for 26100.6899, then Passed, then Approve. The Latest chip moves, the badge clears, and Standard Laptop and Engineering Workstation show 26100.6899 on #sequences.
9. #access: Grant access to Mateo Rossi for MIL. The row, the history line and the toast all appear. Try removing Imaging Engineering: the guard blocks it.
10. #claim: change the site and see Checking, then Free. Pick SLC and see Taken. #claim-unk shows Start disabled.
11. Switch View as to Sequence Builder and to Technician on #sequences, #builder and #windows, and check the role rules.
12. Repeat on #sequences, #builder, #windows, #access and #claim in the dark theme and at 375px. There must be no horizontal page scroll.
13. Search the whole file for em and en dashes; there must be none.

## 14. Screenshot set (for Nick's review)

Take these in the Browser pane:
- Every route in 3.3 at 1366x900, light theme.
- At 1920 and at 1024: #builder.
- At 375x812: #sequences, #builder, #builder-win (editor sheet open), #builder-gate, #windows, #access, #access-grant, #new-2, #claim, #claim-unk.
- Dark theme at 1366: #sequences, #builder, #builder-review, #windows, #access, #claim.

## 15. Assumptions this spec makes (for Nick to confirm; the UI presents them as normal behaviour)

1. Submit needs a passed lab test of the current revision, and any edit after the test needs a new test. "Submit when the test passes" softens the wait.
2. The approver is a Nimbus Admin who did not edit or submit the version. With 2 admins, one absence can delay approvals.
3. A Windows build is approved only after a passed lab test, with no override (architecture 5a: New, Testing, Approved).
4. The finish is fixed per sequence (it is stored on the sequence). To change it, copy the sequence.
5. Access end dates need a new field on `u_intune_img_access` and a daily job. Grants to groups need the role set on the ServiceNow group.
6. Site scope limits the site picker. Whether it also limits which jobs a technician sees, and walk-up claims at other sites, is open.
7. The script library needs storage, an upload flow and a signing flow (the Sign cert). Builders upload in this design.
8. Engine step types that are not in Nick's catalog: bios-settings, registry, appx-remove, sign-in-screen. Choose between a "BIOS settings" catalog item in Install Windows and a built-in step.
9. Site and StartedFrom are new variables ServiceNow adds to the plan for conditions.
10. ESU dates and how ESU keys reach devices need confirming. Enterprise activation (5a) is still open.
11. Every person, build number, OU path, model count, time and date is sample data.
