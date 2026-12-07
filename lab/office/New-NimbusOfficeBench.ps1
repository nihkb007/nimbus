#Requires -Version 5.1
<#
.SYNOPSIS
    Makes "Lab Mirror + Office (VM)" on ServiceNow dev: the steps and variables of "Lab Live Test Mirror (VM)" (the live
    sequence's lab copy, with the Entra join) plus Install Microsoft 365 Apps at first boot, right after the last restart, so
    the Office benchmark differs from the plain one by that step only (Nick, 2026-10-16: "one with MS Office and one without").
.EXAMPLE
    powershell -File lab\office\New-NimbusOfficeBench.ps1
#>
param(
    [string] $From = 'Lab Live Test Mirror (VM)',
    [string] $Name = 'Lab Mirror + Office (VM)',
    [string] $ConfigFile = (Join-Path $PSScriptRoot 'm365-apps-x64-current.xml')
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps)
$xml = ([regex]::Replace([IO.File]::ReadAllText($ConfigFile), '(?s)<!--.*?-->', '')).Trim()   # ServiceNow takes it from <Configuration on
$office = [ordered]@{ id = 's14o'; type = 'office-install'; name = 'Install Microsoft 365 Apps'; phase = 'firstboot'; continueOnError = $false
    params = [ordered]@{ config = [ordered]@{ content = $xml }; timeoutMinutes = 45 } }
$at = [array]::IndexOf(@($steps | ForEach-Object { [string]$_.id }), 's14')
if ($at -lt 0) { throw "$From has no step s14 (Restart to finish drivers)" }
$new = @($steps[0..$at]) + @([pscustomobject]$office) + @($steps[($at + 1)..($steps.Count - 1)])
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$gate = $cur.version.gate
if ($gate) { $gate = @(@($gate) + @([pscustomobject]@{ key = 'office'; text = 'Microsoft 365 Apps' })) }
Set-NimDevSequence -Name $Name -Steps $new -Variables $vars -Description "$From plus Install Microsoft 365 Apps (lab/office/m365-apps-x64-current.xml): the Office benchmark." `
    -Gate $gate -Lab -Notes 'Office benchmark (test machine)'
