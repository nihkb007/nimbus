#Requires -Version 5.1
<#
.SYNOPSIS
    Tells ServiceNow that Windows started its own setup on this device (engine 0.14.22).
.DESCRIPTION
    Run by Windows from the unattend's specialize pass (RunSynchronous, as SYSTEM, before any sign-in), so a device that never
    reaches first boot still says how far it got (IMG0001365, 2026-11-19: a Dell Pro 5 14 restarted into Windows and was never
    heard from again; nobody could see its screen). Before this, the first word from Windows was "Windows finished its own setup",
    sent from SetupComplete, after the specialize pass, the domain join and OOBE.
    It posts one info event (phase firstboot, step windows-start) with the job's own token from the job record, numbered between the
    boot image's returns and first boot's events, apart for each time Windows starts setup again. It never fails setup and never
    waits long: four tries, 8 s each, 4 s apart (under a minute with no network), always exit 0. Its own lines go to
    ProgramData\Nimbus\Logs\windows-setup-beacon.log, which first boot uploads with the rest.
    -JobFile and -LogFile are for tests.
#>
param(
    [string] $Pass = 'specialize',
    [string] $JobFile = (Join-Path $env:ProgramData 'Nimbus\job.json'),
    [string] $LogFile = (Join-Path $env:ProgramData 'Nimbus\Logs\windows-setup-beacon.log'),
    [int] $Tries = 4,
    [int] $TimeoutSec = 8,
    [int] $PauseSec = 4
)
$ErrorActionPreference = 'Stop'
function Write-BeaconLog([string] $Text) {
    try { Add-Content -LiteralPath $LogFile -Value ('{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Text) -Encoding UTF8 } catch { }
}
try {
    New-Item -ItemType Directory -Force -Path (Split-Path $LogFile) | Out-Null
    $job = [IO.File]::ReadAllText($JobFile).TrimStart([char]0xFEFF) | ConvertFrom-Json
    if (-not $job.apiBase -or -not $job.jobId -or -not $job.jobToken) { Write-BeaconLog 'No job on this device: nothing to tell'; exit 0 }
    # How many times Windows started its setup for this job (a setup that restarts, or a device that crashes and starts again).
    $countFile = Join-Path (Split-Path $JobFile) 'setup-beacon.txt'
    $n = 0
    try { $n = [int]([IO.File]::ReadAllText($countFile).Trim()) } catch { }
    $n++
    try { [IO.File]::WriteAllText($countFile, [string]$n) } catch { }
    $message = if ($n -gt 1) { "Windows started its own setup again ($Pass pass, $n times)" } else { "Windows started its own setup ($Pass pass)" }
    # Between the boot image's returns (staged seq - 500 and up) and first boot's own events (staged seq and up).
    $body = [ordered]@{
        seq = [int]$job.seq - 300 + [Math]::Min(10 * ($n - 1), 190); time = (Get-Date).ToUniversalTime().ToString('o')
        phase = 'firstboot'; step = 'windows-start'; status = 'info'; percent = $null; message = $message
        data = [ordered]@{ pass = $Pass; times = $n; computerName = $env:COMPUTERNAME; windows = [string][Environment]::OSVersion.Version }
    }
    $bytes = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 5 -Compress))
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }
    $uri = ([string]$job.apiBase).TrimEnd('/') + "/job/$($job.jobId)/event"
    for ($i = 1; $i -le $Tries; $i++) {
        try {
            Invoke-WebRequest -Method Post -Uri $uri -Body $bytes -ContentType 'application/json; charset=utf-8' -UseBasicParsing -TimeoutSec $TimeoutSec `
                -Headers @{ Accept = 'application/json'; Authorization = "Bearer $($job.jobToken)" } | Out-Null
            Write-BeaconLog "ServiceNow told: $message (try $i)"
            exit 0
        }
        catch {
            Write-BeaconLog "Try ${i} of ${Tries}: $($_.Exception.Message)"
            if ($i -lt $Tries) { Start-Sleep -Seconds $PauseSec }
        }
    }
    Write-BeaconLog 'ServiceNow not reached; Windows setup goes on (first boot reports when the network is up)'
}
catch { Write-BeaconLog "Beacon not sent: $($_.Exception.Message)" }
exit 0
