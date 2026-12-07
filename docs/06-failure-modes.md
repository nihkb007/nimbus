# Imaging failure modes (catalog, 2026-10-02)

Nick: "Think of every scenario for imaging issues ahead of time and resolve it." Every way a job
can go wrong that we can foresee, what Nimbus does today, and what is left. Add to it whenever a
new one turns up; every fix gets a lab proof that fails without it.

Status: **Proven** (lab run or test that fails without it), **Built** (not yet proven on
hardware), **Gap** (fix planned, in the order below), **Decide** (Nick), **ServiceNow** (laptop).

The rule behind most of these: **check everything before the disk is wiped.** A job that is going
to fail should fail while the device still has its old Windows.

## 1. Starting: boot, network, finding the service
| # | Scenario | Today | Status |
|---|---|---|---|
| 1.1 | No network or no DHCP in WinPE | Waits 3 min, splash says so, retries every minute | Proven |
| 1.2 | Wi-Fi only device | Walk-up: USB-C Ethernet adapter (decided 2026-10-02: no Wi-Fi in WinPE; it needs a WinRE image, per-model drivers and a Wi-Fi password typed or on media, and 802.1X cannot work). Remote: pre-stage the image and drivers from Windows over Wi-Fi so the boot image needs no network | Adapters: Proven (Realtek RTL8153/8156 and ASIX AX88179 drivers are in-box in the boot image). Gap: pre-staged remote reimage |
| 1.3 | Network adapter with no driver in WinPE | No network. Checked 2026-10-02: Intel Ethernet (I219/I225/I226, built into most business Dell and Lenovo devices) is **missing** from the boot image | Built 2026-10-02: Intel Ethernet 30.5 and Dell WinPE 11 A10 network drivers are in the boot image (boot/config/winpe-drivers.json, hash-pinned) and loaded with drvload only for a device without a driver (matching proven both ways in the engine suite); the splash says which: no adapter (plug in a USB-C adapter), no address (check the cable), or no service. Needs a real Dell or Lenovo with an Intel NIC |
| 1.4 | Disk behind Intel VMD (Dell "RAID On") | "No disk". Checked: only the old RST drivers (iastorav, iastorv) are in-box; the VMD driver (iaStorVD) is **missing** | Built with 1.3 (iaStorVD and iaStorVD21 from the Dell pack). Needs a Dell with VMD on |
| 1.5 | Device clock far off (dead RTC battery) | HTTPS fails: certificates look not yet valid | Built: a clock before the boot image's build date is set from Microsoft's connectivity check (plain HTTP Date), only within two years after the build. Seen in the VM: 10 years back, still reached hello over HTTPS |
| 1.6 | ServiceNow down before the job | Moves to the standby after 2 min | Proven (VM) |
| 1.7 | ServiceNow shows a hibernation or maintenance page | Counted as down | Proven |
| 1.8 | ServiceNow refuses (4xx) | Shows the error, does not move | Proven |
| 1.9 | Network inspects TLS (firewall replaces certificates) | HTTPS fails | Decided 2026-10-02: no site inspects HTTPS (Nick). Production media trust no extra roots |
| 1.10 | Firewall blocks Microsoft or OEM download hosts | Download fails | Built: `docs/07-network-requirements.md` for the network team (every host, port and why); the device says which network problem it is; downloads resume |
| 1.11 | Secure Boot device without the Windows UEFI CA 2023 | Media does not boot | Decided 2026-10-03 (Claude, at Nick's request): every build makes both. The 2023 stick is the main one (Microsoft's 2011 boot-manager CA expires this month, new boot fixes are 2023-only, and every device that revokes the 2011 boot managers already has the 2023 CA). The 2011 stick is for devices whose firmware has not received the 2023 CA. A Secure Boot device always boots one of the two. Hello reports which one booted (`bootSigning`) so ServiceNow can list devices that need a firmware or Windows update. Nimbus Server builds and uploads both |
| 1.12 | Device in legacy BIOS (CSM) mode | Would wipe, then not boot | Built (preflight, below) |
| 1.13 | Junk or duplicate serial (replaced board: "Default string", "To be filled by O.E.M.") | Could match another device's assignment | Built: hello sends serialQuality junk; the mock never hands an assignment over by it (contract check, lab mode). ServiceNow: the same rule |
| 1.15 | ServiceNow throttles (429, contract draft 3) | Waits Retry-After, never a failover or a refusal; the outbox keeps throttled events | Proven (20 s of 429 at hello; the previous bootstrap stopped) |
| 1.14 | Boot image too old for the engine or plan | Unknown failure | Built (device and mock): hello answers 426 boot_image_outdated below ServiceNow's minimum; the device says "This USB stick is out of date. Ask IT for the current one" (proven both ways in simulation). ServiceNow: the minimum setting and the 426 |

