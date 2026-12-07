#Requires -Version 5.1
<#
.SYNOPSIS
    Lab probe, run by a run-script step in the boot image: can WinPE unzip a driver pack with the
    engine's Expand-NimbusZip, and which ways are there (.NET zip, tar.exe, the Archive module)?
    Exits 1 when the engine's unzip fails. Lab only.
#>
param([Parameter(Mandatory)] [string] $ZipUrl)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $env:NIMBUS_ENGINE 'NimbusSteps.psm1')
try { Add-Type -AssemblyName System.IO.Compression.FileSystem; '.NET zip classes: yes' } catch { ".NET zip classes: no ($($_.Exception.Message))" }
"tar.exe: $(Test-Path (Join-Path $env:SystemRoot 'System32\tar.exe'))"
try { Import-Module Microsoft.PowerShell.Archive -ErrorAction Stop; 'Archive module: yes' } catch { "Archive module: no ($($_.Exception.Message))" }
$zip = Join-Path $env:TEMP 'nimbus-probe.zip'
Invoke-WebRequest -Uri $ZipUrl -OutFile $zip -UseBasicParsing
$dest = Join-Path $env:TEMP 'nimbus-probe'
try {
    $how = Expand-NimbusZip $zip $dest
    "LAB CHECK PASS: unzipped with $how, $(@(Get-ChildItem $dest -Recurse -File).Count) file(s)"
    exit 0
}
catch { "LAB CHECK FAIL: $($_.Exception.Message)"; exit 1 }
