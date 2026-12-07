# Nimbus architecture (draft 1, 2026-09-30)

Remote Windows imaging run from ServiceNow, built on OSDCloud. Ships as the Imaging section of
IntuneSync. Entra-only path first, hybrid second. For Nick's review and sign-off.

## 1. The pieces

| Piece | What it is | Where it runs |
|---|---|---|
| ServiceNow | The brain: sequences, assignments, codes, jobs, approvals, secrets, pages, REST API | Instance (global scope, `u_intune_img_*`) |
| Boot image | WinPE + OSDCloud + the Nimbus splash. Small, rarely rebuilt | Azure Blob, and on each device's Nimbus partition |
| Agent | Signed PowerShell scheduled task as SYSTEM. Checks in, pre-stages, runs first boot | Every managed Windows device |
| Splash viewer | WPF full-screen display. Shows progress only, does no work | WinPE, then a temporary locked-down session at first boot |
| Connector | Signed .NET service (`<root>\Sign` cert). Builds and uploads the boot image; later makes hybrid join files | nimbus-srv01 |
| Azure Storage | Blob `nimbus-media` (boot image, ISO, boot scripts), Blob `nimbus-logs` (per-job logs), Files `nimbus-join` (hybrid, later) | Existing Nimbus storage account, new containers and share |
| IntuneSync bridge | Admin-gated Script Include with a few named methods | ServiceNow, inside IntuneSync |

The boot image carries only a bootstrap. The engine, steps and splash are downloaded from Blob at
boot, signature and hash checked, at the version the job pins. Most changes never need a new image.

## 2. Data model (ServiceNow)

| Table | Holds |
|---|---|
| `u_intune_img_job` | One reimage: device, owner, ticket, sequence version, name, apps, state, percent, timestamps, approver (when needed) |
| `u_intune_img_job_event` | Timeline: every step start, finish, failure, retry, restart, log upload |
| `u_intune_img_sequence` / `_sequence_version` | Task sequences; each version holds the steps as JSON and is approved before production |
| `u_intune_img_windows_version` | Windows versions (section 5a): release, build, Enterprise edition, language, catalog URL and file hash, status, support end date. Metadata only |
| `u_intune_img_assignment` | Serial to new name, sequence, owner, schedule |
| `u_intune_img_claim` | Walk-up claims: the short code a booted device shows, hash only, 15 minute expiry, single use, who claimed it |
| `u_intune_img_site` | Site codes and their subnets for the naming rule, seeded from SCCM's `OSDNameComputer.xml` (45 subnets) |
| `u_intune_img_access` | Optional site scope for a technician or group (for example local IT limited to one office) |
| `u_intune_img_agent` | Device agent: serial, secret hash, last check-in, agent version, Nimbus partition present |
| `u_intune_img_media` | Boot image and ISO versions with hashes and Blob paths |
| `u_intune_img_credential` | Encrypted secrets (LocalAdmin default, BIOS passwords per OEM, provisioning package link). Admin role only |
| `u_intune_img_setting` | Check-in interval, deferral policy, maintenance windows, link lifetimes, gate defaults |

Job states: Draft, Awaiting approval, Scheduled, Pre-staging, Imaging, First boot, Ready, Closed.
Side states: Deferred, Needs attention, Cancelled, Rolled back (failed before the wipe, old Windows kept).

## 3. REST API (Scripted REST)

No ServiceNow credentials ever live on a device. Every call proves itself with one of three tokens:
the **agent secret** (per device, issued at registration), a **claim** (a tech signed in to
ServiceNow claimed the code the device shows), or a **job token** (short-lived, scoped to one job,
issued by the first two). Nothing is ever typed into the device.

| Endpoint | Caller | Purpose |
|---|---|---|
| `POST agent/register` | Agent install | Install token + serial + hardware facts in, per-device secret out |
| `POST agent/checkin` | Agent | Health in; pending job (if approved) out |
| `POST boot/hello` | Boot image | Serial, model, chassis and network in; the job token if the serial is assigned, otherwise a claim code |
| `GET boot/claim/{code}` | Boot image | Polled until a tech claims the code in ServiceNow; then the job token |
| `GET job/{id}/plan` | Boot image, agent | Resolved steps, Windows version (URL + hash), driver pack, gate rules |
| `GET job/{id}/secret/{name}` | Boot image, agent | One secret, released once per job, never logged |
| `POST job/{id}/event` | All | Step progress for the timeline and live percent |
| `POST job/{id}/logsas` | All | Write-only SAS for this job's log folder, minutes long |
| `GET job/{id}/control` | Splash | Retry or skip commands from IT while in Needs attention |