## 2. Before the wipe (preflight)
| # | Scenario | Today | Status |
|---|---|---|---|
| 2.1 | Plan missing something (Windows URL or hash, driver pack for a model that needs one) | Fails mid-job, after the wipe for some | Built: the engine puts a preflight step before the first wipe in every sequence ("Nothing was erased" and the reasons); every rule tested |
| 2.2 | A task sequence variable is invalid (time zone, language, name) | Fails late or Windows setup fails | Built (preflight: Windows' 141 time zone IDs, language tag, keyboard, name rule) |
| 2.3 | Unknown Windows release | Refused when the job is created | Proven |
| 2.4 | No disk, disk too small, two internal disks | Refused, with the disk list | Proven |
| 2.5 | Laptop on battery and low | Shown only | Built (preflight: below NimbusMinBatteryPercent, default 30, waits up to 30 min for the charger) |
| 2.7 | Hardware below Windows 11's minimums (under 4 GB memory, no TPM or TPM 1.2) | Would image a device Windows 11 does not support | Built (preflight; NimbusRequireWindows11Hardware=false to allow older hardware); tested |
| 2.8 | The disk is failing (reports Warning or Unhealthy) | Would be wiped and imaged, then fail later | Built: preflight stops ("replace it before imaging"); tested; the check runs in WinPE in the VM |
| 2.9 | Secure Boot off where compliance needs it | Imaged, then not compliant | Built: preflight stops when the sequence sets NimbusRequireSecureBoot (default off; Nick decides per fleet) |
| 2.6 | BIOS password unknown or wrong | BIOS step fails, IT notified | Built (needs hardware) |

## 3. Boot image phase
| # | Scenario | Today | Status |
|---|---|---|---|
| 3.1 | Windows download drops mid-way | Step fails, IT retries from the start | Proven (engine suite): resumes with an HTTP range, keeping the running hash; starts over where ranges are not served; 6 attempts; 4xx final. The previous code failed the same drop |
| 3.2 | Download corrupt (hash mismatch) | Refused, file deleted, step fails | Proven, plus one automatic fresh retry from scratch |
| 3.3 | Microsoft withdraws the build (404) | Fails | ServiceNow: connector marks the build gone. Built: every failed download says what happened in words, with the host (no longer at its address, refused, not found on the network, cannot connect), tested |
| 3.4 | OEM driver pack host down | Fails, IT can skip drivers | Built |
| 3.5 | Driver extractor hangs | Killed after a time limit, logs uploaded | Proven |
| 3.6 | Power lost during the boot image phase | Next boot: a new claim code; the job looks stuck | Proven (VM, 2026-10-02): power cut while downloading Windows; the boot image found its job on the disk (stage winpe, written at partitioning, flushed to disk) and ran the phase again with that job's token, never a hello (contract draft 3 stops a job on a second hello); Ready, timeline passed |
| 3.7 | ServiceNow down mid-job | Job goes on; events wait and are sent later | Proven (VM, across the restart) |
| 3.8 | ServiceNow down when the job needs it (plan, password) | Waits up to 10 min (`NimbusServiceWaitMinutes`), then IT | Proven (simulation, 100 s outage at a password; the previous bootstrap stopped) |

## 4. Restart into Windows and first boot
| # | Scenario | Today | Status |
|---|---|---|---|
| 4.1 | USB stick left in; the device boots it again | New claim code; a tech could start a second job and wipe again | Built: one-time UEFI boot (BootNext) to Windows before every restart; a boot image that finds a job staged for first boot restarts into Windows without a hello. Proven (VM): power cut right after staging and the boot order forced to the ISO; the boot image found the staged job, restarted into Windows, Windows came up, Ready, one redirect only (Windows also first in the lasting boot order). Staging flushes the disk before it marks the job staged |
| 4.2 | Restart needed during first boot (drivers) | Resumes at the next step | Proven (VM) |
| 4.3 | Power lost during first boot | Resumes (same mechanism) | Proven (VM): power cut during a first-boot step; Windows booted (first in the boot order, ISO still in), first boot ran that step again and finished; Ready, timeline passed |
| 4.8 | Power lost between a password's release and its use (local admin, BIOS) | The retry gets 410 (released once per job); the job stops for IT | ServiceNow: let a technician's retry release that password again (a fresh release a person asked for) |
| 4.4 | Device sleeps during first boot (laptop, lid, power plan) | Nothing prevents it | Built: a "Nimbus setup" power plan (no sleep, hibernation, screen off or lid action) during first boot, the original plan back at Ready. Proven (VM): plan active with sleep and lid at 0 during setup; the original plan active again at Ready |
| 4.5 | Screen goes black during the Lenovo driver install | Seen in the VM, cause unknown | Gap: check on a real Lenovo |
| 4.6 | Windows setup (OOBE) never finishes | Ready watch reports a failure after 120 min | Proven |
| 4.7 | Entra join fails (provisioning package) | Not checked | Gap: the ready check verifies the join before Ready |

## 5. Wrong device, wrong data, people
| # | Scenario | Today | Status |
|---|---|---|---|
| 5.1 | Remote reimage of the wrong device (serial typo) | | ServiceNow: confirm with the device's owner and name |
| 5.2 | User data on the device | | ServiceNow: warning before reimage; USMT later |
| 5.3 | Stale Entra or Intune device with the same name | | ServiceNow: clean up before the job |
| 5.4 | Many devices at one site at once (5 GB each over the WAN) | | Decide: ServiceNow staggers starts per site |
| 5.5 | Two techs claim the same code | | ServiceNow: the first claim wins |
| 5.6 | Job token expires during a long outage | Events refused (4xx), dropped | ServiceNow: token lives as long as the job |

## Build order (device side, test machine)
1. 4.1 and 3.6: a device never starts over by accident (one-time boot to Windows; hello resumes or redirects).
2. 1.3 and 1.4: Intel Ethernet and Intel VMD drivers in the boot image, and a splash that says which network problem it is.
3. 2.1, 2.2, 2.5, 1.12: preflight before the wipe.
4. 3.1 and 3.2: resumable, self-retrying downloads.
5. 4.4: no sleep during setup.
6. 1.5: clock fix before HTTPS.
7. 1.13: junk serials.
8. 1.10: network requirements list.
