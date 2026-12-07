# Nimbus Offline Media (plan, final draft 3, 2026-12-01)

The owner, 2026-11-30: "also add an offline - auto publishing TS with all packages included in the ISO. It still requires
internet to run because it reports into Snow and codes still needed but it will help those more remote locations be able to
image directly from the USB and keep the ISO up to date, so its only valid for as long as the updates are good (30 days) It
expires and cant be used if a newer version is released OR intune enrollment package expires and it can notify on the screen.
This should also be added as an option to our Nimbus ISO tool, update those instructions once its built and i will have that
rebuilt as well. Pretty much if anything changes in the TS (If smaller it can try to download those changes) but we still need
to keep them as current as possible. Come up with a game plan, this should auto publish for our techs to use".

Also that day: the non-lab task sequences are approved, and the lab copies are not. Offline media is built only from approved,
non-lab, menu sequences, and the lab proof runs those real versions (with a lab serial), never a lab copy.

Status: a plan. Nothing is built. Draft 3 takes in three reviews (security, device side, operations); what was declined is in
the appendix. The device-side parts and the contract (section 8) go to the test machine in HANDOFF (70) before either side
builds. The owner's decisions are in section 9; only D3, D4, D5, D11 and D12 block the first build.

## Why
IMG0001418 (MEX, Lenovo 21MQS7Q500, HANDOFF (66)): Windows took 101 minutes to download (5.7 GB at about 1 MB/s, 43 of 64
pieces retried), and the job took about 3 hours to reach the ConfigMgr install. With offline media a site gets Windows once per
Windows build, not once per device, and each device copies it from the stick in 1 to 4 minutes (USB 3 at about 100 MB/s, USB 2
at about 30 MB/s).

**How long a stick is useful.** Microsoft ships a new Windows build about monthly, and autoMap approves it within a day. A
stick saves time until the next approved Windows build of its release, then needs rewriting. So the realistic rhythm is one
rewrite a month per site, and the 30-day limit is the backstop if no new build comes. The measured 25H2 cadence (from
u_intune_img_windows_version) goes here before M4.

