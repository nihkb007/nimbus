# Nimbus lab (test machine)

Everything runs on the test machine against a local mock of the ServiceNow API, so the device side
can be built and proven before ServiceNow has the tables and endpoints. Lab output lives outside the
repo in `<root>\Build`. All scripts are Windows PowerShell 5.1 (`powershell.exe`), like WinPE.

## Pieces
| Path | What it does |
|---|---|
| `docs/03-api-contract.md` | The device API. ServiceNow (laptop) and everything here follow it |
| `lab/mock-servicenow/server.js` | Node mock of that API over HTTPS, with fake secrets. Loopback only, never deploy |
| `lab/New-NimbusLabCert.ps1` | Lab-only TLS certificate for the mock. Never added to any trust store on this machine |
| `boot/bootstrap/` | `Start-Nimbus.ps1`, `Start-Nimbus.vbs` and `winpeshl.ini`, baked into the boot image (no console window) |
| `boot/splash/` | The WPF splash (`Show-NimbusSplash.ps1`) and its QR encoder |
| `boot/config/` | `lab.json` (mock at 10.0.2.2, trusts the lab certificate) and the production example |
| `boot/build/Build-NimbusBootImage.ps1` | OSDCloud template to boot.wim and ISO, with a manifest of hashes |
| `engine/` | The engine the boot image downloads per job (`engine.json` lists its files) |
| `lab/Invoke-NimbusSimulation.ps1` | Runs bootstrap and engine on this machine against the mock and checks the timeline |
| `lab/Invoke-NimbusLabRun.ps1` | Boots an ISO in a NIMTEST VM and follows the job end to end |
| `lab/testloop/NimbusLab.psm1` | Mock helpers, timeline checks, and the VM functions (the hypervisor seam) |
| `connector/NimbusPublish.psm1` | nimbus-srv01 package: publishes the engine and boot media to Blob with a SAS |
| `lab/tests/` | Engine checks (no disk touched), splash checks and publishing checks (Azurite) |
| `lab/tools/Invoke-SplashFlow.ps1` | Plays a compressed job into the splash and records frames, to check that nothing snaps |
| `lab/tools/New-FrameSheet.ps1` | Tiles recorded frames into a numbered contact sheet (optionally cropped, e.g. the ring) |
| `lab/New-NimbusLabBranding.ps1` | Makes the lab lock screen and wallpaper; the mock then adds the branding step |
| `lab/New-NimbusLabDriverPack.ps1` | Makes a lab driver pack from one small signed INF-only package on this machine (matches no VM hardware) |
| `lab/scripts/Test-NimbusLabImage.ps1` | Run by the lab sequence's run-script step at first boot: checks that the registry, apps, driver, time zone and variables really landed |

## One-time setup
```
powershell -File lab\New-NimbusLabCert.ps1 -OutDir <root>\Build\lab\certs
```
Then create the VM from Windows PowerShell:
`Import-Module lab\testloop\NimbusLab.psm1; New-NimLabVM -Name NIMTEST-01 -BaseDir <root>\Build\lab\vms -SerialNumber NIMTEST0001`

## Runs
- Engine checks (seconds, touches no disk): `powershell -File lab\tests\Test-NimbusEngine.ps1 -LabDir <root>\Build\lab`
  Every destructive step must start with the WinPE guard (checked by reading the code first, so a
  step that lost its guard is never called) and must refuse to run here; plus disk and image
  choice, names, unattend, diskpart and the hash-checked HTTPS download.
- Publishing checks against Azurite (local Azure Storage emulator, HTTPS with the lab certificate):
  `powershell -File lab\tests\Test-NimbusPublish.ps1 -LabDir <root>\Build\lab -ToolsDir <root>\Build\tools\azurite`
  Engine and boot media upload in 8 MB blocks through a write SAS; a device with a read-only SAS
  verifies them exactly as the bootstrap does; overwriting a published engine version, uploading
  with a read SAS, a tampered file and an ISO changed after its build are all caught. Azurite and
  the Azure Storage SDK live in `<root>\Build\tools\azurite` (`npm install azurite@3 @azure/storage-blob@12`).
- Splash checks: `powershell -File lab\tests\Test-NimbusSplash.ps1 -LabDir <root>\Build\lab -ToolsDir <root>\Build\tools\azurite`
  (needs `npm install qrcode@1 jsqr@1 pngjs@7` in the tools folder). Splash preview in a window:
  `powershell -STA -File boot\splash\Show-NimbusSplash.ps1 -Demo` (Esc closes); render one screen:
  `-RenderTo x.png -Sample claim|assigned|progress|attention|ready [-Width 1024 -Height 768]`.
  The last check plays a compressed job (`lab\tools\Invoke-SplashFlow.ps1`, about a minute) and fails
  on any viewer error. To look at a transition frame by frame:
  `powershell -File lab\tools\New-FrameSheet.ps1 -FrameDir <out> -First 150 -Last 165 -Columns 8 -Crop 0.3,0.18,0.4,0.55`.
  The viewer notes its own errors in `<state file>.viewer.log` (also in VMs: `X:\Nimbus\splash.json.viewer.log`).
- Lab branding, once: `powershell -File lab\New-NimbusLabBranding.ps1 -LabDir <root>\Build\lab`. With
  `<root>\Build\lab\branding` present the mock's imaging sequence sets the lock screen and wallpaper.
