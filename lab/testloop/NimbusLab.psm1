#Requires -Version 5.1
<#
    Nimbus lab helpers: talk to the lab mock, check job timelines, and drive test VMs.
    The VM functions are the hypervisor seam. This file implements them for VirtualBox, which
    runs on Windows Home; a Hyper-V version keeps the same function names and parameters.
    Windows PowerShell 5.1 (same runtime as the boot image).
#>
$ErrorActionPreference = 'Stop'

#region Mock API
function Initialize-NimLabTrust {
    # Pin the lab certificate for this process only. Nothing is added to any trust store.
    param([Parameter(Mandatory)] [string] $CertFile)
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $CertFile
    if (-not ('NimbusLabTrust' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
public static class NimbusLabTrust {
    static string pinned;
    public static void Install(string thumbprint) {
        pinned = thumbprint;
        ServicePointManager.ServerCertificateValidationCallback = Validate;
    }
    static bool Validate(object s, X509Certificate cert, X509Chain chain, SslPolicyErrors errors) {
        if (errors == SslPolicyErrors.None) return true;
        if (cert == null) return false;
        return string.Equals(new X509Certificate2(cert).Thumbprint, pinned, StringComparison.OrdinalIgnoreCase);
    }
}
'@
    }
    [NimbusLabTrust]::Install($cert.Thumbprint)
}

function Invoke-NimLabMock {
    param([string] $MockBase, [string] $Method = 'GET', [string] $Path, $Body)
    $params = @{ Method = $Method; Uri = ($MockBase.TrimEnd('/') + $Path); UseBasicParsing = $true; TimeoutSec = 30; DisableKeepAlive = $true }
    if ($null -ne $Body) { $params.Body = ($Body | ConvertTo-Json -Depth 10 -Compress); $params.ContentType = 'application/json' }
    Invoke-RestMethod @params
}

function Set-NimLabFault {
    <# Makes the mock's device API act down (503), answer with a web page (200 HTML), refuse (403), or recover (none). #>
    param([Parameter(Mandatory)] [string] $MockBase, [ValidateSet('none', 'down', 'webpage', 'reject', 'throttle')] [string] $Mode = 'none')
    Invoke-NimLabMock -MockBase $MockBase -Method POST -Path '/lab/fault' -Body @{ mode = $Mode }
}

function Get-NimLabApiHits {
    <# How many device API calls the mock has answered (or refused) since it started. #>
    param([Parameter(Mandatory)] [string] $MockBase)
    [int] (Invoke-NimLabMock -MockBase $MockBase -Path '/lab/stats').apiHits
}

function Test-NimLabMock {
    param([string] $MockBase)
    try { return [bool](Invoke-NimLabMock -MockBase $MockBase -Path '/lab/health').ok } catch { return $false }
}

function Start-NimLabMock {
    <# Starts the mock in the background unless it already answers. Returns its process id or $null. #>
    # -StateName: the mock's own folder under LabDir, so a second mock (the standby in failover tests) keeps its own jobs.
    # -EngineDir: serve the engine from another folder (with its engine.json) instead of the repo's.
    param([Parameter(Mandatory)] [string] $LabDir, [string] $MockBase = 'https://127.0.0.1:8787', [string] $StateName = 'mock', [string] $EngineDir)
    if (Test-NimLabMock -MockBase $MockBase) { return $null }
    $server = Join-Path (Split-Path $PSScriptRoot) 'mock-servicenow\server.js'
    $certs = Join-Path $LabDir 'certs'
    $state = Join-Path $LabDir $StateName
    New-Item -ItemType Directory -Force -Path $state | Out-Null
    $node = (Get-Command node -ErrorAction Stop).Source
    # <LabDir>\windows.json, when present, enables the imaging sequence (see server.js).
    $windows = Join-Path $LabDir 'windows.json'
    $windowsArg = if (Test-Path $windows) { ' --windows-json "{0}"' -f $windows } else { '' }
    # <LabDir>\branding (lab\New-NimbusLabBranding.ps1), when present, adds the branding step.
    $branding = Join-Path $LabDir 'branding'
    if (Test-Path $branding) { $windowsArg += ' --branding-dir "{0}"' -f $branding }
    # <LabDir>\variables.json: ServiceNow's global variables (company name, splash wording).
    # <LabDir>\drivers\driverpack.json (lab\New-NimbusLabDriverPack.ps1): the lab driver pack.
    $variables = Join-Path $LabDir 'variables.json'
    if (Test-Path $variables) { $windowsArg += ' --variables-json "{0}"' -f $variables }
    $drivers = Join-Path $LabDir 'drivers\driverpack.json'
    if (Test-Path $drivers) { $windowsArg += ' --driver-pack-json "{0}"' -f $drivers }
    $oem = Join-Path $LabDir 'drivers\oem-packs.json'
    if (Test-Path $oem) { $windowsArg += ' --oem-packs-json "{0}"' -f $oem }
    $releases = Join-Path $LabDir 'windows-releases.json'
    if (Test-Path $releases) { $windowsArg += ' --windows-releases-json "{0}"' -f $releases }
    # <state>\server-secret.txt: the lab Entra app's secret (Nimbus Server's Azure sign-in tests).
    if (Test-Path (Join-Path $state 'server-secret.txt')) { $windowsArg += ' --server-secret-file "{0}"' -f (Join-Path $state 'server-secret.txt') }
    if ($EngineDir) { $windowsArg += ' --engine-dir "{0}"' -f $EngineDir }
    $cmd = 'cmd.exe /c ""{0}" "{1}" --pfx "{2}" --passphrase-file "{3}" --state-dir "{4}" --port {5}{8} > "{6}" 2> "{7}""' -f $node,
        $server, (Join-Path $certs 'nimbus-lab.pfx'), (Join-Path $certs 'nimbus-lab.pass'), $state, ([Uri]$MockBase).Port,
        (Join-Path $state 'mock.out.log'), (Join-Path $state 'mock.err.log'), $windowsArg
    # Created through WMI so it inherits none of the caller's handles: a child holding the
    # caller's stdout pipe would keep any pipeline around the caller from ever finishing.
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
    if ($r.ReturnValue -ne 0) { throw "Could not start the lab mock (Win32_Process.Create returned $($r.ReturnValue))" }
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-NimLabMock -MockBase $MockBase) { return $r.ProcessId }
    }
    throw "The lab mock did not start; see $state\mock.err.log"
}

