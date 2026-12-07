#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus first boot, in the new Windows, as SYSTEM.
.DESCRIPTION
    -Mode Setup (from SetupComplete.cmd, before OOBE): builds the locked-down splash session
    (architecture section 6) and starts the "Nimbus First Boot" task, then returns so Windows can go
    on: a temporary standard account (random password) signs in automatically, and its shell is the
    splash, so the screen shows Nimbus and nobody can sign in before the ready check passes. Task
    Manager, lock, log off and user switching are blocked for the duration.
    -Mode Run (the task; again after every restart): runs the plan's firstboot steps, resuming after
    restarts, and drives the splash. On success it shows Ready, removes the session (autologon,
    account, shell, policies), hands over to the ready watch and signs the session out to the sign-in
    screen (a restart only when Windows is waiting for one).
    On a failure the splash shows Needs attention and the task waits for IT: retry, skip or abort.
    Reads %ProgramData%\Nimbus\job.json (SYSTEM and Administrators only). The splash state lives in
    %ProgramData%\NimbusSplash, which the kiosk account can read. No console window is ever shown.
    Windows PowerShell 5.1 only.
#>
param([ValidateSet('Setup', 'Run', 'PreLogon')] [string] $Mode = 'Setup')
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:ProgramData 'Nimbus'
$splashDir = Join-Path $env:ProgramData 'NimbusSplash'
$jobFile = Join-Path $root 'job.json'
$logFile = Join-Path $root ("Logs\firstboot-{0}-{1}.log" -f $Mode.ToLower(), (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path (Split-Path $logFile) | Out-Null
Import-Module (Join-Path $PSScriptRoot 'NimbusSteps.psm1') -Force
$KioskUser = 'NimbusSetup'
$RunTask = 'Nimbus First Boot'
$winlogon = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
# Global, not $script:, because the engine calls back into these from its own script scope.
$global:NimbusFirstBoot = @{ Job = $null; Seq = 0; LogFile = $logFile; Splash = $null; Outbox = $null }

#region Helpers
function global:Write-FirstBootLog([string] $Message, [string] $Level = 'INFO') {
    Add-Content -Path $global:NimbusFirstBoot.LogFile -Value ('{0} [{1}] {2}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Level, $Message) -Encoding UTF8
}

function global:Add-FirstBootSplashLine([string] $Text) {
    # The splash log is for the person at the device: short sentences, not the technical log.
    if (-not $global:NimbusFirstBoot.Splash) { return }
    $log = @(@($global:NimbusFirstBoot.Splash.log) | Where-Object { $_ }) + ('{0}  {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text)
    Set-FirstBootSplash @{ log = @($log | Select-Object -Last 6) }
}

function global:Invoke-FirstBootApi([string] $Method, [string] $Path, $Body, [int] $Attempts = 6, [int] $TimeoutSec = 60) {
    $job = $global:NimbusFirstBoot.Job
    $uri = $job.apiBase.TrimEnd('/') + "/job/$($job.jobId)/" + $Path.TrimStart('/')
    $params = @{ Method = $Method; Uri = $uri; UseBasicParsing = $true; TimeoutSec = $TimeoutSec
        Headers = @{ Accept = 'application/json'; Authorization = "Bearer $($job.jobToken)" } }
    if ($null -ne $Body) {
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10 -Compress))
        $params.ContentType = 'application/json; charset=utf-8'
    }
    # What a job cannot go on without (its plan, a password) waits out a short outage instead of
    # stopping for IT: up to NimbusServiceWaitMinutes (default 10). Events have their outbox.
    $patient = -not $PSBoundParameters.ContainsKey('Attempts') -and $Path -match '^(plan|secret/[\w-]+)(\?retry=\d)?$'
    $waitMinutes = 10.0
    try { $waitMinutes = [double](Get-JobVariable 'NimbusServiceWaitMinutes' 10) } catch { }
    $started = Get-Date
    for ($attempt = 1; ; $attempt++) {
        try {
            $r = Invoke-RestMethod @params
            if ($null -ne $r -and $r.PSObject.Properties.Name -contains 'result') { $r = $r.result }
            return $r
        }
        catch {
            $status = $null
            if ($_.Exception.Response) { try { $status = [int]$_.Exception.Response.StatusCode } catch { } }
            if ($status -eq 429 -and $Attempts -gt 1 -and $attempt -lt 20) {
                # Too many requests: wait at least Retry-After, then the same call.
                $wait = 5
                try { $wait = [math]::Min(300, [math]::Max(5, [int]$_.Exception.Response.Headers['Retry-After'])) } catch { }
                Add-Content -Path $global:NimbusFirstBoot.LogFile -Value "API $Method $Path throttled (429); waiting $wait s"
                Start-Sleep -Seconds $wait
                continue
            }
            if (($null -eq $status -or $status -ge 500) -and ($attempt -lt $Attempts -or ($patient -and ((Get-Date) - $started).TotalMinutes -lt $waitMinutes))) {
                # The network can take a moment at first boot.
                Add-Content -Path $global:NimbusFirstBoot.LogFile -Value "API $Method $Path failed ($($_.Exception.Message)); retry $attempt"
                Start-Sleep -Seconds ([math]::Min(30, 10 * $attempt))
                continue
            }
            $ex = New-Object System.Exception("API $Method $Path failed: $status $($_.Exception.Message)")
            $ex.Data['Status'] = $status
            throw $ex
        }
    }
}

function global:Send-FirstBootEvent($phase, $step, $status, $percent, $message, $data) {
    $global:NimbusFirstBoot.Seq++
    $body = @{ seq = $global:NimbusFirstBoot.Seq; time = (Get-Date).ToUniversalTime().ToString('o'); phase = $phase; step = $step
        status = $status; percent = $percent; message = $message; data = $(if ($data) { $data } else { @{} }) }
    # The whole body within what ServiceNow takes (131,072 characters, laptop 2026-11-12): a long drivers list loses rows, counted.
    [void](Limit-NimbusEventBody $body -Log { param($m, $l) Add-Content -Path $global:NimbusFirstBoot.LogFile -Value $m })
    # Through the outbox: anything still waiting (from the boot image too) goes first.
    $global:NimbusFirstBoot.Outbox.Add($body)
    [void](Send-NimbusOutbox $global:NimbusFirstBoot.Outbox {
            param($ev, $quick)
            if ($quick) { Invoke-FirstBootApi 'POST' 'event' $ev -Attempts 1 -TimeoutSec 15 } else { Invoke-FirstBootApi 'POST' 'event' $ev }
        } { param($m) Add-Content -Path $global:NimbusFirstBoot.LogFile -Value $m })
    Save-NimbusOutbox $outboxFile $global:NimbusFirstBoot.Outbox
    Save-Job
}

function global:Save-Job {
    $job = $global:NimbusFirstBoot.Job
    $job.seq = $global:NimbusFirstBoot.Seq
    # Never half-written by a power cut (Save-NimbusJsonDurable: IMG0001160).
    Save-NimbusJsonDurable $jobFile ($job | ConvertTo-Json -Depth 20)
}

function ConvertTo-Hashtable($o) {
    # Windows PowerShell's ConvertFrom-Json has no -AsHashtable; the engine edits gate items in place.
    # The exact type, not [pscustomobject]: that also matches strings wrapped in a PSObject. The comma
    # keeps a one-item list a list (PowerShell unrolls arrays returned from functions).
    if ($null -eq $o) { return $null }
    if ($o -is [System.Collections.IList]) { return , @($o | ForEach-Object { ConvertTo-Hashtable $_ }) }
    if ($o -is [System.Management.Automation.PSCustomObject]) { $h = @{}; foreach ($p in $o.PSObject.Properties) { $h[$p.Name] = ConvertTo-Hashtable $p.Value }; return $h }
    return $o
}

function global:Set-FirstBootSplash([hashtable] $Patch) {
    $s = $global:NimbusFirstBoot.Splash
    if (-not $s) { return }
    foreach ($k in $Patch.Keys) { $s[$k] = $Patch[$k] }
    try { Save-FirstBootStateFile ($s | ConvertTo-Json -Depth 6) (Join-Path $splashDir 'splash.json') } catch { }
}

function global:Save-FirstBootStateFile([string] $Text, [string] $File) {
    # Write, then swap in: the viewer never reads half a file and never finds none. The swap
    # retries briefly (the viewer may be reading the old file); the last resort is a plain move.
    # No backup: [NullString]::Value, as PowerShell 5.1 passes $null to .NET as '', which Replace refuses.
    Set-Content -Path "$File.tmp" -Value $Text -Encoding UTF8
    for ($i = 0; $i -lt 5; $i++) {
        try {
            if (Test-Path $File) { [IO.File]::Replace("$File.tmp", $File, [NullString]::Value) } else { [IO.File]::Move("$File.tmp", $File) }
            return
        }
        catch { Start-Sleep -Milliseconds 30 }
    }
    Move-Item -Path "$File.tmp" -Destination $File -Force
}

function Read-SplashState {
    $state = Join-Path $splashDir 'splash.json'
    $global:NimbusFirstBoot.Splash = if (Test-Path $state) { ConvertTo-Hashtable ([IO.File]::ReadAllText($state).TrimStart([char]0xFEFF) | ConvertFrom-Json) } else { @{ device = @{}; gate = @(); log = @() } }
}

function Set-SplashStart([int] $Attempts = 6) {
    # Elapsed time on this clock: Windows reads the hardware clock in a different time zone than
    # WinPE, so the job start comes from ServiceNow, shifted by this device's offset to the server.
    $plan = Invoke-FirstBootApi 'GET' 'plan' $null -Attempts $Attempts -TimeoutSec 15
    if ($plan.startedAt -and $plan.serverTime) {
        $offset = ([datetime]$plan.serverTime).ToUniversalTime() - (Get-Date).ToUniversalTime()
        Set-FirstBootSplash @{ started = ([datetime]$plan.startedAt).ToUniversalTime().Subtract($offset).ToString('o'); elapsedSeconds = $null }
        return $true
    }
    return $false
}

function Set-RegValue([string] $Path, [string] $Name, $Value, [string] $Type = 'DWord') {
    # Records the old value in job.json so the session can be removed exactly.
    if (-not (Test-Path $Path)) { New-Item -Path $Path -Force | Out-Null }
    $old = Get-ItemProperty -Path $Path -Name $Name -ErrorAction SilentlyContinue
    $global:NimbusFirstBoot.Job.kiosk.registry += [pscustomobject]@{ path = $Path; name = $Name; existed = [bool]$old
        value = $(if ($old) { $old.$Name } else { $null }); type = $Type }
    New-ItemProperty -Path $Path -Name $Name -Value $Value -PropertyType $Type -Force | Out-Null
}

function Restore-KioskDefaultConsole {
    # Where VBScript is gone, the session made the console host the default terminal in the default user's hive for the setup account's
    # first sign-in; its shell keeps that for itself after. Taken out again (once) before anyone else's profile is made from that hive:
    # before the connect screen's sign-in, and when the session goes.
    $k = $global:NimbusFirstBoot.Job.kiosk
    if (-not $k -or -not $k.defaultConsole) { return }
    try { Clear-NimbusDefaultConsole; $k.defaultConsole = $false; Save-Job; Write-FirstBootLog 'The default terminal for new accounts is Windows'' own again' }
    catch { Write-FirstBootLog "Could not put back the default terminal for new accounts: $($_.Exception.Message)" 'WARN' }
}

function Remove-Kiosk {
    # Puts back every registry value the session changed and removes the account.
    $k = $global:NimbusFirstBoot.Job.kiosk
    if (-not $k) { return }
    Restore-KioskDefaultConsole
    foreach ($r in @($k.registry)) {
        try {
            if ($r.existed) { New-ItemProperty -Path $r.path -Name $r.name -Value $r.value -PropertyType $r.type -Force | Out-Null }
            else { Remove-ItemProperty -Path $r.path -Name $r.name -ErrorAction SilentlyContinue }
        }
        catch { Write-FirstBootLog "Could not restore $($r.path)\$($r.name): $($_.Exception.Message)" 'WARN' }
    }
    Remove-ItemProperty -Path $winlogon -Name DefaultPassword -ErrorAction SilentlyContinue
    # The sign-in screen must not offer the setup account: it is about to be deleted.
    if ((Get-ItemProperty -Path $winlogon -Name DefaultUserName -ErrorAction SilentlyContinue).DefaultUserName -eq $KioskUser) {
        Remove-ItemProperty -Path $winlogon -Name DefaultUserName -ErrorAction SilentlyContinue
    }
    Clear-NimbusLastUser
    Remove-LocalUser -Name $KioskUser -ErrorAction SilentlyContinue
    Set-Content -Path (Join-Path $splashDir 'closed') -Value 'done'
    $global:NimbusFirstBoot.Job.kiosk = $null
    Save-Job
    Write-FirstBootLog 'Splash session removed (account, autologon, shell, policies, last user)'
}

function Register-SystemTask([string] $Name, [string] $Script, [string] $Arguments = '', [int] $LimitHours = 6) {
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Script`" $Arguments"
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    # Priority 4 is normal. Task Scheduler's default (7) is below normal with low disk priority, and
    # first boot then lost the CPU to the setup screen's own sign-in: 49 s just to start PowerShell
    # in a one-CPU VM (NIMTEST-01, 2026-10-02).
    # -LimitHours 0: no time limit (PT0S), for a job that waits for a person.
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours ([math]::Max(0, $LimitHours))) -Priority 4
    Register-ScheduledTask -TaskName $Name -Action $action -Principal $principal -Settings $settings -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null
}

function Remove-JobSecrets {
    Remove-Item $jobFile, "$jobFile.new", "$jobFile.bak" -Force -ErrorAction SilentlyContinue
    $t = $global:NimbusFirstBoot.Job.trustThumbprint
    if ($t) { Remove-Item "Cert:\LocalMachine\Root\$t" -Force -ErrorAction SilentlyContinue }
    Get-ChildItem $root -Filter '*.cer' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
    # The enrollment package stays until its join is confirmed (0.14.41): never left behind by a job that ends without it.
    try { [void](Remove-NimbusEnrollmentPackage) } catch { }
}

function Stop-FirstBootJob([string] $Command) {
    # IT stopped the job (abort) or it was cancelled in ServiceNow: said plainly at the device before it restarts. Windows is
    # there, but its setup did not finish.
    $why = $(if ($Command -eq 'abort') { 'IT stopped this job in ServiceNow.' } else { 'This job was cancelled in ServiceNow.' })
    Set-FirstBootSplash @{ state = 'attention'; subtitle = 'Job cancelled'; title = 'Job cancelled'; eta = 'Restarting'; creep = $null; attentionUrl = $null
        detail = "$why Windows is installed but its setup did not finish. Image this device again from the USB stick before anyone uses it."
        notice = 'This device restarts in 60 seconds.'; gateNote = '' }
    Write-FirstBootLog "Job ended at the device: $why"
    Send-FirstBootEvent 'firstboot' $null 'failed' $null $(if ($Command -eq 'abort') { 'Stopped by IT' } else { 'Cancelled in ServiceNow; the device stopped' }) @{}
    Start-Sleep -Seconds 60
    Remove-Kiosk; Remove-JobSecrets
    Remove-Item (Join-Path $root 'first-sign-in.json') -Force -ErrorAction SilentlyContinue
    Clear-FirstBootPreLogon
    Unregister-ScheduledTask -TaskName $RunTask -Confirm:$false -ErrorAction SilentlyContinue
    Restart-Computer -Force
}

function Write-FirstBootRefusal([string] $Wait, [int] $Before, [int] $Now, $Status) {
    # Refused control calls during a wait for a person, in this log only and quietly: the first of a run of refusals, every 20th
    # after it (10 minutes), and when ServiceNow answers again. The screen stays as it is.
    if ($Now -gt $Before -and ($Before -eq 0 -or $Now % 20 -eq 0)) {
        Write-FirstBootLog "ServiceNow refused the control call during the $Wait ($Status, $Now in a row; the token may have lapsed while the device was off or asleep): the screen stays up and the call is tried again every 30 s; only IT's cancel or abort ends this wait" 'WARN'
    }
    elseif ($Before -gt 0 -and $Now -eq 0) { Write-FirstBootLog "ServiceNow answers the control call again during the $Wait (after $Before refusal$(if ($Before -ne 1) { 's' }))" }
}

function Set-FirstBootPreLogon([switch] $Rearm) {
    <# The next start runs first boot before Windows signs anyone in, through Windows' own setup hook (HKLM\SYSTEM\Setup CmdLine
       with SetupType 2; Windows waits for it before it shows any sign-in or notice), as SCCM's task sequence carries on after a
       restart. On the company network the domain's sign-in notice (the Contoso disclaimer) stopped the setup session's
       automatic sign-in after the domain join restart (IMG0001137, Nick: "It was waiting for me to press OKAY"), and the sign-in
       screen showed before Ready (IMG0001133). The first boot task stays off meanwhile, so the two never run at once.
       -Rearm: at the start of a run started by the hook, which Windows clears as it starts the run. #>
    $cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Mode PreLogon' -f $PSCommandPath
    New-ItemProperty -Path 'HKLM:\SYSTEM\Setup' -Name CmdLine -Value $cmd -PropertyType String -Force | Out-Null
    New-ItemProperty -Path 'HKLM:\SYSTEM\Setup' -Name SetupType -Value 2 -PropertyType DWord -Force | Out-Null
    Disable-ScheduledTask -TaskName $RunTask -ErrorAction SilentlyContinue | Out-Null
    if ($Rearm) { Write-FirstBootLog 'Setup hook armed again for this run: a restart nobody planned brings first boot back; the end of the run clears it' }
    else { Write-FirstBootLog 'Next start: first boot runs before any sign-in (Windows setup hook); the first boot task is off until then' }
}

function Clear-FirstBootPreLogon {
    # Windows signs in normally again once this run ends (the hook is set only while first boot owns the start).
    try {
        New-ItemProperty -Path 'HKLM:\SYSTEM\Setup' -Name SetupType -Value 0 -PropertyType DWord -Force | Out-Null
        New-ItemProperty -Path 'HKLM:\SYSTEM\Setup' -Name CmdLine -Value '' -PropertyType String -Force | Out-Null
    } catch { Write-FirstBootLog "Could not clear the setup hook: $($_.Exception.Message)" 'WARN' }
}

function Invoke-FirstBootAwayStart {
    <# A hybrid device away from the company network, before any sign-in. Its first session after the domain join waits about 4 minutes
       on the domain (IMG0001343 and 1344, Windows' own logs: Group Policy in the foreground 30 s for the network and 120 s for account
       information from a domain controller that cannot answer, then 60 s at the profile and 60 s before the shell), and with the connect
       screen that session came only after this run's steps (about 4 more minutes). So, on a domain member where no domain controller
       answers:
       - Group Policy's network wait at start-up is cut to 1 s until Ready (policy GpNetworkStartTimeoutPolicyValue, recorded once per job
         and put back with the setup session; IMG0001344: 30 s became 1.3 s).
       - When the plan's connect screen will be needed and the setup session is there, the session starts now: the first boot task takes
         the steps over beside it (they run as SYSTEM either way), so Windows' wait and the steps overlap instead of adding up. Without
         the setup session it never hands over: the sign-in screen must not show before Ready.
       Returns $true when it handed over (this run ends). A background Group Policy refresh was tried first (0.14.18): Windows held it
       until the session's own foreground attempt, so it saved nothing. #>
    try {
        $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction Stop
        if (-not $cs.PartOfDomain -or (Test-NimbusDomainAnswers ([string]$cs.Domain))) { return $false }
    }
    catch { return $false }
    $k = $global:NimbusFirstBoot.Job.kiosk
    try {
        # Once per job: a second record of the same value would put back this run's 1 s instead of Windows' own setting.
        if ($k -and -not $k.gpWaitCut) {
            Set-RegValue 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\System' 'GpNetworkStartTimeoutPolicyValue' 1
            $k | Add-Member -NotePropertyName gpWaitCut -NotePropertyValue $true -Force
            Save-Job
        }
    }
    catch { Write-FirstBootLog "Group Policy's start-up network wait not cut: $($_.Exception.Message)" 'WARN' }
    $connect = 0
    try { $connect = @($global:NimbusFirstBoot.Job.plan.steps | Where-Object { $_.type -eq 'secure-client' -and $_.disabled -ne $true -and (Get-NimbusFirstSignInMode $_) -eq 'connect' }).Count } catch { }
    # The early hand-over waits for its lab proof (Nick's at-home test): on only where the task sequence asks (NimbusAwayStartEarly), so
    # every other device goes on as before (0.14.18: the steps, then the session) until the proof says otherwise.
    $early = $false; try { $early = [string](Get-JobVariable 'NimbusAwayStartEarly' '') -match '^(true|1|yes)$' } catch { }
    if (-not $connect -or -not $k -or -not $early) {
        Write-FirstBootLog "No domain controller of $($cs.Domain) answers from this network: Group Policy's start-up network wait is 1 s until Ready"
        return $false
    }
    Write-FirstBootLog "No domain controller of $($cs.Domain) answers from this network and the connect screen will be needed: the setup session starts now and the first boot task carries on with the steps beside it (Windows' first sign-in after the domain join waits about 4 minutes on the domain away from the office); Group Policy's start-up network wait is 1 s until Ready"
    Clear-FirstBootPreLogon
    Enable-ScheduledTask -TaskName $RunTask -ErrorAction SilentlyContinue | Out-Null
    Start-ScheduledTask -TaskName $RunTask
    return $true
}

function Start-FirstBootViewer {
    # Before any sign-in there is no setup session: the splash runs as SYSTEM on the screen Windows shows during its setup hook.
    if (@(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Show-NimbusSplash\.ps1' }).Count) { return }
    $viewer = Join-Path $splashDir 'Viewer\Show-NimbusSplash.ps1'
    if (-not (Test-Path $viewer)) { return }
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "{0}" -StateFile "{1}"' -f $viewer, (Join-Path $splashDir 'splash.json')) | Out-Null
}

function Stop-FirstBootViewer {
    Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Show-NimbusSplash\.ps1' -and $_.ProcessId -ne $PID } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Send-FirstBootScreenUp($Arm, $RunStart) {
    <# Once per run, when the connect screen says it is up: how long Windows took from this run's start (the hand-over from the run
       before sign-in, or a restart) to the screen, and Windows' record of that stretch (firstboot-signin-events-*.log, which the ready
       watch uploads with first boot's logs). IMG0001341 and 1342 showed about 5 minutes of Please wait and Welcome off the company
       network: Group Policy, the profile and the shell start waiting on a domain controller that cannot answer. #>
    try {
        $now = Get-Date
        $since = $(if ($RunStart) { ([datetime]$RunStart).AddSeconds(-30) } else { $now.AddMinutes(-10) })
        $path = Join-Path (Split-Path $logFile) ('firstboot-signin-events-{0}.log' -f $now.ToString('yyyyMMdd-HHmmss'))
        $waits = @(Save-NimbusSignInEvents -Since $since -Until $now -Path $path)
        $minutes = $(if ($RunStart) { [math]::Round(($now - [datetime]$RunStart).TotalMinutes, 1) } else { $null })
        $why = Format-NimbusWinlogonWaits $waits
        $text = 'Connect screen on the screen{0}{1}' -f $(if ($null -ne $minutes) { " $minutes min after first boot handed over to the setup session" } else { '' }), $(if ($why) { "; Windows waited on $why" } else { '' })
        Write-FirstBootLog "$text (Windows' record: $(Split-Path $path -Leaf))"
        Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null $text @{ connectScreenMinutes = $minutes
            windowsWaits = @($waits | Select-Object -First 5 | ForEach-Object { @{ subscriber = [string]$_.subscriber; event = [int]$_.event; seconds = [double]$_.seconds; before = [string]$_.before } }) }
    }
    catch { Write-FirstBootLog "Connect screen timing not read: $($_.Exception.Message)" 'WARN' }
}

function Wait-FirstBootConnect($Arm) {
    <# The connect screen (Nick, 2026-10-24: "build it and let me test"): a remote hybrid device can take its first domain sign-in
       only with a domain controller in reach, and CONTOSO's VPN connects only after a sign-in (its SAML cannot run before logon,
       IMG0001124). The setup session is signed in already, so the screen opens Cisco Secure Client there, then signs the user in
       once in the background as runas does (Windows' secondary logon) while the VPN is up, and Windows remembers that sign-in.
       This side waits for the screen's word (<splash.json>.connect: { n, user }), checks that Windows made the user's profile (it
       makes one only for a sign-in that worked) and answers a failure back on the screen. Returns @{ account; sid; minutes }, or
       $null when no VPN sign-in is needed (a domain controller answers from here) or IT skipped it. #>
    $domain = [string]$Arm.domain
    if (Test-NimbusDomainAnswers $domain) {
        Write-FirstBootLog "Connect screen not needed: a domain controller of $domain answers from this network"
        Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null 'A domain controller answers from this network: no VPN sign-in needed before the sign-in screen' @{ firstSignIn = 'not-needed' }
        return $null
    }
    $inbox = Join-Path $splashDir 'splash.json.connect'
    Remove-Item $inbox -Force -ErrorAction SilentlyContinue
    $noteFile = Join-Path $splashDir 'splash.json.connectlog'; $notesSeen = 0
    Remove-Item $noteFile -Force -ErrorAction SilentlyContinue
    # Errors from before the connect screen stay in the viewer log; only new ones go to the timeline.
    $viewerLog = Join-Path $splashDir 'splash.json.viewer.log'; $errsSeen = @(Get-Content -LiteralPath $viewerLog -ErrorAction SilentlyContinue).Count
    $netbios = $(if ($Arm.netbios) { [string]$Arm.netbios } else { Get-NimbusDomainNetbios $domain })
    # Imaging is done here; the wait for a person is not imaging time (Nick, 2026-10-26: "will the imaging counter stop and not skew
    # image times"). The moment is kept in job.json, so a restart during the wait keeps it; the screen's clock stops at it
    # (elapsedStop), and ServiceNow gets the imaging time with the wait's first event.
    if (-not $global:NimbusFirstBoot.Job.imagedAt) { $global:NimbusFirstBoot.Job | Add-Member -NotePropertyName imagedAt -NotePropertyValue ((Get-Date).ToUniversalTime().ToString('o')) -Force; Save-Job }
    $imagedAt = [datetime]$global:NimbusFirstBoot.Job.imagedAt
    $imagingMinutes = $null
    try { if ($global:NimbusFirstBoot.Splash.started) { $imagingMinutes = [math]::Round(($imagedAt.ToUniversalTime() - ([datetime]$global:NimbusFirstBoot.Splash.started).ToUniversalTime()).TotalMinutes, 1) } } catch { }
    Add-FirstBootSplashLine 'Waiting for the VPN sign-in'
    # The sign-in here makes the person's profile from the default user's hive: the setup session's terminal is not theirs.
    Restore-KioskDefaultConsole
    Set-FirstBootSplash @{ state = 'connect'; subtitle = 'Finish setup'; title = 'Connect to finish setup'; eta = ''; creep = $null; elapsedStop = $imagedAt.ToUniversalTime().ToString('o')
        detail = "This laptop is set up and joined to **$netbios**. Connect to the company network once so Windows can remember your sign-in. After that you sign in as usual, without the VPN."
        notice = (Get-JobVariable 'NimbusConnectNotice' 'Then the sign-in screen opens. Sign in there with the same account.')
        gateNote = 'Every check passed. One last step: connect and sign in once.'
        connect = @{ domain = $domain; netbios = $netbios; vpnUi = [string]$Arm.vpnUi; answer = 0; error = '' } }
    # On the timeline (info, not a progress line that only updates the status): imaging time and the user's VPN wait are told apart
    # (Nick, 2026-11-06, "Hybrid speed?? Fix it first": IMG0001212 read 32 min, of which 20.7 were imaging and 9 the user).
    Send-FirstBootEvent 'firstboot' $null 'info' $null "Imaging done$(if ($null -ne $imagingMinutes) { " in $imagingMinutes min" }); waiting for the user to connect to the company VPN and sign in once (first sign-in away from the office)" @{ firstSignIn = 'waiting'; imagedAt = $imagedAt.ToUniversalTime().ToString('o'); imagingMinutes = $imagingMinutes }
    Write-FirstBootLog "Connect screen up: waiting for the VPN and one sign-in to $netbios ($domain)"
    $started = Get-Date; $lastN = 0; $nextControl = Get-Date; $nextBeat = (Get-Date).AddMinutes(10); $refused = 0; $dnsSeen = $null
    $waitState = @{ refusedSince = $null }; $graceHours = 24; try { $graceHours = [double](Get-JobVariable 'NimbusPersonWaitGraceHours' 24) } catch { }
    # The screen is up once it writes its first note or viewer line (Send-FirstBootScreenUp, once per run).
    $runStart = $null; try { $runStart = (Get-Process -Id $PID -ErrorAction Stop).StartTime } catch { }
    $errsAtStart = $errsSeen; $screenUpTold = $false
    while ($true) {
        Start-Sleep -Seconds 2
        # The VPN brings its own DNS servers: an empty answer cached from before then must not hide the domain controllers from
        # Windows' sign-in, so the DNS cache is emptied whenever the adapters' DNS servers change.
        try {
            $dnsNow = (@(Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction Stop | ForEach-Object { "$($_.InterfaceIndex)=$($_.ServerAddresses -join ',')" }) | Sort-Object) -join ';'
            if ($null -ne $dnsSeen -and $dnsNow -ne $dnsSeen) { Clear-DnsClientCache; Write-FirstBootLog 'DNS servers changed (VPN); emptied the DNS cache' }
            $dnsSeen = $dnsNow
        }
        catch { }
        # What happened on the screen (NimbusConnect.ps1 Write-ConnectNote: Secure Client opened, its window, why not), into this log;
        # lines marked "!" also on the job's timeline, so IT sees it without the device (IMG0001127: the button seemed to do nothing).
        try {
            $notes = @(Get-Content -LiteralPath $noteFile -ErrorAction Stop)
            foreach ($line in @($notes | Select-Object -Skip $notesSeen)) {
                Write-FirstBootLog "Connect screen: $line"
                $text = ([string]$line -replace '^\S+\s+', '')
                if ($text.StartsWith('! ')) { Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null ('Connect screen: ' + $text.Substring(2)) @{ connectNote = $text.Substring(2) } }
            }
            $notesSeen = $notes.Count
        }
        catch { }
        # The screen's own error notes (Write-ViewerError: errors it survived), on the timeline too (IMG0001129 froze with no word).
        # The same file holds the screen's plain notes (Write-ViewerNote: its size, a cancel), which stay in this log only
        # (IMG0001342 showed "Connect screen error: ... Screen 1024 x 768 pixels" on the timeline).
        try {
            $errs = @(Get-Content -LiteralPath $viewerLog -ErrorAction Stop)
            foreach ($line in @($errs | Select-Object -Skip $errsSeen | Select-Object -First 10)) {
                if (-not (Test-NimbusViewerErrorLine $line)) { Write-FirstBootLog "Connect screen note: $line"; continue }
                Write-FirstBootLog "Connect screen error: $line" 'WARN'
                Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "Connect screen error: $line" @{ connectNote = "error: $line" }
            }
            $errsSeen = $errs.Count
        }
        catch { }
        if (-not $screenUpTold -and ($notesSeen -gt 0 -or $errsSeen -gt $errsAtStart)) { $screenUpTold = $true; Send-FirstBootScreenUp $Arm $runStart }
        $said = $null
        if (Test-Path $inbox) { try { $said = [IO.File]::ReadAllText($inbox).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { } }
        if ($said -and [long]$said.n -gt $lastN) {
            $lastN = [long]$said.n
            $user = [string]$said.user
            Write-FirstBootLog "The connect screen signed in $user; checking that Windows kept it"
            $found = $null
            for ($i = 0; $i -lt 10 -and -not $found; $i++) { $found = Find-NimbusDomainProfile $user; if (-not $found) { Start-Sleep -Seconds 2 } }
            $machineSid = $null; try { $machineSid = (Get-LocalUser -ErrorAction Stop | Select-Object -First 1).SID.AccountDomainSid.Value } catch { }
            if ($found -and $found.sid -like 'S-1-5-21-*' -and (-not $machineSid -or -not $found.sid.StartsWith("$machineSid-"))) {
                $minutes = [int][math]::Round(((Get-Date).ToUniversalTime() - $imagedAt.ToUniversalTime()).TotalMinutes)
                Write-FirstBootLog "Windows has a profile for $($found.account) ($($found.sid), $($found.path)); first sign-in done after $minutes min"
                Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "Signed in once as $($found.account) over the company network; Windows signs this account in without the VPN from now on" @{ firstSignIn = 'done'; account = $found.account; minutes = $minutes; imagedAt = $imagedAt.ToUniversalTime().ToString('o'); imagingMinutes = $imagingMinutes }
                return @{ account = $found.account; sid = $found.sid; minutes = $minutes }
            }
            $why = $(if ($found) { "$user is an account of this computer, not of the domain" } else { "Windows did not keep a profile for $user" })
            Write-FirstBootLog "Connect screen sign-in not confirmed: $why" 'WARN'
            $connect = @{}; foreach ($k in $global:NimbusFirstBoot.Splash.connect.Keys) { $connect[$k] = $global:NimbusFirstBoot.Splash.connect[$k] }
            $connect.answer = $lastN; $connect.error = $(if ($found) { "Sign in with your company account ($netbios), not an account of this laptop." } else { 'Windows did not keep that sign-in. Check that the VPN is still connected, then sign in again.' })
            Set-FirstBootSplash @{ connect = $connect }
        }
        if ((Get-Date) -ge $nextControl) {
            # IT can still cancel the job, or skip the VPN sign-in (the user brings the laptop to the office instead). The device can sit
            # here off or asleep for hours and its token can lapse: a refusal does not end this wait at once (Nick, 2026-11-12), only IT's
            # cancel or abort does; the screen stays up and the call is tried again every 30 s (Write-FirstBootRefusal). It lasts while the
            # token works (Keep Waiting moves it on); only a day of refusals in a row ends it, as a skip (Update-NimbusPersonWait).
            $nextControl = (Get-Date).AddSeconds(30)
            $resp = $null; $status = $null
            try { $resp = Invoke-FirstBootApi 'GET' 'control' $null -Attempts 1 } catch { $status = $_.Exception.Data['Status'] }
            $answer = Resolve-NimbusControl $resp $status $refused -KeepWaiting
            Write-FirstBootRefusal 'connect screen' $refused $answer.refused $status
            $refused = $answer.refused
            if ($answer.command -in 'abort', 'cancelled') { Stop-FirstBootJob $answer.command; exit }
            $lapse = Update-NimbusPersonWait -State $waitState -Refused $refused -GraceHours $graceHours
            if ($lapse.lapsed) {
                Write-FirstBootLog "ServiceNow has refused this job for $($lapse.hours) h in a row (its time ran out and nobody pressed Keep Waiting): the connect screen ends as a skip" 'WARN'
                try { Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "The job's time ran out at the connect screen ($($lapse.hours) h without ServiceNow): the first sign-in needs the office network" @{ firstSignIn = 'lapsed' } } catch { }
                return $null
            }
            if ($answer.command -eq 'skip') {
                Write-FirstBootLog 'IT skipped the VPN sign-in'
                Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null 'IT skipped the VPN sign-in: the first sign-in needs the office network' @{ firstSignIn = 'skipped' }
                return $null
            }
        }
        if ((Get-Date) -ge $nextBeat) {
            $nextBeat = (Get-Date).AddMinutes(10)
            try { Send-FirstBootEvent 'firstboot' $null 'progress' $null "Still waiting for the VPN sign-in ($([int]((Get-Date).ToUniversalTime() - $imagedAt.ToUniversalTime()).TotalMinutes) min)" @{ firstSignIn = 'waiting' } } catch { }
        }
    }
}

function Wait-FirstBootDashboard($Arm) {
    <# The dashboard setup screen (Nick, 2026-11-07): the tech picks this display's dashboard (defined in ServiceNow) and types its
       account's password. The wait for the tech is not imaging time, as at the connect screen. The password crosses from the screen
       (the setup session) to here only encrypted with a key made for this wait (RSA, the private half only in this process), is
       checked with Windows (a wrong one goes back on the screen at once), and is kept only in memory until the automatic sign-in
       stores it. Returns @{ dashboard; account; domain; local; password; minutes }, or $null when IT skipped the dashboard. #>
    $inbox = Join-Path $splashDir 'splash.json.dashboard'
    Remove-Item $inbox -Force -ErrorAction SilentlyContinue
    $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider(2048)
    $rsa.PersistKeyInCsp = $false
    $list = @($Arm.dashboards)
    if (-not $global:NimbusFirstBoot.Job.imagedAt) { $global:NimbusFirstBoot.Job | Add-Member -NotePropertyName imagedAt -NotePropertyValue ((Get-Date).ToUniversalTime().ToString('o')) -Force; Save-Job }
    $imagedAt = [datetime]$global:NimbusFirstBoot.Job.imagedAt
    $imagingMinutes = $null
    try { if ($global:NimbusFirstBoot.Splash.started) { $imagingMinutes = [math]::Round(($imagedAt.ToUniversalTime() - ([datetime]$global:NimbusFirstBoot.Splash.started).ToUniversalTime()).TotalMinutes, 1) } } catch { }
    $shown = @($list | ForEach-Object { @{ name = [string]$_.name; summary = (Get-NimbusDashboardSummary $_); account = [string]$_.account } })
    $dash = @{ key = $rsa.ToXmlString($false); dashboards = $shown; allowLocal = [bool]$Arm.allowLocal; answer = 0; error = ''; field = '' }
    Add-FirstBootSplashLine 'Waiting for the tech to set up the dashboard'
    Set-FirstBootSplash @{ state = 'dashboard'; subtitle = 'Dashboard setup'; title = 'Set up the dashboard'; eta = ''; creep = $null; elapsedStop = $imagedAt.ToUniversalTime().ToString('o')
        detail = "Pick the dashboard and type its account's password. Imaging time is paused."
        notice = 'Windows signs this account in by itself from now on, after every restart.'
        gateNote = 'Every check passed. One last step: the dashboard.'
        dashboard = $dash }
    Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "Imaging done$(if ($null -ne $imagingMinutes) { " in $imagingMinutes min" }); waiting for the tech to set up the dashboard" @{ dashboardSetup = 'waiting'; imagedAt = $imagedAt.ToUniversalTime().ToString('o'); imagingMinutes = $imagingMinutes }
    Write-FirstBootLog "Dashboard setup screen up: $($list.Count) dashboard(s) from ServiceNow"
    $lastN = 0; $nextControl = Get-Date; $nextBeat = (Get-Date).AddMinutes(10); $refused = 0
    $waitState = @{ refusedSince = $null }; $graceHours = 24; try { $graceHours = [double](Get-JobVariable 'NimbusPersonWaitGraceHours' 24) } catch { }
    try {
        while ($true) {
            Start-Sleep -Seconds 1
            $said = $null
            if (Test-Path $inbox) { try { $said = [IO.File]::ReadAllText($inbox).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { } }
            if ($said -and [long]$said.n -gt $lastN) {
                $lastN = [long]$said.n
                Remove-Item $inbox -Force -ErrorAction SilentlyContinue
                $why = ''; $field = ''; $pw = $null; $pick = $null
                $i = -1; [void][int]::TryParse([string]$said.pick, [ref]$i)
                if ($i -lt 0 -or $i -ge $list.Count) { $why = 'Choose a dashboard.'; $field = 'pick' }
                else { $pick = $list[$i] }
                $acct = Test-NimbusDashboardAccount -Account ([string]$said.account) -AllowLocal:([bool]$Arm.allowLocal) -Domain $(if ($Arm.domain) { [string]$Arm.domain } else { 'AzureAD' })
                if (-not $why -and -not $acct.ok) { $why = $acct.why; $field = 'account' }
                if (-not $why) {
                    try { $bytes = $rsa.Decrypt([Convert]::FromBase64String([string]$said.secret), $true); $pw = [Text.Encoding]::UTF8.GetString($bytes); [Array]::Clear($bytes, 0, $bytes.Length) }
                    catch { $why = 'The password did not reach setup. Type it again.'; $field = 'password' }
                    if (-not $why -and -not $pw) { $why = 'Type the password.'; $field = 'password' }
                }
                # Lab tests: a stand-in local account, made here with the typed password when it is not on the device yet.
                if (-not $why -and $acct.local -and $Arm.createLocal -and -not (Get-LocalUser -Name $acct.account -ErrorAction SilentlyContinue)) {
                    try {
                        New-LocalUser -Name $acct.account -Password (ConvertTo-SecureString $pw -AsPlainText -Force) -PasswordNeverExpires -AccountNeverExpires -UserMayNotChangePassword -Description 'Nimbus dashboard stand-in account (lab)' | Out-Null
                        Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $acct.account -ErrorAction SilentlyContinue
                        Write-FirstBootLog "Made the stand-in local account $($acct.account) for the dashboard (lab)"
                    }
                    catch { $why = "The stand-in account $($acct.account) could not be made: $($_.Exception.Message)"; $field = 'account' }
                }
                if (-not $why) {
                    Write-FirstBootLog "Checking the dashboard account $($acct.account) with Windows"
                    $check = Test-NimbusDashboardSignIn -Account $acct.account -Domain $acct.domain -Password $pw
                    if (-not $check.ok) { $why = $check.why; $field = 'password'; Write-FirstBootLog "Dashboard account not accepted: error $($check.code)" 'WARN' }
                }
                if ($why) {
                    $pw = $null
                    $d2 = @{}; foreach ($k in $global:NimbusFirstBoot.Splash.dashboard.Keys) { $d2[$k] = $global:NimbusFirstBoot.Splash.dashboard[$k] }
                    $d2.answer = $lastN; $d2.error = $why; $d2.field = $field
                    Set-FirstBootSplash @{ dashboard = $d2 }
                    Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "Dashboard setup: $why" @{ dashboardSetup = 'refused'; field = $field }
                    continue
                }
                $minutes = [int][math]::Round(((Get-Date).ToUniversalTime() - $imagedAt.ToUniversalTime()).TotalMinutes)
                $summary = Get-NimbusDashboardSummary $pick
                Write-FirstBootLog "Dashboard set up: $($pick.name) ($summary) as $($acct.account), after $minutes min"
                Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "Dashboard set up by the tech in $minutes min: $($pick.name) ($summary) as $($acct.account). The password is not recorded." @{
                    dashboardSetup = 'done'; dashboard = [string]$pick.name; account = $acct.account; pages = @($pick.pages).Count; everySeconds = $pick.everySeconds; kiosk = [bool]$pick.kiosk; teams = [bool]$pick.teams
                    minutes = $minutes; imagedAt = $imagedAt.ToUniversalTime().ToString('o'); imagingMinutes = $imagingMinutes }
                $d2 = @{}; foreach ($k in $global:NimbusFirstBoot.Splash.dashboard.Keys) { $d2[$k] = $global:NimbusFirstBoot.Splash.dashboard[$k] }
                $d2.answer = $lastN; $d2.error = ''; $d2.done = $true; $d2.key = ''
                Set-FirstBootSplash @{ dashboard = $d2 }
                return @{ dashboard = $pick; account = $acct.account; domain = $acct.domain; local = $acct.local; password = $pw; minutes = $minutes }
            }
            if ((Get-Date) -ge $nextControl) {
                # IT can still cancel the job, or skip the dashboard (the display is set up by hand instead). As at the connect screen, a
                # refusal (a lapsed token) does not end this wait at once; it lasts while the token works, and only a day of refusals in a
                # row ends it, as a skip (Update-NimbusPersonWait).
                $nextControl = (Get-Date).AddSeconds(30)
                $resp = $null; $status = $null
                try { $resp = Invoke-FirstBootApi 'GET' 'control' $null -Attempts 1 } catch { $status = $_.Exception.Data['Status'] }
                $answer = Resolve-NimbusControl $resp $status $refused -KeepWaiting
                Write-FirstBootRefusal 'dashboard setup' $refused $answer.refused $status
                $refused = $answer.refused
                if ($answer.command -in 'abort', 'cancelled') { Stop-FirstBootJob $answer.command; exit }
                $lapse = Update-NimbusPersonWait -State $waitState -Refused $refused -GraceHours $graceHours
                if ($lapse.lapsed) {
                    Write-FirstBootLog "ServiceNow has refused this job for $($lapse.hours) h in a row (its time ran out and nobody pressed Keep Waiting): the dashboard setup ends as a skip" 'WARN'
                    try { Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null "The job's time ran out at the dashboard setup ($($lapse.hours) h without ServiceNow): Windows opens its sign-in screen, and the display is set up by hand" @{ dashboardSetup = 'lapsed' } } catch { }
                    return $null
                }
                if ($answer.command -eq 'skip') {
                    Write-FirstBootLog 'IT skipped the dashboard setup'
                    Send-FirstBootEvent 'firstboot' $Arm.stepId 'info' $null 'IT skipped the dashboard setup: Windows opens its sign-in screen, and the display is set up by hand' @{ dashboardSetup = 'skipped' }
                    return $null
                }
            }
            if ((Get-Date) -ge $nextBeat) {
                $nextBeat = (Get-Date).AddMinutes(10)
                try { Send-FirstBootEvent 'firstboot' $null 'progress' $null "Still waiting for the tech to set up the dashboard ($([int]((Get-Date).ToUniversalTime() - $imagedAt.ToUniversalTime()).TotalMinutes) min)" @{ dashboardSetup = 'waiting' } } catch { }
            }
        }
    }
    finally { $rsa.Clear(); Remove-Item $inbox -Force -ErrorAction SilentlyContinue }
}
#endregion

# The file, else its newer or last good copy when a power cut left it unreadable (IMG0001160).
$job = Read-NimbusJsonDurable $jobFile
if (-not $job) { throw "The job file cannot be read: $jobFile" }
foreach ($p in 'kiosk', 'doneSteps', 'trustThumbprint', 'watchStarted', 'firstbootDone', 'variables') {
    if (-not ($job.PSObject.Properties.Name -contains $p)) { $job | Add-Member -NotePropertyName $p -NotePropertyValue $null }
}
$global:NimbusFirstBoot.Job = $job
# The task sequence variables the boot image ended with (plan.variables plus the device's).
$Variables = if ($job.variables) { ConvertTo-Hashtable $job.variables } else { @{} }
if (-not ($Variables -is [hashtable])) { $Variables = @{} }
function Get-JobVariable([string] $Name, $Default) {
    $v = $Variables[$Name]
    if ($null -eq $v -or [string]$v -eq '') { return $Default }
    return $v
}
function Join-Text([string] $First, [string] $Second) { if ($Second) { "$First $Second" } else { $First } }
$global:NimbusFirstBoot.Seq = [int]$job.seq
$outboxFile = Join-Path $root 'outbox.json'
$global:NimbusFirstBoot.Outbox = Read-NimbusOutbox $outboxFile
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

#region Setup: the locked-down splash session (runs inside SetupComplete.cmd)
if ($Mode -eq 'Setup') {
    # A hybrid job's domain join file has done its work in Windows setup: off the disk before anything else.
    try { $cleared = Clear-NimbusUnattendSecrets; if ($cleared) { Write-FirstBootLog "Removed the domain join file from $cleared unattend file(s)" } }
    catch { Write-FirstBootLog "Could not clear the unattend files: $($_.Exception.Message)" 'WARN' }
    try {
        if ($job.trustCert) {
            $cert = Import-Certificate -FilePath (Join-Path $root $job.trustCert) -CertStoreLocation 'Cert:\LocalMachine\Root'
            $job.trustThumbprint = $cert.Thumbprint
            Write-FirstBootLog "Lab build: trusting $($cert.Thumbprint) until the job ends"
        }
        $job.kiosk = [pscustomobject]@{ user = $KioskUser; registry = @(); defaultConsole = $false }
        $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#%+=?@'
        $bytes = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $pw = 'Nb1!' + (-join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] }))
        if (Get-LocalUser -Name $KioskUser -ErrorAction SilentlyContinue) { Remove-LocalUser -Name $KioskUser }
        # FullName is what Windows' own first sign-in screen shows ("Contoso, Preparing Windows").
        New-LocalUser -Name $KioskUser -FullName ([string](Get-JobVariable 'NimbusCompanyName' 'Nimbus')) -Password (ConvertTo-SecureString $pw -AsPlainText -Force) -AccountNeverExpires -PasswordNeverExpires `
            -UserMayNotChangePassword -Description 'Nimbus setup screen; removed when the job ends' | Out-Null
        Add-LocalGroupMember -SID 'S-1-5-32-545' -Member $KioskUser -ErrorAction SilentlyContinue
        # wscript and Start-NimbusSplash.vbs; where VBScript is gone, PowerShell hidden with Start-NimbusSplash.ps1.
        $shell = Get-NimbusSplashShellCommand -SplashDir $splashDir
        # That PowerShell only stays hidden under the console host (Windows Terminal would show a window), so the setup account's first
        # sign-in starts with it as the default terminal, from the default user's hive. Noted first, so even a half-done change is
        # taken out again (Restore-KioskDefaultConsole). Never a reason to stop: the session starts all the same.
        if (-not (Test-Path -LiteralPath (Join-Path $env:SystemRoot 'System32\wscript.exe'))) {
            $job.kiosk.defaultConsole = $true
            try { Set-NimbusDashboardDefaultConsole; Write-FirstBootLog 'No VBScript on this Windows: the splash session starts through PowerShell, with the console host as its terminal' }
            catch { Write-FirstBootLog "The splash session's terminal was not set: $($_.Exception.Message)" 'WARN' }
        }
        Set-RegValue $winlogon 'Shell' $shell 'String'
        Set-RegValue $winlogon 'AutoAdminLogon' '1' 'String'
        Set-RegValue $winlogon 'DefaultUserName' $KioskUser 'String'
        Set-RegValue $winlogon 'DefaultDomainName' '.' 'String'
        New-ItemProperty -Path $winlogon -Name DefaultPassword -Value $pw -PropertyType String -Force | Out-Null
        $pw = $null
        $sys = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
        $exp = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer'
        Set-RegValue $sys 'EnableFirstLogonAnimation' 0
        Set-RegValue $sys 'DisableTaskMgr' 1
        Set-RegValue $sys 'DisableLockWorkstation' 1
        Set-RegValue $sys 'DisableChangePassword' 1
        Set-RegValue $sys 'HideFastUserSwitching' 1
        Set-RegValue $exp 'NoLogoff' 1
        Set-RegValue $exp 'NoClose' 1
        # A restart during setup goes straight back into the splash, never by way of the lock screen (Nick, 2026-10-12: "it took
        # me to the login screen, then it restarted again"); put back with the rest when the session is removed.
        Set-RegValue 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization' 'NoLockScreen' 1
        # Windows Update does not restart the device by itself while the setup session is signed in: the connect screen may wait
        # overnight for its person (IMG0001126: three update restarts at 4:40 AM, then the VM hung). NoAutoRebootWithLoggedOnUsers
        # alone is not enough on a device whose updates no policy manages yet (IMG0001131 restarted twice at 11:30 PM), so automatic
        # updates are off as well until Ready; Intune manages them after. Put back with the rest.
        Set-RegValue 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' 'NoAutoRebootWithLoggedOnUsers' 1
        Set-RegValue 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' 'NoAutoUpdate' 1
        Save-Job
        Write-FirstBootLog "Splash session ready: $KioskUser signs in automatically with the splash as its shell"
        # Before the splash session starts, so its elapsed time is right from the first frame (the
        # staged count misses Windows' own setup). The run task tries again if this fails.
        try {
            Read-SplashState
            if (Set-SplashStart -Attempts 2) { Write-FirstBootLog 'Splash start time set from ServiceNow' }
        }
        catch { Write-FirstBootLog "Splash start time not set yet: $($_.Exception.Message)" 'WARN' }
        # A timeline milestone (an info event with a step): Windows has set itself up. With the
        # boot image's restart event it shows how long Windows' own setup took.
        # With the screen's percent: the first thing ServiceNow hears from Windows matches the device.
        # On its own, through the outbox: with no network the start time above fails, and IMG0001496 (the cable out as Windows
        # finished its setup) lost this milestone with it.
        try {
            $pctNow = $(if ($global:NimbusFirstBoot.Splash -and $null -ne $global:NimbusFirstBoot.Splash.percent) { [int]$global:NimbusFirstBoot.Splash.percent } else { $null })
            Send-FirstBootEvent 'firstboot' 'windows-setup' 'info' $pctNow 'Windows finished its own setup' @{}
        }
        catch { Write-FirstBootLog "The Windows setup milestone was not queued: $($_.Exception.Message)" 'WARN' }
    }
    catch {
        # Without the session the job still runs; the sign-in screen just shows earlier.
        Write-FirstBootLog "Splash session not created: $($_.Exception.Message)" 'ERROR'
        try { Remove-Kiosk } catch { }
    }
    finally {
        # The connect screen waits for a person who may come back days later, as long as the job's token works (Keep Waiting moves it on
        # past 72 h): no time limit on the task (0), the wait ends itself (Update-NimbusPersonWait). Six hours for every other job.
        $runHours = 6
        try { if (@($job.plan.steps | Where-Object { $_.type -eq 'secure-client' -and $_.disabled -ne $true -and (Get-NimbusFirstSignInMode $_) -eq 'connect' }).Count) { $runHours = 0 } } catch { }
        # The dashboard setup screen waits for its tech too.
        try { if (@($job.plan.steps | Where-Object { $_.type -eq 'dashboard' -and $_.disabled -ne $true }).Count) { $runHours = 0 } } catch { }
        Register-SystemTask $RunTask $PSCommandPath '-Mode Run' -LimitHours $runHours
        Start-ScheduledTask -TaskName $RunTask
        Remove-Item (Join-Path $env:WINDIR 'Setup\Scripts\SetupComplete.cmd') -Force -ErrorAction SilentlyContinue
        Write-FirstBootLog 'First boot task started'
    }
    return
}
#endregion

#region Run: the firstboot steps behind the splash (the task, again after every restart)
# Started by Windows' setup hook before any sign-in (PreLogon): whatever ends that run, an error too, Windows must be able to sign in
# after it and the first boot task must be back, so the hook goes and the task is on again. Other modes end as before.
trap { if ($Mode -eq 'PreLogon') { Clear-FirstBootPreLogon; Enable-ScheduledTask -TaskName $RunTask -ErrorAction SilentlyContinue | Out-Null; Write-FirstBootLog "Before sign-in run stopped: $($_.Exception.Message)" 'ERROR' }; break }
if ($Mode -eq 'PreLogon') {
    if ($job.firstbootDone) { Clear-FirstBootPreLogon; return }
    Write-FirstBootLog 'First boot runs before any sign-in (Windows setup hook); the splash shows as SYSTEM'
    # What Windows says about its setup while this runs: some installers wait while setup is in progress (IMG0001142: Microsoft
    # 365 Apps' Click-to-Run started here and did nothing for 45 minutes).
    $su = Get-ItemProperty 'HKLM:\SYSTEM\Setup' -ErrorAction SilentlyContinue
    Write-FirstBootLog ("Windows setup state: SystemSetupInProgress {0}, SetupType {1}, OOBEInProgress {2}, SetupPhase {3}, RestartSetup {4}" -f $su.SystemSetupInProgress, $su.SetupType, $su.OOBEInProgress, $su.SetupPhase, $su.RestartSetup)
    # Windows clears its setup hook as it starts this run (SetupType 0 above): armed again at once, so a restart nobody planned
    # brings first boot back at the next start. IMG0001159: Windows' own servicing restart after a cumulative update came 11 s into
    # this run; with the hook gone and the first boot task off, nothing ran again and the device sat on a stale splash (a power
    # cut does the same). Every way this run ends clears it (its end, the connect screen, the trap above), and a restart first boot
    # asks for sets it on purpose.
    Set-FirstBootPreLogon -Rearm
    if (Invoke-FirstBootAwayStart) { return }
}
if ($job.firstbootDone) { Unregister-ScheduledTask -TaskName $RunTask -Confirm:$false -ErrorAction SilentlyContinue; return }
Read-SplashState
if ($Mode -eq 'PreLogon') { Start-FirstBootViewer }
Set-FirstBootSplash @{ state = 'progress'; subtitle = 'Setting up Windows'; title = 'Setting up Windows'; detail = 'Windows is installed. Finishing the setup.'
    notice = (Get-JobVariable 'NimbusNotice' 'Leave this device on and plugged in. Sign-in opens when every check passes.'); eta = ''; creep = $null }
Write-FirstBootLog "First boot running, job $($job.jobId)"
# The model's Azure Boot test made the restart into Windows (Start-NimbusAzureBootTest, in WinPE): its result, once (HANDOFF (29b), (30b)).
$azureMarker = Join-Path $env:ProgramData 'Nimbus\azure-boot-test.json'
if (Test-Path -LiteralPath $azureMarker) {
    try {
        $r = Get-NimbusAzureBootTestResult ([IO.File]::ReadAllText($azureMarker).TrimStart([char]0xFEFF) | ConvertFrom-Json)
        Write-FirstBootLog $r.message $(if ($r.data.azureBootTest -eq 'back') { 'OK' } else { 'WARN' })
        Send-FirstBootEvent 'firstboot' $null 'info' $null $r.message $r.data
    }
    catch { Write-FirstBootLog "The Azure Boot test result was not sent: $($_.Exception.Message)" 'WARN' }
    Remove-Item -LiteralPath $azureMarker -Force -ErrorAction SilentlyContinue
}
# No sleep and no lid action until Ready (the ready watch puts the original power plan back).
try {
    $original = Set-NimbusSetupPower
    if ($original) { $job | Add-Member -NotePropertyName powerPlan -NotePropertyValue $original -Force; Save-Job; Write-FirstBootLog "Power plan: Nimbus setup (no sleep); $original comes back at Ready" }
}
catch { Write-FirstBootLog "Could not keep the device awake: $($_.Exception.Message)" 'WARN' }
if (-not @($job.doneSteps | Where-Object { $_ }).Count) { Add-FirstBootSplashLine 'Windows started' }
try { [void](Set-SplashStart) }
catch { Write-FirstBootLog "Could not read the job start time: $($_.Exception.Message)" 'WARN' }

$context = @{
    Plan = $job.plan; Phase = 'firstboot'; FirstBoot = $true; LogFile = $logFile; Mode = $Mode
    EngineDir = $PSScriptRoot; ApiBase = $job.apiBase; JobToken = $job.jobToken
    Log = { param($m, $l = 'INFO') Write-FirstBootLog $m $l }
    Api = { param($method, $path, $body) Invoke-FirstBootApi $method $path $body }
    Event = { param($phase, $step, $status, $percent, $message, $data) Send-FirstBootEvent $phase $step $status $percent $message $data }
    CurrentSeq = { $global:NimbusFirstBoot.Seq }
    Splash = { param([hashtable] $patch) Set-FirstBootSplash $patch }
    SplashState = { $global:NimbusFirstBoot.Splash }
    SplashLine = { param([string] $text) Add-FirstBootSplashLine $text }
    DoneSteps = @($job.doneSteps)
    Variables = $Variables
    OnStepDone = { param($id) $global:NimbusFirstBoot.Job.doneSteps = @(@($global:NimbusFirstBoot.Job.doneSteps) + $id | Where-Object { $_ }); Save-Job }
    # The job finishes when the sign-in screen is up, which the ready watch reports.
    DeferFinish = $true
}

while ($true) {
    $context.DoneSteps = @($job.doneSteps)
    $context.FailureReason = $null; $context.FailedStepId = $null
    $context.RestartNow = $false
    $ok = @(& (Join-Path $PSScriptRoot 'Invoke-NimbusEngine.ps1') -Context $context)
    if ($context.RestartNow) {
        # The steps done so far are saved (doneSteps); this task starts again at the next boot and the
        # splash session signs in again, so the job picks up where it left off.
        Write-FirstBootLog 'Restarting; first boot continues after the restart'
        Save-Job
        try { Send-FirstBootEvent 'firstboot' $null 'progress' ([int]$global:NimbusFirstBoot.Splash.percent) 'Restarting; setup carries on after the restart' @{} } catch { }
        # Said on screen with a countdown first (Nick, 2026-10-12: "it just reboots with no warning"). NimbusRestartWarnSeconds, default 15.
        $warn = [math]::Max(0, [int](Get-JobVariable 'NimbusRestartWarnSeconds' 15))
        if ($warn) {
            Set-FirstBootSplash @{ title = 'Restarting'; eta = 'Restarting'; creep = $null
                detail = 'A restart finishes this step. Restarting in **{countdown}**; setup carries on by itself afterwards.'
                countdownSeconds = $warn; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($warn).ToString('o') }
            Start-Sleep -Seconds $warn
        }
        # A BitLocker script the ready check did not wait for (it was on and encrypting) finishes before any restart.
        try { [void](Wait-NimbusHandedScripts -Log { param($m) Write-FirstBootLog $m }) } catch { Write-FirstBootLog "The wait for the BitLocker script failed: $($_.Exception.Message)" 'WARN' }
        # After this restart first boot carries on before any sign-in (the domain's policies, its sign-in notice above all, may
        # apply from now on, and a sign-in must not come before Ready).
        Set-FirstBootPreLogon
        Restart-Computer -Force
        return
    }
    if ($ok.Count -and $ok[-1] -eq $true) { break }

    # Needs attention: the splash stays up and the device waits for IT in ServiceNow.
    # The logs go to Azure at once, so IT can see what happened without the device.
    $logsSent = $true
    try { Invoke-StepLogUpload @{ id = 'failure-logs' } @{ Api = $context.Api; LogFile = $logFile } | Out-Null } catch { $logsSent = $false; Write-FirstBootLog "Could not upload the logs: $($_.Exception.Message)" 'WARN' }
    # The splash says where it stopped in words; the error is in the splash log and in ServiceNow.
    $title = if ($context.FailureTitle) { [string]$context.FailureTitle } else { 'Setting up Windows' }
    $where = $title.Substring(0, 1).ToLowerInvariant() + $title.Substring(1)
    Set-FirstBootSplash @{ state = 'attention'; subtitle = 'Paused, needs attention'; title = 'Needs attention'
        detail = "Setup stopped while **$where**. Windows is installed and nothing is lost. IT has been notified and can retry or skip this step remotely."
        notice = (Join-Text (Get-JobVariable 'NimbusAttentionNotice' 'It is safe to leave this device on. It waits here until IT responds.') (Get-JobVariable 'NimbusSupportText' '')); eta = 'Waiting for IT'; creep = $null
        attentionUrl = $(if ($job.plan.links) { $job.plan.links.job } else { $null })
        gateNote = 'Sign-in stays locked until IT retries or skips the failed step.' }
    # What the screen shows, on the job (HANDOFF (58b)): the splash takes it in the setup session, where the screen is (this task runs as
    # SYSTEM in another session and would see black). Anything over the splash, a Windows error box, shows too.
    try {
        [void](Send-NimbusScreenShot -SplashFile (Join-Path $splashDir 'splash.json') -Post (New-NimbusScreenPost -ApiBase ([string]$job.apiBase) -JobId ([string]$job.jobId) -Token ([string]$job.jobToken)) `
            -Step ([string]$context.FailedStepId) -Phase 'firstboot' -Reason 'attention' -Seq $global:NimbusFirstBoot.Seq -Log { param($m) Write-FirstBootLog $m })
    }
    catch { Write-FirstBootLog "Screenshot not sent: $($_.Exception.Message)" 'WARN' }
    $command = 'none'; $refused = 0
    while ($command -eq 'none') {
        Start-Sleep -Seconds 15
        $reached = $true; $resp = $null; $status = $null
        # One try per round (the loop is the retry); a job cancelled in ServiceNow ends here too (Resolve-NimbusControl).
        try { $resp = Invoke-FirstBootApi 'GET' 'control' $null -Attempts 1 } catch { $reached = $false; $status = $_.Exception.Data['Status'] }
        $answer = Resolve-NimbusControl $resp $status $refused
        $command = $answer.command; $refused = $answer.refused
        # Logs that could not go when it failed (network down) go as soon as ServiceNow answers again.
        if (-not $logsSent -and $reached) {
            try { Invoke-StepLogUpload @{ id = 'failure-logs' } @{ Api = $context.Api; LogFile = $logFile } | Out-Null; $logsSent = $true; Write-FirstBootLog 'Uploaded the failure logs now that ServiceNow answers' }
            catch { Write-FirstBootLog "Still could not upload the logs: $($_.Exception.Message)" 'WARN' }
        }
        if (-not $command) { $command = 'none' }
    }
    Write-FirstBootLog "IT sent: $command"
    if ($command -eq 'skip' -and $context.FailedStepId) { & $context.OnStepDone $context.FailedStepId }
    # Retry asks ServiceNow for the step's secrets again (?retry=), so a password fixed in Settings meanwhile is the one used;
    # what it sent before is kept only as the last resort (Get-NimbusJobSecret).
    if ($command -eq 'retry' -and $context.SecretAnswers) {
        if (-not $context.SecretEarlier) { $context.SecretEarlier = @{} }
        foreach ($k in @($context.SecretAnswers.Keys)) { $context.SecretEarlier[$k] = $context.SecretAnswers[$k] }
        $context.SecretAnswers = @{}
    }
    if ($command -in 'abort', 'cancelled') { Stop-FirstBootJob $command; return }
    $said = if ($command -eq 'skip') { 'IT skipped the step that stopped' } else { 'IT asked to try the step again' }
    Add-FirstBootSplashLine $said
    Set-FirstBootSplash @{ state = 'progress'; subtitle = 'Setting up Windows'; title = 'Carrying on'; detail = "$said."; eta = ''
        gateNote = (Get-JobVariable 'NimbusGateNote' 'Sign-in opens when every check passes. Optional apps install after sign-in.') }
}

# Every step passed. A remote hybrid device signs its user in once over the VPN first (the connect screen, armed by the Secure
# Client step); after a restart in the middle of it, the task comes back here and shows it again.
$signedIn = $null
$armFile = Join-Path $root 'first-sign-in.json'
if (Test-Path $armFile) {
    $arm = $null
    try { $arm = [IO.File]::ReadAllText($armFile).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { Write-FirstBootLog "Could not read the first sign-in plan: $($_.Exception.Message)" 'WARN' }
    if ($arm -and [string]$arm.mode -eq 'connect' -and (Get-CimInstance Win32_ComputerSystem).PartOfDomain -and $Mode -eq 'PreLogon' -and -not (Test-NimbusDomainAnswers ([string]$arm.domain))) {
        # The connect screen needs the setup session (Secure Client and the one sign-in), and away from the office no domain
        # policy holds its automatic sign-in: the first boot task takes over in it, and Windows signs it in once this run ends.
        Write-FirstBootLog 'Connect screen needed: the first boot task takes over in the setup session; Windows signs it in now'
        Clear-FirstBootPreLogon
        Enable-ScheduledTask -TaskName $RunTask -ErrorAction SilentlyContinue | Out-Null
        Start-ScheduledTask -TaskName $RunTask
        Stop-FirstBootViewer
        return
    }
    if ($arm -and [string]$arm.mode -eq 'connect' -and (Get-CimInstance Win32_ComputerSystem).PartOfDomain) {
        $signedIn = Wait-FirstBootConnect $arm
        if ($signedIn) { $job | Add-Member -NotePropertyName firstSignIn -NotePropertyValue $signedIn -Force; Save-Job }
    }
    Remove-Item $armFile -Force -ErrorAction SilentlyContinue
    Remove-Item (Join-Path $splashDir 'splash.json.connect'), (Join-Path $splashDir 'splash.json.connectlog') -Force -ErrorAction SilentlyContinue
}

# A dashboard display (armed by the dashboard step): the tech picks its dashboard and types its account's password. Like the connect
# screen it needs the setup session for the keyboard, so a run before sign-in hands over to it first.
$dashSet = $null; $dashArm = $null
$dashArmFile = Join-Path $root 'dashboard-arm.json'
if (Test-Path $dashArmFile) {
    $dashArm = Read-NimbusJsonDurable $dashArmFile
    if ($dashArm -and $Mode -eq 'PreLogon') {
        Write-FirstBootLog 'Dashboard setup needed: the first boot task takes over in the setup session; Windows signs it in now'
        Clear-FirstBootPreLogon
        Enable-ScheduledTask -TaskName $RunTask -ErrorAction SilentlyContinue | Out-Null
        Start-ScheduledTask -TaskName $RunTask
        Stop-FirstBootViewer
        return
    }
    if ($dashArm) { $dashSet = Wait-FirstBootDashboard $dashArm }
    Remove-Item $dashArmFile, "$dashArmFile.new", "$dashArmFile.bak" -Force -ErrorAction SilentlyContinue
}

# Show Ready, remove the session, hand over to the ready watch, restart.
# The viewer counts {countdown} down from countdownEnds.
$took = ''
try {
    $started = $global:NimbusFirstBoot.Splash.started
    if ($started) {
        # Imaging time: up to the connect screen when there was one (the wait for a person is not imaging).
        $end = $(if ($job.imagedAt) { ([datetime]$job.imagedAt).ToUniversalTime() } else { (Get-Date).ToUniversalTime() })
        $minutes = [int][math]::Round(($end - ([datetime]$started).ToUniversalTime()).TotalMinutes)
        if ($minutes -ge 1) { $took = " in **$minutes $(if ($minutes -eq 1) { 'minute' } else { 'minutes' })**" }
    }
}
catch { }
$readySeconds = [math]::Max(0, [int](Get-JobVariable 'NimbusReadyCountdownSeconds' 10))
# A restart only when Windows is waiting for one (Nick, 2026-10-23: the restart cost about 80 s; fine without it, as long as nothing
# restarts on the way to the sign-in screen). Otherwise the setup session signs out, which leaves Windows at its sign-in screen.
# NimbusFinalRestart = true always restarts. The session is found before its account is removed.
$restartWhy = $null
try { $restartWhy = Get-NimbusRestartReason } catch { $restartWhy = "the restart check failed ($($_.Exception.Message))" }
if ([string](Get-JobVariable 'NimbusFinalRestart' '') -match '^(true|1|yes)$') { $restartWhy = 'the task sequence asks for it (NimbusFinalRestart)' }
if ($dashSet) { $restartWhy = "the display signs in by itself as $($dashSet.account) after a restart" }
$kioskSessions = @(); try { $kioskSessions = @(Get-NimbusUserSessionIds $KioskUser) } catch { }
$logoffExe = Join-Path $env:SystemRoot 'System32\logoff.exe'
# Before any sign-in (the setup hook) there is no setup session to sign out: Windows shows its sign-in screen when this run ends.
if (-not $restartWhy -and -not $kioskSessions.Count -and $Mode -ne 'PreLogon') { $restartWhy = 'the setup session was not found' }
if (-not $restartWhy -and -not (Test-Path $logoffExe)) { $restartWhy = 'logoff.exe is not on this Windows' }
Add-FirstBootSplashLine 'Ready for sign-in'
$readyNotice = (Get-JobVariable 'NimbusReadyNotice' 'Sign in with your work account when the sign-in screen appears.')
if ($signedIn) { $readyNotice = "Sign in as $($signedIn.account) when the sign-in screen appears. You do not need the VPN for it." }
if ($dashSet) { $readyNotice = "This display signs in by itself as $($dashSet.account) from now on and shows $($dashSet.dashboard.name)." }
$readyDetail = "Every check passed$took$(if ($signedIn) { ' and Windows remembers your sign-in' }). $(if ($restartWhy) { 'Restarting to' } else { 'Opening' }) the sign-in screen in **{countdown}**."
if ($dashSet) { $readyDetail = "Every check passed$took. Restarting to sign in as **$($dashSet.account)** and open **$($dashSet.dashboard.name)** in **{countdown}**." }
Set-FirstBootSplash @{ state = 'ready'; subtitle = 'Complete'; title = 'Ready'; percent = 100; phase = 6; eta = 'Done'; creep = $null
    detail = $readyDetail
    countdownSeconds = $readySeconds; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($readySeconds).ToString('o')
    notice = $readyNotice
    gateNote = 'All checks passed. This device is ready for you.' }
Start-Sleep -Seconds $readySeconds
$job.firstbootDone = $true
$job.watchStarted = (Get-Date).ToString('o')
Save-Job
Remove-Kiosk
# Ready: the enrollment package (the tenant's enrollment token) is off the disk, also when IT skipped the ready check.
try { if (Remove-NimbusEnrollmentPackage) { Write-FirstBootLog 'Removed the enrollment package at Ready' } } catch { Write-FirstBootLog "Could not remove the enrollment package: $($_.Exception.Message)" 'WARN' }
# After the connect screen, the sign-in screen offers the account that signed in there.
if ($signedIn) {
    try { Set-NimbusLastUser $signedIn.account $signedIn.sid; Write-FirstBootLog "The sign-in screen offers $($signedIn.account)" }
    catch { Write-FirstBootLog "Could not offer $($signedIn.account) on the sign-in screen: $($_.Exception.Message)" 'WARN' }
}
# A dashboard display: Windows signs its account in by itself from now on (set after the setup session is gone, which puts back the
# automatic sign-in it used), and the dashboard starter runs at that sign-in. The settings the starter reads hold no password.
if ($dashSet) {
    try {
        $droot = Join-Path $env:ProgramData 'NimbusDashboard'
        $cfg = [ordered]@{ name = [string]$dashSet.dashboard.name; account = $dashSet.account; local = [bool]$dashSet.local; pages = @($dashSet.dashboard.pages)
            everySeconds = [int]$dashSet.dashboard.everySeconds; kiosk = [bool]$dashSet.dashboard.kiosk; teams = [bool]$dashSet.dashboard.teams; setUtc = (Get-Date).ToUniversalTime().ToString('o') }
        [IO.File]::WriteAllText((Join-Path $droot 'dashboard.json'), ($cfg | ConvertTo-Json -Depth 4), (New-Object Text.UTF8Encoding($false)))
        Set-NimbusAutoLogon -Account $dashSet.account -Domain $dashSet.domain -Password $dashSet.password
        Set-NimbusDashboardMachine -Root $droot -KeepHello:([bool]$dashArm.keepHello)
        $job | Add-Member -NotePropertyName dashboard -NotePropertyValue ([pscustomobject]@{ name = $cfg.name; account = $cfg.account; local = $cfg.local; pages = @($cfg.pages).Count; stepId = [string]$dashArm.stepId }) -Force
        Save-Job
        Write-FirstBootLog "Dashboard display: Windows signs in by itself as $($dashSet.account); Edge shows $($cfg.name)"
    }
    catch {
        Write-FirstBootLog "The dashboard could not be set up: $($_.Exception.Message)" 'ERROR'
        try { Send-FirstBootEvent 'firstboot' ([string]$dashArm.stepId) 'info' $null "The dashboard could not be set up: $($_.Exception.Message). The display opens the sign-in screen instead." @{ dashboardSetup = 'failed' } } catch { }
    }
    finally { $dashSet.password = $null }
}
# Long enough for the watch itself and for reporting while the service is down (Wait-WatchOutbox).
$watchHours = [int][math]::Ceiling(([double](Get-JobVariable 'NimbusReadyWatchMinutes' 120)) / 60 + [double](Get-JobVariable 'NimbusReportHours' 24)) + 1
Register-SystemTask 'Nimbus Ready Watch' (Join-Path $PSScriptRoot 'Invoke-NimbusReadyWatch.ps1') -LimitHours $watchHours
Unregister-ScheduledTask -TaskName $RunTask -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item (Join-Path $root 'restart-needed.txt') -Force -ErrorAction SilentlyContinue
Clear-FirstBootPreLogon
# A BitLocker script Ready did not wait for (it was on and encrypting) is never cut short by the restart below: it finishes first, and
# the ready watch reads how it ended. Without a restart it runs on beside the sign-in screen.
if ($restartWhy) { try { [void](Wait-NimbusHandedScripts -Log { param($m) Write-FirstBootLog $m } -OnWait { Set-FirstBootSplash @{ detail = 'Every check passed. BitLocker finishes setting up first, then this device restarts to the sign-in screen.'; countdownSeconds = $null; countdownEnds = $null } }) } catch { Write-FirstBootLog "The wait for the BitLocker script failed: $($_.Exception.Message)" 'WARN' } }
if ($restartWhy) {
    Write-FirstBootLog "First boot finished; restarting to the sign-in screen ($restartWhy)"
    Restart-Computer -Force
    # Nick, 2026-11-02: the sign-in screen showed with NimbusSetup, then the device restarted. Ending the before sign-in run lets Windows
    # open its sign-in screen while the restart is on its way, so this run stays, splash up, until Windows goes down.
    if ($Mode -eq 'PreLogon') { Start-Sleep -Seconds 300 }
}
else {
    if ($Mode -eq 'PreLogon') { Stop-FirstBootViewer }
    # The ready watch waits until this session has gone: LogonUI also shows "Please wait" inside it while it signs out (VM test 3,
    # domain-joined with no domain controller: Ready was reported about 3 minutes before the sign-in screen showed).
    $job | Add-Member -NotePropertyName logoffSessions -NotePropertyValue @($kioskSessions) -Force
    # In this boot only: a watch started again after a restart must not wait for these numbers (Get-NimbusSetupSessionLeft).
    $job | Add-Member -NotePropertyName logoffBoot -NotePropertyValue (Get-NimbusBootId) -Force
    Save-Job
    Start-ScheduledTask -TaskName 'Nimbus Ready Watch'
    Write-FirstBootLog "First boot finished; signing the setup session out to the sign-in screen (no restart: Windows is not waiting for one)"
    foreach ($s in $kioskSessions) { & $logoffExe $s 2>&1 | Out-Null }
}
#endregion
