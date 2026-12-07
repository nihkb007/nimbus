# Network requirements for imaging (2026-10-02, updated 2026-10-30)

For the network team: what a device being imaged must reach, so a firewall or proxy rule never
stops a job halfway. Failure catalog 1.10. Nimbus does not support proxies that need sign-in, and no
site inspects HTTPS (Nick, 2026-10-02), so no extra certificates are on the boot media.

## The imaging network (wired)
- DHCP and DNS. Wi-Fi does not work at this stage: Wi-Fi-only laptops use a USB-C Ethernet adapter
  (Realtek RTL8153/8156 and ASIX AX88179 adapters work out of the box; most docks use these).
- Outbound only. Nothing connects to the device.

## Endpoints, while imaging (boot image and first boot)
| What | Host | Port | Notes |
|---|---|---|---|
| ServiceNow (the imaging API) | `<instance>.service-now.com` | 443 | Every step reports here |
| Standby service (when built) | the Azure Function app's host | 443 | Only used when ServiceNow is down (`docs/05-servicenow-down.md`) |
| Engine, branding, logs | `<account>.blob.core.windows.net` | 443 | Engine files and branding (read), logs (write, per-job SAS) |
| Windows image | `dl.delivery.mp.microsoft.com` and its subdomains | **80** | Microsoft serves these only over HTTP; every file is checked against the hash ServiceNow pinned. About 5 GB per device |
| Clock repair | `www.msftconnecttest.com` | 80 | Only when the device clock is wrong (dead clock battery); a HEAD request for the time |
| Lenovo driver packs and BIOS tools | `download.lenovo.com` | 443 | 0.5 to 1.5 GB per device |
| Dell driver packs and Dell Command Configure | `downloads.dell.com`, `dl.dell.com` | 443 | |
| HP driver packs (if HP is added) | `ftp.hp.com`, `hpia.hpcloud.hp.com` | 443 | |
| Microsoft 365 Apps (sequences with the Office step) | `officecdn.microsoft.com` and its CDN hosts | 80, 443 | The Office Deployment Tool and the Office files, about 3 GB per device, at first boot |
| HTTPS network boot (when built) | `ca.ipxe.org` | 80, 443 | The network boot loader checks the storage certificate through this service (OCSP) before it downloads the boot image |
| HTTPS network boot (when built) | `<boot account>.<zone>.web.core.windows.net` | 443 | The boot files: the signed loader and the Nimbus boot image, read only, about 0.6 GB per boot |

Downloads resume after a drop (HTTP ranges), so a flaky link costs time, not the job.

## Network boot on office networks (when turned on)
F12, UEFI HTTP boot starts Nimbus with no USB stick. The device asks DHCP for a boot link; the normal DHCP server still
gives the address, and the Nimbus server (nimbus-srv01) answers only UEFI HTTP boot requests (vendor class `HTTPClient`) with
the link. It never answers PXE (`PXEClient`), so SCCM PXE is untouched. Asks for the network team, per client subnet where
network boot is wanted:
- Add nimbus-srv01 as one more DHCP relay (IP helper) target, the same way the SCCM PXE server is added today.
- Allow DHCP (UDP 67 and 68) between the relay and nimbus-srv01 across sites.
- If switches flag unknown DHCP servers (Meraki: Switch, DHCP servers and ARP), allow nimbus-srv01 there.
- Let devices reach the boot site and `ca.ipxe.org` above before Windows starts (no sign-in proxy, no HTTPS inspection).
Nothing is downloaded from nimbus-srv01 itself; only these small DHCP packets cross the WAN.

## After Windows is installed
Entra join and Intune enrollment use Microsoft's published endpoints (Microsoft 365 and Intune
network endpoint lists). Windows Update and Microsoft Store as for any managed device.

## Bandwidth
Per-device limits matter more than the site link: a 50 Mbps per-client limit (Headquarters, 2026-10-20) held the
Windows download to about 6 MB/s, 15 minutes instead of 3. Lift the limit for the download hosts above (traffic
shaping, Ignore network limit). Meraki labels the Windows download as Microsoft Windows Update Service.

About 5 GB of Windows plus 0.5 to 1.5 GB of drivers per device, all from the internet (Nimbus keeps
no image or driver copies). Imaging many devices at one site at once multiplies that; whether
ServiceNow staggers jobs per site is open (failure catalog 5.4).

## How a blocked endpoint shows up
- The device cannot reach the imaging service: the splash says "This device is on a network but
  can't reach the imaging service" (no job yet, nothing changed on the device).
- A blocked download: the step retries, then stops for IT with the host in the error; the job
  waits in Needs attention, and nothing is lost.
