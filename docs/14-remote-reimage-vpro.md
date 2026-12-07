# Remote reimage with Intel vPro One Click Recovery (proposal, test machine, 2026-10-30)

**Parked (Nick, 2026-10-30: "We can do vpro stuff later i dont think we have many").** HTTP boot comes first (docs/13).

Not approved yet. Mockup of the flow: (design mockup, not public)

## The problem

Nick, 2026-10-30: "I just need a way to image the device without USB if we already imaged it with Nimbus previously";
"Network team is not going to help me"; "SCCM we can only image in certain locations we have a server. We have alot of sites
that cannot image"; "i dont just want any user to be able to reimage.. and it needs to be simple"; "alot of machines that might
not have windows, or maybe windows is jacked up"; "we are moving to dells and we arent going to type the link on thousands of
devices"; "scan open github repos and figure out a solution".

So the answer cannot depend on the office network, a local server, a link typed into each BIOS, or a working Windows. It has
to live in the device's firmware and reach Azure on its own. Dell's own tools cannot write the HTTPs Boot link
(docs/13-onsite-https-boot.md, Dell KB 000206252, "because of security considerations"), and that KB itself suggests Intel
AMT for reaching the BIOS remotely.

## What Intel vPro One Click Recovery is

Business Intel laptops sold as **vPro Enterprise** carry Intel AMT, a management controller that runs beside the main
processor and keeps working with Windows broken, the disk blank or the laptop switched off (as long as it has power and a
network). Once activated, AMT keeps an outbound TLS connection (CIRA) to a management server we host, from any network the
laptop is on, so no inbound ports, no VPN and no network team. **One Click Recovery (OCR)**, AMT 16 and newer, lets that
server tell the laptop: restart and boot this HTTPS link (a recovery ISO), or restart into WinRE, or into a local boot file.

## The open-source pieces (GitHub)

- **Intel Device Management Toolkit** (github.com/device-management-toolkit, Apache 2.0, Intel's own, active in Oct 2026).
  - **MPS** (Management Presence Server, v2.43.0): holds the CIRA connections and has a REST API.
    `POST /api/v1/amt/power/bootoptions/{guid}` with action **105** (reset to HTTPS boot; 106 power on to HTTPS boot) and
    `bootDetails: {url, enforceSecureBoot}`; 109/110 boot to WinRE; 107/108 a local boot file.
    `GET /api/v1/amt/features/{guid}` reports `ocr` and `httpsBootSupported`; `POST /api/v1/amt/certificates/{guid}` uploads
    the HTTPS server's root certificate, which AMT hands to the firmware for the boot.
  - **RPS** (Remote Provisioning Service, v2.x): activates AMT from a profile (mode, features, CIRA server) and keeps each
    device's random AMT password in its vault.
  - **rpc-go** (the client run on the device, v2.52.8 stable; `rpc_windows_x64.exe`, 11,019,776 bytes, SHA-256
    `fe99de5a961cc51e36e367d11e62eb13f81e00a5b6e6957c99d562b1f3c083a4`, cosign signatures published): talks to AMT through
    the Intel MEI driver; works without Intel's LMS service through its own transport (known issues on AMT 19+ without LMS,
    rpc-go issues 1163 and 1271, to watch on real hardware).
  - Docs: `docs/Tutorials/ocrTutorial.md` and `docs/Reference/Console/Features/ocr.md` in device-management-toolkit/docs.
- **MeshCentral** (Ylianst/MeshCentral, `amtmanager.js`) also implements OCR HTTPS boot and CIRA. It is a full remote
  control product (agents, desktop sharing), so more for the security team to review. Second choice.
- Products that drive the same OCR feature: Intel EMA (free, Windows server), Netop.

## How Nimbus would use it

1. **During imaging, in WinPE only** (Defender rule: nothing firmware-related from Windows). A new engine step on vPro Dells,
   off by default (sequence variable): load the Intel MEI driver from the model's Dell pack (already unpacked for the drivers
   step), run rpc-go to activate AMT in **Client Control Mode** with our CIRA profile, turn OCR on and KVM, SOL and IDE
   redirection off (Nimbus does not need remote control). The job records AMT's GUID, version and mode in ServiceNow.
   A device whose AMT is missing, disabled or older than 16 skips the step and says so.