function New-NimLabAssignment {
    <# What a tech does in ServiceNow before a walk-up boot: assign the serial. #>
    param([Parameter(Mandatory)] [string] $MockBase, [Parameter(Mandatory)] [string] $Serial,
          $Steps, [int] $CountdownSeconds = 5, [ValidateSet('skeleton', 'imaging')] [string] $Sequence = 'skeleton', [hashtable] $Variables)
    $body = @{ serial = $Serial; countdownSeconds = $CountdownSeconds }
    if ($Variables) { $body.variables = $Variables }
    if ($Sequence -eq 'imaging') { $body.sequence = 'imaging' }
    if ($Steps) { $body.steps = $Steps }
    Invoke-NimLabMock -MockBase $MockBase -Method POST -Path '/lab/assignments' -Body $body
}

function Get-NimLabClaims {
    param([Parameter(Mandatory)] [string] $MockBase, [string] $Serial)
    $q = if ($Serial) { '?serial=' + [Uri]::EscapeDataString($Serial) } else { '' }
    # An empty JSON array comes back as $null in Windows PowerShell; never return a null item.
    @(Invoke-NimLabMock -MockBase $MockBase -Path "/lab/claims$q" | Where-Object { $_ })
}

function Invoke-NimLabClaim {
    <# What a tech does on ServiceNow's Claim a device page: claim the code the device shows. #>
    param([Parameter(Mandatory)] [string] $MockBase, [Parameter(Mandatory)] [string] $Code, $Steps,
          [ValidateSet('skeleton', 'imaging')] [string] $Sequence = 'skeleton', [hashtable] $Variables)
    $body = @{}
    if ($Variables) { $body.variables = $Variables }
    if ($Sequence -eq 'imaging') { $body.sequence = 'imaging' }
    if ($Steps) { $body.steps = $Steps }
    Invoke-NimLabMock -MockBase $MockBase -Method POST -Path "/lab/claims/$Code/claim" -Body $body
}

function Get-NimLabEvents {
    param([Parameter(Mandatory)] [string] $MockBase, [Parameter(Mandatory)] [string] $JobId)
    @(Invoke-NimLabMock -MockBase $MockBase -Path "/lab/jobs/$JobId/events" | Where-Object { $_ })
}

