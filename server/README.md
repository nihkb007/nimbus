# Nimbus Server

Nimbus Server runs on nimbus-srv01. It builds the Nimbus boot media (a 2023 and a 2011 Secure Boot
stick per build), uploads it with the Nimbus engine to Azure, and works only on requests that
ServiceNow signs and leaves in the `nimbus-requests` Blob container. It never connects to
ServiceNow, and ServiceNow never connects to it. One program is Setup, the console, the Windows
service and the uninstaller.

## The kit

`NimbusServer-<version>.zip` holds:

| File | What |
|---|---|
| `NimbusServerSetup-<version>.exe` | Setup, the console and the service in one program (.NET Framework 4.8, part of Windows Server) |
| `app\` | Its PowerShell scripts. Setup uses these files when they sit beside it, so they can be signed without rebuilding |
| `Trust-Nimbus.cmd` | Run once per server before Setup (Run as administrator): Windows then trusts the Nimbus release certificate |
| `Sign-NimbusServerKit.ps1` | Optional: signs the program and every script with the company certificate instead |
| `README.md` | This file |

The unsigned kit is in the repo at `server/kit/`. Build it again with
`powershell -File server\Build-NimbusServer.ps1` (needs the .NET SDK 8 or later; the kit lands in
`<root>\Build\server`).

## 1. Trust the Nimbus release certificate (once per server)

Every file in the kit is signed with the Nimbus release certificate (valid until 2056, code signing
only; its private key never leaves the machine that builds releases). Windows does not know it at
first, so Setup shows an unknown publisher. Once per server, before Setup:

1. Unzip `NimbusServer-<version>.zip`.
2. Right-click `Trust-Nimbus.cmd`, **Run as administrator**. It checks the certificate is exactly the
   pinned one (thumbprint `0000000000000000000000000000000000000000`) and can only sign code, adds it to
   this computer's Trusted Root Certification Authorities and Trusted Publishers, unblocks the kit's
   files and confirms Setup's signature.
3. Setup, the console and every automatic update then show **Nimbus** as a verified publisher. For many
   servers, Group Policy can add the same certificate (`app\server\release\nimbus-release.cer`) instead.
   To undo: `certlm.msc`, remove "Nimbus Release Signing" from both stores.

## Optional: sign it with the company certificate (on the domain computer that holds it)

Not needed with step 1. Signing with the company certificate replaces the Nimbus signatures, so a kit
signed this way installs by hand only, never as an automatic update.

The code-signing certificate stays on its own computer (`E:\Sign`); the kit goes to it, never the
other way.

1. Unzip `NimbusServer-<version>.zip`, for example to `E:\NimbusServer-Install\`.
2. In Windows PowerShell 5.1, from the unzipped folder:
   - Certificate in your Windows certificate store:
     `.\Sign-NimbusServerKit.ps1 -KitDir . -Thumbprint <thumbprint>`
     (run it with only `-KitDir .` first to list the code-signing certificates it can see).
   - Certificate as a .pfx file (ours has no password):
     `.\Sign-NimbusServerKit.ps1 -KitDir . -PfxFile E:\Sign\<file>.pfx`
     (for a .pfx with a password, add `-PfxPasswordFile <file holding it>`; it is never shown).
   - If a proxy blocks the timestamp server, add `-NoTimestamp`; the kit must then be signed again
     after the certificate is renewed.
3. It signs the program and every script, reads every signature back, and writes
   `NimbusServer-<version>-signed.zip` beside the folder. Install from that.

Signed scripts matter when nimbus-srv01 only runs signed scripts (AppLocker, WDAC or an AllSigned
policy): the Requirements page names an AllSigned policy, and an unsigned kit stops there.

## 2. Before installing: what you need

- **nimbus-srv01:** Windows Server 2016 or later with Desktop Experience, signed in as a local
  administrator, about 25 GB free for the workspace, and HTTPS out to `go.microsoft.com`,
  `download.microsoft.com`, the PowerShell Gallery, Dell and Intel downloads, and the storage account.
- **From ServiceNow (Imaging > Settings):**
  - The two SAS links for Nimbus Server: boot media (read and write) and requests (read, write and
    list). They are shown once: paste them straight into Setup, never into a file, an email or a chat.
  - ServiceNow's public signing certificate (`.cer`, made by `servicenow/tools/nim_signing.js`;
    the laptop puts it in `E:\NimbusServer-Install`). Only the public certificate: Setup refuses a
    file that holds a private key.
- **The service account:** Local System, or a domain account (for example the account that creates
  hybrid join files today) that is a local administrator on nimbus-srv01, because building boot
  images uses DISM. A group managed service account (ending in `$`) needs no password.

## 3. Install

Run `NimbusServerSetup-<version>.exe` from the signed kit folder as an administrator.

1. **Welcome:** pick the install folder (default `C:\Program Files\Nimbus Server`) and the
   workspace for builds (default `D:\NimbusData`).
2. **Requirements:** every row green or amber. Setup installs the matching Windows ADK and WinPE
   add-on pair and the pinned OSD module when they are missing. Red rows say what to fix.
3. **Connections:** choose **SAS URLs**, paste both links, pick ServiceNow's certificate, and select
   **Test**. It checks what each link allows and when it expires, writes a test file and this
   server's status, and checks the signature of any request already waiting.
4. **Boot media:** Secure Boot sticks (2023 and 2011 is the default), wired drivers, how many builds
   to keep locally.
5. **Service:** run as Local System or the service account. Starts automatically after every
   restart; Windows restarts it within a minute if it ever stops.
6. **Install**, then **Open Nimbus Server** for the console.

The service then reports to ServiceNow (Imaging > Boot media shows the server) and builds whatever
ServiceNow asks for: choose **Build boot media** there for the first boot image.

## Updates

Nimbus Server updates itself from the releases on GitHub (tags `server-v<version>`). Every release is
signed with the Nimbus release certificate (valid until 2056; its private key never leaves the
machine that builds releases). A server installs an update only when the release manifest is
signed by that certificate, every file matches the manifest, nothing else is in the kit, every
program and script carries that same signature, and the version is newer. Anything else is refused
and reported.

- **Automatic at Night** (the default): between 1 and 5 AM, never during a build.
- **Notify Only:** the console and ServiceNow show the new version; nothing installs by itself.
- **Update Now:** in the console (Settings, Updates), or from ServiceNow (a signed `update-server`
  request). Installs straight away.
- The update keeps the previous version, starts the new one and waits for it to report in. If it
  does not, the previous version goes back by itself and a diagnostics report is written.
- Setup asks for a GitHub token that can only read this repository (fine-grained, Contents: read).
  Choose No expiration if GitHub offers it; the console warns before one that does expire.
- **A Prod server follows promoted releases only** (tags `prod-server-v<version>`, made from the very
  kit the dev server ran, with `server\Promote-NimbusServer.ps1`). See Prod and dev servers below.

## Prod and dev servers (0.1.163)

One server works for Prod's ServiceNow and one for dev's, on the same Azure storage account (each
with its own requests container). Set the role once on each, in Windows PowerShell as an
administrator (the service restarts):

    Import-Module "$((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer').InstallLocation)\app\server\NimbusServer.psm1"
    Set-NimbusServerRole -Role dev -ServiceNow <dev instance name>
    Set-NimbusServerRole -Role prod -ServiceNow <Prod instance name>

Pin both servers to their own instance, so a clone (Prod to test, Prod to dev, dev to test) can
drive neither. Pin only once that instance's requests name it (ServiceNow's `instance` field);
until then use `Set-NimbusServerRole -Role dev` alone, or every request is refused.

- **dev:** never builds or publishes a prod boot image and never touches the Azure Boot site's files
  that devices boot (once Prod owns them); with `-ServiceNow` it runs only requests that name that
  instance; installs every release.
- **prod:** builds and publishes prod boot images only; with `-ServiceNow` it runs only requests that
  name that instance (a clone of Prod keeps the signing key, not the instance name); installs
  promoted releases only.
- **The Azure Boot site** (the link in devices' firmware never changes): the first prod boot image
  made Current takes the files devices boot and marks the site as Prod's. Until then, dev's Current
  boot image goes there as before; after it, any other environment goes to `boot/<environment>/`.
- **Rollback** (for example right after the cutover), on either server as administrator, after the
  Import-Module line above: `Restore-NimbusBootSite -Version 1.9.0 -Environment dev` puts that boot
  image back on the files devices boot and makes it their owner. The next prod boot image made
  Current takes them back.

## Running it

- **Console:** Start menu, Nimbus Server. Service health, the requests container, SAS link expiry
  (amber two weeks before), boot images with their approval state, requests, logs.
- **New SAS links or a new ServiceNow certificate:** run Setup again; it keeps everything you leave
  empty.
- **Update:** automatic (above); running a newer Setup by hand also works and keeps the settings.
- **Change settings:** Settings, Change Settings in the console reopens Setup; it keeps everything
  you leave empty.
- **Logs:** `<workspace>\Logs` (Setup, worker and service logs; no secrets).
- **Uninstall:** Settings, Apps, Installed apps, Nimbus Server. Keeps the workspace unless asked;
  boot images in Azure and their records in ServiceNow always stay.
