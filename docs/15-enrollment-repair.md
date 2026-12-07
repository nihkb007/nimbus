# Enrollment repair (draft 1, 2026-11-13)

Nick, 2026-11-13: "work with other agent to get the enrollment page fixed so we can do re-enrollment or fix broken enrollments".
Mockup of the tech's flow (approved direction, "Okay this could work"): (design mockup, not public)
(`docs/mockups/nimbus-repair-enrollment.html`).

## Why
- The company is going domainless and turning co-management off. Users may not enroll devices; Security left one path open:
  the provisioning package's `package_` account (excluded from Conditional Access, proven by IMG0001332).
- Broken or purged devices fail when the package is applied: an old Entra join, an old Intune enrollment, blocking policy
  keys, an older package record. They need everything cleared first, then the package, without a reimage and without
  booting Nimbus (Nick: "I dont want to boot them to nimbus for enrollment").
- Techs reach devices with remote PowerShell today and **Intune Remote Help** after the domain (Defender Live Response is
  Security only). So the repair is a signed PowerShell script run in Windows, started by a one-time code from ServiceNow.

## Who builds what
| Part | Owner |
|---|---|
| `NimbusEnroll.ps1`: check, fix, enroll, verify, report (signed, on the Nimbus site, published like the engine) | Test machine |
| Lab proofs: every fix on a VM broken that way, with Defender's log watched | Test machine |
| Nimbus > **Enrollment** page (list, device, check report, Repair and Check buttons, the one line to run) | Laptop |
| Codes, the `enroll` job kind, claim, report, package release, job page and Insights rows | Laptop |
| Finding broken devices (Intune, Entra, Nimbus data through the bridge) | Laptop |

Mockup first: the laptop mocks up the Enrollment page (list, device, settings) for Nick's approval before building it; the device
side follows `nimbus-repair-enrollment.html`.

## The tech's flow
1. Enrollment page, device row: **Check** (changes nothing) or **Repair Enrollment**. ServiceNow opens an `enroll` job and shows
   one line to paste, with a code bound to the device's serial, single use, 15 minutes.
2. In the tech's PowerShell session (remote PowerShell or a Remote Help session, admin through LAPS) the line downloads the
   signed script from the Nimbus site, checks its signer thumbprint and runs it with the code:
   ```powershell
   $f = 'C:\ProgramData\Nimbus\NimbusEnroll.ps1'; New-Item (Split-Path $f) -ItemType Directory -Force | Out-Null
   Invoke-WebRequest '<script url>' -OutFile $f
   if ((Get-AuthenticodeSignature $f).SignerCertificate.Thumbprint -eq '<thumbprint>') { & $f -Code K7Q-42M } else { 'Not signed by your company: not run' }
   ```
3. The script claims the code, checks the device, reports, and (repair) fixes, enrolls and verifies. The work runs in a one-time
   SYSTEM task so a dropped session (leaving Entra can drop Remote Help) does not stop it; the session shows progress, and a
   small window tells the user not to restart.
4. The job page shows the result, the check report and the timeline, like an imaging job.

## API (all under the Nimbus REST API; draft, the laptop decides paths and numbers)
**Technician (role `x_intune_imaging`):**
- `POST tech/enroll/codes { serial, mode: "check" | "repair", ticket? }` → `{ code, expires, jobId, jobNumber, command }`.
  One open code per device; a new one ends the old. `command` is the line above, filled with the current script URL and thumbprint.
- `GET tech/enroll/devices?problem=&site=` for the page; `POST tech/jobs/{id}/control { command: "cancel" }` as today.

**Device, no sign-in but the code:**
- `POST enroll/claim { code, serial, manufacturer, model, scriptVersion }` → `{ jobId, token, mode, apiBase, settings }`.
  404 unknown code, 410 used or expired, 409 serial does not match, 429 too many. Valid once; the token lives as an imaging job's.
- Then the job token, as imaging: `POST job/{id}/event` (phase `enroll`, steps below), `GET job/{id}/control` (cancel),
  `POST job/{id}/logsas` (logs, secrets scrubbed).
- `GET job/{id}/secret/enrollmentPackage` → the package (as imaging fetches it). **Released only** for mode repair, a live job,
  after a check report with no `stop` finding, once (a second call 410).