function Test-NimLabTimeline {
    <# Checks a finished job's events against what the bootstrap and engine must send. #>
    param([Parameter(Mandatory)] [object[]] $Events, [string] $BlobDir)
    $problems = New-Object System.Collections.Generic.List[string]
    if ($Events.Count -eq 0) { return @{ Passed = $false; Problems = @('no events') } }

    $seqs = @($Events | ForEach-Object { [int]$_.seq })
    for ($i = 1; $i -lt $seqs.Count; $i++) {
        if ($seqs[$i] -le $seqs[$i - 1]) { $problems.Add("seq not increasing at $i ($($seqs[$i - 1]) then $($seqs[$i]))") }
    }
    $first = $Events[0]
    if ($first.phase -ne 'boot' -or $first.status -ne 'started') { $problems.Add('first event is not boot started') }
    $download = @($Events | Where-Object { $_.phase -eq 'boot' -and $_.step -eq 'engine-download' })
    if (-not ($download | Where-Object status -eq 'succeeded')) { $problems.Add('no engine-download succeeded') }
    if (-not ($Events | Where-Object { $_.phase -eq 'engine' -and $null -eq $_.step -and $_.status -eq 'started' })) {
        $problems.Add('no engine started')
    }

    # Every engine step that started must end, and percent must never go backwards, across the
    # boot image (engine) and first boot (firstboot) phases.
    $enginePhases = 'engine', 'firstboot'
    # An info event with a step is a milestone (windows-setup), not a step. A step whose task
    # sequence condition did not hold is only skipped, never started.
    $engineSteps = @($Events | Where-Object { $_.phase -in $enginePhases -and $_.step -and $_.status -ne 'info' })
    # A step the power cut off is left unfinished before the boot image picked the job up again
    # (an info event with data.resumed or data.redirected).
    $pickedUp = @($Events | Where-Object { $_.data -and ($_.data.resumed -or $_.data.redirected) } | ForEach-Object { [int]$_.seq } | Sort-Object)
    $lastPickup = if ($pickedUp.Count) { $pickedUp[-1] } else { -1 }
    foreach ($id in ($engineSteps | ForEach-Object step | Select-Object -Unique)) {
        $s = @($engineSteps | Where-Object step -eq $id)
        if (-not ($s | Where-Object { $_.status -in 'started', 'skipped' })) { $problems.Add("step $id never started") }
        $cutOff = -not @($s | Where-Object { [int]$_.seq -gt $lastPickup }).Count
        if (-not $cutOff -and -not ($s | Where-Object { $_.status -in 'succeeded', 'failed', 'skipped' })) { $problems.Add("step $id never finished") }
    }
    $last = -1
    foreach ($e in $Events) {
        # After an unexpected restart the boot image phase runs again from the start (resumed).
        if ($e.phase -eq 'boot' -and $e.status -eq 'info' -and $e.data -and $e.data.resumed) { $last = -1; continue }
        if ($e.phase -notin $enginePhases -or $null -eq $e.percent) { continue }
        if ([int]$e.percent -lt $last) { $problems.Add("percent went back to $($e.percent) at seq $($e.seq)") }
        $last = [int]$e.percent
    }
    $end = $Events[-1]
    if ($end.phase -notin $enginePhases -or $null -ne $end.step -or $end.status -ne 'succeeded' -or [int]$end.percent -ne 100) {
        $problems.Add("last event is not a final succeeded 100 (got $($end.phase)/$($end.step)/$($end.status)/$($end.percent))")
    }

    # Secrets must never reach events or logs. The mock's secrets all start with this prefix.
    $marker = 'Lab-Only-'
    if (($Events | ConvertTo-Json -Depth 10) -match $marker) { $problems.Add('a secret value appears in the events') }
    if ($BlobDir) {
        $logs = @(Get-ChildItem $BlobDir -File -ErrorAction SilentlyContinue)
        if (-not $logs.Count) { $problems.Add("no uploaded logs in $BlobDir") }
        foreach ($l in $logs) { if ((Get-Content $l.FullName -Raw) -match $marker) { $problems.Add("a secret value appears in $($l.Name)") } }
    }
    return @{ Passed = ($problems.Count -eq 0); Problems = $problems.ToArray() }
}
#endregion

