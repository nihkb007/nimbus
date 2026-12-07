# Nimbus

**Remote Windows imaging, run entirely from ServiceNow.** Built on [OSDCloud](https://www.osdcloud.com/), Microsoft Intune and Azure Blob Storage, with no SCCM, no MDT and no PXE server.

Organizations moving off Configuration Manager lose their imaging story. Nimbus replaces it with a ServiceNow app where techs build, approve and run task sequences, and a small signed boot image that pulls Windows and OEM drivers straight from the cloud at image time.

> Status: in active development and running in a lab. Not production-hardened for every environment yet. Issues and PRs are welcome.

## What it does

- **Task sequences in ServiceNow.** A visual step builder with versions, approval before production, variables at three levels (global, sequence, job), and conditions by model or site.
- **Four ways to start a job.** Each one is approved and recorded in ServiceNow:
  - a bench menu on the office network
  - the same menu after a personal tech PIN
  - a QR code or short code that a tech claims from a phone
  - a serial-number assignment
- **HTTPS boot from Azure.** A signed iPXE / wimboot chain loads the current boot image from Blob storage. Imaging can write a one-time boot entry so a managed device can be reimaged remotely.
- **Cloud content, nothing stored on-prem.** OSDCloud downloads the pinned Windows build and OEM driver packs (Lenovo, Dell) at image time. A connector reads Microsoft's catalog daily, and each build moves through New, Testing and Approved.
- **Entra-only or Hybrid join.** Entra jobs get a provisioning package for each job. Hybrid jobs get an offline domain-join blob, produced by a signed connector that reads ServiceNow-signed requests from Blob. The connector never talks to ServiceNow directly.
- **Secrets are never on the media.** BIOS passwords, the default local admin password (until Intune LAPS rotates it) and similar values are released to one job at a time from ServiceNow. The ISO holds no secrets.
- **Naming and sites.** Computer names follow site, then form factor, then serial. Sites come from the owner's location or a subnet table that admins keep in ServiceNow.
- **Observability.** Logs are uploaded to Blob at every phase boundary through a write-only SAS for each job, with secrets scrubbed. ServiceNow gets job pages, insights and dashboards, and the device shows a splash screen with "Needs attention" QR codes.

## Repository layout

| Folder | What |
|---|---|
| `servicenow/` | The scoped app: tables, ACLs, roles, Script Includes, the Scripted REST API, UI pages and build tools (`tools/nim_build_updateset.js`) |
| `boot/` | WinPE bootstrap, splash/menu UI and the boot image build |
| `engine/` | The imaging engine and step library that runs in WinPE and at first boot |
| `server/` | Nimbus Server, a Windows service that builds and publishes boot media and handles signed requests |
| `connector/`, `enroll/` | Publishing and enrollment helpers |
| `packages/` | Example post-image packages (BitLocker, VPN start-before-logon) |
| `lab/` | Hyper-V/VirtualBox lab runner, a mock ServiceNow and the PowerShell test suites |
| `docs/` | Architecture, API contract, boot menu, HTTPS boot, failure modes and other design notes |

## Getting started

1. Read `docs/02-architecture.md` and `docs/03-api-contract.md`.
2. Build the ServiceNow update set with `node servicenow/tools/nim_build_updateset.js` and import it into a **dev** instance.
3. Run the lab against the mock ServiceNow (`lab/mock-servicenow/server.js`) and the test suites in `lab/tests/`.
4. Create your **own** release-signing certificate with `server/New-NimbusReleaseCert.ps1`, then put its thumbprint in `server/NimbusServer.psm1` (`$script:ReleaseThumbprint`) and `server/Trust-NimbusRelease.ps1`. This repo ships a placeholder thumbprint on purpose (see Security).

All names in this repo (Contoso, `example.service-now.com`, `examplenimbus`, site codes, people) are placeholders.

## Security model

- Server updates install only if every file is Authenticode-signed by the release certificate pinned in your build. The private key never leaves the machine that builds releases and is never committed. Forking this repo does not let anyone push updates to an existing Nimbus Server.
- Nimbus Server only acts on requests that ServiceNow signs. It never accepts inbound connections from ServiceNow or devices.
- Devices authenticate with per-device or per-job secrets, never with ServiceNow credentials.

See `SECURITY.md` to report a vulnerability.

## License

MIT. See `LICENSE`.