- `settings` (from Nimbus Settings, Enrollment): `removeConfigMgr` (false default: co-management flags cleared, client kept),
  `staleDays` (14), `maxMinutes` (30).

**Events** (step ids fixed so the page can label them): `e1` Check the device, `e2` Leave the old Entra join, `e3` Clear the old
Intune enrollment, `e4` Clear what blocks enrollment, `e5` Apply the enrollment package, `e6` Confirm the Entra join, `e7` Confirm
Intune and the first check-in, `e8` Put back BitLocker and LAPS, `e9` Clean up. A check-only job runs `e1` and ends `succeeded`.
`e1` carries `data.checks`: `[{ id, area, result: "ok" | "fix" | "stop" | "info", text, fix }]`, ids:
`windowsEdition`, `windowsVersion`, `domainJoined`, `entraJoin` (state, deviceId, tenantId, deviceAuthStatus), `entraRegistered`,
`mdmEnrollment` (enrollments, last sync, certificate expiry), `mdmBlockers` (DisableRegistration, MmpcEnrollmentFlag),
`configMgr`, `provisioningPackages`, `tpm`, `clock`, `network` (wired or Wi-Fi, profile from Intune), `endpoints` (Entra and
Intune hosts reachable), `pendingRestart`, `diskFree`, `bitlocker`, `laps`, `remoteHelp`.
Job end: `succeeded` with `data.enrolled { entraDeviceId, intuneDeviceId, checkIn }`, or `failed` with the step, or a stop
before any change: `data.stopped { id, text }` (nothing changed on the device).

## What the script does (in order)
1. **Stops, nothing changed:** domain joined (hybrid), Windows Home or an unsupported version, TPM not ready (the join keys
   live there), connected only through an Intune Wi-Fi or VPN profile, Entra or Intune hosts unreachable, restart pending,
   under 2 GB free, an older package record Windows will not replace.
2. **Clock:** fixed when off (certificates), then checked again.
3. **Leave and clear:** `dsregcmd /leave` when joined to a record that is gone or wrong; personal work accounts removed; the old
   MDM enrollment cleared (registry under Enrollments, the EnterpriseMgmt tasks, the Intune MDM certificate, the policy cache);
   blocking keys and ConfigMgr co-management flags cleared (the client removed only when `removeConfigMgr`).
4. **Enroll:** the package from ServiceNow applied with `Install-ProvisioningPackage -QuietInstall`, then the join and the
   enrollment confirmed (dsregcmd, the enrollment, a first check-in), as imaging's ready check confirms them.
5. **Put back:** the BitLocker recovery key backed up to the new Entra device and confirmed (never sent to ServiceNow); Windows
   LAPS backed up to the new record.
6. **Clean up:** the package and the SYSTEM task removed, logs uploaded.
Microsoft's own tools only; plain signed code; no encoded commands, no Invoke-Expression.

## After a repair (ServiceNow)
As for an imaged device: the old Entra records listed (27c, report only), old `Intune_` groups removed (24), the device's
history shows the repair.