#region VirtualBox
$script:VBoxManage = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'

function Invoke-VBox {
    param([Parameter(Mandatory)] [string[]] $Arguments, [switch] $IgnoreError)
    # VBoxManage writes progress to stderr; under Stop, Windows PowerShell would treat that as fatal.
    $ErrorActionPreference = 'Continue'
    $out = & $script:VBoxManage @Arguments 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0 -and -not $IgnoreError) { throw "VBoxManage $($Arguments[0..1] -join ' ') failed: $($out -join ' ')" }
    return $out
}

function Set-NimLabBootFirst {
    <# Puts the firmware entry whose description is -Description first in a powered-off VM's BootOrder (VBoxManage modifynvram), so the
       VM starts from it, as a device sent to Nimbus Azure Boot for a remote reimage does. Returns a line for the run's report. #>
    param([Parameter(Mandatory)] [string] $Name, [Parameter(Mandatory)] [string] $Description, [Parameter(Mandatory)] [string] $WorkDir)
    $read = { param($var) $f = Join-Path $WorkDir "nvram-$var.bin"; Remove-Item $f -Force -ErrorAction SilentlyContinue
        Invoke-VBox -Arguments @('modifynvram', $Name, 'queryvar', "--name=$var", "--filename=$f") | Out-Null; [IO.File]::ReadAllBytes($f) }
    $vars = @(Invoke-VBox -Arguments @('modifynvram', $Name, 'listvars') | ForEach-Object { if ($_ -match '\b(Boot[0-9A-F]{4})\b') { $Matches[1] } } | Select-Object -Unique)
    $mine = $null
    foreach ($v in $vars) {
        $b = & $read $v
        $i = 6; while ($i + 1 -lt $b.Length -and ($b[$i] -ne 0 -or $b[$i + 1] -ne 0)) { $i += 2 }
        # -like: an exact name, or a pattern such as '*CD-ROM*' (VirtualBox names its CD entry after the drive's serial).
        if ([Text.Encoding]::Unicode.GetString($b, 6, $i - 6) -like $Description) { $mine = [Convert]::ToUInt16($v.Substring(4), 16); break }
    }
    if ($null -eq $mine) { throw "$Name has no firmware entry named '$Description' (entries: $($vars -join ', '))" }
    $ob = & $read 'BootOrder'
    $order = @(for ($i = 0; $i + 1 -lt $ob.Length; $i += 2) { [BitConverter]::ToUInt16($ob, $i) })
    $new = @([uint16]$mine) + @($order | Where-Object { $_ -ne $mine })
    $f = Join-Path $WorkDir 'nvram-BootOrder-new.bin'
    [IO.File]::WriteAllBytes($f, [byte[]]@(foreach ($e in $new) { [BitConverter]::GetBytes([uint16]$e) }))
    Invoke-VBox -Arguments @('modifynvram', $Name, 'changevar', '--name=BootOrder', "--filename=$f") | Out-Null
    return "Boot order of ${Name}: $(($new | ForEach-Object { 'Boot{0:X4}' -f $_ }) -join ',') ('$Description' first; was $(($order | ForEach-Object { '{0:X4}' -f $_ }) -join ','))"
}

