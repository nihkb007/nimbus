# Nimbus device API contract (draft 3, 2026-10-02)

The Scripted REST API that devices call. The laptop builds it in ServiceNow; the boot image,
engine and agent are built against it on the test machine, and `lab/mock-servicenow` implements
it for local tests. Change this file first, then both sides.

## Basics
- Base URL `{apiBase}`: `https://<instance>.service-now.com/api/<namespace>/nimbus/v1` in
  ServiceNow, `https://10.0.2.2:8787/api/nimbus/v1` from a lab VM to the mock. Dev:
  `https://example.service-now.com/api/contoso/nimbus/v1` (namespace `contoso` is the instance's company
  code; `servicenow/README.md`).
- JSON in and out, UTF-8. Times are ISO 8601 UTC.
- ServiceNow wraps bodies as `{"result": ...}`. Clients unwrap a top-level `result` if present.
- Errors: HTTP status plus `{"error": {"code": "...", "message": "..."}}`. Clients retry only
  on 5xx and timeouts, with backoff. A 200 that is not JSON (a hibernating or maintenance page)
  counts as a 5xx. A 429 may carry `Retry-After` (seconds); wait at least that long. A body over the
  limit (hello 16 KB, everything else 64 KB) answers 413 `too_large`. Only the routes below are
  guaranteed this shape: ServiceNow itself answers unknown routes, wrong methods (405), other
  content types (415) and `Accept: application/xml` (406) in its own shape, so a client treats any
  4xx without `error.code` as a final `bad_request`.
- The namespace in `{apiBase}` is set per instance (dev `contoso`); boot configs carry the full base.
- Standby (`docs/05-servicenow-down.md`): the boot config may list `apiBases` in order (ServiceNow,
  then the standby service that speaks this same contract) and `failoverSeconds` (default 120).
  Before a job exists, a device moves to the next base only after the current one has failed for
  that long with connection errors or 5xx; never on a 4xx. A claim code belongs to the base that
  issued it (the device says hello again on the new base). A job stays on the base that issued it
  for its whole life, first boot included (`job.json` keeps that base).
- Auth: `boot/hello` takes no header. `boot/claim/{code}` sends the claim token from hello. Every
  `job/...` call sends `Authorization: Bearer <jobToken>`. Tokens are never logged by either side.
- No ServiceNow credentials on any device or boot media, and nothing is typed into the device:
  every decision is made in ServiceNow by a signed-in tech (architecture section 4a).

## POST boot/hello
The boot image introduces itself. ServiceNow either hands over the assigned job or opens a claim.

Request:
```json
{
  "serial": "PF3ABCDE", "serialQuality": "ok", "uuid": "...", "manufacturer": "LENOVO", "model": "21HD",
  "chassisTypes": [10], "mac": ["00-11-22-33-44-55"],
  "network": { "ip": "10.20.30.40", "prefixLength": 24, "gateway": "10.20.30.1" },
  "bootImageVersion": "0.6.1", "bootstrapVersion": "0.6.0", "bootSigning": "2023",
  "mode": "walkup", "agentTicket": null
}
```
`bootImageVersion` is the boot image's own version (the one registered by Nimbus Server and
compared with the minimum), `bootSigning` which Secure Boot stick booted (`2023` or `2011`). A
device that needed the 2011 stick has no Windows UEFI CA 2023 in its firmware yet: worth a
firmware or Windows update before Microsoft revokes the 2011 boot managers.
`mode` is `walkup` (boot menu entry, ISO or USB) or `remote` (one-time boot set by the agent,
with `agentTicket`). `chassisTypes` is the raw SMBIOS list; ServiceNow maps it to L, D or T and
uses `network` for the site lookup. `serialQuality` is `junk` when the serial is a placeholder (a
replaced board or a white-box PC: "To be filled by O.E.M.", "Default string", all one character,
under 4 characters): ServiceNow never hands an assignment over by such a serial (the device gets a
claim code) and does not build a device name from it (contract test, lab mode).

A device never says hello for a job it is already running. After a power cut, or a USB stick left
in, the boot image finds the job on its own disk (`ProgramData\Nimbus\job.json`) and carries on
with that job's token: `GET plan` (401 or 410 means the job is over, and the device starts like
any other), then an `info` event with `data.resumed` (the boot image phase runs again; its events
jump 1000 numbers) or `data.redirected` (first boot is staged; the device restarts into Windows).
So a second hello for a running job really is a second device (draft 3 rule).

