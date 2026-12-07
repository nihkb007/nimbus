#Requires -Version 5.1
<#
.SYNOPSIS
    One lab run: boots a Nimbus ISO in a NIMTEST VM from its clean snapshot and follows a walk-up
    job end to end against the lab mock.
.DESCRIPTION
    Follows the job the way ServiceNow sees it (the mock's claims, job state and events), so it does
    not depend on the VM's serial console; the serial log is kept for diagnosis.
    -Path Assigned: assigns the VM's serial first; the boot image counts down and starts. With
      -CancelFirst, presses Esc in the countdown, expects the job cancelled and a claim code, then
      claims that.
    -Path Claim: nothing assigned; claims the code the device shows, like a tech in ServiceNow.
    -Sequence imaging: wipes the VM disk, applies Windows, ejects the ISO for the restart and follows
      first boot to the end.
    -Standby: ServiceNow is down. Starts the standby mock (StandbyBase, its own state), makes the
      primary mock answer 503, and runs the job on the standby: the boot image must move there after
      failoverSeconds (boot\config\lab.json) and the whole job, first boot included, must stay there.
    -OutageAtStep s6: ServiceNow goes down (503) for OutageSeconds when that step starts, mid-job.
      The job must carry on and every boot image event must arrive afterwards, none missing (the
      outbox; from "Stage first boot" on it crosses the restart in outbox.json). The ISO is ejected
      when the outage starts, as the boot image phase's end is only reported after it.
    Checks the timeline (Test-NimLabTimeline), keeps screenshots, the serial log and a report in
    <LabDir>\runs\<time>-<vm>-<path>, and powers the VM off. Exit code 0 only when everything passed.
.EXAMPLE
    powershell -File lab\Invoke-NimbusLabRun.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab `
        -IsoPath C:\Users\you\Documents\Nimbus\Build\boot\Nimbus-Boot-0.1.0-lab-2023.iso -Path Assigned -Sequence imaging
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $IsoPath,
    [ValidateSet('Assigned', 'Claim')] [string] $Path = 'Claim',
    [switch] $CancelFirst,
    [ValidateSet('skeleton', 'imaging')] [string] $Sequence = 'skeleton',
    [string] $VMName = 'NIMTEST-01',
    [string] $Serial = 'NIMTEST0001',
    [string] $MockBase = 'https://127.0.0.1:8787',
    [int] $BootTimeoutMinutes = 8,
    [int] $JobTimeoutMinutes = 15,
    [switch] $LeaveRunning,
    # Opens a VirtualBox window to watch the run. Do not type into it: Esc cancels a countdown.
    [switch] $Visible,
    # Wait this long after the claim code appears before claiming, so the splash shows it like a
    # tech would see it (default 30 s on visible runs). The QR is then decoded from the screenshot.
    [int] $ClaimDelaySeconds = -1,
    # Lab experiments: a JSON file with the job's steps instead of the mock's sequence.
    [string] $StepsFile,
    # The task sequence's Windows release for this job (OSDWindowsRelease), e.g. 25H2.
    [string] $WindowsRelease,
    [switch] $Standby,
    [string] $OutageAtStep,
    # The ISO stays in after the boot image phase, like a USB stick left in: the device must still
    # boot Windows (one-time boot) and never start over.
    [switch] $KeepIso,
    # Power off the VM when this step starts, then power it on again (ISO still in): the job must
    # pick up again for the same job, never a second hello.
    [string] $PowerCutAtStep,
    [int] $PowerCutDelaySeconds = 5,
    # With -PowerCutAtStep: before powering on again, clear the firmware's BootNext and BootOrder so
    # it boots the boot media (like a USB stick first in the boot order, or a firmware that ignores
    # the one-time boot). A job staged for first boot must still end up in Windows.
    [switch] $ForceMediaBoot,
    # Start the VM with its clock this many days off (negative: in the past), like a dead clock battery.
    [int] $ClockOffsetDays,
    [int] $OutageSeconds = 90,
    [string] $StandbyBase = 'https://127.0.0.1:8791',
    # Serve the engine from this folder (with its engine.json) instead of the repo's; the mock must
    # not be running yet.
    [string] $EngineDir,
    [string] $ToolsDir = (Join-Path (Split-Path $LabDir) 'tools\azurite')
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1') -Force
if ($Sequence -eq 'imaging' -and -not $PSBoundParameters.ContainsKey('JobTimeoutMinutes')) { $JobTimeoutMinutes = 90 }

$runDir = Join-Path $LabDir ("runs\{0}-{1}-{2}-{3}" -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $VMName, $Path, $Sequence)
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$serialLog = Join-Path $LabDir "vms\$VMName\serial.log"
$report = [ordered]@{ vm = $VMName; iso = $IsoPath; path = $Path; sequence = $Sequence; cancelFirst = [bool]$CancelFirst
    started = (Get-Date).ToString('o'); steps = @(); passed = $false }
function Add-Step([string] $Text) {
    $line = '{0} {1}' -f (Get-Date -Format 'HH:mm:ss'), $Text
    Write-Host $line
    $report.steps += $line
}
function Wait-Until([scriptblock] $Condition, [int] $Seconds, [string] $Failure, [int] $Every = 5) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        $r = & $Condition
        if ($r) { return $r }
        Start-Sleep -Seconds $Every
    }
    throw $Failure
}
function Get-JobState([string] $Id) { (Invoke-NimLabMock -MockBase $MockBase -Path "/lab/jobs/$Id").state }
function Get-Final([string] $Id, [string] $Phase, [switch] $JobEnd) {
    # The end of a phase (no step: succeeded, or info when a later phase continues), or with
    # -JobEnd only the job's final succeeded event. Throws on a failure that stops the job.
    $ev = Get-NimLabEvents -MockBase $MockBase -JobId $Id
    $fail = $ev | Where-Object { $null -eq $_.step -and $_.status -eq 'failed' } | Select-Object -First 1
    if ($fail) { throw "Job failed: $($fail.phase): $($fail.message)" }
    $statuses = if ($JobEnd) { @('succeeded') } else { @('succeeded', 'info') }
    return $ev | Where-Object { $_.phase -eq $Phase -and $null -eq $_.step -and $_.status -in $statuses } | Select-Object -First 1
}
function Complete-Claim {
    # [datetime] turns the mock's UTC time into local time; compare both in UTC.
    $claim = Wait-Until { Get-NimLabClaims -MockBase $MockBase -Serial $Serial | Where-Object { ([datetime]$_.created).ToUniversalTime() -gt $script:bootedUtc } | Select-Object -First 1 } `
        ($BootTimeoutMinutes * 60) "No claim code within $BootTimeoutMinutes min"
    Add-Step "Device shows claim code $($claim.code)"
    $delay = if ($ClaimDelaySeconds -ge 0) { $ClaimDelaySeconds } elseif ($Visible) { 30 } else { 0 }
    if ($delay) { Start-Sleep -Seconds $delay }
    $shot = Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'claim.png')
    $decoder = Join-Path $PSScriptRoot 'tools\qr-decode.js'
    if ($delay -and $shot -and (Test-Path (Join-Path $ToolsDir 'node_modules\jsqr'))) {
        # The tech's view: scan the QR on the device's own screen.
        $scanned = & node $decoder $ToolsDir $shot 2>$null
        $expected = ('https://10.0.2.2:{0}/lab/claim?code=' -f ([Uri]$MockBase).Port) + ($claim.code -replace '-', '')
        if ($scanned -ne $expected) { throw "The claim QR on the VM screen reads '$scanned', expected $expected" }
        Add-Step "Scanned the QR on the VM screen: $scanned"
    }
    $job = Invoke-NimLabClaim -MockBase $MockBase -Code $claim.code -Sequence $Sequence -Steps $script:steps -Variables $script:jobVariables
    Add-Step "Claimed as a tech: job $($job.jobId)"
    return $job.jobId
}

