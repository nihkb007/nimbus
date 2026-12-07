<#
.SYNOPSIS
    Makes "Lab Hybrid Banner (VM)": "Lab Hybrid Intune (VM)" plus, at first boot before the local admin, what the company's domain
    policy does to a device on the office network (IMG0001137): a sign-in notice that must be accepted (LegalNoticeCaption and
    LegalNoticeText) and Ctrl+Alt+Del required (DisableCAD 0), set locally because a VM has no domain controller to apply them.
    The domain join restart that follows must not show them before Ready: first boot carries on before any sign-in.
.EXAMPLE
    powershell -File lab\domain\New-NimbusHybridBannerBench.ps1
#>
param([string] $From = 'Lab Hybrid Intune (VM)', [string] $Name = 'Lab Hybrid Banner (VM)')
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$src = Get-NimDevSequence -Name $From
if (-not $src) { throw "No sequence named $From" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps)
$key = 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$banner = [pscustomobject][ordered]@{ id = 's14b'; type = 'registry'; name = 'Simulated company sign-in notice (lab)'; phase = 'firstboot'; continueOnError = $false
    params = [pscustomobject]@{ values = @(
        [pscustomobject]@{ key = $key; name = 'LegalNoticeCaption'; type = 'String'; value = 'Nimbus lab notice' },
        [pscustomobject]@{ key = $key; name = 'LegalNoticeText'; type = 'String'; value = 'Simulated company sign-in notice. It must not show before Ready.' },
        [pscustomobject]@{ key = $key; name = 'DisableCAD'; type = 'DWord'; value = 0 }) } }
$at = [array]::IndexOf(@($steps | ForEach-Object { [string]$_.type }), 'local-admin')
if ($at -lt 1) { throw "$From has no local-admin step" }
$new = @($steps[0..($at - 1)]) + @($banner) + @($steps[$at..($steps.Count - 1)])
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
Set-NimDevSequence -Name $Name -Steps $new -Variables $vars -Finish hybrid -Lab -Notes 'Hybrid + Intune with a simulated domain sign-in notice (test machine)' `
    -Description "$From plus a simulated company sign-in notice and Ctrl+Alt+Del (as the domain policy sets them) before the domain join restart."