Old boot media (proposal, 2026-10-03): ServiceNow keeps a minimum boot image version (a setting,
empty means none). A hello whose `bootImageVersion` is older answers 426 with
`{"error": {"code": "boot_image_outdated", "message": "..."}}`; the device then says "This USB stick
(boot image x) is out of date. Ask IT for the current one." and changes nothing. The mock does this
with `POST /lab/settings {"minBootImageVersion": "..."}`; `lab\Invoke-NimbusSimulation.ps1 -Path
Outdated` proves the device side.

Response 200, serial assigned (or remote job):
```json
{ "status": "assigned", "jobId": "...", "jobToken": "...", "expiresAt": "...",
  "assignment": { "sequence": "Entra standard", "deviceName": "BEJ-L1234567890", "jobNumber": "IMG0001042",
                  "assignedBy": "Jane Smith", "countdownSeconds": 30 } }
```
`jobNumber` is the number people see (splash, ServiceNow lists); `jobId` stays internal.
Every hello and claim response also carries `variables`: ServiceNow's global task sequence
variables (see below), so the splash shows the company name and wording before any job exists.
The device shows the assignment and starts after the countdown. Esc cancels: the device posts a
`cancelled` boot event, ServiceNow cancels the job, and the device says hello again.

Response 200, not assigned:
```json
{ "status": "claim", "claimCode": "K7Q-4MP", "claimToken": "...",
  "claimUrl": "https://<instance>/...?code=K7Q4MP", "expiresAt": "...", "expiresInSeconds": 900, "pollSeconds": 5 }
```
Devices count down from `expiresInSeconds`, not `expiresAt`: WinPE does not know the time zone and
many device clocks run on local time (off by hours in the lab).
The device shows `claimCode` and a QR of `claimUrl`, and polls `boot/claim/{code}`. `claimToken` is
never shown: it proves the poller is the device that said hello, so seeing the code on screen is
not enough to take the job. (Proposed by the test machine; laptop to confirm.)

Who gets an assigned serial's job token (ServiceNow, 2026-10-02; safe by default). The assignment is
handed over only when one of these holds, else the device gets a claim code like any unassigned
device and IT gets a timeline event on the assigned job saying why:
- the caller's address, as ServiceNow sees it (the transaction's remote address, never a header the
  caller sets), is an office egress address in the setting `nimbus.hello.assigned_sources` (set on
  the instance only, empty by default);
- the hello's `uuid` (SMBIOS, any case, braces allowed) matches the UUID ServiceNow already knows for
  that serial: the CMDB (`cmdb_serial_number`, type uuid, valid and not absent, whose CI carries the
  serial, and no CI with another serial has the same UUID) or the Nimbus agent record. All-one-digit
  and placeholder UUIDs never match. Anyone who can read the CMDB can see a UUID, so this is weaker
  than an office address; it only ever applies to an assignment a tech made. Since 2026-11-09 (20b)
  also an earlier job on that serial that a technician started in person (a claim, or the device menu
  opened with a personal tech code, a 5-minute code or a user ID and PIN) and that reached Ready with
  the same UUID, unless a job on another serial reported that UUID too. A device Nimbus has never
  imaged in person still gets a code;
- the serial is a lab serial (`NIMTEST*`, `NIMCONTRACT*`) and `nimbus.lab.enabled` is true (dev only).
Assignments expire 8 hours after they are made. A second hello for a serial whose assigned job is
already running revokes that job's token and stops it in Needs attention (two devices claim one
serial), and the new hello gets a claim code. The job records why the token went out
(`u_handover`: source, hardware, lab or claim) and the address it went to.
Every hello answer that is not `assigned` carries `waitingJob` (2026-11-09, (21)): true when the
serial has a job set up in advance that this hello could not take, else false. One bit, no job
details, so the screen can say "A job is waiting for this device. Scan the code or type your tech code
to start it." The refused job's page and the app's brief then say "The device booted but showed a
code. Scan it to start this job."
While the device reports a wait for a person (`data.firstSignIn` or `data.dashboardSetup` waiting or
refused, and once more done or skipped), each accepted event keeps the job token valid for at least
one more hour, never past 72 hours after ServiceNow first saw a wait on the job (2026-11-09, (22)).

