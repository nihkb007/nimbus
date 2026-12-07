#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Images a lab VM against ServiceNow dev with no one at the keyboard (Nick, 2026-10-08: "start
    testing images and building task sequences"). Builds a dev boot image on this machine (or reuses
    it), assigns the VM's lab serial to a lab task sequence through the Nimbus REST API
    (testloop\NimbusDev.psm1), boots the VM from the ISO, and follows the job in ServiceNow to Ready
    or Needs attention. Keeps screenshots every 20 s, the serial log, and report.json.
.EXAMPLE
    powershell -File lab\Invoke-NimbusDevRun.ps1 -Visible
#>
param(
    [string] $LabDir = 'C:\Users\you\Documents\Nimbus\Build\lab',
    [string] $Sequence = 'Lab Windows 11 25H2 (VM)',
    [string] $VMName = 'NIMTEST-01',
    [string] $Serial = 'NIMTEST0001',
    # The dev boot image: built here when missing or with -RebuildIso; its version stays below
    # Nimbus Server's (1.x) so the two are never confused.
    [string] $BootVersion = '0.9.0',
    [switch] $RebuildIso,
    # A boot image as technicians get it: the ISO nimbus-srv01 built, downloaded through ServiceNow. Skips the local build.
    [string] $IsoPath,
    # The claim path, as a technician does it: nothing is assigned; once ServiceNow lists the device as
    # waiting to be claimed (it never lists the code), the QR on the device's own screen is scanned
    # (a screenshot, decoded with lab\tools\qr-decode.js) and the code in it is claimed with -Sequence.
    [switch] $Claim,
    [int] $ClaimDelaySeconds = 20,
    # The bench menu, as a tech at the device (boot images with bootstrap 0.8.0 or later): nothing is assigned; the
    # letters of -MenuFilter (default: the sequence name up to any bracket) filter the list, Enter picks it, Enter on
    # Device Details starts it (Right first when the site is not known). A lab serial gets the menu without a tech code.
    [switch] $Menu,
    [string] $MenuFilter,
    # With -Menu, when dev gives lab serials the tech code screen (setting nimbus.lab.code_test): a code from My Tech Code
    # (POST tech/code, the deploy account) is typed first. The code is never written to the report or the log.
    [switch] $TechCode,
    # With -TechCode: type this code instead (the global tech password on dev), and with -WrongCodeFirst a wrong one before it,
    # so the screenshots show the refusal and the tries left. Neither is written to the report or the log.
    [string] $TechCodeValue,
    [switch] $WrongCodeFirst,
    # With -Menu: seconds between the device's hello and the first key (longer when the stick updates its bootstrap first).
    [int] $MenuDelaySeconds = 15,
    # With -Menu: no filter is typed; Enter takes the row the menu lit (start screens 0.9.25, (78a): the default sequence), so the
    # run proves the default is preselected. The run checks the job it started is -Sequence.
    [switch] $MenuNoFilter,
    # With -Menu: Down this many times after the filter, when no filter leaves -Sequence first (every substring of
    # "Windows 10 22H2 (Hybrid)" without brackets also matches a lab twin that sorts before it).
    [int] $MenuDown = 0,
    # With -Menu on a wipe (Wipe and Retire): the serial's last 4 characters typed in Device Details' Serial check before Start.
    [switch] $MenuWipeConfirm,
    # With -Menu: undo before the wipe (engine 0.14.28, start screens 0.9.21). When this step starts on the job (a lab pause before the erase,
    # so the press lands in time), B goes back; the job must end as changed before the wipe, the menu come back on the same details, and
    # Enter start it again; the run then follows the new job.
    [string] $UndoAtStep,
    # More internal disks for the partition test, attached after the reset to the clean snapshot: 'NVMe=<vdi>' (an NVMe
    # controller, a solid-state disk) or 'SATA<port>=<vdi>' (port 2 or higher), several separated by ';'. The files keep what is on them between
    # runs, so one can hold an old Windows. 'DVD<port>=<iso>' (port 2 or higher) is a second DVD drive with a data ISO: the offline
    # media proof (docs/18, M2), a Nimbus Offline ISO the engine finds as a CD drive.
    [string[]] $ExtraDisks,
    # A fault for the self-healing tests: the VM's network cable is pulled when this step starts (e.g. s3, the Windows
    # download) and put back after -CutNetworkMinutes. A milestone works too: 'windows-setup' cuts it as first boot's own run starts.
    [string] $CutNetworkAtStep,
    [int] $CutNetworkMinutes = 4,
    # A power cut for the self-healing tests: the VM is switched off -PowerCutAfterSeconds after this step starts, then
    # started again from the same boot image; the job must carry on from the disk.
    [string] $PowerCutAtStep,
    [int] $PowerCutAfterSeconds = 90,
    # With -PowerCutAtStep: the firmware entry matching this (e.g. '*CD-ROM*') goes first before the power comes back, so the VM starts
    # the boot image again from the ISO left in, as a device with its USB stick left in did after a reset (IMG0001365, Dell Pro 5 14).
    [string] $BootAfterPowerCut,
    # With -PowerCutAtStep: a reset instead (VirtualBox's Machine, Reset; (83e) case 6, a restart from the VM menu), no time off.
    [switch] $PowerCutIsReset,
    [string] $ToolsDir = 'C:\Users\you\Documents\Nimbus\Build\tools\azurite',
    [int] $BootTimeoutMinutes = 10,
    [int] $JobTimeoutMinutes = 75,
    # Steps a technician would Skip on this VM (a real sequence's BIOS step cannot run on a VM): on a failure there, Skip is sent and the run goes on.
    [string[]] $SkipOnFailure,
    # Keep what is on the VM's disk (no return to the clean snapshot): a wipe right after an image (Nick, 2026-11-06: "Be sure to test
    # the wipe as well on a device after imaging!").
    [switch] $KeepDisk,
    # With -KeepDisk: the firmware entry with this description goes first in the VM's boot order, so the VM starts the way a remote
    # reimage does (Nimbus Azure Boot: iPXE, the boot image from Azure) instead of from the ISO.
    [string] $BootFirst,
    [switch] $Visible,
    [switch] $LeaveRunning,
    # An existing job for -Serial (its sys_id), e.g. one of a technician's batch: the run follows it and assigns nothing itself.
    [string] $UseJob
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
$root = Split-Path $repo
# powershell -File passes 's6,s17b' as one string.
$SkipOnFailure = @($SkipOnFailure | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
Import-Module (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'testloop\NimbusDev.psm1') -Force
$runDir = Join-Path $LabDir ('dev-run-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$report = [ordered]@{ started = (Get-Date).ToUniversalTime().ToString('o'); vm = $VMName; serial = $Serial; sequence = $Sequence; steps = New-Object System.Collections.Generic.List[string] }
function Add-Step([string] $Text) { $line = '[{0}] {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text; $report.steps.Add($line); Write-Host $line }

$dev = Get-NimDevConnection
$isoDir = Join-Path $root 'Build\boot-dev'
$iso = $(if ($IsoPath) { $IsoPath } else { Join-Path $isoDir "Nimbus-Boot-$BootVersion-dev-2023.iso" })
$shotTimer = $null
try {
    if ($IsoPath -and -not (Test-Path $IsoPath)) { throw "No ISO at $IsoPath" }
    if (-not $IsoPath -and ($RebuildIso -or -not (Test-Path $iso))) {
        Add-Step "Building the dev boot image $BootVersion (devices talk to $($dev.Host))"
        $cfg = Join-Path $isoDir 'dev.json'
        New-Item -ItemType Directory -Force -Path $isoDir | Out-Null
        @{ environment = 'dev'; apiBases = @($dev.ApiBase); failoverSeconds = 120 } | ConvertTo-Json | Set-Content $cfg -Encoding UTF8
        & (Join-Path $repo 'boot\build\Build-NimbusBootImage.ps1') -Version $BootVersion -ConfigFile $cfg -OutDir $isoDir -BootSigning 2023 `
            -DriverCacheDir (Join-Path $root 'Build\winpe-drivers') | Out-Null
        if (-not (Test-Path $iso)) { throw "The boot image build did not produce $iso" }
    }
    $report.iso = $iso

    if ($UseJob) {
        # A job made elsewhere for this serial (a technician's batch, HANDOFF (81e)): no assignment of its own, it follows that job.
        $a = Get-NimDevJob -Job $UseJob
        if (-not $a -or -not $a.jobId) { throw "No job $UseJob on dev" }
        if ([string]$a.serial -and [string]$a.serial -ne $Serial) { throw "Job $($a.jobNumber) is for $($a.serial), not $Serial" }
        $report.jobId = $a.jobId; $report.jobNumber = $a.jobNumber
        Add-Step "Using $($a.jobNumber) for $Serial ('$($a.sequence)', state $($a.state)), made outside this run"
    }
    elseif (-not $Claim -and -not $Menu) {
        $a = New-NimDevAssignment -Serial $Serial -Sequence $Sequence -CountdownSeconds 10
        $report.jobId = $a.jobId; $report.jobNumber = $a.jobNumber
        Add-Step "Assigned $Serial to '$Sequence' on dev: $($a.jobNumber) (site $($a.siteCode), name $($a.deviceName))"
    }

    if ($KeepDisk) {
        if ((Get-NimLabVMState -Name $VMName) -in 'running', 'paused', 'stuck') { & (Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe') controlvm $VMName poweroff 2>&1 | Out-Null; Start-Sleep 5 }   # (direct: NimbusLab.psm1 does not export Invoke-VBox)
        Add-Step "Kept $VMName's disk (no clean snapshot)"
        if ($BootFirst) { Add-Step (Set-NimLabBootFirst -Name $VMName -Description $BootFirst -WorkDir $runDir) }
    }
    else { Reset-NimLabVM -Name $VMName }
    foreach ($x in @($ExtraDisks | ForEach-Object { $_ -split ';' } | Where-Object { $_ })) {
        $bus, $file = $x -split '=', 2
        if (-not (Test-Path $file)) { throw "No disk file $file" }
        $vbm = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
        if ($bus -eq 'NVMe') {
            & $vbm modifyvm $VMName --chipset ich9 | Out-Null
            & $vbm storagectl $VMName --name NVMe --add pcie --controller NVMe --portcount 1 --bootable on 2>$null | Out-Null
            & $vbm storageattach $VMName --storagectl NVMe --port 0 --device 0 --type hdd --medium $file --nonrotational on | Out-Null
        }
        elseif ($bus -match '^SATA(\d+)$' -and [int]$Matches[1] -ge 2) {
            & $vbm storagectl $VMName --name SATA --portcount ([int]$Matches[1] + 1) | Out-Null
            & $vbm storageattach $VMName --storagectl SATA --port ([int]$Matches[1]) --device 0 --type hdd --medium $file | Out-Null
        }
        elseif ($bus -match '^DVD(\d+)$' -and [int]$Matches[1] -ge 2) {
            & $vbm storagectl $VMName --name SATA --portcount ([int]$Matches[1] + 1) | Out-Null
            & $vbm storageattach $VMName --storagectl SATA --port ([int]$Matches[1]) --device 0 --type dvddrive --medium $file | Out-Null
        }
        else { throw "Extra disk '$x': use NVMe=<file>, SATA<port>=<file> or DVD<port>=<iso> with port 2 or higher" }
        Add-Step "Extra disk: $bus = $(Split-Path $file -Leaf)"
    }
    Set-NimLabVMIso -Name $VMName -IsoPath $iso
    # Where the VM's serial console goes (its UART is a file under <LabDir>\vms\<name>); copied into the run at the end.
    $serialLog = Join-Path $LabDir "vms\$VMName\serial.log"
    Start-NimLabVM -Name $VMName -SerialLog $serialLog -Visible:$Visible
    Add-Step "Booting $VMName from $(Split-Path $iso -Leaf)"
    if ($Claim) {
        $booted = (Get-Date).ToUniversalTime(); $waiting = $null; $by = (Get-Date).AddMinutes($BootTimeoutMinutes)
        while (-not $waiting -and (Get-Date) -lt $by) {
            Start-Sleep -Seconds 5
            # Only a claim from this boot: an earlier boot's code stays listed until it expires.
            try { $waiting = @(Get-NimDevClaims -Serial $Serial) | Where-Object { $_ -and $_.created -and ([datetime]$_.created).ToUniversalTime() -gt $booted } |
                Sort-Object { [datetime]$_.created } -Descending | Select-Object -First 1 } catch { }
        }
        if (-not $waiting) { throw "ServiceNow did not list $Serial as waiting to be claimed within $BootTimeoutMinutes min" }
        Add-Step "ServiceNow lists $Serial as waiting to be claimed (suggested name $($waiting.suggestedName)); scanning the code on its screen"
        Start-Sleep -Seconds $ClaimDelaySeconds
        # The splash may still be drawing: scan again every 10 s for a minute, like a tech holding up a phone.
        $shot = Join-Path $runDir 'claim.png'; $scanned = ''; $code = ''
        for ($try = 0; $try -lt 6 -and -not $code; $try++) {
            if ($try) { Start-Sleep -Seconds 10 }
            Save-NimLabScreenshot -Name $VMName -Path $shot | Out-Null
            $scanned = "$(& node (Join-Path $PSScriptRoot 'tools\qr-decode.js') $ToolsDir $shot 2>$null | Select-Object -Last 1)"
            if ($scanned) { $code = [regex]::Match($scanned, '(?i)code=([A-Z0-9-]+)').Groups[1].Value }
        }
        if (-not $code) { throw "The QR on the screen could not be read ('$scanned'; see claim.png)" }
        Add-Step "Scanned the QR on the screen: $scanned"
        $a = Invoke-NimDevClaim -Code $code -Sequence $Sequence
        $report.claimCode = $code; $report.jobId = $a.jobId; $report.jobNumber = $a.jobNumber
        Add-Step "Claimed $code with '$Sequence' on dev: $($a.jobNumber) (name $($a.deviceName))"
    }
    if ($Menu) {
        $vb = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
        $key = { param([string[]] $codes) & $vb controlvm $VMName keyboardputscancode @codes | Out-Null; Start-Sleep -Milliseconds 700 }
        $booted = (Get-Date).ToUniversalTime(); $open = $null; $by = (Get-Date).AddMinutes($BootTimeoutMinutes)
        $openNow = { @(Get-NimDevClaims -Serial $Serial) | Where-Object { $_ -and $_.created -and ([datetime]$_.created).ToUniversalTime() -gt $booted } | Select-Object -First 1 }
        while (-not $open -and (Get-Date) -lt $by) { Start-Sleep -Seconds 5; try { $open = & $openNow } catch { } }
        if (-not $open) { throw "The device did not say hello within $BootTimeoutMinutes min" }
        Add-Step 'The device said hello; its menu is up (a lab serial gets the menu on dev)'
        Start-Sleep -Seconds $MenuDelaySeconds   # the splash draws the menu (after a bootstrap update, the new one)
        if ($TechCode) {
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-0-code.png') | Out-Null
            if ($WrongCodeFirst) {
                & $vb controlvm $VMName keyboardputstring '90909090' | Out-Null
                Start-Sleep -Seconds 1; & $key @('1c', '9c'); Start-Sleep -Seconds 6
                Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-0-code-wrong.png') | Out-Null
                Add-Step 'Typed a wrong code and Enter (the refusal and tries left are on menu-0-code-wrong.png)'
            }
            $tc = if ($TechCodeValue) { @{ code = $TechCodeValue } } else { Invoke-NimDev -Method POST -Path 'tech/code' -Body @{} }
            if (-not $tc.code) { throw 'ServiceNow gave no tech code' }
            & $vb controlvm $VMName keyboardputstring ([string]$tc.code) | Out-Null
            $tc = $null
            Start-Sleep -Seconds 2
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-0-code-typed.png') | Out-Null
            & $key @('1c', '9c')
            Add-Step $(if ($TechCodeValue) { 'Typed the given tech code (the global tech password) and Enter' } else { 'Typed a tech code from My Tech Code (POST tech/code) and Enter' })
            Start-Sleep -Seconds 8
        }
        Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-1-list.png') | Out-Null
        if ($MenuNoFilter) { Add-Step 'No filter: Enter on the row the menu lit (78a: the default sequence, preselected; menu-1-list.png)' }
        else {
            # The filter takes letters, digits, space, dot and dash only (brackets are dropped), and Enter takes its first row.
            $filter = $(if ($MenuFilter) { $MenuFilter } else { ($Sequence -replace '\(.*$', '').Trim() })
            & $vb controlvm $VMName keyboardputstring $filter | Out-Null
            Start-Sleep -Seconds 3
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-2-filtered.png') | Out-Null
            Add-Step "Typed '$filter' to filter the list; Enter"
        }
        if ($MenuDown -gt 0) {
            for ($d = 0; $d -lt $MenuDown; $d++) { & $key @('e0', '50', 'e0', 'd0') }
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-2-down.png') | Out-Null
            Add-Step "Down $MenuDown time(s) (menu-2-down.png)"
        }
        & $key @('1c', '9c')
        Start-Sleep -Seconds 3
        Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-3-details.png') | Out-Null
        if ($MenuWipeConfirm) {
            $tail = $Serial.Substring([math]::Max(0, $Serial.Length - 4))
            & $vb controlvm $VMName keyboardputstring $tail | Out-Null
            Start-Sleep -Seconds 2
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'menu-3-serial.png') | Out-Null
            Add-Step "Typed the serial's last 4 ($tail) in the Serial check (menu-3-serial.png)"
        }
        Add-Step 'Device Details: Enter (Erase and Install)'
        # Enter pressed on Device Details: the job that starts (once more after an undo, -UndoAtStep), with -After the job number it comes after.
        $startJob = {
            param([int] $After, [string] $Shot = 'menu-4')
            & $key @('1c', '9c')
            # Started when the claim is no longer open; a site that is not known needs Right first.
            $used = $false
            for ($i = 0; $i -lt 6 -and -not $used; $i++) { Start-Sleep -Seconds 5; try { $used = -not (& $openNow) } catch { } }
            # A question first (dev asks "Are you sure you want a hybrid (domain) join?" where a site mostly images cloud only), then the
            # device's open job ("This device already has a job", Start Over, start screens 0.9.21; once per open job): Enter again, up to
            # three times, before Right, which would change the site (IMG0001392 and the 0.14.29 proof became BEJ-... that way).
            for ($q = 1; $q -le 3 -and -not $used; $q++) {
                Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir "$Shot-question-$q.png") | Out-Null
                Add-Step "Not started after Enter (a question or the device's open job on the screen, $Shot-question-$q.png): Enter again"
                & $key @('1c', '9c')
                for ($i = 0; $i -lt 6 -and -not $used; $i++) { Start-Sleep -Seconds 5; try { $used = -not (& $openNow) } catch { } }
            }
            if (-not $used) {
                Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir "$Shot-nostart.png") | Out-Null
                Add-Step 'Not started after Enter (site not known?): Right, then Enter'
                & $key @('e0', '4d', 'e0', 'cd'); & $key @('1c', '9c')
                for ($i = 0; $i -lt 12 -and -not $used; $i++) { Start-Sleep -Seconds 5; try { $used = -not (& $openNow) } catch { } }
            }
            if (-not $used) { throw 'Erase and Install did not start a job (see the menu screenshots)' }
            # The new job: job numbers count up, so look forward from the newest number a lab run saw (or the job it comes after).
            $last = @(Get-ChildItem $LabDir -Filter report.json -Recurse -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 20 |
                ForEach-Object { try { [int]((Get-Content $_.FullName -Raw | ConvertFrom-Json).jobNumber -replace '\D', '') } catch { 0 } }) | Measure-Object -Maximum
            $floor = [math]::Max([int]$last.Maximum, $After)
            $n = [math]::Max(1, $floor - 3); $miss = 0; $a = $null
            while ($miss -lt 4 -and -not $a) {
                $n++
                # Only a job this boot started: an older open job of the same serial (a run stopped by hand, IMG0001390) is not it.
                try { $j0 = Get-NimDevJob ('IMG{0:D7}' -f $n); $miss = 0
                    $fresh = -not $j0.started -or ([datetime]$j0.started).ToUniversalTime() -ge $booted.AddMinutes(-1)
                    if ($j0.serial -eq $Serial -and $n -gt $floor -and $fresh) { $a = [pscustomobject]@{ jobId = $j0.jobId; jobNumber = $j0.jobNumber; deviceName = $j0.deviceName; sequence = $j0.sequence; source = $j0.source } } }
                catch { $miss++ }
            }
            if (-not $a) { throw "The device menu started a job, but no job for $Serial from the menu was found after IMG$floor" }
            $a
        }
        $a = & $startJob 0
        $report.jobId = $a.jobId; $report.jobNumber = $a.jobNumber
        Add-Step "Started from the device menu: $($a.jobNumber) ($($a.sequence), name $($a.deviceName), source $($a.source))"
        # The filter or the preselected row picked another sequence than asked: say so rather than follow the wrong job.
        if ([string]$a.sequence -and [string]$a.sequence -ne $Sequence) { throw "The menu started '$($a.sequence)', not '$Sequence' ($($a.jobNumber))" }
        if ($UndoAtStep) {
            # Undo before the wipe (engine 0.14.28, start screens 0.9.21): B while -UndoAtStep runs (a lab pause before the erase), the job
            # ends as changed before the wipe, the menu comes back on the same details, and Enter starts the job again.
            $until = (Get-Date).AddMinutes(10); $at = $null
            while (-not $at -and (Get-Date) -lt $until) {
                Start-Sleep -Seconds 1
                try { $at = @((Get-NimDevJob $a.jobNumber).events) | Where-Object { $_ -and [string]$_.step -eq $UndoAtStep -and $_.status -eq 'started' } | Select-Object -First 1 } catch { }
            }
            if (-not $at) { throw "$UndoAtStep did not start on $($a.jobNumber) within 10 minutes" }
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'undo-1-box.png') | Out-Null
            $booted = (Get-Date).ToUniversalTime()
            & $key @('30', 'b0')
            Add-Step "B pressed while $UndoAtStep ran (undo-1-box.png: the box before it)"
            $until = (Get-Date).AddMinutes(3); $gone = $null
            while (-not $gone -and (Get-Date) -lt $until) {
                Start-Sleep -Seconds 3
                try { $gone = @((Get-NimDevJob $a.jobNumber).events) | Where-Object { $_ -and $_.status -eq 'cancelled' } | Select-Object -First 1 } catch { }
            }
            if (-not $gone) { throw "No cancelled event on $($a.jobNumber) within 3 minutes of B" }
            $report.undoneJob = $a.jobNumber; $report.undoEvent = $gone
            Add-Step "$($a.jobNumber) ended: '$($gone.message)' (cancelledAt $($gone.data.cancelledAt), wiped $($gone.data.wiped), logs sent $($gone.data.logsSent))"
            if ([string]$gone.data.cancelledAt -ne 'device-before-wipe') { throw "The undo ended $($a.jobNumber) as $($gone.data.cancelledAt), not device-before-wipe" }
            $open = $null; $by = (Get-Date).AddMinutes(4)
            while (-not $open -and (Get-Date) -lt $by) { Start-Sleep -Seconds 3; try { $open = & $openNow } catch { } }
            if (-not $open) { throw 'The menu did not come back after the undo (no new hello)' }
            Start-Sleep -Seconds 6
            Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'undo-2-menu.png') | Out-Null
            Add-Step 'The menu came back on the same details (undo-2-menu.png): Enter starts it again'
            $a = & $startJob ([int]($a.jobNumber -replace '\D', '')) 'undo-3'
            $report.jobId = $a.jobId; $report.jobNumber = $a.jobNumber
            Add-Step "Started again after the undo: $($a.jobNumber) ($($a.sequence), name $($a.deviceName), source $($a.source))"
        }
    }
    $shotTimer = Start-Job -ArgumentList (Join-Path $PSScriptRoot 'testloop\NimbusLab.psm1'), $VMName, $runDir -ScriptBlock {
        param($module, $vm, $dir)
        Import-Module $module
        $i = 0
        while ($true) { Start-Sleep -Seconds 20; $i++; try { Save-NimLabScreenshot -Name $vm -Path (Join-Path $dir ('screen-{0:000}.png' -f $i)) | Out-Null } catch { } }
    }

    # Follow the job in ServiceNow: every new timeline row, until it ends one way or the other.
    $seen = 0; $state = ''; $deadline = (Get-Date).AddMinutes($JobTimeoutMinutes); $bootBy = (Get-Date).AddMinutes($BootTimeoutMinutes)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 15
        try { $j = Get-NimDevJob $a.jobId } catch { Add-Step "ServiceNow: $($_.Exception.Message)"; continue }
        $events = @($j.events)
        # Only rows not shown yet (a range like 5..4 would count down and repeat the last ones).
        for ($k = $seen; $k -lt $events.Count; $k++) {
            $e = $events[$k]
            if (-not $e) { continue }
            Add-Step ('  {0}/{1} {2} {3}%: {4}' -f $e.phase, $(if ($e.step) { $e.step } else { '-' }), $e.status, $(if ($null -ne $e.percent) { $e.percent } else { '' }), $e.message)
        }
        $seen = $events.Count
        # A milestone without a start (windows-setup: "Windows finished its own setup", just before first boot's own run) counts when it is seen:
        # (83e) case 7 pulls the cable there, so first boot's enrollment package (its first thing) runs with no network.
        if ($CutNetworkAtStep -and -not $script:cut -and @($events | Where-Object { $_ -and $_.step -eq $CutNetworkAtStep -and ($_.status -eq 'started' -or ($_.status -eq 'info' -and $_.step -notmatch '^s\d')) }).Count) {
            $script:cut = Get-Date
            & (Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe') controlvm $VMName setlinkstate1 off | Out-Null
            Add-Step "Fault: pulled the network cable at $CutNetworkAtStep for $CutNetworkMinutes min"
        }
        if ($PowerCutAtStep -and -not $script:powerCut) {
            $at = @($events | Where-Object { $_ -and $_.step -eq $PowerCutAtStep -and $_.status -eq 'started' }) | Select-Object -First 1
            if ($at -and -not $script:powerArmed) { $script:powerArmed = Get-Date }
            if ($script:powerArmed -and ((Get-Date) - $script:powerArmed).TotalSeconds -ge $PowerCutAfterSeconds) {
                $script:powerCut = Get-Date
                $vbx = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
                if ($PowerCutIsReset) {
                    # (83e) case 6: a restart from the VM's menu (Machine, Reset): a hard reset with no time off.
                    & $vbx controlvm $VMName reset | Out-Null
                    Add-Step "Fault: reset (a restart from the VM menu) during $PowerCutAtStep"
                }
                else {
                    & $vbx controlvm $VMName poweroff | Out-Null
                    Add-Step "Fault: power cut during $PowerCutAtStep"
                    Start-Sleep -Seconds 15
                    if ($BootAfterPowerCut) {
                        try { Add-Step (Set-NimLabBootFirst -Name $VMName -Description $BootAfterPowerCut -WorkDir $runDir) }
                        catch { Add-Step "Fault: could not put '$BootAfterPowerCut' first: $($_.Exception.Message)" }
                    }
                    & $vbx startvm $VMName $(if ($Visible) { '--type'; 'gui' } else { '--type'; 'headless' }) | Out-Null
                    Add-Step "Fault: power back on$(if ($BootAfterPowerCut) { " ($BootAfterPowerCut first, as a USB stick left in)" } else { ' (same boot image)' })"
                }
            }
        }
        if ($script:cut -and -not $script:plugged -and ((Get-Date) - $script:cut).TotalMinutes -ge $CutNetworkMinutes) {
            $script:plugged = Get-Date
            & (Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe') controlvm $VMName setlinkstate1 on | Out-Null
            Add-Step 'Fault: network cable back in'
        }
        if ($j.state -ne $state) { $state = $j.state; Add-Step "Job state: $state ($($j.percent)%)" }
        if (-not @($events | Where-Object { $_.phase -eq 'boot' }).Count -and (Get-Date) -gt $bootBy) { throw "The VM did not pick up $($a.jobNumber) within $BootTimeoutMinutes min" }
        # "Lost contact" is ServiceNow's guess, and the job carries on if the device reports again: keep following it.
        # Only a failure the device itself reported ends the run; a flag from ServiceNow can clear again (IMG0001057 flapped).
        $lastEv = @($events | Where-Object { $_ }) | Select-Object -Last 1
        # The step that stopped the job (the engine's own 'stopped' line after it has no step).
        $lastStepEv = @($events | Where-Object { $_ -and [string]$_.step -notin '', '-' }) | Select-Object -Last 1
        # The step the job stopped at: the stop event's data.failedStep (first boot: a background step such as BitLocker fails, then the
        # ready check says it waits for it, so the last event with a step is the ready check's note; IMG0001385), else the last failed step.
        $stopEv = @($events | Where-Object { $_ -and [string]$_.status -eq 'failed' -and [string]$_.step -in '', '-' }) | Select-Object -Last 1
        $failedStep = $(if ($stopEv -and $stopEv.data -and [string]$stopEv.data.failedStep) { [string]$stopEv.data.failedStep } elseif ($lastStepEv -and [string]$lastStepEv.status -eq 'failed') { [string]$lastStepEv.step } else { '' })
        if ($SkipOnFailure -and $state -match '^needs[ _]attention' -and $failedStep -and $failedStep -in $SkipOnFailure) {
            if (-not $script:skipSent) { $script:skipSent = @{} }
            if (-not $script:skipSent[$failedStep]) {
                $script:skipSent[$failedStep] = $true
                Set-NimDevJobControl -Job $report.jobId -Command skip | Out-Null
                Add-Step "Technician: Skip sent for $failedStep (lab VM)"
            }
            continue
        }
        if ($state -match '^needs[ _]attention' -and ([string]$j.lastMessage -like 'Lost contact*' -or ($lastEv -and [string]$lastEv.status -ne 'failed'))) { continue }
        if ($state -match '^(closed|ready|done|needs[ _]attention|failed|cancelled)' -or $j.finished) { break }
    }
    $report.final = $state
    $report.result = $(if ($state -match 'needs|fail|cancel') { 'failed' } elseif ($state) { 'ok' } else { 'unknown' })
    if ((Get-Date) -ge $deadline) { $report.result = 'timeout'; Add-Step "The job did not finish within $JobTimeoutMinutes min" }
}
catch { $report.result = 'error'; $report.error = $_.Exception.Message; Add-Step "Stopped: $($_.Exception.Message)" }
finally {
    if ($shotTimer) { Stop-Job $shotTimer -ErrorAction SilentlyContinue; Remove-Job $shotTimer -Force -ErrorAction SilentlyContinue }
    try { Save-NimLabScreenshot -Name $VMName -Path (Join-Path $runDir 'screen-final.png') | Out-Null } catch { }
    try { if ($serialLog -and (Test-Path $serialLog)) { Copy-Item $serialLog (Join-Path $runDir 'serial.log') -Force } } catch { }
    if (-not $LeaveRunning) { try { Stop-NimLabVM -Name $VMName } catch { } }
    # A run that stopped before its device started the job leaves nothing behind on the board.
    if ($report.result -ne 'ok' -and $report.jobId) {
        try { $left = Get-NimDevJob $report.jobId; if ($left.state -in 'scheduled', 'awaiting_approval') { Stop-NimDevJob $report.jobId | Out-Null; Add-Step "Cancelled $($report.jobNumber): the device never started it" } } catch { }
    }
    $report.finished = (Get-Date).ToUniversalTime().ToString('o')
    $report | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $runDir 'report.json') -Encoding UTF8
    Add-Step "Result: $($report.result). Report: $runDir"
}
if ($report.result -ne 'ok') { exit 1 }