$shotTimer = $null
# ForEach-Object unrolls: Windows PowerShell's ConvertFrom-Json returns a JSON array as one object.
$script:jobVariables = if ($WindowsRelease) { @{ OSDWindowsRelease = $WindowsRelease } } else { $null }
$script:steps = if ($StepsFile) { @([IO.File]::ReadAllText($StepsFile).TrimStart([char]0xFEFF) | ConvertFrom-Json | ForEach-Object { $_ }) } else { $null }
try {
    Initialize-NimLabTrust -CertFile (Join-Path $LabDir 'certs\nimbus-lab.cer')
    if (Start-NimLabMock -LabDir $LabDir -MockBase $MockBase -EngineDir $EngineDir) { Add-Step "Started the lab mock$(if ($EngineDir) { " (engine from $EngineDir)" })" }
    elseif ($EngineDir) { throw 'The lab mock is already running, so it cannot serve -EngineDir; stop it first' }
    $stateName = 'mock'
    if ($Standby) {
        if (Start-NimLabMock -LabDir $LabDir -MockBase $StandbyBase -StateName 'mock-standby') { Add-Step 'Started the standby mock' }
        $script:primaryBase = $MockBase
        Set-NimLabFault -MockBase $script:primaryBase -Mode down | Out-Null
        $script:primaryHits = Get-NimLabApiHits -MockBase $script:primaryBase
        Add-Step "ServiceNow (the primary mock) is down: every device call gets 503"
        # From here on the job lives on the standby, as ServiceNow's would on ServiceNow.
        $MockBase = $StandbyBase
        $stateName = 'mock-standby'
        $report.standby = $StandbyBase
    }
    if ($Path -eq 'Assigned') {
        $assigned = New-NimLabAssignment -MockBase $MockBase -Serial $Serial -CountdownSeconds $(if ($CancelFirst) { 60 } else { 10 }) -Sequence $Sequence -Steps $script:steps -Variables $script:jobVariables
        $report.assignedJobId = $assigned.jobId
        Add-Step "Assigned ${Serial}: job $($assigned.jobId)"
    }

    Reset-NimLabVM -Name $VMName
    Set-NimLabVMIso -Name $VMName -IsoPath $IsoPath
    if ($ClockOffsetDays) {
        # Machine settings come back with the snapshot, so this lasts for this run only.
        $vbm = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
        cmd /c "`"$vbm`" modifyvm $VMName --bios-system-time-offset $([long]$ClockOffsetDays * 86400000) >nul 2>&1"
        if ($LASTEXITCODE -ne 0) { throw 'Could not set the VM clock offset' }
        Add-Step "VM clock set $ClockOffsetDays day(s) off"
    }
    $script:bootedUtc = (Get-Date).ToUniversalTime()
    Start-NimLabVM -Name $VMName -SerialLog $serialLog -Visible:$Visible
    Add-Step "Booting $VMName from $(Split-Path $IsoPath -Leaf)"

    # Screenshots every 20 s in the background, for the report and for debugging hangs.
    $shotTimer = Start-Job -ArgumentList (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1'), $VMName, $runDir -ScriptBlock {
        param($module, $vm, $dir)
        Import-Module $module
        $i = 0
        while ($true) {
            Start-Sleep -Seconds 20
            $i++
            try { Save-NimLabScreenshot -Name $vm -Path (Join-Path $dir ('screen-{0:000}.png' -f $i)) | Out-Null } catch { }
        }
    }

    if ($Path -eq 'Assigned') {
        Wait-Until { (Get-JobState $assigned.jobId) -ne 'Assigned' } ($BootTimeoutMinutes * 60) "The device did not pick up the assignment within $BootTimeoutMinutes min" | Out-Null
        Add-Step 'Device said hello and shows the assignment countdown'
        if ($CancelFirst) {
            Start-Sleep -Seconds 3
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'countdown.png') | Out-Null
            Send-NimLabEscape -Name $VMName
            Wait-Until { (Get-JobState $assigned.jobId) -eq 'Cancelled' } 60 'Esc did not cancel the assigned job' | Out-Null
            Add-Step 'Esc cancelled the assigned job; the device asks again'
            $jobId = Complete-Claim
        }
        else { $jobId = $assigned.jobId }
    }
    else { $jobId = Complete-Claim }
    $report.jobId = $jobId

    Wait-Until { Get-NimLabEvents -MockBase $MockBase -JobId $jobId | Where-Object { $_.phase -eq 'boot' -and $_.status -eq 'started' } } 120 'The device did not start the job' | Out-Null
    Add-Step 'Job started on the device'
    if ($PowerCutAtStep) {
        $cutAt = Wait-Until { @(Get-NimLabEvents -MockBase $MockBase -JobId $jobId | ForEach-Object { $_ } | Where-Object { $_.step -eq $PowerCutAtStep -and $_.status -eq 'started' }) | Select-Object -First 1 } 3600 "Step $PowerCutAtStep never started" 2
        # (A variable first: Windows PowerShell passes a JSON array down a pipeline as one object.)
        $evNow = Get-NimLabEvents -MockBase $MockBase -JobId $jobId
        $lastSeq = [int](@($evNow | ForEach-Object { [int]$_.seq }) | Measure-Object -Maximum).Maximum
        Start-Sleep -Seconds $PowerCutDelaySeconds
        Stop-NimLabVM -Name $VMName
        Add-Step "Power cut at step $PowerCutAtStep"
        Start-Sleep -Seconds 5
        if ($ForceMediaBoot) {
            $vbm = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
            # Through cmd: Windows PowerShell turns a native tool's stderr into a terminating error.
            $present = @(cmd /c "`"$vbm`" modifynvram $VMName listvars 2>nul" | ForEach-Object { ("$_" -split '\s+')[0] })
            foreach ($var in 'BootNext', 'BootOrder') {
                if ($var -notin $present) { continue }
                cmd /c "`"$vbm`" modifynvram $VMName deletevar --name $var --owner-uuid 8be4df61-93ca-11d2-aa0d-00e098032b8c >nul 2>&1"
                if ($LASTEXITCODE -ne 0) { throw "Could not clear the firmware's $var" }
            }
            Add-Step 'Cleared the firmware BootNext and BootOrder: the next boot is the boot media'
        }
        Start-NimLabVM -Name $VMName -SerialLog $serialLog -Visible:$Visible
        Add-Step 'Powered on again (boot media still in)'
        if ($cutAt.phase -eq 'firstboot') {
            # In Windows: the first boot task starts again and carries on (steps done are not run again).
            Wait-Until { @(Get-NimLabEvents -MockBase $MockBase -JobId $jobId | ForEach-Object { $_ } | Where-Object { $_.phase -eq 'firstboot' -and [int]$_.seq -gt $lastSeq }).Count } 900 'First boot did not carry on after the power cut' 5 | Out-Null
            Add-Step 'First boot carried on after the power cut'
        }
        else {
            $picked = Wait-Until { @(Get-NimLabEvents -MockBase $MockBase -JobId $jobId | ForEach-Object { $_ } | Where-Object { $_.data.resumed -or $_.data.redirected }) } 600 'The device did not pick the job up again after the power cut' 5
            if (@($picked | Where-Object { $_.data.redirected }).Count) { $script:redirected = $true; Add-Step 'The device found its job staged for first boot and restarted into Windows (no hello)' }
            else { Add-Step 'The device found its job on the disk and runs the boot image phase again' }
        }
    }
    if ($OutageAtStep) {
        $outageJob = Start-Job -ArgumentList (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1'), $MockBase, $jobId, $OutageAtStep, $OutageSeconds, (Join-Path $LabDir 'certs\nimbus-lab.cer'), $VMName -ScriptBlock {
            param($module, $base, $id, $step, $seconds, $cert, $vm)
            Import-Module $module
            Initialize-NimLabTrust -CertFile $cert
            while ($true) {
                $evs = Get-NimLabEvents -MockBase $base -JobId $id
                if (@($evs | Where-Object { $_.step -eq $step -and $_.status -eq 'started' }).Count) { break }
                Start-Sleep -Milliseconds 500
            }
            Set-NimLabFault -MockBase $base -Mode down | Out-Null
            Remove-NimLabVMIso -Name $vm
            "down $((Get-Date).ToString('HH:mm:ss'))"
            Start-Sleep -Seconds $seconds
            Set-NimLabFault -MockBase $base -Mode none | Out-Null
            "up $((Get-Date).ToString('HH:mm:ss'))"
        }
        Add-Step "ServiceNow goes down for $OutageSeconds s when step $OutageAtStep starts"
    }
    # After a redirect the boot image phase never reported its end (the power went first).
    if (-not $script:redirected) {
        Wait-Until { Get-Final $jobId 'engine' } ($JobTimeoutMinutes * 60) "Boot image phase did not finish within $JobTimeoutMinutes min" 10 | Out-Null
        Add-Step 'Boot image phase finished'
    }

    if ($Sequence -eq 'imaging') {
        # The lab ISO boots without a prompt: eject it before the restart (10 s) reaches the firmware.
        if ($KeepIso) { Add-Step 'ISO left in (like a USB stick): the device must still boot Windows' }
        else {
            Remove-NimLabVMIso -Name $VMName
            Add-Step 'ISO ejected; the device restarts into Windows'
        }
        Wait-Until { Get-Final $jobId 'firstboot' } ($JobTimeoutMinutes * 60) "First boot did not finish within $JobTimeoutMinutes min" 20 | Out-Null
        Add-Step 'First boot finished; waiting for Windows setup'
        # The ready watch posts the job's final event once Windows setup is done and sign-in is up.
        Wait-Until { Get-Final $jobId 'firstboot' -JobEnd } ($JobTimeoutMinutes * 60) "Windows setup did not finish within $JobTimeoutMinutes min" 20 | Out-Null
        Add-Step 'Ready: Windows setup finished, sign-in screen up'
        Start-Sleep -Seconds 20   # let the sign-in screen settle for the final screenshot
    }

    $events = Get-NimLabEvents -MockBase $MockBase -JobId $jobId
    $events | ConvertTo-Json -Depth 10 | Set-Content (Join-Path $runDir 'events.json') -Encoding UTF8
    $check = Test-NimLabTimeline -Events $events -BlobDir (Join-Path $LabDir "$stateName\blobs\$jobId")
    $report.events = $events.Count
    $report.timelineProblems = $check.Problems
    if (-not $check.Passed) { throw "Timeline check failed: $($check.Problems -join '; ')" }
    $facts = ($events | Where-Object { $_.step -eq 's1' -and $_.status -eq 'succeeded' }).message
    Add-Step "Timeline passed ($($events.Count) events). Device facts: $facts"
    if ($OutageAtStep) {
        $o = @(Receive-Job $outageJob -Wait)
        $bootSeqs = @($events | ForEach-Object { [int]$_.seq } | Where-Object { $_ -lt 1000 })
        $missing = @(1..([int]($bootSeqs | Measure-Object -Maximum).Maximum) | Where-Object { $_ -notin $bootSeqs })
        if ($missing.Count) { throw "Boot image events lost in the outage: seq $($missing -join ', ')" }
        Add-Step "Outage ($($o -join ', ')): all $($bootSeqs.Count) boot image events arrived, none missing"
    }
    if ($Standby) {
        # The device tried ServiceNow first; the whole job (all its events) is on the standby.
        $tried = (Get-NimLabApiHits -MockBase $script:primaryBase) - $script:primaryHits
        if ($tried -lt 1) { throw 'The device never tried ServiceNow before the standby' }
        if (-not ($events | Where-Object { $_.phase -eq 'firstboot' })) { throw 'No first-boot events on the standby' }
        Add-Step "Failover: the device tried ServiceNow $tried time(s), then ran the whole job on the standby, first boot included"
    }
    $report.passed = $true
}
catch {
    $report.error = $_.Exception.Message
    Write-Host "FAILED: $($_.Exception.Message)" -ForegroundColor Red
}
finally {
    if ($script:primaryBase) { try { Set-NimLabFault -MockBase $script:primaryBase -Mode none | Out-Null } catch { } }
    if ($outageJob) { Stop-Job $outageJob -ErrorAction SilentlyContinue; Remove-Job $outageJob -Force -ErrorAction SilentlyContinue; try { Set-NimLabFault -MockBase $MockBase -Mode none | Out-Null } catch { } }
    if ($shotTimer) { Stop-Job $shotTimer; Remove-Job $shotTimer -Force }
    try { Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'screen-final.png') | Out-Null } catch { }
    if (Test-Path $serialLog) { Read-NimLabSerial -SerialLog $serialLog | Set-Content (Join-Path $runDir 'serial.log') -Encoding UTF8 }
    if ($report.jobId) {
        try { Get-NimLabEvents -MockBase $MockBase -JobId $report.jobId | ConvertTo-Json -Depth 10 | Set-Content (Join-Path $runDir 'events.json') -Encoding UTF8 } catch { }
    }
    if (-not $LeaveRunning) { Stop-NimLabVM -Name $VMName }
    $report.finished = (Get-Date).ToString('o')
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $runDir 'report.json') -Encoding UTF8
    Write-Host "Run folder: $runDir"
}
if (-not $report.passed) { exit 1 }
