# Start Before Logon for the first sign-in (remote hybrid devices)

A domain-joined laptop imaged away from the office needs a domain controller for its first user sign-in. CONTOSO's Cisco Secure
Client 5.1.18.314 connects only after sign-in, with Start Before Logon (SBL) off and its module not installed (laptop check,
2026-10-24). This package turns SBL on for that one sign-in, then a one-time task turns it off and removes the module once a
domain user has signed in with a domain controller reached (Windows then has the sign-in cached).

## Files
| File | What it does |
|---|---|
| `Install-SblFirstLogon.ps1` | Installs the SBL module, sets `UseStartBeforeLogon` to true in the CONTOSO profile (backup kept), registers the task "Nimbus first sign-in cleanup", writes `C:\ProgramData\Nimbus\sbl-first-logon.installed`. Success is exit **3010** (SBL shows after a restart; Nimbus restarts at the end of first boot). |
| `Invoke-SblFirstLogonCleanup.ps1` | The task (SYSTEM, at every sign-in): after a domain user signs in with a domain controller reached, sets the line back to false, uninstalls the module, removes itself. |
| `Uninstall-SblFirstLogon.ps1` | Intune's uninstall: the same cleanup, at once. |
| `SblFirstLogon.Common.ps1` | Shared functions (profile edit, finding the installed Secure Client and module). |
| `cisco-secure-client-win-5.1.18.314-sbl-predeploy-k9.msi` | **Not in the repo.** Cisco's Start Before Login module, the same version as Secure Client. |
| `cisco-secure-client-win-5.1.18.314-core-vpn-predeploy-k9.msi` | **Not in the repo.** Secure Client itself (from `Intune Package Management\CiscoSecureClient\`). A freshly imaged device does not have it yet (Intune deploys it after enrollment), so the install puts it on first when it is missing; a device that has it keeps its own. |
| `SecureClient-Full.xml` | **Not in the repo.** CONTOSO's profile (same folder on the share); placed only when the device has none. |

Exit codes of the install: 3010 done; 10 Secure Client (AnyConnect VPN) not installed and no core msi in the package; 11 its version (or the packaged core's) differs from the module's;
12 no `*sbl-predeploy*.msi` in the package; 13 the CONTOSO profile is missing; 14 the profile could not be changed; anything else is
msiexec's own code. Logs: `C:\ProgramData\Nimbus\SblFirstLogon\` (install.log, cleanup.log, the msiexec logs).

## Making the .intunewin
Put the four `.ps1` files, both Cisco msis and `SecureClient-Full.xml` in one folder (for example `C:\Packages\sbl-first-logon`), then:
```
IntuneWinAppUtil.exe -c "C:\Packages\sbl-first-logon" -s Install-SblFirstLogon.ps1 -o "C:\Packages\out" -q
```
Upload `C:\Packages\out\Install-SblFirstLogon.intunewin` to the Content Library (kind "Intune app (.intunewin)").

## The Nimbus step (Install an Intune app)
- **Command:** `powershell.exe -ExecutionPolicy Bypass -NoProfile -File Install-SblFirstLogon.ps1`
- **Check:** file `C:\ProgramData\Nimbus\sbl-first-logon.installed`
- **Time limit:** 10 minutes
- **Condition:** away from the office only: `NimbusOffice` equals `false` (the laptop's built-in variable, when live)
- **Where:** in the Hybrid sequence, at first boot before the ready check

For Intune itself (if ever deployed there): install command as above, uninstall
`powershell.exe -ExecutionPolicy Bypass -NoProfile -File Uninstall-SblFirstLogon.ps1`, detection: the same file, and return
code 3010 as a soft reboot.

## Before rollout
The network team sets nothing in the headend for this (the package changes the local profile), but should confirm the
pre-logon VPN sign-in works with CONTOSO's sign-in method (SAML in Cisco's embedded browser) on one laptop first. The headend's
profile, which has SBL off, replaces the local one at the first VPN connection; the cleanup task still removes the module.