Global variables come with every hello and claim answer, so they are public to anyone who can reach
the instance: never put anything private in them.

Errors: 400 `bad_request`; 413 `too_large`; 429 `too_many_requests` with `Retry-After` (all hellos
on the instance, hellos from one address that is not an office address, hellos for one serial from
one address; a code under a minute old that another device is showing is not replaced).

Claim codes: 6 characters from an unambiguous alphabet, shown as `XXX-XXX`, single use, 15 minute
expiry, stored only as an HMAC-SHA256 keyed with a server-side pepper (credential
`nimbus-claim-pepper`, never released), with who claimed it. The code is part of the URL path of the
poll and the tech claim, so it shows in ServiceNow's transaction log for its 15 minutes.

## GET boot/claim/{code}
`Authorization: Bearer <claimToken>`. Polled every `pollSeconds`.
- `{ "status": "waiting", "expiresAt": "..." }`
- `{ "status": "claimed", "jobId": "...", "jobToken": "...", "expiresAt": "...",
    "assignment": { "sequence": "...", "deviceName": "...", "jobNumber": "...", "claimedBy": "...", "countdownSeconds": 0 } }`
  The tech already pressed Start in ServiceNow, so there is no countdown.
- 410 `expired`: say hello again for a new code. 401 `unauthorized`: wrong claim token, and also an
  unknown code (the same answer, so codes cannot be probed). The mock still answers 404 for an
  unknown code; devices treat both as "say hello again".

## Task sequence variables
Everything a task sequence can change is a step, its params, or a variable. ServiceNow (or later
Azure) holds them at three levels and sends them merged, later winning: global settings, then the
task sequence's, then the job's (a technician's choices). Names ignore case. Variables are shown
and logged, so they never hold secrets: a secret stays a secret name in params.

- **In step params:** `{{Name}}` or `{{Name|default}}`. A value that is exactly one `{{Name}}`
  keeps the variable's type (number, true or false, list). A missing variable with no default
  fails the step with its name.
- **Conditions:** a step with `when` runs only when it holds: `{ "var": "Vendor", "in": ["lenovo",
  "dell"] }`; tests are `equals`, `notEquals`, `match` (regular expression), `in`, `exists`; a list
  means all, and `{ "any": [...] }` means any. A skipped step posts a `skipped` event and its ready
  check row is removed.
- **Wording and timing per step:** `title`, `detail`, `done`, `weight`, `gate` and `rail` on a step
  override the built-in ones (variables allowed in the wording).
- **Built in** (filled when the plan has not set them): `JobId`, `JobNumber`, `DeviceName`,
  `Serial`, `SequenceName`, `SequenceVersion`, `Finish`, `ImageName`, `WindowsBuild`,
  `WindowsRelease`, `Phase`, and the device's `Manufacturer`, `Model`, `ModelName` (Lenovo's
  friendly name), `Vendor` (lenovo, dell or other), `FormFactor` (laptop or desktop), `MemoryGB`.
  The facts step adds `FirmwareType`, `SecureBoot`, `TpmPresent`, `TpmVersion`, `BiosVersion`,
  `DiskCount`; a run-script step can add more ("NIMBUS-SET Name=Value"). Variables carry over from
  the boot image to first boot. ServiceNow adds `NimbusOffice` ("true" or "false") to the plan:
  true when the device started on an office network (a site's subnet, or the company domain and a
  domain controller), from its network check at Start; a sequence or job variable of the same name
  wins, as with the other built-ins. Condition: `{ "var": "NimbusOffice", "equals": "false" }`.
- **Nimbus settings** (empty means the default):

| Variable | Default | What it changes |
|---|---|---|
| `NimbusCompanyName` | none | Company name beside the wordmark on every splash screen; also the name on Windows' own first sign-in screen |
| `NimbusNotice` | "Leave this device on and plugged in..." | The splash's line while imaging |
| `NimbusAttentionNotice` | "It is safe to leave this device on..." | The line on Needs attention |
| `NimbusSupportText` | none | Added after the Needs attention and Could not start lines, e.g. "Questions? Call the Service Desk at 555-0100." |
| `NimbusReadyNotice` | "Sign in with your work account..." | The line on Ready |
| `NimbusGateNote` | "Sign-in opens when every check passes. Optional apps install after sign-in." | The note under the ready check |
| `NimbusNextNote` | "Optional apps install after sign-in." | The note under "What happens next" (before the plan arrives) |
| `NimbusReadyCountdownSeconds` | 10 | Ready screen before the restart to the sign-in screen |
| `NimbusRestartDelaySeconds` | 3 | Restarting into Windows screen before the boot image restarts |
| `NimbusReadyWatchMinutes` | 120 | How long Windows may take to reach the sign-in screen before the job fails |
| `NimbusSecondsPerWeight` | 7 | Starting pace for "About N min left" (it then calibrates to the device) |
| `NimbusPrefetch` | true | Download the driver pack while Windows applies |
| `NimbusReportHours` | 24 | After Ready, how long the device keeps trying to report events the service could not take |
| `NimbusServiceWaitMinutes` | 10 | How long a job waits for the service when it needs it (its plan, a password) before stopping for IT |