## Laptop's draft (2026-11-13, handoff 32a; nothing built until Nick approves the mockup)
Agreed with the IntuneSync session: **IntuneSync's Broken Enrollments queue on Fleet Health is the one list** (`intune_fleet_health.do?area=enrollment`, cases in `u_intune_be_case`, one row per device by cause, a case drawer with the case's what-to-do steps, Run Fix, Create Incident, Ignore). **Nimbus is the repair engine** (codes, the `enroll` job, the package released once after a clean check, the job page). There is no Nimbus device list for this; the "Nimbus > Enrollment page" above is replaced by two buttons in the case drawer.
Mockup: `docs/mockups/nimbus-enrollment-repair-queue.html` (views: 1 case drawer, 2 check report and outcome, 3 Nimbus job page, 4 Settings).
- **Buttons:** Check Enrollment and Repair Enrollment, inline under the drawer's what-to-do steps, shown only to people who can open Fleet Health and hold a Nimbus Technician role. A press shows the PowerShell line in a copy box with Copy and a countdown, then live progress (waiting for the script, checking, fixing, enrolling, verifying) polled from the job brief every 5 s, and Open the Job in Nimbus. One open code per case; an expired code greys out with Make a New Code.
- **By cause:** dead and stuck: no buttons. gone: Check, then Repair re-enrolls. never: Check, then Repair enrolls. nojoin: Check, then Repair finishes the hybrid join (needs the office network or VPN). missing: Check, then Repair leaves and rejoins (hybrid) or registers again (Entra only). disabled: Check only (someone decides why and enables it in Entra). lost and quiet: Check only; Repair is offered only when the check report says the enrollment is broken.
- **Codes:** `POST tech/enroll/codes { serial, mode: "check" | "repair", caseId? }` -> `{ jobId, code, expiresAt, line }`. Nimbus enforces the Technician role (and the Settings choice of who may run Repair). `line` is the PowerShell line, filled with the current script link and signer thumbprint. A new code for the same case or serial ends the old one.
- **Claim:** `POST enroll/claim { code, serial, manufacturer, model, scriptVersion }` as in the API above (404, 410, 409, 429).
- **Job brief** (what the drawer polls): the job's state, current step, `data.checks`, and `outcome`: `repaired` | `not_needed` | `failed` | `needs_network`. Drawer words: Repaired, Not needed, Failed, Needs network. A repaired case shows **Healing** in IntuneSync until its next scan resolves the case.
- **Job:** a normal Nimbus job (IMG number) with kind `enroll`, shown as Enrollment Repair: steps e1 to e9, the check report, timeline, and the device's repair history.
- **Settings (Nimbus Settings, Enrollment Repair):** script link, signer thumbprint, code minutes (15), who may run Repair (Technicians who can open Fleet Health, or Nimbus Admins only), remove the ConfigMgr client (off), longest repair (30 minutes).

## Order of work
1. **Now:** the laptop: mockup of the Enrollment page for Nick; codes, claim, events and the job page for `enroll` with
   mode check. The test machine: `NimbusEnroll.ps1` check mode. Nick runs checks on two or three real broken devices.
2. **Then:** the fix modules, each proven on a lab VM broken that way; package release; Repair on the page.
3. **Then:** finding broken devices for the list (Intune last sync over `staleDays`, Entra joined with no Intune record, Entra
   record gone), and Insights (repairs, causes, success).

## Open
- Security heads-up before the lab tests (alerts from a lab VM land in their queue).
- Remote Help settings: "Allow Remote Help to unenrolled devices", the Elevation permission with a user scope group.
- Whether ConfigMgr clients are removed during a repair before co-management ends.

## Final API (built on dev 2026-11-18; replaces the drafts above where they differ)
Nick, 2026-11-19 (HANDOFF (41), correcting (37)): "It would just need to join with the PPKG again because we have no method to enroll
via domain controller to intune.. we dont use gpo". **Every repair, on the domain or not, joins Entra and enrolls in Intune with the
enrollment package** (NimbusEnroll.ps1 0.4.0). The domain join is never touched. `domainJoined` is not a stop, and there is no
hybrid-join stop or outcome.

Base: `https://<instance>/api/contoso/nimbus/v1` (the `apiBase` the claim returns).

**`POST tech/enroll/codes`** (signed in; exact role `x_intune_imaging` or `x_intune_imaging_admin`; a ServiceNow admin without
them gets 403). Body `{ serial, mode: "check" | "repair", caseId? }`. 201:
`{ jobId, jobNumber, code, expiresAt, line, localLine, mode, scriptReady, problem }`.
- `code`: 6 characters from the claim-code alphabet, single use, bound to the serial, `nimbus.enroll.code_minutes` (15) long.
- One open code per serial: a new code cancels the serial's waiting enroll job (its code then answers 410).
- `line`: the download, signature check and run line, ending in `& $f -Code <code> -Api '<apiBase>'`. It is `null` while
  `nimbus.enroll.script_url` or `nimbus.enroll.signer_thumbprint` is empty; then `scriptReady` is false and `problem` says so.
- `localLine`: `& 'C:\ProgramData\Nimbus\NimbusEnroll.ps1' -Code <code> -Api '<apiBase>'` for a device that already has the
  signed script (32e option 1).

**`POST enroll/claim`** (no sign-in; the code is the secret). Body `{ code, serial, manufacturer, model, scriptVersion }`. 200:
`{ jobId, jobNumber, token, mode, apiBase, settings: { removeConfigMgr, staleDays, maxMinutes } }`. 404 unknown code, 410 used,
replaced or expired code (an expired code cancels its job), 409 serial does not match (logged on the job; the code still works on
the right device), 429 after 10 wrong tries from one address or 30 on the instance in 15 minutes. The token lasts 2 hours.

