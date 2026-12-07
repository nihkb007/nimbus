#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus engine: runs one phase of a job's plan, step by step. Downloaded per job, never baked
    into media.
.DESCRIPTION
    Called by the boot bootstrap (phase winpe) and by Invoke-NimbusFirstBoot.ps1 (phase firstboot).
    Each plan step has a phase (default winpe); this run does only the steps of its phase.
    Percent is counted over every step of the job, so it climbs across both phases.
    The caller passes a context hashtable:
      Plan, Phase, Log(message, level), Api(method, path, body), Event(phase, step, status,
      percent, message, data), LogFile, EngineDir, EngineVersion, ApiBase, JobToken,
      CurrentSeq (scriptblock), TrustCertFile, FirstBoot, and optionally Splash, SplashState,
      SplashLine (the splash; see Update-Splash below).
    The engine sets Context.Restart when a restart step ran; FailureReason, FailureTitle and
    FailedStepId on a failure; StepProgress for handlers (progress inside a step); Variables, the
    task sequence variables (plan.variables plus what the job and device know; see NimbusSteps).
    Steps run only when their "when" condition holds, with {{Name}} filled in from Variables;
    title, detail, done, weight, gate and rail on a step override the built-in wording below.
    Returns $true when every step of the phase succeeded or was allowed to fail.
    Windows PowerShell 5.1 only: no PowerShell 7 syntax.
#>
param(
    [Parameter(Mandatory)] [hashtable] $Context
)
$ErrorActionPreference = 'Stop'
$EngineVersion = '0.14.41'
Import-Module (Join-Path $PSScriptRoot 'NimbusSteps.psm1') -Force

function Write-EngineLog([string] $Message, [string] $Level = 'INFO') { & $Context.Log $Message $Level }

# Splash: the boot image and first boot pass Splash (patch the state), SplashState (read it) and
# SplashLine (add a line to the splash log). Every call is optional.
function Update-Splash([hashtable] $Patch) { if ($Context.Splash) { & $Context.Splash $Patch } }
function Add-SplashLine([string] $Text) { if ($Context.SplashLine) { & $Context.SplashLine $Text } }
# What the person at the device reads: a title and a sentence while a step runs, and a log line
# when it is done (the timeline keeps the technical messages). Weight is the step's share of the
# time, so the ring and the time left follow the clock, not the step count. Restart covers
# Windows' own setup after the restart (about 3.5 minutes in the lab).
$StepText = @{
    'facts'                = @{ title = 'Checking this device'; doing = 'Reading the model, serial number and firmware'; done = 'Checked this device'; weight = 1; rail = 0 }
    'preflight'            = @{ title = 'Checking before the disk is erased'; doing = 'Firmware, the plan, the settings and power'; done = 'Everything checks out'; weight = 1; rail = 0 }
    'partition'            = @{ title = 'Preparing the disk'; doing = 'Erasing the disk and creating the Windows partitions'; done = 'Prepared the disk'; weight = 2; rail = 0 }
    'windows-apply'        = @{ title = 'Installing Windows'; doing = 'Downloading Windows from Microsoft'; done = 'Installed Windows'; weight = 55; rail = 1; gate = 'windows' }
    'drivers'              = @{ title = 'Adding drivers'; doing = 'Adding the driver pack for this model'; done = 'Added the drivers'; weight = 8; rail = 2; gate = 'drivers' }
    'bios-settings'        = @{ title = 'Applying BIOS settings'; doing = 'Setting the BIOS options chosen in the task sequence'; done = 'Applied the BIOS settings'; weight = 6; rail = 2; gate = 'bios' }
    'provisioning-package' = @{ title = 'Preparing Microsoft Entra enrollment'; doing = 'Adding the enrollment package to Windows'; done = 'Prepared Microsoft Entra enrollment'; weight = 3; rail = 3; gate = 'joined' }
    'unattend'             = @{ title = 'Naming this device'; doing = 'Setting the device name, language and time zone'; done = 'Set the device name, language and time zone'; weight = 1; rail = 1 }
    'stage-firstboot'      = @{ title = 'Getting Windows ready to start'; doing = 'Copying the setup files into Windows'; done = 'Copied the setup files into Windows'; weight = 2; rail = 3 }
    'restart'              = @{ title = 'Restarting into Windows'; doing = 'Windows finishes its own setup after the restart'; done = 'Restarting into Windows'; weight = 30; rail = 3 }
    # (A restart at first boot is quicker: the lab sequence sets its own title and weight.)
    'local-admin'          = @{ title = 'Setting up the local administrator'; doing = 'Setting the password from ServiceNow'; done = 'Set up the local administrator'; weight = 2; rail = 3; gate = 'admin' }
    'branding'             = @{ title = 'Applying the company look'; doing = 'Setting the lock screen and wallpaper'; done = 'Set the lock screen and wallpaper'; weight = 1; rail = 3; gate = 'branding' }
    'sign-in-screen'       = @{ title = 'Preparing the sign-in screen'; doing = 'Making sure nobody is shown as signed in'; done = 'Prepared the sign-in screen'; weight = 1; rail = 4 }
    'gate'                 = @{ title = 'Running the final checks'; doing = 'Making sure everything is in place before sign-in'; done = 'Every check passed'; weight = 2; rail = 4 }
    'log-upload'           = @{ title = 'Saving the setup logs'; doing = 'Uploading the logs for IT'; done = 'Saved the setup logs'; weight = 1; rail = 4 }
    'appx-remove'          = @{ title = 'Removing built-in apps'; doing = 'Removing the apps this device does not need'; done = 'Removed the built-in apps'; weight = 2; rail = 1 }
    'registry'             = @{ title = 'Applying settings'; doing = 'Writing the task sequence settings into Windows'; done = 'Applied the settings'; weight = 1; rail = 3 }
    'run-script'           = @{ title = 'Running a setup script'; doing = 'Running a script from the task sequence'; done = 'Ran the setup script'; weight = 2; rail = 3 }
    'wait'                 = @{ title = 'Waiting'; doing = ''; done = 'Finished waiting'; weight = 1 }
    'secure-erase'         = @{ title = 'Wiping the drives'; doing = 'Erasing every internal drive, then checking it'; done = 'Wiped every internal drive'; weight = 40; rail = 1; gate = 'wiped' }
    'power-off'            = @{ title = 'Turning off'; doing = 'The wipe is recorded; this device turns off'; done = 'Turned off'; weight = 1; rail = 4 }
    'windows-update'       = @{ title = 'Updating Windows'; doing = 'Installing the latest updates from Windows Update'; done = 'Windows is up to date'; weight = 25; rail = 4; gate = 'updates' }
    'offline-domain-join'  = @{ title = 'Joining the company domain'; doing = 'Preparing the domain join for Windows setup'; done = 'Prepared the domain join'; weight = 1; rail = 3; gate = 'domain' }
    'secret-check'         = @{ title = 'Checking access'; doing = 'Checking access to ServiceNow'; done = 'Checked access to ServiceNow'; weight = 1 }
    'office-install'       = @{ title = 'Installing Microsoft 365 Apps'; doing = 'Starting the Microsoft 365 Apps install; it carries on while setup continues'; done = 'Microsoft 365 Apps are installing'; weight = 2; rail = 3; gate = 'office' }
    'intune-app'           = @{ title = 'Installing company apps'; doing = 'Installing an app from the task sequence'; done = 'Installed the app'; weight = 3; rail = 3; gate = 'apps' }
    'dashboard'            = @{ title = 'Preparing the dashboard'; doing = 'Getting the dashboard and its automatic sign-in ready'; done = 'Dashboard ready to set up'; weight = 1; rail = 4; gate = 'dashboard' }
    'secure-client'        = @{ title = 'Setting up Cisco Secure Client'; doing = 'Installing the VPN and its profile'; done = 'Set up Cisco Secure Client'; weight = 3; rail = 3; gate = 'vpn' }
}
function Get-Friendly($Step) {
    # The built-in wording for the step type, with the task sequence's own wording on top.
    $base = $StepText[[string]$Step.type]
    if (-not $base) { $base = @{ title = [string]$Step.name; doing = ''; done = "Finished: $($Step.name)"; weight = 2 } }
    $f = @{}; foreach ($k in $base.Keys) { $f[$k] = $base[$k] }
    if ($Step.title) { $f.title = [string]$Step.title }
    if ($null -ne $Step.detail) { $f.doing = [string]$Step.detail }
    if ($Step.done) { $f.done = [string]$Step.done }
    if ($null -ne $Step.weight) { $f.weight = [double]$Step.weight }
    if ($Step.gate) { $f.gate = [string]$Step.gate }
    if ($null -ne $Step.rail) { $f.rail = [int]$Step.rail }
    return $f
}
function Get-VarValue([string] $Name, $Default) {
    if ($vars -and $vars.ContainsKey($Name) -and "$($vars[$Name])" -ne '') { return $vars[$Name] }
    return $Default
}
function Get-AutoRetries($Step) {
    # How often a failed step tries again by itself before it asks IT.
    if ($Step.params -and $null -ne $Step.params.retries -and $null -ne ($Step.params.retries -as [int])) { return [math]::Max(0, [int]$Step.params.retries) }
    if ([string]$Step.type -in 'preflight', 'restart', 'power-off', 'wait') { return 0 }
    $n = (Get-VarValue 'NimbusAutoRetries' 2) -as [int]
    if ($null -ne $n) { return [math]::Max(0, $n) }
    return 2
}
function Set-GateItem([string] $Key, [string] $Icon, [string] $Detail) {
    if (-not $Key -or -not $Context.SplashState) { return }
    $gate = @((& $Context.SplashState).gate)
    $item = $gate | Where-Object { $_.key -eq $Key } | Select-Object -First 1
    if (-not $item) { return }
    $item.icon = $Icon
    if ($Detail) { $item.detail = $(if ($Detail.Length -gt 90) { $Detail.Substring(0, 87) + '...' } else { $Detail }) }
    Update-Splash @{ gate = $gate }
}
function Get-SecondsPerWeight([double] $DoneWeight, [double] $TotalWeight) {
    # NimbusSecondsPerWeight (7 s) until a quarter of the job is done (12 minutes in the lab),
    # then the pace this device has actually shown since the job started.
    try {
        $st = if ($Context.SplashState) { & $Context.SplashState } else { $null }
        $started = if ($st) { $st.started } else { $null }
        # The Windows download is the network's pace, not the device's (Nick, 2026-10-20: "saying 25 minutes remaining" after a
        # capped download, with 11 minutes of local steps left): its time and weight are left out of the pace for the steps after it.
        $exS = [double]$(if ($st -and $st.paceExcludeSeconds) { $st.paceExcludeSeconds } else { 0 }); $exW = [double]$(if ($st -and $st.paceExcludeWeight) { $st.paceExcludeWeight } else { 0 })
        $local = $DoneWeight - $exW
        if ($started -and $DoneWeight / $TotalWeight -ge 0.25 -and $local -gt 0.05 * $TotalWeight) {
            $elapsed = ((Get-Date).ToUniversalTime() - ([datetime]$started).ToUniversalTime()).TotalSeconds - $exS
            if ($elapsed -gt 0) { return [math]::Max(1.0, [math]::Min(60.0, $elapsed / $local)) }
        }
    }
    catch { }
    return $script:DefaultPace
}

