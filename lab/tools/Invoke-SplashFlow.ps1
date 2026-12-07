#Requires -Version 5.1
<#
.SYNOPSIS
    Plays a compressed imaging job (claim, countdown, steps with download and apply progress,
    Needs attention, Ready) into a state file while the splash records frames, to check that every
    change glides instead of snapping. Lab only; about 50 seconds.
.EXAMPLE
    powershell -File lab\tools\Invoke-SplashFlow.ps1 -OutDir C:\Users\you\Documents\Nimbus\Build\lab\splash-flow
#>
param(
    [Parameter(Mandatory)] [string] $OutDir,
    [int] $RecordMs = 200
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
$viewer = Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Get-ChildItem $OutDir -Filter 'frame-*.png' -ErrorAction SilentlyContinue | Remove-Item -Force
$stateFile = Join-Path $OutDir 'splash.json'
Remove-Item "$stateFile*" -Force -ErrorAction SilentlyContinue

$state = @{
    state = 'claim'; subtitle = 'Waiting to be claimed'; title = 'Claim this device in ServiceNow'
    detail = 'Scan the code with your phone, or go to Imaging > Claim a device in ServiceNow and enter **K7Q-4MZ**.'
    notice = 'Nothing changes on this device until a technician starts the job. To cancel, turn it off.'
    percent = 0; eta = ''; phase = -1; started = $null; network = 'Ethernet'; power = 'On AC power'; version = 'Nimbus 0.5.0 | boot 0.4.0'
    device = @{ name = 'Not named yet'; serial = 'NIMTEST0001'; model = 'VirtualBox'; windows = 'Chosen when claimed'; sequence = 'Chosen when claimed'; job = 'Waiting to be claimed' }
    claim = @{ code = 'K7Q-4MZ'; url = 'https://127.0.0.1:8787/lab/claim?code=K7Q4MZ' }
    gateTitle = 'How to start'; gateNote = 'The code works once and changes every 15 minutes.'
    gate = @(@{ icon = 'num'; n = '1'; text = 'Scan the code with your phone' }, @{ icon = 'num'; n = '2'; text = 'Choose the task sequence' }, @{ icon = 'num'; n = '3'; text = 'Select Start' })
    log = @(); restarts = @()
}
$lines = New-Object System.Collections.Generic.List[string]
function Save([hashtable] $Patch) {
    foreach ($k in $Patch.Keys) { $state[$k] = $Patch[$k] }
    # The same swap as the bootstrap's Save-NimbusStateFile.
    ($state | ConvertTo-Json -Depth 8) | Set-Content "$stateFile.tmp" -Encoding UTF8
    for ($i = 0; $i -lt 5; $i++) {
        try { if (Test-Path $stateFile) { [IO.File]::Replace("$stateFile.tmp", $stateFile, [NullString]::Value) } else { [IO.File]::Move("$stateFile.tmp", $stateFile) }; return }
        catch { Start-Sleep -Milliseconds 30 }
    }
    Move-Item "$stateFile.tmp" $stateFile -Force
}
function Line([string] $Text) { $lines.Add(('{0}  {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text)); Save @{ log = @($lines | Select-Object -Last 6) } }
function Step([string] $Id, [string] $Title, [string] $Doing, [double] $From, [double] $To, [int] $Seconds, [int] $Phase) {
    Save @{ title = $Title; detail = $Doing; percent = [int][math]::Floor($From); phase = $Phase; creep = @{ key = $Id; to = $To; seconds = $Seconds; eta = 600 - 6 * $From } }
}
function Gate([string] $Key, [string] $Icon, [string] $Detail) {
    $g = @($state.gate); $item = $g | Where-Object { $_.key -eq $Key }; $item.icon = $Icon; if ($Detail) { $item.detail = $Detail }; Save @{ gate = $g }
}

Save @{}
$viewerArgs = '-NoProfile -STA -ExecutionPolicy Bypass -File "{0}" -StateFile "{1}" -RecordTo "{2}" -RecordMs {3}' -f $viewer, $stateFile, $OutDir, $RecordMs
$p = Start-Process "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList $viewerArgs -PassThru -WindowStyle Hidden
$t0 = Get-Date
function At([double] $Seconds) { $wait = $t0.AddSeconds($Seconds) - (Get-Date); if ($wait.TotalMilliseconds -gt 0) { Start-Sleep -Milliseconds ([int]$wait.TotalMilliseconds) } }
$marks = [ordered]@{}
function Mark([string] $Name) { $marks[$Name] = [math]::Round(((Get-Date) - $t0).TotalSeconds, 2) }

At 8; Line 'Connected to ServiceNow'; Line 'Waiting to be claimed with code K7Q-4MZ'
At 11; Mark 'assigned'
$state.device = @{ name = 'LAB-LNIMTEST0001'; serial = 'NIMTEST0001'; model = 'VirtualBox'; windows = 'Windows 11 Enterprise 24H2'; sequence = 'Lab Entra skeleton v1'; job = 'IMG0001042' }
Line 'Assigned by Lab Tech'
Save @{ state = 'assigned'; subtitle = 'Assigned, starting soon'; title = 'Assigned by Lab Tech'; detail = 'Imaging this device with **Lab Entra skeleton** as **LAB-LNIMTEST0001**.'
    notice = 'Nothing has changed on this device yet. Press Esc to cancel before the countdown ends.'; eta = 'Starting in'; countdownSeconds = 5
    countdownEnds = (Get-Date).ToUniversalTime().AddSeconds(5).ToString('o'); gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'
    gate = @(@{ icon = 'num'; n = '1'; text = 'Windows is installed fresh'; detail = 'Everything on this disk is replaced' }, @{ icon = 'num'; n = '2'; text = 'The device restarts on its own'; detail = 'It picks up where it left off each time' }, @{ icon = 'num'; n = '3'; text = 'Sign-in opens when it is ready'; detail = 'After every ready check passes' }) }
At 16; Mark 'progress'
Save @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Getting ready'; detail = 'Downloading the imaging plan'; percent = 0; eta = ''; phase = 0
    started = (Get-Date).ToUniversalTime().ToString('o'); notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.' }
At 17.5; Line 'Received the plan for Lab Entra skeleton'
Save @{ gateTitle = 'Ready check'; gateNote = 'Sign-in opens when every check passes. Optional apps install after sign-in.'
    gate = @(@{ key = 'windows'; icon = 'wait'; text = 'Windows installed'; detail = 'Windows 11 Enterprise' }, @{ key = 'drivers'; icon = 'wait'; text = 'Drivers' }, @{ key = 'admin'; icon = 'wait'; text = 'Local administrator' }); detail = 'Downloading the Nimbus engine' }
At 19; Line 'Downloaded and verified the Nimbus engine'; Mark 'step1'
Step 's1' 'Checking this device' 'Reading the model, serial number and firmware' 0 1 7 0
At 20.5; Save @{ percent = 1 }; Line 'Checked this device'; Step 's2' 'Preparing the disk' 'Erasing the disk and creating the Windows partitions' 1 3 14 0
At 22; Save @{ percent = 3 }; Line 'Prepared the 80 GB disk'; Mark 'windows'
Step 's3' 'Installing Windows' 'Downloading Windows from Microsoft' 3 56 30 1; Gate 'windows' 'run' $null
foreach ($i in 1..5) { At (22 + $i); Save @{ percent = [int](3 + 24 * $i / 5); detail = ('Downloading Windows 11 Enterprise: {0:N1} of 3.4 GB' -f (3.4 * $i / 5)) } }
At 28; Mark 'apply'; Save @{ percent = 27; detail = 'Installing Windows 11 Enterprise. The download matched its checksum.'; creep = @{ key = 'apply'; to = 55; seconds = 12; eta = 330 } }
At 36; Mark 'windowsDone'; Save @{ percent = 56 }; Line 'Installed Windows 11 Enterprise'; Gate 'windows' 'ok' 'Windows 11 Enterprise'
Step 's4' 'Adding drivers' 'Downloading the driver pack for this model' 56 66 10 2; Gate 'drivers' 'run' $null
At 39; Mark 'attention'; Line 'Error: The driver pack hash did not match'; Gate 'drivers' 'bad' 'The driver pack hash did not match'
Save @{ state = 'attention'; subtitle = 'Paused, needs attention'; title = 'Needs attention'; eta = 'Waiting for IT'; creep = $null
    detail = 'Setup stopped while **adding drivers**. Windows is installed and nothing is lost. IT has been notified and can retry or skip this step remotely.'
    notice = 'It is safe to leave this device on. It waits here until IT responds.'; attentionUrl = 'https://127.0.0.1:8787/lab/job/x'; gateNote = 'Sign-in stays locked until IT retries or skips the failed step.' }
At 43; Mark 'retry'; Line 'IT asked to try the step again'
Save @{ state = 'progress'; subtitle = 'Imaging in progress'; attentionUrl = $null; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'; gateNote = 'Sign-in opens when every check passes. Optional apps install after sign-in.' }
Step 's4b' 'Adding drivers' 'Downloading the driver pack for this model' 56 66 6 2; Gate 'drivers' 'run' $null
At 46; Save @{ percent = 66 }; Line 'Added the drivers for this model'; Gate 'drivers' 'ok' 'Lenovo driver pack'
Step 's8' 'Setting up the local administrator' 'Setting the password from ServiceNow' 66 96 4 3; Gate 'admin' 'run' $null
At 48; Save @{ percent = 96 }; Line 'Set up the local administrator'; Gate 'admin' 'ok' 'Password set from ServiceNow'
Step 's9' 'Running the final checks' 'Making sure everything is in place before sign-in' 96 99 3 4
At 50; Mark 'ready'; Line 'Every check passed'; Line 'Ready for sign-in'
Save @{ state = 'ready'; subtitle = 'Complete'; title = 'Ready'; percent = 100; phase = 6; eta = 'Done'; creep = $null; countdownSeconds = 8
    countdownEnds = (Get-Date).ToUniversalTime().AddSeconds(8).ToString('o'); detail = 'Every check passed in **1 minute**. Restarting to the sign-in screen in **{countdown}**.'
    notice = 'Sign in with your work account when the sign-in screen appears.'; gateNote = 'All checks passed. This device is ready for you.' }
At 59
Stop-Process -Id $p.Id -Force
$marks | ConvertTo-Json | Set-Content (Join-Path $OutDir 'marks.json')
$frames = @(Get-ChildItem $OutDir -Filter 'frame-*.png').Count
"Frames: $frames, marks (s): $(($marks.GetEnumerator() | ForEach-Object { "$($_.Key) $($_.Value)" }) -join ', ')"
if (Test-Path "$stateFile.viewer.log") { "Viewer errors:"; Get-Content "$stateFile.viewer.log" } else { 'Viewer errors: none' }