## GET job/{jobId}/plan
Everything the engine needs, resolved for this device.

```json
{
  "jobId": "...", "jobNumber": "IMG0001042", "state": "Imaging",
  "variables": { "NimbusCompanyName": "Contoso", "OSDTimeZone": "Eastern Standard Time" },
  "device": { "serial": "PF3ABCDE", "name": "BEJ-L1234567890" },
  "sequence": { "id": "...", "name": "Entra standard", "version": 3 },
  "finish": "entra",
  "windows": { "build": "26100", "release": "24H2", "edition": "Enterprise", "language": "en-us", "activation": "Volume",
               "imageName": "Windows 11 Enterprise", "url": "https://...esd", "sha256": null, "sha1": "..." },
  "driverPack": { "name": "...", "url": "https://...", "sha256": "...", "format": "cab", "extractArgs": null },
  "engine": { "version": "0.2.0", "manifestUrl": "https://.../engine/0.2.0/manifest.json?sv=...",
              "manifestSha256": "..." },
  "steps": [ { "id": "s1", "type": "facts", "name": "Collect device facts",
               "params": {}, "continueOnError": false },
             { "id": "s8", "type": "local-admin", "phase": "firstboot", "name": "Set the local admin",
               "params": { "account": "LocalAdmin", "secret": "localadmin" }, "continueOnError": false },
             { "id": "s9", "type": "branding", "phase": "firstboot", "name": "Lock screen and wallpaper",
               "params": { "lockScreen": { "url": "https://...", "sha256": "..." },
                           "wallpaper": { "url": "https://...", "sha256": "..." } }, "continueOnError": false },
             { "id": "s10", "type": "sign-in-screen", "phase": "firstboot", "name": "Blank sign-in screen",
               "params": { "hideLastUser": true }, "continueOnError": false } ],
  "gate": [ { "key": "windows", "text": "Windows installed", "detail": "Windows 11 Enterprise" },
            { "key": "drivers", "text": "Drivers" }, { "key": "admin", "text": "Local administrator" },
            { "key": "branding", "text": "Lock screen and wallpaper" } ]
}
```
- `windows.url` is HTTPS, or HTTP on Microsoft's ESD hosts (`dl.delivery.mp.microsoft.com` and
  its subdomains), which have no valid HTTPS. One of `sha256` or `sha1` is always required and the
  engine refuses a file that does not match. Take the hash from Microsoft's own media catalog
  (products.xml): it gives SHA-1 up to 24H2 and SHA-256 only from 25H2 (the OSD module reads SHA-1
  only, so its 25H2 entries have no hash). Never offer a build with no hash. `imageName` is the
  exact image inside the ESD.
- A job is never saved for a release with no approved build: an unknown `OSDWindowsRelease` is
  refused when the job is created, not sent to a device to fail (or quietly imaged as the default).
- `startedAt` (when the job started) and `serverTime` (now, server clock): devices show elapsed
  time as `startedAt` shifted by their own offset to `serverTime`, never from their own clock alone
  (WinPE and Windows read the hardware clock in different time zones).
- `links.job` (optional) is a short URL where IT opens this job; the splash shows it as the Needs
  attention QR. Keep it short: under about 80 characters the code stays scannable on 1024x768.
