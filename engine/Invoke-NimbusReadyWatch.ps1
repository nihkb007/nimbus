#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus ready watch: the job's real finish line. Runs as SYSTEM from the "Nimbus Ready Watch"
    task that first boot registers, waits until Windows setup (OOBE) is done and the sign-in screen
    is up, then posts the job's final event and removes the job token, the task and the lab trust.
.DESCRIPTION
    First boot runs before OOBE (from SetupComplete.cmd), so it cannot say when the device is ready
    for its user. This watch can: it starts right away and again after each OOBE restart.
    Gives up after -TimeoutMinutes and reports a failure instead. Windows PowerShell 5.1 only.
#>
param([int] $TimeoutMinutes = 120)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:ProgramData 'Nimbus'
$jobFile = Join-Path $root 'job.json'
$logFile = Join-Path $root 'Logs\ready-watch.log'
$taskName = 'Nimbus Ready Watch'
$outboxFile = Join-Path $root 'outbox.json'
function Write-WatchLog([string] $m) { Add-Content -Path $logFile -Value ('{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $m) -Encoding UTF8 }

function Invoke-WatchApi([string] $Method, [string] $Path, $Body, [switch] $Quick) {
    $uri = $script:Job.apiBase.TrimEnd('/') + "/job/$($script:Job.jobId)/" + $Path.TrimStart('/')
    $p = @{ Method = $Method; Uri = $uri; UseBasicParsing = $true; TimeoutSec = $(if ($Quick) { 15 } else { 60 })
        Headers = @{ Accept = 'application/json'; Authorization = "Bearer $($script:Job.jobToken)" } }
    if ($null -ne $Body) { $p.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 6 -Compress)); $p.ContentType = 'application/json; charset=utf-8' }
    for ($i = 1; ; $i++) {
        try { $r = Invoke-RestMethod @p; if ($null -ne $r -and $r.PSObject.Properties.Name -contains 'result') { $r = $r.result }; return $r }
        catch {
            $status = $null
            if ($_.Exception.Response) { try { $status = [int]$_.Exception.Response.StatusCode } catch { } }
            # A 4xx is an answer; retry only when the service is unreachable or failing, or asks
            # to slow down (429, Retry-After).
            if ($status -eq 429 -and -not $Quick -and $i -lt 20) {
                $wait = 5
                try { $wait = [math]::Min(300, [math]::Max(5, [int]$_.Exception.Response.Headers['Retry-After'])) } catch { }
                Start-Sleep -Seconds $wait; continue
            }
            if (($null -eq $status -or $status -ge 500) -and -not $Quick -and $i -lt 6) { Start-Sleep -Seconds (10 * $i); continue }
            $ex = New-Object System.Exception("API $Method $Path failed: $status $($_.Exception.Message)")
            $ex.Data['Status'] = $status
            throw $ex
        }
    }
}

function Send-WatchEvent([string] $Status, $Percent, [string] $Message, [string] $Step, $Data) {
    # Event numbers continue from first boot; the next free one is kept in job.json. Through the
    # outbox, like first boot: whatever is still waiting goes first.
    $script:Job.seq = [int]$script:Job.seq + 1
    Save-NimbusJsonDurable $jobFile ($script:Job | ConvertTo-Json -Depth 20)
    $script:Outbox.Add(@{ seq = [int]$script:Job.seq; time = (Get-Date).ToUniversalTime().ToString('o'); phase = 'firstboot'
        step = $(if ($Step) { $Step } else { $null }); status = $Status; percent = $Percent; message = $Message; data = $(if ($Data) { $Data } else { @{} }) })
    Send-WatchOutbox
}

function Send-WatchOutbox {
    [void](Send-NimbusOutbox $script:Outbox { param($ev, $quick) Invoke-WatchApi 'POST' 'event' $ev -Quick:$quick } { param($m) Write-WatchLog $m })
    Save-NimbusOutbox $outboxFile $script:Outbox
}

function Wait-WatchOutbox {
    # The device is ready for its user either way; this only reports. While the service is down,
    # try again every 5 minutes for up to NimbusReportHours (default 24), then clean up regardless:
    # the job token does not stay on the device forever.
    $hours = 24
    if ($script:Job.variables -and ($script:Job.variables.NimbusReportHours -as [double])) { $hours = [double]$script:Job.variables.NimbusReportHours }
    $until = (Get-Date).AddHours($hours)
    while ($script:Outbox.Count -and (Get-Date) -lt $until) {
        Write-WatchLog "$($script:Outbox.Count) event(s) waiting for the service; trying again in 5 minutes"
        Start-Sleep -Seconds 300
        Send-WatchOutbox
    }
    if ($script:Outbox.Count) { Write-WatchLog "Gave up reporting after $hours h; $($script:Outbox.Count) event(s) not sent" }
}