2. **From then on** AMT keeps its connection to our MPS in Azure from wherever the laptop is: office, home, hotel.
3. **Reimage (mockup screens 1 to 4):**
   1. A Nimbus Technician opens the device in ServiceNow, Reimage remotely, picks the task sequence, enters the ticket and
      confirms the user is on the phone.
   2. ServiceNow creates the job (approved, the tech recorded) and asks MPS for a user consent code. AMT draws a 6-digit code
      on the laptop's screen, over whatever is there (broken Windows, a blank disk's error, the BIOS).
   3. The user reads the code to the tech, who enters it. ServiceNow sends action 105 with the Nimbus boot link.
   4. The laptop restarts and its firmware boots the Nimbus ISO from Azure over HTTPS (Secure Boot on; the ISO's boot manager
      is Microsoft-signed). The boot image finds the job waiting for its serial and runs it as any Nimbus job.

## Why it fits the rules

- **Authorized, never any user:** only a Nimbus Technician can ask, with a ticket, and in Client Control Mode AMT itself will
  not change the boot until the code shown on the laptop's own screen is entered, so a person must be at the device and
  talking to the tech. Every request and code entry is logged on the job.
- **Simple:** one button for the tech, one code for the user, no keys pressed at boot, no USB.
- **Defender:** nothing runs in Windows. Activation happens in WinPE before Windows exists; the reimage is a firmware restart.
- **No network team, no site servers:** outbound only, to Azure; the boot image comes from the same fixed Azure link.
- **Broken or missing Windows, wiped disk:** covered, AMT does not need the disk.

## Limits and unknowns (to prove on one real Dell)

- **Only vPro Enterprise with AMT 16+ (OCR) and BIOS support.** Dell sells the same model with "Intel vPro Enterprise" or with
  "Intel vPro Management Disabled" (AMT off for good): orders must say vPro Enterprise. Non-vPro models and Lenovos without
  vPro keep USB (and the WinRE idea, docs/13 discussion).
- **A cable or dock while it boots.** CIRA over Wi-Fi works once AMT has a Wi-Fi profile; whether the Dell BIOS's HTTPS boot
  can use Wi-Fi under OCR is a hardware test.
- **Dell's HTTP boot may load only .efi files** (docs/13). If so the link is the signed loader (shim + iPXE, proven on QEMU),
  which then boots the ISO; that needs the Microsoft third-party UEFI CA allowed.
- **Offices that block or inspect outbound TLS** may break CIRA. MPS can listen on 443; one office test answers it.
- **Consent code display** with Windows dead or the laptop at a BIOS screen: expected (AMT draws it), to confirm.
- **Admin Control Mode** (no code) needs a purchased AMT provisioning certificate (DigiCert, Entrust, GoDaddy) matching the
  network's DNS suffix. Not needed: the code is the authorization step Nick asked for.
- **Security team sign-off** for activating AMT fleet-wide: Client Control Mode, no remote control features, a random password
  per device in the vault, MPS and RPS behind TLS with their API reachable only by ServiceNow.

## Who builds what (once approved)

- **Test machine:** the engine step (rpc-go in WinPE, pinned SHA-256 like the iPXE files), MPS and RPS deployment for Azure
  (containers on one small Linux VM or Azure Container Apps; public name and TLS certificate), lab proofs.
- **Laptop (ServiceNow):** the Reimage remotely action and dialogs, the job created ahead of the boot, the outbound REST calls
  to MPS (credentials in ServiceNow's credential store), AMT fields on the device and job.
- **Nick:** which models and orders are vPro Enterprise; one vPro Dell for a day of proof; the security team's OK.

## Proof plan

1. Read only, no change: on the Dell imaged before, BIOS setup (F2) shows whether Intel AMT is present and enabled; or the
   engine reads it with `rpc amtinfo` in WinPE during its next imaging (AMT version, SKU, control mode).
2. Server side in the lab: MPS and RPS on the test machine, loopback only.
3. One real vPro Dell: activate in WinPE, see it connect from the office and from home, ask for the code, boot the Nimbus ISO
   with Secure Boot on, then repeat with Windows wiped.