- (29a, 2026-11-13) `driverPack.learned` = [infPath, ...]: the union of `infPath` from `data.drivers` and `data.driversLate` of the newest job of the same maker, model, pack (name and SHA-256) and lab or real that reached Ready. Absent when none. The engine adds those INFs in WinPE with the matched ones, skipping any the pack no longer has. Also on GET job/{id}/driverpack.
- (29b, 30b, 2026-11-13) `azureBootTest` = { nonce, loader } on a model's first image per loader (setting nimbus.azureboot.loader, "wimboot-1"; "off" stops tests), else absent. Device: after Ready's work and before Ready, post an event with `data.azureBootTest: "starting"`, restart once through Azure Boot; the loader GETs `boot/azure-test/{nonce}?stage=dhcp|files|booting&chip=&errno=` (no sign-in); WinPE POSTs `boot/azure-test/{nonce}/done` { model, firmware, nic, bootSigning, seconds } and restarts into Windows; first boot then posts `data.azureBootTest: "back"` (or `"failed"` with `azureBootTestStage`), with `azureBootTestSeconds` (the whole test). "back" without a done counts as failed. The nonce works for that job only while it is live and for 30 minutes from the first report, 20 calls at most (404 unknown, 410 over, 429 too many). The test minutes are shown apart and never counted as imaging time.
- `driverPack` is null when the model needs none (VMs). `format` is `cab`, `zip` or `exe`; for `exe`,
  `extractArgs` holds the OEM extractor switches with `{dir}` for the target folder.
- `steps[].phase` is `winpe` (default) or `firstboot`. Step types in engine 0.6.0: `facts`,
  `partition`, `windows-apply`, `drivers`, `bios-settings`, `provisioning-package`, `unattend`,
  `stage-firstboot`, `restart` (boot image); `local-admin`, `branding`, `sign-in-screen`, `gate`
  (first boot); `registry`, `run-script`, `appx-remove`, `wait`, `secret-check`, `log-upload`
  (either). Destructive types refuse to run outside the boot image, and first-boot types refuse
  unless the machine is being imaged (its job file is there).
- `registry`: `values` = `[{ "key": "HKLM\\SOFTWARE\\...", "name": "...", "type": "DWord", "value": 1 }]`
  (types String, ExpandString, DWord, QWord, MultiString, Binary as hex; `"delete": true` removes
  a value). Roots: `HKLM\SOFTWARE`, `HKLM\SYSTEM` and `HKDU` (the default user, so every new
  account). In the boot image they are written into the new Windows before it first starts.
- `run-script`: `script` (HTTPS `url` with its `sha256`), `arguments` (named, as an object, or a
  string), `timeoutMinutes` (30), `successCodes` ([0, 3010]). Runs hidden as SYSTEM with every
  variable as `NIMBUS_<Name>` plus `NIMBUS_WINDOWS` (the new Windows drive). Output goes to the
  job log; "NIMBUS-SET Name=Value" lines set variables for later steps.
- `appx-remove`: `packages`, DisplayName patterns with wildcards (`Microsoft.Xbox*`): built-in Store
  apps removed from the image, so no account gets them and first sign-in is faster.
- `unattend` params can come from variables: `language`, `inputLocale`, `timeZone`, `skipOobe`.
  Every imaging decision is a step and its params, chosen in the task sequence: the device decides
  nothing.
- `branding`: `lockScreen` and/or `wallpaper`, each an HTTPS `url` with its `sha256`, set for every
  user (PersonalizationCSP, Enterprise and Education). They show from the next restart, so the
  sign-in screen already has them. Later the versioned branding bundle (architecture 5b).
- `bios-settings` (boot image): one block per maker, used when the device is that maker; other
  makers skip unless `required: true`. Passwords are job secrets named here, never values.
  ```json
  { "lenovo": { "loadDefaults": true, "settings": { "SecureBoot": "Enable" }, "passwordSecret": "bios-lenovo" },
    "dell": { "tool": { "url": "https://.../dcc-winpe-x64.zip", "sha256": "..." }, "loadDefaults": true,
              "settings": { "SecureBoot": "Enabled" }, "passwordSecret": "bios-dell",
              "currentPasswordSecret": "bios-dell-old", "passwordState": "current" } }
  ```
  Lenovo uses the BIOS WMI interface: load defaults, each setting, save, each with the existing
  supervisor password (Lenovo cannot set a first one over WMI). Dell uses Dell Command | Configure
  for WinPE (its x86_64 folder, zipped, on our Blob): HAPI driver, then the setup password (set
  when `passwordState` is `none`, else changed from `currentPasswordSecret` when it differs), then
  `defaultsOption` alone (default `--sysdefaults=reset`), then all settings, each run validated
  with the password. Changes apply at the restart. Watch defaults that change the storage mode
  (RAID or AHCI): set it explicitly in `settings`. To confirm on the first physical Dell: the
  defaults option and password order.
