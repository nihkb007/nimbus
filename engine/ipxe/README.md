# Signed iPXE loader (recovery loader, docs/13-onsite-https-boot.md)

From the iPXE 2.0.0 release (GitHub ipxe/ipxe, tag v2.0.0, `ipxeboot.tar.gz`, folder `x86_64-sb`), downloaded 2026-10-29 with
Nick's approval, unchanged:

- `shimx64.efi`: iPXE's shim, signed by Microsoft (third-party UEFI CA); it starts the iPXE image next to it.
- `ipxe.efi`: iPXE with its own drivers for common network cards and the firmware's own driver for the rest, signed for the shim. (snponly.efi, firmware driver only, hung in the lab on 2026-10-30, so it is not used.)

The engine checks both against the SHA-256 pinned in `NimbusSteps.psm1` (`$script:NimbusLoaderFiles`) before writing them to a
disk. iPXE is GPLv2 (source: https://github.com/ipxe/ipxe at v2.0.0); shim is BSD-licensed (https://github.com/rhboot/shim).

## wimboot (Azure Boot site, not written to devices)

`wimboot`: iPXE's wimboot 2.9.0, the Secure Boot signed build from ipxe.org, downloaded 2026-10-29, unchanged. It is not part of
the engine package and never goes on a device's disk: Nimbus Server (`Publish-NimbusBootSite`) checks it against the SHA-256 pinned
in `NimbusServer.psm1` (`$script:NimbusWimbootSha256`) and uploads it next to each ISO on the Azure Boot site, with that signing's boot manager (2011: the ISO's `EFI\Boot\bootx64.efi`; 2023: `bootmgfw_EX.efi` from its boot.wim) and the ISO's own
`BCD`, `boot.sdi` and `boot.wim`. The loader script tries these first and falls back to sanboot of the ISO when a
download fails (2026-11-09). wimboot is GPLv2 (source: https://github.com/ipxe/wimboot).
