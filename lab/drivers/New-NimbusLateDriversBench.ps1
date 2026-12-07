<#
.SYNOPSIS
    Makes "Lab Lenovo Drivers Late (VM)" on ServiceNow dev: "Lab Lenovo Drivers (VM)" (every driver of the T14 Gen 5 pack) with
    NimbusDriversLate=true, so the drivers step adds only the early classes offline and the rest install at first boot in the
    background (Nick, 2026-10-23: yes to drivers during the Intune wait, bench test first).
#>
param([string] $From = 'Lab Lenovo Drivers (VM)', [string] $Name = 'Lab Lenovo Drivers Late (VM)')
$ErrorActionPreference = 'Stop'
Import-Module 'C:\Users\you\Documents\Nimbus\IntuneSync-Imaging\lab\testloop\NimbusDev.psm1' -Force
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$vars.NimbusDriversLate = 'true'
$gate = $cur.version.gate
$args2 = @{ Name = $Name; Steps = @($cur.version.steps); Variables = $vars; Lab = $true; Notes = 'Late drivers bench (test machine)'
    Description = "$From with NimbusDriversLate=true: early driver classes offline, the rest at first boot while the ready check runs." }
if ($gate) { $args2.Gate = $gate }
Set-NimDevSequence @args2