- `sign-in-screen`: `hideLastUser` (default true) opens the sign-in screen with nobody signed in.
  The setup account's last-user values are always cleared, with or without this step.
- `gate` lists the ready check the splash shows, in ServiceNow's words: one item per check (per
  key) that must finish before sign-in, even when a step type appears twice (drivers in the boot
  image and at first boot share the `drivers` row; devices ignore a repeated key). `key` ties an item to its step type (`windows` windows-apply,
  `drivers`, `bios` bios-settings, `joined` provisioning-package, `admin` local-admin, `branding`);
  the engine marks it running, done or failed. A plain string is read as a key with that text.
- `jobNumber` and `windows.release` are for people: the splash shows them instead of the id and
  the build number.
- The job token goes with the job into Windows for first boot (readable by SYSTEM and
  Administrators only) and is deleted when first boot ends. It must outlive download, apply and
  first boot: 4 hours in the mock. Open: a refresh call for long jobs.
- ServiceNow serves the plan from a copy of the steps, variables and ready check made when the job
  was created, so a later version edit never changes a running job (approved versions are frozen
  anyway). Once the job is Ready, Closed, Cancelled or Rolled back, plan answers 401 and secrets 410.

## Engine manifest
`manifestUrl` points at a JSON file next to the engine files (Blob container `nimbus-engine`, which
holds engine files only, or the mock):
```json
{ "version": "0.1.0", "entry": "Invoke-NimbusEngine.ps1",
  "files": [ { "path": "Invoke-NimbusEngine.ps1", "sha256": "...", "size": 1234 } ] }
```
Each file's URL is the manifest URL with `manifest.json` replaced by the file's `path`, keeping
the manifest URL's query string (so one container SAS covers all files). The bootstrap checks the
manifest hash from the plan, then every file hash, before running anything. Later: Authenticode
signatures with the Sign cert as well.

## POST job/{jobId}/event
Progress for the timeline and live percent. `seq` increases per job and makes retries safe.
```json
{ "seq": 12, "time": "2026-10-01T17:03:00Z", "phase": "engine", "step": "s1",
  "status": "succeeded", "percent": 40, "message": "Collected device facts", "data": {} }
```
`phase`: `boot`, `engine`, `firstboot`, `agent`. `status`: `started`, `progress`, `succeeded`,
`failed`, `skipped`, `cancelled`, `info`. A boot `cancelled` event (Esc in the countdown) cancels
the job. The job is finished when an `engine` or `firstboot` event with no step reports
`succeeded` at 100. First-boot events continue the numbering from at least 1000 above the last
boot image event. Response: `{ "ok": true, "control": "none" }`, where `control` may
be `retry`, `skip` or `abort` while the job is in Needs attention. Handing `abort` to the device (here
or in `control`) ends the job Cancelled, and the token then works for 10 more minutes (the device
posts its last events). The final event (Ready, or Closed for lab jobs) cuts the token to 15 minutes.
Once the job is over, events are still accepted but no longer change its state. ServiceNow replaces
any released secret value in `message` and `data` with `***`, and masks `data` keys that contain
password, secret or token.

Events the service cannot take (it is down) wait on the device in an outbox and are sent later,
oldest first, before any newer event: the service must accept a late event with its original
`seq` and `time`, ignore a `seq` it already has, and order the timeline by `seq`. While events
are waiting the device tries once per new event (no retry ladder), so an outage does not slow
the job. The outbox moves to `%ProgramData%\Nimbus\outbox.json` at "Stage first boot" and so
survives the restart; first boot and the ready watch send it. After Ready, the watch keeps trying
every 5 minutes for up to `NimbusReportHours` (default 24), then removes the job token anyway.
An event the service refuses (4xx) is dropped.

## GET job/{jobId}/secret/{name}
One secret (for example `localadmin`, `bios-lenovo`), released once per job. Response
`{ "name": "localadmin", "value": "..." }`. 404 `unknown_secret`, 410 `already_released`.
Only names a step of the job's own plan gives literally (`secret`, `passwordSecret`,
`currentPasswordSecret`, a `secret-check` step's `name`; a `{{Variable}}` is never resolved) and, for
`bios-settings`, only the block of the device's own maker. Lab jobs get TEST values only, other jobs
never get one. Two requests at the same moment cannot both get the value (both may get 410).

