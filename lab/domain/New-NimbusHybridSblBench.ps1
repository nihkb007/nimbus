<#
.SYNOPSIS
    Makes a hybrid Secure Client bench on ServiceNow dev: "Lab Hybrid Join (VM)" plus the Cisco Secure Client step (secure-client)
    before the ready check, from the Content Library items. A VM at home is off the office network, so NimbusOffice is "false" and
    the step runs.
      -FirstSignIn start-before-logon: "Lab Hybrid SBL (VM)", Cisco's network sign-in button (Nick, 2026-10-24: build it, add it, let
       me test it). The company VPN signs in with SAML, which Start Before Logon cannot do (IMG0001124).
      -FirstSignIn connect: "Lab Hybrid Connect (VM)", Nimbus's connect screen (Nick, 2026-10-24: "build it and let me test"): the VPN
       and one sign-in in the setup session; no Start Before Login module.
.EXAMPLE
    powershell -File lab\domain\New-NimbusHybridSblBench.ps1 -FirstSignIn connect
#>
param(
    [ValidateSet('start-before-logon', 'connect')] [string] $FirstSignIn = 'start-before-logon',
    [string] $From = 'Lab Hybrid Join (VM)',
    [string] $Name,
    [string] $CoreId = '<sys_id of your record>',
    [string] $SblId = '<sys_id of your record>',
    [string] $ProfileId = '<sys_id of your record>',
    [string] $Version = '5.1.18.314'
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
if (-not $Name) { $Name = $(if ($FirstSignIn -eq 'connect') { 'Lab Hybrid Connect (VM)' } else { 'Lab Hybrid SBL (VM)' }) }
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps)
$params = [ordered]@{ core = [pscustomobject]@{ content = $CoreId }; profile = [pscustomobject]@{ content = $ProfileId }; firstSignIn = $FirstSignIn
    startBeforeLogon = $(if ($FirstSignIn -eq 'start-before-logon') { 'first-sign-in' } else { 'off' }); version = $Version; timeoutMinutes = 10 }
if ($FirstSignIn -eq 'start-before-logon') { $params.sbl = [pscustomobject]@{ content = $SblId } }
$vpn = [pscustomobject][ordered]@{ id = 's17v'; type = 'secure-client'; name = 'Cisco Secure Client'; phase = 'firstboot'; continueOnError = $false
    when = @([pscustomobject]@{ var = 'NimbusOffice'; equals = 'false' }); params = [pscustomobject]$params }
$at = [array]::IndexOf(@($steps | ForEach-Object { [string]$_.type }), 'gate')
if ($at -lt 1) { throw "$From has no ready check (gate) step" }
$new = @($steps[0..($at - 1)]) + @($vpn) + @($steps[$at..($steps.Count - 1)])
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$what = $(if ($FirstSignIn -eq 'connect') { 'the connect screen (VPN, then one sign-in) for the first sign-in' } else { 'Start Before Logon for the first sign-in' })
Set-NimDevSequence -Name $Name -Steps $new -Variables $vars -Finish hybrid -Lab -Notes "Hybrid + Secure Client bench, firstSignIn $FirstSignIn (test machine)" `
    -Description "$From plus Cisco Secure Client $Version with $what (off the office network)."