Agent trust: the Intune or GPO package carries an install token that can only register, never claim
jobs. ServiceNow registers a serial only if it exists in the CMDB (and, for Intune devices, the
bridge confirms it is managed). The secret is stored on the device readable by SYSTEM only.

## 4. How a job runs

**A. Remote, agent online (the main path)**
1. A technician creates the job in ServiceNow (approved too, if section 4a requires it). The
   agent's next check-in picks it up (or Intune "check in now").
2. Pre-flight: free space, AC power, battery. The user gets a notice with a countdown and deferral.
3. Still in Windows, it downloads the pinned Windows image, the model's driver pack and the current
   boot image, and verifies each hash. Nothing is touched if any of this fails.
4. Suspends BitLocker for one restart (so the boot image can read the cache on C:), sets a one-time
   boot into the Nimbus entry, restarts.
5. Boot image: claims the job, verifies the cache again, wipes, applies Windows and drivers, applies
   the provisioning package (Entra) or join file (hybrid), sets the name, recreates the Nimbus
   partition and boot entry, stages first boot, restarts. If anything fails before the wipe, the
   one-time boot simply falls back to the old Windows.
6. First boot, behind the splash: vendor updates (Dell Command Update, Lenovo System Update),
   Windows updates that need a restart, required apps deployed by IntuneSync, then the ready gate.
7. Restart to the sign-in screen. LAPS, optional apps and Intune policies continue after sign-in.
   The job closes when LAPS has rotated LocalAdmin; ServiceNow flags it if that runs late.

**B. Walk-up: boot menu, ISO or USB.** The tech boots the device into Nimbus (Advanced startup,
Use another operating system, Nimbus Reimage; or the ISO or a USB stick). The boot image says hello
with its serial.
- **Serial already assigned** in ServiceNow by Deskside or the Service Desk: it shows the assignment
  (sequence, name, who assigned it) and starts after a 30 second countdown. Esc cancels.
- **Not assigned:** it shows a QR code and a short code. The tech scans it, or types the code on
  ServiceNow's Claim a device page, picks the sequence, name and apps there, and taps Start.
No password is typed on the device and the ISO holds no secrets, so one ISO serves everyone.
Windows streams from Microsoft (no cache). USB is for dead or blank disks, or a missing boot entry.

