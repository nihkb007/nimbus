#Requires -Version 5.1
<#
.SYNOPSIS
    Runs the boot bootstrap and engine on this machine against the lab mock, for both walk-up
    paths, then checks each job timeline. Proves the device side of the API contract without
    building a boot image.
.DESCRIPTION
    Assigned: the serial is assigned first; the bootstrap counts down and runs the job.
    Claim:    nothing is assigned; the bootstrap shows a claim code and polls. This script checks
              that the code alone (without the device's claim token) cannot be polled, then claims
              it like a tech in ServiceNow and lets the job run.
    Failover: two mocks, ServiceNow (MockBase) and the standby (StandbyBase), each with its own state,
              and a boot config listing both (docs/05-servicenow-down.md). Proves the device stays on
              ServiceNow while it answers, moves to the standby when ServiceNow is down (503) or shows
              a web page instead of the API, never moves on a 4xx answer, and never moves a job that
              has started. Use ports the VM lab is not using, e.g. -MockBase https://127.0.0.1:8790.
.EXAMPLE
    powershell -File lab\Invoke-NimbusSimulation.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -Path Failover -MockBase https://127.0.0.1:8790
.EXAMPLE
    powershell -File lab\Invoke-NimbusSimulation.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [string] $MockBase = 'https://127.0.0.1:8787',
    [ValidateSet('Assigned', 'Claim', 'Both', 'Failover', 'Outdated')] [string] $Path = 'Both',
    [string] $StandbyBase = 'https://127.0.0.1:8791',
    # Failover only: seconds without an answer before the device moves (production default 120).
    [int] $FailoverSeconds = 15,
    # Failover only: how long ServiceNow is down in the middle of a job.
    [int] $OutageSeconds = 75,
    # Another copy of Start-Nimbus.ps1, to prove the checks catch a broken bootstrap (mutation tests).
    [string] $BootstrapPath
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1') -Force
$repo = Split-Path $PSScriptRoot
$ps51 = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$bootstrap = if ($BootstrapPath) { $BootstrapPath } else { Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1' }

Initialize-NimLabTrust -CertFile (Join-Path $LabDir 'certs\nimbus-lab.cer')
$stateName = if ($Path -eq 'Failover') { 'mock-failover-primary' } else { 'mock' }
$startedMocks = @()
if ($r = Start-NimLabMock -LabDir $LabDir -MockBase $MockBase -StateName $stateName) { Write-Host 'Started the lab mock'; $startedMocks += $r }

# Simulation config: lab.json pointed at this machine.
$simDir = Join-Path $LabDir 'sim'
New-Item -ItemType Directory -Force -Path $simDir | Out-Null
Copy-Item (Join-Path $LabDir 'certs\nimbus-lab.cer') $simDir -Force
$config = Get-Content (Join-Path $repo 'boot\config\lab.json') -Raw | ConvertFrom-Json
$config.PSObject.Properties.Remove('apiBases')
$config | Add-Member -NotePropertyName apiBase -NotePropertyValue "$MockBase/api/nimbus/v1" -Force
$config.environment = 'lab-simulation'
$config | ConvertTo-Json | Set-Content (Join-Path $simDir 'nimbus.json') -Encoding UTF8
$bootArgs = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Simulate -ConfigPath "{1}" -WorkDir "{2}" -MaxWaitMinutes 2' -f `
    $bootstrap, (Join-Path $simDir 'nimbus.json'), (Join-Path $simDir 'work')

function Test-Job([string] $Name, [string] $JobId, [int] $Exit, [string] $Base = $MockBase, [string] $State = $stateName, [switch] $NoLogs) {
    $events = Get-NimLabEvents -MockBase $Base -JobId $JobId
    # -NoLogs: a job whose steps upload no logs.
    $check = Test-NimLabTimeline -Events $events -BlobDir $(if ($NoLogs) { $null } else { Join-Path $LabDir "$State\blobs\$JobId" })
    [pscustomobject]@{ Path = $Name; JobId = $JobId; BootstrapExit = $Exit; Events = $events.Count
        Passed = ($Exit -eq 0 -and $check.Passed); Problems = ($check.Problems -join '; ') }
}

$results = @()
$stamp = Get-Date -Format 'HHmmss'

if ($Path -in 'Assigned', 'Both') {
    $serial = "SIMA$stamp"
    $a = New-NimLabAssignment -MockBase $MockBase -Serial $serial -CountdownSeconds 2
    Write-Host "Assigned path: job $($a.jobId) for $serial"
    $p = Start-Process $ps51 -ArgumentList "$bootArgs -SerialOverride $serial" -Wait -PassThru -NoNewWindow
    $results += Test-Job 'Assigned' $a.jobId $p.ExitCode
}

if ($Path -in 'Claim', 'Both') {
    $serial = "SIMC$stamp"
    Write-Host "Claim path: $serial, nothing assigned"
    $out = Join-Path $simDir "claim-$stamp.out.log"
    $p = Start-Process $ps51 -ArgumentList "$bootArgs -SerialOverride $serial" -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $out -RedirectStandardError "$out.err"
    $claim = $null
    for ($i = 0; $i -lt 30 -and -not $claim; $i++) {
        Start-Sleep -Seconds 1
        $claim = Get-NimLabClaims -MockBase $MockBase -Serial $serial | Select-Object -First 1
    }
    if (-not $claim) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; throw 'The bootstrap never opened a claim' }
    Write-Host "Device shows claim code $($claim.code)"

    # Seeing the code must not be enough to poll it.
    foreach ($token in @($null, 'not-the-device-token')) {
        $headers = @{}
        if ($token) { $headers.Authorization = "Bearer $token" }
        try {
            Invoke-RestMethod -Uri "$MockBase/api/nimbus/v1/boot/claim/$($claim.code -replace '-', '')" -Headers $headers -UseBasicParsing | Out-Null
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
            throw 'A claim poll without the device claim token was accepted'
        }
        catch { if ([int]$_.Exception.Response.StatusCode -ne 401) { throw } }
    }
    Write-Host 'Claim poll without the device token: rejected (401)'

    $job = Invoke-NimLabClaim -MockBase $MockBase -Code $claim.code
    Write-Host "Claimed as a tech: job $($job.jobId)"
    if (-not $p.WaitForExit(120000)) { Stop-Process -Id $p.Id -Force; throw 'The bootstrap did not finish after the claim' }
    $results += Test-Job 'Claim' $job.jobId $p.ExitCode
}

if ($Path -eq 'Failover') {
    try {
    if ($r = Start-NimLabMock -LabDir $LabDir -MockBase $StandbyBase -StateName 'mock-failover-standby') { Write-Host 'Started the standby mock'; $startedMocks += $r }
    $fc = Get-Content (Join-Path $repo 'boot\config\lab.json') -Raw | ConvertFrom-Json
    $fc.PSObject.Properties.Remove('apiBase')
    $fc | Add-Member apiBases @("$MockBase/api/nimbus/v1", "$StandbyBase/api/nimbus/v1") -Force
    $fc | Add-Member failoverSeconds $FailoverSeconds -Force
    $fc.environment = 'lab-simulation'
    $fc | ConvertTo-Json | Set-Content (Join-Path $simDir 'nimbus-failover.json') -Encoding UTF8
    $failArgs = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Simulate -ConfigPath "{1}" -WorkDir "{2}" -MaxWaitMinutes 2' -f `
        $bootstrap, (Join-Path $simDir 'nimbus-failover.json'), (Join-Path $simDir 'work-failover')
    # The mid-job outage hits steps that need nothing from the service (like a Windows apply):
    # only their events. Longer than the old retry window (about 30 s), shorter than the job.
    $outageSteps = @(@{ id = 's1'; type = 'facts'; name = 'Collect device facts'; params = @{}; continueOnError = $false }) +
        @(2..6 | ForEach-Object { @{ id = "s$_"; type = 'wait'; name = "Lab pause $_"; params = @{ seconds = 3 }; continueOnError = $false } }) +
        @(@{ id = 's7'; type = 'facts'; name = 'Collect device facts again'; params = @{}; continueOnError = $false })
    # ServiceNow down when the job fetches a password: the job waits it out. The outage starts with
    # s2 (a short pause), so the fetch in s3 is surely inside it (an instant step could beat it).
    $secretSteps = @(
        @{ id = 's1'; type = 'facts'; name = 'Collect device facts'; params = @{}; continueOnError = $false }
        @{ id = 's2'; type = 'wait'; name = 'Lab pause'; params = @{ seconds = 3 }; continueOnError = $false }
        @{ id = 's3'; type = 'secret-check'; name = 'Fetch LocalAdmin default'; params = @{ name = 'localadmin' }; continueOnError = $false }
        @{ id = 's4'; type = 'facts'; name = 'Collect device facts again'; params = @{}; continueOnError = $false })
    $cases = @(
        @{ Name = 'ServiceNow answers: stays'; Fault = 'none'; On = 'primary'; Moves = $false }
        @{ Name = 'ServiceNow down (503): moves'; Fault = 'down'; On = 'standby'; Moves = $true }
        @{ Name = 'ServiceNow shows a web page: moves'; Fault = 'webpage'; On = 'standby'; Moves = $true }
        @{ Name = 'ServiceNow refuses (403): stays'; Fault = 'reject'; On = 'standby'; Moves = $false; Exit = 1 }
        @{ Name = 'ServiceNow throttles (429) for 20 s: waits, stays'; Fault = 'throttle'; On = 'primary'; Moves = $false; ThrottleSeconds = 20 }
        @{ Name = 'ServiceNow down mid-job: job stays, no event lost'; Fault = 'none'; On = 'primary'; Moves = $false; DownMidJob = $true; Steps = $outageSteps }
        @{ Name = 'ServiceNow down at a password fetch: the job waits'; Fault = 'none'; On = 'primary'; Moves = $false; DownMidJob = $true; Steps = $secretSteps; Outage = 100 }
    )
    $n = 0
    foreach ($c in $cases) {
        $n++
        $a = $null; $p = $null; $primaryHits = $null; $standbyHits = $null; $problems = @()
        try {
        Set-NimLabFault -MockBase $MockBase -Mode $c.Fault | Out-Null
        $serial = "SIMF$stamp$n"
        $on = if ($c.On -eq 'primary') { $MockBase } else { $StandbyBase }
        $a = New-NimLabAssignment -MockBase $on -Serial $serial -CountdownSeconds 2 -Steps $c.Steps
        $p0 = Get-NimLabApiHits -MockBase $MockBase; $s0 = Get-NimLabApiHits -MockBase $StandbyBase
        Write-Host "$($c.Name): job $($a.jobId) assigned on the $($c.On)"
        $t0 = Get-Date
        $out = Join-Path $simDir "failover-$stamp-$n.out.log"
        $p = Start-Process $ps51 -ArgumentList "$failArgs -SerialOverride $serial" -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput $out -RedirectStandardError "$out.err"
        # Keep the handle: without it, a process that ends within moments reports no exit code.
        $null = $p.Handle
        if ($c.ThrottleSeconds) {
            # Throttled from the first hello for a while, then normal again.
            Start-Sleep -Seconds $c.ThrottleSeconds
            Set-NimLabFault -MockBase $MockBase -Mode none | Out-Null
        }
        if ($c.DownMidJob) {
            # ServiceNow goes down for OutageSeconds once the job has started on it.
            for ($i = 0; $i -lt 120; $i++) {
                $evs = Get-NimLabEvents -MockBase $MockBase -JobId $a.jobId
                if (@($evs | Where-Object { $_.step -eq 's2' }).Count) { break }
                Start-Sleep -Milliseconds 250
            }
            Set-NimLabFault -MockBase $MockBase -Mode down | Out-Null
            Start-Sleep -Seconds $(if ($c.Outage) { $c.Outage } else { $OutageSeconds })
            Set-NimLabFault -MockBase $MockBase -Mode none | Out-Null
        }
        if (-not $p.WaitForExit(300000)) { Stop-Process -Id $p.Id -Force; throw "$($c.Name): the bootstrap did not finish" }
        $p.WaitForExit()
        $seconds = [int]((Get-Date) - $t0).TotalSeconds
        Set-NimLabFault -MockBase $MockBase -Mode none | Out-Null
        $standbyHits = (Get-NimLabApiHits -MockBase $StandbyBase) - $s0
        $primaryHits = (Get-NimLabApiHits -MockBase $MockBase) - $p0
        $moved = $standbyHits -gt 0
        $problems = @()
        if ($moved -ne $c.Moves) { $problems += "expected moved=$($c.Moves), standby answered $standbyHits call(s)" }
        if ($c.Moves -and $seconds -lt $FailoverSeconds) { $problems += "moved after $seconds s, before the $FailoverSeconds s failover time" }
        if ($c.Moves -and $primaryHits -lt 2) { $problems += "ServiceNow saw only $primaryHits call(s) before the move" }
        if ($c.Exit) {
            if ($p.ExitCode -ne $c.Exit) { $problems += "bootstrap exit $($p.ExitCode), expected $($c.Exit)" }
            $results += [pscustomobject]@{ Path = $c.Name; JobId = $a.jobId; BootstrapExit = $p.ExitCode; Events = 0
                Passed = (-not $problems.Count); Problems = ("$seconds s, ServiceNow $primaryHits, standby $standbyHits. " + ($problems -join '; ')) }
            continue
        }
        $state = if ($c.On -eq 'primary') { 'mock-failover-primary' } else { 'mock-failover-standby' }
        $res = Test-Job $c.Name $a.jobId $p.ExitCode $on $state -NoLogs:([bool]$c.Steps)
        if ($c.DownMidJob) {
            # The job carries on through the outage and reports everything afterwards, in order:
            # every event number from 1 up, none missing (the outbox).
            # (A variable first: Windows PowerShell passes a JSON array down a pipeline as one object.)
            $evs = Get-NimLabEvents -MockBase $on -JobId $a.jobId
            $seqs = @($evs | ForEach-Object { [int]$_.seq })
            $missing = @(1..([int]($seqs | Measure-Object -Maximum).Maximum) | Where-Object { $_ -notin $seqs })
            if ($missing.Count) { $problems += "events lost in the outage: seq $($missing -join ', ')" }
            if ($p.ExitCode -ne 0) { $problems += "bootstrap exit $($p.ExitCode)" }
            $outage = if ($c.Outage) { $c.Outage } else { $OutageSeconds }
            if ($seconds -lt $outage) { $problems += "finished in $seconds s, inside the $outage s outage" }
        }
        if ($problems.Count) { $res.Passed = $false }
        $res.Problems = "$seconds s, ServiceNow $primaryHits, standby $standbyHits. " + ((@($res.Problems) + $problems | Where-Object { $_ }) -join '; ')
        $results += $res
        }
        catch {
            # A case that cannot even be checked (no job, no events) is a failed case, not the end of the run.
            $results += [pscustomobject]@{ Path = $c.Name; JobId = $(if ($a) { $a.jobId }); BootstrapExit = $(if ($p) { $p.ExitCode }); Events = 0
                Passed = $false; Problems = ("ServiceNow $primaryHits, standby $standbyHits. " + ((@($problems) + $_.Exception.Message) -join '; ')) }
        }
        finally { Set-NimLabFault -MockBase $MockBase -Mode none | Out-Null }
    }
    }
    finally { foreach ($m in $startedMocks) { & taskkill.exe /T /F /PID $m 2>&1 | Out-Null } }
}

if ($Path -eq 'Outdated') {
    # ServiceNow no longer serves this boot image: the device must say so plainly and change nothing.
    Invoke-NimLabMock -MockBase $MockBase -Method POST -Path '/lab/settings' -Body @{ minBootImageVersion = '99.0.0' } | Out-Null
    try {
        $serial = "SIMO$stamp"
        $p = Start-Process $ps51 -ArgumentList "$bootArgs -SerialOverride $serial" -Wait -PassThru -NoNewWindow
        $log = Get-ChildItem (Join-Path $simDir 'work\Logs') -Filter 'nimbus-*.log' | Sort-Object LastWriteTime | Select-Object -Last 1
        $splash = Get-Content (Join-Path $simDir 'work\splash.json') -Raw | ConvertFrom-Json
        $said = [string]$splash.detail
        $ok = $p.ExitCode -eq 1 -and $said -like '*out of date*'
        $results += [pscustomobject]@{ Path = 'Outdated boot image'; JobId = ''; BootstrapExit = $p.ExitCode; Events = 0; Passed = $ok; Problems = "splash: $said" }
    }
    finally { Invoke-NimLabMock -MockBase $MockBase -Method POST -Path '/lab/settings' -Body @{ minBootImageVersion = '' } | Out-Null }
}

$results | Format-Table -AutoSize -Wrap | Out-String -Width 220 | Write-Host
if ($results | Where-Object { -not $_.Passed }) { exit 1 }