$phase = if ($Context.Phase) { $Context.Phase } else { 'winpe' }
$eventPhase = if ($phase -eq 'firstboot') { 'firstboot' } else { 'engine' }
if (-not $Context.ContainsKey('Secrets')) { $Context.Secrets = @{} }
$Context.EngineVersion = $EngineVersion
if (-not $Context.EngineDir) { $Context.EngineDir = $PSScriptRoot }
# Cancel at the device within seconds in the boot image, during a step too (0.14.2 waited for Apply Windows to end): the steps' waits
# end on the cancel file and the watch stops their long-running child processes (Start-NimbusCancelWatch). First boot has none.
if ($phase -eq 'winpe' -and $Context.SplashFile) {
    # It asks ServiceNow too (GET job/{id}/control every NimbusControlCheckSeconds, 60; 0 turns it off), so a job cancelled there while
    # it images stops within a minute (laptop (81c): a batch's Cancel One and Cancel Batch with stopRunning).
    $controlUri = $null; $controlSeconds = 60
    if ($Context.ApiBase -and $Context.JobToken -and $Context.Plan -and $Context.Plan.jobId) { $controlUri = ([string]$Context.ApiBase).TrimEnd('/') + "/job/$([Uri]::EscapeDataString([string]$Context.Plan.jobId))/control" }
    if ($Context.Variables -and [string]$Context.Variables['NimbusControlCheckSeconds'] -match '^\d+$') { $controlSeconds = [double]$Context.Variables['NimbusControlCheckSeconds'] }
    try { [void](Start-NimbusCancelWatch -SplashFile ([string]$Context.SplashFile) -ControlUri $controlUri -Token ([string]$Context.JobToken) -ControlSeconds $controlSeconds) } catch { Write-EngineLog "The cancel watch did not start: $($_.Exception.Message)" 'WARN' }
}

$plan = $Context.Plan
$all = @($plan.steps)
# Checks before the wipe (docs/06-failure-modes.md, section 2) go in front of the first step that
# erases the disk, in every sequence that has one.
$all = @(Add-NimbusPreflightStep $all)
# Task sequence variables: first boot brings the boot image's back (Context.Variables); the
# device's own values are refreshed in every phase.
$vars = if ($Context.Variables -is [hashtable]) { $Context.Variables } else { Get-NimbusVariableTable $plan }
try { $device = Get-NimbusDeviceVariables; foreach ($k in $device.Keys) { if (-not $vars.ContainsKey($k)) { $vars[$k] = $device[$k] } } }
catch { Write-EngineLog "Could not read the device variables: $($_.Exception.Message)" 'WARN' }
$vars['Phase'] = $phase
$Context.Variables = $vars
$script:DefaultPace = 7.0
if ($vars['NimbusSecondsPerWeight'] -as [double]) { $script:DefaultPace = [math]::Max(1.0, [double]$vars['NimbusSecondsPerWeight']) }
$stepPhase = { param($s) if ($s.phase) { $s.phase } else { 'winpe' } }
$mine = @(for ($i = 0; $i -lt $all.Count; $i++) { if ((& $stepPhase $all[$i]) -eq $phase) { $i } })
$later = @($all | Where-Object { $phase -eq 'winpe' -and (& $stepPhase $_) -eq 'firstboot' }).Count

Write-EngineLog "Engine $EngineVersion, phase $phase, job $($plan.jobId): $($mine.Count) of $($all.Count) step(s)"

