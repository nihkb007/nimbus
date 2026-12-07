<#
.SYNOPSIS
    Makes "Windows 11 25H2 (Hybrid)" on ServiceNow dev from the approved "Windows 11 25H2": the same steps and variables with
    JoinMethod hybrid (the offline domain join instead of the Entra package) and the domain join step turned on. Submitted for
    Nick's approval (a sequence for real devices), never approved here.
#>
param([string] $From = 'Windows 11 25H2', [string] $Name = 'Windows 11 25H2 (Hybrid)')
$ErrorActionPreference = 'Stop'
Import-Module 'C:\Users\you\Documents\Nimbus\IntuneSync-Imaging\lab\testloop\NimbusDev.psm1' -Force
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps | ForEach-Object { if ($_.type -eq 'offline-domain-join') { $_.disabled = $false }; $_ })
if (-not @($steps | Where-Object { $_.type -eq 'offline-domain-join' }).Count) { throw "$From has no offline-domain-join step" }
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$vars.JoinMethod = 'hybrid'
$a = @{ Name = $Name; Steps = $steps; Variables = $vars; Finish = 'hybrid'; Notes = "Hybrid copy of $From (test machine); joins corp.contoso.com offline"
    Description = "$From joined to the domain instead of Entra: Nimbus Server checks the name in Active Directory before the wipe and makes the offline join file; Windows joins during its setup." }
if ($cur.version.gate) { $a.Gate = $cur.version.gate }
Set-NimDevSequence @a