- Lab driver pack, once: `powershell -File lab\New-NimbusLabDriverPack.ps1 -LabDir <root>\Build\lab`.
- ServiceNow's global variables for the lab: `<root>\Build\lab\variables.json`, for example
  `{ "NimbusCompanyName": "Contoso Lab", "NimbusSupportText": "Questions? Call the Service Desk." }`.
  The mock sends them with every hello and merges them into each plan (global, then the lab
  sequence's, then the job's). The imaging sequence uses variables in its params, a condition
  (BIOS only on Lenovo and Dell, so skipped in VMs), offline registry, app removal and the lab
  check script, which fails the job if anything did not land.
- Lab Windows for imaging runs, once: `powershell -File lab\Initialize-NimbusLabWindows.ps1 -LabDir <root>\Build\lab -Download`
  writes `windows.json` and caches the ESD (SHA-1 checked) so VMs stream it from the mock.
- Simulation (seconds, no VM), both walk-up paths:
  `powershell -File lab\Invoke-NimbusSimulation.ps1 -LabDir <root>\Build\lab`
  Assigned: the serial is assigned, the bootstrap counts down and runs. Claim: the bootstrap shows
  a code; the script checks that polling the code without the device's claim token is rejected,
  then claims it like a tech.
- Build a lab boot image (elevated Windows PowerShell, see the note below):
  `powershell -File boot\build\Build-NimbusBootImage.ps1 -Version 0.1.0 -ConfigFile boot\config\lab.json -TrustCertFile <root>\Build\lab\certs\nimbus-lab.cer -OutDir <root>\Build\boot`
- VM runs:
  `powershell -File lab\Invoke-NimbusLabRun.ps1 -LabDir <root>\Build\lab -IsoPath <root>\Build\boot\Nimbus-Boot-0.1.0-lab-2023.iso -Path Claim`
  and `-Path Assigned -CancelFirst` (presses Esc in the countdown, expects the job cancelled and a
  claim code, then claims it). Add `-Sequence imaging` for the Entra skeleton: wipe the VM disk,
  apply Windows, restart (the runner ejects the ISO), first boot, ready gate, then the ready watch
  reports the sign-in screen. Other switches: `-Visible` (VirtualBox window; on claim runs it waits
  30 s and scans the QR from the VM screen), `-LeaveRunning`, `-VMName NIMTEST-02 -Serial
  NIMTEST0002` (second VM, runs in parallel), `-StepsFile` (custom steps). Negative test for the
  ready watch: `-StepsFile lab\sequences\imaging-oobe-on.json -JobTimeoutMinutes 12` must end
  with "Windows setup did not finish".

Both runners start the mock if it is not already up and exit non-zero on any failure. The timeline
check fails on missing or out-of-order events, a step that never finished, percent going backwards,
or any secret value in events or uploaded logs (proven against injected faults, 2026-10-01).

## Test machine facts (2026-10-01)
- **Windows 11 Home, so VirtualBox 7.2, not Hyper-V.** VirtualBox runs on the Windows hypervisor
  here (NEM) and its UEFI firmware hangs on a second CPU, so NIMTEST VMs get one CPU. The VM's
  Secure Boot db holds both the 2011 and the 2023 Microsoft CAs.
- **Boot images must be built from Nick's own elevated Windows PowerShell.** Inside Claude sessions
  on this machine, loading any registry hive fails ("The filename or extension is too long", DISM
  error 87), so OSDCloud cannot add PowerShell and .NET to WinPE. Mounting and plain file edits work.
- **The ADK here is not stock.** ADK 10.1.28000.1 with WinPE add-on 10.1.26100.2454 (Microsoft
  supports matching versions only), and its WinPE media was modified on 2026-03-14 (bootx64.efi
  replaced with a 2023-signed one). The build script picks and verifies boot files itself.
- **WinPE serial ports:** WinPE starts the ACPI COM port but never names it COM1. The bootstrap sets
  `PortName` and restarts the device, after which the serial console works (proven in NIMTEST-01).
- Proven in NIMTEST-01: 2023-signed WinPE boots under Secure Boot, the VM reaches the mock at
  10.0.2.2:8787, and serial output reaches `<root>\Build\lab\vms\NIMTEST-01\serial.log`.
- **Applying a Windows image into a deep folder leaves files nobody can delete** (TrustedInstaller
  owns them and the paths pass 260 characters). Apply test images to a short path such as
  `C:\NimApply`; to clean up, move the folder to a short path first, then `takeown /R` and `icacls`.
- **PowerShell gotchas met here:** variable names ignore case (`$friendly` overwrote a `$Friendly`
  table); `-like` treats `[...]` as a character class (use `-notmatch` for brackets); `[long]90` as a
  command argument is a string unless wrapped in parentheses; a typed `[string]` parameter stays a
  string when reassigned.
- **WinPE cannot run Expand-Archive** (its Microsoft.PowerShell.Archive module lacks the en-US
  resource file) and has no tar.exe; .NET's zip classes work. The engine unzips with
  `Expand-NimbusZip` (proven in NIMTEST-01 with `lab\sequences\winpe-zip-probe.json`).
- **Microsoft's ESD hosts have no valid HTTPS.** `dl.delivery.mp.microsoft.com` and the
  `*.tlu.dl.delivery.mp.microsoft.com` hosts present a `fallback.tls.fastly.net` certificate.
  Decided: the engine takes HTTP from those hosts only, and only with the pinned hash. Lab runs
  still use the cache (same hash, over HTTPS from the mock) to save bandwidth.
