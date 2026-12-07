# Wi-Fi imaging: assessment and plan (test machine, 2026-10-16)

Nick: "Can we enable Wi-Fi? Like an option to connect to WiFi if capable for imaging? How would it work IF the drivers
updated?" This is the assessment and the build plan. Nothing is built yet; it needs Nick's yes (the decisions at the end).

## Short answer

Yes, for Wi-Fi that uses a password (WPA2 or WPA3 Personal), an open network without a sign-in page, or a home network.
Not for the company's certificate Wi-Fi (802.1X): a device being imaged has no certificate until it has joined, so it
cannot sign in to that network. Offices that want Wi-Fi imaging need a password network for it (an imaging or guest SSID
without a sign-in page). Ethernet stays the default and the fastest.

## Why the stick cannot do Wi-Fi today

Our boot image is WinPE (from the ADK, through OSDCloud). WinPE has no wireless service at all, so no driver can help.
Windows' own recovery image (WinRE) is a WinPE with the wireless service added (Windows uses it for "Reset this PC" from
the cloud). OSDCloud's Wi-Fi option is exactly that: build from WinRE instead of WinPE (`New-OSDCloudTemplate -WinRE`),
add two Windows files the wireless stack needs (`dmcmnutils.dll`, `mdmregistration.dll`) and the Wi-Fi drivers.

## How it would work

1. **Boot.** The stick starts as today. If there is no wired network after about 20 seconds (or the tech presses W on
   any screen), the splash shows **Connect to Wi-Fi**: the networks in range with signal and security, pick one with the
   arrows, type its password (shown as dots), Enter. "Connecting", then the menu or the job as usual. Plugging in a cable
   at any time still wins.
2. **Imaging in the boot image** runs over Wi-Fi unchanged (download, drivers, joins staged). The splash's network chip
   says "Wi-Fi: <network name>", and the job timeline in ServiceNow says it imaged over Wi-Fi.
3. **Into Windows.** The model's driver pack, added before Windows starts (engine 0.13.27 and later), includes its Wi-Fi
   driver. The engine leaves the Wi-Fi profile for first boot on the Windows drive (readable by SYSTEM only), first boot
   adds it to Windows before it contacts ServiceNow or joins Entra, and deletes the file at once. Windows then connects by
   itself.
4. **At Ready** the profile is removed from Windows (the imaging network is not the user's), unless the task sequence
   says to keep it (`NimbusWiFiKeep` = true, for a device imaged at home that stays there).

**"What if the drivers update?"** Drivers now go in before Windows starts, and first boot only fills devices that came
up without one (engine 0.13.27), so the Wi-Fi adapter is not reinstalled mid-setup the way the Ethernet adapters were on
Monday. If an adapter does reset, Windows reconnects by itself from the saved profile, and the engine waits for the
network and tries again (the network retry on the list) instead of failing a step.

## Limits

- Password, open (no sign-in page) and home Wi-Fi only; not the company's certificate Wi-Fi, not hotel or guest pages that
  ask you to accept terms.
- Slower than Ethernet: Windows (4.8 GB) takes about 3 to 6 minutes at 15 to 25 MB/s on good Wi-Fi 6, longer on a busy or
  distant access point. Ethernet stays recommended at the bench.
- The Wi-Fi password is typed on the device. It is never sent to ServiceNow, never logged, and lives only in memory on the
  stick and in the one file first boot deletes.
- Lab VMs have no Wi-Fi, so it is tested on a real Lenovo and Dell (CLAUDE.md: physical devices for Wi-Fi).

## What changes, and the size

| Part | Change | Owner |
|---|---|---|
| Boot image | A Wi-Fi variant built from WinRE: WinRE taken from Microsoft's Windows 11 Enterprise download (version-matched, so Nimbus Server on Windows Server can build it; Server's own WinRE has no wireless), the same PowerShell and .NET parts, the two wireless files from the same download, and the Wi-Fi drivers: Intel's IT admin package (AX201, AX211, BE200: most of our ThinkPads and Latitudes), plus the Realtek, MediaTek and Qualcomm Wi-Fi drivers from Lenovo's and Dell's own downloads for the models that use them (Dell's WinPE pack has wired drivers only, checked) | test machine (build), Nick runs the first build |
| Size | boot.wim about 0.9 to 1 GB instead of 553 MB (this PC's WinRE alone is 878 MB); the stick loads it into memory at boot, about 10 to 20 seconds more on USB 3 | |
| Bootstrap and splash | Wi-Fi screen (list, password, connecting, errors), wireless service start, profile made with `netsh wlan`, network chip | test machine |
| Engine and first boot | Profile carried into Windows, added at first boot, removed at Ready unless kept | test machine |
| ServiceNow | "Wi-Fi variant" option on Build boot media (or one image for all, if Nick prefers); timeline line and Insights split by Ethernet and Wi-Fi | laptop |

Effort: about two sessions on this machine, one build by Nick (WinRE servicing needs the registry hive loading my
sessions cannot do), then one real-device test each for Lenovo and Dell.

## Decided (Nick, 2026-10-16 14:05 CT)

"We have wifi that doesnt use a cert at the office, and a guest network. I was just thinking it connected to ethernet, but
had an option to connect to Wi-Fi if ethernet was not detected as plugged in as a backup. I mean image cant start without
internet." So:
- **Ethernet first, Wi-Fi as the fallback.** The Wi-Fi screen appears only when no cable is detected (no wired link) after
  a short wait; a cable plugged in at any time still wins. Everything else in imaging is unchanged.
- **One stick for everyone** (the fallback is part of the normal boot image), subject to the boot time measured on a real
  device.
- **Office:** the office's password Wi-Fi (no certificate) works. The guest network works only if it has no sign-in or
  accept-the-terms page.
- **Profile at Ready:** removed by default (my recommendation; Nick did not say otherwise), kept with `NimbusWiFiKeep` = true.

## Decisions for Nick (original questions)

1. **One stick or two?** One image with Wi-Fi for everyone (bigger, about 20 s slower to boot) or a separate Wi-Fi stick
   (two downloads in ServiceNow). Recommendation: one image, once a real-device test shows the boot time.
2. **Keep the Wi-Fi profile after Ready?** Recommendation: remove it by default, keep it per task sequence.
3. **Office Wi-Fi.** Is there a password or guest SSID without a sign-in page at the offices, or is Wi-Fi imaging for
   home and remote devices only?
