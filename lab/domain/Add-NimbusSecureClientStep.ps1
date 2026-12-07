<#
.SYNOPSIS
    Adds the Cisco Secure Client step (secure-client) to a real-device task sequence on ServiceNow dev, as a new version for Nick's
    approval (Nick, 2026-10-25: "Fix it, then try again. Then build out the TS"). The step goes just before the ready check, runs
    only away from the office (NimbusOffice equals false), installs Secure Client and the company profile from the Content Library,
    and opens the connect screen for the first sign-in (firstSignIn connect). Everything else is copied from the current version.
    A step of the same type already there is replaced. Lab sequences use New-NimbusHybridSblBench.ps1 instead.
.EXAMPLE
    powershell -File lab\domain\Add-NimbusSecureClientStep.ps1 -Sequence 'Windows 11 25H2 (Hybrid)'
#>
param(
    [Parameter(Mandatory)] [string] $Sequence,
    [string] $CoreId = '<sys_id of your record>',
    [string] $ProfileId = '<sys_id of your record>',
    [string] $Version = '5.1.18.314',
    [ValidateSet('connect', 'start-before-logon', 'off')] [string] $FirstSignIn = 'connect'
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$src = Get-NimDevSequence -Name $Sequence
if (-not $src) { throw "No sequence named $Sequence" }
if ($src.sequence.lab) { throw "$Sequence is a lab sequence; use New-NimbusHybridSblBench.ps1" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps | Where-Object { $_.type -ne 'secure-client' })
$params = [ordered]@{ core = [pscustomobject]@{ content = $CoreId }; profile = [pscustomobject]@{ content = $ProfileId }; firstSignIn = $FirstSignIn
    startBeforeLogon = $(if ($FirstSignIn -eq 'start-before-logon') { 'first-sign-in' } else { 'off' }); version = $Version; timeoutMinutes = 10 }
$vpn = [pscustomobject][ordered]@{ id = 's17v'; type = 'secure-client'; name = 'Cisco Secure Client'; phase = 'firstboot'; continueOnError = $false
    when = @([pscustomobject]@{ var = 'NimbusOffice'; equals = 'false' }); params = [pscustomobject]$params }
$at = [array]::IndexOf(@($steps | ForEach-Object { [string]$_.type }), 'gate')
if ($at -lt 1) { throw "$Sequence has no ready check (gate) step" }
$new = @($steps[0..($at - 1)]) + @($vpn) + @($steps[$at..($steps.Count - 1)])
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$finish = $(if ([string]$src.sequence.finish -in 'entra', 'hybrid') { [string]$src.sequence.finish } else { 'hybrid' })
$release = $(if ($cur.version.windowsRelease) { [string]$cur.version.windowsRelease } else { '25H2' })
Set-NimDevSequence -Name $Sequence -Steps $new -Variables $vars -Finish $finish -WindowsRelease $release `
    -Description ([string]$src.sequence.description) -Notes "Cisco Secure Client $Version before the ready check, away from the office only; the connect screen for the first sign-in (firstSignIn $FirstSignIn). Proven on Lab Hybrid Connect (VM)."