**C. Isolated by Defender for Endpoint (later phase).** Isolation is enforced by Defender inside the
running Windows, so the Nimbus boot image has network as usual (as SCCM's WinPE does today). The
agent cannot reach ServiceNow while isolated, so the job starts one of three ways:
- **Remote:** ServiceNow asks Defender to run the signed "boot into Nimbus" script through Live
  Response, which still works on isolated devices. The device restarts into Nimbus, finds its
  assigned job by serial and reimages. Needs the Live Response API permission (security team).
- **User-assisted:** Advanced startup, Nimbus Reimage, and the user sends the claim code to the tech.
- **USB** at a desk.
Because the local Nimbus files on a compromised disk could be tampered with, these jobs run in
**security mode**: no shared secret ever reaches the device. No BIOS password (the BIOS step is
skipped; Intune and Vantage update it later), LocalAdmin gets a one-off random password instead of
the shared default, and no provisioning package token (the device finishes at Windows setup, where
the user's own sign-in joins Entra and Intune). The rebuilt Windows onboards to Defender as a new,
non-isolated device.

Logs: uploaded at every phase boundary and on any failure, with a per-job SAS, secrets scrubbed.
No network: kept on the Nimbus partition and uploaded on the next boot.

## 4a. Who decides: roles, approval and naming

Every decision (sequence, name, apps, who started it) is made in ServiceNow by a signed-in person.
The device never decides. That keeps remote, assigned and walk-up jobs consistent.

**Roles**
- **Nimbus Technician** (`x_intune_imaging`): Global Service Delivery and the Service Desk. Request
  and start jobs, assign serials, claim walk-up devices, change names, retry or skip failed steps.
- **Nimbus Sequence Builder** (`x_intune_imaging_builder`, Nick 2026-10-02): builds and tests task
  sequences. Creates and edits task sequences, draft sequence versions, variables, Windows versions,
  and driver pack and media details. Moves a Windows version between New and Testing and submits a
  sequence version for approval (Draft to Awaiting approval, and back). Cannot approve or retire,
  edit anything approved, retired or Current, set a sequence's current version or lab flag, or
  change settings, credentials, access, sites or the boot media state.
- **Nimbus Admin** (`x_intune_imaging_admin`): imaging engineering. Contains Technician and Sequence
  Builder. Approves and retires sequence versions and Windows versions; the boot media state,
  settings, credentials, access and sites; approves bulk jobs.
- Enforced the IntuneSync way: every ACL names Nimbus roles only with admin overrides off, so a
  ServiceNow admin without a Nimbus role is refused; the value rules (only an admin approves or
  retires) are business rules, because an ACL cannot see the value being saved. The ACLs ship in the
  Nimbus add-on update set (`servicenow/tools/nim_build_updateset.js`), which needs no elevation.
- Admins grant the Technician role on the Access page (Settings): to the Deskside and Service Desk
  groups, and to individual people through a small "Nimbus Technicians" group, so every grant is
  visible and audited in one place. A grant can be limited to some sites.

**Approval** only when something is unusual, so everyday work stays fast. Every job carries a
ticket reference (incident, request item or catalog task).

| Job | Approval |
|---|---|
| Walk-up, claimed by a tech at the device | None. The claim is the authorization |
| Remote, the ticket's caller is the device's current user, or nobody signed in for 14 days | None. Nimbus checks automatically |
| Remote, no match or no ticket | A second technician, not the requester |
| Bulk, more than 10 devices | A Nimbus Admin |
| New task sequence version | A Nimbus Admin, before production |

**Naming.** SCCM's `OSDNameComputer.ps1` rule, run in ServiceNow for every path:
`{SITE}-{L|D|T}{last 10 of serial}`. The only exception is lab test VMs (`NIMTEST-*`).
- Site: the new owner's location when known. Otherwise the device's IPv4 address with the last
  octet set to 0, matched in the site table. Otherwise `UNK`, and Start stays disabled until the tech
  picks the site, the same moment SCCM's name box catches it today.
- Chassis letter: L for laptops (chassis types 8, 9, 10, 14, 31, 32), T for tablets (11, 30), D for
  everything else. SCCM's table plus 14, Sub Notebook, now L (Nick, 2026-10-01).
- Serial: the last 10 characters.
- Only the site part can ever change, on every path including manual naming (Nick, 2026-10-01).
  The tech picks the site from the list; the chassis letter and serial are fixed and shown read only.
  ServiceNow still checks the name is free in the CMDB, Intune, Entra and AD before the job starts.
- The claim page shows where the site came from ("from the network, 192.168.14.x"). Home
  routers can sit on an office's range (192.168.86.x is Google Nest Wifi's default and BEJ's
  subnet), so the tech can catch a wrong guess.

**Software.** Picked from IntuneSync's mapped applications. When the rebuilt device shows up in
IntuneSync, IntuneSync deploys them with its normal deployment function; Nimbus only hands over the
device and the list. Required apps hold the sign-in screen, the rest arrive after.

## 5. Boot image

- WinPE from the current ADK plus OSDCloud, with PowerShell, .NET, WMI, BitLocker support, DISM and
  storage cmdlets. A WinRE-based variant adds Wi-Fi for home and walk-up use.
- Dell and Lenovo WinPE driver packs (network, storage, Wi-Fi) only.
- Built on nimbus-srv01 by the connector when a Nimbus Admin clicks Build boot media in ServiceNow,
  uploaded to Blob and registered as a version. Technicians download the ISO or USB kit from
  ServiceNow by short-lived link. It holds no secrets, so one build serves everyone.
- Built with Microsoft's 2023-signed boot files so it keeps booting after the 2026 Secure Boot
  certificate changes, plus a 2011-signed companion from the same build for devices whose firmware
  lacks the Windows UEFI CA 2023 (decided 2026-10-03; failure catalog 1.11). To verify on the lab
  devices.
- Target: as small as the splash and Wi-Fi allow. The old Nimbus boot.wim was about 1.04 GB.

## 5a. Windows versions

- **Enterprise for everything** (Nick, 2026-10-01), from Microsoft's business (volume) media.
- **Found automatically:** the connector on nimbus-srv01 reads Microsoft's catalog (the one OSDCloud
  uses) every day. A new build of a release (for example a refreshed 24H2) or a whole new release
  (for example 26H2) is added in ServiceNow as **New**, and the Nimbus Admins are notified.
- **Never live on its own:** New, then Testing (the test machine images a lab VM with it), then
  Approved by an admin. Retired versions stay for history but cannot be picked.