## The idea in one paragraph
Nimbus Server builds a **Nimbus Offline ISO** for each Windows release that has offline sequences: the proven Current boot
ISO, file for file, plus a folder `\Nimbus\Offline\` holding that release's Windows ESD (Microsoft's exact bytes, in pieces
under 4 GiB) and the allowed packages the offline sequences use (never drivers, D1). ServiceNow
decides when to build, keeps the only trusted copy of the manifest, proves each build in the lab, and hands it to technicians
through 1-hour download links (Media page, Nimbus Bolt with a personal tech code). The device still talks to ServiceNow for
everything (hello, codes, the plan, secrets, joins, events). In WinPE, right after the disk is prepared, the engine asks
ServiceNow which of the stick's files this job may use, copies those to the internal disk, checks each against the hash in the
job's own plan, and tells the tech to remove the stick. Anything not on the stick, or not matching, downloads as today. An
expired or replaced stick never stops a job: it images online like a normal stick and says why.

## 1. What goes on the media, and what never does

One offline ISO per Windows release (for example 25H2, 2023 signing only, D6). It carries what every sequence marked
**Offline Media** needs for its current approved version on that release. Sequences on the same release share one ESD, so a
second sequence adds little.

| On the stick | Source | Size (25H2, dev) | Notes |
|---|---|---|---|
| Boot files and boot.wim | The Current boot ISO for the 2023 signing (1.9.0 today), copied file for file | 0.64 GB | Not rebuilt, so the bytes are the ones already proven |
| Windows ESD | The approved OSDCloud row in u_intune_img_windows_version that resolveWindows picks for the version. The row must have u_sha256 (section 1c) | 6.11 GB (26200.9457) | Microsoft's exact bytes, stored as pieces of 2,000,000,000 bytes |
| Allowed packages | The `{content}` the version's enabled steps reference, of an allowed kind (section 1a) | To be measured from Hybrid v17 before M4. The ConfigMgr client is 81 MB since content version 3 (HANDOFF (67)) | Same file and hash as the Content Library row |
| `offline.json` | Written by ServiceNow, finished with the server's piece list | Under 100 KB | An index for finding files. Not trusted (section 1c) |

**Any item of 4 GiB or more is stored in pieces** of 2,000,000,000 bytes, with the same piece handling as the ESD. This is a
format 1 rule for every item, not only Windows.

### 1a. Allowed content kinds
Only these go on the stick: the Windows ESD and `intunewin` and `msi` packages (never driver packs, D1). Even then, a package that
carries a command file or settings that name internal servers (for example the ConfigMgr client's install command with its
management point or site names) stays online unless an admin marks the content row **Safe for Offline Media**
(new boolean `u_offline_safe` on the Content Library row, default off). The ConfigMgr client is decision D13: its install
command must be read before M4, and ccmsetup with `/mp` asks the management point first and may ignore a local source
(HANDOFF line 697), so carrying it may not save the time it appears to.

Always online: run-script content (for example the BitLocker script), Cisco Secure Client profiles, the VPN profile, company
scripts, branding, `office_xml`, and Office itself (the office-install step downloads setup.exe and the 2 to 3 GB Click-to-Run
payload from Microsoft at first boot; Office is off today, and putting a pinned Office payload on the stick would be its own
decision). The engine and start screens also stay online (6.5 MB, seconds even at 1 MB/s, fetched by Save-NimbusEngineFiles,
which has no stick lookup), so the stick never carries the engine source.

### 1b. Drivers stay online (D1 decided: no driver packs on the stick)
The owner, 2026-12-01: "The problem is we still have to download drivers, those cannot be on stick because we have so many different models." So every device downloads its own driver pack from the maker, as today, and the plan never carries drivers. To keep that wait short, the driver pack fetch starts as soon as s1 knows the model (the boot image's fetch ahead), in parallel with copying Windows and packages from the stick, so the two overlap instead of following each other. Insights shows the driver download time per site so slow sites stay visible.

### 1c. Never on the stick, and what is trusted
Never: the enrollment package (ppkg), domain join files, LocalAdmin, BIOS passwords, the USMT key, BitLocker recovery keys, tech
codes and PINs, any credential or SAS link, any signing key, lab sequences, lab copies, drafts, versions awaiting approval and
disabled steps (snapshot() already drops them).

Trust model (no signature file in format 1):
- **The job's own plan is the only trust root for files.** Every file copied from the stick is checked, after it is copied to
  the internal disk, against the hash the plan pins. The file checked is the file used.
- **Windows:** offline builds refuse a Windows row without `u_sha256`, so the SHA-256 the device checks is Microsoft's (or the
  catalog's), pinned in ServiceNow before the build. A SHA-256 that Nimbus Server computes is never stored as the trusted
  value. Windows 10 22H2 (19045, SHA-1 only today) is not offered offline until a trusted SHA-256 is pinned.
- **Piece hashes** come back from Nimbus Server in the build result. They only tell the engine which pieces to copy; a piece
  that does not match becomes a gap that downloads. Microsoft's full SHA-256 from the plan decides at the end.
- **`offline.json`** on the stick is an index for finding files and for the start screens to show the release and date. It
  carries every hash the plan may pin (`sha256` and, where the plan pins it, `sha1`) so the lookup works for SHA-1 rows too.
  ServiceNow keeps its own copy on the media row and never reads validity back from the stick or from editable fields.

```json
{
  "format": 1, "id": "<media sys_id>", "environment": "production", "release": "25H2", "version": "4.2",
  "name": "Nimbus Offline 25H2 4.2", "built": "2026-12-01T07:12:00Z", "goodThrough": "2026-12-30",
  "fingerprint": "<sha256 of the sorted inputs>", "boot": "1.9.0",
  "items": [
    { "kind": "windows", "id": "<windows row>", "size": 6112154193, "sha256": "cee2b2a2...",
      "pieces": [ { "file": "Windows\\win.esd.001", "offset": 0, "size": 2000000000, "sha256": "..." } ] },
    { "kind": "content", "id": "a282150c...", "file": "Content\\a282150c...\\pkg.intunewin", "size": 85509656,
      "sha256": "...", "sha1": "..." }
  ]
}
```

`goodThrough` is shown on screens and in Bolt as a hint only; ServiceNow works validity out live (section 3).

## 2. How it is built and auto-published

### Who builds it
Nimbus Server (nimbus-srv01) builds it, through a new signed request kind `build-offline-media`, released from the test machine.
ServiceNow decides when and what, writes the request, and registers the result, the way boot media works today.

### First, a build lane on Nimbus Server (milestone M1, required before any offline build)
Today every request runs in the worker loop one after another (Invoke-NimbusServerCycle, `foreach ($r in $requests)`, around
line 2697), and `build-boot-media` and `build-windows-image` already run inline. A one to two hour offline build would break
"Builds never delay imaging". The server gets a build lane:
- A runspace in the same process, as Start-NimbusHttpBootAnswer already does (around line 2880). No hidden child processes
  (a pattern Defender and MDE watch for) and no links passed on a command line or in temp files.
- Long kinds (`build-offline-media`, then `build-boot-media` and `build-windows-image`) run there, one at a time; a major
  build goes ahead of a waiting minor one.
- One owner of `server-state`; the heartbeat reports the lane as a second "current", so ServiceNow shows the server busy, never
  Offline.
- The lane is never handed join material. Whether it should run under a separate low-privilege identity (a second service) is
  device question Q1.
- The Automatic update check skips while the lane is busy, and ServiceNow sends no build inside the server's update window
  (01:00 to 05:00 CT, `windowStart = 1; windowEnd = 5`, line 65).
- Offline work gets its own workspace folder with a size-capped cache (ESDs and packs by hash), oldest out first; free space is
  checked from the heartbeat `health` FreeGB before a build is sent.

### What the server does for `build-offline-media`
1. Reads the signed request: release, version, environment, the boot media blob names and hashes, the Windows row (Microsoft's
   public URL, SHA-256, size), the item list (blob names in nimbus-media and hashes, never links), the makers' public driver
   URLs (D1), and the manifest text without piece hashes. It reads nimbus-media with its own stored link; any link it ever
   needs from ServiceNow is encrypted to the server key, as set-links does.
2. Downloads the ESD from Microsoft's host (capped bandwidth, setting `nimbus.offline.download_kbps`) and checks the pinned
   SHA-256. Cached by hash.
3. Downloads each package from nimbus-media by hash, cached by hash.
4. Unpacks the Current boot ISO, adds `\Nimbus\Offline\` (pieces, files, manifest with its piece list), and builds the ISO
   with oscdimg using the same boot data as Build-NimbusBootImage.ps1 (UDF, label NIMBUS).
5. Checks its own work: mounts the ISO, hashes every file against the manifest, joins the pieces and gets Microsoft's SHA-256,
   and confirms the boot files equal the boot ISO's. Any miss fails the build.
6. Uploads `offline/<env>/<release>/<version>/Nimbus-Offline-<release>-<version>-<env>.iso` and its `.json` to nimbus-media
   (private), refusing to overwrite. Copy timeouts for these sizes are raised above today's 15 minutes.
7. Answers `offlineMedia = { version, release, built, fingerprint, iso: { blob, sha256, size }, manifestBlob, pieces: [...] }`.

Working disk: about 25 GB without drivers, about 40 GB with them. Upload: about 7 GB per build without drivers. Upload speed
from nimbus-srv01 is measured before M4 (Q7).

### Versions and what triggers a build
`<major>.<minor>` per release. **Major** goes up when the Windows build changes. **Minor** goes up for everything else.

ServiceNow keeps a fingerprint per release: the Windows row hash, each offline sequence's current version sys_id, each stick
item's hash, and the boot image version. The engine, the enrollment package and small online-only items are **not** in it: the
engine downloads online in seconds, and the package is never on the stick and is read live.

| Change | Build |
|---|---|
| A new Windows build approved for the release | Major. The ESD download starts at once (capped). Upload waits for the night window unless D8 is holding the Windows switch, then it goes at once, capped |
| A change whose missing bytes against the current given build exceed `nimbus.offline.delta_max_mb` (500) | Minor, that night |
| Any other change to the fingerprint (a small package, a new sequence version, the boot image given out, a sequence gaining Offline Media) | Minor, at most once a week (`nimbus.offline.minor_days`, 7). Until then jobs take what matches and download the rest |
| Nothing changed | No build. A build is never made only to reset a date |

None of these places has a hook today, so one **nightly check** (new scheduled job "Nimbus: Offline media check", 19:00 CT)
compares fingerprints and sends at most one build per release inside the build window (`nimbus.offline.build_window`, 19:00 to
01:00 CT, outside the server's update window). An admin can press **Build Offline Media Now** on the Media page. The 5-minute
status job reads results, as it does for boot media.

### From build to technicians
1. **Building**: the server builds and checks the ISO.
2. **Checking**: ServiceNow checks the result: the manifest equals the one it wrote (plus the piece list), every input is still
   current (if not, the build is retired and a new one marked), sizes are sane.
3. **Lab gate**, every build. It runs the **real approved sequence version** (never a lab copy) on a `NIMTEST-*` VM with a lab
   serial, with the lab credential rows and without NimbusJoinTest, so the VM never gets real secrets or real join objects;
   joins are skipped and the job says so (D11). It proves the media and the copying, not the joins.
   - The stick: a FAT32 disk written the way Bolt writes it (GPT, one partition, label NIMBUS), attached on the VM's **USB**
     controller, never SATA or SCSI (Select-NimbusDiskPlan treats those as internal and would clean them). At least once in M2
     and M4 also from a real USB 2 stick on the bench.
   - Major builds, a new format, or a boot image not yet run from a stick: the **full proof** to Ready. Proven when the engine
     reports Windows and packages taken from the stick and the remove-stick moment came before Windows apply.
   - Minor builds: the **stick check**, about 10 minutes: the VM boots the stick, hello answers, the engine hashes every stick
     file in place (read only) against a real plan, and the lab job is cancelled before the disk is touched.
   - Run by an **unattended lab runner** on TESTPC (milestone M6a): a scheduled task that asks ServiceNow for builds waiting
     for proof, boots the VM and runs the job. TESTPC stays powered on. Until it exists, a session on the test machine runs it.
   - ServiceNow finds the proof itself: a u_intune_img_job with a lab serial, `u_offline_media` set to this row, Ready (full
     proof) or cancelled after the stick check, whose engine events report this ISO's SHA-256. A proof line written over REST
     is not accepted. Nothing skips the gate automatically. After 24 hours without a proof the Status page says so, and an
     admin may press **Give Out Without Lab Proof** with a reason that is logged; the previous build stays in use meanwhile.
4. **Given to technicians** automatically when `nimbus.offline.auto_give` is on (off until milestone M6; turned on, on dev, at
   the start of M6, with **Take Back** as the rollback). Only the **production** instance gives offline media to technicians;
   on dev, rows are for admins and the lab, so a dev ISO (which points at dev) never reaches a real device.
   Giving out demotes only rows of the same release and environment (new field `u_release`). The previous build of that
   release goes to Replaced.

**Take Back and Retire take effect at once**, because downloads are 1-hour links that ServiceNow makes on request (section 6)
and devices ask ServiceNow before using a stick. There is no published copy to chase.

## 3. Validity and expiry

ServiceNow decides, live, from the media row's state, its own copy of the manifest, the live settings and the live
`nimbus.ppkg.expires`. It never reads an expiry date back from the stick, from u_details, or from the device clock.

A stick's offline files are good while all of these hold:
- **Age**: today is on or before the good-through date: the date the build's Windows build was approved in ServiceNow plus
  `nimbus.offline.days` (30), capped by the enrollment package expiry (D9). Minor builds carry the same date, so a refreshed
  build never stretches the 30 days.
- **Enrollment package**: `nimbus.ppkg.expires` has not passed. A renewal after the build helps at once.
- **Not replaced**: no newer major (newer Windows) of that release has been given to technicians. A replaced stick's offline
  files are not used at all, in the owner's words "cant be used if a newer version is released" (no grace period, D10).
- The row is not retired or taken back, and its environment matches the instance.

All dates mean "good through" that day, Central Time.

### How the device learns it, and who decides
- **The decision is the engine's call to ServiceNow**, so it works for every way of starting a job (assigned and resumed jobs
  never run the updated start screens). In WinPE, right after the disk is prepared, the engine looks for a volume labelled
  NIMBUS holding `\Nimbus\Offline\offline.json`, and posts its id and fingerprint on a new call with the job token,
  `POST job/offline`. ServiceNow answers `{ state, goodThrough, message, newer, use: [ { hash, kind } ], downloadBytes }`:
  the plan items the job may take from the stick. `plan.offline = { allowed }` lets ServiceNow turn the whole feature off.
- **Menu texts** come from hello and menu: once the start screens have updated themselves (after the first hello), they send
  the stick's id and fingerprint on menu, code and Start calls, and ServiceNow answers `offline = { state, goodThrough,
  message, newer }` and per sequence `{ fit: "full" | "partial" | "stale" | "none", downloadBytes }`.
- Nothing runs before the network is up: a clock hint or a signature check would need a new boot image, and ServiceNow decides
  anyway, so they are dropped.
- **Codes**: a boot that reports an offline stick gets no code-free office menu and does not accept the shared global tech
  code; it needs a personal tech code, PIN, claim or assignment (D12).

### What the screen says
| State | Screen |
|---|---|
| Good | "This stick has Windows 11 25H2 for offline imaging, good through December 30." |
| Partial (small change) | "This stick has most of what this sequence needs. 85 MB will download." |
| Stale (big non-Windows change, same Windows) | "This stick is behind for this sequence. 1.4 GB will download." |
| Expiring (5 days or less), a newer build exists | "This stick's offline files expire after December 30. A newer stick is ready: write it with Nimbus Bolt." |
| Expiring, nothing newer yet | "This stick's offline files expire after December 30. A new one is on the way." |
| Expired by age | "This stick's offline files expired after December 30. Imaging will download everything instead." Plus the newer-stick line only when one exists |
| Replaced | "A newer Windows build is out, so this stick's offline files are out of date. Imaging will download everything instead. A newer stick is ready: write it with Nimbus Bolt." |
| Enrollment package expired | "The enrollment package expired on December 1, so this stick's offline files can't be used. A Nimbus admin must renew it on the Enrollment Package page." |
| Copy done | "You can remove the USB stick now." |

The enrollment package row adds **no new job stop**: today an expired package only warns (IntuneImagingStatus.js line 184)
and Entra joins fail at the join step. Stopping jobs on it would be a separate decision.

An expired or replaced stick **falls back to online imaging** and never stops a job, because its boot part is a normal Nimbus
stick. D3 can change that to `stop` (`nimbus.offline.expired_action`). No minimum boot version (the `boot_image_outdated` stop,
Start-Nimbus.ps1 line 1863) is raised for a release while its offline sticks are good, unless a new offline ISO with that boot
image has been given out and announced first; otherwise a remote site's only stick would stop completely.

## 4. Per-job deltas and the stick copy (device side)

- **Partial and stale**: the plan pins a hash for every file a job downloads, so a delta is simply "copy what matches, download
  the rest". Missing bytes at or under `delta_max_mb` show as partial, above it as stale; both copy what matches. Stale is only
  for non-Windows changes within the same major; a Windows change is Replaced.
- **When**: right after the disk is prepared and before Windows is applied, the engine copies every item ServiceNow allowed to
  the internal disk, checks each copy, then shows "You can remove the USB stick now." About 2 to 5 minutes, so one stick can
  serve the next device while this one applies Windows. Proven in M2.
- **Windows**: the copy writes each piece straight into the existing download's `<file>.dl` at its offset and records it in
  `<file>.pieces` (Save-NimbusFileCurlParallel, lines 1386 to 1394). Then the existing download runs, fetches only the gaps (a
  bad or missing piece is a gap) and does the one final check against Microsoft's SHA-256. No join step, no second 6 GB pass,
  no new repair code. If the final hash fails, the file is discarded and downloaded whole, as today.
- **Other items**: one hook in Save-NimbusFile, keyed on the hash the plan pins (SHA-256 or SHA-1). The stick root and index
  path are passed as arguments into the background runspaces too (Start-NimbusPrefetch line 5549, Start-NimbusAppPrestage line
  6560), since a `$script:` value in the main runspace is not visible there. Get-NimbusPrestagedApp is extended to
  secure-client and run-script content only where they are fetched online.
- **Bounds (Defender and safety)**: the stick lookup works only when `$IsWinPE`; nothing is ever read or run from the stick
  in full Windows. Get-NimbusPrestagedApp refuses a setup file outside the internal disk. `W:\NimbusCache` (the copied
  installers) is deleted before Ready. Each of these gets a test in Test-NimbusEngine.ps1.
- **Events**: the engine reports `offline = { mediaId, isoSha256, bytesFromStick, bytesDownloaded, copySeconds, removeAt }`.
- Writing changes back to the stick at the menu is not in this plan (FAT32 writes in WinPE, sticks pulled mid-write). The
  refresh is Nimbus Bolt (section 6).

## 5. Size and format

FAT32 holds no file of 4 GiB or more; UEFI boots reliably only from FAT32. The 25H2 ESD is 6.11 GB.

| Option | Stick layout | Verdict |
|---|---|---|
| A. Byte pieces | One FAT32 partition, as today; any item of 4 GiB or more in 2,000,000,000 byte pieces; Microsoft's hash unchanged after the engine's download completes | **Recommended** |
| B. Data partition | FAT32 boot plus an exFAT or NTFS data partition | Fallback if pieces cause trouble; the engine lookup is the same |
| C. Re-exported or split WIM | One FAT32 partition, Nimbus-made image | Not recommended: no longer Microsoft's exact image through OSDCloud |

| Content | Size | Stick |
|---|---|---|
| One release, no drivers (boot 0.64 + ESD 6.11 + packages) | About 7 GB | 16 GB |

Normal online sticks stay at 2 GB or larger. Sticks larger than 32 GB get one FAT32 partition of at most 32 GB (Windows' own
tools refuse FAT32 above that), the rest left unpartitioned.

## 6. Downloads and Nimbus Bolt

### Downloads are private (D4)
Offline ISOs hold Windows Enterprise and company installers, so they stay in the private nimbus-media container and are never
copied to the public static site (`$web`). That avoids redistribution to anyone (D2) and runaway download costs.
- **Media page**: an Offline Media tab with a download per release (signed-in technicians, production only, Current rows only;
  this also fixes today's mismatch where technicians see "Ready, Not Given Out" boot rows). Same 1-hour links as
  IntuneImagingAdmin.mediaDownload. This path needs no Bolt change, so the MEX pilot (M5) uses it.
- **Nimbus Bolt**: a new ServiceNow endpoint `POST bolt/offline` takes a technician's personal tech code (the same code path,
  lockout and rate limit as the device) and answers the releases on offer, `version`, `goodThrough`, `newer`, `minBytes` and a
  1-hour link with `fileName`, `size` and `sha256`. No Entra sign-in. The endpoint also answers "is this offline ISO still
  good" for a local file, by id and fingerprint.

### Nimbus Bolt changes (milestone M7)
Bolt's design is fixed (E:\NimbusBolt\CLAUDE.md) and its services are not built yet (MainViewModel.cs still runs demo code), so
contract changes are cheap now. The owner's request is the approval in substance; it still needs a mockup and a dated line in
"Approved design changes" before the colleague builds it.
- A fourth source, **Offline Media**, detail "For remote sites. Windows on the stick, saves hours on slow lines." The tag and
  the card 1 subtitle are built from `minBytes` ("8 GB or larger" or "16 GB or larger"). The card has about 10 px to spare for
  a fourth 72 px row, so the mockup must prove it fits at 1000 x 680.
- A tech code field appears only when Offline Media is picked (a design change, in the mockup).
- Offline Media always writes the 2023 signing (D6). `secure2011` becomes optional (nullable) in Contracts.cs `StickManifest`.
- `minBytes` = ISO size plus about 5%, so real "16 GB" sticks (about 15.4 billion bytes) pass. Error text quotes the real
  need: "This stick is too small for offline media. Use a stick of 8 GB or larger."
- Sticks over 32 GB: one FAT32 partition of at most 32 GB. Tested with a 64 GB stick.
- Download with resume, pinned to the version in the answer (If-Match on the ETag); a cached download of another version is
  not mixed in.
- Freshness: Bolt asks again just before it writes, shows "Good through <date>" and days left, and warns under 7 days. When the
  newest build has expired or none exists: the option is greyed with "No current offline media. Write a normal stick."
- "ISO File on This PC" reads `\Nimbus\Offline\offline.json` from a local ISO, asks the endpoint, and shows the release,
  version and good-through date; it warns when the ISO is expired or older than the newest and offers the newest instead.
- Phase 2 (its own approval): **Refresh This Stick**, which keeps downloaded files by hash and rewrites only the changed files
  on a NIMBUS stick, then reads them back. This is the Bolt side of "if smaller it can try to download those changes". It may
  also take the ESD from Microsoft's host with the pinned hash (needs an exception to Bolt's HTTPS-only rule, like the
  device's), because Azure gave MEX about 0.3 MB/s against about 1 MB/s from Microsoft. Azure download speed at MEX is
  measured before M5.
- Normal boot sticks: the Bolt manifest for them (`$web/bolt/manifest.json`, public, as the boot ISO is today) is published
  early as its own step, and the brief names that link and the NimbusBolt.json value IT deploys.
- After it is built and proven: update E:\NimbusBolt\CLAUDE.md ("What the program does", the manifest and endpoint, the
  approved changes, the stick sizes) so the colleague can rebuild Bolt from it.

## 7. ServiceNow (laptop)

### Data
- u_intune_img_media: new u_type `offline_media` ("Offline Media"), new field `u_release`. u_version `<major>.<minor>`,
  u_name "Nimbus Offline 25H2 4.2". States reuse the table's choices: requested ("Sent to Nimbus Server"), building, waiting
  ("Waiting for Lab Proof" or "Waiting for Your OK"), current ("Given to Technicians"), available ("Replaced"), failed,
  retired ("Expired"; rows are never deleted).
- **offline_media rows are written by server code only**: an ACL script denies builders when u_type is offline_media, and
  mediaState refuses current unless the lab proof rule (section 2) holds or an admin gives a logged reason.
- u_intune_img_sequence: new boolean `u_offline` ("Offline Media"). Enforced on the server (the roleLimits business rule, not
  only the UI): it can be set only when `u_lab` is false, and changing `u_lab` clears it. Offline builds include only versions
  with `u_lab` false whose approver is not a service account (setting `nimbus.offline.service_accounts`, which lists the test
  machine's deploy account).
- Content Library: new boolean `u_offline_safe` ("Safe for Offline Media").
- u_intune_img_job: `u_offline_media` (reference) and the engine's offline event fields.
- Settings (rows plus seed/settings.json): `nimbus.offline.enabled` (false), `.days` (30), `.delta_max_mb` (500),
  `.minor_days` (7), `.auto_give` (false), `.build_window` (19:00 to 01:00 CT), `.download_kbps`, `.drivers` (false),
  `.drivers_max_gb` (8), `.expired_action` (online), `.windows_hold_hours` (48), `.service_accounts`, `.keep` (2),
  `.bolt_release` (25H2), state `nimbus.state.offline`. Changes to `.days`, `.expired_action` and `.enabled` are logged (who
  and when) and shown on the Status page.

### Code
- IntuneImagingServer: fingerprint per release, `buildOfflineMedia`, applyResult for `offlineMedia`.
- Scheduled job "Nimbus: Offline media check" (nightly) and the trigger rules in section 2.
- IntuneImagingAdmin: mediaList and mediaDownload accept `offline_media` (technicians see Current rows only); mediaState
  handles the release-scoped demotion and the lab gate.
- IntuneImagingProcessor and IntuneImagingMenu: the `offline` fields on hello, menu, code and Start; the code rules (D12).
- New REST: `POST job/offline` (job token), `POST bolt/offline` (tech code), `POST media/offline` (admin, build now).
- IntuneImagingContent autoMap: with D8, a new Windows build for a release with offline media is held until its offline ISO is
  given out, for at most `windows_hold_hours` (48); then it is approved anyway and an alert fires.
- The contract goes into docs/03-api-contract.md once HANDOFF agrees it.

### Media page, Offline Media tab
One card per release: name, state, built, good through, size, the sequences it covers, what changed since the last build, and
a download. Admin: **Build Offline Media Now**, **Give to Technicians**, **Give Out Without Lab Proof**, **Take Back**,
**Retire**, and the Offline Media switch per sequence (also on the sequence page). History: every build, its trigger, how long
it took, its proof job, how many jobs used it and where. A per-site row shows the newest build each site has used.

### Telling the techs who need to act
Notifications (the existing Nimbus notifications) go to the technicians who imaged with offline media at a site in the last 90
days: when a new build is given out ("Your stick is out of date from <date>. A newer stick is ready."), 5 days before the
good-through date when nothing newer exists, and once when a site falls back to online.

### Alerts (Status page and the Overview banner)
- An offline build failed, with the server's message.
- A build has waited more than 24 hours for its lab proof.
- A release with offline sequences has no good build, or its build expires within 5 days with nothing newer coming.
- D8 held a Windows build for 48 hours and released it anyway.
- The enrollment package expires before the current offline build's good-through date.
- A site used an expiring, stale, expired or replaced stick.
- Repeated PIN or code failures from boots reporting the same stick id.

### Insights
Jobs that used offline media per site and month, the share of bytes from the stick, time saved per job (bytes from the stick
divided by the site's median download speed from its online jobs in the last 30 days, minus the copy time), and Windows step
minutes offline versus online per site.

## 8. Who builds what, the contract, and the order of work

| Machine | Builds |
|---|---|
| Laptop (ServiceNow) | Fields, ACLs, settings, fingerprint, triggers, nightly job, request and result handling, `job/offline`, `bolt/offline`, hello and menu answers, the Media tab, notifications, alerts, Insights, the D8 hold, the Bolt mockup and brief |
| Test machine (TESTPC) | Server build lane, `build-offline-media`, the cache, the start screens' stick finder and texts, the engine stick copy (pieces into `.dl`, runspace arguments, WinPE-only bounds, cleanup, tests), the lab FAT32 USB disk, the unattended lab runner, the Bolt manifest for normal sticks |
| Colleague | Nimbus Bolt, from the updated brief |

**Contract to agree in HANDOFF (70) first**: the request and result shapes of `build-offline-media`; the stick layout and
`offline.json` format 1; `POST job/offline` and its answer; the hello, menu, code and Start fields; `plan.offline`; the
engine's offline event fields; the screen texts; the lab proof rule.

| Milestone | Who | Proven when |
|---|---|---|
| M0. Contract agreed; owner decides D3, D4, D5, D11, D12; dev enrollment package renewed | Both, owner | The contract block has the test machine's OK |
| M1. Server build lane | Test machine | A `driver-pack` and a `domain-join` request are answered within a minute while a `build-boot-media` runs; the server shows busy, not Offline; an update never starts mid-build |
| M2. Engine stick copy | Test machine | A `NIMTEST-*` VM with a hand-made FAT32 USB stick takes Windows and packages from it, the background driver and app downloads find it too, one changed item downloads, a damaged piece becomes a gap, the remove-stick screen comes before Windows apply |
| M3. ServiceNow side (alongside M1 and M2) | Laptop | REST tests with lab serials answer every state in section 3 (expiry tested with a short `days`); the ACL and lab rules refuse what they should; the Media tab passes a click-through at 1280 and 800 px |
| M4. First real offline ISO on dev | Both | Built from the approved "Windows 11 25H2 (Hybrid)" version beside live requests, full lab proof from the USB disk, given out by an admin |
| M5. Pilot at MEX (production) | Owner, laptop, techs | Needs D2 and the production move. A tech writes a stick from the Media page download; a device images with the Windows step in minutes instead of 101; Insights shows the time saved |
| M6. Auto publish | Both | M6a: the unattended lab runner. Then `auto_give` on, on dev; two automatic cycles pass (one minor, one Windows major) with no person; D8 and notifications work |
| M7. Bolt Offline Media | Laptop, then the colleague | Mockup approved and logged, brief and instructions updated, Bolt writes and checks a 16 GB and a 64 GB stick |
| M8. Drivers (D1) and Bolt Refresh This Stick | Both | A minor format change; then other remote sites |

## 9. Owner decisions and risks

Decisions (the first five marked "first build" block M0):
- **D3 (first build). An expired or replaced stick.** Recommended: it images online and says why. Alternative: it refuses.
- **D4 (first build). Private downloads.** Recommended: offline ISOs stay private; techs download them from the Media page, or
  in Bolt with their personal tech code. The alternative, a public link, risks redistribution and download costs.
- **D5 (first build). Which sequences.** Recommended: "Windows 11 25H2 (Hybrid)" and "Windows 11 25H2".
- **D11 (first build). Lab proof joins.** Recommended: the proof runs the real approved version on a lab VM without real joins
  (proves the stick, not the joins). Alternative: turn on real test joins, which creates real Entra and AD objects each month.
- **D12 (first build). Codes for offline sticks.** Recommended: offline sticks need a personal tech code, PIN, claim or
  assignment; no shared global code and no code-free menu.
- **D2 (before the first real stick). Licensing.** Is copying Windows Enterprise, the ConfigMgr client, Cisco Secure Client,
  Dell Command and driver packs to internal company sticks covered by our licenses? A check, not code.
- **D13 (before M4). ConfigMgr client on the stick.** Off until its install command is checked for internal names and until
  the lab shows ccmsetup actually uses the local copy.
- **D6. Signing.** Recommended: 2023 only (the "Most Devices" stick).
- **D8. Windows switch timing.** Recommended: hold a new Windows build's approval until its offline ISO is out, for at most 48
  hours, then approve anyway with an alert, so a stuck pipeline never holds back patches for online jobs.
- **D9. What the 30 days count from.** Recommended: from the day the Windows build was approved (the age of the updates),
  not the day the ISO was built.
- **D10. Grace period after a new Windows build.** Recommended: none, as you wrote ("cant be used if a newer version is
  released"); D8 and the notifications keep the gap short. Alternative: the old Windows still counts for a few days.
- **D1. Driver packs on the stick: decided no** (owner, 2026-12-01: too many models). Drivers download from the maker on every job, started early so they overlap the stick copy.
- **D7. Storage clean-up.** Keep the current and previous build per release; remove the files of retired builds after 60 days
  (rows stay). Needs your OK under the never-delete rule. Rough cost: storing about 30 GB is under a dollar a month; each
  download is about 7 GB, under a dollar of transfer, and every lab proof downloads it once more.

Risks:
- **The dev enrollment package expires today (2026-12-01).** Until renewed, dev jobs that enroll fail. It is part of M0.
- The worker loop runs builds inline today; M1 lands before any offline build.
- nimbus-srv01 upload speed and free disk are not measured (Q7).
- Windows moves monthly, so every remote site rewrites about monthly; notifications and the Status page name the sites behind.
- A lost stick holds no secrets, and cannot start a job without a personal code, PIN, claim or assignment (D12). A tampered
  stick could show a fake code screen; that is equally true of today's boot sticks, and repeated code failures per stick id
  raise an alert.
- Defender: nothing runs from the stick in Windows; copies happen in WinPE only, where there is no Defender, and are checked
  by hash exactly as downloads are.
- Bolt timing depends on the colleague; the Media page download works without it.

## Appendix: review points declined or changed, one line each

- Security 1 (D2 blocks M0): with downloads private, licensing must be answered before the first real stick (M5), not before code.
- Security 2 (who signs piece hashes): solved by dropping the stick signature; piece hashes are untrusted hints and Microsoft's pinned SHA-256 decides.
- Security 3 and 18 (separate manifest key, signed Bolt manifest): no stick signature in format 1 and offline downloads come from ServiceNow over HTTPS with a tech code, so no new key is needed; the normal-stick Bolt manifest stays as Bolt's brief has it.
- Security 8 (Take Back republishes the site): there is no published copy any more; links are made on request, so Take Back is immediate.
- Security 10 ("Check This Stick" button): the engine already checks every file it uses against the plan; a tampered boot.wim is the same risk as today's sticks and is covered by D12 and the per-stick alert.
- Security 16 (separate low-privilege identity): a separate child process trips Defender rules; the in-process runspace gets no join material, and a second service is left to the test machine as Q1.
- Device 6 (let the server compute SHA-256 for Windows): conflicts with Security 15; Windows rows need a SHA-256 pinned from Microsoft or the catalog, and other items match on whichever hash the plan pins.
- Device 19 (ConfigMgr package is 786 MB): it is 81 MB since content version 3 (HANDOFF (67)); the ccmsetup source point stands (D13).
- Device 22 (two stored copies): with private downloads there is no `$web` copy, so each build is stored once.
- Operations 1 (give out a minor automatically after 24 hours): that would skip the gate; instead an admin can give it out with a logged reason, and the previous build stays in use.
- Operations 2 (the full proof joins real systems): lab serials skip joins without NimbusJoinTest, so the real version can run to Ready safely (D11); the expired dev package is in M0.
- Operations 7 (grace period): the owner's words say a replaced stick "cant be used"; offered as D10 with no grace recommended.
