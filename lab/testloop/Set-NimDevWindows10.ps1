#Requires -Version 5.1
<#
.SYNOPSIS
    The Windows 10 22H2 task sequences on ServiceNow dev (Nick, 2026-10-09: "Build a Windows 10 22h2 task
    sequence too"). Through the Nimbus REST API only (NimbusDev.psm1):
      - "Windows 10 22H2" (real devices): the default draft's 19 steps, the same as Windows 11 25H2, with the
        consumer apps Windows 10 has and Windows 11 does not added to the removal list. Submitted; Nick
        approves it.
      - "Lab Windows 10 22H2 (VM)": the same steps and variables with JoinMethod none, so a VM skips the
        Entra join. A lab sequence, approved here so lab runs need nobody.
    Both use the Windows release "W10 22H2" (the laptop's name for it: Windows 11 had a 22H2 too).
.EXAMPLE
    powershell -File lab\testloop\Set-NimDevWindows10.ps1
#>
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force

$name = 'Windows 10 22H2'
$src = Get-NimDevSequence $name
if (-not $src) { throw "Dev has no '$name' task sequence to start from" }
$steps = @($src.version.steps)
if ($steps.Count -lt 19) { throw "'$name' has $($steps.Count) steps; expected the 19 of the standard build" }
$vars = @{}
foreach ($p in $src.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }

# Windows 10's own consumer apps, on top of the list Windows 11 uses. A package that is not in the image
# is skipped, so the shared names cost nothing.
$apps = $steps | Where-Object { $_.type -eq 'appx-remove' } | Select-Object -First 1
if (-not $apps) { throw "'$name' has no appx-remove step" }
$win10 = 'Microsoft.SkypeApp', 'Microsoft.MixedReality.Portal', 'Microsoft.Microsoft3DViewer', 'Microsoft.Messaging',
    'Microsoft.OneConnect', 'Microsoft.Wallet', 'Microsoft.XboxApp'
$apps.params.packages = @(@($apps.params.packages) + $win10 | Select-Object -Unique)

$common = @{ Steps = $steps; Finish = 'entra'; WindowsRelease = 'W10 22H2' }
$std = Set-NimDevSequence @common -Name $name -Variables $vars `
    -Description 'Only for devices that must stay on Windows 10 (extended security updates). Windows 10 Enterprise 22H2, drivers and BIOS, Entra join and Intune enrollment, ready at sign-in. Same steps as Windows 11 25H2.' `
    -Notes 'Reviewed by the test machine: the standard steps, with the consumer apps Windows 10 has (Skype, Mixed Reality Portal, 3D Viewer, Messaging, Mobile Plans, Wallet, the old Xbox app) added to the removal list. For Nick to approve.'
$labVars = @{}; foreach ($k in $vars.Keys) { $labVars[$k] = $vars[$k] }; $labVars.JoinMethod = 'none'
$lab = Set-NimDevSequence @common -Name 'Lab Windows 10 22H2 (VM)' -Variables $labVars -Lab `
    -Description 'The Windows 10 22H2 sequence for lab VMs: the same steps and variables, with JoinMethod none so a VM skips the Entra join. Built by the test machine.' `
    -Notes 'Copied from Windows 10 22H2 with JoinMethod none, for lab VMs (NIMTEST*).'
$std, $lab | Format-Table -AutoSize | Out-String | Write-Host