function Get-SetupState {
    # The setup flags clear before Windows 11's last OOBE pages (updates, "Please keep your PC on",
    # the account page), which run on the sign-in desktop in CloudExperienceHost (WWAHost). Seen in
    # NIMTEST-01: flags 0 and LogonUI up while OOBE was still updating. So the OOBE UI processes count.
    $s = Get-ItemProperty 'HKLM:\SYSTEM\Setup' -ErrorAction SilentlyContinue
    $watch = 'msoobe', 'WWAHost', 'UserOOBEBroker', 'CloudExperienceHostBroker', 'LogonUI', 'explorer'
    $running = @(Get-Process -Name $watch -ErrorAction SilentlyContinue | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
    $oobeUi = @($running | Where-Object { $_ -in 'msoobe', 'WWAHost', 'UserOOBEBroker' })
    # The setup session first boot signed out (logoffSessions): while any process is left in it, Windows is still signing it out
    # and the screen says "Please wait", even though LogonUI runs.
    # Only in the boot that signed it out: after a restart the number is the sign-in screen's own session (IMG0001488).
    $old = @(@($script:Job.logoffSessions) | Where-Object { $null -ne $_ } | ForEach-Object { [int]$_ })
    $leftIn = @(); if ($old.Count) { $leftIn = @(Get-NimbusSetupSessionLeft -Sessions $old -SavedBoot ([string]$script:Job.logoffBoot) -BootNow $script:BootNow -Processes @(Get-Process -ErrorAction SilentlyContinue)) }
    $state = [ordered]@{
        oobeInProgress = [int]$s.OOBEInProgress; systemSetupInProgress = [int]$s.SystemSetupInProgress; setupType = [int]$s.SetupType
        processes = ($running -join ',')
        oobeUi = [bool]$oobeUi.Count
        signIn = ($running -contains 'LogonUI' -or $running -contains 'explorer')
        setupSessionLeft = $leftIn.Count
    }
    $state.done = ($state.oobeInProgress -eq 0 -and $state.systemSetupInProgress -eq 0 -and -not $state.oobeUi -and $state.signIn -and $leftIn.Count -eq 0)
    return $state
}

function Get-WatchEventData($Record, [string[]] $Names) {
    # Named values from an event's data ("Name=value; ..."), in the order asked; missing ones are left out.
    $data = @{}
    foreach ($d in @(([xml]$Record.ToXml()).Event.EventData.Data)) { if ($d -and $d.Name) { $data[[string]$d.Name] = [string]$d.'#text' } }
    return (@($Names | Where-Object { $data.ContainsKey($_) } | ForEach-Object { '{0}={1}' -f $_, $data[$_] }) -join '; ')
}

function Save-WatchRestartEvents([string] $Path) {
    <# Windows' own record of the last day's restarts, for ServiceNow: who asked for each (1074), whether it went down cleanly (6006, 6008,
       41), services that held a shutdown up (7011, 7043 and the other Service Control Manager stops), Winlogon subscribers that took long
       (811, 812: Group Policy and the like at sign-out or shutdown) and profiles that would not unload (User Profile Service 1530). IMG0001341
       sat 14 minutes on Restarting after the connect screen, and none of this reached ServiceNow.
       Also what Windows did between the end of first boot's run before sign-in and the setup session's desktop (IMG0001341 and 1342: about
       5 minutes of Please wait and Welcome before the connect screen, off the office network): Group Policy's start-up and sign-in
       processing and its domain controller search (GroupPolicy/Operational, System 1129, 1053-1055, Netlogon 5719), services that were
       slow to start (7000, 7009, 7038), the User Profile Service's sign-in work, and Windows' own boot timing (Diagnostics-Performance 100
       to 110, 200 to 203). #>
    $since = (Get-Date).AddHours(-30)
    $ev = @()
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41, 1074, 6005, 6006, 6008, 7011, 7022, 7023, 7031, 7034, 7043, 7000, 7009, 7038, 1129, 1053, 1054, 1055, 5719; StartTime = $since } -ErrorAction Stop) } catch { }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1530, 1517, 1524; StartTime = $since } -ErrorAction Stop) } catch { }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Winlogon/Operational'; Id = 811, 812; StartTime = $since } -ErrorAction Stop) } catch { }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-GroupPolicy/Operational'; Id = 4000, 4001, 5326, 6326, 7320, 7326, 8000, 8001; StartTime = $since } -ErrorAction Stop) } catch { }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-User Profile Service/Operational'; Id = 1, 2, 67; StartTime = $since } -ErrorAction Stop) } catch { }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = (100..110) + (200..203); StartTime = $since } -ErrorAction Stop) } catch { }
    $lines = @($ev | Sort-Object TimeCreated | ForEach-Object {
            $msg = (([string]$_.Message) -replace '\s+', ' ').Trim(); if ($msg.Length -gt 600) { $msg = $msg.Substring(0, 600) }
            # A boot's own timing (Diagnostics-Performance 100) says only its total in words; its parts are in the event's data.
            if ($_.Id -eq 100 -and $_.LogName -like '*Diagnostics-Performance*') { try { $msg += ' [' + (Get-WatchEventData $_ 'MainPathBootTime', 'BootPostBootTime', 'BootMachineProfileProcessingTime', 'BootUserProfileProcessingTime', 'BootExplorerInitTime', 'BootNumStartupApps') + ']' } catch { } }
            '{0:yyyy-MM-dd HH:mm:ss} {1} {2} {3}: {4}' -f $_.TimeCreated, $_.LogName, $_.Id, $_.ProviderName, $msg })
    if (-not $lines.Count) { $lines = @('No restart or shutdown events in the last 30 hours') }
    [IO.File]::WriteAllLines($Path, [string[]]$lines)
}

