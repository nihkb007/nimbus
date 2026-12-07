#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus boot bootstrap. Baked into the boot image at X:\Nimbus; Start-Nimbus.vbs starts it hidden.
.DESCRIPTION
    Keep this small and stable; everything else is the engine, downloaded per job. It:
      1. waits for the network and trusts the lab certificate (lab builds only),
      2. says hello to ServiceNow with the device facts. Nothing is typed into the device:
         - assigned serial: shows the assignment and starts after the countdown (Esc cancels),
         - otherwise: shows a claim code and waits until a tech claims it in ServiceNow,
      3. fetches the plan, downloads the engine and checks every hash against the plan,
      4. runs the engine, and waits for IT (retry, skip, abort) if it fails.
    The config lists the imaging service endpoints in order (apiBases: ServiceNow, then the standby,
    docs/05-servicenow-down.md). Before a job exists, the device moves to the next one only when the
    current one stays unreachable for failoverSeconds (connection errors, 5xx, or a web page instead
    of the API), never on a 4xx answer. A job stays on the service that issued it.
    Serial console markers (COM1) let the lab test loop follow along: NIMBUS ASSIGNED <jobId>,
    NIMBUS CANCELLED, NIMBUS CLAIM-CODE <code>, NIMBUS CLAIMED <jobId>, NIMBUS ENGINE DONE,
    NIMBUS FAILED <reason>, NIMBUS FAILOVER <apiBase>.
    -Simulate runs the same flow on a normal Windows machine against the lab mock: no trust store
    changes (the lab certificate is pinned in-process) and the serial comes from -SerialOverride.
    Windows PowerShell 5.1 only, as in WinPE.
#>
param(
    [string] $ConfigPath = (Join-Path $PSScriptRoot 'nimbus.json'),
    [switch] $Simulate,
    [string] $SerialOverride,
    [string] $WorkDir,
    # Simulation only: give up if nobody claims the device within this many minutes.
    [int] $MaxWaitMinutes = 10,
    # Simulation only: also open the splash in a window on this machine.
    [switch] $ShowSplash,
    # Where the boot image's own files are (build.json, Drivers, Splash). A newer bootstrap fetched from the Current
    # engine runs from X:\Nimbus\Live and gets the stick's folder here, with -Relaunched and the folder of the viewer
    # it started (-ViewerDir).
    [string] $ImageRoot = $PSScriptRoot,
    [switch] $Relaunched,
    [string] $ViewerDir
)
$ErrorActionPreference = 'Stop'
$BootstrapVersion = '0.9.25'

if ($PSVersionTable.PSEdition -ne 'Desktop') { throw 'Run Start-Nimbus.ps1 in Windows PowerShell 5.1, as WinPE does.' }

$IsWinPE = (Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Control\MiniNT')
if (-not $WorkDir) { $WorkDir = if ($IsWinPE) { 'X:\Nimbus' } else { Join-Path $env:TEMP 'NimbusSimulate' } }
New-Item -ItemType Directory -Force -Path (Join-Path $WorkDir 'Logs') | Out-Null

$global:Nimbus = @{
    Config   = Get-Content $ConfigPath -Raw | ConvertFrom-Json
    LogFile  = Join-Path $WorkDir ("Logs\nimbus-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Serial   = $null
    JobId    = $null
    JobToken = $null
    Seq      = 0
    Control  = 'none'
    SplashFile = Join-Path $WorkDir 'splash.json'
    Splash   = $null
    SplashLog = New-Object System.Collections.Generic.List[string]
    # Task sequence variables: ServiceNow's global ones arrive with hello (the company name, the
    # splash wording), the sequence's and the job's with the plan. Empty means the default.
    Variables = @{}
    # The imaging service endpoints in order, and the one in use (see the header).
    ApiBases = @()
    ApiIndex = 0
    FailoverSeconds = 120
    # Events the service could not take yet, oldest first; on the Windows volume once first boot
    # is staged (OutboxFile), so they survive the restart.
    Outbox = New-Object System.Collections.Generic.List[object]
    OutboxFile = $null
    # The most data an event carries, in characters of JSON: ServiceNow takes an event body up to 131,072 (laptop, 2026-11-12), so
    # this leaves room for a 2,000-character message and the rest. The engine gets it (Context.EventDataLimit) and keeps its lists
    # within it: a drivers list up to 90,000, as at first boot.
    EventDataLimit = 120000
}
$global:Nimbus.ApiBases = @(@($global:Nimbus.Config.apiBases) + @($global:Nimbus.Config.apiBase) | Where-Object { $_ } | Select-Object -Unique)
if (-not $global:Nimbus.ApiBases.Count) { throw "$ConfigPath has no apiBases" }
if ($global:Nimbus.Config.failoverSeconds) { $global:Nimbus.FailoverSeconds = [int] $global:Nimbus.Config.failoverSeconds }

function global:Get-NimbusApiBase { $global:Nimbus.ApiBases[$global:Nimbus.ApiIndex] }

function global:Get-NimbusVariable([string] $Name, $Default) {
    $v = $global:Nimbus.Variables[$Name]
    if ($null -eq $v -or [string]$v -eq '') { return $Default }
    return $v
}

function Add-NimbusVariables($Source) {
    if (-not $Source) { return }
    $props = if ($Source -is [System.Collections.IDictionary]) { $Source.Keys } else { $Source.PSObject.Properties.Name }
    foreach ($k in $props) { $global:Nimbus.Variables[[string]$k] = $Source.$k }
    # The splash's own wording and company name follow at once.
    if ($global:Nimbus.Splash) { Set-NimbusSplash @{ company = [string](Get-NimbusVariable 'NimbusCompanyName' '') } }
}

#region Splash (boot/splash/Show-NimbusSplash.ps1 draws whatever is in splash.json)
function global:Set-NimbusSplash([hashtable] $Patch) {
    if (-not $global:Nimbus.Splash) { return }
    foreach ($k in $Patch.Keys) { $global:Nimbus.Splash[$k] = $Patch[$k] }
    try { Save-NimbusStateFile ($global:Nimbus.Splash | ConvertTo-Json -Depth 6) $global:Nimbus.SplashFile } catch { }
}

function global:Save-NimbusStateFile([string] $Text, [string] $File) {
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

function Get-SplashFacts {
    $cs = Get-CimInstance Win32_ComputerSystem
    $product = Get-CimInstance Win32_ComputerSystemProduct
    # Lenovo puts the friendly name (ThinkPad T14 Gen 5) in Version and a type number in Model.
    $model = if ($cs.Manufacturer -match 'LENOVO' -and $product.Version) { [string]$product.Version } else { [string]$cs.Model }
    $serial = if ($SerialOverride) { $SerialOverride } else { ([string](Get-CimInstance Win32_BIOS).SerialNumber).Trim() }
    $wifi = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'Wireless|Wi-Fi|WLAN|802\.11' })
    $power = Get-NimbusPowerChip (Get-NimbusBattery)
    return @{ serial = $serial; model = $model.Trim(); network = $(if ($wifi.Count) { 'Wi-Fi' } else { 'Ethernet' }); power = $power.text; powerWarn = $power.warn }
}

function global:Get-NimbusBattery {
    # The battery as the splash's power loop reads it (Show-NimbusSplash.ps1): Win32_Battery, refined by root\wmi BatteryStatus.
    $b = @(Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue)
    $raw = @{ present = [bool]$b.Count; status = 0; charge = $null; online = $null; charging = $null; discharging = $null; drain = 0 }
    if (-not $b.Count) { return $raw }
    $raw.status = [int]$b[0].BatteryStatus
    $c = @($b | Where-Object { $null -ne $_.EstimatedChargeRemaining } | ForEach-Object { [int]$_.EstimatedChargeRemaining })
    if ($c.Count) { $raw.charge = [int][math]::Round(($c | Measure-Object -Average).Average) }
    try {
        $w = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus -ErrorAction Stop | Where-Object { $_.Active -ne $false })
        if ($w.Count) {
            $raw.online = [bool]@($w | Where-Object { $_.PowerOnline }).Count; $raw.charging = [bool]@($w | Where-Object { $_.Charging }).Count
            $raw.discharging = [bool]@($w | Where-Object { $_.Discharging }).Count
            # mW; 0xFFFFFFFF (unknown) and other nonsense read as none.
            $raw.drain = [int](@($w | Where-Object { $_.Discharging } | ForEach-Object { $r = [double]$_.DischargeRate; if ($r -gt 0 -and $r -lt 500000) { $r } else { 0 } }) + @(0) | Measure-Object -Maximum).Maximum
        }
    }
    catch { }
    return $raw
}

function global:Get-NimbusPowerChip($Raw) {
    <# The splash's power chip in words (Nick, 2026-11-12: "on ac power doesnt mean its charging"): the same words as the splash's
       Get-PowerChip, which takes over with its own reading every 30 s (a test keeps the two equal). No battery: On AC power; else
       Charging 54%, Fully charged 100%, Plugged in 54%, Plugged in, battery draining 54% (amber), On battery 54% (amber under 30%). #>
    if (-not $Raw -or -not $Raw.present) { return @{ text = 'On AC power'; warn = $false } }
    $st = [int]$Raw.status
    $pct = $null; if ($null -ne $Raw.charge -and "$($Raw.charge)" -match '^\d+$') { $pct = [math]::Min(100, [int]$Raw.charge) }
    $num = $(if ($null -ne $pct) { " $pct%" } else { '' })
    # Plugged in when either reading says so (laptop (36b), Nick 2026-11-18: "my laptop is plugged in but it says not charging"): Windows
    # and WinPE report status 1 or 3 on AC at times, and root\wmi's PowerOnline says it outright.
    $onAc = ($Raw.online -eq $true) -or ($st -in 2, 3, 6, 7, 8, 9)
    $charging = ($Raw.charging -eq $true) -or ($st -in 6, 7, 8, 9)
    if ($onAc -and $charging) { return @{ text = "Charging$num"; warn = $false } }
    if ($onAc -and ($st -eq 3 -or ($null -ne $pct -and $pct -ge 99))) { return @{ text = "Fully charged$num"; warn = $false } }
    # On AC, a battery that is not charging is mostly by design (charge thresholds, Lenovo's conservation mode, a nearly full battery):
    # just Plugged in. Amber only when it runs down all the same (over 1 W: a charger or dock that gives too little power).
    if ($onAc -and $Raw.discharging -eq $true -and [int]$Raw.drain -ge 1000) { return @{ text = "Plugged in, battery draining$num"; warn = $true } }
    if ($onAc) { return @{ text = "Plugged in$num"; warn = $false } }
    return @{ text = "On battery$num"; warn = ($null -ne $pct -and $pct -lt 30) }
}

function Start-NimbusSplash {
    $f = Get-SplashFacts
    $global:Nimbus.Splash = @{
        state = 'progress'; subtitle = 'Starting'; title = 'Starting Nimbus'; detail = 'Connecting to ServiceNow'
        notice = 'Leave this device on and plugged in.'; percent = 0; eta = ''; phase = 0; started = $null
        device = @{ name = 'Not named yet'; serial = $f.serial; model = $f.model; windows = ''; sequence = ''; job = '' }
        gateTitle = 'Ready check'; gate = @(); gateNote = ''; network = $f.network; power = $f.power; powerWarn = $f.powerWarn
        version = "Nimbus boot $BootstrapVersion"; log = @(); restarts = @()
    }
    Set-NimbusSplash @{}
    # In WinPE the launcher (Start-Nimbus.vbs) already started the splash, hidden and in parallel,
    # so it shows as early as possible. Simulations start it here, in a window, when asked.
    if (-not ($Simulate -and $ShowSplash)) { return }
    $viewer = Join-Path (Split-Path $PSScriptRoot) 'splash\Show-NimbusSplash.ps1'
    $viewerArgs = '-NoProfile -ExecutionPolicy Bypass -STA -File "{0}" -StateFile "{1}" -Windowed' -f $viewer, $global:Nimbus.SplashFile
    Start-Process -FilePath 'powershell.exe' -ArgumentList $viewerArgs -WindowStyle Hidden | Out-Null
}

function global:Confirm-NimbusSplash {
    <# The splash is never gone (laptop, 2026-10-15: a tech code screen ended as a blank blue screen with a mouse cursor, and the
       tech had to restart). In WinPE, at most every 5 s from every waiting loop and every event: a viewer for this state file, or
       it is started again from the newest splash folder, with the viewer's last note in the log. #>
    if (-not $IsWinPE -or $Simulate) { return }
    if ($script:splashChecked -and ((Get-Date) - $script:splashChecked).TotalSeconds -lt 5) { return }
    $script:splashChecked = Get-Date
    try {
        $alive = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -and $_.CommandLine -match 'Show-NimbusSplash\.ps1' })
        if ($alive.Count) { return }
        $dir = $(if ($ViewerDir) { $ViewerDir } else { Join-Path $ImageRoot 'Splash' })
        $why = Get-Content "$($global:Nimbus.SplashFile).viewer.log" -Tail 2 -ErrorAction SilentlyContinue
        Write-NimbusLog "The splash had ended ($(@($why) -join ' | ')); starting it again" 'WARN'
        Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "{0}" -StateFile "{1}"' -f (Join-Path $dir 'Show-NimbusSplash.ps1'), $global:Nimbus.SplashFile) | Out-Null
    }
    catch { }
}

function Set-SplashBackground {
    # Normal priority while the splash starts (WPF takes tens of seconds in WinPE), below normal
    # once the job runs: at normal priority it slowed the Windows apply in a one-CPU VM from
    # about 5 to over 13 minutes (NIMTEST-01, 2026-10-01).
    try {
        Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -match 'Show-NimbusSplash' } |
            ForEach-Object { (Get-Process -Id $_.ProcessId).PriorityClass = 'BelowNormal' }
    }
    catch { }
}
#endregion

#region Logging and serial console
function global:Write-NimbusLog([string] $Message, [string] $Level = 'INFO') {
    $line = '{0} [{1}] {2}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Level, $Message
    Add-Content -Path $global:Nimbus.LogFile -Value $line -Encoding UTF8
    $color = @{ INFO = 'Gray'; WARN = 'Yellow'; ERROR = 'Red'; OK = 'Green' }[$Level]
    if (-not $color) { $color = 'Gray' }
    Write-Host $line -ForegroundColor $color
    Write-NimbusSerial "LOG $line"
}