# Freeze watch (0.14.23, IMG0001380: silent from the start of s2, no logs, until lost contact 30 minutes later): in the boot image a thread
# of this process tells ServiceNow when a step has not moved for NimbusFreezeMinutes (10), with the log's last lines (Start-NimbusFreezeWatch).
# Every log line is a heartbeat, besides the module's waits and progress. Never holds up the job: a watch that does not start is only logged.
if ($phase -eq 'winpe' -and $Context.IsWinPE -and $Context.ApiBase -and $Context.JobToken -and $plan.jobId) {
    try {
        $freezeMinutes = [double](Get-VarValue 'NimbusFreezeMinutes' 10); if ($freezeMinutes -lt 1) { $freezeMinutes = 10 }
        # The plan's freeze block (HANDOFF (58c), settings nimbus.freeze.restart and restart_minutes): when to report, whether and when to
        # restart by itself, and the steps this job already restarted for (never twice). A lab twin may restart sooner to prove it.
        $fz = $plan.freeze
        # The plan's default (Settings), unless the task sequence sets its own NimbusFreezeMinutes (0.14.28: the plan's 10 overrode a lab
        # twin's 2 on IMG0001412).
        if ($fz -and ($fz.reportMinutes -as [double]) -ge 1 -and -not (($vars['NimbusFreezeMinutes'] -as [double]) -ge 1)) { $freezeMinutes = [double]$fz.reportMinutes }
        $restartMinutes = 0.0
        if ($fz -and [string]$fz.restart -match '^(true|1)$') { $restartMinutes = [math]::Max(15.0, [double]$(if ($fz.restartMinutes -as [double]) { $fz.restartMinutes } else { 20 })) }
        if ([string]$vars['LabVirtual'] -eq 'true' -and ($vars['NimbusLabFreezeRestartMinutes'] -as [double]) -ge 1) { $restartMinutes = [double]$vars['NimbusLabFreezeRestartMinutes'] }
        $restartedSteps = @($(if ($fz) { @($fz.restartedSteps) }) | Where-Object { $_ } | ForEach-Object { [string]$_ })
        [void](Start-NimbusFreezeWatch -ApiBase ([string]$Context.ApiBase) -JobId ([string]$plan.jobId) -Token ([string]$Context.JobToken) -LogFile ([string]$Context.LogFile) -FrozenMinutes $freezeMinutes -SplashFile ([string]$Context.SplashFile) `
            -RestartMinutes $restartMinutes -RestartedSteps $restartedSteps)
        if ($restartMinutes -gt 0) { Write-EngineLog "Self-restart on: a step stuck for $restartMinutes minutes restarts the device once$(if ($restartedSteps.Count) { " (already restarted for: $($restartedSteps -join ', '))" })" }
        $beatLog = $Context.Log; $beatSeq = $Context.CurrentSeq
        $Context.Log = { param($m, $l = 'INFO') & $beatLog $m $l; Update-NimbusBeat -Seq $(if ($beatSeq) { try { & $beatSeq } catch { $null } }) }.GetNewClosure()
        Write-EngineLog "Freeze watch on: a step quiet for $freezeMinutes minutes is reported with the log's last lines"
    }
    catch { Write-EngineLog "The freeze watch did not start: $($_.Exception.Message)" 'WARN' }
}

# The splash footer names the boot image a tech holds (build.json beside the bootstrap, X:\Nimbus), not
# the bootstrap's own version: a 1.3.0 stick used to say "boot 0.6.0".
if ($phase -eq 'winpe') {
    try {
        $build = [IO.File]::ReadAllText((Join-Path (Split-Path (Split-Path $PSScriptRoot)) 'build.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json
        if ($build.version) { Update-Splash @{ version = "Nimbus $EngineVersion | boot image $($build.version)" } }
    } catch { }
}

# The splash ships with the engine: first boot copies the engine's viewer into Windows (stage
# first boot takes Context.SplashDir), and in the boot image it takes over from the stick's.
$engineSplash = Join-Path $PSScriptRoot 'Splash'
if ($phase -eq 'winpe' -and (Test-Path (Join-Path $engineSplash 'Show-NimbusSplash.ps1'))) {
    $imageSplash = $Context.SplashDir
    $Context.SplashDir = $engineSplash
    if ($Context.IsWinPE -and $Context.SplashFile) {
        try { Write-EngineLog "Splash viewer: $(Switch-NimbusSplashViewer -From $imageSplash -To $engineSplash -StateFile $Context.SplashFile)" }
        catch { Write-EngineLog "The engine's splash could not take over: $($_.Exception.Message)" 'WARN' }
    }
}
# The ready check lists only what this device does, from the start (Nick, 2026-10-25: a hybrid job showed "Joined to Microsoft
# Entra" above the domain until the Entra step was reached and skipped). A row goes when every step behind it is switched off or
# its condition does not hold, judged with the variables known now and in that step's own phase. A condition that cannot be decided
# yet keeps its row (the step skips it later, as before).
if ($Context.SplashState) {
    try {
        $byKey = @{}
        foreach ($s in $all) { $g = (Get-Friendly $s).gate; if ($g) { if (-not $byKey.ContainsKey($g)) { $byKey[$g] = @() }; $byKey[$g] += $s } }
        $notHere = @(foreach ($g in @($byKey.Keys)) {
            $live = @($byKey[$g] | Where-Object {
                if ($_.disabled -eq $true) { return $false }
                $v = $vars.Clone(); $v['Phase'] = & $stepPhase $_
                try { [bool](Test-NimbusCondition $_.when $v) } catch { $true }
            })
            if (-not $live.Count) { $g }
        })
        $rows = @(@((& $Context.SplashState).gate) | Where-Object { $_ })
        $left = @($rows | Where-Object { $notHere -notcontains [string]$_.key })
        if ($left.Count -ne $rows.Count) { Update-Splash @{ gate = $left }; Write-EngineLog "Ready check rows this device does not need: $($notHere -join ', ')" }
    }
    catch { Write-EngineLog "Could not trim the ready check: $($_.Exception.Message)" 'WARN' }
}
# Where this run starts: after a restart at first boot, at the first step not done yet, so the
# percent never goes back.
$doneBefore = @($Context.DoneSteps)
$firstTodo = @($mine | Where-Object { $doneBefore -notcontains $all[$_].id })
$startAt = if ($firstTodo.Count) { $firstTodo[0] } elseif ($mine.Count) { $mine[0] } else { 0 }
$startWeight = 0.0; $allWeight = 0.0
for ($k = 0; $k -lt $all.Count; $k++) { $w = [double](Get-Friendly $all[$k]).weight; $allWeight += $w; if ($mine.Count -and $k -lt $startAt) { $startWeight += $w } }
& $Context.Event $eventPhase $null 'started' ([int][math]::Floor(100 * $startWeight / [math]::Max(1.0, $allWeight))) "Engine $EngineVersion started ($phase)" @{ engineVersion = $EngineVersion }

# First boot: the Entra enrollment package staged in WinPE goes in before anything else, now that Windows has the device's name.
# A hybrid job's domain join waits for the local administrator (joinAt first-boot): when that is already done (a restart, or IT
# skipped it) or the plan sets none, it happens now and first boot restarts; the enrollment package waits until the join is in.
$joinWaits = $Context.FirstBoot -and (Test-Path (Join-Path $env:ProgramData 'Nimbus\odj.pending'))
if ($joinWaits) {
    $adminStep = @($all | Where-Object { $_.type -eq 'local-admin' -and $_.disabled -ne $true -and (& $stepPhase $_) -eq 'firstboot' }) | Select-Object -First 1
    if (-not $adminStep -or @($Context.DoneSteps) -contains $adminStep.id) {
        try {
            if (Invoke-NimbusPendingJoin $Context) {
                & $Context.Event $eventPhase $null 'info' $null 'Joined the domain (the join file); restarting so it takes effect' @{ domainJoin = 'applied' }
                Add-SplashLine 'Joined the domain'
                $Context.RestartNow = $true
                Update-Splash @{ title = 'Restarting to finish setting up'; detail = 'The domain join takes effect at this restart. Setup continues by itself afterwards.' }
                return $true
            }
        }
        catch {
            & $Context.Event $eventPhase $null 'failed' $null "Domain join failed: $($_.Exception.Message)" @{}
            $Context.FailureReason = $_.Exception.Message; $Context.FailureTitle = 'Joining the domain'
            return $false
        }
    }
}
if ($Context.FirstBoot -and -not $joinWaits) {
    try { $enrolled = Invoke-NimbusPendingEnrollment $Context; if ($null -ne $enrolled) { Add-SplashLine $(if ($enrolled) { 'Joined Microsoft Entra; Intune enrollment under way' } else { 'The enrollment package did not apply' }) } }
    catch { Write-EngineLog "Enrollment package: $($_.Exception.Message)" 'WARN' }
    # The first Intune check-in runs alongside the steps (the drivers take minutes), asked for at every first boot start until it
    # has happened, so the ready check normally finds it done instead of waiting for it (IMG0001071 waited 12 min). No enrollment: nothing.
    try { if (-not (Get-NimbusIntuneSync).synced) { Start-NimbusIntuneSync } } catch { Write-EngineLog "Intune sync request: $($_.Exception.Message)" 'WARN' }
}
$failed = $false
$done = @($Context.DoneSteps)
$weights = @($all | ForEach-Object { [double](Get-Friendly $_).weight })
$totalWeight = [math]::Max(1.0, ($weights | Measure-Object -Sum).Sum)
# Where the boot image phase ends: what the splash in Windows shows until first boot starts.
$winpeEnd = 0.0
for ($k = 0; $k -lt $all.Count; $k++) { if ((& $stepPhase $all[$k]) -eq 'winpe') { $winpeEnd = 0.0; for ($j = 0; $j -le $k; $j++) { $winpeEnd += $weights[$j] } } }
$Context.WinPEEndPercent = [int][math]::Floor(100 * $winpeEnd / $totalWeight)
# Past runs (plan.timing.stepSeconds from ServiceNow: each step's usual seconds on the last finished jobs of this sequence, this model's
# first): a step with a usual time gets it for its creep and the time left, the others their weight at the device's pace (Get-SecondsPerWeight).
$usualSeconds = @{}
$ts = $(if ($plan.timing) { $plan.timing.stepSeconds })
$pairs = @($(if ($ts -is [Collections.IDictionary]) { foreach ($k in @($ts.Keys)) { , @([string]$k, $ts[$k]) } } elseif ($ts) { foreach ($pr in @($ts.PSObject.Properties)) { , @([string]$pr.Name, $pr.Value) } }))
# A value that is not a number of seconds (0 to 6 hours) is left out on its own; the other steps keep theirs.
foreach ($pair in $pairs) { $v = 0.0; if ([double]::TryParse([string]$pair[1], [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$v) -and $v -gt 0 -and $v -le 21600) { $usualSeconds[$pair[0]] = $v } }
function Get-StepSeconds([int] $K, [double] $Pace) {
    $id = [string]$all[$K].id
    if ($usualSeconds.ContainsKey($id)) { return $usualSeconds[$id] }
    return $weights[$K] * $Pace
}
function Get-SecondsFrom([int] $K, [double] $Pace) { $t = 0.0; for ($j = $K; $j -lt $all.Count; $j++) { $t += Get-StepSeconds $j $Pace }; return $t }
if ($usualSeconds.Count) { Write-EngineLog "Usual step times from past runs: $($usualSeconds.Count) of $($all.Count) steps" }
# Handlers report progress inside their step as a fraction (0 to 1), optionally with a sentence.
# With CreepTo the splash also moves on by itself towards that fraction over the expected time,
# for work that reports no progress, so the ring never sits still.
$stepWeight = @{ before = 0.0; after = 0.0; total = $totalWeight; spw = 7.0; stepId = $null; phase = $eventPhase; detail = ''; posted = [datetime]::MinValue; postedPct = -1; postedDetail = ''
    shown = 0.0; creepFrom = 0.0; creepTo = 0.0; creepSeconds = 0.0; creepStart = [datetime]::MinValue; creepEta = -1.0
    stepSeconds = 0.0; secondsAfter = 0.0 }
# The time left the device screen shows (Get-EtaText in Show-NimbusSplash.ps1): counts down within the creep, never below the time
# the steps after it need. ServiceNow gets it with each started and progress event (etaSeconds) to show on the job page.
$Context.EtaSeconds = {
    $w = $stepWeight
    if ($w.creepEta -lt 0 -or $w.creepStart -eq [datetime]::MinValue) { return $null }
    $elapsed = ((Get-Date) - $w.creepStart).TotalSeconds
    return [int][math]::Max(0, [math]::Max($w.creepEta - $w.creepSeconds, $w.creepEta - $elapsed))
}.GetNewClosure()
$splashCall = $Context.Splash
$postEvent = $Context.Event
$Context.StepWeight = $stepWeight
$Context.StepProgress = {
    # -StepSecondsLeft: a step that measures its own pace (n of N done) says how long it still
    # needs; the creep and "time left" use that instead of the step's weight.
    param([double] $Fraction, [double] $CreepTo = -1, [string] $Detail, [double] $StepSecondsLeft = -1)
    Update-NimbusBeat
    $w = $stepWeight
    $span = $w.after - $w.before
    $pct = [int][math]::Floor(100 * ($w.before + $span * $Fraction) / $w.total)
    # ServiceNow sees what the device shows (laptop, 2026-10-12: the device said 74%, drivers 91 of 119, while ServiceNow said 70%,
    # 33 of 119): the same overall percent and line as a progress event, at most one every 10 s and only when something changed.
    if ($Detail) { $w.detail = $Detail }
    # What the ring shows (laptop, 2026-10-12: device 15%, ServiceNow 8% during a slow download): the splash also creeps towards the
    # step's expected end and keeps the higher value, so the measured percent or the creep's place now, whichever is higher; never
    # back, never past the step's end.
    $now = Get-Date
    $shown = [double]$pct
    # The splash's own curve (Get-Creep in Show-NimbusSplash.ps1): eased out, to 90% of the way, so ServiceNow shows the number the screen does
    # (Nick, 2026-10-20: "always 2-5% off when downloading"; this was a straight line, behind the screen early in each step).
    if ($w.creepSeconds -gt 0) { $x = [math]::Min(1.0, ($now - $w.creepStart).TotalSeconds / $w.creepSeconds); $shown = [math]::Max($shown, $w.creepFrom + ($w.creepTo - $w.creepFrom) * 0.9 * (1 - (1 - $x) * (1 - $x))) }
    $shown = [math]::Max($w.shown, [math]::Min($shown, 100 * $w.after / $w.total)); $w.shown = $shown
    $postPct = [int][math]::Floor($shown)
    if ($postEvent -and $w.stepId -and ($now - $w.posted).TotalSeconds -ge 3 -and ($postPct -ne $w.postedPct -or $w.detail -ne $w.postedDetail)) {
        $w.posted = $now; $w.postedPct = $postPct; $w.postedDetail = $w.detail
        $left = & $Context.EtaSeconds
        try { & $postEvent $w.phase $w.stepId 'progress' $postPct ([string]$w.detail) $(if ($null -ne $left) { @{ etaSeconds = $left } } else { @{} }) } catch { }
    }
    if ($CreepTo -ge 0) {
        # The ring's new creep starts where it is now (Show-NimbusSplash): kept here so the next post knows where the ring is.
        $cs = [math]::Max(5.0, $w.stepSeconds * ($CreepTo - $Fraction))
        if ($StepSecondsLeft -ge 0) { $cs = [math]::Max(5.0, $StepSecondsLeft) }
        $w.creepFrom = $shown; $w.creepTo = 100 * ($w.before + $span * $CreepTo) / $w.total; $w.creepSeconds = $cs; $w.creepStart = $now
        $w.creepEta = $w.secondsAfter + $w.stepSeconds * (1 - $Fraction)
        if ($StepSecondsLeft -ge 0) { $w.creepEta = $StepSecondsLeft + $w.secondsAfter }
    }
    if (-not $splashCall) { return }
    $patch = @{ percent = $pct }
    if ($Detail) { $patch.detail = $Detail }
    if ($CreepTo -ge 0) {
        $seconds = [math]::Max(5.0, $w.stepSeconds * ($CreepTo - $Fraction))
        $eta = $w.secondsAfter + $w.stepSeconds * (1 - $Fraction)
        if ($StepSecondsLeft -ge 0) { $seconds = [math]::Max(5.0, $StepSecondsLeft); $eta = $StepSecondsLeft + $w.secondsAfter }
        $patch.creep = @{ key = [guid]::NewGuid().ToString('n').Substring(0, 12); to = 100 * ($w.before + $span * $CreepTo) / $w.total
            seconds = [int]$seconds; eta = [int]$eta }
    }
    & $splashCall $patch
}.GetNewClosure()

function Invoke-StepTries($Step, $Handler, [int] $FirstAttempt, $Friendly, $Percent) {
    # Self-healing (Nick, 2026-10-09: "self reliant and self healing ... with little human interaction"): a failed step
    # tries again by itself (after 60 s, then 300 s) before it asks IT. Not for checks whose answer cannot change by
    # waiting (preflight, a refusal), nor restarts and power-off. NimbusAutoRetries (default 2) and NimbusAutoRetrySeconds
    # ("60,300") set it; a step's own params.retries wins. -FirstAttempt: the try to start at (2 after a failed background run).
    # Returns the handler's result, or throws its last error.
    $retries = Get-AutoRetries $Step
    $delays = @(([string](Get-VarValue 'NimbusAutoRetrySeconds' '60,300')) -split ',' | ForEach-Object { [int]$_ } | Where-Object { $_ -ge 0 })
    if (-not $delays.Count) { $delays = @(60, 300) }
    # A download that keeps getting further (0.14.32, IMG0001418: a 786 MB package at a site doing 0.3 MB/s): a try that failed with more
    # kept than the try before (Get-NimbusKeptMB, its pieces stay for the next try) does not count against the retries, so a slow line
    # just takes longer instead of stopping for IT; at most NimbusDownloadExtraTries (6) such tries in all, so it can never loop forever.
    $extraMax = (Get-VarValue 'NimbusDownloadExtraTries' 6) -as [int]; if ($null -eq $extraMax -or $extraMax -lt 0) { $extraMax = 6 }
    $extra = 0; $lastKept = 0
    for ($attempt = $FirstAttempt; ; $attempt++) {
        $Context.Attempt = $attempt; $Context.FailData = $null
        try { return (& $Handler $Step $Context) }
        catch {
            $why = $_.Exception.Message
            # Cancelled at the device: never tried again (the engine takes the cancel).
            if ($phase -eq 'winpe' -and (Test-NimbusCancelRequested)) { throw }
            if ($why -match "^(Refusing|Nothing was erased|This step runs at first boot only|The (domain's|device's) password rules)") { throw }
            $kept = Get-NimbusKeptMB $why
            $going = $null -ne $kept -and $kept -gt $lastKept -and $extra -lt $extraMax
            if ($null -ne $kept) { $lastKept = [math]::Max($lastKept, $kept) }
            if ($going) { $extra++ }
            elseif ($attempt - $extra -gt $retries) { throw }
            $wait = $(if ($going) { $delays[0] } else { $delays[[math]::Min($attempt - $extra - 1, $delays.Count - 1)] })
            $tryText = $(if ($going) { "try $($attempt + 1); the download is getting further, $kept MB kept" } else { "try $($attempt + 1) of $($retries + 1 + $extra)" })
            Write-EngineLog "Step $($Step.id) failed (try $attempt): $why; trying again in $wait s ($tryText)" 'WARN'
            & $Context.Event $eventPhase $Step.id 'info' $Percent "Failed, trying again by itself in $wait s ($tryText): $why" @{ attempt = $attempt; retryInSeconds = $wait; error = $why; keptMB = $kept; goingOn = $going }
            Update-Splash @{ detail = "That did not work yet, so it tries again by itself in $(if ($wait -ge 120) { "$([math]::Round($wait / 60)) minutes" } else { "$wait seconds" }), or as soon as the network is back." }
            $why2 = Wait-NimbusRetry -Seconds $wait -ApiBase ([string]$Context.ApiBase)
            if ($why2 -eq 'cancelled') { Assert-NimbusNotCancelled }
            if ($why2 -eq 'network') { Write-EngineLog "The network is back; trying step $($Step.id) again now" }
            $healed = $(if ($Context.IsWinPE -or $Context.FirstBoot) { Repair-NimbusNetwork } else { $null })
            if ($healed) { Write-EngineLog "Before try $($attempt + 1): $healed" }
            & $Context.Event $eventPhase $Step.id 'started' $Percent "$($Step.name) (try $($attempt + 1))" @{}
            Update-Splash @{ detail = $Friendly.doing }
        }
    }
}

# Steps started in the background at first boot (Nick, 2026-11-12: "These imaging times are horrible"): the BitLocker script runs
# beside the next steps and the ready check's own waits instead of before them.
$pending = New-Object System.Collections.Generic.List[object]
function Complete-PendingSteps {
    <# Waits for every step started in the background and reports each on its own step, as if it had run in place: its result, exit code
       and variables decide exactly as in the foreground (Complete-NimbusBackgroundStep). A failed background run was its first try: it is
       run again in the foreground with the step's own self-healing tries (Invoke-StepTries from try 2). Returns $false when one failed for
       good and does not continue on error (FailureReason, FailureTitle and FailedStepId then name it), else $true. -AtReady (the ready
       check's wait only, never a restart's or the end of a run): a BitLocker script is waited for only until BitLocker is on and
       encrypting, and the ready watch reports the rest after Ready (Complete-NimbusBackgroundStep). #>
    param([switch] $AtReady)
    $allOk = $true
    foreach ($p in $pending.ToArray()) {
        $s = $p.step; $f = $p.friendly
        Update-Splash @{ detail = "Waiting for $($s.name) to finish" }
        Write-EngineLog "Waiting for step $($s.id) ($($s.name)), started in the background"
        $res = $null; $err = $null
        try { $res = Complete-NimbusBackgroundStep -Context $Context -Step $s -AtReady:$AtReady }
        catch {
            $err = $_.Exception.Message
            $retries = Get-AutoRetries $s
            if ($retries -ge 1) {
                $delays = @(([string](Get-VarValue 'NimbusAutoRetrySeconds' '60,300')) -split ',' | ForEach-Object { [int]$_ } | Where-Object { $_ -ge 0 })
                $wait = $(if ($delays.Count) { $delays[0] } else { 60 })
                Write-EngineLog "Step $($s.id) failed in the background (try 1 of $($retries + 1)): $err; trying again in the foreground in $wait s" 'WARN'
                & $Context.Event $eventPhase $s.id 'info' $null "Failed in the background, trying again by itself in $wait s (try 2 of $($retries + 1)): $err" @{ attempt = 1; retryInSeconds = $wait; error = $err; background = $true }
                [void](Wait-NimbusRetry -Seconds $wait -ApiBase ([string]$Context.ApiBase))
                & $Context.Event $eventPhase $s.id 'started' $null "$($s.name) (try 2)" @{}
                $Context.Foreground = [string]$s.id
                try { $res = Invoke-StepTries $s $p.handler 2 $f $null; $err = $null } catch { $err = $_.Exception.Message } finally { $Context.Foreground = $null }
            }
        }
        [void]$pending.Remove($p)
        if ($null -eq $err) {
            if ($res.Variables) { foreach ($k in $res.Variables.Keys) { $vars[$k] = $res.Variables[$k] } }
            Write-EngineLog "Step $($s.id) done (it ran in the background): $($res.Message)"
            & $Context.Event $eventPhase $s.id 'succeeded' $null $res.Message $res.Data
            Add-SplashLine $(if ($res.Friendly) { [string]$res.Friendly } else { $f.done })
            Set-GateItem $f.gate $(if ($res.GateIcon) { [string]$res.GateIcon } else { 'ok' }) $res.GateDetail
            if ($Context.OnStepDone) { & $Context.OnStepDone $s.id }
            continue
        }
        $msg = "Step $($s.id) failed: $err"
        Write-EngineLog $msg 'ERROR'
        $failData = $(if ($Context.FailData -is [hashtable]) { $Context.FailData } else { @{} }); $Context.FailData = $null
        & $Context.Event $eventPhase $s.id 'failed' $null $msg $failData
        Add-SplashLine "Error: $err"
        Set-GateItem $f.gate 'bad' $err
        if (-not $s.continueOnError -and $allOk) {
            $Context.FailureReason = "$($s.name) failed: $err"; $Context.FailureTitle = $f.title; $Context.FailedStepId = $s.id
            $allOk = $false
        }
    }
    return $allOk
}

# Undo before the wipe (0.14.28, HANDOFF (58h), Nick's approved mockup): until the first step that erases (partition, secure-erase,
# user-capture) starts, the boot screen shows the name, site and sequence with "Press B to go back" (Show-NimbusSplash: undo); B ends the
# job as "Changed at the device before the wipe" and the bootstrap goes back to its menu (Stop-NimbusDeviceCancel, Context.Undo).
$eraseTypes = 'partition', 'secure-erase', 'user-capture'
$undoOpen = $false
$firstErase = $null
# Only when the bootstrap can go back to its menu and the job was picked there (Context.CanUndo, start screens 0.9.22): an older stick's
# bootstrap, an assignment, a claim or a restart pickup never shows it (0.14.29; 0.14.28 offered it to any boot image job).
if ($phase -eq 'winpe' -and -not $Context.Wiped -and $Context.CanUndo) {
    # A step this run will do: not done, switched on, its condition holding with the variables known now (one not decided yet counts).
    $runsNow = {
        param($st)
        if ($done -contains $st.id -or $st.disabled -eq $true) { return $false }
        $rv = $vars.Clone(); $rv['Phase'] = $phase
        try { [bool](Test-NimbusCondition $st.when $rv) } catch { $true }
    }
    $firstErase = @($mine | Where-Object { [string]$all[$_].type -in $eraseTypes -and (& $runsNow $all[$_]) }) | Select-Object -First 1
    if ($null -ne $firstErase) {
        # The bar under it runs out as the erase is due (the mockup): the steps before it at their usual times (plan.timing), else by
        # weight at the starting pace. Seconds from now, never a clock time (the boot image's clock can be hours off).
        $undoSecs = 0.0
        foreach ($k in $mine) { if ($k -ge $firstErase) { break }; if (& $runsNow $all[$k]) { $undoSecs += Get-StepSeconds $k $script:DefaultPace } }
        $undoSecs = [int][math]::Round([math]::Min(120.0, [math]::Max(5.0, $undoSecs)))
        Update-Splash @{ undo = @{ name = [string]$plan.device.name; site = [string]$plan.device.site; sequence = [string]$plan.sequence.name; seconds = $undoSecs } }
        $undoOpen = $true
    }
}

# By index, so a step IT asks to retry (Wait-NimbusEngineIT, boot image) runs again in place.
for ($mi = 0; $mi -lt $mine.Count; $mi++) {
    # Between steps nothing can be stuck in one (the freeze watch is quiet until the next step starts).
    Update-NimbusBeat -Clear
    $i = $mine[$mi]
    $planned = $all[$i]
    # The undo box goes away as the first erase step comes up, before anything of it runs (and also when its condition then skips it):
    # from here a cancel is a real one. A B pressed just before is still taken as an undo below (Context.Wiped is not set yet).
    if ($undoOpen -and $i -ge $firstErase) { Update-Splash @{ undo = $null }; $undoOpen = $false }
    # First boot resumes after restarts: steps already done (or skipped by IT) are not run again.
    if ($done -contains $planned.id) { continue }
    # Cancelled at the device (Nick, 2026-11-12: "how do i cancel an image if i selected wrong?"): the boot screen's Esc and confirm leave
    # the cancel file; between steps the job ends here, says so, and the device restarts into Nimbus (Stop-NimbusDeviceCancel).
    if ($phase -eq 'winpe' -and (Test-NimbusDeviceCancel ([string]$Context.SplashFile))) {
        [void](Stop-NimbusDeviceCancel -Context $Context -NextStepId ([string]$planned.id))
        return $false
    }
    $before = 0.0; for ($k = 0; $k -lt $i; $k++) { $before += $weights[$k] }
    $after = $before + $weights[$i]
    $percentBefore = [int][math]::Floor(100 * $before / $totalWeight)
    $percentAfter = [int][math]::Floor(100 * $after / $totalWeight)
    # A step ServiceNow switched off for this job (laptop, 2026-10-10: past the Intune test limit the joins come with disabled and
    # skipReason) is passed like a condition that does not hold, its reason on the timeline and on the device screen. Its type need
    # not be one this engine knows.
    if ($planned.disabled -eq $true) {
        $reason = $(if ($planned.skipReason) { [string]$planned.skipReason } else { 'switched off in the task sequence' })
        Write-EngineLog "Step $($planned.id) ($($planned.type)) skipped: $reason"
        & $Context.Event $eventPhase $planned.id 'skipped' $percentAfter "Skipped: $reason" @{ skipReason = $reason }
        Add-SplashLine "Skipped $($planned.name): $reason"
        Update-Splash @{ percent = $percentAfter }
        $skipGate = (Get-Friendly $planned).gate
        if ($skipGate -and $Context.SplashState) {
            $left = @(@((& $Context.SplashState).gate) | Where-Object { $_.key -ne $skipGate })
            Update-Splash @{ gate = $left }
        }
        if ($Context.OnStepDone) { & $Context.OnStepDone $planned.id }
        continue
    }
    # The task sequence's condition, then its variables filled in. A condition that does not hold
    # skips the step (its share of the ring is simply passed); a missing variable fails it.
    try {
        if (-not (Test-NimbusCondition $planned.when $vars)) {
            $why = ($planned.when | ConvertTo-Json -Depth 5 -Compress)
            Write-EngineLog "Step $($planned.id) ($($planned.type)) skipped: condition $why not met"
            # The condition also as data (0.8.1), so the job page can word it without reading the message.
            & $Context.Event $eventPhase $planned.id 'skipped' $percentAfter "Skipped: condition not met ($why)" @{ when = $planned.when }
            Update-Splash @{ percent = $percentAfter }
            # Its ready check row (if any) goes: the check lists only what this device does.
            $skipGate = (Get-Friendly $planned).gate
            if ($skipGate -and $Context.SplashState) {
                $left = @(@((& $Context.SplashState).gate) | Where-Object { $_.key -ne $skipGate })
                Update-Splash @{ gate = $left }
            }
            if ($Context.OnStepDone) { & $Context.OnStepDone $planned.id }
            continue
        }
        $step = Resolve-NimbusStep $planned $vars
    }
    catch {
        $step = $planned
        $friendly = Get-Friendly $planned
        $msg = "Step $($planned.id) could not start: $($_.Exception.Message)"
        Write-EngineLog $msg 'ERROR'
        & $Context.Event $eventPhase $planned.id 'failed' $percentBefore $msg @{}
        Add-SplashLine "Error: $($_.Exception.Message)"
        $Context.FailureReason = "$($planned.name): $($_.Exception.Message)"
        $Context.FailureTitle = $friendly.title
        $Context.FailedStepId = $planned.id
        if (-not $planned.continueOnError) { $failed = $true; break }
        continue
    }
    $friendly = Get-Friendly $step
    $handler = Get-NimbusStepHandler $step.type
    if (-not $handler) {
        $msg = "Unknown step type '$($step.type)'"
        Write-EngineLog $msg 'ERROR'
        & $Context.Event $eventPhase $step.id 'failed' $percentBefore $msg @{}
        Add-SplashLine "Error: $msg"
        $Context.FailureReason = "$($step.name): $msg"
        $Context.FailureTitle = $friendly.title
        if (-not $step.continueOnError) { $failed = $true; break }
        continue
    }
    # The apps fetched ahead (started after Windows was applied) are finished before first boot is staged and the boot image restarts.
    if (-not $Context.FirstBoot -and $step.type -in 'stage-firstboot', 'restart' -and $Context.AppPrestage) {
        $ahead = @(Wait-NimbusAppPrestage $Context)
        foreach ($l in $ahead) { Write-EngineLog "Fetched ahead: $l" }
        if ($ahead.Count) { & $Context.Event $eventPhase $null 'info' $percentBefore ('Apps fetched ahead for first boot: ' + ($ahead -join '; ')) @{ fetchedAhead = $ahead } }
        if ($phase -eq 'winpe' -and (Test-NimbusDeviceCancel ([string]$Context.SplashFile))) { [void](Stop-NimbusDeviceCancel -Context $Context -NextStepId ([string]$planned.id)); return $false }
    }
    Write-EngineLog "Step $($step.id) ($($step.type)): $($step.name)"
    $stepStartedAt = Get-Date
    $spw = Get-SecondsPerWeight $before $totalWeight
    $stepSecs = Get-StepSeconds $i $spw
    $stepEta = [int](Get-SecondsFrom $i $spw)
    & $Context.Event $eventPhase $step.id 'started' $percentBefore $step.name @{ etaSeconds = $stepEta }
    Update-NimbusBeat -Step ([string]$step.id) -Name ([string]$step.name) -Seq $(if ($Context.CurrentSeq) { try { & $Context.CurrentSeq } catch { $null } })
    # Lab only (a lab twin sets LabVirtual, real sequences never do): stop here for good, as IMG0001380 did, to prove the freeze watch.
    if ($phase -eq 'winpe' -and [string]$vars['LabVirtual'] -eq 'true' -and [string]$vars['NimbusLabFreezeAtStep'] -eq [string]$step.id) {
        Write-EngineLog "Lab: stopping in step $($step.id) on purpose (NimbusLabFreezeAtStep) to prove the freeze watch" 'WARN'
        while ($true) { [System.Threading.Thread]::Sleep(60000) }
    }
    $stepWeight.before = $before; $stepWeight.after = $after; $stepWeight.spw = $spw
    $stepWeight.stepSeconds = [double]$stepSecs; $stepWeight.secondsAfter = [double](Get-SecondsFrom ($i + 1) $spw)
    $stepWeight.stepId = $step.id; $stepWeight.detail = $friendly.doing; $stepWeight.posted = Get-Date; $stepWeight.postedPct = $percentBefore; $stepWeight.postedDetail = $friendly.doing
    # The step-start creep below, as the splash runs it.
    $stepWeight.shown = [math]::Max([double]$stepWeight.shown, [double]$percentBefore); $stepWeight.creepFrom = [double]$percentBefore; $stepWeight.creepTo = 100 * $after / $totalWeight
    $stepWeight.creepSeconds = [double]([int]$stepSecs); $stepWeight.creepStart = Get-Date; $stepWeight.creepEta = [double]$stepEta
    $splash = @{ title = $friendly.title; detail = $friendly.doing; percent = $percentBefore
        creep = @{ key = [string]$step.id; to = 100 * $after / $totalWeight; seconds = [int]$stepSecs; eta = $stepEta } }
    if ($null -ne $friendly.rail) { $splash.phase = $friendly.rail }
    Update-Splash $splash
    Set-GateItem $friendly.gate 'run' $null
    try {
        $result = Invoke-StepTries $step $handler 1 $friendly $percentBefore
        # Started in the background (first boot: the BitLocker script, Invoke-StepRunScript): the next steps run meanwhile. Not done yet:
        # the ready check (or a restart, or the end of this run) waits for it and reports it on its own step (Complete-PendingSteps).
        if ($Context.FirstBoot -and $result -is [hashtable] -and $result.Pending) {
            Write-EngineLog "Step $($step.id) runs in the background: $($result.Message)"
            & $Context.Event $eventPhase $step.id 'info' $percentAfter $result.Message $result.Data
            Update-Splash @{ percent = $percentAfter }
            Add-SplashLine $(if ($result.Friendly) { [string]$result.Friendly } else { "Started $($step.name) in the background" })
            $pending.Add(@{ step = $step; handler = $handler; friendly = $friendly })
            continue
        }
        # The ready check passes only once every step started in the background has finished and passed (their waits overlapped its own).
        # One that failed for good stops the job at that step (FailedStepId), so Retry runs it again and Skip passes it; the ready check
        # then runs again either way, in full (it is not done). Never a failed event for the ready check itself (IMG0001306: "s18 failed"
        # made the ready check the failed step, so Skip would have skipped it): an info on it says what it waits for.
        if ($Context.FirstBoot -and $step.type -eq 'gate' -and $pending.Count -and -not (Complete-PendingSteps -AtReady)) {
            Write-EngineLog "Ready check $($step.id) not finished: step $($Context.FailedStepId) failed in the background; the job stops at that step" 'ERROR'
            & $Context.Event $eventPhase $step.id 'info' $percentBefore "The ready check runs again once $($Context.FailedStepId) is retried or skipped: $($Context.FailureReason)" @{ waitedFor = [string]$Context.FailedStepId }
            $failed = $true; break
        }
        # Handlers may hand values to later steps (facts, scripts): they become variables.
        if ($result.Variables) { foreach ($k in $result.Variables.Keys) { $vars[$k] = $result.Variables[$k] } }
        # A step that spans restarts (windows-update) is not done yet: first boot restarts and runs it again.
        if ($Context.FirstBoot -and $result.Again) {
            Write-EngineLog "Step $($step.id) carries on after a restart: $($result.Message)"
            & $Context.Event $eventPhase $step.id 'info' $percentBefore $result.Message $result.Data
            if ($result.Friendly) { Add-SplashLine $result.Friendly }
            # A restart would cut a background step short: it finishes first.
            if ($pending.Count -and -not (Complete-PendingSteps)) { $failed = $true; break }
            $Context.RestartNow = $true
            Update-Splash @{ title = 'Restarting to finish setting up'; detail = 'Setup continues by itself after the restart.' }
            break
        }
        Write-EngineLog "Step $($step.id) done: $($result.Message)"
        # The Windows download step's time and weight, kept out of the pace estimate (Get-SecondsPerWeight); carried to first boot with the splash.
        if ($step.type -eq 'windows-apply' -and $Context.SplashState) { try { $ps = & $Context.SplashState; Update-Splash @{ paceExcludeSeconds = [double]$ps.paceExcludeSeconds + ((Get-Date) - $stepStartedAt).TotalSeconds; paceExcludeWeight = [double]$ps.paceExcludeWeight + ($after - $before) } } catch { } }
        & $Context.Event $eventPhase $step.id 'succeeded' $percentAfter $result.Message $result.Data
        # Windows is on the disk and its download is over: first boot's app packages are fetched now, beside the rest of the boot image's
        # steps, so first boot does not wait for them (the ConfigMgr client's 786 MB took 2 minutes there).
        if (-not $Context.FirstBoot -and $step.type -eq 'windows-apply') {
            try { $n = Start-NimbusAppPrestage $Context $all; if ($n) { Write-EngineLog "Fetching $n app package(s) ahead for first boot, beside the next steps" } }
            catch { Write-EngineLog "Apps not fetched ahead (first boot downloads them): $($_.Exception.Message)" 'WARN' }
        }
        # A restart's time comes after it "finishes" (Windows sets itself up): the ring stays put
        # and creeps, and first boot picks up from the end of the boot image phase.
        if ($step.type -ne 'restart') { Update-Splash @{ percent = $percentAfter } }
        Add-SplashLine $(if ($result.Friendly) { $result.Friendly } else { $friendly.done })
        # A step may leave its ready check row waiting (drivers staged for Windows).
        Set-GateItem $friendly.gate $(if ($result.GateIcon) { [string]$result.GateIcon } else { 'ok' }) $result.GateDetail
        if ($Context.OnStepDone) { & $Context.OnStepDone $step.id }
        # The local administrator is set: a hybrid job's domain join goes in now (joinAt first-boot) and first boot restarts so it
        # takes effect, before any domain policy can apply (IMG0001133).
        if ($Context.FirstBoot -and $step.type -eq 'local-admin' -and (Test-Path (Join-Path $env:ProgramData 'Nimbus\odj.pending'))) {
            if (Invoke-NimbusPendingJoin $Context) {
                & $Context.Event $eventPhase $null 'info' $percentAfter 'Joined the domain (the join file) after the local administrator was set; restarting so it takes effect' @{ domainJoin = 'applied' }
                Add-SplashLine 'Joined the domain'
                $result.RestartAfter = $true
            }
        }
        # A restart at first boot (a restart step, or a step that needs one): the step is recorded as
        # done first, so after the restart first boot carries on with the next step.
        if ($Context.FirstBoot -and ($Context.RestartNow -or $result.RestartAfter)) {
            # A restart would cut a background step short: it finishes first.
            if ($pending.Count -and -not (Complete-PendingSteps)) { $Context.RestartNow = $false; $failed = $true; break }
            $Context.RestartNow = $true
            Update-Splash @{ title = 'Restarting to finish setting up'; detail = 'Setup continues by itself after the restart.' }
            break
        }
    }
    catch {
        # Cancelled at the device while the step ran (its work was stopped, so it ended with an error): the cancel, never a failure.
        if ($phase -eq 'winpe' -and (Test-NimbusDeviceCancel ([string]$Context.SplashFile))) {
            Write-EngineLog "Step $($step.id) stopped: cancelled at the device ($($_.Exception.Message))" 'WARN'
            $Context.FailData = $null
            [void](Stop-NimbusDeviceCancel -Context $Context -NextStepId ([string]$step.id))
            return $false
        }
        $msg = "Step $($step.id) failed: $($_.Exception.Message)"
        Write-EngineLog $msg 'ERROR'
        # What a handler left for its failed event (Context.FailData: the drivers it was adding), once.
        $failData = $(if ($Context.FailData -is [hashtable]) { $Context.FailData } else { @{} }); $Context.FailData = $null
        & $Context.Event $eventPhase $step.id 'failed' $percentBefore $msg $failData
        Add-SplashLine "Error: $($_.Exception.Message)"
        Set-GateItem $friendly.gate 'bad' $_.Exception.Message
        $Context.FailureReason = "$($step.name) failed: $($_.Exception.Message)"
        $Context.FailureTitle = $friendly.title
        $Context.FailedStepId = $step.id
        if (-not $step.continueOnError) {
            # Boot image: IT answers here, so Retry runs this step again and Skip goes on with everything this run has (the disk,
            # Windows, the downloads), whatever start screens the stick has. Abort and a cancelled job end the run as before.
            if ($Context.IsWinPE -and -not $Context.FirstBoot -and [string](Get-VarValue 'NimbusEngineWaitsForIT' 'true') -notmatch '^(false|0|no)$') {
                $answer = Wait-NimbusEngineIT -Context $Context -Phase $eventPhase -StepId $step.id -Title $friendly.title -Reason $Context.FailureReason
                if ($answer -eq 'device-cancel') { [void](Stop-NimbusDeviceCancel -Context $Context -NextStepId ([string]$step.id)); return $false }
                if ($answer -eq 'retry') {
                    Write-EngineLog "IT asked to try step $($step.id) again"
                    Add-SplashLine "IT asked to try $($step.name) again"
                    $Context.FailureReason = $null; $Context.FailedStepId = $null
                    $mi--; continue
                }
                if ($answer -eq 'skip') {
                    Write-EngineLog "IT skipped step $($step.id)"
                    & $Context.Event $eventPhase $step.id 'skipped' $percentAfter 'Skipped by IT; the job goes on from here' @{ skippedBy = 'it' }
                    Add-SplashLine "IT skipped $($step.name)"
                    Set-GateItem $friendly.gate 'ok' 'Skipped by IT'
                    Update-Splash @{ percent = $percentAfter }
                    $Context.FailureReason = $null; $Context.FailedStepId = $null
                    if ($Context.OnStepDone) { & $Context.OnStepDone $step.id }
                    continue
                }
            }
            $failed = $true; break
        }
    }
}

# The cancel watch ends with the steps (a cancel after this is the bootstrap's).
if ($phase -eq 'winpe') {
    # What the watch's control check saw, in the log (the first try read ServiceNow's answer wrongly and nothing said so).
    $cw = $global:NimbusCancelWatch
    if ($cw -and $cw.State) { Write-EngineLog "Control checks while the steps ran: $([int]$cw.State.ControlChecks), errors $([int]$cw.State.ControlErrors), last answer '$([string]$cw.State.LastControl)'" }
    Stop-NimbusCancelWatch; Stop-NimbusFreezeWatch
}
if ($undoOpen) { Update-Splash @{ undo = $null } }
# Nothing started in the background is left running when this run ends (a failure elsewhere, or no ready check after it): it is
# waited for and reported on its own step. The first failure stays the one the job stops at.
if ($pending.Count) {
    $firstFailure = @{ reason = $Context.FailureReason; title = $Context.FailureTitle; step = $Context.FailedStepId }
    $backgroundOk = Complete-PendingSteps
    if ($failed) { $Context.FailureReason = $firstFailure.reason; $Context.FailureTitle = $firstFailure.title; $Context.FailedStepId = $firstFailure.step }
    elseif (-not $backgroundOk) { $failed = $true }
}
if ($failed) {
    # The step the job stopped at, as the boot image's wait for IT says it (Wait-NimbusEngineIT: data.failedStep on the step-less failure).
    $stopData = @{}; if ($Context.FailedStepId) { $stopData.failedStep = [string]$Context.FailedStepId }
    & $Context.Event $eventPhase $null 'failed' $null "Engine stopped on a failed step ($phase)" $stopData
    Write-EngineLog 'Engine finished with a failure' 'ERROR'
    return $false
}
if ($Context.RestartNow) {
    # A restart would cut a Microsoft 365 Apps install short, and after it first boot runs before sign-in, where Click-to-Run does
    # not install (IMG0001142: it did nothing there for 45 minutes; the same install took 22 minutes in the setup session): an
    # install the Office step started finishes first. The ready check reads how it went (Wait-NimbusOffice keeps the result).
    if ($Context.FirstBoot -and (Test-Path (Join-Path $env:ProgramData 'Nimbus\Office\state.json'))) {
        Update-Splash @{ title = 'Finishing Microsoft 365 Apps'; detail = 'Microsoft 365 Apps finishes installing before the restart. Setup continues by itself afterwards.' }
        $office = Wait-NimbusOffice -Context $Context
        if ($office) { Write-EngineLog "Microsoft 365 Apps before the restart: $(if ($office.ok) { "installed in $($office.minutes) min" } else { $office.why })" $(if ($office.ok) { 'INFO' } else { 'WARN' }) }
        Update-Splash @{ title = 'Restarting to finish setting up'; detail = 'Setup continues by itself after the restart.' }
    }
    # With the step's id: a milestone, not the end of the phase.
    & $Context.Event $eventPhase $step.id 'info' $null 'Restarting; setup carries on after the restart' @{}
    Write-EngineLog 'Restarting; first boot continues after the restart'
    return $true
}
if ($later) {
    & $Context.Event $eventPhase $null 'info' $null "The boot image part is done; $later more step$(if ($later -ne 1) { 's' }) run in Windows" @{}
    Write-EngineLog 'Boot image phase finished'
    return $true
}
if ($Context.DeferFinish) {
    # First boot runs before Windows setup ends; the ready watch posts the final event.
    & $Context.Event $eventPhase $null 'info' $null 'First boot finished; waiting for Windows setup to finish' @{}
    Write-EngineLog 'Engine finished; the ready watch finishes the job'
    return $true
}
& $Context.Event $eventPhase $null 'succeeded' 100 'All steps finished' @{}
Write-EngineLog 'Engine finished'
return $true
