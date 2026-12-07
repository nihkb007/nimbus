<#
.SYNOPSIS
    Makes "Lab Hybrid Join (VM)" on ServiceNow dev: the steps and variables of "Lab Live Test Mirror (VM)" with JoinMethod hybrid,
    so the Entra package step is skipped and the offline domain join step runs (Nick, 2026-10-23: "Test offline domain join with a
    vm"). The domain and OU come from Settings, Domain Join. A VM at home reaches no domain controller, so the ready check's
    secure channel row is given 2 minutes (domainMinutes) instead of 10; everything before it (the Active Directory check, the
    join file, Windows joining offline in its setup) runs as on a real device.
.EXAMPLE
    powershell -File lab\domain\New-NimbusHybridBench.ps1
#>
param(
    [string] $From = 'Lab Live Test Mirror (VM)',
    [string] $Name = 'Lab Hybrid Join (VM)',
    [int] $DomainMinutes = 2
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps | ForEach-Object {
    $s = $_
    if ($s.type -eq 'offline-domain-join') { $s.disabled = $false }
    if ($s.type -eq 'gate') {
        $p = [ordered]@{}; if ($s.params) { foreach ($q in $s.params.PSObject.Properties) { $p[$q.Name] = $q.Value } }
        $p.domainMinutes = $DomainMinutes
        $s.params = [pscustomobject]$p
    }
    $s
})
if (-not @($steps | Where-Object { $_.type -eq 'offline-domain-join' }).Count) { throw "$From has no offline-domain-join step" }
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$vars.JoinMethod = 'hybrid'
$vars.NimbusJoinTest = 'true'
Set-NimDevSequence -Name $Name -Steps $steps -Variables $vars -Finish hybrid -Lab -Notes 'Hybrid join bench (test machine)' `
    -Description "$From with JoinMethod hybrid: the offline domain join instead of the Entra package; the ready check's domain row waits $DomainMinutes minutes."