## POST job/{jobId}/logsas
Write-only upload URL for this job's log folder, valid for minutes.
```json
{ "uploadUrl": "https://<account>.blob.core.windows.net/nimbus-logs/<jobId>/?sv=...", "expiresAt": "..." }
```
Upload each file with `PUT <uploadUrl path + file name + query>` and header
`x-ms-blob-type: BlockBlob`. 409 `not_configured` while log storage is not set up in ServiceNow (a 4xx,
so devices do not retry; the upload step fails and the job goes on). Until then `plan.engine.manifestUrl`
is null as well. The SAS is a directory SAS (`sr=d`) on the job's own folder, so the logs storage
account needs hierarchical namespace (ADLS Gen2); it cannot reach other jobs' logs.

## GET job/{jobId}/control
`{ "command": "none" }`, or `retry`, `skip`, `abort`. The splash polls this in Needs attention.

## Mock only (lab)
`lab/mock-servicenow` adds what a tech does in ServiceNow, for the test loop:
`POST /lab/assignments` (assign a serial), `GET /lab/claims?serial=` (open claims),
`POST /lab/claims/{code}/claim` (claim a device), `GET /lab/jobs/{id}`, `GET /lab/jobs/{id}/events`
and `POST /lab/jobs/{id}/control`. These never exist in ServiceNow; there a signed-in technician
uses `{apiBase}/tech/assignments`, `tech/claims`, `tech/claims/{code}/claim`, `tech/jobs/{id}` and
`tech/jobs/{id}/control` (`servicenow/README.md`, `servicenow/tools/nim_tech.js`). They need the
role `x_intune_imaging` held exactly (directly, through a group or inside `x_intune_imaging_admin`):
being a ServiceNow admin is not enough (401 without sign-in, 403 without the role).

## Nimbus Server requests (nimbus-srv01, decided 2026-10-04)

Nimbus Server never connects to ServiceNow, and ServiceNow never connects to it (Nick,
2026-10-04: everything goes through Azure). They meet in a Blob container, `nimbus-requests`, in
the Nimbus storage account. ServiceNow signs what it writes with a private key that stays in
ServiceNow; Nimbus Server holds only the public certificate (picked in Setup) and acts on nothing
whose signature does not check out. The lab plays ServiceNow in `lab\tests\Test-NimbusServer.ps1`.

**Layout**
| Path | Written by | What |
|---|---|---|
| `requests/<id>.json` | ServiceNow | One request, signed (envelope below) |
| `results/<id>.json` | Nimbus Server | `running`, then `done` or `failed`, with the result |
| `servers/<name>.json` | Nimbus Server | Status every poll (default every minute): the heartbeat |
| `servers/<name>-diagnostics.json` | Nimbus Server | Read-only troubleshooting report (a `diagnostics` request, or Setup stopping) |
| `state/boot-images.json` | ServiceNow, optional | Signed; approval state of each boot image, shown in the console |

**Envelope** (requests and state): `{ "payload": "<base64 of the UTF-8 JSON>", "signature":
"<base64 RSA-SHA256, PKCS#1 v1.5, over the payload text exactly as written>" }`. In ServiceNow:
a keystore record with the private key, and `new CertificateEncryption().sign(keystoreSysId, alias,
password, 'SHA256withRSA', payload)`. Export its public certificate (.cer) for Setup.

**Request** (inside the payload): `{ "id", "number", "kind", "title", "requestedBy",
"requestedAt", "expiresAt", "server" (optional: one server's name), "params" }`. The blob name must
be `requests/<id>.json` with the same id, so a signed request copied under a new name is refused.
Kinds:
- `build-boot-media`: `params.version` (ServiceNow assigns it; a version never changes) and
  `params.boot`, the boot settings every device of that image gets (`environment`, `apiBases`,
  `failoverSeconds`). ServiceNow decides the device addresses, not the server. Each build makes the
  2023 and the 2011 Secure Boot stick.
