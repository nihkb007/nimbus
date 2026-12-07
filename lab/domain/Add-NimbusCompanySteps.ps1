<#
.SYNOPSIS
    Adds the company first boot steps to a task sequence on ServiceNow dev, as a new version (real sequences wait for Nick's approval,
    lab ones are approved here), from the laptop's 2026-10-26 notes (Nick: "add this to all TS", "All of them so we can do proper tests"):
      - office-install "Microsoft 365 Apps": the "Microsoft Office 365" configuration, started in the background as the first first
        boot step, before any first boot restart: Click-to-Run does not install in the run before sign-in that follows a restart
        (IMG0001142), and every restart waits for the install (engine 0.13.65); 45 minutes; its ready check row "Microsoft 365 Apps".
      - intune-app "Company wallpapers": the InstallWallpapers package (lock screen and wallpaper files the Intune policy points at),
        after the local administrator, checked by C:\Windows\Web\Wallpaper\LockScreenWallpaper_v1.jpg, 15 minutes.
      - registry "Company wallpaper (default)": the desktop wallpaper for every new user (HKDU, so a default, not enforced).
      - the Nimbus branding step (Lock screen and wallpaper) switched off (Nick's 2026-10-12 decision: the real package instead).
    Steps of these kinds already there are replaced, so it can run again.
.EXAMPLE
    powershell -File lab\domain\Add-NimbusCompanySteps.ps1 -Sequence 'Windows 11 25H2'
#>
param(
    [Parameter(Mandatory)] [string] $Sequence,
    [string] $From,
    [switch] $Lab,
    [string] $WallpapersId = '<sys_id of your record>',
    [string] $OfficeId = '<sys_id of your record>',
    # Office from Intune after sign-in by default (Nick, 2026-10-28: imaging back to about 25 minutes); -WithOffice turns the step on.
    [switch] $WithOffice
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'testloop\NimbusDev.psm1') -Force
$srcName = $(if ($From) { $From } else { $Sequence })
$src = Get-NimDevSequence -Name $srcName
if (-not $src) { throw "No sequence named $srcName" }
if (-not $Lab -and $src.sequence.lab) { throw "$srcName is a lab sequence; pass -Lab" }
$v = @($src.versions) | Where-Object { $_.id -eq $src.sequence.currentVersion } | Select-Object -First 1
$cur = Invoke-NimDev -Path ("sequences/$($src.sequence.id)?version=$($v.id)")
$steps = @($cur.version.steps | Where-Object { -not ($_.type -eq 'office-install' -or ($_.type -eq 'intune-app' -and $_.id -eq 's16w') -or $_.id -eq 's16d') })
foreach ($s in $steps) { if ($s.type -eq 'branding') { $s | Add-Member -NotePropertyName disabled -NotePropertyValue $true -Force } }
$office = [pscustomobject][ordered]@{ id = 's12o'; type = 'office-install'; name = 'Microsoft 365 Apps'; phase = 'firstboot'; continueOnError = $false; disabled = (-not $WithOffice)
    params = [pscustomobject][ordered]@{ config = [pscustomobject]@{ content = $OfficeId }; background = $true; timeoutMinutes = 45 } }
$walls = [pscustomobject][ordered]@{ id = 's16w'; type = 'intune-app'; name = 'Company wallpapers'; phase = 'firstboot'; continueOnError = $false
    params = [pscustomobject][ordered]@{ package = [pscustomobject]@{ content = $WallpapersId }; command = 'powershell.exe -ExecutionPolicy Bypass -NoProfile -File InstallWallpapers.ps1'
        check = [pscustomobject]@{ file = 'C:\Windows\Web\Wallpaper\LockScreenWallpaper_v1.jpg' }; timeoutMinutes = 15 } }
$key = 'HKDU\Control Panel\Desktop'
$default = [pscustomobject][ordered]@{ id = 's16d'; type = 'registry'; name = 'Company wallpaper (default)'; phase = 'firstboot'; continueOnError = $false
    params = [pscustomobject]@{ values = @(
        [pscustomobject]@{ key = $key; name = 'Wallpaper'; type = 'String'; value = 'C:\Windows\Web\Wallpaper\DesktopWallpaper_v1.jpg' },
        [pscustomobject]@{ key = $key; name = 'WallpaperStyle'; type = 'String'; value = '10' },
        [pscustomobject]@{ key = $key; name = 'TileWallpaper'; type = 'String'; value = '0' }) } }
$types = @($steps | ForEach-Object { [string]$_.type })
$phases = @($steps | ForEach-Object { $(if ($_.phase) { [string]$_.phase } else { 'winpe' }) })
# Office first among the first boot steps (before any restart, see above); the wallpapers after the local administrator (else
# before the ready check).
$firstFb = [array]::IndexOf($phases, 'firstboot')
if ($firstFb -lt 0) { throw "$srcName has no first boot steps" }
$admin = [array]::IndexOf($types, 'local-admin')
$gate = [array]::IndexOf($types, 'gate')
$after = $(if ($admin -ge 0) { $admin } else { $gate - 1 })
$new = @()
for ($i = 0; $i -lt $steps.Count; $i++) {
    if ($i -eq $firstFb) { $new += $office }
    $new += $steps[$i]
    if ($i -eq $after) { $new += $walls; $new += $default }
}
$vars = @{}; foreach ($p in $cur.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
$finish = $(if ([string]$src.sequence.finish -in 'entra', 'hybrid') { [string]$src.sequence.finish } else { 'entra' })
$release = $(if ($cur.version.windowsRelease) { [string]$cur.version.windowsRelease } else { '25H2' })
Set-NimDevSequence -Name $Sequence -Steps $new -Variables $vars -Finish $finish -WindowsRelease $release -Lab:$Lab -Description ([string]$src.sequence.description) `
    -Notes ($(if ($WithOffice) { 'Company steps: Microsoft 365 Apps (background, the first first boot step; needs engine 0.13.65)' } else { 'Company steps: Microsoft 365 Apps off (Intune installs it after sign-in)' }) + ', the InstallWallpapers package and the default desktop wallpaper; the Nimbus branding step off.')
