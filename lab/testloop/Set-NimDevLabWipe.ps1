#Requires -Version 5.1
<#
.SYNOPSIS
    "Lab Wipe and Retire (VM)" on ServiceNow dev (laptop's 19:30 list, B3): collect facts, wipe every internal drive
    (secure-erase: purge where the drive can, else one pass of zeros as Clear, markers checked), then power off. A lab
    sequence, approved here; for lab VMs only (NIMTEST*). Through the Nimbus REST API only (NimbusDev.psm1).
.EXAMPLE
    powershell -File lab\testloop\Set-NimDevLabWipe.ps1
#>
param([int] $VerifySamples = 4096)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force
$steps = @(
    [pscustomobject]@{ id = 's1'; type = 'facts'; name = 'Collect device facts'; phase = 'winpe'; params = [pscustomobject]@{}; continueOnError = $false },
    [pscustomobject]@{ id = 's2'; type = 'secure-erase'; name = 'Wipe every internal drive'; phase = 'winpe'; continueOnError = $false
        params = [pscustomobject]@{ method = 'purge'; fallback = 'overwrite'; verifySamples = $VerifySamples } },
    [pscustomobject]@{ id = 's3'; type = 'power-off'; name = 'Turn off'; phase = 'winpe'; continueOnError = $false; params = [pscustomobject]@{ countdownSeconds = 30 } }
)
$r = Set-NimDevSequence -Name 'Lab Wipe and Retire (VM)' -Steps $steps -Lab -WindowsRelease 'W11' `
    -Description 'Wipes every internal drive of a lab VM (NIST SP 800-88: purge where the drive can, else Clear), checks it with markers, records the certificate and turns the VM off. Built by the test machine.' `
    -Notes 'Lab wipe for NIMTEST VMs (laptop 19:30 list, B3).'
$r | Format-Table -AutoSize | Out-String | Write-Host
