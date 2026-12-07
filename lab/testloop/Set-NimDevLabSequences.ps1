#Requires -Version 5.1
<#
.SYNOPSIS
    The lab task sequences on ServiceNow dev after the laptop's 19:30 list (B1, B2). Through the Nimbus REST API
    only (NimbusDev.psm1); lab sequences, so they are approved here:
      - "Lab Windows 11 25H2 (VM)" and "Lab Windows 10 22H2 (VM)", new versions: Partition with targetDisk fastest,
        allDisks true, otherDisks data; "Update drivers, BIOS and firmware" (oem-updates) and "Update Windows"
        (windows-update) before the ready check, turned off until an engine runs them (-WindowsUpdate turns the
        Windows one on, -OemUpdates the maker one).
      - "Lab Windows 11 Newest (VM)": the same steps with the release "W11" (Newest Windows 11), to prove it
        resolves to the newest approved Windows 11 build.
.EXAMPLE
    powershell -File lab\testloop\Set-NimDevLabSequences.ps1
    powershell -File lab\testloop\Set-NimDevLabSequences.ps1 -WindowsUpdate
#>
param([switch] $WindowsUpdate, [switch] $OemUpdates, [switch] $SkipNewest)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force

function Get-LabSteps([string] $Name) {
    $src = Get-NimDevSequence $Name
    if (-not $src) { throw "Dev has no '$Name' task sequence" }
    $vars = @{}
    foreach ($p in $src.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
    return @{ Steps = [System.Collections.Generic.List[object]]@($src.version.steps); Variables = $vars; Source = $src }
}

function Set-LabUpdates($Steps) {
    $part = $Steps | Where-Object { $_.type -eq 'partition' } | Select-Object -First 1
    if (-not $part) { throw 'No partition step' }
    $part.params = [pscustomobject]@{ targetDisk = 'fastest'; allDisks = $true; otherDisks = 'data' }
    $gateAt = -1
    for ($i = 0; $i -lt $Steps.Count; $i++) { if ($Steps[$i].type -eq 'gate') { $gateAt = $i; break } }
    if ($gateAt -lt 0) { throw 'No gate step' }
    $ids = @($Steps | ForEach-Object { [int](([string]$_.id) -replace '\D', '') })
    $next = ($ids | Measure-Object -Maximum).Maximum + 1
    $oem = $Steps | Where-Object { $_.type -eq 'oem-updates' } | Select-Object -First 1
    if (-not $oem) {
        $oem = [pscustomobject]@{ id = "s$next"; type = 'oem-updates'; name = 'Update drivers, BIOS and firmware'; phase = 'firstboot'; continueOnError = $false
            params = [pscustomobject]@{ bios = $true; maxRounds = 3; dell = @{ passwordSecret = 'bios-dell' }; lenovo = @{ passwordSecret = 'bios-lenovo' }; hp = @{ passwordSecret = 'bios-hp' } } }
        $Steps.Insert($gateAt, $oem); $gateAt++; $next++
    }
    $wu = $Steps | Where-Object { $_.type -eq 'windows-update' } | Select-Object -First 1
    if (-not $wu) {
        $wu = [pscustomobject]@{ id = "s$next"; type = 'windows-update'; name = 'Update Windows'; phase = 'firstboot'; continueOnError = $false
            params = [pscustomobject]@{ drivers = $true; maxRounds = 5; maxMinutes = 90 } }
        $Steps.Insert($gateAt, $wu)
    }
    $oem | Add-Member -NotePropertyName disabled -NotePropertyValue (-not $OemUpdates) -Force
    $wu | Add-Member -NotePropertyName disabled -NotePropertyValue (-not $WindowsUpdate) -Force
}

$out = @()
foreach ($s in @(@{ Name = 'Lab Windows 11 25H2 (VM)'; Release = '25H2' }, @{ Name = 'Lab Windows 10 22H2 (VM)'; Release = 'W10 22H2' })) {
    $l = Get-LabSteps $s.Name
    Set-LabUpdates $l.Steps
    $out += Set-NimDevSequence -Name $s.Name -Steps @($l.Steps) -Variables $l.Variables -Finish 'entra' -WindowsRelease $s.Release -Lab `
        -Description ([string]$l.Source.sequence.description) `
        -Notes "Partition: Windows on the fastest drive, every other drive cleaned as Data; maker updates $(if ($OemUpdates) { 'on' } else { 'off' }), Windows Update $(if ($WindowsUpdate) { 'on' } else { 'off' }). Test machine, laptop's 19:30 list B1."
}
if (-not $SkipNewest) {
    $l = Get-LabSteps 'Lab Windows 11 25H2 (VM)'
    $out += Set-NimDevSequence -Name 'Lab Windows 11 Newest (VM)' -Steps @($l.Steps) -Variables $l.Variables -Finish 'entra' -WindowsRelease 'W11' -Lab `
        -Description 'Newest Windows 11 for lab VMs: the Lab Windows 11 25H2 steps, with the release "Newest Windows 11", so it always takes the newest approved Windows 11 build. Built by the test machine.' `
        -Notes 'Copied from Lab Windows 11 25H2 (VM) with the release W11 (laptop 19:30 list B2).'
}
$out | Format-Table -AutoSize | Out-String | Write-Host
