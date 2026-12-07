#Requires -Version 5.1
<#
.SYNOPSIS
    Picks real OEM driver packs for lab VMs that pretend to be a Lenovo or Dell model (VirtualBox DMI
    values), from the OSD module's copy of the OEM catalogs: URL on the OEM's site and the SHA-256
    the OEM publishes. Writes <LabDir>\drivers\oem-packs.json; the mock then gives a VM whose
    manufacturer and model match the real pack, which it downloads from the OEM during the Windows
    apply, exactly as a real device will. Nothing is downloaded here and no driver is stored.
    In production the nimbus-srv01 connector reads the OEM catalogs the same way.
.EXAMPLE
    powershell -File lab\New-NimbusLabOemPacks.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [string] $Product = '21MC',
    [string] $OsMatch = 'Win11'
)
$ErrorActionPreference = 'Stop'
Import-Module OSD
$pack = Get-OSDCloudDriverPacks | Where-Object { $_.Product -contains $Product -and $_.Name -match $OsMatch } | Sort-Object ReleaseDate -Descending | Select-Object -First 1
if (-not $pack) { throw "No $OsMatch driver pack for product $Product in the OSD catalog" }
if ($pack.HashMD5 -notmatch '^[0-9a-fA-F]{64}$') { throw "The catalog has no SHA-256 for $($pack.Name)" }   # Lenovo's 'HashMD5' field holds a SHA-256
$entry = [ordered]@{
    manufacturer = $pack.Manufacturer; products = @($pack.Product); name = $pack.Name; url = $pack.Url; sha256 = $pack.HashMD5.ToLowerInvariant()
    format = 'exe'
    # Lenovo's packs are Inno Setup extractors: silent, into {dir}. They do not run in WinPE
    # (they hang there), so they are staged and extracted in Windows, as OSDCloud also does.
    extractArgs = '/VERYSILENT /SUPPRESSMSGBOXES /DIR="{dir}" /EXTRACT="YES"'
    extractIn = 'windows'
}
$out = Join-Path $LabDir 'drivers'
New-Item -ItemType Directory -Force -Path $out | Out-Null
ConvertTo-Json @($entry) -Depth 4 | Set-Content (Join-Path $out 'oem-packs.json') -Encoding UTF8
$entry
