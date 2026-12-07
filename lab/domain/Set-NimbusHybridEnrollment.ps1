<#
.SYNOPSIS
    Makes hybrid jobs run the enrollment package (provisioning-package) too, as SCCM's image does (Nick, 2026-10-26: "Its the same
    PPKG, even our SCCM image runs the PPKG to enroll the device into intune immediately"): the step's condition becomes JoinMethod
    in entra, hybrid. Windows joins the domain from the offline join file in its setup, then first boot applies the package.
      -Sequence alone: a new version of that real-device sequence, for Nick's approval.
      -From and -Lab: a lab copy named -Sequence (approved here), for example the VM test Nick asked for: hybrid join and Intune,
       straight to the sign-in screen (-NoSecureClient drops the Cisco step).
.EXAMPLE
    powershell -File lab\domain\Set-NimbusHybridEnrollment.ps1 -Sequence 'Windows 11 25H2 (Hybrid)'
    powershell -File lab\domain\Set-NimbusHybridEnrollment.ps1 -Sequence 'Lab Hybrid Intune (VM)' -From 'Lab Hybrid Join (VM)' -Lab -NoSecureClient
#>
param(
    [Parameter(Mandatory)] [string] $Sequence,
    [string] $From,
    [switch] $Lab,
    [switch] $NoSecureClient
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$srcName = $(if ($From) { $From } else { $Sequence })
$src = Get-NimDevSequence -Name $srcName
if (-not $src) { throw "No sequence named $srcName" }
if (-not $Lab -and $src.sequence.lab) { throw "$srcName is a lab sequence; pass -Lab" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps | Where-Object { -not ($NoSecureClient -and $_.type -eq 'secure-client') })
$pk = @($steps | Where-Object { $_.type -eq 'provisioning-package' })
if (-not $pk.Count) { throw "$srcName has no provisioning-package step" }
foreach ($s in $pk) { $s.when = @([pscustomobject]@{ var = 'JoinMethod'; in = @('entra', 'hybrid') }) }
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$finish = $(if ([string]$src.sequence.finish -in 'entra', 'hybrid') { [string]$src.sequence.finish } else { 'hybrid' })
$release = $(if ($cur.version.windowsRelease) { [string]$cur.version.windowsRelease } else { '25H2' })
$desc = $(if ($From) { "$From with the enrollment package for hybrid too$(if ($NoSecureClient) { ', no Cisco step' }): domain join, then Intune enrollment, straight to the sign-in screen." } else { [string]$src.sequence.description })
Set-NimDevSequence -Name $Sequence -Steps $steps -Variables $vars -Finish $finish -WindowsRelease $release -Lab:$Lab -Description $desc `
    -Notes 'Enrollment package for hybrid jobs too (JoinMethod in entra, hybrid), as SCCM does; the ready check confirms the Intune enrollment and first check-in for hybrid, not the Entra join.'
