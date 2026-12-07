# 17. Enrollment repair from the Nimbus boot menu (draft 1, 2026-11-19)

Nick, 2026-11-19: "a boot option, that does NOT reimage a device but simply rejoins it to intune. It cleans up the bad enrollment
profile and re-enrolls it pre-windows from boot option", "for Techs as an option to repair enrollments. It should also be logged so when
we run into problems, we can fix them with updates. This should go in another section in the imaging servicenow platform", "We use a
PPKG, we dont allow users to self enroll", and SCCM is gone in 2 to 3 months. Approved mockup: `docs/mockups/nimbus-boot-repair.html`
((design mockup, not public), v2; Nick: "keep building").

## What it does
Nothing is erased. Windows, files, apps, the device name and the domain join stay.
- **In the boot image** (Defender is not running there, so every removal happens here): find the Windows volume, unlock it with its
  BitLocker recovery key, read what is there, save a copy of everything it will remove (uploaded before anything changes), remove the
  broken enrollment offline (the Intune enrollments, half-removed ones included, their OMADM, PolicyManager and Tracked keys, the
  EnterpriseMgmt tasks, the Intune MDM certificate, the blocking values DisableRegistration and MmpcEnrollmentFlag), stage the company
  package, and arm Windows' setup hook so the rest runs at the next start before anyone signs in.
- **In Windows, before sign-in** (the setup hook, the Nimbus screen up as SYSTEM, as imaging's first boot does): leave the old Entra
  join, apply the package, confirm the Entra join and the first Intune check-in, back up BitLocker and LAPS, upload the logs, then the
  sign-in screen. Only Microsoft's own tools here: dsregcmd, Install-ProvisioningPackage, w32tm, BitLocker and LAPS cmdlets.

## Contract (device side is the test machine's; ServiceNow side is the laptop's)
- **Sequence:** a task sequence flagged `repair: true` (as `wipe: true` is). The menu puts it in its own group, "Repair, nothing erased"
  (group id `repair`). Its plan has only these steps, in this order: `repair-offline` (boot image), `restart`, `repair-online`
  (Windows before sign-in), `log-upload`. The engine refuses a repair plan that holds any step that erases or installs (partition,
  windows-apply, the wipe steps) and stops before touching the drive.
- **Parts, for the job page:** `repair-offline` and `repair-online` send an `info` event per part with `data.part` and words:
  `read`, `unlock`, `copy`, `clean`, `stage` (boot image); `leave`, `apply`, `entra`, `intune`, `protect` (Windows). A failed part
  ends its step `failed` with `data.part` and, for an enrollment refusal, `data.code` (the 0x8018xxxx Windows logged) and the words.
- **Secrets, released to a repair job once each:**
  - `GET job/{id}/secret/bitlockerKey?keyId=<recovery password protector id>` gives `{ recoveryPassword }`. The keys are in Entra
    (Nick, 2026-11-19: "They are in Entra, and Intune, and IntuneSync plugin"): ServiceNow reads the one key through IntuneSync's
    bridge, as IntuneSync already does (a named, admin-gated method; never the Graph token), by the key id the device sends, for that
    job's device only, once, audited. No AD lookup. A drive that is not locked never asks; the device never stores the key.
  - `GET job/{id}/secret/enrollmentPackage` as for imaging (and (41b): domain-joined devices too).
- **Logs** (the job's log SAS, `logsas`): `repair-bootimage.log`, `removed-before-repair.reg` (the copy, before any removal),
  `dsregcmd-before.txt`, `repair-windows.log`, `dsregcmd-after.txt`, `enrollment-events.log` (DeviceManagement-Enterprise-
  Diagnostics-Provider, Provisioning-Diagnostics-Provider and AAD logs since the repair began), `mdm-diagnostics.cab`
  (MdmDiagnosticsTool). Uploaded at the end of each phase and on any failure.
- **Outcome** on the job's last event: `data.outcome` = `repaired` | `failed`, with `data.found` (what the read part saw: Entra
  record state, Intune last check-in, certificate expiry, half-removed count) and, when repaired, `data.enrolled` { entraDeviceId,
  intuneDeviceId, checkIn }.
- **Boot menu order** (Settings, Boot menu): the hello's menu carries `groupOrder` (group ids: `w11`, `w10`, `repair`, `other`,
  `wipe`) and each sequence a `menuOrder` number. The start screens sort groups by `groupOrder` (missing ids keep today's place) and
  sequences by `menuOrder`, then name. Groups still come from what a sequence is.

## ServiceNow (laptop), from the mockup
- A section **Enrollment Repairs** in the Imaging menu, after Wipes: the list (30-day totals, outcome filters, what each repair found,
  "Why repairs failed" by cause) and a repair's page (steps with parts and times, before and after, every log, Copy problem report).
- **Settings, Boot menu:** group order and sequence order with the arrows, the live preview, bench memory and the Windows 10 look.
- The repair sequence (Lab first, then a real one for Nick to approve), the two secrets above, and the menu group.

## Lab proof (test machine)
A Nimbus-imaged lab VM (domain joined, Entra joined, enrolled), its enrollment broken one way at a time (bad unenrollment with
leftovers, MDM certificate removed, tasks removed, a second stale enrollment, blocking values), then repaired from the boot menu;
Defender's own event log goes up with the job's logs. Runs after Nick's word on Defender alerts for LAB-* devices.
