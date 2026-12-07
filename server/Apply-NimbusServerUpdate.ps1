#Requires -Version 5.1
<#
.SYNOPSIS
    Swaps the installed Nimbus Server for a new version that was already downloaded and checked
    (Test-NimbusReleaseKit), and puts the old one back if the new one does not come up.
.DESCRIPTION
    The running Nimbus Server copies this script (its own version, known to work) into
    <workspace>\Updates and starts it as a separate hidden process, so it keeps going while the
    service stops. Steps: stop the service, keep the current program as app.previous and
    NimbusServer.exe.previous, put the new one in place, start the service, and wait for the new
    version to report itself in state.json. If it does not within -WaitSeconds, the previous version
    goes back and is started again, and a diagnostics report is written for IT. The result is in
    <workspace>\Updates\update-status.json (the console and ServiceNow show it).
#>
param(
    [Parameter(Mandatory)] [string] $KitDir,
    [Parameter(Mandatory)] [string] $InstallDir,
    [Parameter(Mandatory)] [string] $Workspace,
    [Parameter(Mandatory)] [string] $FromVersion,
    [Parameter(Mandatory)] [string] $ToVersion,
    [string] $ServiceName = 'NimbusServer',
    [int] $WaitSeconds = 240,
    # Lab tests only: no Windows service, and a script that stands in for the new worker reporting in.
    [switch] $NoService,
    [string] $TestReportScript
)
$ErrorActionPreference = 'Stop'
$statusFile = Join-Path $Workspace 'Updates\update-status.json'
New-Item -ItemType Directory -Force -Path (Split-Path $statusFile), (Join-Path $Workspace 'Logs') | Out-Null
$log = Join-Path $Workspace ('Logs\update-{0}.log' -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
function Log([string] $Text) { $line = '{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Text; Add-Content -Path $log -Value $line; Write-Host $line }
function Set-Status([string] $State, [string] $Message) {
    $o = [ordered]@{ state = $State; from = $FromVersion; to = $ToVersion; message = $Message; updated = (Get-Date).ToUniversalTime().ToString('o') }
    [IO.File]::WriteAllText("$statusFile.tmp", ($o | ConvertTo-Json))
    Move-Item "$statusFile.tmp" $statusFile -Force
}
function Stop-NimbusService {
    if ($NoService) { return }
    $s = Get-Service $ServiceName -ErrorAction SilentlyContinue
    if ($s -and $s.Status -ne 'Stopped') { & sc.exe stop $ServiceName | Out-Null; $s.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(180)) }
}
function Start-NimbusService { if (-not $NoService) { Start-Service $ServiceName } }
function Set-ArpVersion([string] $V) {
    $arp = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer'
    if (-not $NoService -and (Test-Path $arp)) { Set-ItemProperty $arp DisplayVersion $V }
}
function Wait-NewVersion([datetime] $Since) {
    # Up means the new version's worker wrote state.json after the swap, saying its own version.
    for ($t = 0; $t -lt $WaitSeconds; $t += 5) {
        Start-Sleep -Seconds 5
        try {
            $s = [IO.File]::ReadAllText((Join-Path $Workspace 'state.json')) | ConvertFrom-Json
            if ($s.service.version -eq $ToVersion -and ([datetime]$s.service.started).ToUniversalTime() -ge $Since.ToUniversalTime().AddSeconds(-5)) { return $true }
        } catch { }
    }
    return $false
}

$app = Join-Path $InstallDir 'app'
$prev = Join-Path $InstallDir 'app.previous'
$exe = Join-Path $InstallDir 'NimbusServer.exe'
$prevExe = "$exe.previous"
$newExe = Get-ChildItem $KitDir -Filter 'NimbusServerSetup-*.exe' | Select-Object -First 1
Set-Status 'applying' "Updating Nimbus Server from $FromVersion to $ToVersion"
Log "Updating Nimbus Server from $FromVersion to $ToVersion (kit $KitDir)"
$swapped = $false
try {
    if (-not $newExe -or -not (Test-Path (Join-Path $KitDir 'app\server\NimbusServer.psm1'))) { throw 'The update kit is incomplete' }
    Stop-NimbusService
    Log 'Service stopped'
    # The previous version from the last update goes; a console still running from it keeps it open (nimbus-srv01,
    # 2026-10-09: 'NimbusServer.exe.previous' access denied), so it is renamed aside instead and removed at a later update.
    Get-ChildItem $InstallDir -Filter '*.previous-old-*' -ErrorAction SilentlyContinue | ForEach-Object { Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
    foreach ($old in $prev, $prevExe) {
        if (-not (Test-Path $old)) { continue }
        try { Remove-Item $old -Recurse -Force -ErrorAction Stop }
        catch { $aside = "$old-old-$(Get-Date -Format 'yyyyMMddHHmmss')"; Rename-Item $old $aside -ErrorAction Stop; Log "$old is in use; set aside as $aside" }
    }
    Rename-Item $app $prev
    # A running console keeps NimbusServer.exe open; Windows still lets it be renamed.
    Rename-Item $exe $prevExe
    $swapped = $true
    Copy-Item (Join-Path $KitDir 'app') $app -Recurse
    Copy-Item $newExe.FullName $exe
    Set-ArpVersion $ToVersion
    $since = Get-Date
    Start-NimbusService
    Log "Version $ToVersion is in place; waiting for it to report in"
    if ($NoService -and $TestReportScript) { & $TestReportScript }
    if (-not (Wait-NewVersion $since)) { throw "Version $ToVersion did not report in within $WaitSeconds seconds" }
    Set-Status 'done' "Updated from $FromVersion to $ToVersion"
    Log "Updated to $ToVersion"
    exit 0
} catch {
    $why = $_.Exception.Message
    Log "The update did not work: $why"
    if ($swapped) {
        Log "Putting $FromVersion back"
        try { Stop-NimbusService } catch { Log "Stopping the service: $($_.Exception.Message)" }
        if (Test-Path $app) { Remove-Item $app -Recurse -Force }
        Rename-Item $prev $app
        if (Test-Path $exe) { Remove-Item $exe -Force }
        Rename-Item $prevExe $exe
        Set-ArpVersion $FromVersion
        try { Start-NimbusService; Log "$FromVersion is running again" } catch { Log "Could not start the service: $($_.Exception.Message)" }
        Set-Status 'rolled-back' "The update to $ToVersion did not work, so $FromVersion was put back: $why"
    } else {
        try { Start-NimbusService } catch { }
        Set-Status 'failed' "The update to $ToVersion did not start: $why"
    }
    # A report for IT, from the version that is running again (read only, secrets removed).
    if (-not $NoService) {
        try {
            $module = Join-Path $app 'server\NimbusServer.psm1'
            & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -Command "Import-Module '$module'; `$c = Read-NimbusServerConfig; Send-NimbusServerDiagnostics -Config `$c -Secrets (Read-NimbusServerSecrets) -Reason 'Update to $ToVersion did not work' | Out-Null" | Out-Null
        } catch { }
    }
    exit 1
}