**The enroll job:** an IMG job with `u_job_kind = enroll` (shown as Enrollment Repair), no task sequence, no wipe. States:
`scheduled` (waiting for the script), `imaging` (claimed, running), `closed` (finished, any outcome), `cancelled`.
Events on `POST job/{id}/event` with the token, `phase: "enroll"` only (other phases are refused for an enroll job, and `enroll`
for any other job):
- `e1` succeeded with `data.checks`, `data.verdict`, `data.stopId`, `data.scriptVersion` (checks up to 100,000 characters) and
  `data.path`: `hybrid` (on the domain; the check report also has the `info` check `domain`) or `entra`. The path only words the
  report and the job's finish; both repairs are the same.
- `e2` to `e9` started, succeeded or failed (a failed step is kept as `failedStep`). A failed step whose message carries Windows'
  enrollment error code (`0x8018....`, sent by e7 when Intune does not take the package) keeps it as `errorCode`, and a failed
  end's `why` says it in words, for example "Intune did not take the enrollment (Windows error 0x80180014). An Intune enrollment
  restriction blocks this device: ...". Known codes: 0x8018002b, 0x80180014, 0x80180026, 0x80180018, 0x80180003, 0x80180002,
  0x80180013, 0x8018000a; any other code is named with "Open the logs".
- End: step `null`, succeeded or failed, `data.outcome`, `data.stopId`, and for repaired `data.enrolled { entraDeviceId,
  intuneDeviceId, checkIn }`. Step `null` with status cancelled ends the job as failed.

**Outcomes** (exact strings): `repaired`, `not_needed`, `checked`, `needs_network`, `needs_reimage`, `failed`.
A known stop id decides the outcome: `network`, `endpoints` → `needs_network`; `windowsEdition`, `windowsVersion`, `tpm` →
`needs_reimage`; `pendingRestart`, `diskFree` → `failed` ("fix it and run Check again"); `domainJoined` (an older script) →
`failed`, asking for the newer script. Any other stop id → `failed` in the script's own words. No stop: the script's outcome when it
is one of the six, else `checked` (succeeded) or `failed`. (The 0.3.0 script's stop and outcome for a hybrid join are still read,
so an old job keeps its words, but no script sends them now.)

**`GET job/{id}/secret/enrollmentPackage`** (job token): `{ url, sha256 }` (a 30-minute read link to the uploaded package) or
`{ base64 }`. Every repair asks for it, domain-joined devices included. Only for a repair job (403 for a check), while it is live, after an `e1` with no stop (409 before), once (410 after);
recorded on the timeline with a fingerprint. 404 when no package row is set up (lab jobs use only a TEST row).

**`GET tech/jobs/{id}/brief`** for an enroll job: `{ jobId, number, jobNumber, kind: "enroll", kindLabel, mode, caseId, deviceName,
serial, state, stateLabel, percent, lab, current { id, name, index, total }, codeExpiresAt, message, checked, verdict, verdictText,
checks, stopId, outcome, outcomeText, why, failedStep, enrolled, scriptVersion, packageReleased, started, finished, updated }`.
The stop id field is **`stopId`**; `why` is the plain sentence to show.

**`GET tech/jobs/{id}`** adds `jobKind` (`enroll` or `image`), `enroll` (the same view) and, on the first load, `history` (the
serial's last 10 jobs, repairs and images).

**After `repaired`:** the old `Intune_` groups (24) are removed from the device's old Entra records only (the record in
`enrolled.entraDeviceId` is kept), and the old Entra records are reported (27c). The job's finish is `hybrid` when e1's path was
`hybrid`, else `entra`. `GET tech/jobs/{id}`'s `enroll` view also has `path` and `errorCode` (the brief is unchanged).
Enroll jobs are left out of Insights, the dashboard counts, the live board and every speed figure.

**Settings:** `nimbus.enroll.code_minutes` (15), `nimbus.enroll.script_url`, `nimbus.enroll.signer_thumbprint` (both empty until
the script is published); optional `nimbus.enroll.stale_days` (14), `nimbus.enroll.max_minutes` (30), `nimbus.enroll.remove_configmgr`
(false) are read with those defaults.
