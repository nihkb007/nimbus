# Enrollment package renewal (draft 1, 2026-11-13)

Nick, 2026-11-13: "It would be cool if we could renew it automatically in ServiceNow ... Just renew the login", "Would be cool to
do directly in servicenow behind admin login and it just automatically track expiration and use that package but see it would need
to use the same settings as the existing package", "Add it to list, to build. This probably should be done pretty soon as well. It
should maybe have its own special section or page."

## What it is
Every Nimbus Entra enrollment uses the provisioning package (bulk token, hidden `package_` account, up to 180 days). Today a person
rebuilds it by hand in Windows Configuration Designer. This makes renewal one admin action in ServiceNow, twice a year:
1. ServiceNow tracks the real expiry of the package in use and warns ahead (30 days, then 14, then 7).
2. A Nimbus Admin presses **Renew Package** on its own page and signs in once with the company's package service account in
   Microsoft's own sign-in (no MFA on that account today). The password is typed into Microsoft's page only, never stored.
3. Nimbus Server builds the new package from the stored template with the same settings: only the new bulk token, the expiry
   and the package version change (`icd.exe /Build-ProvisioningPackage`, Windows ADK, already on the server for boot images).
4. A lab VM enrolls with the new package (as IMG0001332 did) before anything changes.
5. Proven: it becomes the package in use; the old one stays until then and is kept 30 days after. A failure keeps the old one
   in use and says why.

Each renewal makes a new `package_` account (Microsoft gives no way to extend one); the Conditional Access exclusion of all
`package_` accounts already covers that. Nick, 2026-11-13: the account has no MFA; ServiceNow still never stores its password
(a stored password for an account that can create device-joining accounts would let anyone who took it enroll devices).

## Its own page (laptop: mockup first, Nick approves)
Nimbus > **Enrollment Package** (Nimbus Admin):
- The package in use: made on, expires on (counted down), its `package_` account name, settings summary, last test job.
- **Renew Package**: the sign-in step, then live progress (build, lab test, switch) and the result.
- History: every package, who renewed it, when, its test job, retired on.
- Template: the settings every renewal is built from (from the Windows Configuration Designer project's `customizations.xml`,
  loaded once by an admin; kept in ServiceNow's secret store, since it holds the token; shown without secrets).
- Warnings on the Nimbus Overview and Settings when expiry is near; the existing renewal how-to stays as the manual fallback.
- **Download Package** (Nimbus Admin only; Nick, 2026-11-13: "I should be able to download the ppkg as well, I will need to put it
  in SCCM until SCCM is gone"): the .ppkg in use, and any kept one from History. Every download is recorded (who, when, which
  package) and shown in History. The download says plainly that the file can join devices to the tenant until it expires: keep it
  off email and open shares.
- **SCCM reminder** while SCCM still uses the package (a switch on the page, on by default): after each renewal the page and the
  Overview say "Update the package in SCCM" until an admin marks it done, since SCCM keeps the old one until someone replaces it.

## Who builds what
| Part | Owner |
|---|---|
| The page, expiry tracking and warnings, history, the template upload, starting a renewal | Laptop |
| A Nimbus Server request `renew-package`: sign-in handoff, token, build, upload, lab test request, result | Test machine |
| The lab test (a lab job with the new package before the switch) | Test machine, through the lab sequence |
Contract (the request's fields, the result, where the new package lands) is agreed in HANDOFF first, as for every request kind.

## Open, to prove in a prototype before the page is built
- **The sign-in method.** Windows Configuration Designer gets the bulk token through a Microsoft sign-in service that Microsoft
  does not publish for other tools. Candidates: a device code shown on the page (often blocked by a Conditional Access policy),
  or our own app registration with ServiceNow as the return page. The prototype finds which works under the tenant's policies,
  without anything that looks like a credential tool to Defender or Entra ID Protection.
- **The template.** Nick keeps the Windows Configuration Designer project folder at next week's manual renewal; its
  `customizations.xml` is the template. Never emailed or put on a share (it holds the current token).
- Security knows before the first automatic renewal (it creates an account that can join devices).

## Order
After or beside the enrollment repair (docs/15-enrollment-repair.md); Nick: "This probably should be done pretty soon".
1. Prototype the sign-in and the build on the server with next week's template (test machine).
2. Page mockup (laptop), Nick approves.
3. Request kind, page, lab test, switch; first real renewal before the January expiry.

## Built on dev (2026-12-04, HANDOFF 82)
The ServiceNow side is built against the (54) proposal with the (82c) reshapes; only Nimbus Server's part is left.
- **Template tab:** Load Template takes `customizations.xml`, shows a preview (and what changes against the loaded one) before
  Save Template. The original is kept only in the Nimbus credential table (`ppkg-template`, encrypted; hidden from Settings,
  Device Secrets). The page shows every setting with secrets masked: `BPRT`, names with Password, Passphrase, Secret, Token,
  Credential, PreSharedKey or PSK, names ending in Key, and key-like values. A JWT bulk token's `exp` shows as the template's
  token expiry ("Use This Date"). Renewal Settings: the package service account, the lab sequence and serial (`NIMTEST-PPKG`),
  the optional app registration client ID (settings `nimbus.ppkg.account`, `lab_sequence`, `lab_serial`, `client_id`).
- **Renew Package:** disabled with its reason until a server's heartbeat has `packageBuild.ready` (then the template, the
  account, the lab sequence and a usable link key are checked). Start reserves the version (a Requested package row) and
  writes the signed `renew-package` request (2 hours). The page reads `results/<id>.json` every 5 seconds, shows each stage,
  the sign-in hand-off (device code with Copy and a countdown, Sign In with Microsoft whose `#code` answer is posted once and
  cleared from the address, or on the server), Cancel (`renew-package-reply` cancel). On done: the .ppkg is downloaded from
  the media container, size and SHA-256 checked, the row marked Testing with the file attached; a lab job on the lab serial
  gets that package pinned to it alone (`secret/provisioning-package` and the plan's sha256); Ready with the package released
  and no skipped step is a pass; the switch points `provisioning-package` at the new row, records the package's own expiry,
  retires the old one (History shows "File kept until"), and the SCCM reminder comes back. Try Again tests the same package
  with a new lab job. The 5-minute status job moves an open renewal on without the page.
- **Not built:** removing a retired package's file after 30 days (Nimbus deletes nothing without the owner's OK); an email
  with the result.
- **Dev test switch:** `nimbus.state.renew_test` (`{"on":true,"server":"NIMTEST-..."}`, never on a page, ignored off dev)
  makes a stub server count as ready; a renewal through it never changes the package in use. Off since the 2026-12-04 test.