function Test-NimLabVM {
    param([Parameter(Mandatory)] [string] $Name)
    $list = Invoke-VBox -Arguments @('list', 'vms')
    return [bool]($list | Where-Object { $_ -like "`"$Name`" *" })
}

function Get-NimLabVMState {
    param([Parameter(Mandatory)] [string] $Name)
    $info = Invoke-VBox -Arguments @('showvminfo', $Name, '--machinereadable')
    $line = $info | Where-Object { $_ -like 'VMState=*' } | Select-Object -First 1
    return ($line -replace '^VMState="?([^"]*)"?$', '$1')
}

function New-NimLabVM {
    <#
        Creates a test VM shaped like a current laptop: UEFI, Secure Boot with Microsoft keys,
        TPM 2.0, Intel NIC on NAT (host reachable as 10.0.2.2), serial console to a file, and a
        fixed DMI serial number so jobs can target it. Takes a 'clean' snapshot at the end.
    #>
    param(
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [string] $BaseDir,
        [Parameter(Mandatory)] [string] $SerialNumber,
        [int] $MemoryMB = 4096,
        # One CPU: on Windows Home VirtualBox runs on the Windows hypervisor (NEM), and its
        # UEFI firmware hangs starting a second CPU there.
        [int] $Cpus = 1,
        [int] $DiskGB = 80
    )
    if ($Name -notlike 'NIMTEST-*') { throw 'Test VMs must be named NIMTEST-*' }
    if (Test-NimLabVM -Name $Name) { throw "$Name already exists" }
    New-Item -ItemType Directory -Force -Path $BaseDir | Out-Null
    $vmDir = Join-Path $BaseDir $Name
    $serialLog = Join-Path $vmDir 'serial.log'

    Invoke-VBox -Arguments @('createvm', '--name', $Name, '--ostype', 'Windows11_64', '--basefolder', $BaseDir, '--register') | Out-Null
    Invoke-VBox -Arguments @('modifyvm', $Name, '--memory', $MemoryMB, '--cpus', $Cpus, '--firmware', 'efi',
        '--tpm-type', '2.0', '--graphicscontroller', 'vboxsvga', '--vram', '64', '--audio-enabled', 'off',
        '--nic1', 'nat', '--nic-type1', '82540EM', '--mouse', 'ps2', '--usb-ohci', 'off',
        '--uart1', '0x3F8', '4', '--uart-mode1', 'file', $serialLog,
        '--boot1', 'dvd', '--boot2', 'disk', '--boot3', 'none', '--boot4', 'none') | Out-Null
    foreach ($kv in @(@('DmiSystemSerial', $SerialNumber), @('DmiSystemVendor', 'Nimbus Lab'), @('DmiSystemProduct', 'NIMTEST'))) {
        Invoke-VBox -Arguments @('setextradata', $Name, "VBoxInternal/Devices/efi/0/Config/$($kv[0])", $kv[1]) | Out-Null
    }
    Invoke-VBox -Arguments @('storagectl', $Name, '--name', 'SATA', '--add', 'sata', '--controller', 'IntelAhci', '--portcount', '2') | Out-Null
    $disk = Join-Path $vmDir "$Name.vdi"
    Invoke-VBox -Arguments @('createmedium', 'disk', '--filename', $disk, '--size', ($DiskGB * 1024), '--format', 'VDI') | Out-Null
    Invoke-VBox -Arguments @('storageattach', $Name, '--storagectl', 'SATA', '--port', '0', '--device', '0', '--type', 'hdd', '--medium', $disk) | Out-Null
    Invoke-VBox -Arguments @('storageattach', $Name, '--storagectl', 'SATA', '--port', '1', '--device', '0', '--type', 'dvddrive', '--medium', 'emptydrive') | Out-Null
    Invoke-VBox -Arguments @('modifynvram', $Name, 'inituefivarstore') | Out-Null
    Invoke-VBox -Arguments @('modifynvram', $Name, 'enrollmssignatures') | Out-Null
    Invoke-VBox -Arguments @('modifynvram', $Name, 'enrollorclpk') | Out-Null
    Invoke-VBox -Arguments @('modifynvram', $Name, 'secureboot', '--enable') | Out-Null
    Invoke-VBox -Arguments @('snapshot', $Name, 'take', 'clean', '--description', 'Blank disk, Secure Boot on, before any test') | Out-Null
    return [pscustomobject]@{ Name = $Name; Dir = $vmDir; SerialLog = $serialLog; Disk = $disk }
}

function Reset-NimLabVM {
    <# Powers off if needed and goes back to the 'clean' snapshot. #>
    param([Parameter(Mandatory)] [string] $Name)
    if ((Get-NimLabVMState -Name $Name) -in 'running', 'paused', 'stuck') {
        Invoke-VBox -Arguments @('controlvm', $Name, 'poweroff') -IgnoreError | Out-Null
        $deadline = (Get-Date).AddSeconds(30)
        while ((Get-NimLabVMState -Name $Name) -notin 'poweroff', 'aborted', 'saved' -and (Get-Date) -lt $deadline) { Start-Sleep 1 }
    }
    Invoke-VBox -Arguments @('snapshot', $Name, 'restore', 'clean') | Out-Null
}

function Set-NimLabVMIso {
    param([Parameter(Mandatory)] [string] $Name, [Parameter(Mandatory)] [string] $IsoPath)
    Invoke-VBox -Arguments @('storageattach', $Name, '--storagectl', 'SATA', '--port', '1', '--device', '0',
        '--type', 'dvddrive', '--medium', $IsoPath) | Out-Null
}

function Remove-NimLabVMIso {
    <# Ejects the ISO, also while the VM runs, so the next restart boots the disk. #>
    param([Parameter(Mandatory)] [string] $Name)
    Invoke-VBox -Arguments @('storageattach', $Name, '--storagectl', 'SATA', '--port', '1', '--device', '0',
        '--type', 'dvddrive', '--medium', 'emptydrive', '--forceunmount') | Out-Null
}

function Start-NimLabVM {
    # -Visible opens a window to watch ("separate": closing the window leaves the VM running).
    param([Parameter(Mandatory)] [string] $Name, [string] $SerialLog, [switch] $Visible)
    if ($SerialLog -and (Test-Path $SerialLog)) { Remove-Item $SerialLog -Force }
    Invoke-VBox -Arguments @('startvm', $Name, '--type', $(if ($Visible) { 'separate' } else { 'headless' })) | Out-Null
}

function Stop-NimLabVM {
    param([Parameter(Mandatory)] [string] $Name)
    Invoke-VBox -Arguments @('controlvm', $Name, 'poweroff') -IgnoreError | Out-Null
}

function Save-NimLabScreenshot {
    # Returns $null while the guest has not set a display mode yet (early firmware).
    param([Parameter(Mandatory)] [string] $Name, [Parameter(Mandatory)] [string] $Path)
    $out = Invoke-VBox -Arguments @('controlvm', $Name, 'screenshotpng', $Path) -IgnoreError
    if (($out -join ' ') -match 'Unsupported resolution') { return $null }
    if (-not (Test-Path $Path)) { throw "Screenshot failed: $($out -join ' ')" }
    return $Path
}

function Send-NimLabText {
    <# Types text into the VM console, then Enter. #>
    param([Parameter(Mandatory)] [string] $Name, [Parameter(Mandatory)] [string] $Text)
    Invoke-VBox -Arguments @('controlvm', $Name, 'keyboardputstring', $Text) | Out-Null
    Invoke-VBox -Arguments @('controlvm', $Name, 'keyboardputscancode', '1c', '9c') | Out-Null
}

function Read-NimLabSerial {
    <# Reads the serial log while VirtualBox still has it open. Drops NUL bytes (UTF-16 tools). #>
    param([Parameter(Mandatory)] [string] $SerialLog)
    if (-not (Test-Path $SerialLog)) { return '' }
    $fs = [IO.File]::Open($SerialLog, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    try {
        $ms = New-Object IO.MemoryStream
        $fs.CopyTo($ms)
        return ([Text.Encoding]::UTF8.GetString($ms.ToArray()) -replace "`0", '')
    }
    finally { $fs.Dispose() }
}

function Send-NimLabEscape {
    param([Parameter(Mandatory)] [string] $Name)
    Invoke-VBox -Arguments @('controlvm', $Name, 'keyboardputscancode', '01', '81') | Out-Null
}

function Wait-NimLabSerial {
    <#
        Waits until -MinCount lines match -Pattern in the VM's serial log. Returns the last
        matching line, or $null on timeout. Throws as soon as a line matches -FailPattern.
    #>
    param([Parameter(Mandatory)] [string] $SerialLog, [Parameter(Mandatory)] [string] $Pattern,
          [int] $TimeoutSeconds = 300, [int] $MinCount = 1, [string] $FailPattern = 'NIMBUS FAILED')
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Path $SerialLog) {
            $text = Read-NimLabSerial -SerialLog $SerialLog
            $hits = @(($text -split "`r?`n") | Where-Object { $_ -match $Pattern })
            if ($hits.Count -ge $MinCount) { return $hits[-1] }
            if ($FailPattern) {
                $fail = ($text -split "`r?`n") | Where-Object { $_ -match $FailPattern } | Select-Object -First 1
                if ($fail) { throw "VM reported: $fail" }
            }
        }
        Start-Sleep -Seconds 2
    }
    return $null
}
#endregion

Export-ModuleMember -Function *-NimLab*