- `publish-engine`: publishes the engine this Nimbus Server version carries.
- `update-server` (no params; set `server` to the server's name): installs the newest signed Nimbus
  Server release now, skipping the night window (Update Now from ServiceNow). The result says
  "Updating to <version> now" or "Nimbus Server <version> is up to date"; the server then restarts
  and its heartbeat shows the new version and `update.last` (`done`, or `rolled-back` with why).
- `set-links` (Nimbus Server 0.1.5; set `server`): new container SAS links without a visit to the
  server, to fix a wrong link or renew links before they expire. `params`: `{ "keyThumbprint"` (the
  server's `linkKey.thumbprint` from its heartbeat), `"padding"` (`oaep-sha256`, the default, or
  `oaep-sha1`), `"media"`, `"requests"` }`, each link (either may be left out) encrypted on its own with
  RSA-OAEP to the public certificate in `linkKey.cert` (base64 DER, RSA 4096; up to 446 bytes per link
  with SHA-256), base64. The whole request is signed like every other, so the links cannot be swapped.
  The server decrypts with its non-exportable key and uses the links only after every check Setup
  makes passes with them (permissions, expiry, the right containers, a test file and its status
  written and read back); otherwise it answers `failed` ("The new links were not used, the old ones
  stay: ...") and keeps the old ones. A key mismatch is refused ("encrypted for another key ...
  Nothing changed."). `result.links`: `{ "media", "requests", "problem" }` (container names only;
  links never appear in a result or a log). **ServiceNow should pin each server's first
  `linkKey.thumbprint`** and refuse to send links when it changes until an admin confirms the new
  one (the console shows it), since anyone who can write the requests container could otherwise post
  a heartbeat with a key of their own.
- `diagnostics` (no params): writes `servers/<name>-diagnostics.json`, a read-only report for IT:
  versions, Windows, the service, settings without secrets, the ADK pair, the OSD module as
  Windows PowerShell lists it (and every folder under `Modules\OSD`), the template, workspace free
  space, the checks, the request state, and the last 200 lines of the three newest logs with any
  SAS query, bearer token or password removed. It runs nothing it is sent. Setup writes the same
  report (reason "Setup stopped: ...") when it stops and can still reach the requests container.

**Result** `results/<id>.json`: `{ "id", "number", "kind", "state", "message", "server",
"updated", "result" }`. For a build, `result.bootImage` is what ServiceNow registers (state
"waiting for approval"): `{ "version", "environment", "built", "winpeBuild", "adk", "winpeAddon",
"osdModule", "commit", "server", "container", "media": [{ "bootSigning", "iso": { "blob",
"sha256", "size" }, "wim": {...}, "manifestBlob" }] }`. For an engine, `result.engine`:
`{ "version", "manifestBlob", "manifestSha256", "files" }`. A refused request (bad signature, wrong
name, expired) is answered `failed` with "Not run: ..." and never runs. A request cut off by a
stopped service is answered `failed` ("Interrupted") when the service starts again.

**Status** `servers/<name>.json`: `{ "name", "version", "adk", "winpeAddon", "osdModule",
"signings", "account", "engineVersion", "storageAuth", "sasExpires", "signingThumbprint",
"lastSeen", "current", "adkChanged", "canSign", "update", "links", "linkKey" }`. `update`: `{ "mode"`
(automatic, notify or off), `"available"` (a newer version, or null), `"checked"`, `"error"` (also
"No GitHub token ..." when none is stored), `"tokenExpires"` (the GitHub token's expiry when it has
one), `"nextCheck"`, `"window"` (0.1.4), `"last": { "state", "from", "to", "message", "updated" } }`.
`links` (0.1.5, SAS sign-in only): `{ "media", "requests"` (the container each stored link really
points at, read from the link), `"problem" }` (a mix-up in words, e.g. both links for one container;
while set, boot media and engine uploads are refused but the requests channel keeps working). `linkKey`:
`{ "thumbprint", "cert", "alg": "RSA-OAEP", "paddings", "maxBytes" }` (see `set-links`). The heartbeat
is not written while a build runs (the worker does one request at a time). `lastSeen` older than a few polls means the server is down;
`sasExpires` lets ServiceNow remind the admins before a SAS link expires (the console turns amber
two weeks before); `adkChanged` says the ADK or WinPE add-on changed since the last build, so a
rebuild is worth asking for.

**Access**: with SAS links, Nimbus Server needs read and write on `nimbus-media` and read, write
and list on `nimbus-requests`. ServiceNow needs write on `requests/` and `state/`, and read and list
on `results/` and `servers/` (its own SAS, stored in ServiceNow).
