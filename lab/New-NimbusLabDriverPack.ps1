#Requires -Version 5.1
<#
.SYNOPSIS
    Makes the lab's driver pack (<LabDir>\drivers): one small, signed, INF-only package from this
    machine's driver store, zipped like an OEM pack. In a VirtualBox VM it matches no hardware, so
    adding it changes nothing; it proves the drivers step and the download during the Windows
    apply end to end. Lab only: real packs come from Lenovo and Dell, never stored by Nimbus.
.EXAMPLE
    powershell -File lab\New-NimbusLabDriverPack.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [string] $InfName = 'alderlakesystem.inf'
)
$ErrorActionPreference = 'Stop'
$source = Get-ChildItem "$env:SystemRoot\System32\DriverStore\FileRepository" -Directory -Filter "$InfName`_amd64_*" | Select-Object -First 1
if (-not $source) { throw "No $InfName package in this machine's driver store" }
$out = Join-Path $LabDir 'drivers'
$stage = Join-Path $out 'stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Join-Path $stage ([IO.Path]::GetFileNameWithoutExtension($InfName))) | Out-Null
Copy-Item (Join-Path $source.FullName '*') (Join-Path $stage ([IO.Path]::GetFileNameWithoutExtension($InfName)))
$zip = Join-Path $out 'lab-driverpack.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
Remove-Item $stage -Recurse -Force
@{ name = "Lab driver pack ($InfName)"; file = $zip; inf = $InfName; format = 'zip' } | ConvertTo-Json | Set-Content (Join-Path $out 'driverpack.json') -Encoding UTF8
Get-Item $zip | Select-Object Name, Length
