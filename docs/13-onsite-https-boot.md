# Onsite imaging by HTTPS boot from Azure (design draft, test machine, 2026-10-09)

Nick, 2026-10-09: "I also want to build WinPE imaging, for onsite imaging without breaking winpe imaging for SCCM. I still
want it to download from blob though so i dont have to build 10 servers." Chosen: **HTTPS boot from Blob** (over a reimage
partition): no PXE server, no DHCP change, no server per site, SCCM's PXE untouched.

## What the firmware can do (researched 2026-10-09; to be proven on real models)

- **Dell** (commercial clients, "HTTPs Boot", BIOS Connect): the boot link comes from DHCP (Auto) or is typed into the BIOS
  (Manual, up to 255 characters, http or https). It loads an **.efi file only**, not an ISO, and trusts only the BIOS's
  built-in certificate authorities. Off by default; setting it needs a person at the device or BIOS tooling.
  Sources: [Dell HTTPs Boot guide](https://www.dell.com/support/manuals/en-us/bios-connect/https_ug/introduction-to-https-boot),
  [launch](https://www.dell.com/support/manuals/en-us/bios-connect/https_ug/launch-https-boot),
  [DSA-2021-106](https://www.dell.com/support/kbdoc/en-in/000188682/dsa-2021-106-dell-client-platform-security-update-for-multiple-vulnerabilities-in-the-supportassist-biosconnect-feature-and-https-boot-feature).
- **Lenovo** ThinkPads: no public client documentation found (server guide only:
  [LP1584](https://lenovopress.com/lp1584-using-https-boot-to-install-an-operating-system)). Needs a look at a real
  ThinkPad's BIOS (F1, Startup / Network).
- **The loader:** since the firmware only starts an .efi, the link points at a small loader that fetches WinPE and starts
  it from memory. The standard one is iPXE with wimboot: Secure Boot signed since iPXE 2.0.0 (March 2026) through a
  Microsoft-signed shim; wimboot is signed too ([iPXE Secure Boot](https://ipxe.org/secboot),
  [2.0.0 announcement](https://lists.ipxe.org/pipermail/ipxe-devel/2026-March/007656.html)). Open: whether the signed
  build includes HTTPS ([iPXE HTTPS](https://ipxe.org/crypto)); and the shim is signed by Microsoft's **third-party**
  UEFI CA, which some Secured-core laptops ship disabled (BIOS: "Allow Microsoft 3rd Party UEFI CA").

## Proposed design

1. **One public, fixed link per Secure Boot signing**, e.g. `https://<account>.blob.core.windows.net/nimbus-boot/2023/boot.efi`
   and `/2011/`: the signed loader, a small script, and the Current boot image's `boot.wim` beside it. The boot image holds no
   secrets, so a public, read-only container for it alone is acceptable (if the storage account allows it; otherwise a SAS
   link that never expires, or Azure Front Door). When a boot image is made Current ("Give to Technicians"), ServiceNow copies
   it to the fixed path, so links set in BIOS never change.
2. **Getting to it on a device:** F12 (one-time boot menu), "HTTPs Boot" / "UEFI HTTP". Imaging can set the link in the BIOS
   (Dell: the HTTPs Boot URL through the BIOS interface; Lenovo: to be found), so after one Nimbus imaging a device can always
   be reimaged onsite with no USB.
3. **Unchanged after the boot:** the Nimbus boot image starts exactly as from a stick (hello, menu or claim, engine from Azure).
4. **SCCM:** untouched. Its PXE keeps answering on the network; HTTPS boot never uses PXE or DHCP options.

## Needed before building

- **Nick:** one current Dell and one current ThinkPad for an hour, to check: is HTTPS boot there, link in BIOS or only DHCP,
  ISO or .efi, does it trust Azure Blob's certificate, is the third-party UEFI CA allowed.
- **Lab:** a VM firmware that does HTTP boot (QEMU with OVMF; VirtualBox and Hyper-V cannot) to prove the loader chain before
  the hardware test. Installing QEMU on the test machine needs Nick's OK.
- **Laptop:** whether the storage account allows a public container (or the alternative), and the copy on "Give to Technicians".

## Update 2026-10-29 (Nick's decisions 10-28 and 10-29, first lab proof)

**Decisions.** One Nimbus server only (nimbus-srv01), for every site worldwide. On the office network the F12 menu shows both: the
network's PXE entry stays SCCM's, and the UEFI HTTP entry is Nimbus. nimbus-srv01 answers only DHCP requests whose vendor class is
`HTTPClient` (UEFI HTTP boot), as one more IP helper address on each client subnet next to SCCM's; it never answers `PXEClient`,
so SCCM's PXE is untouched. Its answer is a proxy offer (no address; the normal DHCP server still gives the address) carrying
the boot link. Only these small DHCP packets cross the WAN to nimbus-srv01; the loader and the boot image come from Azure.
Nick, 2026-10-29 ("Will imaging put the https option in play for next time?"): yes, the BIOS settings step turns HTTPS boot on
and writes the Nimbus link into the BIOS during imaging (Dell: HTTPs Boot, Manual mode with the link; Lenovo: setting names to
be read on a real ThinkPad), with the per-job BIOS password, so any imaged device can be reimaged from F12 later, at any site
and off the office network, with no USB. Dell's F12 BIOS password prompt: UefiBootPathSecurity; whether HTTPs Boot counts as
PXE for AlwaysExceptInternalHddPxe must be tried on a Dell.

**Lab proof 1 (2026-10-29, TESTPC; Nick approved QEMU and iPXE):** QEMU for Windows 20260811 (qemu.weilnetz.de, the build
qemu.org links, SHA-512 checked, unpacked with 7-Zip, not installed) with its edk2 firmware, iPXE 2.0.0 (`ipxeboot.tar.gz`,
GitHub ipxe/ipxe v2.0.0, which also has the Secure Boot set `x86_64-sb/`: `shimx64.efi`, `ipxe-shim.efi`, `ipxe.efi`) and
wimboot 2.9.0. Chain: UEFI started iPXE from a disk, iPXE got an address by DHCP and fetched `wimboot`, `bootx64.efi`, `BCD`,
`boot.sdi` and the Nimbus 1.5.0 `boot.wim` (581 MB) over HTTP, wimboot started Windows Boot Manager, WinPE started, and the
Nimbus boot screen came up and reached ServiceNow (`docs/screens/2026-10-29/httpboot-lab-qemu-*.png`); ServiceNow then refused
the hello with 400 serial is required, because the VM had no serial (next run: a lab serial in SMBIOS). Notes: Windows
Hypervisor Platform stops Windows Boot Manager in QEMU (WHPX unexpected VP exit code 4), so the lab uses QEMU's software CPU;
the files came from the test machine over plain HTTP inside QEMU's private network (nothing answered DHCP on the home network).

**Safe design (Nick, 2026-10-29, after: "Our devices immediately isolate on alerts, we have to find a safe way"; the NIMTEST
lab VMs are onboarded to Defender too).** Nothing Nimbus does touches boot settings, the EFI partition or firmware variables
from a running Windows: no Intune push of boot entries, no permanent F12 entry on the disk, no BootNext set from Windows. Those
come back only if the security team signs off and tests them in a device group without automatic isolation. Instead:
1. **Everything boot-related happens in WinPE during imaging** (before Windows exists or is onboarded), where the BIOS step
   already sets BIOS settings the way the SCCM task sequence does today (Dell .cctk; Lenovo settings are also set by SCCM in
   the image, details from Nick 10-30).
2. **Wiped and then failed:** right after the partition step, the engine puts the signed loader (shim, iPXE, a Nimbus script)
   in the new EFI partition's fallback path (`\EFI\BOOT\BOOTX64.EFI`), so a restart or power cut between the wipe and Windows
   boots straight back into Nimbus from Azure, and the job resumes or waits for Retry. When Windows is applied, bcdboot
   overwrites that path with Windows' own boot manager, so the finished device keeps no non-Microsoft boot files.
3. **Next-time reimage:** the firmware's own HTTP boot. On an office network the device's UEFI HTTP entry gets the link from
   nimbus-srv01's `HTTPClient` answer; anywhere else from the link the BIOS step writes into the BIOS in WinPE (Dell HTTPs Boot,
   Manual mode; Lenovo setting names to be read). A blank disk falls back to network boot too. USB stays for dead disks.
4. **First Nimbus image of a device without USB:** at an office, F12, UEFI HTTP (HTTP boot must be on in the BIOS: one setting,
   pushed by the route that already sets BIOS settings, cleared with security once); or a technician at the device uses
   Windows' own Recovery, Advanced startup, Use a device, network entry (Windows' recovery feature used by a person).
5. **Remote images (Nick, 2026-10-29: "Images should require a tech on the phone. Imaging must be authorized"):** the user on a
   cable at F12, with a technician on the phone who authorizes the job in ServiceNow (claim or technician PIN). No SCCM
   launcher and no silent remote trigger.

Limits: a cable or dock (no Wi-Fi in most firmware network stacks); the Microsoft third-party UEFI CA allowed (the signed shim);
no BIOS password prompt on network boot (Dell UefiBootPathSecurity, to try on a Dell).

**Lab results 2026-10-29 night (tested as built):**
- **Past the hello:** the network-booted VM (QEMU, lab serial NIMTEST0016 in SMBIOS) reached ServiceNow, updated its boot agent
  to 0.9.7 by itself and showed the full device menu (22 sequences, claim code). Nothing images until a sequence is picked or
  the job is claimed.
- **HTTPS to Azure:** the signed-release iPXE 2.0.0 fetched a file from Azure Storage (`*.blob.core.windows.net`) over HTTPS and
  accepted its certificate. It checks public certificates through iPXE's own cross-signing service (`ca.ipxe.org`, with OCSP),
  so devices must reach that address at boot: add it to the network requirements (docs/07).
- **sanboot instead of wimboot (design change):** `sanboot` of the unmodified Nimbus ISO over HTTP (range reads, as Azure Blob
  serves them) booted it end to end (QEMU: SAN device 0x80, Microsoft's boot manager from the ISO, WinPE, Nimbus reached
  ServiceNow). So only the ISO the server already builds needs hosting, and the boot is the ISO's own, exactly like a USB stick.
- **Secure Boot (VirtualBox, Microsoft keys enrolled):** the firmware ran iPXE's Microsoft-signed shim, the shim ran the signed
  iPXE 2.0.0, and iPXE ran our script; wimboot then started Microsoft's boot manager, which stopped with 0xc0430001 (as far as
  known, Secure Boot rollback detected) while the same VM boots the ISO itself under Secure Boot fine. One more reason for
  sanboot, which boots the ISO's own boot manager.
- **Lab limits found:** VirtualBox gives no working network before Windows in this setup (its firmware's PXE and iPXE both
  time out on NAT; the signed iPXE hangs on its emulated Intel cards and has no PCnet driver), and Windows Hypervisor Platform
  stops Windows' boot manager in QEMU (VP exit code 4). So Secure Boot plus network needs QEMU with Microsoft's keys in its
  firmware, or a real laptop. On real hardware the loader should be `snponly` (it uses the firmware's own network driver,
  present on every PC that can network boot), which avoids iPXE's limited driver list.
- **Detail for the engine step:** `BOOTX64.EFI` (the shim) and Windows' `bootx64.efi` are the same name on FAT, which ignores
  case; keep Windows' boot manager out of `\EFI\BOOT` while the fallback loader is there (bcdboot puts it back at the end).

**Recovery loader built and proven (engine 0.13.70 to 0.13.72, server 0.1.88 to 0.1.91, 2026-10-30):** a task sequence turns it on
with `NimbusRecoveryLoader` = true and `NimbusBootLink` = the boot image's link (off everywhere else). Lab proof on QEMU with the
lab sequence "Lab Recovery Loader (QEMU)" (no join; `NimbusRequireWindows11Hardware` false because QEMU on Windows has no TPM):
the job wiped and partitioned a blank disk, the power was cut right after the partition step, and with no USB stick the
firmware booted the disk's fallback file (iPXE's Microsoft-signed shim), which started the signed iPXE and the loader script;
it got an address, sanbooted the Nimbus ISO, the boot image found the job on the disk ("The device restarted unexpectedly;
running the boot image phase again") and the same job (IMG0001157) carried on with its engine. It then applied Windows, and the disk, opened offline afterwards, had only `\EFI\BOOT\BOOTX64.EFI` left in the fallback folder: Windows' own boot manager (valid Microsoft signature), with no iPXE file anywhere on the EFI partition. Two defects found and fixed
on the way: the loader files were still in WinPE's write cache when the power went (IMG0001155: the EFI partition was empty),
so they are now written write-through and the volume flushed; and `snponly` hung before getting an address (QEMU's Intel card
and virtio on the firmware's own driver), so the loader uses the signed full `ipxe.efi` (its own drivers for common cards, the
firmware's for the rest), and its screen says which failure it hit with iPXE's error code. Also fixed: the server kit left
`engine\ipxe` out (0.1.88), now covered by a test.

**nimbus-srv01's HTTP boot answer built (server code, 2026-10-30, off by default):** settings `httpBoot` (`enabled` false, `link`,
`serverIp`, `port` 67). It answers a DHCP Discover only when the vendor class is `HTTPClient` and the architecture x64 (16), with
a proxy offer (no address; siaddr and server identifier = this server; option 60 HTTPClient; the link in option 67 and the file
field; option 97 echoed), through the relay (giaddr, port 67) or by broadcast on the same subnet; PXEClient (SCCM), other
architectures, Requests and replies never. Its own runspace beside the worker loop; if UDP 67 is already in use it stops with
that reason and takes nothing over. Server tests 84/84, one over real UDP; letting it answer PXE fails three. Ships with the next
server release; turning it on waits for the UDP 67 answer and the IP helper change. Which link it should hand out (the signed
loader, or the ISO itself where firmware takes an ISO) is a real-hardware question: the setting holds either.

**BIOS settings found (2026-10-30):** Dell Command | Configure has `--HTTPsBoot` (turn HTTPs Boot on or off; needs the BIOS admin
password, which jobs already fetch) and `--HTTPsBootMode` (AutoMode, the default: the link comes from DHCP; ManualMode: a typed
link). Dell does not let remote tools switch it to ManualMode ([Dell KB 000206252](https://www.dell.com/support/kbdoc/en-td/000206252/unable-to-switch-httpsbootmode-option-from-automode-to-manualmode-with-dell-command-configure),
[HTTPs Boot guide](https://www.dell.com/support/manuals/en-us/bios-connect/https_ug/dell-command-configure?guid=guid-48ee10c7-2251-4587-9ef2-167be0e0e5e7&lang=en-us)).
So on Dells imaging can turn HTTPs Boot on (a BIOS step setting, no code: `HTTPsBoot` = `Enabled`) but cannot write the link: a
Dell gets the link from nimbus-srv01's answer, so Dell HTTP boot works where the IP helpers reach nimbus-srv01 (the offices), and a
remote Dell needs USB or the recovery loader (which covers the wiped-and-failed case on any maker). Dell's HTTPs Boot also has CA
certificate upload pages: whether Azure Storage's chain is trusted out of the box is part of the Dell bench test. Lenovo: the
setting names still have to be read on a real ThinkPad (the read-only `Lenovo_BiosSetting` query), and Nick sends the SCCM
details.

**Next, in order (tested as each is built, Nick: "Lets test all this as we build"):** (1) the QEMU chain with a lab serial in
SMBIOS, past the hello; (2) the same chain from Azure over HTTPS (iPXE's HTTPS against the storage account's certificate);
(3) with Secure Boot on (Microsoft keys in the VM firmware, the signed shim and iPXE); (4) the engine's fallback loader after the
wipe, proven in VirtualBox with Secure Boot (power off after the wipe, boots back into Nimbus; no iPXE files left once Windows
is applied); (5) the firmware itself HTTP-booting the loader from a link (edk2's HTTP Boot with a typed link, then from a proxy
offer); (6) nimbus-srv01's `HTTPClient` answer (Nimbus Server, off by default; needs UDP 67 free on nimbus-srv01: is SCCM's PXE
responder or WDS on it?); (7) a real Lenovo and a real Dell for the BIOS side.
**Firmware HTTP boot entry: the link stored in the device without Dell's Manual mode (2026-10-30 evening).** Nick: "We need to figure
out http boot" (vPro remote recovery parked: "We can do vpro stuff later i dont think we have many"). Dell's tools cannot switch
HTTPs Boot to Manual mode, but UEFI itself (2.6 and later) has a standard boot entry whose device path is just a link (the short-form
URI device path): the firmware's HTTP boot gets an address by plain DHCP and loads that link, with no boot file option from the
network, so no IP helper, no proxy answer and no network team. Engine (not released yet, off by default): with `NimbusHttpBootEntry`
= true and `NimbusBootLink` set, the Windows step writes that entry in WinPE right after bcdboot (`Install-NimbusHttpBootEntry`),
named "Nimbus network boot", placed right after Windows Boot Manager in the boot order. Effects: a disk with no working Windows
(wiped, failed, blank) falls through to Nimbus by itself; with Windows working, F12 lists "Nimbus network boot" for a reimage with a
technician on the phone, who authorizes the job (claim or PIN) as today. No file on the disk, nothing from Windows or Intune; a
reimage reuses its own entry. **Lab proof (QEMU, edk2):** the entry written from the UEFI shell (same bytes as the engine writes:
active, description, Uri(http://10.0.2.2:8089/nimbus.iso), end), BootNext to it: the firmware started "HTTP Boot over IPv4", loaded
the 640 MB Nimbus ISO from the link into memory (`docs/screens/2026-10-30/firmware-uri-entry-download.png`), booted the ISO's own
Windows boot manager from it, and the Nimbus boot image reached ServiceNow and showed the device menu (claim code PFN-ARK,
`firmware-uri-entry-menu.png`). So the firmware alone boots the ISO: no iPXE, no shim, no Microsoft third-party CA needed where the
firmware takes an ISO. **To prove on real hardware (Monday):** (1) Dell and ThinkPad firmware accept and list an entry like this
(Windows' `bcdedit /enum firmware` on the laptop shows the entries read only, or F12); (2) whether they load an ISO or only .efi
(Dell's guide says .efi only; then the link is the signed shim and iPXE set); (3) HTTPS: which certificate authorities the firmware
trusts for the static website link (`*.web.core.windows.net`); (4) Dell `UefiBootPathSecurity=AlwaysExceptInternalHddPxe` (SCCM's
setting): whether network boot of this entry asks for the BIOS password; (5) Secure Boot on. Next in the lab: the engine itself
writing the entry from WinPE in a lab job (needs the engine release), then a wiped disk falling through to it.
**Lab proof 2 (2026-10-31, engine 0.13.77 in a real job, QEMU, lab sequence "Lab HTTP Boot Entry (QEMU)"):** the job partitioned and applied Windows; in WinPE, after bcdboot, the engine wrote `Boot0009`, right after Windows Boot Manager (`Boot0008`), boot order `0008,0009,0000,...` with every other entry kept. The power was cut there, and the same firmware then started with a **blank disk and no USB stick**: it passed over the Windows entry, took the Nimbus entry, loaded the ISO from the link (HEAD and GET at the lab ISO server) and the boot image came up and connected to ServiceNow, with no job on the disk (`docs/screens/2026-10-30/firmware-uri-entry-blank-disk.png`). So a wiped or failed device comes back to Nimbus by itself; nothing images without a technician. Not proven in the lab: the F12 list (the firmware menu) with Windows present, Secure Boot on, and HTTPS: real hardware answers those.

**Azure Boot, proof on the real site (2026-11-02; Nick's name for it: "Azure Boot").** Site: the static website on `examplenimbus` (`https://examplenimbus.z19.web.core.windows.net/`, `$web`), fed by Nimbus Server (`publish-boot-site`: Azure copies each signing's ISO to `boot/<signing>/nimbus-boot.iso`, content type application/vnd.efi-iso; sent by ServiceNow whenever a boot image becomes Current). Sequences use `NimbusBootLink` = `https://examplenimbus.z19.web.core.windows.net/boot/{signing}/nimbus-boot.iso`; the engine fills {signing} from the boot image that started the device. Range answers 206, plain http answers 400, so firmware must use HTTPS. The chain ends at DigiCert Global Root G2 (through Microsoft TLS RSA Root G2). QEMU's edk2, given only that root, booted the ISO from the real link over HTTPS to the Nimbus device menu (`docs/screens/2026-11-02/azure-boot-https-menu.png`). Still for real hardware: entry accepted and listed, ISO or .efi only, DigiCert Global Root G2 trusted by the firmware, Dell's UefiBootPathSecurity prompt, Secure Boot on (`Windows 11 25H2 (Azure Boot test)`).

**Azure Boot on a real ThinkPad (2026-11-02, Nick: "i cant have different rules per laptop").** A ThinkPad T580 listed the link-only entry but reloaded its menu at once: firmware HTTP boot cannot be the one rule. The entry now points at the signed loader in the Nimbus folder of the EFI partition (written in WinPE after bcdboot; these non-Microsoft files stay on the device, Nick's decision), and iPXE fetches the ISO over HTTPS, so it depends on no firmware network feature. Proof IMG0001168 (engine 0.13.81): F12 to the Nimbus screen in about 10 minutes with the USB stick out, through the office network. Devices must reach the site and ca.ipxe.org. A wiped or replaced disk needs USB, because the loader lives on the disk. Still to confirm: Secure Boot on, a newer ThinkPad (Allow Microsoft 3rd Party UEFI CA), the Dell. This replaces the firmware-entry design above.
