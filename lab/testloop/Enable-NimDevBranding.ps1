#Requires -Version 5.1
<#
.SYNOPSIS
    Turns the Lock screen and wallpaper step back on in the test machine's task sequences on dev (2026-10-09). The old
    default template had it disabled; engine 0.8.1 skips it with a reason when no images are set, so it can stay on.
    Lab sequences are approved again here; "Windows 10 22H2" goes back to Nick for approval.
#>
param([string[]] $Names = @('Lab Windows 11 25H2 (VM)', 'Lab Windows 10 22H2 (VM)', 'Windows 10 22H2'))
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force
foreach ($n in $Names) {
    $s = Get-NimDevSequence $n
    if (-not $s) { Write-Host "$n : not on dev"; continue }
    $steps = @($s.version.steps)
    $b = $steps | Where-Object { $_.type -eq 'branding' } | Select-Object -First 1
    if (-not $b) { Write-Host "$n : no branding step"; continue }
    # Images are optional: an empty default ({{Name|}}) lets an unset variable read as empty, so engine 0.8.1 skips the
    # step with its reason. Without it the step stopped with "Task sequence variable 'LockScreenUrl' is not set".
    $json = ($b.params | ConvertTo-Json -Depth 6 -Compress)
    $fixed = [regex]::Replace($json, '\{\{\s*(LockScreenUrl|LockScreenSha256|WallpaperUrl|WallpaperSha256)\s*\}\}', '{{$1|}}')
    if (-not $b.disabled -and $fixed -eq $json) { Write-Host "$n : branding already on with empty defaults"; continue }
    $b.params = $fixed | ConvertFrom-Json
    $b.PSObject.Properties.Remove('disabled')
    $vars = @{}; foreach ($p in $s.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
    $r = Set-NimDevSequence -Name $n -Steps $steps -Variables $vars -Description ([string]$s.sequence.description) -Finish ([string]$s.sequence.finish) `
        -WindowsRelease ([string]$s.version.windowsRelease) -Lab:([bool]$s.sequence.lab) -Notes 'Lock screen and wallpaper on, its images optional ({{LockScreenUrl|}}): engine 0.8.1 skips it with a reason when none are set.'
    Write-Host ("{0} : v{1} {2}" -f $n, $r.Version, $r.State)
}
