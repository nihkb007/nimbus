#Requires -Version 5.1
<#
.SYNOPSIS
    Downloads a boot image the way a technician gets it: ServiceNow dev hands out a read link for one
    hour (POST /v1/media/{id}/download), the ISO comes from Azure, and its SHA-256 must match what
    Nimbus Server reported when it built it. Prints the ISO's path.
.EXAMPLE
    powershell -File lab\Get-NimDevBootImage.ps1 -Version 1.3.0 -Signing 2023
#>
param(
    [Parameter(Mandatory)] [string] $Version,
    [ValidateSet('2023', '2011')] [string] $Signing = '2023',
    [string] $OutDir = 'C:\Users\you\Documents\Nimbus\Build\boot-dev',
    [switch] $Force
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Import-Module (Join-Path $PSScriptRoot 'testloop\NimbusDev.psm1') -Force
$row = @((Invoke-NimDev GET 'media').rows) | Where-Object { $_.type -eq 'boot_image' -and $_.version -eq $Version } | Select-Object -First 1
if (-not $row) { throw "Dev has no boot image $Version" }
$want = (@($row.media) | Where-Object { $_.signing -eq $Signing } | Select-Object -First 1).sha256
if (-not $want) { throw "Boot image $Version has no $Signing stick" }
$iso = Join-Path (Join-Path $OutDir $Version) "Nimbus-Boot-$Version-$Signing.iso"
# Already here and still the build's bytes: no second 600 MB download (-Force downloads again).
if (-not $Force -and (Test-Path $iso) -and (Get-FileHash $iso -Algorithm SHA256).Hash -eq $want.ToUpperInvariant()) {
    Write-Host "$(Split-Path $iso -Leaf) is already here and its SHA-256 matches the build"
    return $iso
}
$link = Invoke-NimDev POST "media/$($row.id)/download" @{ signing = $Signing }
$url = @($link.url, $link.link, $link.downloadUrl) | Where-Object { $_ } | Select-Object -First 1
if (-not $url) { throw "ServiceNow gave no download link: $($link | ConvertTo-Json -Compress)" }
$dir = Join-Path $OutDir $Version
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$iso = Join-Path $dir "Nimbus-Boot-$Version-$Signing.iso"
$started = Get-Date
Invoke-WebRequest -Uri $url -OutFile $iso -UseBasicParsing -TimeoutSec 3600
$got = (Get-FileHash $iso -Algorithm SHA256).Hash.ToLowerInvariant()
if ($got -ne $want.ToLowerInvariant()) { throw "The download's SHA-256 ($got) is not the one Nimbus Server built ($want)" }
Write-Host ("Downloaded {0} ({1:N0} MB in {2:N0} s), SHA-256 matches the build" -f (Split-Path $iso -Leaf), ((Get-Item $iso).Length / 1MB), ((Get-Date) - $started).TotalSeconds)
$iso