- **Selectable in the task sequence:** the Install Windows step picks either a release that
  follows its latest approved build ("Windows 11 24H2, latest approved", the default, so approving
  a new build updates every sequence that uses it) or one exact build, pinned.
- **Windows 10 22H2 is supported** (Nick still uses it on some machines). Shown with its end of
  support (October 2025) and the need for Extended Security Updates. Newer Lenovo and Dell models
  often have no Windows 10 driver pack; Nimbus then uses Windows Update drivers and flags the
  model. Never the default for a new sequence.
- To confirm with Nick: how Enterprise activates today (KMS, AD-based, MAK or subscription
  activation). Entra-only devices off the network cannot reach KMS or AD.

## 5b. Branding and customization

Replaces the usual SCCM first-boot customization script, run at first boot from a versioned **branding bundle** on Blob
(uploaded on the Boot media page). Rebranding is then one upload, not a script change.
- Wallpaper into `Windows\Web\Wallpaper` and `Windows\Web\4K`, the old folders kept as SCCM does.
- Lock screen image into `Windows\Web\Screen`.
- Default user account pictures into `ProgramData\Microsoft\User Account Pictures`.
- Not included: `C:\Tools`. Nick is not sure it is still needed; add it as a bundle item if it is.
- Not carried over: the start layout and default app associations, which SCCM has commented out
  or left as TODO. Easy to add as bundle items later.

## 6. Splash and ready gate

- WPF, laid out on a 1440x960 minimum canvas scaled to the screen, so it fits any laptop.
- States: Waiting to be claimed (QR and short code), Assigned (countdown), In progress, Needs
  attention (QR for IT), Ready.
- Gate checks are set per sequence. Default: Windows installed, drivers, joined, enrolled, BIOS and
  firmware, restart-required updates, required apps. Not gated: LAPS, optional apps.
- At first boot the engine runs as SYSTEM; the splash runs in a temporary standard account with
  autologon, which is removed before the final restart. Escaping the splash gives nothing.

## 7. Security

- Imaging roles on every write. Approval rules in section 4a.
- Walk-up claim codes expire in 15 minutes and work once. Serial assignments expire after 3 days.
- Secrets only in `u_intune_img_credential`, released once per job, never on media or in logs.
- LocalAdmin default lives until Intune LAPS rotates it; ServiceNow lists devices still on it.
- Per-job SAS for logs and media downloads; Blob containers private.
- Full audit in the job timeline. Nothing is deleted without approval.

## 8. IntuneSync bridge (the whole contract)

`listMappedApps()`, `lookupDevice(serial)`, `deployOnArrival(jobId, appIds)` (hands the list to
IntuneSync's own deployment, which runs when the rebuilt device appears),
`setPrimaryUser(intuneDeviceId, user)`, `triggerCheckInNow(intuneDeviceId)`,
`linkRebuiltDevice(jobId)`. Later and approval-only: `retireOldRecords(jobId)`.
Never exposes the Graph token. UI: Imaging sidebar section, Reimage button on the device page.

## 9. Risks to prove on the lab device first

1. ServiceNow allows the device-facing endpoints without user sign-in (and no IP restriction blocks home networks).
2. One-time boot into the Nimbus entry with BitLocker suspended, and creating the Nimbus partition on existing devices.
3. Lenovo BIOS updates with the supervisor password set (Dell Command Update supports it).
4. Provisioning package enrollment: 180-day token renewal, setting the primary user afterwards.
5. 2023-signed boot media on current Dell and Lenovo firmware.
6. WPF splash performance in WinPE without graphics acceleration.
7. Hybrid: join file via nimbus-srv01, and the home first sign-in (Start Before Login; 2Pint research).

## 10. Build order

1. **Skeleton (Entra, USB, one Lenovo):** boot image v0 with the splash, the job table, `boot/claim`,
   `job/plan`, `job/event`, one hand-written sequence, provisioning package, LocalAdmin default,
   vendor updates, gate. Ends at the sign-in screen.
2. **Remote:** the agent, the Nimbus partition and boot entry, one-time boot, pre-staging, deferral.
3. **ServiceNow pages:** dashboard, job timeline, sequence builder, assignments and codes, agents,
   boot media, settings. Mockups first.
4. **Hybrid:** connector join files on nimbus-srv01, the hybrid finish.
5. **Later:** user data restore (USMT), HTTPS boot from Azure, cloud build runner.