function global:Add-NimbusSplashLine([string] $Text) {
    # The splash log is for the person at the device: short sentences, not the technical log.
    if (-not $global:Nimbus.Splash) { return }
    $global:Nimbus.SplashLog.Add(('{0}  {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text))
    Set-NimbusSplash @{ log = @($global:Nimbus.SplashLog | Select-Object -Last 6) }
}

function global:Write-NimbusSerial([string] $Text) {
    if (-not $global:Nimbus.Serial) { return }
    try { $global:Nimbus.Serial.WriteLine($Text) } catch { $global:Nimbus.Serial = $null }
}

function Open-SerialConsole {
    if ($Simulate) { return }
    try {
        if ($IsWinPE -and -not ([System.IO.Ports.SerialPort]::GetPortNames() -contains 'COM1')) {
            # WinPE starts ACPI serial ports but never finishes their install, so no COMn name
            # exists. Name the first one COM1 and restart it. No-op on devices without one.
            $ports = @(Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Enum\ACPI\PNP0501' -ErrorAction SilentlyContinue)
            if ($ports.Count) {
                $instance = $ports[0]
                $params = Join-Path $instance.PSPath 'Device Parameters'
                if (-not (Test-Path $params)) { New-Item -Path $params -Force | Out-Null }
                New-ItemProperty -Path $params -Name PortName -Value 'COM1' -PropertyType String -Force | Out-Null
                & pnputil.exe /restart-device ("ACPI\PNP0501\" + $instance.PSChildName) | Out-Null
                # Windows maps the new name a few seconds after the restart (seen in NIMTEST-01).
                for ($i = 0; $i -lt 30 -and -not ([System.IO.Ports.SerialPort]::GetPortNames() -contains 'COM1'); $i++) {
                    Start-Sleep -Milliseconds 500
                }
            }
        }
        if ([System.IO.Ports.SerialPort]::GetPortNames() -contains 'COM1') {
            $port = New-Object System.IO.Ports.SerialPort 'COM1', 115200, 'None', 8, 'One'
            $port.NewLine = "`r`n"
            $port.WriteTimeout = 2000
            $port.Open()
            $global:Nimbus.Serial = $port
        }
    }
    catch { Add-Content -Path $global:Nimbus.LogFile -Value "Serial console failed: $($_.Exception.Message)" }
    $state = if ($global:Nimbus.Serial) { 'on COM1' } else { 'none' }
    Add-Content -Path $global:Nimbus.LogFile -Value "Serial console: $state"
}
#endregion

#region HTTP
function Get-HttpError($ErrorRecord) {
    $status = $null
    $resp = $ErrorRecord.Exception.Response
    if ($resp) { try { $status = [int]$resp.StatusCode } catch { } }
    $retryAfter = $null
    if ($resp) { try { $retryAfter = [int]$resp.Headers['Retry-After'] } catch { } }
    $code = $null; $message = $ErrorRecord.Exception.Message; $detail = $null
    $body = $null
    if ($ErrorRecord.ErrorDetails) { $body = $ErrorRecord.ErrorDetails.Message }
    if (-not $body -and $resp -and $resp -is [System.Net.HttpWebResponse]) {
        # Windows PowerShell 5.1 leaves the error body in the response stream.
        try {
            $stream = $resp.GetResponseStream()
            if ($stream.CanSeek) { $stream.Position = 0 }
            $body = (New-Object System.IO.StreamReader($stream)).ReadToEnd()
        }
        catch { }
    }
    if ($body) {
        try {
            $parsed = $body | ConvertFrom-Json
            if ($parsed.result) { $parsed = $parsed.result }
            if ($parsed.error) { $code = $parsed.error.code; if ($parsed.error.message) { $message = $parsed.error.message }; $detail = $parsed.error }
        }
        catch { }
    }
    return @{ Status = $status; Code = $code; Message = $message; RetryAfter = $retryAfter; Error = $detail }
}

function global:Switch-NimbusApiBase([string] $Why) {
    $from = Get-NimbusApiBase
    $global:Nimbus.ApiIndex++
    Write-NimbusLog "No answer from $from for $($global:Nimbus.FailoverSeconds) s ($Why); using the backup service $(Get-NimbusApiBase)" 'WARN'
    Write-NimbusSerial "NIMBUS FAILOVER $(Get-NimbusApiBase)"
    Add-NimbusSplashLine 'Using the backup imaging service'
}

function global:Invoke-NimbusApi([string] $Method, [string] $Path, $Body, [string] $Token, [switch] $Quick) {
    # -Quick: one short try, no retries (events while the service is known to be down).
    $headers = @{ Accept = 'application/json' }
    if ($Token) { $headers.Authorization = "Bearer $Token" }
    $params = @{ Method = $Method; Headers = $headers; UseBasicParsing = $true; TimeoutSec = $(if ($Quick) { 15 } else { 60 }) }
    if ($null -ne $Body) {
        $params.Body = [Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10 -Compress))
        $params.ContentType = 'application/json; charset=utf-8'
    }
    $firstFailure = $null
    # What a job cannot go on without (its plan, a password) waits out a short outage instead of
    # stopping for IT: up to NimbusServiceWaitMinutes (default 10). Events have their outbox.
    $patient = $global:Nimbus.JobId -and $Path -match '/(plan|secret/[\w-]+)(\?retry=\d)?$'
    $waitMinutes = [double](Get-NimbusVariable 'NimbusServiceWaitMinutes' 10)
    for ($attempt = 1; ; $attempt++) {
        $params.Uri = (Get-NimbusApiBase).TrimEnd('/') + '/' + $Path.TrimStart('/')
        $err = $null
        try { $resp = Invoke-RestMethod @params }
        catch { $err = Get-HttpError $_ }
        # A down instance can answer 200 with a web page (hibernating, maintenance): not the API.
        if (-not $err -and (($resp -is [string] -and $resp.Trim()) -or $resp -is [xml])) {
            $err = @{ Status = 502; Code = 'not_api'; Message = 'answered with a web page, not the imaging API' }
        }
        if (-not $err) {
            if ($null -ne $resp -and $resp.PSObject.Properties.Name -contains 'result') { $resp = $resp.result }
            return $resp
        }
        if ($err.Status -eq 429 -and -not $Quick -and $attempt -lt 20) {
            # Too many requests (contract draft 3): wait at least Retry-After, then the same call.
            $wait = [math]::Min(300, [math]::Max(5, [int]$err.RetryAfter))
            Write-NimbusLog "API $Method $Path throttled (429); waiting $wait s" 'WARN'
            Start-Sleep -Seconds $wait
            continue
        }
        $transient = ($null -eq $err.Status) -or ($err.Status -ge 500)
        # Before a job exists, a service that stays down hands over to the next one. Never on a 4xx:
        # that is an answer. A job stays on the service that issued it.
        $canMove = $transient -and -not $global:Nimbus.JobId -and ($global:Nimbus.ApiIndex + 1) -lt $global:Nimbus.ApiBases.Count
        if ($canMove) {
            if (-not $firstFailure) { $firstFailure = Get-Date }
            if (((Get-Date) - $firstFailure).TotalSeconds -ge $global:Nimbus.FailoverSeconds) {
                Switch-NimbusApiBase $err.Message
                $ex = New-Object System.Exception("API $Method $Path moved to the backup service")
                $ex.Data['Failover'] = $true
                throw $ex
            }
            Write-NimbusLog "API $Method $Path failed ($($err.Message)); retry $attempt" 'WARN'
            Start-Sleep -Seconds ([math]::Min(15, 5 * $attempt))
            continue
        }
        if ($transient -and -not $Quick -and $attempt -lt 4) {
            Write-NimbusLog "API $Method $Path failed ($($err.Message)); retry $attempt" 'WARN'
            Start-Sleep -Seconds (5 * $attempt)
            continue
        }
        if ($transient -and $patient) {
            if (-not $firstFailure) { $firstFailure = Get-Date; Add-NimbusSplashLine 'Waiting for the imaging service' }
            if (((Get-Date) - $firstFailure).TotalMinutes -lt $waitMinutes) {
                Write-NimbusLog "API $Method $Path failed ($($err.Message)); waiting for the service" 'WARN'
                Start-Sleep -Seconds 15
                continue
            }
        }
        $ex = New-Object System.Exception("API $Method $Path failed: $($err.Status) $($err.Code) $($err.Message)")
        $ex.Data['Status'] = $err.Status
        $ex.Data['Code'] = $err.Code
        $ex.Data['RetryAfter'] = $err.RetryAfter
        $ex.Data['Message'] = $err.Message
        $ex.Data['Error'] = $err.Error
        throw $ex
    }
}

function global:Invoke-NimbusJobApi([string] $Method, [string] $Path, $Body, [switch] $Quick) {
    Invoke-NimbusApi $Method ("job/{0}/{1}" -f $global:Nimbus.JobId, $Path.TrimStart('/')) $Body $global:Nimbus.JobToken -Quick:$Quick
}

function global:Send-NimbusEvent([string] $Phase, $Step, [string] $Status, $Percent, [string] $Message, $Data) {
    Confirm-NimbusSplash
    $global:Nimbus.Seq++
    # Under the service's 131,072 characters (413): a long message is cut, data over EventDataLimit (120,000) dropped.
    if ($Message -and $Message.Length -gt 2000) { $Message = $Message.Substring(0, 2000) + ' (cut)' }
    $maxData = [int]$global:Nimbus.EventDataLimit; if ($maxData -le 0) { $maxData = 120000 }
    if ($Data -and ($Data | ConvertTo-Json -Depth 10 -Compress).Length -gt $maxData) { $Data = @{ dropped = 'too large' } }
    $body = @{
        seq = $global:Nimbus.Seq; time = (Get-Date).ToUniversalTime().ToString('o'); phase = $Phase
        step = $Step; status = $Status; percent = $Percent; message = $Message
        data = $(if ($Data) { $Data } else { @{} })
    }
    $global:Nimbus.Outbox.Add($body)
    Send-NimbusBootOutbox
}

function global:Send-NimbusBootOutbox {
    # Oldest first, so the job's history has no gaps and stays in order. While events are already
    # waiting (the service is down), one quick try each: an outage never slows the job down. An
    # event the service refuses (4xx) is dropped; it would never go through.
    # Always one quick try: the outbox is the retry, so an outage never holds up the job.
    $quick = $true
    while ($global:Nimbus.Outbox.Count) {
        $ev = $global:Nimbus.Outbox[0]
        try {
            $r = Invoke-NimbusJobApi 'POST' 'event' $ev -Quick:$quick
            if ($r.control) { $global:Nimbus.Control = $r.control }
            $global:Nimbus.Outbox.RemoveAt(0)
        }
        catch {
            $status = $_.Exception.Data['Status']
            if ($null -ne $status -and [int]$status -ge 400 -and [int]$status -lt 500 -and [int]$status -ne 429) {
                Write-NimbusLog "Event $($ev.seq) refused ($status); dropped" 'WARN'
                $global:Nimbus.Outbox.RemoveAt(0)
                continue
            }
            Write-NimbusLog "Event $($ev.seq) kept to send later, $($global:Nimbus.Outbox.Count) waiting: $($_.Exception.Message)" 'WARN'
            break
        }
    }
    Save-NimbusOutboxFile
}

function Wait-NimbusOutbox([int] $Minutes = 30) {
    # Before a job ends in the boot image: events still waiting have nowhere else to go (once first
    # boot is staged they go along in the outbox file instead).
    if (-not $global:Nimbus.Outbox.Count -or $global:Nimbus.OutboxFile) { return }
    Add-NimbusSplashLine 'Waiting to report to the imaging service'
    $until = (Get-Date).AddMinutes($Minutes)
    while ($global:Nimbus.Outbox.Count -and (Get-Date) -lt $until) {
        Start-Sleep -Seconds 10
        Send-NimbusBootOutbox
    }
    if ($global:Nimbus.Outbox.Count) { Write-NimbusLog "$($global:Nimbus.Outbox.Count) event(s) could not be reported" 'WARN' }
}

function global:Save-NimbusOutboxFile {
    $f = $global:Nimbus.OutboxFile
    if (-not $f) { return }
    try {
        if ($global:Nimbus.Outbox.Count) {
            [IO.File]::WriteAllText($f, (ConvertTo-Json -InputObject ([object[]] $global:Nimbus.Outbox.ToArray()) -Depth 10 -Compress), (New-Object Text.UTF8Encoding $false))
        }
        else { Remove-Item $f -Force -ErrorAction SilentlyContinue }
    }
    catch { Write-NimbusLog "Could not keep the waiting events: $($_.Exception.Message)" 'WARN' }
}
#endregion

#region Trust (lab builds only)
function Initialize-LabTrust {
    $certFile = $global:Nimbus.Config.trustCert
    if (-not $certFile) { return }
    $path = Join-Path (Split-Path $ConfigPath) $certFile
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $path
    if ($IsWinPE) {
        # The boot image's own store only; it lives in RAM and is gone at restart.
        $store = New-Object System.Security.Cryptography.X509Certificates.X509Store 'Root', 'LocalMachine'
        $store.Open('ReadWrite'); $store.Add($cert); $store.Close()
        Write-NimbusLog "Trusted lab certificate $($cert.Thumbprint) in the boot image store"
    }
    else {
        # Simulation on a real machine: pin the lab certificate for this process only.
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
        Write-NimbusLog "Pinned lab certificate $($cert.Thumbprint) for this process"
    }
}
#endregion

#region Steps
function Repair-NimbusClock {
    # A dead clock battery can put the clock years back, and then every HTTPS certificate looks
    # not yet valid. A clock before this boot image was built is certainly wrong: take the time
    # from Microsoft's connectivity check (plain HTTP, its Date header), and only a time between
    # the build and two years after it, so a spoofed answer cannot move the clock far.
    $buildFile = Join-Path $ImageRoot 'build.json'
    if (-not (Test-Path $buildFile)) { return }
    $built = ([datetime]([IO.File]::ReadAllText($buildFile).TrimStart([char]0xFEFF) | ConvertFrom-Json).built).ToUniversalTime()
    $now = (Get-Date).ToUniversalTime()
    if ($now -ge $built) { return }
    Write-NimbusLog "The clock says $($now.ToString('u')), before this boot image was built ($($built.ToString('u'))): fixing it" 'WARN'
    try {
        $req = [Net.HttpWebRequest]::Create('http://www.msftconnecttest.com/connecttest.txt')
        $req.Method = 'HEAD'; $req.Timeout = 15000
        $resp = $req.GetResponse()
        try { $date = [datetime]::Parse($resp.Headers['Date'], [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal) }
        finally { $resp.Dispose() }
    }
    catch { Write-NimbusLog "Could not get the time: $($_.Exception.Message)" 'WARN'; return }
    if ($date -lt $built -or $date -gt $built.AddYears(2)) { Write-NimbusLog "Refusing the time $($date.ToString('u')): outside the build date and two years after" 'WARN'; return }
    Set-Date -Date $date.ToLocalTime() | Out-Null
    Write-NimbusLog "Clock set to $($date.ToString('u')) from Microsoft's connectivity check" 'OK'
    Add-NimbusSplashLine 'Fixed the device clock'
}

function Wait-Network([int] $TimeoutSeconds = 180) {
    $deadline = (Get-Date).AddSeconds([math]::Max($TimeoutSeconds, $global:Nimbus.FailoverSeconds + 60))
    $netUp = $null; $nextDrivers = Get-Date
    while ((Get-Date) -lt $deadline) {
        $api = [Uri] (Get-NimbusApiBase)
        $ips = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = TRUE' -ErrorAction SilentlyContinue |
            ForEach-Object { $_.IPAddress } | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' -and $_ -notlike '169.254.*' })
        # No address yet: a network adapter that came up after the first driver look (a dock) gets its driver now, every 10 s.
        if (-not $ips.Count -and (Get-Date) -ge $nextDrivers) {
            $nextDrivers = (Get-Date).AddSeconds(10)
            try { [void](Add-NimbusWinPEDrivers -Quiet) } catch { Write-NimbusLog "Loading drivers failed: $($_.Exception.Message)" 'WARN' }
        }
        if ($ips.Count) {
            if (-not $netUp) { $netUp = Get-Date }
            $tcp = New-Object System.Net.Sockets.TcpClient
            try {
                $task = $tcp.ConnectAsync($api.Host, $api.Port)
                if ($task.Wait(5000) -and $tcp.Connected) {
                    Write-NimbusLog "Network up ($($ips -join ', ')); $($api.Host):$($api.Port) reachable" 'OK'
                    return
                }
            }
            catch { }
            finally { $tcp.Dispose() }
            # The network is up but this service is not: after the failover time, try the next one.
            if (($global:Nimbus.ApiIndex + 1) -lt $global:Nimbus.ApiBases.Count -and ((Get-Date) - $netUp).TotalSeconds -ge $global:Nimbus.FailoverSeconds) {
                Switch-NimbusApiBase 'no network path'
                $netUp = Get-Date
                $deadline = (Get-Date).AddSeconds([math]::Max($TimeoutSeconds, $global:Nimbus.FailoverSeconds + 60))
                continue
            }
        }
        Start-Sleep -Seconds 3
    }
    $api = [Uri] (Get-NimbusApiBase)
    # Say which it is: the screen tells the person in front of the device what to do.
    if (-not @(Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter = TRUE' -ErrorAction SilentlyContinue).Count) {
        throw 'No network adapter found'
    }
    if (-not $netUp) { throw 'No network address' }
    throw "No network path to $($api.Host):$($api.Port)"
}

#region Drivers the boot image lacks
function global:Select-NimbusDriverInfs([string[]] $DeviceIds, [string[]] $InfPaths) {
    # The driver files (.inf) that name one of these hardware IDs. Only specific IDs count (a
    # vendor and a device or product), never a bare class that many drivers would claim.
    $ids = @($DeviceIds | Where-Object { $_ -match '(DEV|PID|PROD)_' } | ForEach-Object { $_.ToUpperInvariant() } | Sort-Object -Unique)
    if (-not $ids.Count) { return @() }
    @(foreach ($inf in $InfPaths) {
        $text = [IO.File]::ReadAllText($inf).ToUpperInvariant()
        foreach ($id in $ids) { if ($text.Contains($id)) { $inf; break } }
    })
}

function Add-NimbusWinPEDrivers {
    # Network and storage drivers WinPE lacks (Intel Ethernet, Intel VMD, the OEM WinPE packs) are
    # in X:\Nimbus\Drivers (Build-NimbusBootImage -WinPEDriversFile). Load only what a device
    # without a driver (code 28) needs: before the network is needed, long before the disk is.
    # Again while the network is awaited (-Quiet, Wait-Network): a dock's network adapter can come up seconds after WinPE starts
    # (Nick, 2026-11-09: a ThinkPad USB-C Dock Gen 2 on a ThinkCentre, link light on, no network until the cable went into the
    # device itself), after the first look. Each driver file is loaded once. Returns how many were loaded now.
    param([switch] $Quiet)
    $root = Join-Path $ImageRoot 'Drivers'
    if (-not $IsWinPE -or -not (Test-Path $root)) { return 0 }
    if (-not $script:NimbusDriversTried) { $script:NimbusDriversTried = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase) }
    $missing = @(Get-CimInstance Win32_PnPEntity -Filter 'ConfigManagerErrorCode = 28' -ErrorAction SilentlyContinue)
    if (-not $missing.Count) { if (-not $Quiet) { Write-NimbusLog 'Every device has a driver' }; return 0 }
    $ids = @($missing | ForEach-Object { @($_.HardwareID) + @($_.CompatibleID) } | Where-Object { $_ })
    # The driver files are read only when the devices without a driver changed since the last look (a new one came up).
    $seen = (@($missing | ForEach-Object { [string]$_.PNPDeviceID }) | Sort-Object) -join '|'
    if ($Quiet -and $seen -eq $script:NimbusDriversSeen) { return 0 }
    $script:NimbusDriversSeen = $seen
    if (-not $script:NimbusDriverInfs) { $script:NimbusDriverInfs = @(Get-ChildItem $root -Recurse -Filter '*.inf' | ForEach-Object { $_.FullName }) }
    $infs = @(Select-NimbusDriverInfs $ids $script:NimbusDriverInfs | Where-Object { -not $script:NimbusDriversTried.Contains($_) })
    if ($Quiet -and -not $infs.Count) { return 0 }
    Write-NimbusLog "$($missing.Count) device(s) without a driver ($(($missing | ForEach-Object { $_.Name }) -join '; ')); $($infs.Count) matching driver file(s)$(if ($Quiet) { ' (a device that came up later)' })"
    foreach ($inf in $infs) {
        [void]$script:NimbusDriversTried.Add($inf)
        $out = @(& drvload.exe $inf 2>&1 | ForEach-Object { "$_" })
        Write-NimbusLog "drvload $(Split-Path $inf -Leaf): exit $LASTEXITCODE $(($out | Where-Object { $_ } | Select-Object -Last 1))"
    }
    if ($infs.Count) { Add-NimbusSplashLine $(if ($Quiet) { 'Loaded the driver for a network adapter that came up later (a dock?)' } else { 'Loaded the drivers this device needs' }) }
    return $infs.Count
}

function Get-NimbusNetworkTrouble {
    # For the screen when there is no network: the network devices Windows sees without a working driver, with a hardware ID, so a
    # photo of the screen says which driver is missing (Nick, 2026-11-09: "make sure its fixed").
    $bad = @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object {
            [int]$_.ConfigManagerErrorCode -ne 0 -and ([string]$_.PNPClass -eq 'Net' -or [string]$_.Name -match 'Ethernet|Network|LAN|GbE|NIC|Dock') })
    if (-not $bad.Count) { return '' }
    return 'Seen without a working driver: ' + ((@($bad | Select-Object -First 2 | ForEach-Object { "$($_.Name) ($(@($_.HardwareID)[0]), code $($_.ConfigManagerErrorCode))" })) -join '; ') + '.'
}
#endregion

#region A job already on this device
function Find-NimbusLocalJob {
    # The job this device was imaging, on its own disk (ProgramData\Nimbus\job.json): written when
    # the disk is partitioned (stage winpe) and replaced when first boot is staged (stage firstboot).
    # Volumes come from Windows itself, not PowerShell's drive list: that list is made when
    # PowerShell starts, early in WinPE, before the disk's volumes are mounted; and a volume may
    # have no letter at all (then its \?\Volume{...}\ path is used).
    $seen = @()
    foreach ($v in @(Get-CimInstance Win32_Volume -Filter "FileSystem = 'NTFS'" -ErrorAction SilentlyContinue)) {
        $root = if ($v.DriveLetter) { $v.DriveLetter + '\' } else { [string]$v.DeviceID }
        if (-not $root -or $root -like 'X:*') { continue }
        $seen += $root
        $f = $root + 'ProgramData\Nimbus\job.json'
        if (-not [IO.File]::Exists($f)) { continue }
        try {
            $j = [IO.File]::ReadAllText($f).TrimStart([char]0xFEFF) | ConvertFrom-Json
            if ($j.jobId -and $j.jobToken -and $j.apiBase) {
                $j | Add-Member -NotePropertyName Path -NotePropertyValue $f -Force
                Write-NimbusSerial "NIMBUS LOCAL-JOB $($j.jobId) $($j.stage)"
                return $j
            }
        }
        catch { Write-NimbusLog "Unreadable job record ${f}: $($_.Exception.Message)" 'WARN' }
    }
    Write-NimbusLog "No job on this device's disks (looked in: $($seen -join ', '))"
    Write-NimbusSerial "NIMBUS LOCAL-JOB none ($($seen.Count) volume(s))"
    return $null
}

function Set-NimbusBootToWindows {
    # One-time boot (UEFI BootNext) into the Windows Boot Manager that bcdboot put on the disk, so a
    # USB stick or ISO left in does not start the boot image again.
    if ($Simulate) { Write-NimbusLog 'Simulation: would set the next boot to Windows'; return $true }
    # Also first in the lasting boot order, as Windows' own setup leaves it: otherwise every restart
    # Windows setup makes on its own goes through the boot media again (USB first in the order).
    $order = @(& bcdedit.exe /set '{fwbootmgr}' displayorder '{bootmgr}' /addfirst 2>&1 | ForEach-Object { "$_" })
    if ($LASTEXITCODE -ne 0) { Write-NimbusLog "Could not put Windows first in the boot order: $($order -join ' ')" 'WARN' }
    $out = @(& bcdedit.exe /set '{fwbootmgr}' bootsequence '{bootmgr}' 2>&1 | ForEach-Object { "$_" })
    if ($LASTEXITCODE -ne 0) { Write-NimbusLog "Could not set the next boot to Windows: $($out -join ' ')" 'WARN'; return $false }
    Write-NimbusLog 'Next boot: Windows Boot Manager on the disk (one time)' 'OK'
    # What the firmware holds now, in the log (0.9.20): a device that comes back here anyway shows whether the one-time start took.
    try { Write-NimbusLog ("Firmware boot manager now: " + ((@(& bcdedit.exe /enum '{fwbootmgr}' 2>&1 | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) -join ' | '))) } catch { }
    return $true
}

function Restore-NimbusAzureBootScript {
    # The Nimbus Azure Boot entry's usual script back in place (the test kept it as autoexec.ipxe.normal next to its own), so every later
    # reimage loads as always. In the boot image only (devices isolate on Defender alerts: no boot change from Windows).
    foreach ($p in @(Get-Partition -ErrorAction SilentlyContinue | Where-Object { [string]$_.GptType -eq '{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}' })) {
        $added = $null
        try {
            $root = @($p.AccessPaths | Where-Object { $_ -match '^[A-Z]:\\$' })[0]
            if (-not $root) {
                $p | Add-PartitionAccessPath -AssignDriveLetter -ErrorAction Stop
                $root = @((Get-Partition -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber).AccessPaths | Where-Object { $_ -match '^[A-Z]:\\$' })[0]
                $added = $root
            }
            if (-not $root) { continue }
            $dir = Join-Path $root 'EFI\Nimbus'; $normal = Join-Path $dir 'autoexec.ipxe.normal'
            if ([IO.File]::Exists($normal)) {
                Copy-Item -LiteralPath $normal -Destination (Join-Path $dir 'autoexec.ipxe') -Force
                Remove-Item -LiteralPath $normal -Force
                Write-NimbusLog "Azure Boot: the usual loader script is back (disk $($p.DiskNumber))" 'OK'
            }
        }
        catch { Write-NimbusLog "Azure Boot: could not put the usual loader script back (disk $($p.DiskNumber)): $($_.Exception.Message)" 'WARN' }
        finally { if ($added) { try { Remove-PartitionAccessPath -DiskNumber $p.DiskNumber -PartitionNumber $p.PartitionNumber -AccessPath $added -ErrorAction Stop } catch { } } }
    }
}

function Complete-NimbusAzureBootTest($Local) {
    <# Whether this start is the Azure Boot test (the engine's Start-NimbusAzureBootTest: a model's first image restarts once through its
       own Nimbus Azure Boot entry), from the marker next to the job record. If so: tells ServiceNow (POST boot/azure-test/{nonce}/done, no
       sign-in, with the model, firmware, network chip, boot signing and seconds since the restart), puts the entry's usual script back,
       and marks the marker done for first boot (it then sends back). Returns @{ message; told }, or $null when this start is no test. #>
    $file = Join-Path (Split-Path ([string]$Local.Path)) 'azure-boot-test.json'
    if (-not [IO.File]::Exists($file)) { return $null }
    $m = $null
    try { $m = [IO.File]::ReadAllText($file).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { return $null }
    if (-not $m.nonce -or $m.done) { return $null }
    $seconds = $null
    try { $seconds = [int][math]::Max(0, ((Get-Date).ToUniversalTime() - ([datetime]$m.started).ToUniversalTime()).TotalSeconds) } catch { }
    $build = $null
    try { $build = [IO.File]::ReadAllText((Join-Path $ImageRoot 'build.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { }
    $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
    $bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue
    # WMI, as WinPE has no NetAdapter module (IMG0001339).
    $nic = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { $_.PhysicalAdapter } | Select-Object -First 1)
    $body = @{ model = ("$($cs.Manufacturer) $($cs.Model)").Trim(); firmware = [string]$bios.SMBIOSBIOSVersion
        nic = $(if ($nic.Count) { [string]$nic[0].Name } else { '' }); bootSigning = $(if ($build) { [string]$build.bootSigning } else { '' }); seconds = $seconds }
    $told = $false
    try { $null = Invoke-NimbusApi 'POST' "boot/azure-test/$($m.nonce)/done" $body $null; $told = $true; Write-NimbusLog "Azure Boot test: ServiceNow has done ($seconds s)" 'OK' }
    catch { Write-NimbusLog "Azure Boot test: ServiceNow did not take done: $($_.Exception.Message)" 'WARN' }
    Restore-NimbusAzureBootScript
    $m | Add-Member -NotePropertyName done -NotePropertyValue (Get-Date).ToUniversalTime().ToString('o') -Force
    $m | Add-Member -NotePropertyName told -NotePropertyValue $told -Force
    try { [IO.File]::WriteAllText($file, ($m | ConvertTo-Json -Compress)) } catch { Write-NimbusLog "Azure Boot test: the marker was not updated: $($_.Exception.Message)" 'WARN' }
    return @{ message = "Azure Boot test: this model loaded the Nimbus boot image from Azure$(if ($null -ne $seconds) { " in $seconds s" }); restarting into Windows"; told = $told }
}

#region What Windows did (0.9.20): a device that goes quiet after the restart into Windows leaves its story on the disk
function global:Protect-NimbusBootLogText([string] $Text) {
    <# Secret-shaped text out of a log before it leaves the device (the engine's uploads do the same): BitLocker recovery passwords,
       an unattend's domain join data, bearer tokens, SAS signatures, and any long unbroken run of base64 or hex. #>
    if (-not $Text) { return $Text }
    $t = [regex]::Replace($Text, '\b\d{6}(-\d{6}){7}\b', '[BitLocker recovery key]')
    $t = [regex]::Replace($t, '(?is)(<AccountData>).*?(</AccountData>)', '$1[cut]$2')
    $t = [regex]::Replace($t, '(?i)(bearer\s+)[^\s"'']{16,}', '$1[cut]')
    $t = [regex]::Replace($t, '(?i)([?&]sig=)[^&\s"'']+', '$1[cut]')
    return [regex]::Replace($t, '[A-Za-z0-9+/=_-]{100,}', '[cut]')
}

function global:Get-NimbusLocalRoot($Local) {
    # The Windows volume's root from the job record's path (<root>ProgramData\Nimbus\job.json; the root may be \\?\Volume{...}\).
    $p = [string]$Local.Path
    $tail = 'ProgramData\Nimbus\job.json'
    if ($p.EndsWith($tail, [StringComparison]::OrdinalIgnoreCase)) { return $p.Substring(0, $p.Length - $tail.Length) }
    return (Split-Path (Split-Path (Split-Path $p))).TrimEnd('\') + '\'
}

function global:Get-NimbusWindowsTrace {
    <# What Windows did on this disk since first boot was staged (IMG0001365, 2026-11-19: a Dell Pro 5 14 restarted into Windows,
       came back to the USB stick 8 minutes later and was never heard from again, and nobody could see its screen). Read in the boot
       image, from the disk: Windows' own setup logs (Panther, UnattendGC), the domain join log, the end of the driver log, Startup
       Repair's log, crash dumps (listed, never copied), the newest System, Application and Setup events, Windows' setup state (the
       SYSTEM hive's Setup key), Nimbus' own logs from Windows, and the firmware's boot entries. Each goes to -OutDir as a text file with
       secret-shaped text cut out. Returns @{ ran; lastWrite; files; errors; setup; dumps; blueScreen; startupRepair; summary }.
       -Since: when first boot was staged (the job record's stagedAt). -NoRegistry and -NoFirmware are for tests. #>
    param([Parameter(Mandatory)] [string] $Root, [Parameter(Mandatory)] [string] $OutDir, [datetime] $Since = [datetime]::MinValue,
          [switch] $NoRegistry, [switch] $NoFirmware)
    $r = $Root.TrimEnd('\') + '\'
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
    $out = @{ ran = $false; lastWrite = $null; files = @(); errors = @(); setup = [ordered]@{}; dumps = @(); blueScreen = ''; startupRepair = $false; summary = '' }
    $tail = { param([string] $Path, [int] $Lines)
        $all = [IO.File]::ReadAllLines($Path)
        if ($all.Length -gt $Lines) { $all = $all[($all.Length - $Lines)..($all.Length - 1)] }
        $all }
    $save = { param([string] $Name, $Lines)
        $f = Join-Path $OutDir $Name
        [IO.File]::WriteAllText($f, (Protect-NimbusBootLogText (@($Lines) -join "`r`n")), (New-Object Text.UTF8Encoding($false)))
        $out.files += $f }
    $nimbusLogs = @()
    try { $nimbusLogs = @([IO.Directory]::GetFiles($r + 'ProgramData\Nimbus\Logs', '*.log') | Sort-Object { [IO.File]::GetLastWriteTimeUtc($_) } | Select-Object -Last 12) } catch { }
    # When Windows last wrote on this disk: its setup logs, its event logs, Nimbus' logs from Windows.
    $marks = @('Windows\Panther\setupact.log', 'Windows\Panther\UnattendGC\setupact.log', 'Windows\System32\winevt\Logs\System.evtx', 'Windows\System32\winevt\Logs\Setup.evtx')
    foreach ($p in @($marks | ForEach-Object { $r + $_ }) + $nimbusLogs) {
        if (-not [IO.File]::Exists($p)) { continue }
        $t = [IO.File]::GetLastWriteTimeUtc($p)
        if ($null -eq $out.lastWrite -or $t -gt $out.lastWrite) { $out.lastWrite = $t }
    }
    $sinceUtc = if ($Since -eq [datetime]::MinValue) { $Since } else { $Since.ToUniversalTime() }
    $out.ran = [bool]($null -ne $out.lastWrite -and $out.lastWrite -gt $sinceUtc)
    $logs = @(
        @('Windows\Panther\setupact.log', 'windows-setup-setupact.log', 3000),
        @('Windows\Panther\setuperr.log', 'windows-setup-setuperr.log', 1000),
        @('Windows\Panther\UnattendGC\setupact.log', 'windows-setup-unattendgc-setupact.log', 2000),
        @('Windows\Panther\UnattendGC\setuperr.log', 'windows-setup-unattendgc-setuperr.log', 1000),
        @('Windows\debug\NetSetup.LOG', 'windows-domain-join-netsetup.log', 1000),
        @('Windows\INF\setupapi.dev.log', 'windows-drivers-setupapi-dev.log', 3000),
        @('Windows\System32\LogFiles\Srt\SrtTrail.txt', 'windows-startup-repair-srttrail.log', 1000))
    foreach ($l in $logs) {
        $p = $r + $l[0]
        if (-not [IO.File]::Exists($p)) { continue }
        try { & $save $l[1] (& $tail $p $l[2]) } catch { Write-NimbusLog "Windows trace: $($l[0]) not read: $($_.Exception.Message)" 'WARN' }
    }
    $out.startupRepair = [IO.File]::Exists($r + 'Windows\System32\LogFiles\Srt\SrtTrail.txt')
    foreach ($p in $nimbusLogs) { try { & $save ('windows-nimbus-' + [IO.Path]::GetFileName($p)) (& $tail $p 4000) } catch { } }
    # The last lines of Windows' setup errors, for the event itself.
    foreach ($e in @('Windows\Panther\setuperr.log', 'Windows\Panther\UnattendGC\setuperr.log')) {
        $p = $r + $e
        if (-not [IO.File]::Exists($p)) { continue }
        try {
            $out.errors += @(& $tail $p 5 | Where-Object { ([string]$_).Trim() } | ForEach-Object {
                $s = Protect-NimbusBootLogText ([string]$_).Trim(); if ($s.Length -gt 220) { $s.Substring(0, 220) } else { $s } })
        } catch { }
    }
    # Crash dumps: listed only (they hold memory).
    $dumpFiles = @(); try { $dumpFiles = @([IO.Directory]::GetFiles($r + 'Windows\Minidump', '*.dmp')) } catch { }
    foreach ($d in @($dumpFiles) + @($r + 'Windows\MEMORY.DMP')) {
        if (-not [IO.File]::Exists($d)) { continue }
        $out.dumps += ('{0} ({1:N0} KB, {2} UTC)' -f [IO.Path]::GetFileName($d), ((New-Object IO.FileInfo $d).Length / 1KB), [IO.File]::GetLastWriteTimeUtc($d).ToString('yyyy-MM-dd HH:mm'))
    }
    # The newest events of Windows' own logs, read offline (newest first).
    $wev = Join-Path $env:SystemRoot 'System32\wevtutil.exe'
    foreach ($ev in @(@('System', 300), @('Application', 120), @('Setup', 100))) {
        $p = $r + "Windows\System32\winevt\Logs\$($ev[0]).evtx"
        if (-not [IO.File]::Exists($p) -or -not [IO.File]::Exists($wev)) { continue }
        try {
            $txt = @(& $wev qe $p '/lf:true' '/rd:true' "/c:$($ev[1])" '/f:text' 2>&1 | ForEach-Object { "$_" })
            & $save ("windows-events-$($ev[0].ToLowerInvariant()).log") $txt
            if ($ev[0] -eq 'System' -and $out.ran) {
                $bc = @($txt | Where-Object { $_ -match '(?i)rebooted from a bugcheck|bug ?check was' }) | Select-Object -First 1
                if ($bc) { $out.blueScreen = (Protect-NimbusBootLogText ([string]$bc).Trim()) }
            }
        }
        catch { Write-NimbusLog "Windows trace: $($ev[0]) events not read: $($_.Exception.Message)" 'WARN' }
    }
    # Where Windows' own setup stands (HKLM\SYSTEM\Setup of the Windows on the disk).
    if (-not $NoRegistry -and [IO.File]::Exists($r + 'Windows\System32\config\SYSTEM')) {
        $hive = 'HKLM\NimbusTraceSystem'
        try {
            $null = & reg.exe load $hive ($r + 'Windows\System32\config\SYSTEM') 2>&1
            if ($LASTEXITCODE -eq 0) {
                $got = ConvertFrom-NimbusRegQuery @(& reg.exe query "$hive\Setup" 2>&1 | ForEach-Object { "$_" }) @('SystemSetupInProgress', 'SetupType', 'OOBEInProgress', 'SetupPhase', 'RestartSetup', 'SetupShutdownRequired', 'CmdLine')
                foreach ($k in $got.Keys) { $out.setup[$k] = $got[$k] }
                # Whether setup's own part finished (3) or was cut off while it ran (1): Test-NimbusWindowsSetupBroken.
                $child = ConvertFrom-NimbusRegQuery @(& reg.exe query "$hive\Setup\Status\ChildCompletion" 2>&1 | ForEach-Object { "$_" }) @('setup.exe')
                if ($child.Contains('setup.exe')) { $out.setup['ChildSetup'] = $child['setup.exe'] }
            }
        }
        catch { Write-NimbusLog "Windows trace: setup state not read: $($_.Exception.Message)" 'WARN' }
        finally { [gc]::Collect(); $null = & reg.exe unload $hive 2>&1 }
    }
    if (-not $NoFirmware) {
        try { & $save 'boot-firmware-entries.log' @(& bcdedit.exe /enum firmware 2>&1 | ForEach-Object { "$_" }) } catch { }
    }
    $parts = @()
    $parts += $(if ($out.ran) { "Windows ran on the disk after first boot was staged (last write $($out.lastWrite.ToString('HH:mm')) UTC)" } else { 'Windows had not run on the disk since first boot was staged' })
    $state = @(@('SetupPhase', 'SetupType', 'SystemSetupInProgress', 'OOBEInProgress', 'ChildSetup') | Where-Object { $out.setup.Contains($_) } | ForEach-Object { "$_ $($out.setup[$_])" })
    if ($state.Count) { $parts += "its setup: $($state -join ', ')" }
    if ($out.errors.Count) { $parts += "last setup error: $($out.errors[-1])" }
    if ($out.blueScreen) { $parts += "a blue screen: $($out.blueScreen)" }
    if ($out.dumps.Count) { $parts += "crash dumps: $($out.dumps -join ', ')" }
    if ($out.startupRepair) { $parts += 'Startup Repair ran' }
    $out.summary = $parts -join '; '
    return $out
}

function global:ConvertFrom-NimbusRegQuery([string[]] $Lines, [string[]] $Names) {
    # reg.exe query's value lines ("    SetupPhase    REG_DWORD    0x4") as name = value, for the names asked for only.
    $h = [ordered]@{}
    foreach ($line in @($Lines)) { if ([string]$line -match '^\s+(\S+)\s+REG_\w+\s*(.*)$' -and @($Names) -contains $Matches[1]) { $h[$Matches[1]] = $Matches[2].Trim() } }
    return $h
}

function global:Test-NimbusWindowsSetupBroken($Trace) {
    <# Whether Windows' own setup on the disk was cut off and can never finish. Lab, 2026-11-19, reproducing IMG0001365 (a reset 2 minutes
       into Windows' setup, the stick still in): HKLM\SYSTEM\Setup had SetupPhase 4, SystemSetupInProgress 1, OOBEInProgress 1 and
       Setup\Status\ChildCompletion setup.exe 1 (cut off while it ran; 3 when it finished), and every start after that stopped on "The
       computer restarted unexpectedly or encountered an unexpected error. Windows installation cannot proceed" with setuperr "[windeploy.exe]
       Setup.exe failed, returning exit code [0x1f]" / "Failure occured during online installation ... 0x8007001F". Only when Windows ran
       since first boot was staged. Returns @{ broken; why }. #>
    if (-not $Trace -or -not $Trace.ran) { return @{ broken = $false; why = '' } }
    $s = $Trace.setup
    if ((@($Trace.errors) -join ' ') -match 'Failure occured during online installation|Setup\.exe failed, returning exit code|installation cannot proceed') {
        return @{ broken = $true; why = 'Windows setup already failed on this disk ("Windows installation cannot proceed")' }
    }
    if ($s -and [string]$s['SystemSetupInProgress'] -eq '0x1' -and [string]$s['ChildSetup'] -eq '0x1') {
        return @{ broken = $true; why = "Windows' own setup was cut off part way (setup phase $($s['SetupPhase'])) and cannot finish" }
    }
    return @{ broken = $false; why = '' }
}

function global:Add-NimbusBootReturn($Local) {
    <# One more return to the boot image after first boot was staged, counted in boot-returns.json beside the job record. Returns
       @{ count; previousWindowsWrite; file } (previousWindowsWrite: when Windows last wrote on the disk at the last return, or $null). #>
    $file = Join-Path (Split-Path ([string]$Local.Path)) 'boot-returns.json'
    $state = $null
    try { if ([IO.File]::Exists($file)) { $state = [IO.File]::ReadAllText($file).TrimStart([char]0xFEFF) | ConvertFrom-Json } } catch { }
    $prev = $null
    try { if ($state -and $state.windowsWrite) { $prev = [datetime]::Parse([string]$state.windowsWrite, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() } } catch { }
    return @{ count = 1 + $(if ($state) { [int]$state.count } else { 0 }); previousWindowsWrite = $prev; file = $file }
}

function global:Save-NimbusBootReturn($Return, $WindowsWrite) {
    $body = [ordered]@{ count = [int]$Return.count; at = (Get-Date).ToUniversalTime().ToString('o')
        windowsWrite = $(if ($WindowsWrite) { ([datetime]$WindowsWrite).ToUniversalTime().ToString('o') } else { $null }) }
    try { [IO.File]::WriteAllText([string]$Return.file, ($body | ConvertTo-Json -Compress)) } catch { Write-NimbusLog "Could not count this return: $($_.Exception.Message)" 'WARN' }
}

function global:Test-NimbusBootLoop {
    <# Whether this job's returns to the boot image are a loop only a person can end: from the second return on, Windows wrote nothing
       on the disk since the last return (the firmware keeps starting the USB stick or ISO instead of Windows, one-time start or not),
       or the job came back 6 times (Windows itself keeps failing and restarting). A return after Windows ran (its own restarts with a
       stick left in) is no loop. #>
    param([int] $Count, $WindowsWrite, $PreviousWindowsWrite)
    if ($Count -ge 6) { return $true }
    if ($Count -lt 2) { return $false }
    if ($null -eq $WindowsWrite) { return $true }
    return ($null -ne $PreviousWindowsWrite -and ([datetime]$WindowsWrite).ToUniversalTime() -le ([datetime]$PreviousWindowsWrite).ToUniversalTime())
}
#endregion

function Resume-NimbusLocalJob($Local) {
    # Carry on with the job found on the disk, with its own token and on its own service: never a
    # hello (a second hello for a running job stops it, contract draft 3). Returns 'resume' (run
    # the boot image phase again), 'windows' (restarting into Windows) or 'over'.
    $i = [array]::IndexOf(@($global:Nimbus.ApiBases), [string]$Local.apiBase)
    if ($i -lt 0) { $global:Nimbus.ApiBases = @([string]$Local.apiBase) + @($global:Nimbus.ApiBases); $i = 0 }
    $global:Nimbus.ApiIndex = $i
    $global:Nimbus.JobId = [string]$Local.jobId; $global:Nimbus.JobToken = [string]$Local.jobToken
    $planNow = $null
    try { $planNow = Invoke-NimbusJobApi 'GET' 'plan' $null }
    catch {
        if ($_.Exception.Data['Status'] -in 401, 404, 410) {
            # Over (Ready, cancelled, stopped): not this boot's business. Start like any device.
            Write-NimbusLog "The job on this disk ($($Local.jobId)) is over; starting fresh"
            try { Move-Item $Local.Path ($Local.Path + '.over') -Force } catch { }
            $global:Nimbus.JobId = $null; $global:Nimbus.JobToken = $null
            return 'over'
        }
        throw
    }
    # 0.9.20: the bootstrap of this job's engine takes over first when it is newer than this one. A job is resumed before any hello, and
    # hello is where a stick otherwise brings itself up to date, so a device back in the boot image ran the stick's own (older) bootstrap
    # (IMG0001365: no logs from Windows, no loop stop, no self-healing). The new one starts again from the top (Relaunched) and resumes.
    if ($planNow -and $planNow.engine) {
        try { Update-NimbusBootstrap @{ engine = $planNow.engine } } catch { Write-NimbusLog "The job's engine bootstrap did not take over: $($_.Exception.Message)" 'WARN' }
    }
    if ($Local.stage -eq 'firstboot') {
        Write-NimbusLog "Job $($Local.jobId) continues in Windows; restarting into it" 'OK'
        $ret = Add-NimbusBootReturn $Local
        # Between the boot image's last event and first boot's numbering (the staged seq is 1000 above it), each return to the boot image
        # numbered apart: ServiceNow keeps only the first event of a number, so IMG0001365's returns would all have been one.
        # (Below the setup beacon's numbers, staged seq - 300 and up: ten returns apart, two events each at most.)
        $global:Nimbus.Seq = [int]$Local.seq - 500 + [Math]::Min(20 * ($ret.count - 1), 180)
        # This start may be the Azure Boot test (a model's first image): then it is told apart, and ServiceNow hears done.
        $test = $null
        try { $test = Complete-NimbusAzureBootTest $Local } catch { Write-NimbusLog "Azure Boot test not completed: $($_.Exception.Message)" 'WARN' }
        if ($test) {
            Save-NimbusBootReturn $ret $null
            Send-NimbusEvent 'boot' $null 'info' $null $test.message @{ redirected = $true; azureBootTestWinPE = $true; azureBootTestDoneSent = [bool]$test.told }
            Set-NimbusSplash @{ state = 'progress'; title = 'Azure Boot works on this model'; detail = 'Nimbus loaded from Azure. This device restarts into Windows now and carries on by itself.'; creep = $null }
        }
        else {
            # What Windows did on the disk since the boot image handed it over, and its logs, up with the job's logs: the device may never
            # be seen again, and nobody may be there to look at its screen (Nick, 2026-11-19: "Thats why everything HAS to be logged").
            $since = [datetime]::MinValue
            try { if ($Local.stagedAt) { $since = [datetime]::Parse([string]$Local.stagedAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() } } catch { }
            $trace = $null
            try { $trace = Get-NimbusWindowsTrace -Root (Get-NimbusLocalRoot $Local) -OutDir (Join-Path (Split-Path $global:Nimbus.LogFile) 'windows-trace') -Since $since }
            catch { Write-NimbusLog "Windows' logs on the disk were not read: $($_.Exception.Message)" 'WARN' }
            $write = $(if ($trace) { $trace.lastWrite })
            Save-NimbusBootReturn $ret $write
            $loop = Test-NimbusBootLoop $ret.count $write $ret.previousWindowsWrite
            $times = $(if ($ret.count -gt 1) { " ($($ret.count) times for this job)" } else { '' })
            $what = $(if ($trace) { $trace.summary } else { "Windows' logs on the disk could not be read" })
            Write-NimbusLog "Back in the boot image$times. $what"
            $data = @{ redirected = $true; returns = $ret.count; windowsRan = [bool]($trace -and $trace.ran)
                windowsSetup = $(if ($trace) { $trace.setup } else { @{} }); setupErrors = @($(if ($trace) { $trace.errors }))
                crashDumps = @($(if ($trace) { $trace.dumps })); blueScreen = $(if ($trace) { [string]$trace.blueScreen } else { '' })
                startupRepair = [bool]($trace -and $trace.startupRepair); windowsLogs = @($(if ($trace) { $trace.files | ForEach-Object { Split-Path $_ -Leaf } })) }
            $broken = Test-NimbusWindowsSetupBroken $trace
            if ($broken.broken) {
                # Windows' own setup was cut off (lab 2026-11-19, IMG0001365 reproduced): every start of it stops on "Windows installation
                # cannot proceed", so sending the device back would leave it there for good. Self-healing: the boot image part runs again
                # (the whole image) in the same job, once by itself; a second time waits for IT.
                $again = 0; try { $again = [int]$Local.reimaged } catch { }
                $data.setupBroken = $true; $data.reimagedBefore = $again
                Send-NimbusEvent 'boot' $null 'info' $null ("The boot image started again$times (USB or ISO left in); $what. $($broken.why), so it would stop on " +
                    "`"Windows installation cannot proceed`"$(if ($again -lt 1) { '. Imaging this device again from the start' })") $data
                [void](Send-NimbusLogs -Extra @($(if ($trace) { $trace.files })))
                if ($again -ge 1) {
                    $reason = "Windows' own setup broke again after this device was imaged again ($($broken.why)). Retry images it again from the start; Windows' logs went up with the job's logs"
                    Send-NimbusEvent 'boot' $null 'failed' $null $reason @{ setupBroken = $true; reimagedBefore = $again }
                    $decision = Wait-ForIT $reason 'Imaging this device again'
                    Write-NimbusLog "Broken Windows setup: IT answered $decision"
                    if ($decision -in 'abort', 'cancelled') { Stop-NimbusCancelledJob $decision }
                }
                $script:reimaged = $again + 1
                $Local.stage = 'winpe'
            }
        }
        if ($Local.stage -eq 'firstboot' -and -not $test) {
            Send-NimbusEvent 'boot' $null 'info' $null "The boot image started again$times (USB or ISO left in); $what; restarting into Windows" $data
            # The one-time start first, so its result is in the log that goes up (the boot image's log lives in memory only).
            [void](Set-NimbusBootToWindows)
            [void](Send-NimbusLogs -Extra @($(if ($trace) { $trace.files })))
            if ($loop) {
                # A loop no restart ends: say so at once (not 30 minutes of lost contact), and wait for IT, who may also pull the stick.
                $why = $(if ($ret.count -ge 6) { "Windows came back to the boot image each time; its logs went up with the job's logs" }
                    else { 'Windows did not run in between: the firmware keeps starting the USB drive or ISO instead of Windows' })
                $reason = "This device started the boot image instead of Windows $($ret.count) times ($why). Remove the USB drive, then Retry"
                Send-NimbusEvent 'boot' $null 'failed' $null $reason @{ returns = $ret.count; bootLoop = $true; windowsRan = [bool]($trace -and $trace.ran) }
                $decision = Wait-ForIT $reason 'Restarting into Windows'
                Write-NimbusLog "Boot loop: IT answered $decision"
                if ($decision -in 'abort', 'cancelled') { Stop-NimbusCancelledJob $decision }
            }
            Set-NimbusSplash @{ state = 'progress'; title = 'Finishing setup in Windows'; detail = 'This device restarts into Windows now. You can remove the USB drive.'; creep = $null }
        }
        if ($Local.stage -eq 'firstboot') {
            [void](Set-NimbusBootToWindows)
            if ($Simulate) { exit 0 }
            Start-Sleep -Seconds 8
            if ($global:Nimbus.Serial) { $global:Nimbus.Serial.Close() }
            & wpeutil.exe reboot
            while ($true) { Start-Sleep -Seconds 3600 }
        }
    }
    # Power went during the boot image phase (or Windows' own setup broke, above): run it again for the same job.
    Write-NimbusLog "Job $($Local.jobId) was interrupted in the boot image; running that phase again" 'WARN'
    $global:Nimbus.Seq = [int]$Local.seq + 1000
    if ($script:reimaged) {
        Set-NimbusSplash @{ state = 'progress'; title = 'Imaging this device again'; detail = "Windows' own setup was interrupted and cannot finish, so Nimbus images this device again from the start. Nothing is needed from you."; creep = $null }
        Send-NimbusEvent 'boot' $null 'info' 0 "Imaging this device again from the start: Windows' own setup was interrupted and cannot finish" @{ resumed = $true; reimage = [int]$script:reimaged }
    }
    else { Send-NimbusEvent 'boot' $null 'info' 0 'The device restarted unexpectedly; running the boot image phase again' @{ resumed = $true } }
    return 'resume'
}
#endregion

function global:Test-NimbusJunkSerial([string] $Serial) {
    # Serials a replaced board or a white-box PC reports instead of a real one: never an identity.
    $s = ([string]$Serial).Trim()
    if ($s.Length -lt 4) { return $true }
    if ($s -match '^(.)\1+$') { return $true }                                   # 0000000, xxxxxxx
    if ($s -match '^(0123456789|1234567890|123456789|12345678)$') { return $true }
    $junk = 'to be filled by o\.?e\.?m\.?|default string|system serial number|chassis serial number|not specified|not applicable|^none$|^n/?a$|^invalid$|^unknown$|^empty$|^serial$|^sn12345|^o\.?e\.?m\.?$|base board serial'
    return [bool]($s -match $junk)
}

function Get-DeviceFacts {
    $cs = Get-CimInstance Win32_ComputerSystem
    $bios = Get-CimInstance Win32_BIOS
    $product = Get-CimInstance Win32_ComputerSystemProduct
    $enclosure = Get-CimInstance Win32_SystemEnclosure -ErrorAction SilentlyContinue | Select-Object -First 1
    $nics = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = TRUE' -ErrorAction SilentlyContinue)
    $macs = @($nics | ForEach-Object { $_.MACAddress -replace ':', '-' } | Where-Object { $_ })
    # The adapter with a default gateway is the one ServiceNow should use for the site lookup.
    $network = $null
    $primary = $nics | Where-Object { $_.DefaultIPGateway } | Select-Object -First 1
    if ($primary) {
        for ($i = 0; $i -lt @($primary.IPAddress).Count; $i++) {
            $ip = @($primary.IPAddress)[$i]
            if ($ip -match '^\d+\.\d+\.\d+\.\d+$' -and $ip -notlike '169.254.*') {
                $mask = @($primary.IPSubnet)[$i]
                $bits = (($mask -split '\.') | ForEach-Object { [Convert]::ToString([int]$_, 2) }) -join ''
                $network = [ordered]@{ ip = $ip; prefixLength = ($bits.ToCharArray() | Where-Object { $_ -eq '1' }).Count
                    gateway = @($primary.DefaultIPGateway | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' })[0] }
                # The company network proved from inside (laptop and Nick, 2026-10-15: "public IP is not a good idea. Old Nimbus could
                # do it"): the DNS suffix DHCP gave this adapter, the DHCP and DNS servers, and a domain controller for that suffix
                # answering on LDAP. Read only, no sign-in, nothing sent; ServiceNow decides and labels.
                $network.dnsSuffix = [string]$primary.DNSDomain
                $network.dhcpServer = [string]$primary.DHCPServer
                $network.dnsServers = @($primary.DNSServerSearchOrder | Where-Object { $_ })
                if ($network.dnsSuffix) { $network.dc = Find-NimbusDomainController $network.dnsSuffix @($network.dnsServers) }
                break
            }
        }
    }
    $serial = if ($SerialOverride) { $SerialOverride } else { ([string]$bios.SerialNumber).Trim() }
    # The boot image's own version and Secure Boot signing (build.json): which stick booted, so
    # ServiceNow can see devices that still need the 2011 stick (no Windows UEFI CA 2023 yet).
    $build = $null
    try { $build = [IO.File]::ReadAllText((Join-Path $ImageRoot 'build.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { }
    return [ordered]@{
        # serialQuality 'junk': ServiceNow must not hand an assignment over by this serial (claim instead).
        serial = $serial; serialQuality = $(if (Test-NimbusJunkSerial $serial) { 'junk' } else { 'ok' }); uuid = [string]$product.UUID; manufacturer = ([string]$cs.Manufacturer).Trim()
        model = ([string]$cs.Model).Trim(); chassisTypes = @($enclosure.ChassisTypes | ForEach-Object { [int]$_ })
        # Dell's driver packs are matched by SKU first (contract, 2026-10-09; up to 64 characters).
        sku = $(([string]$cs.SystemSKUNumber).Trim() | ForEach-Object { if ($_.Length -gt 64) { $_.Substring(0, 64) } else { $_ } })
        mac = $macs; network = $network; bootImageVersion = $(if ($build -and $build.version) { [string]$build.version } else { $BootstrapVersion })
        bootstrapVersion = $BootstrapVersion; bootSigning = $(if ($build) { [string]$build.bootSigning } else { $null })
    }
}

function Test-EscapePressed {
    # False when there is no interactive console (simulation with redirected input).
    try {
        while ([Console]::KeyAvailable) {
            if ([Console]::ReadKey($true).Key -eq [ConsoleKey]::Escape) { return $true }
        }
    }
    catch { }
    return $false
}

function Show-Screen([string] $Title, [string[]] $Lines, [ConsoleColor] $Color = 'Cyan') {
    # Console text for simulations; on a device the splash shows the same.
    if (-not $Simulate) { Clear-Host }
    Write-Host ''
    Write-Host "  NIMBUS  |  $Title" -ForegroundColor $Color
    Write-Host ''
    foreach ($l in $Lines) { Write-Host "  $l" }
    Write-Host ''
}

function Join-NimbusText([string] $First, [string] $Second) {
    if ($Second) { return "$First $Second" }
    return $First
}

function Get-NextGate {
    # Before the plan arrives there is no ready check yet: say what is about to happen instead.
    return @(@{ icon = 'num'; n = '1'; text = 'Windows is installed fresh'; detail = 'Everything on this disk is replaced' },
        @{ icon = 'num'; n = '2'; text = 'The device restarts on its own'; detail = 'It picks up where it left off each time' },
        @{ icon = 'num'; n = '3'; text = 'Sign-in opens when it is ready'; detail = 'After every ready check passes' })
}

function Get-PlanGate($Plan) {
    # ServiceNow lists the ready check in its own words; the engine ticks the items off by key.
    $seen = @{}
    return @(foreach ($g in @($Plan.gate)) {
        if ($null -eq $g) { continue }
        # One row per key, whatever the plan says (a step type can appear twice in a sequence).
        $key = if ($g -is [string]) { $g } else { [string]$g.key }
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        if ($g -is [string]) { @{ key = $g; icon = 'wait'; text = $g }; continue }
        $item = @{ key = [string]$g.key; icon = 'wait'; text = [string]$g.text }
        if ($g.detail) { $item.detail = [string]$g.detail }
        $item
    })
}

function Get-JobLabel($Assignment, [string] $JobId) {
    if ($Assignment.jobNumber) { return [string]$Assignment.jobNumber }
    return $JobId
}

function Start-Countdown($Job) {
    # Returns $false when the tech pressed Esc (on the console, or on the splash, which leaves a cancel file).
    $a = $Job.assignment
    $seconds = [int]$a.countdownSeconds
    Show-Screen 'Assigned' @("Sequence:     $($a.sequence)", "Device name:  $($a.deviceName)",
        "Assigned by:  $($a.assignedBy)", '', 'Press Esc to cancel.')
    Write-NimbusSerial "NIMBUS ASSIGNED $($Job.jobId) $seconds"
    $cancelFile = "$($global:Nimbus.SplashFile).cancel"
    Remove-Item $cancelFile -Force -ErrorAction SilentlyContinue
    $device = $global:Nimbus.Splash.device.Clone()
    $device.name = $a.deviceName; $device.sequence = $a.sequence; $device.job = Get-JobLabel $a $Job.jobId
    Add-NimbusSplashLine "Assigned by $($a.assignedBy)"
    # A device of a technician's batch (laptop (81c): assignment.batch { number, index, total, text, responsible }): the same screen
    # says which device of the batch this is and whose batch it is.
    $subtitle = 'Assigned, starting soon'; $title = "Assigned by $($a.assignedBy)"; $detail = "Imaging this device with **$($a.sequence)** as **$($a.deviceName)**."
    $batch = $a.batch
    if ($batch -and [string]$batch.number -and ($batch.index -as [int]) -gt 0 -and ($batch.total -as [int]) -gt 0) {
        $subtitle = 'Batch for a technician'; $title = "Device $([int]$batch.index) of $([int]$batch.total)"
        $who = $(if ([string]$batch.responsible) { [string]$batch.responsible } else { [string]$a.assignedBy })
        $detail = "Imaging this device with **$($a.sequence)** as **$($a.deviceName)**, in batch $($batch.number) under $who's name."
        Add-NimbusSplashLine $(if ([string]$batch.text) { [string]$batch.text } else { "Batch $($batch.number): device $([int]$batch.index) of $([int]$batch.total)" })
    }
    Set-NimbusSplash @{ state = 'assigned'; subtitle = $subtitle; title = $title
        detail = $detail; device = $device
        notice = 'Nothing has changed on this device yet. Press Esc to cancel before the countdown ends.'
        eta = 'Starting in'; countdownSeconds = $seconds; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($seconds).ToString('o')
        gateTitle = 'What happens next'; gate = (Get-NextGate); gateNote = (Get-NimbusVariable 'NimbusNextNote' 'Optional apps install after sign-in.'); phase = -1 }
    $deadline = (Get-Date).AddSeconds($seconds)
    $shown = -1
    while ((Get-Date) -lt $deadline) {
        if ((Test-EscapePressed) -or (Test-Path $cancelFile)) { Remove-Item $cancelFile -Force -ErrorAction SilentlyContinue; return $false }
        $left = [int][math]::Ceiling(($deadline - (Get-Date)).TotalSeconds)
        if ($left -ne $shown) { Write-Host ("`r  Starting in {0,3} s " -f $left) -NoNewline; $shown = $left }
        Start-Sleep -Milliseconds 250
    }
    Write-Host ''
    return $true
}

function Wait-ForClaim($Claim) {
    # Polls until a tech claims the code. Returns the claimed job, or $null when the code expired.
    $backup = $global:Nimbus.ApiIndex -gt 0
    $where = if ($backup) { 'the backup claim page' } else { 'ServiceNow under Imaging > Claim a device' }
    Show-Screen 'Waiting to be claimed' @("Code:  $($Claim.claimCode)", '',
        "Enter this code in $where,",
        "or scan the QR on the splash: $($Claim.claimUrl)", '',
        # From the server's own count: WinPE does not know the time zone and many clocks run on
        # local time, so comparing the device clock with expiresAt was off by hours in NIMTEST-01.
        "The code expires in $([math]::Max(1, [int]([int]$Claim.expiresInSeconds / 60))) minutes."
    )
    Write-NimbusSerial "NIMBUS CLAIM-CODE $($Claim.claimCode)"
    $device = $global:Nimbus.Splash.device.Clone()
    $device.name = 'Not named yet'; $device.windows = 'Chosen when claimed'; $device.sequence = 'Chosen when claimed'; $device.job = 'Waiting to be claimed'
    $minutes = [math]::Max(1, [int]([int]$Claim.expiresInSeconds / 60))
    Add-NimbusSplashLine "Waiting to be claimed with code $($Claim.claimCode)"
    Set-NimbusSplash @{ state = 'claim'; subtitle = 'Waiting to be claimed'; title = $(if ($backup) { 'Claim this device' } else { 'Claim this device in ServiceNow' })
        # A job set up for this device that this hello could not take (contract (21), hello waitingJob): the tech starts it here.
        detail = $(if ($Claim.waitingJob -eq $true) { "A job is waiting for this device. Scan the code with your phone, or enter **$($Claim.claimCode)** in $where, to start it." } else { "Scan the code with your phone, or enter **$($Claim.claimCode)** in $where." })
        notice = 'Nothing changes on this device until a technician starts the job. To cancel, turn it off.'
        claim = @{ code = $Claim.claimCode; url = $Claim.claimUrl }; device = $device; phase = -1; creep = $null
        gateTitle = 'How to start'; gateNote = "The code works once and changes every $minutes minutes. No password is needed on this device."
        gate = @(@{ icon = 'num'; n = '1'; text = 'Scan the code with your phone'; detail = "Or enter it in $where" },
                 @{ icon = 'num'; n = '2'; text = 'Choose the task sequence'; detail = 'The naming rule suggests the device name' },
                 @{ icon = 'num'; n = '3'; text = 'Select Start'; detail = 'This device takes it from there' }) }
    $poll = [math]::Max(2, [int]$Claim.pollSeconds)
    while ($true) {
        Start-Sleep -Seconds $poll
        Confirm-NimbusSplash
        try { $r = Invoke-NimbusApi 'GET' ("boot/claim/{0}" -f ($Claim.claimCode -replace '-', '')) $null $Claim.claimToken }
        catch {
            # 410 expired; 401 or 404 unknown code (contract draft 3): say hello again either way.
            if ($_.Exception.Data['Status'] -in 401, 404, 410) { return $null }
            throw
        }
        if ($r.status -eq 'claimed') { return $r }
        # A tech scanned the code with the phone app (contract draft 7, ui 3): their menu here, polling on for claimed.
        if ($r.status -eq 'menu' -and $r.menu) { return (Wait-ForMenu $Claim $r) }
        if ($Simulate -and (Get-Date) -gt $script:GiveUp) { throw "Nobody claimed the device within $MaxWaitMinutes min" }
    }
}

function Get-NimbusDrives {
    # Internal drives for the menu, the one Windows goes on first: NVMe, then SSD, then the rest, the largest of the
    # fastest (the engine's partition step picks it the same way). USB, SD and the boot stick are not internal.
    $media = @{}
    foreach ($d in @(Get-PhysicalDisk -ErrorAction SilentlyContinue)) { $media["$($d.DeviceId)"] = [string]$d.MediaType }
    $list = @(Get-Disk -ErrorAction SilentlyContinue | Where-Object { [string]$_.BusType -in 'NVMe', 'SATA', 'SAS', 'ATA', 'RAID', 'SCSI' -and -not $_.IsReadOnly } | ForEach-Object {
        $mt = $media["$($_.Number)"]
        $rank = if ([string]$_.BusType -eq 'NVMe') { 3 } elseif ($mt -eq 'SSD') { 2 } elseif ($mt -eq 'HDD') { 0 } else { 1 }
        [pscustomobject]@{ model = ([string]$_.FriendlyName).Trim(); sizeGB = [int][math]::Round($_.Size / 1GB); bus = [string]$_.BusType; media = $mt; rank = $rank; size = [long]$_.Size }
    })
    $sorted = @($list | Sort-Object @{ Expression = { $_.rank }; Descending = $true }, @{ Expression = { $_.size }; Descending = $true })
    $win = 0
    for ($i = 0; $i -lt $sorted.Count; $i++) { if ($sorted[$i].sizeGB -ge 60) { $win = $i; break } }
    return @{ Drives = @($sorted | ForEach-Object { [ordered]@{ model = $_.model; sizeGB = $_.sizeGB; bus = $_.bus; media = $_.media } }); Windows = $win }
}

function Invoke-NimbusMenuAction($In, $Hello, [string] $Code) {
    # One decision from the splash. Returns @{ Claimed } (go on as a claimed device), @{ Again } (say hello again for a
    # new code) or @{ Patch } (what the splash shows next). The tech code is sent and dropped; it is never logged.
    switch ([string]$In.action) {
        'code' {
            try { $r = Invoke-NimbusApi 'POST' "boot/pin/$Code" @{ techCode = [string]$In.techCode } $Hello.claimToken -Quick }
            catch {
                $st = $_.Exception.Data['Status']; $e = $_.Exception.Data['Error']; $msg = [string]$_.Exception.Data['Message']
                if ($_.Exception.Data['Failover']) { throw }
                if ($st -in 404, 410) { return @{ Again = $true } }
                # A right code that has expired (contract draft 6): ServiceNow's own words, the field cleared, not a wrong try.
                if ($st -eq 401 -and [string]$_.Exception.Data['Code'] -eq 'expired') {
                    Write-NimbusLog 'Tech code expired' 'WARN'
                    return @{ Patch = @{ state = 'code'; error = $(if ($msg) { $msg } else { 'Your tech code has expired. Get a new one in ServiceNow, Imaging, My Tech Code, or type a 5-minute code instead.' }); errorView = 'code'
                        techCode = @{ length = [int]$Hello.techCode.length; personalLength = [int]$Hello.techCode.personalLength; maxLength = [int]$Hello.techCode.maxLength; minutes = [int]$Hello.techCode.minutes; triesLeft = $null } } }
                }
                if ($st -eq 401) {
                    $left = if ($e -and $null -ne $e.triesLeft) { [int]$e.triesLeft } else { $null }
                    Write-NimbusLog "Tech code refused ($($_.Exception.Data['Code']))$(if ($null -ne $left) { ", $left tries left" })" 'WARN'
                    if ($null -ne $left -and $left -le 0) { return @{ Again = $true } }
                    return @{ Patch = @{ state = 'code'; error = "That code did not work. It may be mistyped, expired or already used.$(if ($null -ne $left) { " $left tries left." })"; errorView = 'code'
                        techCode = @{ length = [int]$Hello.techCode.length; maxLength = [int]$Hello.techCode.maxLength; minutes = [int]$Hello.techCode.minutes; triesLeft = $left } } }
                }
                if ($st -eq 429) {
                    Write-NimbusLog "Tech codes locked: $msg" 'WARN'
                    return @{ Patch = @{ state = 'code'; error = $(if ($msg) { "$msg Or start it from ServiceNow with the code beside this." } else { 'Tech codes are paused for a few minutes. Start it from ServiceNow with the code beside this.' }); errorView = 'code' } }
                }
                Write-NimbusLog "Tech code check failed: $($_.Exception.Message)" 'WARN'
                return @{ Patch = @{ state = 'code'; error = 'ServiceNow could not check the code just now. Try again in a moment.'; errorView = 'code' } }
            }
            Write-NimbusLog "Tech code accepted: menu for $($r.menu.startedBy), $(@($r.menu.sequences).Count) sequence(s)$(if ($r.menu.scheduledJob -and [string]$r.menu.scheduledJob.number) { "; scheduled for this device: $($r.menu.scheduledJob.number)$(if ($r.menu.scheduledJob.startable -eq $false) { ' (not startable with this code)' })" })" 'OK'
            Add-NimbusSplashLine "Tech code accepted ($($r.menu.startedBy))"
            Write-NimbusSerial "NIMBUS MENU menu $Code"
            # Whose code it was (personal or vendor): the menu's signed-in card, amber when it ends soon (contract draft 6).
            return @{ Patch = @{ state = 'menu'; menu = $r.menu; signedIn = $r.techCode; error = ''; errorView = ''; subtitle = 'Choose a task sequence' } }
        }
        'start' {
            # The job scheduled for this device, in one key (0.9.24, laptop (71a)): ServiceNow starts that job itself (same number, its own
            # site, owner, ticket and software). Gone or not for this code: its card says why and the full list is lit (scheduledRefused).
            if (([string]$In.scheduledJob).Trim()) {
                $num = ([string]$In.scheduledJob).Trim()
                $body = [ordered]@{ scheduledJob = $num; replace = [bool]$In.replace }
                if ($In.confirmSerial) { $body.confirmSerial = [string]$In.confirmSerial }
                Write-NimbusLog "Start pressed: the job scheduled for this device ($num)"
                try { $r = Invoke-NimbusApi 'POST' "boot/menu/$Code/start" $body $Hello.claimToken }
                catch {
                    $st = $_.Exception.Data['Status']; $c = [string]$_.Exception.Data['Code']; $msg = [string]$_.Exception.Data['Message']
                    if ($_.Exception.Data['Failover']) { throw }
                    Write-NimbusLog "Start of the scheduled job refused: $st $c $msg" 'WARN'
                    if ($st -in 401, 404, 410) { return @{ Again = $true } }
                    if ($st -eq 409 -and $c -eq 'already_started') {
                        try { $r = Invoke-NimbusApi 'GET' "boot/claim/$Code" $null $Hello.claimToken; if ($r.status -eq 'claimed') { return @{ Claimed = $r } } } catch { }
                        return @{ Again = $true }
                    }
                    if ($st -eq 403 -and $c -eq 'pin_required') {
                        return @{ Patch = @{ state = 'code'; error = $(if ($msg -and $msg -notmatch '^(The remote server|API )') { $msg } else { 'A tech code is needed first.' }); errorView = 'code' } }
                    }
                    $own = $msg -and $msg -notmatch '^(The remote server|API )'
                    $say = if ($own) { $msg } else {
                        switch ($c) { 'scheduled_job_gone' { 'That scheduled job is no longer waiting for this device. Pick a task sequence from the menu.' }
                            'not_allowed' { 'Your tech code cannot start this job. Pick a task sequence from the menu.' }
                            'confirm_serial' { 'Those are not the last four characters of this serial.' }
                            default { 'ServiceNow could not start it just now. Try again in a moment.' } } }
                    # A wrong serial on a scheduled wipe stays on Check and start; everything else goes back to the list, the card saying why.
                    if ($c -eq 'confirm_serial') { return @{ Patch = @{ error = $say; errorView = 'details'; existingJob = $null } } }
                    if ($c -in 'scheduled_job_gone', 'not_allowed') { return @{ Patch = @{ error = ''; errorView = 'list'; existingJob = $null; scheduledRefused = @{ number = $num; why = $say } } } }
                    return @{ Patch = @{ error = $say; errorView = 'list'; existingJob = $null } }
                }
                if ($r -and [string]$r.status -eq 'existingJob' -and $r.existingJob) {
                    $x = $r.existingJob
                    Write-NimbusLog "The scheduled job did not start: this device also has $($x.number) open ($($x.state))" 'WARN'
                    return @{ Patch = @{ error = "This device also has $($x.number) open ($(if ($x.stepName) { $x.stepName } else { $x.state })). Pick a task sequence from the menu to start over, or end it in ServiceNow."; errorView = 'list'; existingJob = $null } }
                }
                $script:MenuTiming = @{ menuShownAt = [string]$In.menuShownAt; startPressedAt = [string]$In.startPressedAt }
                return @{ Claimed = $r }
            }
            $body = [ordered]@{ sequenceId = [string]$In.sequenceId; site = [string]$In.site; owner = $null; ticket = $null; keepUserData = [bool]$In.keepUserData }
            if ($In.confirmSerial) { $body.confirmSerial = [string]$In.confirmSerial }
            # A virtual machine's typed name (naming.nameEditable; ServiceNow checks it: 15 characters, unique).
            if ($In.name) { $body.name = [string]$In.name }
            # The tech pressed Start twice through ServiceNow's "Are you sure?" (the sequence's confirm text) for an unusual pick.
            if ($In.confirmed) { $body.confirmed = $true }
            # Start over (0.9.21, HANDOFF (58g), (62d)): the first Start says replace: false, so ServiceNow answers a device that already has
            # an open job with existingJob instead of starting; the start-over card's Enter says replace: true.
            $body.replace = [bool]$In.replace
            Write-NimbusLog "Start pressed: sequence $($body.sequenceId), site $($body.site), keep user files $($body.keepUserData)$(if ($In.confirmed) { ', confirmed the warning' })$(if ($body.replace) { ', starting over (replaces the open job)' })"
            try { $r = Invoke-NimbusApi 'POST' "boot/menu/$Code/start" $body $Hello.claimToken }
            catch {
                $st = $_.Exception.Data['Status']; $c = [string]$_.Exception.Data['Code']; $msg = [string]$_.Exception.Data['Message']
                if ($_.Exception.Data['Failover']) { throw }
                Write-NimbusLog "Start refused: $st $c $msg" 'WARN'
                if ($st -in 401, 404, 410) { return @{ Again = $true } }
                if ($st -eq 409 -and $c -eq 'already_started') {
                    # Started in ServiceNow first: carry on with that job.
                    try { $r = Invoke-NimbusApi 'GET' "boot/claim/$Code" $null $Hello.claimToken; if ($r.status -eq 'claimed') { return @{ Claimed = $r } } } catch { }
                    return @{ Again = $true }
                }
                # The menu's tech code or phone scan no longer opens it: back to the code screen, in ServiceNow's words when it gives them
                # (contract draft 7: "The phone scan no longer works here. Scan the code again, or enter a tech code.").
                if ($st -eq 403 -and $c -eq 'pin_required') {
                    return @{ Patch = @{ state = 'code'; error = $(if ($msg -and $msg -notmatch '^(The remote server|API )') { $msg } else { 'A tech code is needed first.' }); errorView = 'code' } }
                }
                $say = if ($msg -and $msg -notmatch '^(The remote server|API )') { $msg } else {
                    switch ($c) { 'site_required' { 'Pick the site this device belongs to.' } 'not_allowed' { 'That task sequence is not allowed on this device any more. Pick another.' }
                        'name_in_use' { 'Another device already has this name in ServiceNow.' } 'confirm_serial' { 'Those are not the last four characters of this serial.' } 'no_user_files' { 'No earlier user is known for this device, so its files cannot be kept.' }
                        default { 'ServiceNow could not start it just now. Try again in a moment.' } } }
                return @{ Patch = @{ error = $say; errorView = 'details'; existingJob = $null } }
            }
            # This device already has an open job: the screen asks whether to start over (New-MenuExisting); nothing started yet.
            if ($r -and [string]$r.status -eq 'existingJob' -and $r.existingJob) {
                $x = $r.existingJob
                Write-NimbusLog "This device already has $($x.number) ($($x.state), $(if ($x.stepName) { $x.stepName } else { $x.step }), started $($x.minutesAgo) minute(s) ago by $($x.startedBy)): asking whether to start over" 'WARN'
                return @{ Patch = @{ existingJob = $x; error = ''; errorView = 'details' } }
            }
            $script:MenuTiming = @{ menuShownAt = [string]$In.menuShownAt; startPressedAt = [string]$In.startPressedAt }
            return @{ Claimed = $r }
        }
        default { return @{ Patch = @{} } }
    }
}

function Get-NimbusScanPatch($Answer, [string] $Shown) {
    # The claim poll's status menu (contract draft 7, ui 3): a tech scanned this device's QR code with the phone app, signed in
    # as them. Their menu, with "Unlocked by <name> with a phone scan." in place of the tech code card. ServiceNow repeats the
    # answer on every poll, so only a name not shown yet (another tech scanned; the newest scan wins) changes the screen.
    # Returns the splash patch, or $null when this scan is already on the screen.
    $name = ([string]$Answer.techCode.name).Trim()
    if (-not $name) { $name = ([string]$Answer.menu.startedBy).Trim() }
    if (-not $name) { $name = 'a technician' }
    if ($name -eq $Shown) { return $null }
    Write-NimbusLog "Unlocked by $name with a phone scan$(if ($Shown) { " (replacing $Shown)" }): $(@($Answer.menu.sequences).Count) sequence(s) on the menu" 'OK'
    Add-NimbusSplashLine "Unlocked by $name with a phone scan"
    return @{ state = 'menu'; menu = $Answer.menu; signedIn = @{ name = $name; kind = 'scan' }; error = ''; errorView = ''; subtitle = 'Choose a task sequence' }
}

function Wait-ForMenu($Hello, $Scan) {
    # The bench menu (status menu) or the tech code screen (status code), with the claim beside it. $Scan: the claim poll's
    # status menu (a phone scan, contract draft 7) that brought the claim screen here, shown at once. Returns the claimed
    # job (from Start, a claim in ServiceNow, or already started there), or $null for a new hello.
    $code = [string]$Hello.claimCode -replace '-', ''
    $inputFile = "$($global:Nimbus.SplashFile).input"
    Remove-Item $inputFile -Force -ErrorAction SilentlyContinue
    $state = if ($Hello.status -eq 'menu') { 'menu' } else { 'code' }
    $drives = Get-NimbusDrives
    $device = $global:Nimbus.Splash.device.Clone()
    $device.name = 'Not named yet'; $device.windows = ''; $device.sequence = ''; $device.job = ''
    $tc = $Hello.techCode
    Write-NimbusLog $(if ($Scan) { "Claim code $($Hello.claimCode) opens the menu after a phone scan, $(@($drives.Drives).Count) internal drive(s)" } else { "Hello: $state, claim code $($Hello.claimCode), $(@($Hello.menu.sequences).Count) sequence(s) on the menu, $(@($drives.Drives).Count) internal drive(s)$(if ($Hello.waitingJob -eq $true) { '; a job is waiting for this device' })$(if ($Hello.menu.scheduledJob -and [string]$Hello.menu.scheduledJob.number) { ""; scheduled for this device: $($Hello.menu.scheduledJob.number)"" })" })
    if (-not $Scan) { Write-NimbusSerial "NIMBUS MENU $state $($Hello.claimCode)" }
    # ServiceNow's own words for this network (laptop, 2026-10-15: "Office network (NYC), tech code required", "Not an office network").
    $label = [string]$Hello.network.label
    if ($label) { Write-NimbusLog "Network: $label$(if ($Hello.network.by) { " (by $($Hello.network.by))" })" }
    if (-not $Scan) { Add-NimbusSplashLine $(if ($state -eq 'menu') { "Menu ready ($(@($Hello.menu.sequences).Count) task sequences)$(if ($label) { "; $label" })" } elseif ($label) { $label } else { 'A tech code is needed to start this device' }) }
    # No signed-in card left from an earlier code: it belonged to that claim.
    $first = @{ state = $state; networkLabel = [string]$Hello.network.label; subtitle = $(if ($state -eq 'menu') { 'Choose a task sequence' } else { 'Tech code' }); title = ''; detail = ''
        notice = $(if ($Hello.waitingJob -eq $true) { 'A job is waiting for this device. Scan the code or type your tech code to start it.' } else { 'Nothing changes on this device until you start a task sequence.' }); device = $device; phase = -1; creep = $null
        claim = @{ code = $Hello.claimCode; url = $Hello.claimUrl }; menu = $Hello.menu; drives = $drives.Drives; windowsDrive = $drives.Windows; signedIn = $null
        techCode = @{ length = $(if ($tc.length) { [int]$tc.length } else { 6 }); maxLength = $(if ($tc.maxLength) { [int]$tc.maxLength } else { 0 }); personalLength = $(if ($tc.personalLength) { [int]$tc.personalLength } else { 0 }); minutes = $(if ($tc.minutes) { [int]$tc.minutes } else { 5 }); triesLeft = $null }
        answer = 0; error = ''; errorView = '' }
    # Picks kept after a change before the wipe (0.9.21, HANDOFF (58h)): the menu opens on them once (NimbusMenu: menuPrefill); no undo
    # box or start-over card left from the last job.
    $first.menuPrefill = $script:menuPrefill; $first.undo = $null; $first.existingJob = $null
    # A job waiting for this device (hello waitingJob): the code screen says so (0.9.24, laptop (71c)); no refusal left from an earlier menu.
    $first.waitingJob = [bool]($Hello.waitingJob -eq $true); $first.scheduledRefused = $null
    $script:menuPrefill = $null
    # Whose phone scan is on the screen ('' for none). A scan seen on the claim screen goes straight to its menu.
    $scanName = ''
    if ($Scan) {
        $sp = Get-NimbusScanPatch $Scan ''
        foreach ($k in $sp.Keys) { $first[$k] = $sp[$k] }
        $scanName = $sp.signedIn.name
        Write-NimbusSerial "NIMBUS MENU scan $($Hello.claimCode)"
    }
    Set-NimbusSplash $first
    $poll = [math]::Max(2, [int]$Hello.pollSeconds)
    $nextPoll = (Get-Date).AddSeconds($poll)
    $lastN = [long]0
    while ($true) {
        Start-Sleep -Milliseconds 250
        Confirm-NimbusSplash
        if (Test-Path $inputFile) {
            $in = $null
            try { $in = [IO.File]::ReadAllText($inputFile) | ConvertFrom-Json } catch { }
            Remove-Item $inputFile -Force -ErrorAction SilentlyContinue
            if ($in -and [long]$in.n -gt $lastN) {
                $lastN = [long]$in.n
                $r = Invoke-NimbusMenuAction $in $Hello $code
                $in = $null
                if ($r.Claimed) { return $r.Claimed }
                if ($r.Again) { Add-NimbusSplashLine 'Getting a new code'; return $null }
                $patch = $r.Patch; $patch.answer = $lastN
                Set-NimbusSplash $patch
            }
        }
        if ((Get-Date) -ge $nextPoll) {
            $nextPoll = (Get-Date).AddSeconds($poll)
            try { $c = Invoke-NimbusApi 'GET' "boot/claim/$code" $null $Hello.claimToken -Quick }
            catch {
                if ($_.Exception.Data['Status'] -in 401, 404, 410) { return $null }
                if ($_.Exception.Data['Failover']) { throw }
                continue
            }
            if ($c.status -eq 'claimed') { return $c }
            # A phone scan (contract draft 7): the first one opens that tech's menu, a later one by another tech updates the line.
            # Any other answer means no scan holds the menu now (a tech code took over, or ServiceNow stopped the scan), so the
            # next scan, even by the same tech, opens the menu again. A mistyped tech code keeps the scan, and its error stays.
            if ($c.status -eq 'menu' -and $c.menu) {
                $sp = Get-NimbusScanPatch $c $scanName
                if ($sp) { $scanName = $sp.signedIn.name; Write-NimbusSerial "NIMBUS MENU scan $($Hello.claimCode)"; Set-NimbusSplash $sp }
            }
            else { $scanName = '' }
        }
        if ($Simulate -and (Get-Date) -gt $script:GiveUp) { throw "Nobody started the device within $MaxWaitMinutes min" }
    }
}

function Use-NimbusClaimedJob($Claimed) {
    # A claimed job, however it started (claim, menu Start, tech code): the device carries on as a claimed device does.
    Add-NimbusVariables $Claimed.variables
    $global:Nimbus.JobId = $Claimed.jobId
    $global:Nimbus.JobToken = $Claimed.jobToken
    Write-NimbusLog "Started by $($Claimed.assignment.claimedBy): $($Claimed.assignment.sequence), name $($Claimed.assignment.deviceName)" 'OK'
    Write-NimbusSerial "NIMBUS CLAIMED $($Claimed.jobId)"
    $device = $global:Nimbus.Splash.device.Clone()
    $device.name = $Claimed.assignment.deviceName; $device.sequence = $Claimed.assignment.sequence; $device.job = Get-JobLabel $Claimed.assignment $Claimed.jobId
    Add-NimbusSplashLine "Started by $($Claimed.assignment.claimedBy)"
    # The scheduled job of a technician's batch, started from the menu (laptop (81c): menuStart's assignment.batch).
    $batch = $Claimed.assignment.batch
    if ($batch -and [string]$batch.number -and ($batch.index -as [int]) -gt 0 -and ($batch.total -as [int]) -gt 0) {
        Write-NimbusLog "Batch $($batch.number), device $($batch.index) of $($batch.total)"
        Add-NimbusSplashLine $(if ([string]$batch.text) { [string]$batch.text } else { "Batch $($batch.number): device $([int]$batch.index) of $([int]$batch.total)" })
    }
    # The menu's own state goes; the job screens take over.
    Set-NimbusSplash @{ device = $device; state = 'progress'; subtitle = 'Starting'; title = 'Starting the task sequence'; detail = 'Getting the plan from ServiceNow'; menu = $null; error = '' }
    if ($script:MenuTiming) {
        # Picked here at the device menu (0.9.22): only such a job offers B before the wipe (the engine's CanUndo), since only here does
        # going back to the menu give the tech the picks to change. Not an assignment, a claim or a restart pickup.
        $script:pickedHere = $true
        # Time to start, for the job page next to SCCM's numbers (contract draft 4).
        Send-NimbusEvent 'boot' $null 'info' 0 'Started from the device menu' @{ menuShownAt = $script:MenuTiming.menuShownAt; startPressedAt = $script:MenuTiming.startPressedAt; startedBy = [string]$Claimed.assignment.claimedBy }
        $script:MenuTiming = $null
    }
}

function Request-Job($Facts) {
    $script:pickedHere = $false
    $body = [ordered]@{}
    foreach ($k in $Facts.Keys) { $body[$k] = $Facts[$k] }
    $body.mode = 'walkup'; $body.agentTicket = $null
    # This boot image has the bench menu screens (contract draft 4 and 5) and opens the menu on the claim poll's status menu
    # after a phone scan (ui 3, contract draft 7).
    $body.ui = 3
    $script:GiveUp = (Get-Date).AddMinutes($MaxWaitMinutes)
    while ($true) {
        # On a move to the backup service, start over there: a claim code belongs to the service
        # that issued it.
        try { $hello = Invoke-NimbusApi 'POST' 'boot/hello' $body $null }
        catch { if ($_.Exception.Data['Failover']) { continue }; throw }
        Add-NimbusVariables $hello.variables
        if ($hello.status -in 'claim', 'menu', 'code', 'pin') { Update-NimbusBootstrap $hello }
        if ($hello.status -eq 'assigned') {
            $global:Nimbus.JobId = $hello.jobId
            $global:Nimbus.JobToken = $hello.jobToken
            # The same job picked up again after the device restarted itself (HANDOFF (58c), (62b)): its events carry on numbered after the
            # ones it already has (ServiceNow's seq), not from 1 again, where they read as resends and were dropped (lab job IMG0001412).
            if ([string]$hello.resumed -eq 'restart' -and ($hello.seq -as [int]) -gt 0) {
                $global:Nimbus.Seq = [int]$hello.seq
                Write-NimbusLog "Picked up job $($hello.jobId) again after restarting itself; its events go on from $($hello.seq)" 'OK'
            }
            Write-NimbusLog "Assigned job $($hello.jobId): $($hello.assignment.sequence), name $($hello.assignment.deviceName), by $($hello.assignment.assignedBy)$(if ($hello.assignment.batch -and [string]$hello.assignment.batch.number) { "; batch $($hello.assignment.batch.number), device $($hello.assignment.batch.index) of $($hello.assignment.batch.total)" })" 'OK'
            if (Start-Countdown $hello) { return }
            Write-NimbusLog 'Cancelled at the device (Esc) before the job started' 'WARN'
            Add-NimbusSplashLine 'Cancelled at this device'
            Write-NimbusSerial 'NIMBUS CANCELLED'
            Send-NimbusEvent 'boot' $null 'cancelled' 0 'Cancelled at the device before it started' @{}
            $global:Nimbus.JobId = $null; $global:Nimbus.JobToken = $null
            continue
        }
        if ($hello.status -in 'menu', 'code', 'pin') {
            try { $started = Wait-ForMenu $hello }
            catch {
                if (-not $_.Exception.Data['Failover']) { throw }
                Add-NimbusSplashLine 'Getting a new code from the backup service'
                continue
            }
            if ($started) { Use-NimbusClaimedJob $started; return }
            Write-NimbusLog 'Menu code expired or used; saying hello again' 'WARN'
            continue
        }
        if ($hello.status -ne 'claim') { throw "Unexpected hello status '$($hello.status)'" }
        Write-NimbusLog "Not assigned. Claim code $($hello.claimCode), expires $($hello.expiresAt)"
        try { $claimed = Wait-ForClaim $hello }
        catch {
            if (-not $_.Exception.Data['Failover']) { throw }
            Add-NimbusSplashLine 'Getting a new code from the backup service'
            continue
        }
        if ($claimed) { Use-NimbusClaimedJob $claimed; return }
        Write-NimbusLog 'Claim code expired; getting a new one' 'WARN'
        Add-NimbusSplashLine 'The code expired, so here is a new one'
        if ($Simulate -and (Get-Date) -gt $script:GiveUp) { throw "Nobody claimed the device within $MaxWaitMinutes min" }
    }
}

function Save-NimbusEngineFiles($Engine, [string] $Dir, [scriptblock] $Pick) {
    # The engine's manifest, its SHA-256 pinned by ServiceNow, then the files it lists (all, or those -Pick keeps), each
    # checked against the manifest. Returns the manifest.
    if (Test-Path $Dir) { Remove-Item $Dir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    $manifestUri = [Uri] $Engine.manifestUrl
    $manifestFile = Join-Path $Dir 'manifest.json'
    Invoke-WebRequest -Uri $manifestUri -OutFile $manifestFile -UseBasicParsing -TimeoutSec 120
    $hash = (Get-FileHash $manifestFile -Algorithm SHA256).Hash
    if ($hash -ne $Engine.manifestSha256) { throw "Engine manifest hash mismatch ($hash)" }
    $manifest = [IO.File]::ReadAllText($manifestFile, [Text.Encoding]::UTF8) | ConvertFrom-Json

    $basePath = $manifestUri.GetLeftPart([UriPartial]::Path)
    $basePath = $basePath.Substring(0, $basePath.LastIndexOf('/') + 1)
    foreach ($f in @($manifest.files | Where-Object { $_ -and (-not $Pick -or (& $Pick $_)) })) {
        if ($f.path -match '(^|[\\/])\.\.([\\/]|$)' -or $f.path -match ':' -or $f.path.StartsWith('/') -or $f.path.StartsWith('\')) {
            throw "Unsafe path in engine manifest: $($f.path)"
        }
        $target = Join-Path $Dir ($f.path -replace '/', '\')
        New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
        $escaped = ($f.path -split '/' | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
        Invoke-WebRequest -Uri ($basePath + $escaped + $manifestUri.Query) -OutFile $target -UseBasicParsing -TimeoutSec 300
        $fh = (Get-FileHash $target -Algorithm SHA256).Hash
        if ($fh -ne $f.sha256) { throw "Engine file hash mismatch: $($f.path)" }
    }
    return $manifest
}

function global:ConvertFrom-NimbusDnsAnswer([byte[]] $Packet, [int] $Id) {
    <# A DNS answer (RFC 1035) read in plain .NET: its SRV records (target, port, priority, weight) and the IPv4 addresses the server
       added for them. Names may be compressed. Returns @{ ok; rcode; srv = @(...); a = @{ name = @(addresses) } }; ok is false for
       another query's answer, a cut packet or an error code. #>
    $out = @{ ok = $false; rcode = -1; srv = @(); a = @{} }
    if (-not $Packet -or $Packet.Length -lt 12) { return $out }
    $u16 = { param([int] $at) ([int]$Packet[$at] -shl 8) -bor [int]$Packet[$at + 1] }
    $readName = {
        param([int] $at)
        $labels = New-Object System.Collections.Generic.List[string]; $next = -1; $hops = 0
        while ($true) {
            if ($at -ge $Packet.Length) { throw 'name past the end' }
            $len = [int]$Packet[$at]
            if ($len -eq 0) { $at++; break }
            if (($len -band 0xC0) -eq 0xC0) {
                if ($next -lt 0) { $next = $at + 2 }
                $at = (($len -band 0x3F) -shl 8) -bor [int]$Packet[$at + 1]
                if (++$hops -gt 20) { throw 'name loops' }
                continue
            }
            $labels.Add([Text.Encoding]::ASCII.GetString($Packet, $at + 1, $len)); $at += 1 + $len
        }
        @{ name = ($labels -join '.').ToLowerInvariant(); next = $(if ($next -ge 0) { $next } else { $at }) }
    }
    try {
        if ((& $u16 0) -ne $Id -or -not ($Packet[2] -band 0x80)) { return $out }
        $out.rcode = [int]$Packet[3] -band 0x0F
        if ($out.rcode -ne 0) { return $out }
        $qd = & $u16 4; $an = & $u16 6; $ns = & $u16 8; $ar = & $u16 10
        $at = 12
        for ($i = 0; $i -lt $qd; $i++) { $at = (& $readName $at).next + 4 }
        $srv = New-Object System.Collections.Generic.List[object]
        for ($i = 0; $i -lt $an + $ns + $ar; $i++) {
            $n = & $readName $at; $at = $n.next
            $type = & $u16 $at; $len = & $u16 ($at + 8); $data = $at + 10
            if ($data + $len -gt $Packet.Length) { break }
            if ($type -eq 33 -and $len -ge 7) {
                $srv.Add([ordered]@{ priority = & $u16 $data; weight = & $u16 ($data + 2); port = & $u16 ($data + 4); target = (& $readName ($data + 6)).name })
            }
            elseif ($type -eq 1 -and $len -eq 4) {
                $ip = '{0}.{1}.{2}.{3}' -f $Packet[$data], $Packet[$data + 1], $Packet[$data + 2], $Packet[$data + 3]
                if (-not $out.a.ContainsKey($n.name)) { $out.a[$n.name] = @() }
                $out.a[$n.name] += $ip
            }
            $at = $data + $len
        }
        $out.srv = @($srv | Sort-Object { [int]$_.priority }, { - [int]$_.weight })
        $out.ok = $true
    }
    catch { $out.ok = $false }
    return $out
}

function global:Resolve-NimbusSrv([string] $Name, [string] $Server, [int] $Port = 53, [int] $TimeoutMs = 900) {
    <# One SRV query over UDP to the DHCP DNS server, in plain .NET: WinPE has no nslookup.exe and no Resolve-DnsName (0.9.23: before
       this every real job reported no domain controller, HANDOFF (61e)). EDNS asks for up to 1232 bytes, so a long list of domain
       controllers is not cut. Returns ConvertFrom-NimbusDnsAnswer's answer, or ok false when nothing came back in time. #>
    $id = Get-Random -Minimum 1 -Maximum 65535
    $q = New-Object System.Collections.Generic.List[byte]
    $q.AddRange([byte[]]@([byte]($id -shr 8), [byte]($id -band 0xFF), 1, 0, 0, 1, 0, 0, 0, 0, 0, 1))
    foreach ($label in $Name.TrimEnd('.').Split('.')) { $b = [Text.Encoding]::ASCII.GetBytes($label); $q.Add([byte]$b.Length); $q.AddRange($b) }
    $q.AddRange([byte[]]@(0, 0, 33, 0, 1))
    $q.AddRange([byte[]]@(0, 0, 41, 4, 0xD0, 0, 0, 0, 0, 0, 0))
    $udp = New-Object Net.Sockets.UdpClient
    try {
        $udp.Client.ReceiveTimeout = $TimeoutMs
        $udp.Connect($Server, $Port)
        [void]$udp.Send($q.ToArray(), $q.Count)
        $from = New-Object Net.IPEndPoint ([Net.IPAddress]::Any), 0
        return (ConvertFrom-NimbusDnsAnswer $udp.Receive([ref]$from) $id)
    }
    catch { return @{ ok = $false; rcode = -1; srv = @(); a = @{} } }
    finally { $udp.Close() }
}

function global:Find-NimbusDomainController([string] $Domain, [string[]] $DnsServers, [int] $DnsPort = 53, [int] $LdapPort = 389) {
    <# A domain controller for this DNS suffix, as every domain computer finds one: the SRV record _ldap._tcp.dc._msdcs.<domain>
       from the DHCP DNS server (Resolve-NimbusSrv), then a plain TCP connect to its LDAP port. A suffix below the domain (an office's
       own zone) tries its parents too, three names at most. Under 3 s; returns @{ name; address; answered; ms; domain }. #>
    $w = [Diagnostics.Stopwatch]::StartNew()
    $dc = [ordered]@{ name = ''; address = ''; answered = $false; ms = 0; domain = '' }
    try {
        $server = @($DnsServers | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' })[0]
        $parts = $Domain.Trim().TrimEnd('.').ToLowerInvariant().Split('.')
        $names = @(for ($k = 0; $k -le $parts.Count - 2 -and $k -lt 3; $k++) { ($parts[$k..($parts.Count - 1)]) -join '.' })
        foreach ($d in $names) {
            if (-not $server -or $w.Elapsed.TotalMilliseconds -gt 2000) { break }
            $r = Resolve-NimbusSrv "_ldap._tcp.dc._msdcs.$d" $server $DnsPort
            if (-not $r.ok -and $r.rcode -lt 0) { $r = Resolve-NimbusSrv "_ldap._tcp.dc._msdcs.$d" $server $DnsPort }
            $first = @($r.srv | Where-Object { $_.target })[0]
            if (-not $first) { continue }
            $dc.domain = $d; $dc.name = [string]$first.target
            $dc.address = [string]@($r.a[$dc.name])[0]
            if (-not $dc.address) { try { $dc.address = @([Net.Dns]::GetHostAddresses($dc.name) | Where-Object { $_.AddressFamily -eq 'InterNetwork' })[0].ToString() } catch { } }
            break
        }
        if ($dc.address) {
            $tcp = New-Object Net.Sockets.TcpClient
            try { $dc.answered = $tcp.ConnectAsync($dc.address, $LdapPort).Wait(1500) -and $tcp.Connected } catch { } finally { $tcp.Dispose() }
        }
    }
    catch { }
    $dc.ms = [int]$w.Elapsed.TotalMilliseconds
    Write-NimbusLog ("Network evidence: suffix {0}, domain controller {1} {2} ({3}), {4} ms" -f $Domain, $(if ($dc.name) { "$($dc.name) for $($dc.domain)" } else { 'none found' }), $dc.address, $(if ($dc.answered) { "answered on $LdapPort" } else { 'no answer' }), $dc.ms)
    return $dc
}

function Update-NimbusBootstrap($Hello) {
    <#
        A boot stick that never needs remaking for screen or bootstrap changes (Nick, 2026-10-09): the hello answer names
        the Current engine; when its bootstrap is newer than this one, its bootstrap and splash are fetched (every hash
        checked), the new splash takes over the screen, and the new bootstrap runs in this one's place. This process waits
        for it (WinPE restarts when this script ends) and ends with it. Any failure: this bootstrap carries on.
    #>
    if ($Relaunched -or -not $Hello.engine -or -not $Hello.engine.manifestUrl -or -not $Hello.engine.manifestSha256) { return }
    if ([string](Get-NimbusVariable 'NimbusBootstrapUpdate' 'true') -match '^(false|0|no)$') { return }
    try {
        $dir = Join-Path $WorkDir ("Live\{0}" -f $Hello.engine.version)
        $manifest = Save-NimbusEngineFiles $Hello.engine $dir { param($f) $f.path -like 'Bootstrap/*' -or $f.path -like 'Splash/*' }
        if (-not $manifest.bootstrap -or ([version]$manifest.bootstrap -le [version]$BootstrapVersion)) {
            Write-NimbusLog "Bootstrap $BootstrapVersion is current (engine $($Hello.engine.version) carries $(if ($manifest.bootstrap) { $manifest.bootstrap } else { 'none' }))"
            Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
            return
        }
        $newBoot = Join-Path $dir 'Bootstrap\Start-Nimbus.ps1'
        if (-not (Test-Path $newBoot)) { throw "engine $($Hello.engine.version) lists bootstrap $($manifest.bootstrap) but carries no Start-Nimbus.ps1" }
        $newSplash = Join-Path $dir 'Splash'
        Write-NimbusLog "Bootstrap $($manifest.bootstrap) from engine $($Hello.engine.version) takes over from $BootstrapVersion" 'OK'
        Write-NimbusSerial "NIMBUS BOOTSTRAP $($manifest.bootstrap)"
        Add-NimbusSplashLine "Updated the start screens to $($manifest.bootstrap)"
        if ($IsWinPE -and (Test-Path (Join-Path $newSplash 'Show-NimbusSplash.ps1'))) {
            # The new viewer draws on top, then stops the stick's (the engine's own takeover, Show-NimbusSplash -Replace).
            $old = Join-Path $(if ($ViewerDir) { $ViewerDir } else { Join-Path $ImageRoot 'Splash' }) 'Show-NimbusSplash.ps1'
            $viewerArgs = '-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "{0}" -StateFile "{1}" -Replace "{2}"' -f (Join-Path $newSplash 'Show-NimbusSplash.ps1'), $global:Nimbus.SplashFile, $old
            Start-Process -FilePath 'powershell.exe' -ArgumentList $viewerArgs -WindowStyle Hidden | Out-Null
        }
        # The serial console goes with the job: the new bootstrap opens COM1 itself.
        if ($global:Nimbus.Serial) { try { $global:Nimbus.Serial.Close() } catch { }; $global:Nimbus.Serial = $null }
        $childArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$newBoot`"", '-ConfigPath', "`"$ConfigPath`"",
            '-ImageRoot', "`"$ImageRoot`"", '-WorkDir', "`"$WorkDir`"", '-Relaunched', '-ViewerDir', "`"$newSplash`"")
        if ($Simulate) { $childArgs += '-Simulate'; $childArgs += @('-MaxWaitMinutes', [string]$MaxWaitMinutes) }
        if ($SerialOverride) { $childArgs += @('-SerialOverride', $SerialOverride) }
        $child = Start-Process -FilePath 'powershell.exe' -ArgumentList $childArgs -WindowStyle Hidden -Wait -PassThru
        Write-NimbusLog "Bootstrap $($manifest.bootstrap) ended ($($child.ExitCode))"
        exit $child.ExitCode
    }
    catch { Write-NimbusLog "Bootstrap update skipped, carrying on with $BootstrapVersion`: $($_.Exception.Message)" 'WARN' }
}

function Get-VerifiedEngine($Plan) {
    $engine = $Plan.engine
    $dir = Join-Path $WorkDir ("Engine\{0}" -f $engine.version)
    $manifest = Save-NimbusEngineFiles $engine $dir $null
    $entry = Join-Path $dir $manifest.entry
    if (-not (Test-Path $entry)) { throw "Engine entry $($manifest.entry) missing" }
    Write-NimbusLog "Engine $($manifest.version) verified ($(@($manifest.files).Count) file(s))" 'OK'
    return $entry
}

function Invoke-Engine([string] $Entry, $Plan) {
    $context = @{
        Plan    = $Plan
        Log     = { param($m, $l = 'INFO') Write-NimbusLog $m $l }
        Api     = { param($method, $path, $body) Invoke-NimbusJobApi $method $path $body }
        Event   = { param($phase, $step, $status, $percent, $message, $data) Send-NimbusEvent $phase $step $status $percent $message $data }
        LogFile = $global:Nimbus.LogFile
        IsWinPE = $IsWinPE
        Secrets = @{}
        Phase = 'winpe'
        # What Send-NimbusEvent keeps of an event's data: the engine's drivers lists stay within it (Get-NimbusDriverRowsMaxChars).
        EventDataLimit = $global:Nimbus.EventDataLimit
        EngineDir = (Split-Path $Entry)
        ApiBase = (Get-NimbusApiBase)
        JobToken = $global:Nimbus.JobToken
        CurrentSeq = { $global:Nimbus.Seq }
        # Stage first boot names the file on the Windows volume where waiting events are kept.
        SetOutboxFile = { param([string] $path) $global:Nimbus.OutboxFile = $path; Save-NimbusOutboxFile }
        TrustCertFile = $(if ($global:Nimbus.Config.trustCert) { Join-Path (Split-Path $ConfigPath) $global:Nimbus.Config.trustCert } else { $null })
        Restart = $false
        Splash = { param([hashtable] $patch) Set-NimbusSplash $patch }
        SplashState = { $global:Nimbus.Splash }
        SplashLine = { param([string] $text) Add-NimbusSplashLine $text }
        # For first boot: the viewer and its state go into the new Windows.
        SplashDir = $(if ($ViewerDir) { $ViewerDir } else { Join-Path $ImageRoot 'Splash' })
        SplashFile = $global:Nimbus.SplashFile
        # Steps IT skipped in this boot: the engine passes over them (Resolve-NimbusSkippedSteps).
        DoneSteps = @($script:itSkipped)
        # How many times this job imaged the device again after Windows' own setup broke (0.9.20): kept in the new job record, so a
        # second break waits for IT instead of imaging again forever (the disk, and so the old record, is erased by then).
        Reimaged = [int]$script:reimaged
        # B before the wipe goes back to this bootstrap's menu (0.9.21 and later): offered only for a job picked at this device's menu.
        CanUndo = [bool]$script:pickedHere
    }
    $out = @(& $Entry -Context $context)
    $script:lastFailedStep = [string]$context.FailedStepId
    $global:Nimbus.Restart = [bool]$context.Restart
    # The engine set the next start to the Nimbus Azure Boot entry for the model's Azure Boot test: kept (no Windows one-time boot over it).
    $global:Nimbus.AzureBootTest = [string]$context.AzureBootTest
    # Once a disk was erased it stays erased for this boot, whatever later tries do (Stop-NimbusCancelledJob).
    if ($context.Wiped -or $context.Target) { $script:lastWiped = $true }
    $script:lastFailure = $context.FailureReason
    $script:lastFailureTitle = $context.FailureTitle
    # B before the wipe (0.9.21, HANDOFF (58h)): the engine ended the job as "Changed at the device before the wipe"; back to the menu.
    $script:lastUndo = [bool]$context.Undo
    return ($out.Count -gt 0 -and $out[-1] -eq $true)
}

function Send-NimbusLogs {
    # On a failure the logs go to Azure at once (write-only SAS), so IT can see what happened
    # without the device: the boot image's own log and the splash's error notes. -Extra: more
    # files already made safe to send (Get-NimbusWindowsTrace's, from the disk's Windows).
    param([string[]] $Extra = @())
    try {
        $sas = Invoke-NimbusJobApi 'POST' 'logsas' @{}
        $u = [Uri]$sas.uploadUrl
        $base = $u.GetLeftPart([UriPartial]::Path).TrimEnd('/')
        $files = @(Get-ChildItem (Split-Path $global:Nimbus.LogFile) -Filter '*.log' -File -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
        if (Test-Path "$($global:Nimbus.SplashFile).viewer.log") { $files += "$($global:Nimbus.SplashFile).viewer.log" }
        $files += @($Extra | Where-Object { $_ -and [IO.File]::Exists($_) -and $files -notcontains $_ })
        foreach ($f in $files) {
            $copy = "$f.upload"; Copy-Item $f $copy -Force
            Invoke-WebRequest -Method Put -Uri ($base + '/' + (Split-Path $f -Leaf) + $u.Query) -InFile $copy -Headers @{ 'x-ms-blob-type' = 'BlockBlob' } `
                -ContentType 'text/plain' -UseBasicParsing -TimeoutSec 120 | Out-Null
            Remove-Item $copy -Force
        }
        Write-NimbusLog "Uploaded $($files.Count) log file(s) for IT"
        return $true
    }
    catch { Write-NimbusLog "Could not upload the logs: $($_.Exception.Message)" 'WARN'; return $false }
}

function Wait-ForIT([string] $Reason, [string] $Title) {
    # Needs attention: hold here until IT sends retry, skip or abort from ServiceNow. The splash
    # says where it stopped in words; the error itself is in the splash log and in ServiceNow.
    Write-NimbusSerial "NIMBUS FAILED $Reason"
    Write-NimbusLog "Needs attention: $Reason. Waiting for IT (retry, skip, abort) from ServiceNow." 'ERROR'
    $jobUrl = if ($script:plan -and $script:plan.links) { $script:plan.links.job } else { $null }
    if (-not $Title) { $Title = 'Getting ready' }
    $logsSent = $(if ($global:Nimbus.JobId) { Send-NimbusLogs } else { $true })
    $where = $Title.Substring(0, 1).ToLowerInvariant() + $Title.Substring(1)
    Set-NimbusSplash @{ state = 'attention'; subtitle = 'Paused, needs attention'; title = 'Needs attention'
        detail = "Setup stopped while **$where**. Nothing is lost. IT has been notified and can retry or skip this step remotely."
        notice = (Join-NimbusText (Get-NimbusVariable 'NimbusAttentionNotice' 'It is safe to leave this device on. It waits here until IT responds.') (Get-NimbusVariable 'NimbusSupportText' ''))
        eta = 'Waiting for IT'; creep = $null; attentionUrl = $jobUrl; gateNote = 'Sign-in stays locked until IT retries or skips the failed step.' }
    if ($Simulate) { return 'abort' }
    $refused = 0
    while ($true) {
        Start-Sleep -Seconds 15
        Confirm-NimbusSplash
        if ($global:Nimbus.Outbox.Count) { Send-NimbusBootOutbox }
        $resp = $null; $status = $null
        try { $resp = Invoke-NimbusJobApi 'GET' 'control' $null; $reached = $true } catch { $reached = $false; $status = $_.Exception.Data['Status'] }
        $answer = Resolve-NimbusWaitAnswer $resp $status $refused
        $c = $answer.command; $refused = $answer.refused
        # A failure with the network down could not send its logs: they go as soon as ServiceNow answers again.
        if (-not $logsSent -and $reached) { $logsSent = Send-NimbusLogs }
        if ($c -ne 'none') { Write-NimbusLog "IT sent: $c$(if ($status) { " (ServiceNow answered $status)" })"; return $c }
    }
}

function global:Resolve-NimbusSkippedSteps {
    <# The steps IT skipped in this boot, for the next run of the engine (its DoneSteps, which it passes over). Skip on a failed
       step adds that step; any other answer, or a failure outside a step, leaves the list as it was. Before 0.9.8 a Skip in the
       boot image ran the job again with the same step, so it failed the same way again (lab, 2026-11-05: IMG0001189's BIOS step). #>
    param($Skipped, [string] $Decision, [string] $FailedStep)
    $list = @($Skipped | Where-Object { $_ })
    if ($Decision -eq 'skip' -and $FailedStep -and $list -notcontains $FailedStep) { $list += $FailedStep }
    return , $list
}

function global:Resolve-NimbusWaitAnswer {
    <#
        One answer to the control call while the device waits for IT: the command to act on, and the refusals in a row so far.
        A job cancelled in ServiceNow ends on the device (laptop, 2026-10-12: a cancelled device kept waiting forever): ServiceNow
        says cancelled, or refuses the job (401, 403, 404, 410: its token is gone) three times in a row. A network error or a
        5xx is not a refusal and leaves the count as it was. The engine has the same rules as Resolve-NimbusControl (NimbusSteps.psm1, first boot); a test keeps them equal.
    #>
    param($Response, $Status, [int] $Refused = 0)
    if ($null -ne $Status -and "$Status" -match '^\d+$' -and [int]$Status -in 401, 403, 404, 410) {
        $n = $Refused + 1
        return @{ command = $(if ($n -ge 3) { 'cancelled' } else { 'none' }); refused = $n }
    }
    if ($null -eq $Response) { return @{ command = 'none'; refused = $Refused } }
    $c = [string]$Response.command
    if ([string]$Response.state -eq 'cancelled' -or $c -eq 'cancelled') { $c = 'cancelled' }
    if ($c -notin 'retry', 'skip', 'abort', 'cancelled') { $c = 'none' }
    return @{ command = $c; refused = 0 }
}

function Stop-NimbusCancelledJob([string] $Decision) {
    # The job is over (IT aborted it, or it was cancelled in ServiceNow): say plainly what happens next, then do it. Before the
    # wipe the old Windows is still there, so the device restarts; after it there is nothing to start, so it turns off.
    $why = $(if ($Decision -eq 'abort') { 'IT stopped this job in ServiceNow.' } else { 'This job was cancelled in ServiceNow.' })
    $wiped = [bool]$script:lastWiped
    Write-NimbusLog "$why Disk erased: $wiped" 'WARN'
    Write-NimbusSerial "NIMBUS CANCELLED wiped=$wiped"
    if ($wiped) {
        Set-NimbusSplash @{ state = 'attention'; subtitle = 'Job cancelled'; title = 'Job cancelled'; eta = 'Turning off'; creep = $null; attentionUrl = $null; gateNote = ''
            detail = "$why This device has no Windows now. Start it again from the USB stick to image it."; notice = 'This device turns off in 60 seconds.' }
    }
    else {
        Set-NimbusSplash @{ state = 'attention'; subtitle = 'Job cancelled'; title = 'Job cancelled'; eta = 'Restarting'; creep = $null; attentionUrl = $null; gateNote = ''
            detail = "$why Nothing was erased. Take out the USB stick: this device restarts into its old Windows."; notice = 'This device restarts in 60 seconds.' }
    }
    Start-Sleep -Seconds 60
    if ($global:Nimbus.Serial) { $global:Nimbus.Serial.Close() }
    & wpeutil.exe $(if ($wiped) { 'shutdown' } else { 'reboot' })
    while ($true) { Start-Sleep -Seconds 3600 }
}
#endregion

#region Main
# Steps IT skipped in this boot (Resolve-NimbusSkippedSteps), and the step the last engine run stopped on.
$script:itSkipped = @(); $script:lastFailedStep = $null
Open-SerialConsole
try { Start-NimbusSplash } catch { Add-Content -Path $global:Nimbus.LogFile -Value "Splash did not start: $($_.Exception.Message)" }
Write-NimbusLog "Nimbus bootstrap $BootstrapVersion ($(if ($IsWinPE) { 'WinPE' } else { 'simulation' })), config $($global:Nimbus.Config.environment)"
try { Initialize-LabTrust } catch { Write-NimbusLog "Lab trust failed: $($_.Exception.Message)" 'ERROR' }
try { [void](Add-NimbusWinPEDrivers) } catch { Write-NimbusLog "Loading drivers failed: $($_.Exception.Message)" 'WARN' }
# One pass per job: a job changed at the device before the wipe (B on the undo box, 0.9.21) comes back here for a new menu, no restart.
# (The two loops inside keep their own indentation.)
$script:lastUndo = $false; $script:menuPrefill = $null
while ($true) {
while ($true) {
    try {
        Wait-Network
        try { Repair-NimbusClock } catch { Write-NimbusLog "Clock check failed: $($_.Exception.Message)" 'WARN' }
        Add-NimbusSplashLine $(if ($global:Nimbus.ApiIndex -gt 0) { 'Connected to the backup imaging service' } else { 'Connected to ServiceNow' })
        $facts = Get-DeviceFacts
        Write-NimbusLog "Device $($facts.manufacturer) $($facts.model), serial $($facts.serial)"
        # A job this device was already running (power lost, or a USB left in): carry on with it.
        $local = $null
        if (-not $script:localChecked) { $script:localChecked = $true; $local = Find-NimbusLocalJob }
        $resumed = $local -and ((Resume-NimbusLocalJob $local) -eq 'resume')
        # A job found on this device's disk was written after its wipe.
        if ($resumed) { $script:lastWiped = $true }
        if (-not $resumed) {
            Request-Job $facts
            Send-NimbusEvent 'boot' $null 'started' 0 "Boot image $BootstrapVersion started the job" @{ mode = 'walkup' }
        }
        Set-SplashBackground
        # Cancel at the device (Esc on the splash's progress screen, boot image only) writes the cancel file for the engine, which
        # looks for it between steps. One left over from an earlier job never cancels this one; from here on it is this job's.
        Remove-Item "$($global:Nimbus.SplashFile).cancel" -Force -ErrorAction SilentlyContinue
        Set-NimbusSplash @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Getting ready'; detail = 'Downloading the imaging plan'; undo = $null; existingJob = $null; menuPrefill = $null
            notice = (Get-NimbusVariable 'NimbusNotice' 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.')
            started = (Get-Date).ToUniversalTime().ToString('o'); percent = 0; eta = ''; creep = $null; phase = 0
            gateTitle = 'What happens next'; gate = (Get-NextGate); gateNote = (Get-NimbusVariable 'NimbusNextNote' 'Optional apps install after sign-in.') }
        break
    }
    catch {
        # There is no console to fall back to: show the problem on the splash and keep trying.
        $msg = $_.Exception.Message
        Write-NimbusLog $msg 'ERROR'
        Write-NimbusSerial "NIMBUS FAILED $msg"
        Add-NimbusSplashLine "Error: $msg"
        $trouble = ''; if ($msg -like 'No network*') { try { $trouble = Get-NimbusNetworkTrouble } catch { } }
        if ($trouble) { Write-NimbusLog $trouble 'WARN' }
        $why = if ($msg -like 'No network adapter*') { (Join-NimbusText 'This device has no working network adapter. Plug the cable into the device itself, a USB-C Ethernet adapter or a dock (Wi-Fi does not work at this stage).' $trouble) }
            elseif ($msg -like 'No network address*') { (Join-NimbusText 'The network cable seems unplugged, or the network gave this device no address. Check the cable; on a dock, try the cable in the device itself.' $trouble) }
            elseif ($msg -like 'No network path*') { "This device is on a network but can't reach the imaging service." }
            elseif ($_.Exception.Data['Code'] -eq 'boot_image_outdated') { "This USB stick (boot image $BootstrapVersion) is out of date. Ask IT for the current one." }
            else { 'Something went wrong while contacting the imaging service.' }
        Set-NimbusSplash @{ state = 'attention'; subtitle = 'Could not start'; title = 'Nimbus could not start'
            detail = "$why Nothing has changed on this device."; eta = 'Trying again'; percent = 0; creep = $null
            notice = (Join-NimbusText 'This screen tries again every minute on its own.' (Get-NimbusVariable 'NimbusSupportText' '')) }
        if ($Simulate) { exit 1 }
        Start-Sleep -Seconds 60
    }
}

while ($true) {
    try {
        $plan = Invoke-NimbusJobApi 'GET' 'plan' $null
        $script:plan = $plan
        Add-NimbusVariables $plan.variables
        $device = $global:Nimbus.Splash.device.Clone()
        $device.name = $plan.device.name; $device.sequence = "$($plan.sequence.name) v$($plan.sequence.version)"
        $release = if ($plan.windows.release) { $plan.windows.release } else { $plan.windows.build }
        $device.windows = "$($plan.windows.imageName) $release".Trim()
        if ($plan.jobNumber) { $device.job = [string]$plan.jobNumber }
        Set-NimbusSplash @{ device = $device; gateTitle = 'Ready check'; gate = (Get-PlanGate $plan)
            gateNote = (Get-NimbusVariable 'NimbusGateNote' 'Sign-in opens when every check passes. Optional apps install after sign-in.'); detail = 'Downloading the Nimbus engine'
            version = "Nimbus $($plan.engine.version) | boot $BootstrapVersion" }
        Add-NimbusSplashLine "Received the plan for $($plan.sequence.name)"
        if ($plan.startedAt -and $plan.serverTime) {
            # Job start on this device's clock: the server's start shifted by our offset to the server.
            $offset = ([datetime]$plan.serverTime).ToUniversalTime() - (Get-Date).ToUniversalTime()
            Set-NimbusSplash @{ started = ([datetime]$plan.startedAt).ToUniversalTime().Subtract($offset).ToString('o') }
        }
        Write-NimbusLog "Plan: sequence $($plan.sequence.name) v$($plan.sequence.version), engine $($plan.engine.version), device name $($plan.device.name)"
        Send-NimbusEvent 'boot' 'engine-download' 'started' 0 "Downloading engine $($plan.engine.version)" @{}
        $entry = Get-VerifiedEngine $plan
        Send-NimbusEvent 'boot' 'engine-download' 'succeeded' 0 "Engine $($plan.engine.version) verified" @{}
        Add-NimbusSplashLine 'Downloaded and verified the Nimbus engine'
        $engineOk = Invoke-Engine $entry $plan
        # Changed at the device before the wipe (0.9.21, HANDOFF (58h)): nothing was erased; a new menu with the picks kept, no restart.
        if (-not $engineOk -and $script:lastUndo) {
            Write-NimbusLog "Changed at the device before the wipe: back to the menu with the picks kept ($($plan.sequence.name), $($plan.device.name))" 'OK'
            Add-NimbusSplashLine 'Went back before anything was erased'
            $script:menuPrefill = @{ sequenceId = [string]$plan.sequence.id; site = [string]$plan.device.site; name = [string]$plan.device.name }
            $global:Nimbus.JobId = $null; $global:Nimbus.JobToken = $null
            $script:itSkipped = @(); $script:lastFailedStep = $null; $script:lastUndo = $false
            break
        }
        if ($engineOk) {
            Write-NimbusLog 'Job finished in the boot image' 'OK'
            Write-NimbusSerial 'NIMBUS ENGINE DONE'
            Wait-NimbusOutbox $(if ($Simulate) { 5 } else { 30 })
            if ($Simulate) { exit 0 }
            if ($global:Nimbus.Restart) {
                Write-NimbusSerial 'NIMBUS RESTARTING'
                # Long enough to read the screen, short enough not to waste time (a variable); a countdown, not a sudden restart (Nick, 2026-10-12).
                $delay = [math]::Max(0, [int](Get-NimbusVariable 'NimbusRestartDelaySeconds' 10))
                if ($global:Nimbus.AzureBootTest) {
                    Set-NimbusSplash @{ title = 'Testing Azure Boot on this model'; detail = "Windows is installed. Restarting in **{countdown}** through Nimbus Azure Boot, once, to prove it works on this model. Windows starts by itself after it, in about 2 minutes."
                        countdownSeconds = $delay; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($delay).ToString('o') }
                }
                else {
                    Set-NimbusSplash @{ title = 'Restarting into Windows'; detail = 'Windows is installed. Restarting in **{countdown}**; setup carries on by itself afterwards.'
                        countdownSeconds = $delay; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($delay).ToString('o') }
                }
                Write-NimbusLog "Restarting into Windows in $delay seconds$(if ($global:Nimbus.AzureBootTest) { " through $($global:Nimbus.AzureBootTest) (Azure Boot test)" })"
                # ServiceNow has the screen's percent before the restart (laptop, 2026-10-15: never more than 1 apart).
                try { Send-NimbusEvent 'boot' $null 'progress' ([int]$global:Nimbus.Splash.percent) "Restarting into Windows in $delay seconds" @{} } catch { }
                if (-not $global:Nimbus.AzureBootTest) { [void](Set-NimbusBootToWindows) }
                # This log lives in the boot image's memory: it goes along to Windows, where first
                # boot uploads it with its own (drivers loaded, a resumed job, the network).
                if ($global:Nimbus.OutboxFile) {
                    try {
                        $logs = Join-Path (Split-Path $global:Nimbus.OutboxFile) 'Logs'
                        New-Item -ItemType Directory -Force -Path $logs | Out-Null
                        Copy-Item $global:Nimbus.LogFile $logs -Force
                    }
                    catch { Write-NimbusLog "Could not keep the boot image log: $($_.Exception.Message)" 'WARN' }
                }
                Start-Sleep -Seconds $delay
                if ($global:Nimbus.Serial) { $global:Nimbus.Serial.Close() }
                & wpeutil.exe reboot
            }
            # No restart step: stay on the splash. Exiting would end winpeshl and restart WinPE.
            Set-NimbusSplash @{ title = 'Finished'; detail = 'This job ran in the boot image only. You can turn the device off.'; eta = 'Done'; creep = $null }
            while ($true) { Start-Sleep -Seconds 60; if ($global:Nimbus.Outbox.Count) { Send-NimbusBootOutbox } }
        }
        $reason = if ($script:lastFailure) { $script:lastFailure } else { 'An engine step failed' }
        $title = $script:lastFailureTitle
    }
    catch {
        $reason = $_.Exception.Message
        $title = 'Getting ready'
        Write-NimbusLog $reason 'ERROR'
        Add-NimbusSplashLine "Error: $reason"
        Send-NimbusEvent 'boot' $null 'failed' $null $reason @{}
    }
    $decision = Wait-ForIT $reason $title
    # Skip: the job runs again without the step that stopped it (first boot does the same with its own list).
    $before = @($script:itSkipped).Count
    $script:itSkipped = Resolve-NimbusSkippedSteps $script:itSkipped $decision $script:lastFailedStep
    if (@($script:itSkipped).Count -gt $before) {
        Write-NimbusLog "IT skipped step $($script:lastFailedStep): the job runs again without it"
        try { Send-NimbusEvent 'boot' $script:lastFailedStep 'skipped' $null 'Skipped by IT; the boot image runs the job again without this step' @{ skippedBy = 'it' } } catch { }
    }
    $script:lastFailedStep = $null
    if ($decision -in 'abort', 'cancelled') {
        if ($Simulate) { exit 1 }
        Stop-NimbusCancelledJob $decision
    }
}
}
#endregion
