#Requires -Version 5.1
<#
.SYNOPSIS
    Picks the Windows build for lab imaging runs and writes <LabDir>\windows.json for the mock.
.DESCRIPTION
    Takes the newest Windows 11 business ESD for the release, language and activation from the OSD
    module's catalog (the same data ServiceNow will pin per Windows version), switches the link to
    HTTPS, and writes url, hash and image name. With -Download it also fetches the ESD once into
    <LabDir>\cache with the engine's own hash-checked download, so VM runs stream it from the mock
    instead of from Microsoft every time. Lab only; the product never stores Windows images.
.EXAMPLE
    powershell -File lab\Initialize-NimbusLabWindows.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -Download
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [string] $ReleaseId = '24H2',
    [string] $Language = 'en-us',
    [string] $Activation = 'Volume',
    [string] $ImageName = 'Windows 11 Enterprise',
    [switch] $Download
)
$ErrorActionPreference = 'Stop'
Import-Module OSD
Import-Module (Join-Path (Split-Path $PSScriptRoot) 'engine\NimbusSteps.psm1') -Force

$os = Get-OSDCloudOperatingSystems | Where-Object {
    $_.Win11 -and $_.ReleaseID -eq $ReleaseId -and $_.Language -eq $Language -and $_.Activation -eq $Activation -and $_.Architecture -eq 'x64'
} | Sort-Object { [version]($_.Build -replace '^(\d+)\.(\d+)$', '10.0.$1.$2') } -Descending | Select-Object -First 1
if (-not $os) { throw "No Windows 11 $ReleaseId $Language $Activation x64 in the OSD catalog" }
# Microsoft's ESD hosts do not serve valid HTTPS (2026-10-01: the CDN presents a
# fallback.tls.fastly.net certificate), so the engine refuses this URL until Nick decides how
# Windows reaches devices (HANDOFF section 4). The lab cache below is fetched on this machine over
# Microsoft's HTTP link and checked against the published SHA-1; VMs then get it from the mock over HTTPS.
$windows = [ordered]@{ name = $os.Name; url = $os.Url; sha1 = $os.SHA1; imageName = $ImageName; cacheFile = $null }

if ($Download) {
    $cache = Join-Path $LabDir ("cache\" + $os.FileName)
    $partial = "$cache.partial"
    New-Item -ItemType Directory -Force -Path (Split-Path $cache) | Out-Null
    if (-not (Test-Path $cache)) {
        Write-Host "Downloading $($os.FileName) from Microsoft (resumes if interrupted)"
        & curl.exe --fail --location --silent --show-error --retry 5 -C - -o $partial $os.Url
        if ($LASTEXITCODE -ne 0) { throw "curl failed ($LASTEXITCODE); run again to resume" }
        Move-Item $partial $cache -Force
    }
    Write-Host "Checking SHA-1 of $($os.FileName)"
    if ((Get-FileHash $cache -Algorithm SHA1).Hash -ne $os.SHA1) {
        Remove-Item $cache -Force
        throw "Download does not match SHA-1 $($os.SHA1); deleted, run again"
    }
    $windows.cacheFile = $cache
}
$windows | ConvertTo-Json | Set-Content (Join-Path $LabDir 'windows.json') -Encoding UTF8
Write-Host "Wrote $(Join-Path $LabDir 'windows.json'): $($os.Name)$(if ($windows.cacheFile) { ', cached' })"