function Send-WatchLog([string[]] $DeviceLogs) {
    # The watch's own log, plus (after a background app) the device's setup logs as device-<name>, the whole of them this time
    # (first boot's upload ran while the app was still installing). Also first boot's own logs, whole: its upload step ran before the
    # connect screen, the dashboard setup and the restart to the sign-in screen, which then never reached ServiceNow (IMG0001341); and
    # Windows' record of the restarts (Save-WatchRestartEvents).
    try {
        $sas = Invoke-WatchApi 'POST' 'logsas' @{}
        $u = [Uri]$sas.uploadUrl; $base = $u.GetLeftPart([UriPartial]::Path).TrimEnd('/')
        $send = @(@{ path = $logFile; name = 'ready-watch.log' })
        foreach ($d in @($DeviceLogs | Where-Object { $_ -and (Test-Path -LiteralPath $_) })) { $send += @{ path = $d; name = 'device-' + (Split-Path $d -Leaf) } }
        foreach ($fb in @(Get-ChildItem -LiteralPath (Split-Path $logFile) -Filter 'firstboot-*.log' -File -ErrorAction SilentlyContinue)) { $send += @{ path = $fb.FullName; name = $fb.Name } }
        $restarts = Join-Path (Split-Path $logFile) 'device-restart-events.log'
        try { Save-WatchRestartEvents $restarts; $send += @{ path = $restarts; name = 'device-restart-events.log' } } catch { Write-WatchLog "Restart events not read: $($_.Exception.Message)" }
        foreach ($f in $send) {
            $copy = Join-Path $env:TEMP ('nimbus-watch-' + $f.name + '.upload')
            Copy-Item -LiteralPath $f.path $copy -Force
            [IO.File]::WriteAllText($copy, (Protect-NimbusLogText ([IO.File]::ReadAllText($copy))), (New-Object Text.UTF8Encoding($false)))
            Invoke-WebRequest -Method Put -Uri ($base + '/' + $f.name + $u.Query) -InFile $copy -Headers @{ 'x-ms-blob-type' = 'BlockBlob' } -ContentType 'text/plain' -UseBasicParsing -TimeoutSec 120 | Out-Null
            Remove-Item $copy -Force
        }
    }
    catch { Write-WatchLog "Log upload failed: $($_.Exception.Message)" }
}

if (-not (Test-Path $jobFile)) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue; return }
Import-Module (Join-Path $PSScriptRoot 'NimbusSteps.psm1') -Force
$script:BootNow = Get-NimbusBootId
# The file, else its newer or last good copy when a power cut left it unreadable (Save-NimbusJsonDurable).
$script:Job = Read-NimbusJsonDurable $jobFile
if (-not $script:Job) { Write-WatchLog 'The job file cannot be read'; return }
$script:Outbox = Read-NimbusOutbox $outboxFile
# The task sequence can allow more (or less) time for Windows to finish (NimbusReadyWatchMinutes).
if (-not $PSBoundParameters.ContainsKey('TimeoutMinutes') -and $script:Job.variables -and ($script:Job.variables.NimbusReadyWatchMinutes -as [int])) {
    $TimeoutMinutes = [int]$script:Job.variables.NimbusReadyWatchMinutes
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$finished = $false
try {
    # Background apps first boot queued (0.14.33, the ConfigMgr client): started here, before any wait, so first boot's last restart is
    # behind them (it cut client.msi short on IMG0001425, 1427 and 1432); one whose setup already runs (ConfigMgr's own client push) or
    # that is already there is left alone. They are confirmed further down, after Ready.
    $queuedApps = Join-Path $root 'background-apps.json'
    if (Test-Path $queuedApps) {
        try { foreach ($l in (Start-NimbusPendingBackgroundApps $queuedApps)) { Write-WatchLog "Background app: $l" } }
        catch { Write-WatchLog "Could not start the background apps: $($_.Exception.Message)" }
    }
    Write-WatchLog 'Waiting for Windows setup to finish'
    # Again here, early at startup: logging off the setup session can write the last user back.
    try { Clear-NimbusLastUser } catch { Write-WatchLog "Could not clear the last user: $($_.Exception.Message)" }
    $deadline = ([datetime]$script:Job.watchStarted).AddMinutes($TimeoutMinutes)
    # Ready only when setup is done three checks in a row: OOBE can restart itself. 5 s apart (was 15 s: 30 s saved per job);
    # the log is still sent every 5 minutes.
    $streak = 0; $checks = 0; $last = ''
    while ($streak -lt 3) {
        $st = Get-SetupState
        $line = ($st.Keys | ForEach-Object { "$_=$($st[$_])" }) -join ' '
        if ($line -ne $last -or $checks % 60 -eq 0) { Write-WatchLog $line; $last = $line }
        $streak = if ($st.done) { $streak + 1 } else { 0 }
        $checks++
        if ($checks % 60 -eq 0) { Send-WatchLog }   # every 5 minutes, so a stuck setup is visible
        if ($streak -ge 3) { break }
        if ((Get-Date) -gt $deadline) {
            Send-WatchLog
            Send-WatchEvent 'failed' $null "Windows setup did not finish within $TimeoutMinutes minutes"
            Wait-WatchOutbox
            Write-WatchLog 'Gave up waiting'
            $finished = $true
            return
        }
        Start-Sleep -Seconds 5
    }
    Write-WatchLog 'Windows setup finished; sign-in screen is up'
    # The device is its user's now: its own power plan again, before the logs go up.
    try { Restore-NimbusSetupPower ([string]$script:Job.powerPlan); Write-WatchLog "Power plan restored ($($script:Job.powerPlan)); active: $(Get-NimbusActivePowerPlan)" }
    catch { Write-WatchLog "Could not restore the power plan: $($_.Exception.Message)" }
    # Whether the local admin password imaging set is still the one on the device (laptop, 2026-10-16): Intune LAPS may rotate it
    # after enrollment, which is expected. Said on the local admin step, with the times; never a value.
    try {
        $admin = Get-NimbusLocalAdminChange
        if ($admin) {
            Write-WatchLog "Local admin $($admin.account): set by imaging $($admin.setUtc), password last set $($admin.passwordLastSetUtc), changed $($admin.changed), LAPS events $($admin.lapsEvents)"
            if ($admin.changed) {
                Send-WatchEvent 'info' $null "The local administrator password was changed after imaging set it (at $(([datetime]$admin.passwordLastSetUtc).ToUniversalTime().ToString('HH:mm')) UTC)$(if ($admin.lapsEvents) { '; Windows LAPS ran, so Intune LAPS rotated it' })" $admin.stepId @{
                    lapsRotated = [bool]$admin.lapsEvents; passwordChanged = $true; account = $admin.account; setUtc = $admin.setUtc; passwordLastSetUtc = $admin.passwordLastSetUtc; lapsEventIds = $admin.lapsEventIds }
            }
        }
    }
    catch { Write-WatchLog "Could not check the local admin password: $($_.Exception.Message)" }
    # A dashboard display (first boot set job.dashboard): its screen and the device stay on under the plan just put back, and Ready says
    # whether the automatic sign-in opened the dashboard, within NimbusDashboardMinutes (5): only when Edge's window (a handle and a
    # title, as the starter sees it inside the display's session; SYSTEM cannot see that session's windows) has shown for 10 s in a row,
    # its Edge process in that session and run by that account (Wait-NimbusDashboardWindow). An Edge process alone proved nothing
    # (IMG0001313: Edge's start-up copies ran, no window showed, and Ready said it was showing). The starter's log goes up with this one.
    $dashNote = $null; $dashData = $null; $dashLogs = @()
    if ($script:Job.dashboard) {
        $d = $script:Job.dashboard
        foreach ($a in @('monitor-timeout-ac', 'monitor-timeout-dc', 'standby-timeout-ac', 'standby-timeout-dc', 'hibernate-timeout-ac', 'hibernate-timeout-dc')) {
            try { & powercfg.exe /change $a 0 | Out-Null } catch { }
        }
        Write-WatchLog 'Dashboard display: screen, sleep and hibernate timeouts off'
        $mins = 5; if ($script:Job.variables -and ($script:Job.variables.NimbusDashboardMinutes -as [int])) { $mins = [int]$script:Job.variables.NimbusDashboardMinutes }
        $script:dashLast = $null
        $dw = Wait-NimbusDashboardWindow -Minutes $mins -HoldSeconds 10 -Probe {
            $st = Get-NimbusDashboardWindowState -Account ([string]$d.account)
            if ($st.why -ne $script:dashLast) { Write-WatchLog "Dashboard check: $(if ($st.ok) { "Edge's window '$($st.title)' (process $($st.pid), session $($st.sessionId), $($st.user))" } else { $st.why })"; $script:dashLast = $st.why }
            $st
        }
        $st = $dw.state
        if ($st -and $st.log) { $dashLogs = @($st.log) }
        if ($dw.showing) {
            Write-WatchLog "Dashboard showing: Edge's window '$($st.title)' for 10 s, process $($st.pid) in session $($st.sessionId) as $($st.user)"
            $dashNote = "Ready: Windows signed in by itself as $($d.account) and the dashboard $($d.name) is showing"
            $dashData = @{ dashboard = [string]$d.name; account = [string]$d.account; signedIn = $true; user = [string]$st.user; window = [string]$st.title; sessionId = [int]$st.sessionId }
        }
        else {
            $tail = @(Get-NimbusDashboardLogTail $(if ($st) { [string]$st.log } else { '' }))
            Write-WatchLog "The dashboard did not open within $mins minutes: $($dw.why)"
            foreach ($l in $tail) { Write-WatchLog "  dashboard.log: $l" }
            $lastLine = $(if ($tail.Count) { " The starter's last line: $($tail[-1] -replace '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d ', '')" } else { '' })
            $dashNote = "Ready, but the dashboard $($d.name) did not open within $mins minutes: $($dw.why).$lastLine"
            $dashData = @{ dashboard = [string]$d.name; account = [string]$d.account; signedIn = [bool]($st -and $st.user); dashboardShowing = $false; why = [string]$dw.why
                user = $(if ($st) { [string]$st.user } else { '' }); dashboardLog = $tail }
        }
    }
    Send-WatchLog $dashLogs
    # A watch started again by a restart after Ready (a power cut, the user): Ready was said, and its time kept in job.json, so the
    # watch says the restart and carries on with what was left (the ConfigMgr client, the first check-in), minutes counted from Ready.
    $prevReady = $null
    try { if ([string]$script:Job.readyAt) { $prevReady = [datetime]::Parse([string]$script:Job.readyAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToLocalTime() } } catch { }
    if ($prevReady) {
        $readyAt = $prevReady
        $mins = [int][math]::Max(0, [math]::Round(((Get-Date) - $readyAt).TotalMinutes))
        Write-WatchLog "Started again after a restart $mins minutes after Ready; Ready stands"
        Send-WatchEvent 'info' $null "The device restarted $mins minutes after Ready; the ready watch carries on (Ready stands)" $null @{ restartedAfterReady = $true; minutesAfterReady = $mins }
    }
    else {
        Send-WatchEvent 'succeeded' 100 $(if ($dashNote) { $dashNote } else { 'Ready: Windows setup finished and the sign-in screen is up' }) $null $dashData
        $readyAt = Get-Date
        try { $script:Job | Add-Member -NotePropertyName readyAt -NotePropertyValue $readyAt.ToUniversalTime().ToString('o') -Force; Save-NimbusJsonDurable $jobFile ($script:Job | ConvertTo-Json -Depth 20) }
        catch { Write-WatchLog "Could not keep Ready's time in the job file: $($_.Exception.Message)" }
    }
    # Disk and battery health (0.14.26, Nick: "if it doesnt add time to the image"), read here after Ready so imaging never shares a CPU
    # with it: in the boot image the read cost the facts step 3 to 4 s on a one-CPU lab VM (IMG0001393, 1394). Windows reads it in well
    # under a second with the maker's drivers. A note for IT (worn parts), never a stop; the preflight still stops a disk that calls itself
    # unhealthy before the erase.
    try {
        $health = Get-NimbusDeviceHealth
        $healthText = Format-NimbusHealthText $health
        Write-WatchLog "Device health: $healthText ($($health.ms) ms)"
        Send-WatchEvent 'info' $null "Device health: $healthText" $null @{ health = $health }
    }
    catch { Write-WatchLog "Device health not read: $($_.Exception.Message)" }
    # A BitLocker script Ready did not wait for (the ready check passed once BitLocker was on and encrypting, Nick 2026-11-12): looked at
    # during every wait below and then on its own, within the job token's 15 minutes after Ready (NimbusBitLockerWatchMinutes, default 13):
    # its exit code and result, and "BitLocker 100% encrypted" (or the percent at the end) on its step's timeline (Update-NimbusBitLockerWatch).
    $blFile = Join-Path $root 'background-scripts.json'
    $script:BitLockerWatch = @()
    # foreach, not a pipe: the list comes back as one object (Read-NimbusBackgroundApps), which a pipe would hand on whole.
    if (Test-Path $blFile) { $script:BitLockerWatch = @(foreach ($blEntry in (Read-NimbusBackgroundApps $blFile)) { @{ entry = $blEntry; scriptDone = $false; encDone = $false } }) }
    $blMinutes = 13
    if ($script:Job.variables -and ($script:Job.variables.NimbusBitLockerWatchMinutes -as [double])) { $blMinutes = [math]::Min(14, [double]$script:Job.variables.NimbusBitLockerWatchMinutes) }
    $blTick = {
        param([switch] $Final)
        foreach ($w in $script:BitLockerWatch) {
            if ($w.scriptDone -and $w.encDone) { continue }
            try { [void](Update-NimbusBitLockerWatch -W $w -ReadyAt $readyAt -Final:$Final -Send { param($s, $m, $st, $d) Write-WatchLog $m; Send-WatchEvent $s $null $m $st $d } -Log { param($m) Write-WatchLog $m }) }
            catch { Write-WatchLog "BitLocker watch: $($_.Exception.Message)" }
        }
    }
    if ($script:BitLockerWatch.Count) { Write-WatchLog "Watching $($script:BitLockerWatch.Count) BitLocker script(s) Ready did not wait for, up to $blMinutes minutes after Ready"; & $blTick }
    # The first Intune check-in, when Ready did not wait for it (the ready check left intune-checkin.json): asked for again and
    # waited for here, inside the 15 minutes the job token lasts after Ready (NimbusCheckInMinutes, default 13), then reported on
    # the ready check's step. Missing means Intune and IntuneSync may not list the device yet (data intuneCheckIn = missing).
    $checkInFile = Join-Path $root 'intune-checkin.json'
    if (Test-Path $checkInFile) {
        try {
            $ci = Get-Content $checkInFile -Raw | ConvertFrom-Json
            $mins = 13
            if ($script:Job.variables -and ($script:Job.variables.NimbusCheckInMinutes -as [double])) { $mins = [math]::Min(14, [double]$script:Job.variables.NimbusCheckInMinutes) }
            Write-WatchLog "Waiting up to $mins minutes for the first Intune check-in"
            $r = Wait-NimbusIntuneCheckIn -Minutes $mins -Probe { & $blTick | Out-Null; Get-NimbusIntuneSync }
            if ($r.synced) {
                Write-WatchLog "First Intune check-in: $($r.when) ($($r.minutes) minutes after Ready)"
                $data = @{ intuneCheckIn = 'ok'; intuneSynced = $r.when; minutesAfterReady = $r.minutes }
                # The Intune device ID, which the ready check may not have had yet (it reads 0 until Intune assigns one), and the Entra
                # join as Windows shows it now (a real hybrid device was not Entra joined yet at Ready, IMG0001137).
                $entra = ''
                try {
                    $js = Get-NimbusJoinState
                    if ($js.intuneDeviceId) { $data.intuneDeviceId = $js.intuneDeviceId }
                    $data.entraJoined = [bool]$js.entra; if ($js.entraDeviceId) { $data.entraDeviceId = $js.entraDeviceId }
                    $entra = $(if ($js.entra) { '; Microsoft Entra joined' } else { '; not Microsoft Entra joined yet' })
                } catch { }
                Send-WatchEvent 'info' $null "First Intune check-in confirmed $($r.minutes) minutes after Ready: Intune and IntuneSync list this device$entra" ([string]$ci.step) $data
            }
            else {
                Write-WatchLog "No Intune check-in within $mins minutes after Ready"
                $data = @{ intuneCheckIn = 'missing'; minutesAfterReady = $mins }
                try { $js = Get-NimbusJoinState; $data.entraJoined = [bool]$js.entra; if ($js.entraDeviceId) { $data.entraDeviceId = $js.entraDeviceId } } catch { }
                Send-WatchEvent 'info' $null "No first Intune check-in within $mins minutes after Ready: Intune and IntuneSync may not list this device yet, so its apps may not install. Check the device in Intune (Sync)." ([string]$ci.step) $data
            }
        }
        catch { Write-WatchLog "Could not confirm the Intune check-in: $($_.Exception.Message)" }
        Remove-Item $checkInFile -Force -ErrorAction SilentlyContinue
    }
    # Apps a step started in the background (the ConfigMgr client): confirmed here after Ready, run once more when the proof is missing at
    # the time limit, and reported on their own step either way (Nick, 2026-11-03: it must end installed, never left to install by itself).
    $bgFile = Join-Path $root 'background-apps.json'
    if (Test-Path $bgFile) {
        # Every look at an app goes through Test-NimbusConfigMgrHalfDone (0.14.40): a ConfigMgr client whose files are there without its
        # service, with no ccmsetup running (a restart cut its setup short, IMG0001492), is not installed and gets the second run below.
        $appState = { param($a) Test-NimbusConfigMgrHalfDone (Test-NimbusBackgroundApp $a) $a }
        foreach ($app in (Read-NimbusBackgroundApps $bgFile)) {
            try {
                $deadline = ([datetime]$app.started).ToUniversalTime().AddMinutes([double]$app.waitMinutes)
                $r = & $appState $app
                # Waits while its setup program still runs; one that ended without the proof (a restart stopped it) is run again at once.
                while (-not $r.done -and $r.busy -and (Get-Date).ToUniversalTime() -lt $deadline) { Start-Sleep -Seconds 15; & $blTick; $r = & $appState $app }
                # ccmsetup still running at the time limit (0.14.23, laptop (49b)): up to 20 more minutes for it to end, since a second run
                # beside it only fails and ServiceNow wants ccmsetup's own return code as the final answer.
                $stillRunning = $false
                if (-not $r.done -and $r.busy -and $app.configMgr) {
                    Write-WatchLog "$($app.label): its setup is still running at the time limit; waiting up to 20 more minutes for it to end"
                    $extra = (Get-Date).ToUniversalTime().AddMinutes(20)
                    while (-not $r.done -and $r.busy -and (Get-Date).ToUniversalTime() -lt $extra) { Start-Sleep -Seconds 15; & $blTick; $r = & $appState $app }
                    $stillRunning = [bool](-not $r.done -and $r.busy)
                }
                if (-not $r.ok -and -not $r.busy) { Start-Sleep -Seconds 20; $r = & $appState $app }
                $retried = $false
                if (-not $r.ok -and -not $stillRunning) {
                    Write-WatchLog "$($app.label): not installed $([int](((Get-Date).ToUniversalTime() - ([datetime]$app.started).ToUniversalTime()).TotalMinutes)) minutes after it started ($($r.detail)); running it once more"
                    $run = Invoke-NimbusAppCommand -Command ([string]$app.command) -WorkingDir ([string]$app.dir) -TimeoutSeconds ([int]$app.timeoutMinutes * 60) -LogFile (Join-Path (Split-Path $logFile) "app-$($app.step)-retry.log")
                    $retried = $true; $r = & $appState $app
                    # ConfigMgr's own client push (ccmsetup as a service) stops any other ccmsetup and installs the client itself (0.14.33,
                    # IMG0001432: this run was stopped 75 s in, the watch said "not installed" while the push went on): a ccmsetup still running
                    # after this run gets up to 20 minutes, and the client is judged by its proof, whoever installed it.
                    if (-not $r.ok -and $r.busy -and $app.configMgr) {
                        Write-WatchLog "$($app.label): a ccmsetup is still running after the second run (ConfigMgr's own client push); waiting up to 20 minutes for it to end"
                        $extra = (Get-Date).ToUniversalTime().AddMinutes(20)
                        while (-not $r.done -and $r.busy -and (Get-Date).ToUniversalTime() -lt $extra) { Start-Sleep -Seconds 15; & $blTick; $r = & $appState $app }
                        $stillRunning = [bool](-not $r.done -and $r.busy)
                        if (-not $r.ok -and -not $r.busy) { Start-Sleep -Seconds 20; $r = & $appState $app }
                    }
                }
                $after = [math]::Max(0, [int][math]::Round(((Get-Date) - $readyAt).TotalMinutes))
                if ($r.ok) {
                    Write-WatchLog "$($app.label) installed, $after minutes after Ready$(if ($retried) { ' (second run)' }): $($r.detail)"
                    $data = @{ backgroundApp = 'ok'; minutesAfterReady = $after; retried = $retried; proof = $r.detail }
                    $code = Get-NimbusAppExitCode $app; if ($null -ne $code -and -not $retried) { $data.exitCode = $code }
                    $cmText = ''
                    # The ConfigMgr client (Nick, 2026-11-12): CcmExec made sure of and machine policy and discovery asked for, unless the ready
                    # check already did it before Ready. Never a reason to report the app missing.
                    if ($app.configMgr) {
                        if ($app.followedUp -and -not $retried) { $cmText = '; machine policy and discovery were asked for before Ready'; $data.configMgrBeforeReady = $true }
                        else {
                            # Up to 20 minutes for the CcmExec service while ccmsetup still runs (0.14.22, IMG0001376).
                            try { $cm = Invoke-NimbusConfigMgrCheckIn -ServiceWaitSeconds 1200 -LaterWaitSeconds 180; $data.configMgr = $cm; $cmText = "; $($cm.text)"; Write-WatchLog "$($app.label) check-in: $($cm.text)" }
                            catch { Write-WatchLog "$($app.label) check-in: $($_.Exception.Message)" }
                        }
                    }
                    # ccmsetup's return code whenever its log has one (laptop (49b): always the final answer).
                    if ($app.configMgr) { try { $data.configMgrSetup = Get-NimbusCcmSetupResult } catch { } }
                    # Who finished it (0.14.33): ConfigMgr's own client push can take over from this run.
                    $byText = $(if ($retried) { ', on its second run' } else { '' })
                    if ($data.configMgrSetup -and $data.configMgrSetup.takenOver) { $byText = ", finished by ConfigMgr's own client push"; $data.byPush = $true }
                    Send-WatchEvent 'info' $null "$($app.label) installed in the background, $after minutes after Ready$byText$cmText" ([string]$app.step) $data
                }
                else {
                    # The ConfigMgr client's own reason (0.14.22, IMG0001347 said only "not installed"): ccmsetup's return code and last error.
                    $why = $null; if ($app.configMgr) { try { $why = Get-NimbusCcmSetupResult } catch { } }
                    $whyText = $(if ($why -and $why.text) { " ($($why.text))" } else { '' })
                    $text = $(if ($stillRunning) { "$($app.label) is not installed yet: its setup was still running $after minutes after Ready$whyText. IT: check this device." }
                        else { "$($app.label) is not installed ($($r.detail)) after two runs in the background$whyText. IT: install it on this device." })
                    Write-WatchLog "$($app.label) is NOT installed$(if ($stillRunning) { ', its setup still running' } else { ' after two runs' }): $($r.detail)$whyText"
                    Send-WatchEvent 'info' $null $text ([string]$app.step) @{ backgroundApp = 'missing'; minutesAfterReady = $after; proof = $r.detail; configMgrSetup = $why; stillRunning = $stillRunning }
                }
            }
            catch { Write-WatchLog "Could not confirm $($app.label): $($_.Exception.Message)" }
            Remove-Item -LiteralPath ([string]$app.root) -Recurse -Force -ErrorAction SilentlyContinue
        }
        Remove-Item $bgFile -Force -ErrorAction SilentlyContinue
        # Where a background app's minutes went: the watch's lines and the ConfigMgr client's own setup logs, complete.
        Send-WatchLog @("$env:SystemRoot\ccmsetup\Logs\ccmsetup.log", "$env:SystemRoot\ccmsetup\Logs\client.msi.log")
    }
    if ($script:BitLockerWatch.Count) {
        $blUntil = $readyAt.AddMinutes($blMinutes)
        while (@($script:BitLockerWatch | Where-Object { -not ($_.scriptDone -and $_.encDone) }).Count -and (Get-Date) -lt $blUntil) { Start-Sleep -Seconds 10; & $blTick }
        & $blTick -Final
        Remove-Item $blFile -Force -ErrorAction SilentlyContinue
        # The script's own log, complete this time (first boot's upload ran while it was still going).
        Send-WatchLog @("$env:ProgramData\Nimbus\BitLocker\bitlocker.log")
    }
    Wait-WatchOutbox
    $finished = $true
}
catch { Write-WatchLog "Ready watch error: $($_.Exception.Message)" }
finally {
    if ($finished) {
        # The device's own power plan again (first boot kept it awake for setup).
        try { Restore-NimbusSetupPower ([string]$script:Job.powerPlan); Write-WatchLog "Power plan restored ($($script:Job.powerPlan))" }
        catch { Write-WatchLog "Could not restore the power plan: $($_.Exception.Message)" }
        # The job is over: leave no credential, no lab trust and no task behind.
        Remove-Item $jobFile, "$jobFile.new", "$jobFile.bak" -Force -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $root 'local-admin.json'), (Join-Path $root 'intune-checkin.json'), (Join-Path $root 'background-scripts.json') -Force -ErrorAction SilentlyContinue
        # A handed-over script's output can hold a recovery password: its folder goes (one still writing keeps it until it ends).
        Remove-Item (Join-Path $root 'Scripts') -Recurse -Force -ErrorAction SilentlyContinue
        if ($script:Job.trustThumbprint) { Remove-Item "Cert:\LocalMachine\Root\$($script:Job.trustThumbprint)" -Force -ErrorAction SilentlyContinue }
        Get-ChildItem $root -Filter '*.cer' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
        # The splash session's leftovers: its profile (in use until the restart) and the splash folder.
        Get-CimInstance Win32_UserProfile -ErrorAction SilentlyContinue | Where-Object { $_.LocalPath -like '*\NimbusSetup*' -and -not $_.Loaded } |
            Remove-CimInstance -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $env:ProgramData 'NimbusSplash') -Recurse -Force -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    }
}
