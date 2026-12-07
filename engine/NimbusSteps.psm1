#Requires -Version 5.1
<#
    Nimbus engine step handlers and the helpers they use. Loaded by Invoke-NimbusEngine.ps1.
    Every handler takes (Step, Context) and returns @{ Message; Data }, or throws to fail the step.
    Destructive handlers call Assert-NimbusWinPE first: they never run on a full Windows install.
    Helpers with no side effects (disk choice, image choice, unattend and diskpart text) are
    exported so lab/tests can check them on any machine.
    Windows PowerShell 5.1 only.
#>
$ErrorActionPreference = 'Stop'

#region Guards and shared helpers
function Assert-NimbusWinPE {
    $mininT = Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Control\MiniNT'
    if (-not $mininT -or $env:SystemDrive -ne 'X:') {
        throw 'Refusing to run a destructive step outside the Nimbus boot image (WinPE).'
    }
}

function Assert-NimbusFirstBoot($Context) {
    # First-boot steps change the running Windows: only on a device being imaged (the job file is
    # there), never on a machine that merely loaded this module.
    if (-not $Context.FirstBoot -or -not (Test-Path (Join-Path $env:ProgramData 'Nimbus\job.json'))) {
        throw 'This step runs at first boot only, on a device being imaged.'
    }
}

function Assert-NimbusPhase($Context) {
    # For steps that run in either phase: the boot image guard, or the first-boot guard.
    if ($Context.FirstBoot) { Assert-NimbusFirstBoot $Context } else { Assert-NimbusWinPE }
}

function Get-NimbusParam($Step, [string] $Name, $Default) {
    if ($Step.params -and $null -ne $Step.params.$Name) { return $Step.params.$Name }
    return $Default
}
#endregion

#region Task sequence variables
<#
    ServiceNow sends plan.variables: its global defaults, the task sequence's and the job's,
    already merged. Step params use {{Name}} or {{Name|default}}; a whole value that is one
    {{Name}} keeps the variable's type (a number, true or false, a list). Steps may carry a
    "when" condition on variables. The engine adds what the job and the device know (built-in
    names below, filled only where the plan has not set them), and handlers may add more. Names
    ignore case. Variables are shown and logged: never put a secret in one.
#>
$script:VarPattern = '\{\{\s*([A-Za-z_][\w.]*)\s*(?:\|([^}]*))?\}\}'

function Get-NimbusVariableTable($Plan) {
    $vars = @{}
    if ($Plan.variables) {
        if ($Plan.variables -is [System.Collections.IDictionary]) { foreach ($k in $Plan.variables.Keys) { $vars[[string]$k] = $Plan.variables[$k] } }
        else { foreach ($p in $Plan.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value } }
    }
    $builtin = [ordered]@{
        JobId = $Plan.jobId; JobNumber = $Plan.jobNumber; DeviceName = $Plan.device.name; Serial = $Plan.device.serial
        SequenceName = $Plan.sequence.name; SequenceVersion = $Plan.sequence.version; Finish = $Plan.finish
        ImageName = $Plan.windows.imageName; WindowsBuild = $Plan.windows.build; WindowsRelease = $Plan.windows.release
    }
    foreach ($k in $builtin.Keys) { if ($null -ne $builtin[$k] -and -not $vars.ContainsKey($k)) { $vars[$k] = $builtin[$k] } }
    return $vars
}

function Get-NimbusDeviceVariables {
    # What the device is, for conditions such as "only on Dell" or "only on laptops".
    $cs = Get-CimInstance Win32_ComputerSystem
    $product = Get-CimInstance Win32_ComputerSystemProduct
    $chassis = @((Get-CimInstance Win32_SystemEnclosure -ErrorAction SilentlyContinue | Select-Object -First 1).ChassisTypes | ForEach-Object { [int]$_ })
    $laptop = @($chassis | Where-Object { $_ -in 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32 }).Count -gt 0
    $vendor = Get-NimbusBiosVendor ([string]$cs.Manufacturer)
    return @{
        Manufacturer = ([string]$cs.Manufacturer).Trim(); Model = ([string]$cs.Model).Trim()
        ModelName = $(if ($vendor -eq 'lenovo' -and $product.Version) { ([string]$product.Version).Trim() } else { ([string]$cs.Model).Trim() })
        Vendor = $(if ($vendor) { $vendor } else { 'other' }); FormFactor = $(if ($laptop) { 'laptop' } else { 'desktop' })
        MemoryGB = [math]::Round($cs.TotalPhysicalMemory / 1GB)
        VirtualMachine = $(if (Test-NimbusVirtualMachine ([string]$cs.Manufacturer) ([string]$cs.Model)) { 'true' } else { 'false' })
    }
}

function Test-NimbusVirtualMachine([string] $Manufacturer, [string] $Model) {
    <# A virtual machine, by its make and model (Nick, 2026-11-06: "VMs should auto skip blocks ... as they wont have access to SNOW"):
       steps that need real hardware (BitLocker, the Azure Boot entry) skip themselves there, so nobody has to press Skip. A Surface is
       "Microsoft Corporation" too, but never "Virtual Machine". #>
    $m = "$Manufacturer $Model"
    if ($Manufacturer -match '(?i)microsoft' -and $Model -match '(?i)virtual machine') { return $true }
    return [bool]($m -match '(?i)vmware|virtualbox|innotek|qemu|\bkvm\b|\bxen\b|parallels|bochs|bhyve|openstack|amazon ec2|google compute engine|cloud hypervisor')
}

function Get-NimbusVariableValue($Match, [hashtable] $Variables) {
    $name = $Match.Groups[1].Value
    if ($Variables.ContainsKey($name) -and $null -ne $Variables[$name] -and [string]$Variables[$name] -ne '') { return $Variables[$name] }
    if ($Match.Groups[2].Success) { return $Match.Groups[2].Value }
    throw "Task sequence variable '$name' is not set"
}

function Resolve-NimbusValue($Value, [hashtable] $Variables) {
    if ($null -eq $Value) { return $null }
    if ($Value -is [string]) {
        $whole = [regex]::Match($Value, "^$script:VarPattern$")
        if ($whole.Success) { return Get-NimbusVariableValue $whole $Variables }
        if ($Value -notmatch '\{\{') { return $Value }
        $evaluator = [System.Text.RegularExpressions.MatchEvaluator] { param($m) [string](Get-NimbusVariableValue $m $Variables) }
        return [regex]::Replace($Value, $script:VarPattern, $evaluator)
    }
    if ($Value -is [System.Collections.IDictionary]) {
        $h = @{}; foreach ($k in $Value.Keys) { $h[$k] = Resolve-NimbusValue $Value[$k] $Variables }; return $h
    }
    if ($Value -is [System.Management.Automation.PSCustomObject]) {
        $h = @{}; foreach ($p in $Value.PSObject.Properties) { $h[$p.Name] = Resolve-NimbusValue $p.Value $Variables }; return $h
    }
    if ($Value -is [System.Collections.IList]) { return , @(foreach ($v in $Value) { Resolve-NimbusValue $v $Variables }) }
    return $Value
}

function Get-NimbusMember($Object, [string] $Name) {
    # A key or property by name, never a .NET method: $h.equals on a hashtable without an "equals"
    # key returns the Equals method, which once made every "in" and "match" test an equals test.
    if ($null -eq $Object) { return $null }
    if ($Object -is [System.Collections.IDictionary]) { if ($Object.Contains($Name)) { return $Object[$Name] }; return $null }
    $p = $Object.PSObject.Properties[$Name]
    if ($p -and $p.MemberType -match 'Property') { return $p.Value }
    return $null
}

function Test-NimbusCondition($When, [hashtable] $Variables) {
    <#
        A step runs when its condition holds. A condition is one test, a list of tests (all must
        hold), { "any": [...] } or { "all": [...] }. A test names a variable ("var") and one of
        equals, notEquals, match (regular expression), in (a list) or exists (true or false).
        Comparisons ignore case.
    #>
    if ($null -eq $When) { return $true }
    if ($When -is [System.Collections.IList]) {
        foreach ($w in $When) { if (-not (Test-NimbusCondition $w $Variables)) { return $false } }
        return $true
    }
    $m = @{}; foreach ($k in 'any', 'all', 'var', 'exists', 'equals', 'notEquals', 'match', 'in') { $m[$k] = Get-NimbusMember $When $k }
    if ($null -ne $m.any) { foreach ($w in @($m.any)) { if (Test-NimbusCondition $w $Variables) { return $true } }; return $false }
    if ($null -ne $m.all) { return (Test-NimbusCondition @($m.all) $Variables) }
    $name = [string]$m.var
    if (-not $name) { throw 'A step condition needs "var"' }
    $has = $Variables.ContainsKey($name) -and $null -ne $Variables[$name] -and [string]$Variables[$name] -ne ''
    $value = if ($has) { [string]$Variables[$name] } else { '' }
    if ($null -ne $m.exists) { return ($has -eq [bool]$m.exists) }
    if ($null -ne $m.equals) { return ($value -eq [string]$m.equals) }
    if ($null -ne $m.notEquals) { return ($value -ne [string]$m.notEquals) }
    if ($null -ne $m.match) { return ($value -match [string]$m.match) }
    if ($null -ne $m.in) { return (@($m.in | ForEach-Object { [string]$_ }) -contains $value) }
    throw "The condition on '$name' needs equals, notEquals, match, in or exists"
}

function Resolve-NimbusStep($Step, [hashtable] $Variables) {
    # The step as the handler sees it: params and wording with variables filled in.
    $s = @{}
    $props = if ($Step -is [System.Collections.IDictionary]) { $Step.Keys } else { $Step.PSObject.Properties.Name }
    foreach ($k in $props) { $s[$k] = $Step.$k }
    $s.params = Resolve-NimbusValue $Step.params $Variables
    if ($null -eq $s.params) { $s.params = @{} }
    foreach ($k in 'name', 'title', 'detail', 'done') { if ($null -ne $Step.$k) { $s[$k] = [string](Resolve-NimbusValue $Step.$k $Variables) } }
    return $s
}
#endregion

#region Shared helpers

# Microsoft's Windows ESD hosts serve no valid HTTPS (their CDN presents a fallback certificate).
# Decision 2026-10-01: plain HTTP is allowed from these hosts only, and only with a pinned hash
# from ServiceNow, which arrives over HTTPS. Windows Update works the same way.
$script:MicrosoftEsdHosts = @('dl.delivery.mp.microsoft.com', '*.dl.delivery.mp.microsoft.com')

function Test-NimbusDownloadAllowed {
    <# HTTPS anywhere; HTTP only to a host on -AllowHttpHosts (exact name, or *.suffix). #>
    param([Parameter(Mandatory)] [string] $Uri, [string[]] $AllowHttpHosts)
    $u = [Uri]$Uri
    if ($u.Scheme -eq 'https') { return $true }
    if ($u.Scheme -ne 'http' -or -not $AllowHttpHosts) { return $false }
    $h = $u.Host.ToLowerInvariant()
    foreach ($allowed in $AllowHttpHosts) {
        $a = $allowed.ToLowerInvariant()
        if ($a.StartsWith('*.')) { if ($h.EndsWith($a.Substring(1)) -and $h.Length -gt $a.Length - 1) { return $true } }
        elseif ($h -eq $a) { return $true }
    }
    return $false
}

#region Power during setup
# A laptop must not sleep (idle timer or a closed lid) in the middle of setup. First boot copies
# the active power plan into a "Nimbus setup" plan with no sleep, no hibernation, no screen off and
# no lid action, and makes it active; the ready watch puts the original plan back at the end.
$script:NimbusSetupPlan = '6f8a2c34-9b1e-4d7a-8a52-3e1c0b4d9a10'

function Get-NimbusActivePowerPlan {
    $out = (& powercfg.exe /getactivescheme 2>$null) -join ' '
    if ($out -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') { return $Matches[1].ToLowerInvariant() }
    return $null
}

function Set-NimbusSetupPower {
    <# Returns the plan to restore at the end (null when the setup plan was already active). #>
    $active = Get-NimbusActivePowerPlan
    if ($active -eq $script:NimbusSetupPlan) { return $null }
    & powercfg.exe /duplicatescheme $active $script:NimbusSetupPlan 2>&1 | Out-Null
    & powercfg.exe /changename $script:NimbusSetupPlan 'Nimbus setup' 'No sleep while this device is being set up' 2>&1 | Out-Null
    foreach ($setting in 'standby-timeout-ac', 'standby-timeout-dc', 'hibernate-timeout-ac', 'hibernate-timeout-dc', 'monitor-timeout-ac', 'monitor-timeout-dc') {
        & powercfg.exe /change $setting 0 2>&1 | Out-Null
    }
    # Lid closed: do nothing (0), on AC and on battery.
    foreach ($mode in '/setacvalueindex', '/setdcvalueindex') {
        & powercfg.exe $mode $script:NimbusSetupPlan SUB_BUTTONS LIDACTION 0 2>&1 | Out-Null
    }
    & powercfg.exe /setactive $script:NimbusSetupPlan 2>&1 | Out-Null
    # /change works on the active plan: apply again now that the setup plan is the active one.
    foreach ($setting in 'standby-timeout-ac', 'standby-timeout-dc', 'hibernate-timeout-ac', 'hibernate-timeout-dc', 'monitor-timeout-ac', 'monitor-timeout-dc') {
        & powercfg.exe /change $setting 0 2>&1 | Out-Null
    }
    if ((Get-NimbusActivePowerPlan) -ne $script:NimbusSetupPlan) { throw 'Could not switch to the Nimbus setup power plan' }
    return $active
}

function Restore-NimbusSetupPower([string] $Original) {
    if ($Original) { & powercfg.exe /setactive $Original 2>&1 | Out-Null }
    if ((Get-NimbusActivePowerPlan) -ne $script:NimbusSetupPlan) { & powercfg.exe /delete $script:NimbusSetupPlan 2>&1 | Out-Null }
}
#endregion

#region Event outbox
# Events the service cannot take right now (it is down) wait in an outbox, oldest first, and go out
# before the next event, so the job's history has no gaps and stays in order. While events are
# already waiting, each send is one quick try: an outage never slows the job down. The outbox lives
# in %ProgramData%\Nimbus\outbox.json from "Stage first boot" on, so it survives restarts.
function Save-NimbusJsonDurable([string] $Path, [string] $Json) {
    <# A state file written so a power cut leaves the old one or the new one, never a half-written one: the text goes to <path>.new
       straight to the disk (write-through, flushed), then takes the file's place, the old one kept as <path>.bak
       (Read-NimbusJsonDurable falls back to them). IMG0001160: power cut 2 s after first boot saved job.json, which Windows still
       had only in its cache; the next run could not read it and the device stopped at the sign-in notice. #>
    $new = "$Path.new"; $bak = "$Path.bak"
    $bytes = (New-Object Text.UTF8Encoding $false).GetBytes($Json)
    $fs = New-Object IO.FileStream ($new, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::WriteThrough)
    try { $fs.Write($bytes, 0, $bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() }
    if (Test-Path $Path) {
        try { [IO.File]::Replace($new, $Path, $bak) }
        catch { Copy-Item $Path $bak -Force -ErrorAction SilentlyContinue; Move-Item $new $Path -Force }
    }
    else { Move-Item $new $Path -Force }
}

function Read-NimbusJsonDurable([string] $Path) {
    # A state file Save-NimbusJsonDurable wrote: the file, else the newer copy that did not take its place yet, else the last good
    # one; $null when none reads.
    foreach ($p in $Path, "$Path.new", "$Path.bak") {
        if (-not (Test-Path $p)) { continue }
        try {
            $t = [IO.File]::ReadAllText($p).TrimStart([char]0xFEFF)
            if ($t.Trim()) { return ($t | ConvertFrom-Json) }
        }
        catch { }
    }
    return $null
}

function Read-NimbusOutbox([string] $Path) {
    $list = New-Object System.Collections.Generic.List[object]
    if ($Path) {
        $all = Read-NimbusJsonDurable $Path
        if ($null -ne $all) { foreach ($e in @($all)) { foreach ($x in @($e)) { if ($null -ne $x) { $list.Add($x) } } } }
    }
    return , $list
}

function Save-NimbusOutbox([string] $Path, $Outbox) {
    if (-not $Path) { return }
    if ($Outbox.Count) { Save-NimbusJsonDurable $Path (ConvertTo-Json -InputObject ([object[]] $Outbox.ToArray()) -Depth 10 -Compress) }
    else { Remove-Item $Path, "$Path.new", "$Path.bak" -Force -ErrorAction SilentlyContinue }
}

function Send-NimbusOutbox {
    <# Posts waiting events oldest first with $Post (param $event, [bool] $quick). Stops at the first
       one the service cannot take now and keeps it and the rest. An event the service refuses (4xx)
       is dropped: it would never go through. Returns the number sent. #>
    param($Outbox, [scriptblock] $Post, [scriptblock] $Log = { param($m) })
    # Always one quick try: the outbox is the retry, so an outage never holds up the job.
    $quick = $true
    $sent = 0
    while ($Outbox.Count) {
        $ev = $Outbox[0]
        try { & $Post $ev $quick | Out-Null; $Outbox.RemoveAt(0); $sent++ }
        catch {
            $status = $_.Exception.Data['Status']
            # A refusal (4xx) is final, except 429: the service only asks to slow down.
            if ($null -ne $status -and [int]$status -ge 400 -and [int]$status -lt 500 -and [int]$status -ne 429) {
                & $Log "Event $($ev.seq) refused ($status); dropped"
                $Outbox.RemoveAt(0)
                continue
            }
            & $Log "Event $($ev.seq) kept to send later, $($Outbox.Count) waiting: $($_.Exception.Message)"
            break
        }
    }
    return $sent
}
#endregion

function Repair-NimbusNetwork {
    <#
        Before a try again: Windows remembers a failed name lookup for up to 15 minutes, so a download that failed while the
        network was out failed again after it came back (IMG0001059, a cable pulled for 4 minutes). The lookup cache is
        cleared, and an adapter without an address or gateway asks DHCP again. Returns what it did.
    #>
    $did = @()
    try { & ipconfig.exe /flushdns | Out-Null; $did += 'cleared the name cache' } catch { }
    try {
        $gw = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = True' -ErrorAction Stop | Where-Object { $_.DefaultIPGateway })
        if (-not $gw.Count) { & ipconfig.exe /renew | Out-Null; $did += 'asked DHCP for a new address' }
    } catch { }
    return ($did -join ', ')
}

function Test-NimbusServiceReachable([string] $ApiBase, [int] $TimeoutMs = 3000) {
    # Whether the imaging service answers on its port: the quick test of "the network is back".
    if (-not $ApiBase) { return $false }
    try { $u = [Uri]$ApiBase } catch { return $false }
    $tcp = New-Object System.Net.Sockets.TcpClient
    try { $task = $tcp.ConnectAsync($u.Host, $u.Port); return ($task.Wait($TimeoutMs) -and $tcp.Connected) }
    catch { return $false }
    finally { $tcp.Dispose() }
}

function Wait-NimbusRetry([int] $Seconds, [string] $ApiBase, [scriptblock] $Reachable = { param($b) Test-NimbusServiceReachable $b }, [int] $PollSeconds = 5) {
    <# The pause before a step tries again by itself. When the imaging service could not be reached as the step failed (the
       network dropped), it is checked every 5 s and the step tries again the moment it answers (Nick, item 21: "retry the
       moment it comes back (check every 5 s), not after 5 minutes"). Otherwise the full pause. Returns 'network' when it ended
       early because the network came back, else 'waited'. #>
    $downAtFailure = -not (& $Reachable $ApiBase)
    $until = (Get-Date).AddSeconds($Seconds); $probe = (Get-Date).AddSeconds($PollSeconds)
    # In slices of a second: a cancel at the device ends the pause at once ('cancelled').
    while ((Get-Date) -lt $until) {
        Start-Sleep -Milliseconds ([int][math]::Max(0, [math]::Min(1000, ($until - (Get-Date)).TotalMilliseconds)))
        if (Test-NimbusCancelRequested) { return 'cancelled' }
        if ($downAtFailure -and ((Get-Date) -ge $probe -or (Get-Date) -ge $until)) { if (& $Reachable $ApiBase) { return 'network' }; $probe = (Get-Date).AddSeconds($PollSeconds) }
    }
    return 'waited'
}

function New-NimbusDownloadError([Exception] $Exception, [string] $Uri, $Status) {
    # What went wrong, in words IT can act on, with the host; the original stays inside.
    $hostName = ([Uri]$Uri).Host
    $web = if ($Exception -is [Net.WebException]) { $Exception } elseif ($Exception.InnerException -is [Net.WebException]) { $Exception.InnerException } else { $null }
    $kind = if ($web) { [string]$web.Status } else { '' }
    # A parallel download's pieces run elsewhere: the first failed piece's kind of failure comes as Data['Kind'].
    if (-not $kind -and $Exception.Data['Kind']) { $kind = [string]$Exception.Data['Kind'] }
    $text = if ($Status -in 404, 410) { "The download is no longer at its address (HTTP $Status) on $hostName. For Windows, Microsoft may have withdrawn this build: pick another in the task sequence" }
        elseif ($Status -in 401, 403) { "$hostName refused the download (HTTP $Status). A link may have expired: retry the step" }
        elseif ($kind -eq 'NameResolutionFailure') { "Could not find $hostName on the network (DNS). The network may block it (docs/07-network-requirements.md)" }
        elseif ($kind -in 'ConnectFailure', 'Timeout', 'ConnectionClosed', 'ReceiveFailure', 'SendFailure') { "Could not download from $hostName ($kind). The network may block it (docs/07-network-requirements.md)" }
        else { "The download from $hostName failed: $($Exception.Message)" }
    return New-Object System.Exception($text, $Exception)
}

$script:NimbusDownloadRoute = @{}
# Downloads name themselves, as curl and browsers do; .NET sends no User-Agent at all.
$script:NimbusUserAgent = 'Nimbus-Imaging/1.0 (Windows NT 10.0)'
function Get-NimbusDownloadRoute {
    <#
        How big downloads reach a host: 'direct', or 'system' (the proxy Windows names for it). Direct first, as curl does (Nick,
        2026-10-12: the old Nimbus, curl.exe, is much faster side by side on the same office network). .NET follows Windows' proxy
        settings, and in WinPE those auto-detect (WPAD): on an office network the multi-GB ESD then goes through the company's web
        proxy, which scans it, slows it to a few MB/s and drops long connections. The proxy is used only when Windows names one and
        the host cannot be reached without it. -Route forces one (variable NimbusDownloadProxy). Once per host per session.
    #>
    param([Parameter(Mandatory)] [string] $Uri, [ValidateSet('auto', 'direct', 'system')] [string] $Route = 'auto', [int] $ProbeMs = 15000)
    if ($Route -ne 'auto') { return $Route }
    $h = ([Uri]$Uri).Host.ToLowerInvariant()
    if ($script:NimbusDownloadRoute.ContainsKey($h)) { return $script:NimbusDownloadRoute[$h] }
    $named = $false
    try { $p = [Net.WebRequest]::DefaultWebProxy; $named = $p -and -not $p.IsBypassed([Uri]$Uri) -and $p.GetProxy([Uri]$Uri).AbsoluteUri -ne ([Uri]$Uri).AbsoluteUri } catch { $named = $false }
    $route = 'direct'
    if ($named) {
        # Any HTTP answer, even an error status, means the host is reachable directly; only no answer at all keeps the proxy.
        try { $r = [Net.HttpWebRequest]::Create($Uri); $r.Method = 'HEAD'; $r.Timeout = $ProbeMs; $r.Proxy = $null; $r.UserAgent = $script:NimbusUserAgent; $r.GetResponse().Dispose() }
        catch {
            $we = $_.Exception; while ($we -and -not ($we -is [Net.WebException])) { $we = $we.InnerException }
            if (-not ($we -and $we.Response)) { $route = 'system' }
        }
    }
    $script:NimbusDownloadRoute[$h] = $route
    return $route
}

function Get-NimbusTool([ValidateSet('curl', 'innoextract')] [string] $Name) {
    # The job's download test can pick WinPE's own curl.exe instead (Measure-NimbusDownloadProbe).
    if ($Name -eq 'curl' -and $script:NimbusCurlOverride -and (Test-Path $script:NimbusCurlOverride)) { return $script:NimbusCurlOverride }
    <#
        A program the engine carries, ready to run: curl.bin is Microsoft's own signed curl.exe (from Windows), innoextract.bin
        unpacks Lenovo's Inno Setup driver packs in WinPE (Nick, 2026-10-15: approved). Kept as .bin so the Server's update check,
        which wants Nimbus-signed .exe files, carries them; the engine manifest pins their hashes. Windows' own curl.exe when ours
        is missing. Returns the path, or $null.
    #>
    if ($Name -eq 'innoextract') {
        # 64-bit innoextract with its libraries (MSYS2), one zip: WinPE runs no 32-bit programs, and the official innoextract
        # build is 32-bit (VM run 2026-10-16: "side-by-side configuration is incorrect"). Unpacked to its own folder per call.
        $zip = Join-Path $PSScriptRoot 'innoextract-win64.zip'
        if (-not (Test-Path $zip)) { return $null }
        $dir = Join-Path $env:TEMP ('NimbusTools\' + [guid]::NewGuid().ToString('N').Substring(0, 8))
        Expand-NimbusZip $zip $dir | Out-Null
        $exe = Join-Path $dir 'innoextract.exe'
        if (Test-Path $exe) { return $exe }
        return $null
    }
    $bin = Join-Path $PSScriptRoot "$Name.bin"
    if (-not (Test-Path $bin)) {
        $sys = Join-Path $env:SystemRoot "System32\$Name.exe"
        if (Test-Path $sys) { return $sys }
        return $null
    }
    # Its own copy per call: the Windows download and the driver pack download run at the same time, and one copy was locked by
    # the other's running curl (VM run 2026-10-16: "being used by another process", a 60 s retry).
    $dir = Join-Path $env:TEMP ('NimbusTools\' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $exe = Join-Path $dir "$Name.exe"
    Copy-Item $bin $exe -Force
    return $exe
}

function Save-NimbusFileCurl {
    <#
        The download as the old Nimbus did it (Nick, 2026-10-15: "Old Nimbus could download the ISO in about 3-5 minutes via curl
        on the same network"): Microsoft's curl.exe, one stream, resuming where it stopped (-C -), retrying any error (--retry-all-
        errors), dropping a connection that falls under 64 KB/s for -StallSeconds. Progress from the file's size every second;
        the hash is checked after, not inline. Throws on a curl failure or a hash mismatch (the file is deleted then).
    #>
    param([Parameter(Mandatory)] [string] $Uri, [Parameter(Mandatory)] [string] $Path, [string] $Sha256, [string] $Sha1,
          [scriptblock] $OnProgress, [int] $StallSeconds = 60, [string] $CaFile)
    $curl = Get-NimbusTool 'curl'
    if (-not $curl) { throw 'No curl.exe here' }
    $expected = $(if ($Sha256) { $Sha256 } else { $Sha1 }).ToLowerInvariant()
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $resumed = $(if (Test-Path $Path) { [long](Get-Item $Path).Length } else { [long]0 })
    $total = [long]-1
    try {
        $h = [Net.HttpWebRequest]::Create($Uri); $h.Method = 'HEAD'; $h.Timeout = 20000; $h.Proxy = $null; $h.UserAgent = $script:NimbusUserAgent
        $r = $h.GetResponse(); try { $total = [long]$r.ContentLength } finally { $r.Dispose() }
    } catch { }
    $psi = New-Object Diagnostics.ProcessStartInfo
    $psi.FileName = $curl
    $psi.Arguments = ('-L -C - --retry 10 --retry-all-errors --retry-delay 3 --connect-timeout 30 --speed-limit 65536 --speed-time {0} --ssl-revoke-best-effort -s -S -o "{1}" -w "%{{http_code}} %{{speed_download}}" "{2}"' -f $StallSeconds, $Path, $Uri)
    # A lab's own certificate authority (tests): curl uses Windows' trusted roots otherwise.
    if ($CaFile) { $psi.Arguments = "--cacert `"$CaFile`" " + $psi.Arguments }
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    $outTask = $p.StandardOutput.ReadToEndAsync(); $errTask = $p.StandardError.ReadToEndAsync()
    $next = 2; $beat = Get-Date
    while (-not $p.WaitForExit(1000)) {
        if (Test-NimbusCancelRequested) { try { $p.Kill() } catch { }; throw (New-NimbusCancelError) }
        if ($OnProgress -and $total -gt 0 -and (Test-Path $Path)) {
            $done = [long](Get-Item $Path).Length
            $pct = [int][math]::Min(99, 100 * $done / $total)
            # Every 2 percent, and at least every 5 s (Nick, 2026-10-19: the device said 12% while ServiceNow said 4%: ServiceNow
            # only hears from the device when it reports, and the ring creeps in between).
            if ($pct -ge $next -or ((Get-Date) - $beat).TotalSeconds -ge 5) { & $OnProgress $pct $done $total; $beat = Get-Date; if ($pct -ge $next) { $next = $pct - ($pct % 2) + 2 } }
        }
    }
    $p.WaitForExit()
    $code = $p.ExitCode; $out = [string]$outTask.Result; $err = ([string]$errTask.Result).Trim()
    if ($code -ne 0) {
        $ex = New-Object Exception ("curl stopped (exit {0}): {1}" -f $code, $(if ($err) { $err } else { $out }))
        if ($out -match '^(\d{3})') { $ex.Data['Status'] = [int]$Matches[1] }
        throw $ex
    }
    $algo = $(if ($Sha256) { [Security.Cryptography.SHA256]::Create() } else { [Security.Cryptography.SHA1]::Create() })
    $fs = [IO.File]::OpenRead($Path)
    try { $hash = ([BitConverter]::ToString($algo.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose(); $algo.Dispose() }
    if ($hash -ne $expected) { Remove-Item $Path -Force; throw "Hash mismatch for $(Split-Path $Path -Leaf) (curl)" }
    $size = [long](Get-Item $Path).Length
    if ($OnProgress) { & $OnProgress 100 $size $size }
    return [pscustomobject]@{ Path = $Path; Bytes = $size; Hash = $hash; Attempts = 1; ResumedFrom = $resumed; Streams = 1; Route = 'direct'; Tool = 'curl'
        CurlSpeed = $(if ($out -match '^\d{3} ([\d.]+)') { [math]::Round([double]$Matches[1] / 1MB, 1) } else { $null }) }
}

function Save-NimbusFileParallel {
    <#
        A large download in -Streams pieces at once (HTTP ranges), so a device far from the storage region still fills its
        line (Nick, 2026-10-10: one Azure storage, devices in Europe too). Each piece resumes on its own and drops a stream
        that trickles or goes silent; the whole file is hashed at the end. Where each piece got to is kept beside the file
        (<file>.parts), so the next try (the step's own retry, with a new link if need be) goes on from there instead of from
        zero. Returns $null when the host serves no ranges (the caller then downloads in one stream); throws when a piece
        cannot be finished (Data: Status, the HTTP answer when there was one; Kept, the bytes kept) or the hash does not match.
    #>
    param([Parameter(Mandatory)] [string] $Uri, [Parameter(Mandatory)] [string] $Path, [Parameter(Mandatory)] [string] $Expected,
          [Parameter(Mandatory)] [string] $Algorithm, [scriptblock] $OnProgress, [int] $Streams = 8, [long] $MinBytes = 256MB,
          [int] $StallSeconds = 120, [long] $MinBytesPerStall = 1MB, [int] $Attempts = 6, [ValidateSet('auto', 'direct', 'system')] [string] $Route = 'auto')
    $direct = (Get-NimbusDownloadRoute -Uri $Uri -Route $Route) -eq 'direct'
    # The size and whether ranges are served, from the headers alone (HEAD: nothing is downloaded twice).
    $total = [long]-1
    $probe = [Net.HttpWebRequest]::Create($Uri); $probe.Method = 'HEAD'; $probe.Timeout = 60000; $probe.UserAgent = $script:NimbusUserAgent
    if ($direct) { $probe.Proxy = $null }
    $r = $probe.GetResponse()
    try { if ([string]$r.Headers['Accept-Ranges'] -match 'bytes') { $total = [long]$r.ContentLength } } finally { $r.Dispose() }
    if ($total -lt $MinBytes -or $total -lt 2) { return $null }
    $expectedLower = $Expected.ToLowerInvariant()
    $partsFile = "$Path.parts"
    # Pieces an earlier try left for this same file (same size and hash): each goes on where it stopped.
    $plan = $null
    try {
        if ((Test-Path $partsFile) -and (Test-Path $Path) -and (Get-Item $Path).Length -eq $total) {
            $saved = [IO.File]::ReadAllText($partsFile) | ConvertFrom-Json
            if ([long]$saved.total -eq $total -and [string]$saved.expected -eq $expectedLower -and @($saved.pieces).Count) {
                $plan = @($saved.pieces | ForEach-Object { [pscustomobject]@{ from = [long]$_.from; to = [long]$_.to; pos = [long]$_.pos } })
            }
        }
    } catch { $plan = $null }
    if (-not $plan) {
        $f = [IO.File]::Create($Path); try { $f.SetLength($total) } finally { $f.Dispose() }
        $piece = [long][math]::Ceiling($total / $Streams)
        $plan = @(for ($k = 0; $k -lt $Streams; $k++) {
            $from = $k * $piece; $to = [math]::Min($total, $from + $piece) - 1
            if ($from -le $to) { [pscustomobject]@{ from = $from; to = $to; pos = $from } }
        })
    }
    $resumed = [long]0; foreach ($p in $plan) { $resumed += $p.pos - $p.from }
    $count = $plan.Count
    if ([Net.ServicePointManager]::DefaultConnectionLimit -lt ($count * 2)) { [Net.ServicePointManager]::DefaultConnectionLimit = $count * 2 }
    $shared = [hashtable]::Synchronized(@{ done = $resumed; error = $null; status = $null; kind = ''; pos = [long[]]@($plan | ForEach-Object { $_.pos }) })
    $saveParts = {
        $pieces = @(for ($k = 0; $k -lt $count; $k++) { [ordered]@{ from = $plan[$k].from; to = $plan[$k].to; pos = $shared.pos[$k] } })
        try { [IO.File]::WriteAllText($partsFile, ([ordered]@{ total = $total; expected = $expectedLower; pieces = $pieces } | ConvertTo-Json -Depth 4 -Compress)) } catch { }
    }
    $jobs = @(); $cancelled = $false
    $pool = [RunspaceFactory]::CreateRunspacePool(1, $count); $pool.Open()
    try {
        for ($k = 0; $k -lt $count; $k++) {
            if ($plan[$k].pos -gt $plan[$k].to) { continue }
            $ps = [PowerShell]::Create(); $ps.RunspacePool = $pool
            [void]$ps.AddScript({
                param($Uri, $Path, [int] $K, [long] $From, [long] $To, $Shared, [int] $StallSeconds, [long] $MinBytesPerStall, [int] $Attempts, [bool] $Direct, [string] $Agent)
                $pos = $From; $buf = New-Object byte[] (1MB)
                $out = New-Object IO.FileStream($Path, 'Open', 'Write', 'ReadWrite')
                try {
                    for ($try = 1; $pos -le $To; $try++) {
                        $req = $null; $resp = $null; $tryFrom = $pos
                        try {
                            # The read timeout is the stall limit too: a server that goes silent is left after -StallSeconds.
                            $req = [Net.HttpWebRequest]::Create($Uri); $req.Timeout = 60000; $req.ReadWriteTimeout = [math]::Max(5, $StallSeconds) * 1000
                            if ($Direct) { $req.Proxy = $null }
                            $req.UserAgent = $Agent
                            $req.AddRange($pos, $To)
                            $resp = $req.GetResponse()
                            if ([int]$resp.StatusCode -ne 206) { throw "The host answered $([int]$resp.StatusCode) to a range" }
                            $in = $resp.GetResponseStream(); [void]$out.Seek($pos, 'Begin')
                            $w = [Diagnostics.Stopwatch]::StartNew(); $wFrom = $pos
                            while ($pos -le $To -and ($n = $in.Read($buf, 0, [int][math]::Min([long]$buf.Length, $To + 1 - $pos))) -gt 0) {
                                $out.Write($buf, 0, $n); $pos += $n; $Shared.pos[$K] = $pos
                                [Threading.Monitor]::Enter($Shared.SyncRoot); try { $Shared.done += [long]$n } finally { [Threading.Monitor]::Exit($Shared.SyncRoot) }
                                if ($w.Elapsed.TotalSeconds -ge $StallSeconds) {
                                    if (($pos - $wFrom) -lt $MinBytesPerStall) { $req.Abort(); throw 'trickling' }
                                    $w.Restart(); $wFrom = $pos
                                }
                            }
                            if ($pos -le $To) { throw "The connection ended at $pos" }
                        }
                        catch {
                            # A refusal or a missing file (a 4xx other than a timeout or throttling) is final at once: trying again changes nothing.
                            $we = $_.Exception; while ($we -and -not ($we -is [Net.WebException])) { $we = $we.InnerException }
                            $st = $null; if ($we -and $we.Response) { try { $st = [int]$we.Response.StatusCode } catch { } }
                            $final = $null -ne $st -and $st -ge 400 -and $st -lt 500 -and $st -notin 408, 429
                            # Only tries that got nothing count (0.14.32, IMG0001418: pieces at MEX downloaded well between drops, used up their
                            # six tries in 7 to 9 minutes and ended every try at about 70%): one that brought at least -MinBytesPerStall starts
                            # the count again, so a piece only gives up when it is truly stuck.
                            if (-not $final -and ($pos - $tryFrom) -ge $MinBytesPerStall) { $try = 0 }
                            if ($final -or $try -ge $Attempts) {
                                if (-not $Shared.error) { $Shared.status = $st; $Shared.kind = $(if ($we) { [string]$we.Status } else { '' }); $Shared.error = "Piece $From-$To`: $($_.Exception.Message)" }
                                return
                            }
                            Start-Sleep -Seconds ([math]::Min(30, [math]::Max(2, 5 * $try)))
                        }
                        finally { if ($resp) { $resp.Dispose() } }
                    }
                }
                finally { $out.Dispose() }
            }).AddArgument($Uri).AddArgument($Path).AddArgument($k).AddArgument($plan[$k].pos).AddArgument($plan[$k].to).AddArgument($shared).AddArgument($StallSeconds).AddArgument($MinBytesPerStall).AddArgument($Attempts).AddArgument($direct).AddArgument($script:NimbusUserAgent)
            $jobs += @{ PS = $ps; Handle = $ps.BeginInvoke() }
        }
        # Progress from this thread (the pieces only count bytes), every 2 percent as in one stream; the pieces' places every 5 s.
        $next = 2; $saveTick = [Diagnostics.Stopwatch]::StartNew()
        while (@($jobs | Where-Object { -not $_.Handle.IsCompleted }).Count) {
            Start-Sleep -Milliseconds 500
            # Cancelled at the device: the pieces are told to stop and left (a read can block until its timeout); the device restarts.
            if (Test-NimbusCancelRequested) { $cancelled = $true; foreach ($j in $jobs) { try { [void]$j.PS.BeginStop($null, $null) } catch { } }; throw (New-NimbusCancelError) }
            $pct = [int](100 * $shared.done / $total)
            if ($OnProgress -and $pct -ge $next) { & $OnProgress $pct $shared.done $total; $next = $pct - ($pct % 2) + 2 }
            if ($saveTick.Elapsed.TotalSeconds -ge 5) { & $saveParts; $saveTick.Restart() }
        }
        # The other pieces finish what they hold even when one failed: what they bring is kept for the next try.
        foreach ($j in $jobs) { try { [void]$j.PS.EndInvoke($j.Handle) } catch { if (-not $shared.error) { $shared.error = $_.Exception.Message } } }
    }
    finally { if (-not $cancelled) { foreach ($j in $jobs) { $j.PS.Dispose() }; $pool.Close(); $pool.Dispose() }; & $saveParts }
    if ($shared.error) {
        $kept = [long]0; for ($k = 0; $k -lt $count; $k++) { $kept += $shared.pos[$k] - $plan[$k].from }
        $ex = New-Object Exception "Parallel download failed: $($shared.error)"
        $ex.Data['Status'] = $shared.status; $ex.Data['Kept'] = $kept; $ex.Data['Kind'] = $shared.kind
        throw $ex
    }
    $algo = if ($Algorithm -eq 'SHA1') { [Security.Cryptography.SHA1]::Create() } else { [Security.Cryptography.SHA256]::Create() }
    $fs = [IO.File]::OpenRead($Path)
    try { $hash = ([BitConverter]::ToString($algo.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose(); $algo.Dispose() }
    Remove-Item $partsFile -Force -ErrorAction SilentlyContinue
    if ($hash -ne $expectedLower) { Remove-Item $Path -Force; throw "Hash mismatch for $(Split-Path $Path -Leaf) (parallel download)" }
    if ($OnProgress) { & $OnProgress 100 $total $total }
    return [pscustomobject]@{ Path = $Path; Bytes = $total; Hash = $hash; Attempts = 1; ResumedFrom = $resumed; Streams = $count; Route = $(if ($direct) { 'direct' } else { 'system' }) }
}

function Save-NimbusFile {
    <#
        Downloads to -Path while hashing the stream, so a multi-GB file is read once. HTTPS only,
        except hosts on -AllowHttpHosts. -OnProgress gets (percent, bytes, total) at most every 2
        percent. A dropped connection picks up where it stopped (HTTP range, as Microsoft's and
        the makers' download hosts serve) up to -Attempts times, or starts over where ranges are not
        served; a 4xx is final. A hash mismatch deletes the file and starts once more from scratch,
        then throws. Returns Path, Bytes, Hash, Attempts and ResumedFrom (bytes kept on resuming).
        A connection that trickles (under -MinBytesPerStall in -StallSeconds) is dropped and resumed like a cut one:
        NIMTEST-02 sat at under 2% of a Windows download for 74 minutes, every read just inside the read timeout.
    #>
    param([Parameter(Mandatory)] [string] $Uri, [Parameter(Mandatory)] [string] $Path,
          [string] $Sha256, [string] $Sha1, [scriptblock] $OnProgress, [string[]] $AllowHttpHosts,
          [int] $Attempts = 6, [int] $StallSeconds = 120, [long] $MinBytesPerStall = 1MB,
          # Large files come in this many pieces at once (Save-NimbusFileParallel); 1 means one stream.
          [int] $Parallel = 8, [long] $ParallelMinBytes = 256MB,
          # Direct, or through the proxy Windows names (Get-NimbusDownloadRoute; auto tries direct first).
          [ValidateSet('auto', 'direct', 'system')] [string] $Route = 'auto',
          # One plain stream first, as the old Nimbus's curl (Nick, 2026-10-12: 8 range pieces ran at 6 to 8 MB/s on the office
          # network, where curl is much faster side by side). Kept when it reaches -SingleFirstMBps within -SingleFirstSeconds;
          # else it is dropped and the pieces take over. 0 turns it off. -SpeedCheck* is that check (one stream only).
          [double] $SingleFirstMBps = 0, [int] $SingleFirstSeconds = 12, [double] $SpeedCheckMBps = 0, [int] $SpeedCheckSeconds = 12,
          # auto: curl.exe first (Save-NimbusFileCurl), this downloader only when curl is missing or fails. dotnet: this one only.
          [ValidateSet('auto', 'curl', 'dotnet')] [string] $Tool = 'dotnet', [string] $CurlCaFile)
    if (-not (Test-NimbusDownloadAllowed -Uri $Uri -AllowHttpHosts $AllowHttpHosts)) {
        throw "Refusing a non-HTTPS download: $(([Uri]$Uri).Host)"
    }
    if ($Sha256) { $expected = $Sha256; $newAlgo = { [Security.Cryptography.SHA256]::Create() } }
    elseif ($Sha1) { $expected = $Sha1; $newAlgo = { [Security.Cryptography.SHA1]::Create() } }
    else { throw 'Refusing a download with no hash to check' }
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    Assert-NimbusNotCancelled
    $curlProblem = $null
    if ($Tool -ne 'dotnet' -and (Get-NimbusTool 'curl')) {
        try { return (Save-NimbusFileCurl -Uri $Uri -Path $Path -Sha256 $Sha256 -Sha1 $Sha1 -OnProgress $OnProgress -CaFile $CurlCaFile) }
        catch {
            # Cancelled at the device: no other way is tried.
            if (Test-NimbusCancelRequested) { throw }
            $st = $_.Exception.Data['Status']
            if ($null -ne $st -and [int]$st -ge 400 -and [int]$st -lt 500 -and [int]$st -notin 408, 429) { throw (New-NimbusDownloadError $_.Exception $Uri ([int]$st)) }
            if ($Tool -eq 'curl') { throw }
            $curlProblem = $_.Exception.Message
            Remove-Item $Path, "$Path.parts" -Force -ErrorAction SilentlyContinue
        }
    }
    $singleRate = $null
    # Pieces an earlier try left (.parts) go on as pieces; otherwise one plain stream gets the first chance.
    if ($Parallel -gt 1 -and $SingleFirstMBps -gt 0 -and -not (Test-Path "$Path.parts")) {
        try {
            $one = Save-NimbusFile -Uri $Uri -Path $Path -Sha256 $Sha256 -Sha1 $Sha1 -OnProgress $OnProgress -AllowHttpHosts $AllowHttpHosts -Attempts $Attempts `
                -StallSeconds $StallSeconds -MinBytesPerStall $MinBytesPerStall -Parallel 1 -Route $Route -SpeedCheckMBps $SingleFirstMBps -SpeedCheckSeconds $SingleFirstSeconds
            $one | Add-Member -NotePropertyName SingleFirst -NotePropertyValue 'kept' -Force
            return $one
        }
        catch {
            if ($null -eq $_.Exception.Data['TooSlow'] -or (Test-NimbusCancelRequested)) { throw }
            $singleRate = [double]$_.Exception.Data['TooSlow']
            Remove-Item $Path -Force -ErrorAction SilentlyContinue
        }
    }
    if ($Parallel -gt 1) {
        # Pieces at once when the host serves ranges; anything wrong there falls back to one stream below.
        try {
            $p = Save-NimbusFileParallel -Uri $Uri -Path $Path -Expected $expected -Algorithm $(if ($Sha256) { 'SHA256' } else { 'SHA1' }) -OnProgress $OnProgress `
                -Streams $Parallel -MinBytes $ParallelMinBytes -StallSeconds $StallSeconds -MinBytesPerStall $MinBytesPerStall -Attempts $Attempts -Route $Route
            if ($p) { if ($null -ne $singleRate) { $p | Add-Member -NotePropertyName SingleFirst -NotePropertyValue $singleRate -Force }; return $p }
        }
        catch {
            # A refusal or a missing file is final; pieces already kept wait for the next try (the step's retry) to go on.
            # Only a parallel try that got nowhere falls back to one stream (a host that answers ranges wrongly).
            if (Test-NimbusCancelRequested) { throw }
            $st = $_.Exception.Data['Status']; $kept = [long]$_.Exception.Data['Kept']
            if ($null -ne $st -and $st -ge 400 -and $st -lt 500 -and $st -notin 408, 429) { throw (New-NimbusDownloadError $_.Exception $Uri $st) }
            if ($kept -gt 0) {
                $e = New-NimbusDownloadError $_.Exception $Uri $st
                throw (New-Object Exception ("{0}. {1:N0} MB of it is kept; the next try goes on from there" -f $e.Message.TrimEnd('.'), ($kept / 1MB)), $_.Exception)
            }
            Write-Verbose "Parallel download fell back to one stream: $($_.Exception.Message)"
            Remove-Item "$Path.parts" -Force -ErrorAction SilentlyContinue
        }
    }
    $direct = (Get-NimbusDownloadRoute -Uri $Uri -Route $Route) -eq 'direct'
    $speedWatch = $null; $speedFrom = [long]0; $speedChecked = $false
    $buffer = New-Object byte[] (4MB)
    $tries = 0
    $resumedFrom = [long]0
    for ($fresh = 1; ; $fresh++) {
        $algo = & $newAlgo
        $done = [long]0
        $total = [long]-1
        $next = 2
        $out = [IO.File]::Create($Path)
        try {
            for ($attempt = 1; ; $attempt++) {
                $tries++
                $resp = $null
                try {
                    $req = [Net.HttpWebRequest]::Create($Uri)
                    if ($direct) { $req.Proxy = $null }
                    $req.UserAgent = $script:NimbusUserAgent
                    $req.Timeout = 60000
                    $req.ReadWriteTimeout = [math]::Max(5, $StallSeconds) * 1000
                    if ($done -gt 0) { $req.AddRange($done) }
                    $resp = $req.GetResponse()
                    if ($done -gt 0 -and [int]$resp.StatusCode -ne 206) {
                        # This host does not serve ranges: start the file over.
                        $algo.Dispose(); $algo = & $newAlgo
                        $out.SetLength(0); $out.Position = 0; $done = 0; $next = 2
                    }
                    elseif ($done -gt 0) { $resumedFrom = $done }
                    if ([int]$resp.StatusCode -eq 206) {
                        $cr = [string]$resp.Headers['Content-Range']
                        if ($cr -match '/(\d+)$') { $total = [long]$Matches[1] }
                    }
                    else { $total = $resp.ContentLength }
                    $in = $resp.GetResponseStream()
                    $window = [Diagnostics.Stopwatch]::StartNew(); $windowFrom = $done
                    if (-not $speedWatch) { $speedWatch = [Diagnostics.Stopwatch]::StartNew(); $speedFrom = $done }
                    try {
                        while (($n = $in.Read($buffer, 0, $buffer.Length)) -gt 0) {
                            if (Test-NimbusCancelRequested) { $req.Abort(); throw (New-NimbusCancelError) }
                            $out.Write($buffer, 0, $n)
                            [void]$algo.TransformBlock($buffer, 0, $n, $null, 0)
                            $done += $n
                            # The first-stream speed check (Save-NimbusFile -SingleFirstMBps): too slow, and the caller switches to pieces.
                            if ($SpeedCheckMBps -gt 0 -and -not $speedChecked -and $speedWatch.Elapsed.TotalSeconds -ge $SpeedCheckSeconds) {
                                $speedChecked = $true
                                $rate = ($done - $speedFrom) / 1MB / $speedWatch.Elapsed.TotalSeconds
                                if ($rate -lt $SpeedCheckMBps -and ($total -le 0 -or $done -lt $total * 0.6)) {
                                    $req.Abort()
                                    $slow = New-Object Exception ("One stream ran at {0:N1} MB/s" -f $rate); $slow.Data['TooSlow'] = [math]::Round($rate, 1)
                                    throw $slow
                                }
                            }
                            if ($window.Elapsed.TotalSeconds -ge $StallSeconds) {
                                if (($done - $windowFrom) -lt $MinBytesPerStall) { $req.Abort(); throw "The download slowed to $([math]::Round(($done - $windowFrom) / 1KB)) KB in $StallSeconds s at $done bytes; reconnecting" }
                                $window.Restart(); $windowFrom = $done
                            }
                            if ($OnProgress -and $total -gt 0) {
                                $pct = [int](100 * $done / $total)
                                if ($pct -ge $next) { & $OnProgress $pct $done $total; $next = $pct - ($pct % 2) + 2 }
                            }
                        }
                    }
                    finally { $in.Dispose() }
                    if ($total -gt 0 -and $done -lt $total) { throw "The connection ended at $done of $total bytes" }
                    break
                }
                catch {
                    if ($null -ne $_.Exception.Data['TooSlow'] -or (Test-NimbusCancelRequested)) { throw }
                    $status = $null
                    if ($_.Exception.InnerException -is [Net.WebException] -and $_.Exception.InnerException.Response) {
                        try { $status = [int]$_.Exception.InnerException.Response.StatusCode } catch { }
                    }
                    elseif ($_.Exception -is [Net.WebException] -and $_.Exception.Response) {
                        try { $status = [int]$_.Exception.Response.StatusCode } catch { }
                    }
                    if (($null -ne $status -and $status -ge 400 -and $status -lt 500) -or $attempt -ge $Attempts) {
                        throw (New-NimbusDownloadError $_.Exception $Uri $status)
                    }
                    # A failed name lookup is remembered by Windows: forget it before the next try.
                    if ("$($_.Exception.Message) $($_.Exception.InnerException.Message)" -match 'remote name could not be resolved|NameResolutionFailure|No such host') { [void](Repair-NimbusNetwork) }
                    Start-Sleep -Seconds ([math]::Min(30, 5 * $attempt))
                }
                finally { if ($resp) { $resp.Dispose() } }
            }
            [void]$algo.TransformFinalBlock($buffer, 0, 0)
        }
        finally { $out.Dispose() }
        $hash = ([BitConverter]::ToString($algo.Hash) -replace '-', '').ToLowerInvariant()
        $algo.Dispose()
        if ($hash -eq $expected.ToLowerInvariant()) { break }
        Remove-Item $Path -Force
        # Once more from scratch (a corrupt copy on the way, a bad cache); then it is the source.
        if ($fresh -ge 2) { throw "Hash mismatch for $(Split-Path $Path -Leaf)" }
    }
    return [pscustomobject]@{ Path = $Path; Bytes = $done; Hash = $hash; Attempts = $tries; ResumedFrom = $resumedFrom; Streams = 1; Route = $(if ($direct) { 'direct' } else { 'system' }) }
}

function Invoke-NimbusApply([string] $ImagePath, [int] $Index, [string] $ApplyPath, [scriptblock] $OnProgress) {
    # Expand-WindowsImage in its own pipeline, so its progress records can be read while it runs:
    # the only progress the apply gives, and the longest wait of the job.
    $ps = [PowerShell]::Create(); $cancelled = $false
    try {
        [void]$ps.AddCommand('Expand-WindowsImage').AddParameter('ImagePath', $ImagePath).AddParameter('Index', $Index).
            AddParameter('ApplyPath', $ApplyPath).AddParameter('ErrorAction', 'Stop')
        $run = $ps.BeginInvoke()
        $seen = 0
        while (-not $run.AsyncWaitHandle.WaitOne(1000)) {
            # Cancelled at the device: the apply is told to stop and not waited for (the device restarts).
            if (Test-NimbusCancelRequested) { $cancelled = $true; try { [void]$ps.BeginStop($null, $null) } catch { }; throw (New-NimbusCancelError) }
            $records = $ps.Streams.Progress
            $count = $records.Count
            if ($OnProgress -and $count -gt $seen) {
                $seen = $count
                $pct = $records[$count - 1].PercentComplete
                if ($pct -ge 0) { try { & $OnProgress ([int]$pct) } catch { } }
            }
        }
        try { [void]$ps.EndInvoke($run) }
        catch [System.Management.Automation.MethodInvocationException] { throw $_.Exception.InnerException }
        if ($ps.Streams.Error.Count) { throw $ps.Streams.Error[0].Exception }
    }
    finally { if (-not $cancelled) { $ps.Dispose() } }
}

function Invoke-NimbusCancellableCommand([string] $Command, [hashtable] $Parameters) {
    # A long cmdlet (DISM's Add-WindowsDriver) in its own pipeline, looked at every second: a cancel at the device stops it and does not
    # wait for it (the device restarts). Errors come out as the cmdlet's own (-ErrorAction Stop).
    $ps = [PowerShell]::Create(); $cancelled = $false
    try {
        [void]$ps.AddCommand($Command)
        foreach ($k in $Parameters.Keys) { [void]$ps.AddParameter($k, $Parameters[$k]) }
        [void]$ps.AddParameter('ErrorAction', 'Stop')
        $run = $ps.BeginInvoke()
        while (-not $run.AsyncWaitHandle.WaitOne(1000)) {
            if (Test-NimbusCancelRequested) { $cancelled = $true; try { [void]$ps.BeginStop($null, $null) } catch { }; throw (New-NimbusCancelError) }
        }
        try { [void]$ps.EndInvoke($run) }
        catch [System.Management.Automation.MethodInvocationException] { throw $_.Exception.InnerException }
        if ($ps.Streams.Error.Count) { throw $ps.Streams.Error[0].Exception }
    }
    finally { if (-not $cancelled) { $ps.Dispose() } }
}

function Expand-NimbusZip([string] $Path, [string] $Destination) {
    # Expand-Archive does not load in WinPE (seen in NIMTEST-01, 2026-10-02): .NET's zip classes,
    # then tar.exe. Entries may not write outside the destination (zip slip).
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    $root = [IO.Path]::GetFullPath($Destination).TrimEnd('\') + '\'
    $dotnet = $null
    try {
        Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop
        $zip = [IO.Compression.ZipFile]::OpenRead($Path)
        try {
            foreach ($e in $zip.Entries) {
                $target = [IO.Path]::GetFullPath((Join-Path $root $e.FullName))
                if (-not $target.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe path in $(Split-Path $Path -Leaf): $($e.FullName)" }
                if ($e.FullName.EndsWith('/') -or $e.FullName.EndsWith('\')) { New-Item -ItemType Directory -Force -Path $target | Out-Null; continue }
                New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
                [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $target, $true)
            }
        }
        finally { $zip.Dispose() }
        return 'dotnet'
    }
    catch { if ($_.Exception.Message -like 'Unsafe path*') { throw }; $dotnet = $_.Exception.Message }
    $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
    if (Test-Path $tar) {
        $list = @(& $tar -tf $Path 2>$null)
        foreach ($n in $list) { if ($n -match '(^|[\\/])\.\.([\\/]|$)' -or $n -match '^[\\/]|:') { throw "Unsafe path in $(Split-Path $Path -Leaf): $n" } }
        Invoke-NimbusExe $tar @('-xf', $Path, '-C', $Destination) 'tar' | Out-Null
        return 'tar'
    }
    throw "Cannot unzip $(Split-Path $Path -Leaf) here: .NET zip ($dotnet) and tar.exe are both unavailable"
}

function Invoke-NimbusExe([string] $File, [string[]] $Arguments, [string] $What) {
    $out = & $File @Arguments 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { throw "$What failed ($LASTEXITCODE): $(($out | Select-Object -Last 5) -join ' ')" }
    return $out
}
#endregion

#region Pure helpers (tested in lab/tests)
function Get-NimbusDiskSpeedRank($Disk) {
    # NVMe, then an SSD on any other bus, then media nobody reported, then spinning disks.
    if ([string]$Disk.BusType -eq 'NVMe') { return 3 }
    switch ([string]$Disk.MediaType) { 'SSD' { return 2 } 'HDD' { return 0 } }
    return 1
}

function Select-NimbusDiskPlan {
    <#
        Which internal disk gets Windows, and what happens to every other one (partition step params
        targetDisk, allDisks, otherDisks, minSizeGB, diskNumber; Nick 2026-10-09: "the LARGEST SSD or
        fastest drive possible by default"). Only internal, writable disks count: USB, SD and card
        readers, virtual and network disks, and the boot stick (IsBootMedia) are never touched.
        targetDisk: fastest (NVMe, then SSD, then the rest; the largest of the fastest), largest,
        smallest (of at least minSizeGB), previous (the disk that held Windows, else fastest).
        diskNumber in the plan wins. allDisks: every other internal disk is cleaned too, left with
        one NTFS "Data" partition (otherDisks data) or nothing (empty), so no old data survives.
        Returns @{ Windows; Why; Others = @(@{ Disk; Action }); Skipped = @(@{ Disk; Reason }) }.
    #>
    param([Parameter(Mandatory)] [object[]] $Disks, [string] $TargetDisk = 'fastest', [int] $MinSizeGB = 60, $DiskNumber,
          $AllDisks = $true, [string] $OtherDisks = 'data')
    $internal = 'NVMe', 'SATA', 'SAS', 'ATA', 'RAID', 'SCSI'
    $eligible = @(); $skipped = @()
    foreach ($d in $Disks) {
        if ([string]$d.BusType -notin $internal) { continue }
        if ($d.IsBootMedia) { $skipped += @{ Disk = $d; Reason = 'it holds the boot media' }; continue }
        if ($d.IsReadOnly) { $skipped += @{ Disk = $d; Reason = 'it is read-only' }; continue }
        $eligible += $d
    }
    $fits = @($eligible | Where-Object { ($_.Size / 1GB) -ge $MinSizeGB })
    $fastest = { param($set) @($set | Sort-Object @{ Expression = { Get-NimbusDiskSpeedRank $_ }; Descending = $true }, @{ Expression = { [long]$_.Size }; Descending = $true }, Number)[0] }
    $speed = { param($d) @{ 3 = 'NVMe'; 2 = 'SSD'; 1 = 'unknown media'; 0 = 'HDD' }[(Get-NimbusDiskSpeedRank $d)] }
    if ($null -ne $DiskNumber -and "$DiskNumber" -ne '') {
        $pick = $fits | Where-Object { $_.Number -eq [int]$DiskNumber } | Select-Object -First 1
        if (-not $pick) { throw "Disk $DiskNumber from the plan is not an internal disk of at least $MinSizeGB GB" }
        $why = "disk $DiskNumber, as the plan says"
    }
    else {
        if ($fits.Count -eq 0) { throw "No internal disk of at least $MinSizeGB GB found" }
        $mode = ([string]$TargetDisk).ToLower()
        if ($mode -eq 'previous') {
            $old = @($fits | Where-Object { $_.HasWindows })
            if ($old.Count) { $pick = & $fastest $old; $why = 'it held the previous Windows' }
            else { $mode = 'fastest' }
        }
        switch ($mode) {
            'previous' { }
            'largest'  { $pick = @($fits | Sort-Object @{ Expression = { [long]$_.Size }; Descending = $true }, Number)[0]; $why = 'the largest' }
            'smallest' { $pick = @($fits | Sort-Object @{ Expression = { [long]$_.Size } }, Number)[0]; $why = "the smallest of at least $MinSizeGB GB" }
            default    { $pick = & $fastest $fits; $why = "the fastest ($(& $speed $pick))" }
        }
    }
    $others = @(); $all = -not ([string]$AllDisks -in 'false', '0', 'no')
    $action = $(if ([string]$OtherDisks -eq 'empty') { 'empty' } else { 'data' })
    foreach ($d in $eligible) {
        if ($d.Number -eq $pick.Number) { continue }
        if ($all) { $others += @{ Disk = $d; Action = $action } }
        else { $skipped += @{ Disk = $d; Reason = 'the sequence leaves other disks alone' } }
    }
    return @{ Windows = $pick; Why = $why; Others = $others; Skipped = $skipped }
}

function New-NimbusOtherDiskScript {
    <# diskpart lines that leave another internal disk clean: GPT, and one NTFS "Data" partition or nothing. #>
    param([Parameter(Mandatory)] [int] $DiskNumber, [ValidateSet('data', 'empty')] [string] $Action = 'data')
    $lines = @("select disk $DiskNumber", 'online disk noerr', 'attributes disk clear readonly noerr', 'clean', 'convert gpt')
    if ($Action -eq 'data') { $lines += 'create partition primary', 'format quick fs=ntfs label="Data"' }
    return ($lines -join "`r`n") + "`r`n"
}

function Get-NimbusDiskInventory {
    <# Every disk with what the plan needs: bus, media (SSD or HDD), whether it held Windows, and whether it is the boot stick. #>
    $media = @{}
    foreach ($p in @(Get-PhysicalDisk -ErrorAction SilentlyContinue)) { $media["$($p.DeviceId)"] = [string]$p.MediaType }
    # .NET file checks, not Join-Path or Test-Path: a partition can have a letter PowerShell has no drive for (a BitLocker-locked
    # Windows volume on a live ThinkPad T480s, IMG0001072: "Cannot find drive. A drive with the name 'C' does not exist"), and a
    # locked volume simply reads as not there.
    $exists = { param([string] $p, [switch] $Dir) try { if ($Dir) { [IO.Directory]::Exists($p) } else { [IO.File]::Exists($p) } } catch { $false } }
    foreach ($d in @(Get-Disk)) {
        $roots = @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter -and "$($_.DriveLetter)" -match '^[A-Z]$' } | ForEach-Object { "$($_.DriveLetter):\" })
        [pscustomobject]@{
            Number = $d.Number; FriendlyName = $d.FriendlyName; SerialNumber = "$($d.SerialNumber)".Trim(); BusType = [string]$d.BusType
            MediaType = $media["$($d.Number)"]; Size = [long]$d.Size; IsReadOnly = [bool]$d.IsReadOnly; IsOffline = [bool]$d.IsOffline
            HealthStatus = [string]$d.HealthStatus
            HasWindows = [bool]($roots | Where-Object { & $exists ($_ + 'Windows\System32\config\SYSTEM') })
            IsBootMedia = [bool]($roots | Where-Object { (& $exists ($_ + 'sources\boot.wim')) -and (& $exists ($_ + 'EFI\Boot') -Dir) })
        }
    }
}

function Get-NimbusPartitionDiskPlan($Step) {
    # The partition step's own params, read the same way by preflight and partition.
    $min = Get-NimbusParam $Step 'minSizeGB' 60
    return Select-NimbusDiskPlan -Disks @(Get-NimbusDiskInventory) -MinSizeGB $(if ($min -as [int]) { [int]$min } else { 60 }) `
        -TargetDisk ([string](Get-NimbusParam $Step 'targetDisk' 'fastest')) -DiskNumber (Get-NimbusParam $Step 'diskNumber' $null) `
        -AllDisks (Get-NimbusParam $Step 'allDisks' $true) -OtherDisks ([string](Get-NimbusParam $Step 'otherDisks' 'data'))
}

function Select-NimbusImageIndex {
    <# Picks the image in a Windows ESD or WIM by exact name, for example 'Windows 11 Enterprise'. #>
    param([Parameter(Mandatory)] [object[]] $Images, [Parameter(Mandatory)] [string] $ImageName)
    $hit = @($Images | Where-Object { $_.ImageName -eq $ImageName })
    if ($hit.Count -ne 1) {
        throw "Expected one image named '$ImageName', found $($hit.Count). Available: $(($Images | ForEach-Object ImageName) -join ', ')"
    }
    return [int]$hit[0].ImageIndex
}

function Test-NimbusComputerName([string] $Name) {
    # NetBIOS rules: 1 to 15 characters, letters, digits and hyphens, not all digits.
    return ($Name -match '^[A-Za-z0-9-]{1,15}$' -and $Name -notmatch '^\d+$' -and -not $Name.StartsWith('-'))
}

function New-NimbusDiskpartScript {
    <#
        Microsoft's standard UEFI layout: EFI, MSR, Windows, Recovery at the end. Windows gets an
        exact size instead of Microsoft's "create, then shrink": formatting right after a shrink
        failed in NIMTEST-02 with "A concurrent second call is made on an object before the first
        is completed" (Virtual Disk Service race).
    #>
    param([Parameter(Mandatory)] [int] $DiskNumber, [Parameter(Mandatory)] [long] $DiskSizeMB, [int] $EfiMB = 260,
          [int] $RecoveryMB = 1024, [string] $SystemLetter = 'S', [string] $WindowsLetter = 'W', [string] $RecoveryLetter = 'R')
    # 16 MB MSR, plus a few MB for GPT tables and alignment so recovery keeps at least RecoveryMB.
    $windowsMB = $DiskSizeMB - $EfiMB - 16 - $RecoveryMB - 8
    if ($windowsMB -lt 30000) { throw "Disk too small: $DiskSizeMB MB leaves $windowsMB MB for Windows" }
    return @"
select disk $DiskNumber
clean
convert gpt
create partition efi size=$EfiMB
format quick fs=fat32 label="System"
assign letter=$SystemLetter
create partition msr size=16
create partition primary size=$windowsMB
format quick fs=ntfs label="Windows"
assign letter=$WindowsLetter
create partition primary
format quick fs=ntfs label="Recovery"
assign letter=$RecoveryLetter
set id="de94bba4-06d1-4d40-a16a-bfd50179d6ac"
gpt attributes=0x8000000000000001
list volume
exit
"@
}

function New-NimbusUnattend {
    <#
        Unattend for a Nimbus build: computer name in specialize, language and quiet OOBE in
        oobeSystem. Never holds a password: the local admin is set at first boot from ServiceNow.
        HideLocalAccountScreen alone still showed "Who's going to use this device?" in NIMTEST-01
        (Windows 11 24H2 Enterprise, no provisioning package), so SkipMachineOOBE and SkipUserOOBE
        are set too (deprecated by Microsoft but still honored). Entra jobs also get HideOobe from
        their provisioning package.
    #>
    param([Parameter(Mandatory)] [string] $ComputerName, [string] $Language = 'en-US',
          [string] $InputLocale = '0409:00000409', [string] $TimeZone = 'Central Standard Time',
          # $false only for lab tests that need OOBE to stop (to prove the ready watch waits).
          [bool] $SkipOobe = $true,
          # Hybrid jobs: the domain join file from Nimbus Server (djoin /provision), base64. Windows joins the domain
          # in its specialize pass (Microsoft-Windows-UnattendedJoin); first boot removes it from the disk again.
          [string] $OfflineJoinBlob,
          # Engine 0.14.22: a command Windows runs first in its specialize pass (RunSynchronous, as SYSTEM): Send-NimbusSetupBeacon.ps1,
          # so ServiceNow hears that Windows started its setup even when the device never reaches first boot (IMG0001365).
          [string] $SetupBeaconCommand)
    if (-not (Test-NimbusComputerName $ComputerName)) { throw "Invalid computer name '$ComputerName'" }
    $skip = if ($SkipOobe) { "`n        <SkipMachineOOBE>true</SkipMachineOOBE>`n        <SkipUserOOBE>true</SkipUserOOBE>" } else { '' }
    $esc = { param($s) [Security.SecurityElement]::Escape($s) }
    $arch = 'processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS"'
    $beacon = ''
    if ($SetupBeaconCommand) {
        if ($SetupBeaconCommand.Length -gt 259) { throw 'The setup beacon command is longer than Windows takes (259 characters)' }
        $beacon = "`n    <component name=`"Microsoft-Windows-Deployment`" $arch>`n      <RunSynchronous>`n        <RunSynchronousCommand wcm:action=`"add`">`n          <Order>1</Order>`n          <Description>Nimbus: Windows setup started</Description>`n          <Path>$(& $esc $SetupBeaconCommand)</Path>`n        </RunSynchronousCommand>`n      </RunSynchronous>`n    </component>"
    }
    $join = ''
    if ($OfflineJoinBlob) {
        $blob = $OfflineJoinBlob -replace '\s', ''
        if ($blob -notmatch '^[A-Za-z0-9+/]+=*$') { throw 'The domain join file is not valid base64' }
        $join = "`n    <component name=`"Microsoft-Windows-UnattendedJoin`" $arch>`n      <Identification>`n        <Provisioning>`n          <AccountData>$blob</AccountData>`n        </Provisioning>`n      </Identification>`n    </component>"
    }
    return @"
<?xml version="1.0" encoding="utf-8"?>
<unattend xmlns="urn:schemas-microsoft-com:unattend" xmlns:wcm="http://schemas.microsoft.com/WMIConfig/2002/State">
  <settings pass="specialize">
    <component name="Microsoft-Windows-Shell-Setup" $arch>
      <ComputerName>$(& $esc $ComputerName)</ComputerName>
      <TimeZone>$(& $esc $TimeZone)</TimeZone>
    </component>$beacon$join
  </settings>
  <settings pass="oobeSystem">
    <component name="Microsoft-Windows-International-Core" $arch>
      <InputLocale>$(& $esc $InputLocale)</InputLocale>
      <SystemLocale>$(& $esc $Language)</SystemLocale>
      <UILanguage>$(& $esc $Language)</UILanguage>
      <UserLocale>$(& $esc $Language)</UserLocale>
    </component>
    <component name="Microsoft-Windows-Shell-Setup" $arch>
      <OOBE>
        <HideEULAPage>true</HideEULAPage>
        <HideOEMRegistrationScreen>true</HideOEMRegistrationScreen>
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens>
        <HideLocalAccountScreen>true</HideLocalAccountScreen>
        <HideWirelessSetupInOOBE>true</HideWirelessSetupInOOBE>
        <ProtectYourPC>3</ProtectYourPC>$skip
      </OOBE>
    </component>
  </settings>
</unattend>
"@
}

function Get-NimbusSetupBeaconCommand([Parameter(Mandatory)] [string] $EngineVersion) {
    # The specialize pass's first command: the staged engine's Send-NimbusSetupBeacon.ps1 (Invoke-StepStageFirstBoot copies the engine to
    # ProgramData\Nimbus\Engine\<version> before the restart). Through cmd.exe, which expands %ProgramData% whatever setup does with it.
    if ($EngineVersion -notmatch '^\d+\.\d+\.\d+$') { throw "Not an engine version: $EngineVersion" }
    return "cmd.exe /c powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"%ProgramData%\Nimbus\Engine\$EngineVersion\Send-NimbusSetupBeacon.ps1`""
}

function Clear-NimbusUnattendSecrets {
    <#
        The domain join file (AccountData) in an unattend is the machine account's secret: once Windows setup has used it,
        first boot empties it in every copy Windows keeps. Returns how many files held one.
    #>
    param([string] $WindowsDir = $env:WINDIR)
    $n = 0
    foreach ($f in @("$WindowsDir\Panther\unattend.xml", "$WindowsDir\Panther\Unattend\unattend.xml", "$WindowsDir\System32\Sysprep\unattend.xml")) {
        if (-not (Test-Path -LiteralPath $f)) { continue }
        $x = [IO.File]::ReadAllText($f)
        if ($x -notmatch '<AccountData>[^<]') { continue }
        [IO.File]::WriteAllText($f, [regex]::Replace($x, '<AccountData>[^<]*</AccountData>', '<AccountData></AccountData>'), (New-Object Text.UTF8Encoding($false)))
        $n++
    }
    return $n
}

function New-NimbusSetupComplete {
    <#
        SetupComplete.cmd: runs as SYSTEM before the sign-in screen and sets up the splash session
        and the first boot task (Invoke-NimbusFirstBoot.ps1 -Mode Setup). Windows runs it hidden.
    #>
    param([Parameter(Mandatory)] [string] $EngineVersion)
    return @"
@echo off
rem Nimbus first boot. Written by the Nimbus engine; removed when the job finishes.
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%ProgramData%\Nimbus\Engine\$EngineVersion\Invoke-NimbusFirstBoot.ps1" -Mode Setup
"@
}

function New-NimbusSplashShell {
    <#
        The splash session's shell: starts the splash hidden (no console window) and starts it again
        if it ever closes, until first boot leaves a "closed" marker.
    #>
    return @'
' Nimbus splash session shell. Written by the Nimbus engine; removed when the job finishes.
Option Explicit
Dim sh, fs, dir
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = sh.ExpandEnvironmentStrings("%ProgramData%") & "\NimbusSplash"
Do
  sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File """ & dir & "\Viewer\Show-NimbusSplash.ps1"" -StateFile """ & dir & "\splash.json""", 0, True
  If fs.FileExists(dir & "\closed") Then Exit Do
  WScript.Sleep 2000
Loop
'@
}

function New-NimbusSplashShellScript {
    <#
        The splash session's shell where VBScript is gone (Start-NimbusSplash.ps1, beside the .vbs; Get-NimbusSplashShellCommand
        picks it): what Start-NimbusSplash.vbs does, in PowerShell started hidden. It starts the splash hidden in its own hidden
        console (no console of the viewer's own, so no window), and again if it ever closes, until first boot leaves a "closed"
        marker. It also keeps the console host as its account's default terminal, so its hidden window stays hidden at the next
        sign-in too (first boot set the same in the default user's hive for the first). -ConsoleKey stands in for HKCU in tests.
    #>
    return @'
# Nimbus splash session shell where VBScript is gone. Written by the Nimbus engine; removed when the job finishes.
param([string] $ConsoleKey = 'HKCU:\Console\%%Startup')
$ErrorActionPreference = 'Continue'
try {
    if (-not (Test-Path -LiteralPath $ConsoleKey)) { New-Item -Path $ConsoleKey -Force | Out-Null }
    foreach ($n in 'DelegationConsole', 'DelegationTerminal') { New-ItemProperty -LiteralPath $ConsoleKey -Name $n -Value '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}' -PropertyType String -Force | Out-Null }
}
catch { }
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
while ($true) {
    & $ps -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File (Join-Path $PSScriptRoot 'Viewer\Show-NimbusSplash.ps1') -StateFile (Join-Path $PSScriptRoot 'splash.json')
    if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'closed')) { break }
    Start-Sleep -Seconds 2
}
'@
}

function Get-NimbusSplashShellCommand {
    <# The splash session's shell (Winlogon Shell for the setup account), decided at first boot. Where Windows has wscript.exe: wscript
       and Start-NimbusSplash.vbs (New-NimbusSplashShell), as always. Where VBScript is gone (no wscript.exe): powershell.exe hidden
       itself with Start-NimbusSplash.ps1 (New-NimbusSplashShellScript), which only stays hidden under the console host (Windows 11
       hands a console to Windows Terminal, whose window shows), so first boot makes that the setup account's default terminal before
       its first sign-in (Set-NimbusDashboardDefaultConsole) and the shell keeps it after: the dashboard starter's pattern. Never
       conhost --headless (public EDR rules flag it, and an alert isolates the device). -WindowsDir stands in for Windows in tests. #>
    param([Parameter(Mandatory)] [string] $SplashDir, [string] $WindowsDir = $env:SystemRoot)
    if (Test-Path -LiteralPath (Join-Path $WindowsDir 'System32\wscript.exe')) { return ('wscript.exe //B //NoLogo "{0}"' -f (Join-Path $SplashDir 'Start-NimbusSplash.vbs')) }
    $ps = Join-Path $WindowsDir 'System32\WindowsPowerShell\v1.0\powershell.exe'
    return ('"{0}" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}"' -f $ps, (Join-Path $SplashDir 'Start-NimbusSplash.ps1'))
}

function Switch-NimbusSplashViewer {
    <#
        The splash ships with the engine (engine 0.8.0), so a splash change reaches every device on
        its next job without new USB sticks. In the boot image the engine's viewer takes over from
        the stick's once it has drawn (Show-NimbusSplash.ps1 -Replace). Returns what happened:
        none (no viewer in the engine), same (the stick has these very files), running (the
        engine's viewer already runs, after a retry) or started.
    #>
    param([string] $From, [Parameter(Mandatory)] [string] $To, [Parameter(Mandatory)] [string] $StateFile)
    $new = Join-Path $To 'Show-NimbusSplash.ps1'
    if (-not $From -or -not (Test-Path $new)) { return 'none' }
    $differs = $false
    foreach ($f in @(Get-ChildItem $To -File)) {
        $mine = Join-Path $From $f.Name
        if (-not (Test-Path $mine) -or (Get-FileHash $mine -Algorithm SHA256).Hash -ne (Get-FileHash $f.FullName -Algorithm SHA256).Hash) { $differs = $true; break }
    }
    if (-not $differs) { return 'same' }
    $running = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($new, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if ($running.Count) { return 'running' }
    $line = '-NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "{0}" -StateFile "{1}" -Replace "{2}"' -f $new, $StateFile, (Join-Path $From 'Show-NimbusSplash.ps1')
    $p = Start-Process -FilePath 'powershell.exe' -ArgumentList $line -WindowStyle Hidden -PassThru
    # No hurry, the stick's splash is showing: below normal from the start, so drawing the new one
    # (tens of seconds in software) never slows the imaging work.
    try { $p.PriorityClass = 'BelowNormal' } catch { }
    return 'started'
}
#endregion

#region Step handlers: boot image (WinPE)
function Get-NimbusDeviceHealth {
    <#
        Disk and battery health, read in well under a second (Nick, 2026-11-19: "3 is awesome if it doesnt add time to the image because we
        have to decrease imaging time"). The disk's own counters (MSFT_StorageReliabilityCounter: wear, uncorrected errors, temperature,
        hours on) and the battery's charge it can still hold against its design (root\wmi BatteryStaticData, BatteryFullChargedCapacity,
        BatteryCycleCount). Never fails and never waits: what a device does not report is left out. Warnings are plain sentences for IT;
        the preflight check still stops only a disk that calls itself unhealthy. -Disks, -Counters and -Battery are for tests.
        Returns @{ disks; battery; warnings; ms }.
    #>
    param($Disks, $Counters, $Battery)
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $out = [ordered]@{ disks = @(); battery = $null; warnings = @(); ms = 0 }
    try {
        $pd = $(if ($PSBoundParameters.ContainsKey('Disks')) { @($Disks) } else { @(Get-PhysicalDisk -ErrorAction SilentlyContinue | Where-Object { [string]$_.BusType -notin 'USB', 'File Backed Virtual' }) })
        foreach ($d in $pd) {
            $c = $(if ($PSBoundParameters.ContainsKey('Counters')) { $Counters[[string]$d.DeviceId] } else { try { $d | Get-StorageReliabilityCounter -ErrorAction Stop } catch { $null } })
            $one = [ordered]@{ name = [string]$d.FriendlyName; health = [string]$d.HealthStatus; media = [string]$d.MediaType; bus = [string]$d.BusType }
            if ($c) {
                foreach ($p in 'Wear', 'Temperature', 'PowerOnHours', 'ReadErrorsUncorrected', 'WriteErrorsUncorrected') {
                    if ($null -ne $c.$p -and "$($c.$p)" -ne '') { $one[$p.Substring(0, 1).ToLowerInvariant() + $p.Substring(1)] = [long]$c.$p }
                }
            }
            if ($one.Contains('wear') -and $one.wear -ge 90) { $out.warnings += "The disk ($($one.name)) is $($one.wear)% worn out: replace it soon" }
            $errs = [long]$(if ($one.Contains('readErrorsUncorrected')) { $one.readErrorsUncorrected } else { 0 }) + [long]$(if ($one.Contains('writeErrorsUncorrected')) { $one.writeErrorsUncorrected } else { 0 })
            if ($errs -gt 0) { $out.warnings += "The disk ($($one.name)) has $errs errors it could not correct: replace it soon" }
            if ($one.Contains('temperature') -and $one.temperature -ge 70) { $out.warnings += "The disk ($($one.name)) is at $($one.temperature) C" }
            $out.disks += $one
        }
    } catch { }
    try {
        $b = $(if ($PSBoundParameters.ContainsKey('Battery')) { $Battery } else {
            $static = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData -ErrorAction SilentlyContinue) | Select-Object -First 1
            $full = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity -ErrorAction SilentlyContinue) | Select-Object -First 1
            $cyc = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount -ErrorAction SilentlyContinue) | Select-Object -First 1
            if ($static -or $full) { @{ design = $static.DesignedCapacity; full = $full.FullChargedCapacity; cycles = $cyc.CycleCount } } })
        if ($b -and [double]$b.design -gt 0 -and [double]$b.full -gt 0) {
            $pct = [int][math]::Round(100 * [double]$b.full / [double]$b.design)
            $out.battery = [ordered]@{ designMWh = [long]$b.design; fullMWh = [long]$b.full; healthPercent = [math]::Min(100, $pct) }
            if ($null -ne $b.cycles -and [long]$b.cycles -gt 0) { $out.battery.cycles = [long]$b.cycles }
            if ($pct -lt 60) { $out.warnings += "The battery holds $pct% of the charge it was made for: replace it soon" }
        }
    } catch { }
    $out.ms = [int]$watch.ElapsedMilliseconds
    return $out
}

function Format-NimbusHealthText($Health) {
    # One plain line for the timeline: "disk wear 4%; battery health 97%", then any warnings.
    $parts = @()
    $wear = @($Health.disks | Where-Object { $_ -and $_.Contains('wear') } | Select-Object -First 1)
    if ($wear.Count) { $parts += "disk wear $($wear[0].wear)%" }
    if ($Health.battery) { $parts += "battery health $($Health.battery.healthPercent)%" }
    $parts += @($Health.warnings | Where-Object { $_ })
    if (-not $parts.Count) { return 'disk and battery health: nothing reported' }
    return ($parts -join '; ')
}

function Invoke-StepFacts($Step, $Context) {
    # (Disk and battery health is read after Ready, in Windows, by the ready watch: 0.14.26. In the boot image it cost this step 3 to 4 s.)
    $cs = Get-CimInstance Win32_ComputerSystem
    $bios = Get-CimInstance Win32_BIOS
    $facts = [ordered]@{
        manufacturer = $cs.Manufacturer; model = $cs.Model; serial = $bios.SerialNumber
        biosVersion = $bios.SMBIOSBIOSVersion; memoryGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
        firmware = $null; secureBoot = $null; tpm = $null; disks = @()
    }
    $sb = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction SilentlyContinue
    if ($sb) { $facts.firmware = 'UEFI'; $facts.secureBoot = [bool]$sb.UEFISecureBootEnabled }
    else {
        $pe = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control' -Name PEFirmwareType -ErrorAction SilentlyContinue
        if ($pe) { $facts.firmware = @{ 1 = 'BIOS'; 2 = 'UEFI' }[[int]$pe.PEFirmwareType] }
    }
    $tpm = Get-CimInstance -Namespace 'root\cimv2\Security\MicrosoftTpm' -ClassName Win32_Tpm -ErrorAction SilentlyContinue
    if ($tpm) { $facts.tpm = @{ present = $true; enabled = [bool]$tpm.IsEnabled_InitialValue; spec = ([string]$tpm.SpecVersion -split ',')[0].Trim() } }
    else { $facts.tpm = @{ present = $false } }
    $facts.disks = @(Get-CimInstance Win32_DiskDrive | ForEach-Object {
        @{ index = $_.Index; model = $_.Model; sizeGB = [math]::Round($_.Size / 1GB); bus = $_.InterfaceType }
    })
    # The connected network adapters and their link speed: a 100 Mbit/s link or a slow USB adapter shows here, not as a slow download.
    $facts.adapters = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { $_.Speed } | ForEach-Object {
        @{ name = [string]$_.Name; linkMbps = [math]::Round([double]$_.Speed / 1e6) } })
    # The wired adapter on the maker's driver rather than WinPE's own (Update-NimbusNicDriver), before any download.
    if ($env:SystemDrive -eq 'X:' -and -not ($Context.Variables -and [string]$Context.Variables['NimbusNicUpgrade'] -match '^(false|0|no)$')) {
        try { $facts.nicDriver = Update-NimbusNicDriver -ApiBase ([string]$Context.ApiBase) -Log $Context.Log } catch { $facts.nicDriver = @{ result = "not checked: $($_.Exception.Message)" } }
    }
    if ($env:SystemDrive -eq 'X:' -and $Context.Plan.windows.url -and ($Context.Variables -and [string]$Context.Variables['NimbusNicTune'] -match '^(true|1|yes)$')) {
        try { $facts.nicTune = Optimize-NimbusNic -Uri ([string]$Context.Plan.windows.url) -ApiBase ([string]$Context.ApiBase) -Log $Context.Log } catch { $facts.nicTune = @{ result = "not tuned: $($_.Exception.Message)" } }
    }
    if ($env:SystemDrive -eq 'X:' -and $Context.Plan.windows.url -and ($Context.Variables -and [string]$Context.Variables['NimbusSpeedProbe'] -match '^(true|1|yes)$')) {
        try { $facts.speedProbe = Measure-NimbusDownloadProbe -Uri ([string]$Context.Plan.windows.url) -Log $Context.Log } catch { $facts.speedProbe = @{ error = $_.Exception.Message } }
        # Several connections at once for Windows when they are clearly faster than one (NimbusCurlStreams forces a number).
        $sp = $facts.speedProbe
        if ($sp.asIs -and $sp.parallel4 -ge [math]::Max(1.5 * [double]$sp.asIs.mbps, [double]$sp.asIs.mbps + 3)) { $Context.CurlStreams = 4 }
    }
    # WinPE's network tuning and power plan, read and set before any download (Nick, 2026-10-15): receive window auto-tuning
    # on (normal), the High performance plan (WinPE runs Balanced). Logged as found and as left.
    if ($env:SystemDrive -eq 'X:') {
        $tune = @{}
        try {
            $g = (& netsh.exe int tcp show global 2>&1) -join "`n"
            $tune.autoTuning = [regex]::Match($g, 'Auto-Tuning Level\s*:\s*(\S+)').Groups[1].Value
            if ($tune.autoTuning -and $tune.autoTuning -notin 'normal', 'experimental') {
                & netsh.exe int tcp set global autotuninglevel=normal 2>&1 | Out-Null
                $tune.autoTuningNow = [regex]::Match(((& netsh.exe int tcp show global 2>&1) -join "`n"), 'Auto-Tuning Level\s*:\s*(\S+)').Groups[1].Value
            }
        } catch { $tune.autoTuning = "unknown ($($_.Exception.Message))" }
        try {
            $scheme = (& powercfg.exe /getactivescheme 2>&1) -join ' '
            $tune.powerPlan = $(if ($scheme -match '\(([^)]+)\)') { $Matches[1] } else { $scheme })
            if ($scheme -notmatch '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c') { & powercfg.exe /s 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c 2>&1 | Out-Null; $tune.powerPlanNow = 'High performance' }
        } catch { }
        $facts.tuning = $tune
    }
    $tpmText = if ($facts.tpm.present) { 'TPM ' + $facts.tpm.spec } else { 'no TPM' }
    $msg = '{0} {1}, {2}, Secure Boot {3}, {4}, {5} disk(s)' -f $facts.manufacturer, $facts.model,
        $facts.firmware, $facts.secureBoot, $tpmText, $facts.disks.Count
    if ($facts.adapters.Count) { $msg += ", network $($facts.adapters[0].linkMbps) Mbit/s ($($facts.adapters[0].name))" }
    if ($facts.nicTune) { $msg += "; network: $($facts.nicTune.result)$(if ($facts.nicTune.driver) { ", driver $($facts.nicTune.driver)" })" }
    if ($facts.speedProbe -and $facts.speedProbe.asIs) {
        $sp = $facts.speedProbe
        $msg += "; download test: WinPE's curl $(if ($sp.sysCurl) { "$($sp.sysCurl.mbps) MB/s$(if ($sp.usingSysCurl) { ' (used for this job)' })" } else { 'not present' }), firewall off $($sp.noFirewall.mbps) MB/s (was $($sp.firewall)$(if ($sp.firewallOff) { ', left off' })), 4 connections $($sp.parallel4) MB/s$(if ($Context.CurlStreams -gt 1) { ' (Windows comes in 4 parts)' }), as is $($sp.asIs.mbps) MB/s (CPU $($sp.asIs.cpu)%)$(if ($sp.noSplash) { ", screen off $($sp.noSplash.mbps) MB/s (CPU $($sp.noSplash.cpu)%)" }), IPv4 only $($sp.ipv4.mbps) MB/s from $($sp.asIs.ip) (connect $($sp.asIs.connectMs) ms)$(if ($sp.net) { "; address $($sp.net.ip), gateway $($sp.net.gateway), DNS $($sp.net.dns), DHCP $($sp.net.dhcp)" })$(if ($sp.nic.version) { "; driver $($sp.nic.provider) $($sp.nic.version) ($($sp.nic.date), $($sp.nic.inf))" })"
    }
    if ($facts.nicDriver) { $msg += "; network driver $($facts.nicDriver.result)$(if ($facts.nicDriver.before) { ": $($facts.nicDriver.before)" })$(if ($facts.nicDriver.after) { " -> $($facts.nicDriver.after)" })" }
    if ($facts.tuning) { $msg += "; TCP auto-tuning $($facts.tuning.autoTuning)$(if ($facts.tuning.autoTuningNow) { " -> $($facts.tuning.autoTuningNow)" }), power plan $($facts.tuning.powerPlan)$(if ($facts.tuning.powerPlanNow) { ' -> High performance' })" }
    # For later steps' conditions ("only with a TPM", "only on UEFI").
    $vars = @{ FirmwareType = $facts.firmware; SecureBoot = [bool]$facts.secureBoot; TpmPresent = [bool]$facts.tpm.present
        TpmVersion = $facts.tpm.spec; BiosVersion = ([string]$facts.biosVersion).Trim(); DiskCount = $facts.disks.Count }
    return @{ Message = $msg; Data = $facts; Variables = $vars }
}

function Measure-NimbusCurlParallel([string] $Uri, [int] $Streams = 4, [int] $Seconds = 8) {
    # Total MB/s of -Streams curl connections at once, each on its own part of the file, for a few seconds (nothing saved).
    $curl = Get-NimbusTool 'curl'
    if (-not $curl) { return 0 }
    $procs = @(for ($i = 0; $i -lt $Streams; $i++) {
        $psi = New-Object Diagnostics.ProcessStartInfo $curl
        $a = [long]$i * 1GB
        $psi.Arguments = ('-s -o NUL --max-time {0} -r {1}-{2} -w "%{{speed_download}}" "{3}"' -f $Seconds, $a, ($a + 1GB - 1), $Uri)
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
        $pr = [Diagnostics.Process]::Start($psi); @{ p = $pr; out = $pr.StandardOutput.ReadToEndAsync() }
    })
    $sum = 0.0
    foreach ($x in $procs) { [void]$x.p.WaitForExit(($Seconds + 15) * 1000); $o = [string]$x.out.Result; if ($o -match '^([\d.]+)') { $sum += [double]$Matches[1] } }
    return [math]::Round($sum / 1MB, 1)
}

function New-NimbusHashAlgorithm([switch] $Sha1) {
    # Windows' own SHA-256 (CNG) where .NET has it: never slower than SHA256.Create() (.NET's managed one), much faster on some CPUs.
    if ($Sha1) { return [Security.Cryptography.SHA1]::Create() }
    try { return (New-Object Security.Cryptography.SHA256Cng) } catch { return [Security.Cryptography.SHA256]::Create() }
}

function Save-NimbusFileCurlParallel {
    <# Windows in parts at once, written straight into one file (Nick, 2026-10-20: "Focus on improving the time to image").
       Up to -Streams curl downloads run together, each fetching the next piece of the file and writing it in place; pieces get
       smaller towards the end, so no connection is left alone with a big piece while the others sit idle. The file is hashed
       while its start fills in, so when the last byte lands only the last pieces are left to check: no parts to join and no
       second read of 4.8 GB (IMG0001107: the 4 parts arrived in about 3 minutes, the step took 5.5). A piece that fails goes on
       from its last byte; what is down is kept (<file>.dl and <file>.pieces), so a retried step goes on from there. Throws if a
       piece cannot be finished (a refusal or missing file, HTTP 4xx, at once) or the hash does not match; the caller then
       downloads it the usual way. #>
    param([Parameter(Mandatory)] [string] $Uri, [Parameter(Mandatory)] [string] $Path, [string] $Sha256, [string] $Sha1,
          [scriptblock] $OnProgress, [int] $Streams = 6, [long] $PieceMax = 256MB, [long] $PieceMin = 16MB, [int] $Tries = 5,
          [int] $StallSeconds = 60, [string] $CaFile)
    $curl = Get-NimbusTool 'curl'
    if (-not $curl) { throw 'No curl.exe here' }
    $expected = $(if ($Sha256) { $Sha256 } else { $Sha1 }).ToLowerInvariant()
    $h = [Net.HttpWebRequest]::Create($Uri); $h.Method = 'HEAD'; $h.Timeout = 20000; $h.Proxy = $null; $h.UserAgent = $script:NimbusUserAgent
    $r = $h.GetResponse(); try { $total = [long]$r.ContentLength; $ranges = [string]$r.Headers['Accept-Ranges'] -match 'bytes' } finally { $r.Dispose() }
    if ($total -le 0) { throw 'The server did not say how big the file is' }
    if (-not $ranges) { throw 'The server does not serve parts of the file' }
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $work = "$Path.dl"; $piecesFile = "$Path.pieces"
    # Pieces fully written (first byte to last byte), from an earlier try of this same file when there is one.
    $done = New-Object 'Collections.Generic.SortedDictionary[long,long]'
    try {
        if ((Test-Path $piecesFile) -and (Test-Path $work) -and (Get-Item $work).Length -eq $total) {
            $saved = [IO.File]::ReadAllText($piecesFile) | ConvertFrom-Json
            if ([long]$saved.total -eq $total -and [string]$saved.expected -eq $expected) { foreach ($p in @($saved.done)) { $done[[long]$p.f] = [long]$p.t } }
        }
    } catch { $done.Clear() }
    if (-not $done.Count) { $f = [IO.File]::Open($work, 'Create', 'ReadWrite', 'ReadWrite'); try { $f.SetLength($total) } finally { $f.Dispose() } }
    $doneBytes = [long]0; foreach ($k in @($done.Keys)) { $doneBytes += $done[$k] - $k + 1 }
    $resumed = $doneBytes
    # What is still to fetch, in file order; a failed piece's rest goes back to the front.
    $gaps = New-Object Collections.Generic.List[object]
    $at = [long]0
    foreach ($k in @($done.Keys)) { if ($k -gt $at) { $gaps.Add(@{ from = $at; to = $k - 1; tries = 0 }) }; $at = $done[$k] + 1 }
    if ($at -lt $total) { $gaps.Add(@{ from = $at; to = $total - 1; tries = 0 }) }
    $take = {
        $now = Get-Date
        for ($i = 0; $i -lt $gaps.Count; $i++) {
            $g = $gaps[$i]
            if ($g.notBefore -and $now -lt $g.notBefore) { continue }
            $left = [long]0; foreach ($x in $gaps) { $left += $x.to - $x.from + 1 }
            $size = [long][math]::Max($PieceMin, [math]::Min($PieceMax, [math]::Floor($left / ($Streams * 2))))
            if ($g.to - $g.from + 1 -le $size) { $gaps.RemoveAt($i); return $g }
            $p = @{ from = $g.from; to = $g.from + $size - 1; tries = $g.tries }
            $g.from = $p.to + 1
            return $p
        }
        return $null
    }
    $savePieces = {
        $list = @(foreach ($k in @($done.Keys)) { [ordered]@{ f = $k; t = $done[$k] } })
        try { [IO.File]::WriteAllText($piecesFile, ([ordered]@{ total = $total; expected = $expected; done = $list } | ConvertTo-Json -Depth 4 -Compress)) } catch { }
    }
    # Each piece's copy runs on .NET's thread pool (CopyToAsync), one blocked thread per running piece.
    $wMin = 0; $ioMin = 0; [Threading.ThreadPool]::GetMinThreads([ref]$wMin, [ref]$ioMin)
    if ($wMin -lt $Streams * 2 + 4) { [void][Threading.ThreadPool]::SetMinThreads($Streams * 2 + 4, $ioMin) }
    $slots = @(for ($i = 0; $i -lt $Streams; $i++) { @{ p = $null } })
    $start = {
        param($s, $p)
        $fs = New-Object IO.FileStream($work, [IO.FileMode]::Open, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite, 1MB)
        try {
            [void]$fs.Seek($p.from, 'Begin')
            $psi = New-Object Diagnostics.ProcessStartInfo $curl
            # -f: an HTTP error ends the piece (curl exit 22) instead of writing the error page into the file.
            $psi.Arguments = ('-L -f -s -S --connect-timeout 30 --speed-limit 65536 --speed-time {0} -r {1}-{2} "{3}"' -f $StallSeconds, $p.from, $p.to, $Uri)
            if ($CaFile) { $psi.Arguments = "--cacert `"$CaFile`" " + $psi.Arguments }
            $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
            $proc = [Diagnostics.Process]::Start($psi)
        }
        catch { $fs.Dispose(); throw }
        $s.p = $p; $s.fs = $fs; $s.proc = $proc; $s.err = $proc.StandardError.ReadToEndAsync()
        $s.copy = $proc.StandardOutput.BaseStream.CopyToAsync($fs, 1MB)
    }
    # Ends a piece's curl and file handle (why it stopped in $s.why when it failed); returns the first byte not written.
    $finish = {
        param($s)
        if (-not $s.proc.HasExited) { try { $s.proc.Kill() } catch { } }
        [void]$s.proc.WaitForExit(10000)
        try { [void]$s.copy.Wait(10000) } catch { }
        $s.why = $(if ($s.copy.IsFaulted) { $s.copy.Exception.GetBaseException().Message } else { "curl exit $(try { $s.proc.ExitCode } catch { '?' }): $(try { ([string]$s.err.Result).Trim() } catch { '' })" })
        $pos = $s.p.from
        try { $s.fs.Flush(); $pos = $s.fs.Position } catch { }
        try { $s.fs.Dispose() } catch { }
        try { $s.proc.Dispose() } catch { }
        $pos
    }
    $algo = New-NimbusHashAlgorithm -Sha1:(-not $Sha256)
    # Unbuffered (buffer size 1): a buffered reader reads ahead into the next piece's place before that piece is written.
    $reader = New-Object IO.FileStream($work, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite, 1)
    $buf = New-Object byte[] (8MB)
    $hashed = [long]0; $hashEnd = [long]-1
    $retries = 0; $pieces = 0; $lastByte = $null
    $sw = [Diagnostics.Stopwatch]::StartNew(); $saveTick = [Diagnostics.Stopwatch]::StartNew()
    $next = 2; $beat = Get-Date
    $ok = $false
    try {
        while ($true) {
            # Cancelled at the device: the pieces' curl processes end in the finally below.
            if (Test-NimbusCancelRequested) { throw (New-NimbusCancelError) }
            foreach ($s in $slots) {
                if ($s.p -and $s.copy.IsCompleted) {
                    $p = $s.p
                    $pos = & $finish $s
                    $s.p = $null
                    if ($pos -gt $p.to + 1) { throw "The server sent more than piece $($p.from)-$($p.to) asked for" }
                    if ($pos -gt $p.from) { $done[$p.from] = $pos - 1; $doneBytes += $pos - $p.from }
                    if ($pos -le $p.to) {
                        # Failed or cut short: the rest goes back to the front, after a short wait. Tries count only when nothing came.
                        $why = $s.why
                        $fails = $(if ($pos -gt $p.from) { 0 } else { $p.tries + 1 })
                        # A refusal or a missing file (4xx other than a timeout or throttling) is final at once: trying again changes nothing.
                        # 416 is not final either (0.14.40): the range is inside the size the host's own HEAD gave, and Microsoft's ESD host
                        # answered one piece 416 in a network blip (IMG0001493); the whole download then fell back and its step tried again.
                        if ($why -match 'curl exit 22:.*error: (4[0-9][0-9])' -and $Matches[1] -notin '408', '416', '429') { $fails = $Tries }
                        $retries++
                        if ($fails -ge $Tries -or $retries -gt 50) { throw "Piece $($p.from)-$($p.to) could not be finished ($why)" }
                        $gaps.Insert(0, @{ from = $pos; to = $p.to; tries = $fails; notBefore = (Get-Date).AddSeconds([math]::Min(30, 3 * ($fails + 1))) })
                    }
                    else { $pieces++ }
                }
                elseif ($s.p) {
                    # A server that ignores the range would send the whole file into this piece's place: stopped at once.
                    $over = $false; try { $over = $s.fs.Position -gt $s.p.to + 1 } catch { }
                    if ($over) { throw "The server sent more than piece $($s.p.from)-$($s.p.to) asked for" }
                }
                if (-not $s.p) { $p = & $take; if ($p) { & $start $s $p } }
            }
            $running = @($slots | Where-Object { $_.p }).Count
            if (-not $running -and -not $gaps.Count -and -not $lastByte) { $lastByte = $sw.Elapsed.TotalSeconds }
            # The start of the file is hashed as soon as its pieces are down (up to 0.4 s per round, so the pieces stay served).
            $budget = [Diagnostics.Stopwatch]::StartNew()
            while ($budget.ElapsedMilliseconds -lt 400) {
                if ($hashed -gt $hashEnd) { if ($done.ContainsKey($hashed)) { $hashEnd = $done[$hashed] } else { break } }
                [void]$reader.Seek($hashed, 'Begin')
                $n = $reader.Read($buf, 0, [int][math]::Min([long]$buf.Length, $hashEnd + 1 - $hashed))
                if ($n -le 0) { throw "Could not read back $(Split-Path $Path -Leaf) at $hashed" }
                [void]$algo.TransformBlock($buf, 0, $n, $null, 0)
                $hashed += $n
            }
            if (-not $running -and -not $gaps.Count -and $hashed -ge $total) { break }
            if ($OnProgress) {
                $got = $doneBytes; foreach ($s in $slots) { if ($s.p) { try { $got += [math]::Max(0, $s.fs.Position - $s.p.from) } catch { } } }
                $pct = [int][math]::Min(99, 100 * $got / $total)
                if ($pct -ge $next -or ((Get-Date) - $beat).TotalSeconds -ge 5) { & $OnProgress $pct $got $total; $beat = Get-Date; if ($pct -ge $next) { $next = $pct - ($pct % 2) + 2 } }
            }
            if ($saveTick.Elapsed.TotalSeconds -ge 5) { & $savePieces; $saveTick.Restart() }
            if ($hashed -le $hashEnd) { continue }
            Start-Sleep -Milliseconds 200
        }
        [void]$algo.TransformFinalBlock($buf, 0, 0)
        $ok = $true
    }
    finally {
        foreach ($s in $slots) { if ($s.p) { $p = $s.p; $pos = & $finish $s; $s.p = $null; if ($pos -gt $p.from -and $pos -le $p.to + 1) { $done[$p.from] = $pos - 1 } } }
        $reader.Dispose()
        if (-not $ok) { & $savePieces }
    }
    $hash = ([BitConverter]::ToString($algo.Hash) -replace '-', '').ToLowerInvariant(); $algo.Dispose()
    if ($hash -ne $expected) {
        Remove-Item $work, $piecesFile -Force -ErrorAction SilentlyContinue
        throw "Hash mismatch for $(Split-Path $Path -Leaf) (curl, $Streams at once)"
    }
    Move-Item -LiteralPath $work -Destination $Path -Force
    Remove-Item $piecesFile -Force -ErrorAction SilentlyContinue
    if ($OnProgress) { & $OnProgress 100 $total $total }
    $transfer = $(if ($lastByte) { $lastByte } else { $sw.Elapsed.TotalSeconds })
    return [pscustomobject]@{ Path = $Path; Bytes = $total; Hash = $hash; Attempts = 1 + $retries; ResumedFrom = $resumed; Streams = $Streams; Route = 'direct'; Tool = 'curl'
        Pieces = $pieces; TransferSeconds = [math]::Round($transfer, 1); CheckSeconds = [math]::Round($sw.Elapsed.TotalSeconds - $transfer, 1) }
}

function Set-NimbusCurlOverride([string] $Path) { $script:NimbusCurlOverride = $Path }

function Measure-NimbusCurlSpeed([string] $Uri, [int] $Seconds = 8) {
    # MB/s of the Windows file for a few seconds (curl, nothing saved).
    $curl = Get-NimbusTool 'curl'
    if (-not $curl) { return 0 }
    $out = [string](& $curl -s -o NUL --max-time $Seconds -w '%{speed_download}' $Uri 2>$null)
    if ($out -match '^([\d.]+)') { return [math]::Round([double]$Matches[1] / 1MB, 1) }
    return 0
}

function Optimize-NimbusNic {
    <# Nick, 2026-10-19: Nimbus downloads at 3 to 4 MB/s on a ThinkPad T580's I219-V (and T480s), where Windows' own drivers, a
       USB adapter or newer models get 10 MB/s and more on the same network. The slow cases are the ones whose wired adapter runs
       a driver the stick loads at boot (Intel's or Dell's e1d), so at the start of the job, before anything is erased, such an
       adapter is measured, given the usual I219 fixes (Energy Efficient Ethernet and power saving off, flow control and
       interrupt moderation off, receive and transmit buffers at their maximum), restarted, and measured again. The new
       settings stay only when clearly faster; otherwise the old ones come back. NimbusNicTune = false skips it. #>
    param([Parameter(Mandatory)] [string] $Uri, [string] $ApiBase, $Log)
    $nic = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { [string]$_.PNPDeviceID -like 'PCI\*' }) | Select-Object -First 1
    if (-not $nic) { return $null }
    $enum = Get-ItemProperty ("HKLM:\SYSTEM\CurrentControlSet\Enum\" + [string]$nic.PNPDeviceID) -ErrorAction SilentlyContinue
    if (-not $enum -or -not $enum.Driver) { return @{ result = 'skipped (driver key not found)' } }
    $key = "HKLM:\SYSTEM\CurrentControlSet\Control\Class\" + [string]$enum.Driver
    $c = Get-ItemProperty $key -ErrorAction SilentlyContinue
    $rec = [ordered]@{ adapter = [string]$nic.Name; driver = "$($c.ProviderName) $($c.DriverVersion) ($($c.InfPath))" }
    if ([string]$c.ProviderName -eq 'Microsoft') { $rec.result = "skipped (Windows' own driver)"; return $rec }
    $rec.before = Measure-NimbusCurlSpeed $Uri 8
    # The wanted value per setting: a number, or 'max' (the driver's own maximum from Ndi\Params).
    $want = [ordered]@{ '*EEE' = '0'; 'EEELinkAdvertisement' = '0'; 'ReduceSpeedOnPowerDown' = '0'; 'SipsEnabled' = '0'; 'ULPMode' = '0'
        '*FlowControl' = '0'; '*InterruptModeration' = '0'; '*ReceiveBuffers' = 'max'; '*TransmitBuffers' = 'max' }
    # Names like *EEE are exact (the .NET registry API; PowerShell would read the * as a wildcard).
    $sub = 'SYSTEM\CurrentControlSet\Control\Class\' + [string]$enum.Driver
    $rk = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($sub, $true)
    if (-not $rk) { $rec.result = 'skipped (driver key not writable)'; return $rec }
    $old = @{}; $set = @()
    foreach ($k in $want.Keys) {
        $cur = $rk.GetValue($k)
        $pk = $rk.OpenSubKey("Ndi\Params\$k")
        if ($null -eq $cur -and -not $pk) { continue }
        $v = $want[$k]
        if ($v -eq 'max') { $mx = $(if ($pk) { $pk.GetValue('max') } else { $null }); if ($mx) { $v = [string]$mx } else { continue } }
        if ([string]$cur -eq $v) { continue }
        $old[$k] = $cur
        $rk.SetValue($k, $v, [Microsoft.Win32.RegistryValueKind]::String)
        $set += "$k $cur->$v"
    }
    if (-not $set.Count) { $rec.result = "nothing to change ($($rec.before) MB/s)"; return $rec }
    $restart = {
        $id = [string]$nic.NetConnectionID
        & netsh.exe interface set interface name="$id" admin=disabled 2>&1 | Out-Null
        Start-Sleep -Seconds 3
        & netsh.exe interface set interface name="$id" admin=enabled 2>&1 | Out-Null
        $sw = [Diagnostics.Stopwatch]::StartNew()
        Start-Sleep -Seconds 3
        while ($sw.Elapsed.TotalSeconds -lt 60 -and -not (Test-NimbusServiceReachable $ApiBase)) { Start-Sleep -Seconds 2 }
    }
    & $restart
    $rec.after = Measure-NimbusCurlSpeed $Uri 8
    $rec.changed = $set
    if ($rec.after -ge [math]::Max($rec.before * 1.3, $rec.before + 1)) { $rec.result = "tuned: $($rec.before) -> $($rec.after) MB/s" }
    else {
        foreach ($k in $old.Keys) { if ($null -eq $old[$k]) { $rk.DeleteValue($k, $false) } else { $rk.SetValue($k, [string]$old[$k], [Microsoft.Win32.RegistryValueKind]::String) } }
        & $restart
        $rec.result = "kept its settings ($($rec.before) MB/s; tuned $($rec.after) MB/s was not faster)"
    }
    if ($Log) { & $Log "Network adapter $($rec.adapter), $($rec.driver): $($rec.result); changed $($set -join ', ')" }
    return $rec
}

function Get-NimbusNicDriverInfo {
    <# The connected wired adapter's driver as Windows bound it, read from the registry (Win32_PnPSignedDriver is empty in WinPE):
       description, provider, version, date, INF, and the advanced settings that change throughput. #>
    $nic = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { [string]$_.PNPDeviceID -like 'PCI\*' }) | Select-Object -First 1
    if (-not $nic) { return $null }
    $enum = Get-ItemProperty ("HKLM:\SYSTEM\CurrentControlSet\Enum\" + [string]$nic.PNPDeviceID) -ErrorAction SilentlyContinue
    $info = [ordered]@{ adapter = [string]$nic.Name }
    if ($enum -and $enum.Driver) {
        $c = Get-ItemProperty ("HKLM:\SYSTEM\CurrentControlSet\Control\Class\" + [string]$enum.Driver) -ErrorAction SilentlyContinue
        if ($c) {
            $info.provider = [string]$c.ProviderName; $info.version = [string]$c.DriverVersion; $info.date = [string]$c.DriverDate; $info.inf = [string]$c.InfPath
            $adv = [ordered]@{}
            foreach ($k in '*RSS', '*InterruptModeration', '*LsoV2IPv4', '*TCPChecksumOffloadIPv4', '*ReceiveBuffers', '*TransmitBuffers', '*FlowControl', '*SpeedDuplex', 'EEELinkAdvertisement', '*EEE', 'ReduceSpeedOnPowerDown', 'EnablePME') {
                if ($null -ne $c.$k) { $adv[$k] = [string]$c.$k }
            }
            $info.settings = $adv
        }
    }
    return $info
}

function Measure-NimbusDownloadProbe {
    <# Nick, 2026-10-19: old Nimbus downloads the same Windows file with the same curl in about 4 min on the same T580 and port;
       Nimbus takes 22 min. A short test at the start of the job, before anything is erased, separates the causes: the same
       file for -Seconds as things are, again with the splash viewer stopped (WinPE draws it on the processor; the bootstrap
       starts it again within seconds), and again over IPv4 only; with the processor load and the network driver as bound. #>
    param([Parameter(Mandatory)] [string] $Uri, [int] $Seconds = 12, $Log)
    $curl = Get-NimbusTool 'curl'
    if (-not $curl) { return $null }
    $run = {
        param([string[]] $Extra)
        $args2 = @('-s', '-o', 'NUL', '--max-time', [string]$Seconds, '-w', '%{speed_download} %{remote_ip} %{time_connect}') + $Extra + @($Uri)
        $out = [string](& $curl @args2 2>$null)
        if ($out -match '^([\d.]+)\s+(\S*)\s*([\d.]*)') { return @{ mbps = [math]::Round([double]$Matches[1] / 1MB, 1); ip = $Matches[2]; connectMs = $(if ($Matches[3]) { [int]([double]$Matches[3] * 1000) } else { -1 }) } }
        return @{ mbps = 0; ip = '' }
    }
    $r = [ordered]@{}
    $cpu = { try { [int](@(Get-CimInstance Win32_Processor -ErrorAction Stop | ForEach-Object { $_.LoadPercentage }) | Measure-Object -Average).Average } catch { -1 } }
    $r.asIs = & $run @(); $r.asIs.cpu = & $cpu
    $viewers = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'Show-NimbusSplash\.ps1' })
    if ($viewers.Count) {
        foreach ($v in $viewers) { Stop-Process -Id $v.ProcessId -Force -ErrorAction SilentlyContinue }
        $r.noSplash = & $run @(); $r.noSplash.cpu = & $cpu
        if (Get-Command Confirm-NimbusSplash -ErrorAction SilentlyContinue) { try { $script:splashChecked = $null; Confirm-NimbusSplash } catch { } }
    }
    $r.ipv4 = & $run @('-4')
    # Nick, 2026-10-19: the old Nimbus (same WinPE 26100, same file, one curl) was fast on the same drop and model. It ran the
    # curl.exe its boot image carries (X:\Windows\System32, from the machine that built it) and OSDCloud-style boots switch
    # WinPE's firewall off. Both measured here; whichever is clearly faster is kept for this job.
    $sys = Join-Path $env:SystemRoot 'System32\curl.exe'
    if (Test-Path $sys) {
        $r.sysCurlVersion = [string]((& $sys --version 2>$null) | Select-Object -First 1)
        $saved = $curl; $curl = $sys
        $r.sysCurl = & $run @()
        $curl = $saved
        if ($r.sysCurl.mbps -ge [math]::Max(1.3 * [double]$r.asIs.mbps, [double]$r.asIs.mbps + 2)) { Set-NimbusCurlOverride $sys; $r.usingSysCurl = $true }
    }
    try {
        $r.firewall = [string](((& netsh.exe advfirewall show allprofiles state 2>$null) | Where-Object { $_ -match 'State' } | ForEach-Object { ($_ -split '\s+')[-1] }) -join '/')
        & wpeutil.exe DisableFirewall 2>&1 | Out-Null
        $r.noFirewall = & $run @()
        if ($r.noFirewall.mbps -ge [math]::Max(1.3 * [double]$r.asIs.mbps, [double]$r.asIs.mbps + 2)) { $r.firewallOff = $true }
        else { & wpeutil.exe EnableFirewall 2>&1 | Out-Null }
    } catch { }
    $r.parallel4 = Measure-NimbusCurlParallel $Uri 4 $Seconds
    $r.nic = Get-NimbusNicDriverInfo
    try { $cfg = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = TRUE' -ErrorAction Stop | Where-Object { $_.DefaultIPGateway }) | Select-Object -First 1; $r.net = @{ ip = (@($cfg.IPAddress) -join ','); gateway = (@($cfg.DefaultIPGateway) -join ','); dns = (@($cfg.DNSServerSearchOrder) -join ','); dhcp = [string]$cfg.DHCPServer } } catch { }
    if ($Log) { & $Log ("Download test: as is {0} MB/s (CPU {1}%), splash stopped {2} MB/s (CPU {3}%), IPv4 only {4} MB/s; {5}; driver {6} {7} {8} {9}" -f $r.asIs.mbps, $r.asIs.cpu, $r.noSplash.mbps, $r.noSplash.cpu, $r.ipv4.mbps, $r.asIs.ip, $r.nic.provider, $r.nic.version, $r.nic.date, $r.nic.inf) }
    return $r
}

function Update-NimbusNicDriver {
    <# WinPE's own driver for a wired adapter can be far slower than the maker's (Nick, 2026-10-19: IMG0001096, a ThinkPad T580 on
       WinPE's built-in Intel I219-V driver, downloaded at about 3 MB/s where the old Nimbus, on the same machine and network, was
       much faster). The stick carries Intel's current drivers in X:\Nimbus\Drivers but loads them only for devices with no driver
       at all. Here, at the start of the job and before anything is erased: a connected PCI adapter on Microsoft's own driver gets
       every driver on the stick that names it (Windows keeps the best of them), then the imaging service is waited for again.
       NimbusNicUpgrade = false skips it. Returns what it found and did. #>
    param([string] $DriverRoot = 'X:\Nimbus\Drivers', [string] $ApiBase, [int] $WaitSeconds = 60, $Log)
    $nic = @(Get-CimInstance Win32_NetworkAdapter -Filter 'NetConnectionStatus = 2' -ErrorAction SilentlyContinue | Where-Object { [string]$_.PNPDeviceID -like 'PCI\*' }) | Select-Object -First 1
    if (-not $nic) { return $null }
    $signed = { param($id) @(Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue | Where-Object { [string]$_.DeviceID -eq $id }) | Select-Object -First 1 }
    $d = & $signed ([string]$nic.PNPDeviceID)
    if (-not $d) { $reg = Get-NimbusNicDriverInfo; if ($reg -and $reg.provider) { $d = [pscustomobject]@{ DriverProviderName = $reg.provider; DriverVersion = $reg.version; InfName = $reg.inf } } }
    $rec = [ordered]@{ adapter = [string]$nic.Name; before = $(if ($d) { "$($d.DriverProviderName) $($d.DriverVersion) ($($d.InfName))" } else { 'unknown' }) }
    if ($d -and [string]$d.DriverProviderName -ne 'Microsoft') { $rec.result = "kept (the maker's)"; return $rec }
    if (-not (Test-Path $DriverRoot)) { $rec.result = 'kept (no drivers on the stick)'; return $rec }
    $dev = Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object { [string]$_.DeviceID -eq [string]$nic.PNPDeviceID } | Select-Object -First 1
    $ids = @(@($dev.HardwareID) + @($dev.CompatibleID) | Where-Object { $_ })
    $infIds = @{}; foreach ($f in @(Get-ChildItem $DriverRoot -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)) { $infIds[$f.FullName] = Get-NimbusInfIds $f.FullName }
    $match = @(Select-NimbusMatchingInfs $ids $infIds)
    if (-not $match.Count) { $rec.result = 'kept (no driver on the stick names it)'; return $rec }
    foreach ($inf in $match) {
        $out = @(& drvload.exe $inf 2>&1 | ForEach-Object { "$_" })
        if ($Log) { & $Log "drvload $inf for $($nic.Name): exit $LASTEXITCODE $(($out | Where-Object { $_ } | Select-Object -Last 1))" }
    }
    # The adapter restarts on its new driver: wait for the service to answer again (the next steps retry by themselves anyway).
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Start-Sleep -Seconds 3
    while ($sw.Elapsed.TotalSeconds -lt $WaitSeconds -and -not (Test-NimbusServiceReachable $ApiBase)) { Start-Sleep -Seconds 2 }
    $d2 = & $signed ([string]$nic.PNPDeviceID)
    $rec.after = $(if ($d2) { "$($d2.DriverProviderName) $($d2.DriverVersion) ($($d2.InfName))" } else { 'unknown' })
    $rec.result = $(if ($d2 -and [string]$d2.DriverProviderName -ne 'Microsoft') { "updated, network back in $([int]$sw.Elapsed.TotalSeconds) s" } else { 'unchanged (Windows kept its own)' })
    $rec.drivers = $match.Count
    return $rec
}

function Invoke-StepWait($Step, $Context) {
    $seconds = [int](Get-NimbusParam $Step 'seconds' 5)
    Wait-NimbusSeconds $seconds
    return @{ Message = "Waited $seconds s"; Data = @{} }
}

function Get-NimbusJobSecret($Context, [string] $Name) {
    <# A job secret from ServiceNow: { name, value, fingerprint } (plus sha256 for the enrollment package). ServiceNow releases each
       one once per job, and once more for each of two retries of a step (?retry=1, ?retry=2), each its own logged release
       (laptop, 2026-10-16: IMG0001082's retried local admin step got 410 every time). So what this engine run fetched stays in
       memory for the rest of the run (never on disk, never logged), and a 410 (released before a restart, or before IT pressed
       Retry, which empties this) asks again as the next retry. When all are used, the value from earlier in this run, if any. #>
    if ($null -eq $Context.SecretAnswers) { $Context.SecretAnswers = @{} }
    if ($Context.SecretAnswers.ContainsKey($Name)) { return $Context.SecretAnswers[$Name] }
    foreach ($retry in 0, 1, 2) {
        try { $answer = & $Context.Api 'GET' ("secret/$Name" + $(if ($retry) { "?retry=$retry" } else { '' })) $null }
        catch {
            if ([string]$_.Exception.Data['Status'] -ne '410' -and $_.Exception.Message -notmatch '\b410\b') { throw }
            if ($Context.Log) { & $Context.Log "Secret $Name was released before$(if ($retry) { " (retry $retry too)" }); asking again as a retry of the step" 'WARN' }
            continue
        }
        if ($retry -and $Context.Log) { & $Context.Log "Secret $Name received again for retry $retry of the step" }
        $Context.SecretAnswers[$Name] = $answer
        return $answer
    }
    if ($Context.SecretEarlier -and $Context.SecretEarlier.ContainsKey($Name)) {
        if ($Context.Log) { & $Context.Log "Secret ${Name}: ServiceNow has sent it for every retry; using the one it sent earlier in this run" 'WARN' }
        $Context.SecretAnswers[$Name] = $Context.SecretEarlier[$Name]
        return $Context.SecretEarlier[$Name]
    }
    throw "ServiceNow has already sent the secret $Name for this job and both retries of the step (410); start a new attempt of the job to get it again"
}

function Test-NimbusLogonTypeDenied([Exception] $Exception) {
    # ERROR_LOGON_TYPE_NOT_GRANTED (1385, HRESULT 0x80070569) anywhere in the chain: the credentials were accepted, a policy
    # refused the kind of sign-in.
    for ($e = $Exception; $e; $e = $e.InnerException) {
        foreach ($code in @($e.HResult, $(if ($e -is [ComponentModel.Win32Exception]) { $e.NativeErrorCode }), $(try { $e.ErrorCode } catch { $null }))) {
            if ($null -ne $code -and ([int64]$code -eq 1385 -or [int64]$code -eq -2147023511)) { return $true }
        }
        if ($e.Message -match 'not been granted the requested logon type') { return $true }
    }
    return $false
}

function Get-NimbusSecretFingerprint([string] $JobNumber, [string] $Value) {
    # The same proof ServiceNow writes when it releases a secret (laptop, 2026-10-16): the first 12 lowercase hex characters of
    # SHA-256 over the UTF-8 bytes of "<job number>:<value>". Never the value itself.
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $hash = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("${JobNumber}:$Value")) } finally { $sha.Dispose() }
    return (-join ($hash | ForEach-Object { $_.ToString('x2') })).Substring(0, 12)
}

function Get-NimbusLocalAdminChange([string] $File = (Join-Path $env:ProgramData 'Nimbus\local-admin.json')) {
    <# Whether the local admin's password changed after imaging set it (laptop, 2026-10-16: devices had a LocalAdmin password that is
       not the one in Settings, most likely Intune LAPS rotating it after enrollment). The local admin step writes the account and
       the time it set the password (no secret); Windows' own PasswordLastSet newer than that means something changed it. The
       Windows LAPS log's events since then say whether LAPS ran. $null when there is nothing to compare. #>
    if (-not (Test-Path $File)) { return $null }
    $rec = Get-Content $File -Raw | ConvertFrom-Json
    $user = Get-LocalUser -Name ([string]$rec.account) -ErrorAction SilentlyContinue
    if (-not $user -or -not $user.PasswordLastSet) { return $null }
    $setUtc = ([datetime]$rec.setUtc).ToUniversalTime()
    $lastUtc = $user.PasswordLastSet.ToUniversalTime()
    $laps = @()
    try { $laps = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-LAPS/Operational'; StartTime = $setUtc.ToLocalTime() } -ErrorAction Stop) } catch { }
    return [pscustomobject]@{ account = [string]$rec.account; stepId = [string]$rec.stepId; setUtc = $setUtc.ToString('o'); passwordLastSetUtc = $lastUtc.ToString('o')
        changed = ($lastUtc -gt $setUtc.AddSeconds(5)); lapsEvents = $laps.Count; lapsEventIds = @($laps | ForEach-Object { $_.Id } | Sort-Object -Unique) }
}

function Invoke-StepSecretCheck($Step, $Context) {
    $name = Get-NimbusParam $Step 'name' $null
    if (-not $name) { throw 'secret-check needs params.name' }
    $secret = Get-NimbusJobSecret $Context $name
    if (-not $secret.value) { throw "Secret $name came back empty" }
    # Never log or post the value. Keep it in memory for later steps only.
    $Context.Secrets[$name] = $secret.value
    return @{ Message = "Secret $name received"; Data = @{} }
}

function Protect-NimbusLogText([string] $Text) {
    # Anything long enough to be a secret blob (the domain join file is base64 and holds the computer account's password) is cut out, and
    # anything shaped like a BitLocker recovery password (8 groups of 6 digits) is masked: Enable-BitLocker printed one into a step's
    # output, and so into the job's logs (IMG0001195, 2026-11-05). ServiceNow masks the same shape when it shows a log.
    $t = [regex]::Replace($Text, '[A-Za-z0-9+/]{120,}={0,2}', '<removed>')
    return [regex]::Replace($t, '\b\d{6}(?:-\d{6}){7}\b', '[BitLocker recovery key]')
}

function Save-NimbusJoinLogs([string] $Dir, [string] $WindowsDir = $env:SystemRoot, $State) {
    <# Windows' own record of the domain join, next to the Nimbus logs so the log upload sends it (Nick, 2026-10-23: verify the
       join from the logs): NetSetup.LOG (the join itself), the join lines of setup's setupact.log (the unattended offline join in
       the specialize pass), and what this Windows says now (domain-state.log). Long secret-like strings are cut out. Returns
       the files written. #>
    $out = @()
    $net = Join-Path $WindowsDir 'debug\NetSetup.LOG'
    if (Test-Path $net) {
        $f = Join-Path $Dir 'windows-netsetup.log'
        [IO.File]::WriteAllText($f, (Protect-NimbusLogText ([IO.File]::ReadAllText($net))), (New-Object Text.UTF8Encoding($false))); $out += $f
    }
    $lines = @()
    foreach ($s in @((Join-Path $WindowsDir 'Panther\UnattendGC\setupact.log'), (Join-Path $WindowsDir 'Panther\setupact.log'))) {
        if (Test-Path $s) { $lines += @(Get-Content $s -ErrorAction SilentlyContinue | Where-Object { $_ -match 'djoin|UnattendedJoin|OfflineIdentification|offline domain|NetJoin|ODJ|JoinDomain|Provision' } | ForEach-Object { "$(Split-Path (Split-Path $s) -Leaf): $_" }) }
    }
    if ($lines.Count) { $f = Join-Path $Dir 'windows-join-setup.log'; [IO.File]::WriteAllText($f, (Protect-NimbusLogText ($lines -join "`r`n")), (New-Object Text.UTF8Encoding($false))); $out += $f }
    $st = $(if ($State) { $State } else { Get-NimbusDomainState })
    $f = Join-Path $Dir 'domain-state.log'
    [IO.File]::WriteAllText($f, (@("$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') Computer name: $env:COMPUTERNAME", "Part of a domain: $($st.partOfDomain)", "Domain: $($st.domain)",
        "A domain controller answers from this network: $($st.dcFound)", "Secure channel works: $(if ($st.dcFound) { $st.ok } else { 'not checked (no domain controller)' })", "Note: $($st.why)") -join "`r`n"),
        (New-Object Text.UTF8Encoding($false))); $out += $f
    return $out
}

function Invoke-StepLogUpload($Step, $Context) {
    $sas = & $Context.Api 'POST' 'logsas' @{}
    # Hybrid jobs at first boot: Windows' own join logs go up with the rest.
    if ($Context.FirstBoot -and $Context.LogFile -and @($Context.Plan.steps | Where-Object { $_.type -eq 'offline-domain-join' -and $_.disabled -ne $true }).Count) {
        try { $null = Save-NimbusJoinLogs -Dir (Split-Path $Context.LogFile) -State $Context.DomainState } catch { & $Context.Log "Windows' join logs not saved: $($_.Exception.Message)" 'WARN' }
    }
    $uri = [Uri] $sas.uploadUrl
    $base = $uri.GetLeftPart([UriPartial]::Path).TrimEnd('/')
    # Every log of this phase (first boot also has its setup and ready-watch logs), and the
    # splash's own error notes when there are any.
    $files = @(Get-ChildItem (Split-Path $Context.LogFile) -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -eq '.log' } | ForEach-Object { $_.FullName })
    if ($Context.SplashFile -and (Test-Path "$($Context.SplashFile).viewer.log")) { $files += "$($Context.SplashFile).viewer.log" }
    # The ConfigMgr client's own setup logs and the BitLocker script's log, when this device has them (where the client's minutes go).
    if ($Context.FirstBoot) {
        foreach ($f in @("$env:SystemRoot\ccmsetup\Logs\ccmsetup.log", "$env:SystemRoot\ccmsetup\Logs\client.msi.log", "$env:ProgramData\Nimbus\BitLocker\bitlocker.log")) {
            if (Test-Path $f) { $copy = Join-Path (Split-Path $Context.LogFile) ('device-' + (Split-Path $f -Leaf)); Copy-Item $f $copy -Force; if ($files -notcontains $copy) { $files += $copy } }
        }
    }
    if (-not $files.Count) { $files = @($Context.LogFile) }
    foreach ($f in $files) {
        $name = Split-Path $f -Leaf
        $copy = "$f.upload"
        Copy-Item $f $copy -Force
        # Masked on the way out (Protect-NimbusLogText): a key or secret that reached a log file never reaches Azure.
        try { [IO.File]::WriteAllText($copy, (Protect-NimbusLogText ([IO.File]::ReadAllText($copy))), (New-Object Text.UTF8Encoding($false))) } catch { }
        Invoke-WebRequest -Method Put -Uri ($base + '/' + $name + $uri.Query) -InFile $copy `
            -Headers @{ 'x-ms-blob-type' = 'BlockBlob' } -ContentType 'text/plain' -UseBasicParsing -TimeoutSec 120 | Out-Null
        Remove-Item $copy -Force
    }
    return @{ Message = "Uploaded the setup logs ($($files.Count) file$(if ($files.Count -ne 1) { 's' }))"; Data = @{} }
}

function Save-NimbusResumeRecord($Context) {
    <# The job, on the new Windows volume, for the boot image to find after an unexpected restart
       (stage winpe). "Stage first boot" replaces it with the full first-boot job (stage firstboot). #>
    if (-not $Context.Target -or -not $Context.JobToken) { return }
    $root = $Context.Target.Windows + '\ProgramData\Nimbus'
    New-Item -ItemType Directory -Force -Path $root | Out-Null
    $record = [ordered]@{ stage = 'winpe'; apiBase = $Context.ApiBase; jobId = $Context.Plan.jobId; jobToken = $Context.JobToken
        seq = [int](& $Context.CurrentSeq) }
    # Straight to the disk (write-through, flushed): the power can go seconds later.
    $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json))
    $fs = New-Object IO.FileStream (($root + '\job.json'), [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::WriteThrough)
    try { $fs.Write($bytes, 0, $bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() }
    # The job token is a credential: SYSTEM and Administrators only.
    Invoke-NimbusExe 'icacls.exe' @($root, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F') 'icacls' | Out-Null
}

#region Recovery loader (HTTPS boot plan, docs/13-onsite-https-boot.md)
# The signed iPXE loader (iPXE 2.0.0 release, x86_64-sb, engine\ipxe): iPXE's Microsoft-signed shim, which starts ipxe.efi (its own
# drivers for common network cards, the firmware's driver for the rest; snponly, firmware driver only, hung in the lab on
# 2026-10-30). Pinned: only these exact files are ever written to a disk.
$script:NimbusLoaderFiles = [ordered]@{
    'shimx64.efi' = '83ad71c7d4f2cf328b75b653d09bf3bea5f29bee2e67ca058f37d83c07133885'
    'ipxe.efi' = '6558e37887516b246d6a97122e8d18bedfe4197b7ba7f67bf1bf102a16678d33'
}
# What the loader adds to \EFI\BOOT next to the fallback boot file: iPXE under both names a shim may start, and its script.
$script:NimbusLoaderNames = @('ipxe.efi', 'grubx64.efi', 'autoexec.ipxe')

function New-NimbusLoaderScript([string] $Link) {
    # The loader's iPXE script, tried again every 30 seconds while the network or the link is not there. First wimboot: the boot
    # image's four files (published next to the ISO by Nimbus Server) are downloaded whole, then Windows starts from memory, so its
    # boot manager never reads through iPXE's network driver (a ThinkCentre M90q Gen 3, Intel I219-LM, reset about 10 seconds into
    # sanboot, 2026-11-09). The boot manager and BCD are the ISO's own. If any wimboot download fails (a site published before
    # wimboot, a file missing), the old way: sanboot of the ISO itself, as from a stick (lab 2026-10-29).
    # The two failures are told apart, with iPXE's error code, so a technician at the screen knows which it is; a failed load names the
    # link and iPXE's page for the code (the Dell in Houston, 2026-11-05: "missing boot image or something", the code not noted).
    if ($Link -notmatch '^https?://[^\s"]+$') { throw "The boot link must be one http or https URL, not '$Link'" }
    $folder = ($Link -replace '[?#].*$', '') -replace '/[^/]*$', ''
    $files = @(foreach ($f in 'bootx64.efi', 'BCD', 'boot.sdi', 'boot.wim') { "initrd $folder/$f $f || goto san`n" }) -join ''
    return "#!ipxe`necho Nimbus recovery loader: starting the Nimbus boot image`n:retry`ndhcp || goto nonet`necho Loading Nimbus from Azure. The screen stays black for several minutes: this is normal, do not turn it off.`n" +
        "imgfree`nkernel $folder/wimboot gui || goto san`n$files" + "boot || goto san`n" +
        ":san`necho Nimbus is loading the whole boot image instead (error `${errno})`nimgfree`nsanboot --no-describe $Link || goto nolink`n" +
        ":nonet`necho Nimbus has no network address yet (error `${errno}): check the cable. Trying again in 30 seconds`nsleep 30`ngoto retry`n" +
        ":nolink`necho Nimbus could not load the boot image from $Link (error `${errno}). The line above says why; details: https://ipxe.org/err/`${errno} . Trying again in 30 seconds`nsleep 30`ngoto retry`n"
}

function Install-NimbusRecoveryLoader {
    <# Right after the wipe, in WinPE (before Windows exists or is onboarded to Defender): the signed loader as the new EFI
       partition's fallback boot file, so a restart or power cut before Windows is ready boots back into Nimbus from the boot link
       and the job carries on from its resume record. Remove-NimbusRecoveryLoader takes it out again after bcdboot, so the
       finished device keeps no non-Microsoft boot files (Nick, 2026-10-29: devices isolate on Defender alerts). #>
    param([Parameter(Mandatory)] [string] $System, [Parameter(Mandatory)] [string] $Link, [string] $Source = (Join-Path $PSScriptRoot 'ipxe'),
          [string] $Folder = 'EFI\BOOT', [string] $BootName = 'BOOTX64.EFI')
    $script = New-NimbusLoaderScript $Link
    foreach ($f in $script:NimbusLoaderFiles.Keys) {
        $p = Join-Path $Source $f
        if (-not (Test-Path $p)) { throw "The recovery loader file $f is missing from the engine" }
        if ((Get-FileHash $p -Algorithm SHA256).Hash.ToLower() -ne $script:NimbusLoaderFiles[$f]) { throw "The recovery loader file $f does not match its pinned SHA-256" }
    }
    $dir = Join-Path $System $Folder
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    # Straight to the disk (write-through, flushed), like the resume record: the boot image caches writes, and the lab proof
    # (IMG0001155, power cut seconds after the partition step) found the EFI partition empty. The caller flushes the volume too.
    $write = { param([string] $Path, [byte[]] $Bytes)
        $fs = New-Object IO.FileStream ($Path, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::WriteThrough)
        try { $fs.Write($Bytes, 0, $Bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() } }
    $ipxe = [IO.File]::ReadAllBytes((Join-Path $Source 'ipxe.efi'))
    & $write (Join-Path $dir $BootName) ([IO.File]::ReadAllBytes((Join-Path $Source 'shimx64.efi')))
    foreach ($n in 'ipxe.efi', 'grubx64.efi') { & $write (Join-Path $dir $n) $ipxe }
    & $write (Join-Path $dir 'autoexec.ipxe') ((New-Object Text.UTF8Encoding($false)).GetBytes($script))
    return @{ link = $Link; files = @($BootName) + $script:NimbusLoaderNames }
}

function Remove-NimbusRecoveryLoader {
    <# After bcdboot: the loader's files gone from \EFI\BOOT, and the fallback boot file Windows' own boot manager (bcdboot writes
       it; copied from \EFI\Microsoft\Boot when the shim is still there). FAT ignores case, so BOOTX64.EFI and Windows' bootx64.efi
       are one file. Returns what it removed and whether it had to replace the fallback. #>
    param([Parameter(Mandatory)] [string] $System)
    $dir = Join-Path $System 'EFI\BOOT'
    $removed = @(foreach ($n in $script:NimbusLoaderNames) { $p = Join-Path $dir $n; if (Test-Path $p) { Remove-Item $p -Force; $n } })
    $fallback = Join-Path $dir 'BOOTX64.EFI'
    $replaced = $false
    if ((Test-Path $fallback) -and (Get-FileHash $fallback -Algorithm SHA256).Hash.ToLower() -eq $script:NimbusLoaderFiles['shimx64.efi']) {
        $mgr = Join-Path $System 'EFI\Microsoft\Boot\bootmgfw.efi'
        if (-not (Test-Path $mgr)) { throw "Windows' boot manager is missing from the EFI partition, so the recovery loader cannot be replaced" }
        Copy-Item $mgr $fallback -Force; $replaced = $true
    }
    return @{ removed = $removed; fallbackReplaced = $replaced }
}

# Azure Boot (Nick, 2026-11-02: "i cant have different rules per laptop"; about 2500 Lenovos): the same F12 entry on every laptop. Firmware
# HTTP boot cannot be that rule: a ThinkPad T580 listed an entry holding the link but reloaded its menu at once (IMG0001165, no network
# attempt), and Dell's tools cannot set the link. So the entry points at the signed loader, kept in \EFI\Nimbus, and iPXE fetches the ISO from
# the link. Written in WinPE after bcdboot (never from Windows), second after Windows Boot Manager, so a Windows that cannot start falls
# through to Nimbus and F12 lists it; the boot image still needs a technician (claim, PIN or assignment) before it images anything.
$script:NimbusEfiGlobal = '{8BE4DF61-93CA-11D2-AA0D-00E098032B8C}'

# Every image has Azure Boot (Nick, 2026-11-02: "All images should have tgis as a requirement"): a task sequence cannot leave it out by
# accident, and a device whose entry cannot be written stops at Apply Windows. Lab VMs skip it; NimbusHttpBootEntry false turns it off on purpose.
$script:NimbusAzureBootLink = 'https://examplenimbus.z19.web.core.windows.net/boot/{signing}/nimbus-boot.iso'

function Get-NimbusAzureBootPlan($Variables) {
    # Whether this job writes the entry, and the link. NimbusHttpBootEntry and NimbusBootLink override the defaults.
    $v = if ($Variables) { $Variables } else { @{} }
    $set = [string]$v['NimbusHttpBootEntry']
    # A virtual machine gets no entry unless the sequence asks (it is reimaged from its host, and its firmware may never trust the loader).
    $wanted = if ($set) { $set -match '^(true|1|yes)$' } else { -not [string]$v['LabVirtual'] -and [string]$v['VirtualMachine'] -ne 'true' }
    $link = [string]$v['NimbusBootLink']
    return @{ wanted = [bool]$wanted; link = $(if ($link) { $link } else { $script:NimbusAzureBootLink }) }
}

function Resolve-NimbusBootLink {
    # NimbusBootLink may hold {signing}: the Secure Boot signing of the boot image that started this device (its build.json), which
    # this firmware has just accepted, so the link never points at an ISO the device would refuse.
    param([string] $Link, [string] $Signing)
    if ($Link -notmatch '\{signing\}') { return $Link }
    if (-not $Signing) {
        try { $Signing = [string]([IO.File]::ReadAllText((Join-Path (Split-Path (Split-Path $PSScriptRoot)) 'build.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json).bootSigning } catch { }
    }
    if ($Signing -notmatch '^\d{4}$') { throw 'The boot link names {signing}, and this boot image does not say which signing it is' }
    return ($Link -replace '\{signing\}', $Signing)
}

function New-NimbusFileLoadOption {
    # EFI_LOAD_OPTION: active, the description (UTF-16, ended by a null), then HD(partition, GPT, its GUID, start, size)/File(path) and the end node.
    param([Parameter(Mandatory)] [string] $Description, [Parameter(Mandatory)] [uint32] $PartitionNumber, [Parameter(Mandatory)] [uint64] $StartLba,
          [Parameter(Mandatory)] [uint64] $SizeLba, [Parameter(Mandatory)] [guid] $PartitionGuid, [Parameter(Mandatory)] [string] $Path)
    if ($Path -notmatch '^\\[^/]+$') { throw "The boot file must be a full path on the EFI partition, not '$Path'" }
    $hd = [byte[]](0x04, 0x01) + [BitConverter]::GetBytes([uint16]42) + [BitConverter]::GetBytes($PartitionNumber) + [BitConverter]::GetBytes($StartLba) +
        [BitConverter]::GetBytes($SizeLba) + $PartitionGuid.ToByteArray() + [byte[]](0x02, 0x02)
    $name = [Text.Encoding]::Unicode.GetBytes($Path + [char]0)
    $file = [byte[]](0x04, 0x04) + [BitConverter]::GetBytes([uint16](4 + $name.Length)) + $name
    $dp = $hd + $file + [byte[]](0x7F, 0xFF, 0x04, 0x00)
    $desc = [Text.Encoding]::Unicode.GetBytes($Description + [char]0)
    return [byte[]]([BitConverter]::GetBytes([uint32]1) + [BitConverter]::GetBytes([uint16]$dp.Length) + $desc + $dp)
}

function ConvertFrom-NimbusLoadOption([byte[]] $Bytes) {
    # A Boot#### value's description, and its file path when the device path ends in one.
    if (-not $Bytes -or $Bytes.Length -lt 8) { return $null }
    $i = 6
    while ($i + 1 -lt $Bytes.Length -and ($Bytes[$i] -ne 0 -or $Bytes[$i + 1] -ne 0)) { $i += 2 }
    $at = $i + 2; $path = $null
    while ($at + 4 -le $Bytes.Length -and $Bytes[$at] -ne 0x7F) {
        $len = [BitConverter]::ToUInt16($Bytes, $at + 2)
        if ($len -lt 4 -or $at + $len -gt $Bytes.Length) { break }
        if ($Bytes[$at] -eq 0x04 -and $Bytes[$at + 1] -eq 0x04) { $path = [Text.Encoding]::Unicode.GetString($Bytes, $at + 4, $len - 6) }
        $at += $len
    }
    return @{ Description = [Text.Encoding]::Unicode.GetString($Bytes, 6, $i - 6); Path = $path; Active = [bool]($Bytes[0] -band 1) }
}

function Get-NimbusBootOrderWith {
    # The boot order with Entry right after After (last when After is not in it); every other entry kept, in its order.
    param([uint16[]] $Order = @(), [Parameter(Mandatory)] [uint16] $Entry, $After)
    $rest = @($Order | Where-Object { $_ -ne $Entry })
    $at = if ($null -ne $After) { [array]::IndexOf([uint16[]]$rest, [uint16]$After) } else { -1 }
    if ($at -lt 0) { return [uint16[]](@($rest) + $Entry) }
    $tail = if ($at + 1 -lt $rest.Count) { @($rest[($at + 1)..($rest.Count - 1)]) } else { @() }
    return [uint16[]](@($rest[0..$at]) + $Entry + $tail)
}

function Initialize-NimbusFirmware {
    if ('NimbusFirmware' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class NimbusFirmware {
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sa, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle h, uint code, IntPtr inBuf, int inSize, byte[] outBuf, int outSize, out int returned, IntPtr overlapped);
    // The volume's own answer, for IOCTL codes that need no access rights (the storage cmdlets' list lags behind diskpart in WinPE).
    public static byte[] VolumeInfo(string letter, uint code, int size) {
        using (SafeFileHandle h = CreateFile(@"\\.\" + letter + ":", 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero)) {
            if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            byte[] b = new byte[size]; int n;
            if (!DeviceIoControl(h, code, IntPtr.Zero, 0, b, size, out n, IntPtr.Zero)) throw new Win32Exception(Marshal.GetLastWin32Error());
            return b;
        }
    }
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern uint GetFirmwareEnvironmentVariableExW(string name, string guid, byte[] buffer, uint size, out uint attributes);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool SetFirmwareEnvironmentVariableExW(string name, string guid, byte[] value, uint size, uint attributes);
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool LookupPrivilegeValue(string system, string name, out long luid);
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct TokenPrivilege { public uint Count; public long Luid; public uint Attributes; }
    [DllImport("advapi32.dll", SetLastError = true)]
    static extern bool AdjustTokenPrivileges(IntPtr token, bool disableAll, ref TokenPrivilege state, uint length, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();
    public static void EnablePrivilege() {
        IntPtr token; long luid;
        if (!OpenProcessToken(GetCurrentProcess(), 0x28, out token)) throw new Win32Exception(Marshal.GetLastWin32Error());
        if (!LookupPrivilegeValue(null, "SeSystemEnvironmentPrivilege", out luid)) throw new Win32Exception(Marshal.GetLastWin32Error());
        TokenPrivilege tp = new TokenPrivilege { Count = 1, Luid = luid, Attributes = 2 };
        if (!AdjustTokenPrivileges(token, false, ref tp, 0, IntPtr.Zero, IntPtr.Zero) || Marshal.GetLastWin32Error() != 0) throw new Win32Exception(Marshal.GetLastWin32Error());
    }
    // null when the variable does not exist (ERROR_ENVVAR_NOT_FOUND).
    // The Secure Boot db holds several certificates and can pass 8 KB: a bigger buffer then (ERROR_INSUFFICIENT_BUFFER).
    public static byte[] Get(string name, string guid) {
        foreach (int size in new int[] { 8192, 131072 }) {
            byte[] buffer = new byte[size]; uint attributes;
            uint n = GetFirmwareEnvironmentVariableExW(name, guid, buffer, (uint)buffer.Length, out attributes);
            if (n == 0) { int e = Marshal.GetLastWin32Error(); if (e == 203) return null; if (e == 122 && size == 8192) continue; throw new Win32Exception(e); }
            Array.Resize(ref buffer, (int)n); return buffer;
        }
        return null;
    }
    public static void Set(string name, string guid, byte[] value, uint attributes) {
        if (!SetFirmwareEnvironmentVariableExW(name, guid, value, (uint)value.Length, attributes)) throw new Win32Exception(Marshal.GetLastWin32Error());
    }
}
'@
}

function Get-NimbusSecureBootTrust {
    <# Read only: whether Secure Boot is on and which Microsoft certificate authorities the firmware's db holds. The Azure Boot loader
       (iPXE's shim) is signed only by Microsoft's third-party CA, "Microsoft Corporation UEFI CA 2011"; Secured-core models ship
       without it (Dell Pro 5 14, 2026-11-06: F12, Nimbus Azure Boot, then SupportAssist diagnostics and OS Recovery: the loader never
       ran). -Db and -SecureBoot are for tests. #>
    param([byte[]] $Db, $SecureBoot)
    $out = [ordered]@{ known = $false; secureBoot = $null; loaderTrusted = $null; thirdParty2011 = $null; thirdParty2023 = $null; windows2011 = $null; windows2023 = $null; why = '' }
    if ($PSBoundParameters.ContainsKey('SecureBoot')) { $out.secureBoot = [bool]$SecureBoot }
    else { $sb = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction SilentlyContinue; if ($sb) { $out.secureBoot = [bool]$sb.UEFISecureBootEnabled } }
    if (-not $PSBoundParameters.ContainsKey('Db')) {
        try { Initialize-NimbusFirmware; [NimbusFirmware]::EnablePrivilege(); $Db = [NimbusFirmware]::Get('db', '{d719b2cb-3d3a-4596-a3bc-dad00e67656f}') }
        catch { $out.why = "the Secure Boot db could not be read ($($_.Exception.Message))"; return $out }
    }
    if ($null -eq $Db -or -not $Db.Length) { $out.why = 'the firmware has no Secure Boot db'; return $out }
    # The certificates' names are plain text inside the db's DER: enough to tell which authorities it trusts.
    $text = [Text.Encoding]::ASCII.GetString($Db)
    $out.known = $true
    $out.thirdParty2011 = $text.Contains('Microsoft Corporation UEFI CA 2011')
    $out.thirdParty2023 = $text.Contains('Microsoft UEFI CA 2023')
    $out.windows2011 = $text.Contains('Microsoft Windows Production PCA 2011')
    $out.windows2023 = $text.Contains('Windows UEFI CA 2023')
    # With Secure Boot off the firmware runs any loader.
    $out.loaderTrusted = ($out.secureBoot -eq $false) -or $out.thirdParty2011
    return $out
}

function ConvertFrom-NimbusPartitionInfo([byte[]] $Info, [int] $BytesPerSector) {
    # PARTITION_INFORMATION_EX of a GPT partition, in the sectors a firmware device path counts in.
    if ([BitConverter]::ToInt32($Info, 0) -ne 1) { throw 'This partition is not on a GPT disk' }
    return @{ Number = [BitConverter]::ToUInt32($Info, 24); StartLba = [uint64]([BitConverter]::ToInt64($Info, 8) / $BytesPerSector)
        SizeLba = [uint64]([BitConverter]::ToInt64($Info, 16) / $BytesPerSector)
        Type = New-Object Guid (,[byte[]]$Info[32..47]); Guid = New-Object Guid (,[byte[]]$Info[48..63]) }
}

function Get-NimbusVolumePartition([string] $Drive) {
    # Asks the volume itself (IOCTL_DISK_GET_PARTITION_INFO_EX, IOCTL_DISK_GET_DRIVE_GEOMETRY): Get-Partition in WinPE did not yet know the letter
    # diskpart gave the EFI partition (IMG0001166: "No partition S: on disk 0").
    Initialize-NimbusFirmware
    $letter = $Drive.TrimEnd(':')
    $sector = [BitConverter]::ToInt32([NimbusFirmware]::VolumeInfo($letter, 0x70000, 24), 20)
    return ConvertFrom-NimbusPartitionInfo ([NimbusFirmware]::VolumeInfo($letter, 0x70048, 144)) $sector
}

function Install-NimbusAzureBootEntry {
    <# In WinPE after bcdboot: the signed loader in \EFI\Nimbus and a firmware entry for it, right after Windows Boot Manager in the boot order.
       Updates its own entry when it is already there (same description), so a reimage never adds a second one. Every other entry and
       its place stay as they are. Returns the entry's number and the boot order. #>
    param([Parameter(Mandatory)] [string] $System, [Parameter(Mandatory)] [string] $Link, [string] $Description = 'Nimbus Azure Boot')
    Assert-NimbusWinPE
    $part = Get-NimbusVolumePartition $System
    if ([string]$part.Type -ne 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b') { throw "$System is not the EFI partition" }
    $loader = Install-NimbusRecoveryLoader -System $System -Link $Link -Folder 'EFI\Nimbus' -BootName 'shimx64.efi'
    $value = New-NimbusFileLoadOption -Description $Description -PartitionNumber $part.Number -StartLba $part.StartLba -SizeLba $part.SizeLba `
        -PartitionGuid $part.Guid -Path '\EFI\Nimbus\shimx64.efi'
    [NimbusFirmware]::EnablePrivilege()
    $g = $script:NimbusEfiGlobal
    $orderBytes = [NimbusFirmware]::Get('BootOrder', $g)
    $order = [uint16[]]@(if ($orderBytes) { for ($i = 0; $i + 1 -lt $orderBytes.Length; $i += 2) { [BitConverter]::ToUInt16($orderBytes, $i) } })
    $mine = $null; $windows = $null; $used = @{}
    foreach ($n in 0..255) {
        $b = [NimbusFirmware]::Get(('Boot{0:X4}' -f $n), $g)
        if (-not $b) { continue }
        $used[$n] = $true
        $o = ConvertFrom-NimbusLoadOption $b
        if ($null -eq $mine -and $o.Description -eq $Description) { $mine = $n }
        if ($null -eq $windows -and $o.Description -eq 'Windows Boot Manager' -and $order -contains [uint16]$n) { $windows = $n }
    }
    if ($null -eq $mine) { $mine = @(0..255 | Where-Object { -not $used[$_] -and $order -notcontains [uint16]$_ })[0] }
    if ($null -eq $mine) { throw 'No free firmware boot entry number' }
    # NV + boot service + runtime access, as every boot entry.
    [NimbusFirmware]::Set(('Boot{0:X4}' -f $mine), $g, $value, 7)
    $newOrder = Get-NimbusBootOrderWith -Order $order -Entry ([uint16]$mine) -After $(if ($null -ne $windows) { [uint16]$windows } else { $null })
    $bytes = [byte[]]@(foreach ($e in $newOrder) { [BitConverter]::GetBytes([uint16]$e) })
    [NimbusFirmware]::Set('BootOrder', $g, $bytes, 7)
    $check = ConvertFrom-NimbusLoadOption ([NimbusFirmware]::Get(('Boot{0:X4}' -f $mine), $g))
    if (-not $check -or $check.Path -ne '\EFI\Nimbus\shimx64.efi') { throw "The firmware did not keep the boot entry Boot$('{0:X4}' -f $mine)" }
    return @{ entry = ('Boot{0:X4}' -f $mine); order = @($newOrder | ForEach-Object { '{0:X4}' -f $_ }); afterWindows = ($null -ne $windows); files = $loader.files }
}

#region Azure Boot test, once per model (HANDOFF (29b), (30b); Nick, 2026-11-12: "We are only wanting to test azure boot once per model")
# Run in WinPE at the restart into Windows, never from Windows: Windows is not there yet, so nothing touches the boot setup of an
# onboarded device (devices isolate on Defender alerts). The device's own Nimbus Azure Boot entry is the next boot, once (BootNext),
# with a test script in its folder; the boot image it loads from Azure finds the marker on the disk, tells ServiceNow, puts the usual
# script back and restarts into Windows (Start-Nimbus.ps1, Complete-NimbusAzureBootTest). First boot then sends the result.
$script:NimbusAzureTestMarker = 'ProgramData\Nimbus\azure-boot-test.json'
# Off for real devices again (0.14.22; on for every device since 2026-11-13, Nick: "Is fine. It works already"): IMG0001369, a ThinkPad
# P73, never came back from the test's boot image (2026-11-19), and a hang or blue screen there is beyond anything Nimbus code can time
# out. Only a task sequence (or lab job) with the variable NimbusAzureBootTestRun=true runs it. ServiceNow's nimbus.azureboot.loader "off"
# still stops all tests at once.
$script:NimbusAzureBootTestLive = $false

function New-NimbusAzureTestScript {
    <# The loader's script for the test: the boot image by wimboot, as a reimage loads it, each stage told to ServiceNow by a plain HTTPS
       GET (iPXE has no POST; the nonce is the only key: one job, 30 minutes, 20 calls). A wimboot failure tells its stage and iPXE's error
       code, then sanboot as always; after two tries with no network or no boot image it hands back to the firmware, which starts Windows
       next, so a failed test never holds up the image for long. #>
    param([Parameter(Mandatory)] [string] $Link, [Parameter(Mandatory)] [string] $ApiBase, [Parameter(Mandatory)] [string] $Nonce)
    if ($Link -notmatch '^https?://[^\s"]+$') { throw "The boot link must be one http or https URL, not '$Link'" }
    if ($ApiBase -notmatch '^https://[^\s"?#]+$') { throw "The service address must be one https URL, not '$ApiBase'" }
    if ($Nonce -notmatch '^[0-9A-Fa-f]{16,64}$') { throw 'The test nonce must be 16 to 64 hex characters' }
    $folder = ($Link -replace '[?#].*$', '') -replace '/[^/]*$', ''
    $t = "$($ApiBase.TrimEnd('/'))/boot/azure-test/$Nonce"
    # The usual loader (New-NimbusLoaderScript: wimboot, then sanboot) with the reports added and two tries instead of trying forever, so
    # it is safe to stay on the device when an older boot image from Azure does not put the usual one back: a later reimage loads the
    # same way, and a dead nonce only makes its reports go unheard (Nick, 2026-11-13: no boot image rebuild for this).
    $files = @(foreach ($f in 'bootx64.efi', 'BCD', 'boot.sdi', 'boot.wim') { "initrd $folder/$f $f || goto files" }) -join "`n"
    $tell = { param([string] $Query) "imgfetch --name report $t`?$Query || echo (Nimbus could not report the Azure Boot test step: error `${errno})" }
    $lines = @(
        '#!ipxe'
        'echo Nimbus recovery loader: starting the Nimbus boot image'
        'set tries:int32 0'
        ':retry'
        'inc tries'
        'iseq ${tries} 3 && goto giveup || goto try'
        ':try'
        'dhcp || goto nonet'
        (& $tell 'stage=dhcp&chip=${net0/chip}')
        'echo Loading Nimbus from Azure. The screen stays black for several minutes: this is normal, do not turn it off.'
        'imgfree'
        "kernel $folder/wimboot gui || goto files"
        $files
        (& $tell 'stage=files')
        (& $tell 'stage=booting')
        'boot || goto booting'
        ':files'
        'set err ${errno}'
        (& $tell 'stage=files&errno=${err}')
        'goto san'
        ':booting'
        'set err ${errno}'
        (& $tell 'stage=booting&errno=${err}')
        ':san'
        'echo Nimbus is loading the whole boot image instead (error ${errno})'
        'imgfree'
        "sanboot --no-describe $Link || goto nolink"
        ':nonet'
        'echo Nimbus has no network address yet (error ${errno}): check the cable. Trying again in 30 seconds'
        'sleep 30'
        'goto retry'
        ':nolink'
        "echo Nimbus could not load the boot image from $Link (error `${errno}). Details: https://ipxe.org/err/`${errno} . Trying again in 30 seconds"
        'sleep 30'
        'goto retry'
        ':giveup'
        'echo Nimbus could not start from Azure. Windows starts instead.'
        'sleep 5'
        'exit'
    )
    return (($lines -join "`n") + "`n")
}

function Get-NimbusLinkAdapters {
    <# The physical network adapters as @{ Status; PhysicalMediaType; InterfaceDescription }, from WMI: WinPE has no NetAdapter module
       (IMG0001339: Get-NetAdapter is not there, so the Azure Boot test skipped itself). Up means connected (NetConnectionStatus 2); an
       adapter named wireless, Wi-Fi, 802.11 or WLAN is Wi-Fi. -Wmi stands in for Win32_NetworkAdapter in tests. #>
    param($Wmi = $null)
    if ($null -eq $Wmi) { $Wmi = @(Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter = TRUE' -ErrorAction SilentlyContinue) }
    return @(foreach ($a in @($Wmi | Where-Object { $_ })) {
        [pscustomobject]@{ Status = $(if ([int]$a.NetConnectionStatus -eq 2) { 'Up' } else { 'Disconnected' })
            PhysicalMediaType = $(if ("$($a.Name) $($a.Description)" -match 'Wireless|Wi-?Fi|802\.11|WLAN') { 'Native 802.11' } else { '802.3' })
            InterfaceDescription = [string]$a.Description }
    })
}

function Get-NimbusAzureBootTestDecision {
    <# Whether this device runs the planned test, and why not: @{ run; why }. Only a reason of this device's own (no entry, a loader its
       Secure Boot refuses, no cable) skips it, and ServiceNow then lets the model's next device test (azureBootTest skipped, never failed). #>
    param($Test, $Entry, $Trust, $Adapters, [bool] $Enabled = $true)
    if (-not $Test -or -not $Test.nonce) { return @{ run = $false; why = 'the plan has no test nonce' } }
    if (-not $Enabled) { return @{ run = $false; why = 'the Azure Boot test runs only where the task sequence asks for it (NimbusAzureBootTestRun)' } }
    if (-not $Entry -or -not $Entry.entry) { return @{ run = $false; why = 'this device has no Nimbus Azure Boot entry (the task sequence writes none)' } }
    if ($Trust -and $Trust.known -and -not $Trust.loaderTrusted) { return @{ run = $false; why = "this device's Secure Boot does not trust the loader yet" } }
    $wired = @($Adapters | Where-Object { $_ -and [string]$_.Status -eq 'Up' -and [string]$_.PhysicalMediaType -notmatch '802\.11|Wireless|BlueTooth|WWAN' })
    # Adapters unknown (none listed): the test runs; a device with no cable then fails at dhcp and starts Windows all the same.
    if (@($Adapters | Where-Object { $_ }).Count -and -not $wired.Count) { return @{ run = $false; why = "the device is on Wi-Fi, and the firmware's network boot needs a cable" } }
    return @{ run = $true; why = '' }
}

function Start-NimbusAzureBootTest {
    <# In WinPE at the restart into Windows: the test script in the entry's folder (the usual one kept as autoexec.ipxe.normal), the marker
       on the Windows disk, and the entry as the next boot, once. Returns @{ data } for the restart step's event: azureBootTest starting (or
       skipped, with azureBootTestWhy). -Adapters stands in for the adapters (Get-NimbusLinkAdapters), -SetNext for the firmware in tests. #>
    param($Context, $Adapters = $null, [scriptblock] $SetNext = $null)
    Assert-NimbusWinPE
    if ($null -eq $Adapters) { $Adapters = @(Get-NimbusLinkAdapters) }
    $test = $Context.Plan.azureBootTest
    $on = $script:NimbusAzureBootTestLive -or ($Context.Variables -and [string]$Context.Variables['NimbusAzureBootTestRun'] -match '^(true|1|yes)$')
    $d = Get-NimbusAzureBootTestDecision -Test $test -Entry $Context.AzureBootEntry -Trust $Context.SecureBootTrust -Adapters $Adapters -Enabled $on
    if (-not $d.run) { return @{ data = @{ azureBootTest = 'skipped'; azureBootTestWhy = $d.why } } }
    $dir = Join-Path $Context.Target.System 'EFI\Nimbus'
    $script = Join-Path $dir 'autoexec.ipxe'; $normal = "$script.normal"
    if (-not (Test-Path -LiteralPath $script)) { return @{ data = @{ azureBootTest = 'skipped'; azureBootTestWhy = 'the Nimbus Azure Boot loader has no script' } } }
    $text = New-NimbusAzureTestScript -Link ([string]$Context.AzureBootEntry.link) -ApiBase ([string]$Context.ApiBase) -Nonce ([string]$test.nonce)
    $write = { param([string] $Path, [byte[]] $Bytes)
        $fs = New-Object IO.FileStream ($Path, [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::WriteThrough)
        try { $fs.Write($Bytes, 0, $Bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() } }
    $marker = Join-Path $Context.Target.Windows $script:NimbusAzureTestMarker
    try {
        & $write $normal ([IO.File]::ReadAllBytes($script))
        & $write $script ((New-Object Text.UTF8Encoding($false)).GetBytes($text))
        New-Item -ItemType Directory -Force -Path (Split-Path $marker) | Out-Null
        $m = [ordered]@{ nonce = [string]$test.nonce; loader = [string]$test.loader; entry = [string]$Context.AzureBootEntry.entry
            apiBase = [string]$Context.ApiBase; started = (Get-Date).ToUniversalTime().ToString('o') }
        & $write $marker ((New-Object Text.UTF8Encoding($false)).GetBytes(($m | ConvertTo-Json -Compress)))
        Sync-NimbusVolumes $Context
        $n = [Convert]::ToUInt16(([string]$Context.AzureBootEntry.entry).Substring(4), 16)
        if ($SetNext) { & $SetNext $n }
        else { Initialize-NimbusFirmware; [NimbusFirmware]::EnablePrivilege(); [NimbusFirmware]::Set('BootNext', $script:NimbusEfiGlobal, [BitConverter]::GetBytes([uint16]$n), 7) }
    }
    catch {
        # Back as it was: the usual script, no marker; the device restarts into Windows as always.
        try { if (Test-Path -LiteralPath $normal) { Copy-Item -LiteralPath $normal -Destination $script -Force; Remove-Item -LiteralPath $normal -Force } } catch { }
        Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
        throw
    }
    # The bootstrap keeps this next boot (no Windows Boot Manager one-time boot over it).
    $Context.AzureBootTest = [string]$Context.AzureBootEntry.entry
    & $Context.Log "Azure Boot test: the next start goes once through $($Context.AzureBootEntry.entry) (nonce kept in the marker on the Windows disk)"
    return @{ data = @{ azureBootTest = 'starting'; azureBootTestEntry = [string]$Context.AzureBootEntry.entry; azureBootTestLoader = [string]$test.loader } }
}

function Get-NimbusAzureBootTestResult {
    <# At first boot: what the marker says about the test, as the event to send once: back (the boot image from Azure reported done) with
       azureBootTestSeconds, from the restart to that report; otherwise failed, as WinPE never confirmed it (ServiceNow knows the loader's
       last stage from its own calls). -Now stands in for the clock in tests. #>
    param([Parameter(Mandatory)] $Marker, [datetime] $Now = (Get-Date))
    $started = ConvertTo-NimbusUtcTime $Marker.started
    if ($Marker.done) {
        $done = ConvertTo-NimbusUtcTime $Marker.done
        $s = $(if ($started -and $done) { [int][math]::Max(0, ($done - $started).TotalSeconds) } else { $null })
        return @{ message = "Azure Boot test passed: this model loaded the Nimbus boot image from Azure$(if ($null -ne $s) { " in $s s" }) and came back to Windows"
            data = @{ azureBootTest = 'back'; azureBootTestSeconds = $s; azureBootTestEntry = [string]$Marker.entry } }
    }
    # No count: from the restart to here includes Windows setup, which is imaging time; ServiceNow times the test from its own record
    # (laptop (31a)). An older boot image from Azure confirms through its boot event instead, which ServiceNow counts as done, so these
    # words leave the verdict to ServiceNow.
    return @{ message = 'Windows started again after the Azure Boot test; this device has no confirmation of its own, so ServiceNow''s record of the test decides'
        data = @{ azureBootTest = 'failed'; azureBootTestStage = 'notConfirmed'; azureBootTestSeconds = $null; azureBootTestEntry = [string]$Marker.entry } }
}
#endregion
#endregion

#region Checks before the wipe
# Windows time zone IDs (TimeZoneInfo, Windows 11), for OSDTimeZone.
$script:NimbusTimeZoneIds = @(
    'Afghanistan Standard Time', 'Alaskan Standard Time', 'Aleutian Standard Time',
    'Altai Standard Time', 'Arab Standard Time', 'Arabian Standard Time', 'Arabic Standard Time',
    'Argentina Standard Time', 'Astrakhan Standard Time', 'Atlantic Standard Time',
    'AUS Central Standard Time', 'Aus Central W. Standard Time', 'AUS Eastern Standard Time',
    'Azerbaijan Standard Time', 'Azores Standard Time', 'Bahia Standard Time',
    'Bangladesh Standard Time', 'Belarus Standard Time', 'Bougainville Standard Time',
    'Canada Central Standard Time', 'Cape Verde Standard Time', 'Caucasus Standard Time',
    'Cen. Australia Standard Time', 'Central America Standard Time', 'Central Asia Standard Time',
    'Central Brazilian Standard Time', 'Central Europe Standard Time',
    'Central European Standard Time', 'Central Pacific Standard Time', 'Central Standard Time',
    'Central Standard Time (Mexico)', 'Chatham Islands Standard Time', 'China Standard Time',
    'Cuba Standard Time', 'Dateline Standard Time', 'E. Africa Standard Time',
    'E. Australia Standard Time', 'E. Europe Standard Time', 'E. South America Standard Time',
    'Easter Island Standard Time', 'Eastern Standard Time', 'Eastern Standard Time (Mexico)',
    'Egypt Standard Time', 'Ekaterinburg Standard Time', 'Fiji Standard Time', 'FLE Standard Time',
    'Georgian Standard Time', 'GMT Standard Time', 'Greenland Standard Time',
    'Greenwich Standard Time', 'GTB Standard Time', 'Haiti Standard Time', 'Hawaiian Standard Time',
    'India Standard Time', 'Iran Standard Time', 'Israel Standard Time', 'Jordan Standard Time',
    'Kaliningrad Standard Time', 'Kamchatka Standard Time', 'Korea Standard Time',
    'Libya Standard Time', 'Line Islands Standard Time', 'Lord Howe Standard Time',
    'Magadan Standard Time', 'Magallanes Standard Time', 'Marquesas Standard Time',
    'Mauritius Standard Time', 'Mid-Atlantic Standard Time', 'Middle East Standard Time',
    'Montevideo Standard Time', 'Morocco Standard Time', 'Mountain Standard Time',
    'Mountain Standard Time (Mexico)', 'Myanmar Standard Time', 'N. Central Asia Standard Time',
    'Namibia Standard Time', 'Nepal Standard Time', 'New Zealand Standard Time',
    'Newfoundland Standard Time', 'Norfolk Standard Time', 'North Asia East Standard Time',
    'North Asia Standard Time', 'North Korea Standard Time', 'Omsk Standard Time',
    'Pacific SA Standard Time', 'Pacific Standard Time', 'Pacific Standard Time (Mexico)',
    'Pakistan Standard Time', 'Paraguay Standard Time', 'Qyzylorda Standard Time',
    'Romance Standard Time', 'Russia Time Zone 10', 'Russia Time Zone 11', 'Russia Time Zone 3',
    'Russian Standard Time', 'SA Eastern Standard Time', 'SA Pacific Standard Time',
    'SA Western Standard Time', 'Saint Pierre Standard Time', 'Sakhalin Standard Time',
    'Samoa Standard Time', 'Sao Tome Standard Time', 'Saratov Standard Time', 'SE Asia Standard Time',
    'Singapore Standard Time', 'South Africa Standard Time', 'South Sudan Standard Time',
    'Sri Lanka Standard Time', 'Sudan Standard Time', 'Syria Standard Time', 'Taipei Standard Time',
    'Tasmania Standard Time', 'Tocantins Standard Time', 'Tokyo Standard Time', 'Tomsk Standard Time',
    'Tonga Standard Time', 'Transbaikal Standard Time', 'Turkey Standard Time',
    'Turks And Caicos Standard Time', 'Ulaanbaatar Standard Time', 'US Eastern Standard Time',
    'US Mountain Standard Time', 'UTC', 'UTC-02', 'UTC-08', 'UTC-09', 'UTC-11', 'UTC+12', 'UTC+13',
    'Venezuela Standard Time', 'Vladivostok Standard Time', 'Volgograd Standard Time',
    'W. Australia Standard Time', 'W. Central Africa Standard Time', 'W. Europe Standard Time',
    'W. Mongolia Standard Time', 'West Asia Standard Time', 'West Bank Standard Time',
    'West Pacific Standard Time', 'Yakutsk Standard Time', 'Yukon Standard Time'
)

function Test-NimbusPreflight {
    <# Everything that can be checked before the disk is erased (docs/06-failure-modes.md, section 2).
       Returns the problems as sentences; none means go. Pure, so the engine suite tests each rule. #>
    param($Plan, [hashtable] $Variables = @{}, [string] $Firmware, $Disk)
    $problems = New-Object System.Collections.Generic.List[string]
    if ($Firmware -and $Firmware -ne 'UEFI') {
        $problems.Add('This device starts in legacy BIOS mode. Switch it to UEFI in its firmware settings, then start again')
    }
    if (@($Plan.steps | Where-Object { $_.type -eq 'windows-apply' }).Count) {
        $w = $Plan.windows
        if (-not $w -or -not $w.url) { $problems.Add('The plan has no Windows download') }
        elseif (-not ($w.sha256 -or $w.sha1)) { $problems.Add('The plan has no hash for the Windows download') }
    }
    $dp = $Plan.driverPack
    if ($dp -and $dp.url -and -not ($dp.sha256 -or $dp.sha1)) { $problems.Add('The plan has no hash for the driver pack') }
    if ($Plan.device -and $Plan.device.name -and -not (Test-NimbusComputerName ([string]$Plan.device.name))) {
        $problems.Add("The device name '$($Plan.device.name)' is not valid (1 to 15 letters, digits or hyphens)")
    }
    $tz = [string]$Variables['OSDTimeZone']
    if ($tz -and $tz -notin $script:NimbusTimeZoneIds) { $problems.Add("The time zone '$tz' does not exist in Windows") }
    $lang = [string]$Variables['OSDUILanguage']
    if ($lang -and $lang -notmatch '^[a-z]{2,3}-([A-Za-z]{4}-)?[A-Z]{2}$') { $problems.Add("The language '$lang' is not a language tag like en-US") }
    # Windows 11's own minimums, from the facts step (NimbusRequireWindows11Hardware=false for a
    # fleet that knowingly images older hardware). Only facts that were read are judged.
    # (Only when the sequence installs Windows: a wipe-only sequence runs on any old device.)
    $installs = [bool]@($Plan.steps | Where-Object { $_.type -eq 'windows-apply' }).Count
    if ($installs -and [string]$Variables['NimbusRequireWindows11Hardware'] -notin 'false', '0', 'no') {
        # (A missing value must stay missing: $null -as [double] is 0 in PowerShell.)
        $mem = if ($null -ne $Variables['MemoryGB'] -and "$($Variables['MemoryGB'])" -ne '') { $Variables['MemoryGB'] -as [double] } else { $null }
        if ($null -ne $mem -and $mem -lt 4) { $problems.Add("This device has $mem GB of memory; Windows 11 needs at least 4 GB") }
        if ($Variables.ContainsKey('TpmPresent')) {
            if (-not $Variables['TpmPresent'] -or [string]$Variables['TpmPresent'] -eq 'False') { $problems.Add('No TPM was found: turn the TPM on in the firmware settings (Windows 11 needs TPM 2.0)') }
            elseif ($Variables['TpmVersion'] -and -not ([string]$Variables['TpmVersion']).StartsWith('2')) { $problems.Add("The TPM is version $($Variables['TpmVersion']); Windows 11 needs TPM 2.0") }
        }
    }
    # A disk that reports itself failing is replaced, not imaged (a reimage is often why it is here).
    if ($Disk -and $Disk.HealthStatus -and [string]$Disk.HealthStatus -ne 'Healthy') {
        $problems.Add("The disk ($($Disk.FriendlyName)) reports it is $($Disk.HealthStatus): replace it before imaging")
    }
    # Compliance usually needs Secure Boot; a fleet that requires it says so (NimbusRequireSecureBoot).
    if ([string]$Variables['NimbusRequireSecureBoot'] -in 'true', '1', 'yes' -and $Variables.ContainsKey('SecureBoot') -and
        (-not $Variables['SecureBoot'] -or [string]$Variables['SecureBoot'] -eq 'False')) {
        $problems.Add('Secure Boot is off: turn it on in the firmware settings')
    }
    $kb = [string]$Variables['OSDInputLocale']
    if ($kb -and $kb -notmatch '^[0-9A-Fa-f]{4}:[0-9A-Fa-f]{8}(;[0-9A-Fa-f]{4}:[0-9A-Fa-f]{8})*$') { $problems.Add("The keyboard '$kb' is not like 0409:00000409") }
    # Plainly, not wrapped: callers collect it with @(), which gives an empty list for none.
    return $problems.ToArray()
}

function Add-NimbusPreflightStep($Steps) {
    <# The plan's steps with a preflight step in front of the first one that erases a disk or
       works on it at length first (user-capture, partition, secure-erase), unless the sequence
       already has one or never erases: a device that would fail a check never captures first. A step switched off for this job
       (disabled) does not count. #>
    $all = @($Steps)
    $firstWipe = -1
    for ($i = 0; $i -lt $all.Count; $i++) { if ($all[$i].type -in 'user-capture', 'partition', 'secure-erase' -and $all[$i].disabled -ne $true) { $firstWipe = $i; break } }
    if ($firstWipe -lt 0 -or @($all | Where-Object { $_.type -eq 'preflight' }).Count) { return $all }
    $pre = [pscustomobject]@{ id = 'preflight'; type = 'preflight'; name = 'Check before the wipe'; phase = 'winpe'; params = [pscustomobject]@{}; continueOnError = $false }
    # @() around every part: a single step must stay a list (PowerShell unrolls one-item arrays).
    $head = @(for ($i = 0; $i -lt $firstWipe; $i++) { $all[$i] })
    $tail = @(for ($i = $firstWipe; $i -lt $all.Count; $i++) { $all[$i] })
    return @($head + @($pre) + $tail)
}

function Wait-NimbusDomainCheck($Context, [int] $Minutes = 2) {
    <# Hybrid jobs, before the wipe (contract 2026-10-20 09:30, ServiceNow's side live 2026-10-23): ServiceNow asked Nimbus Server
       at Start whether this device's name is free in Active Directory; GET job/{id}/domain-check gives the answer. pending: asked
       again after retryAfter seconds (5 by default), up to -Minutes; clear: returns its text; exists or failed: throws its text,
       so the job stops before anything is erased (Retry asks again; ServiceNow asks the server again when its answer is older
       than 30 s). A ServiceNow without the endpoint (400 or 404) is skipped: the join file then makes the same check. #>
    $until = (Get-Date).AddMinutes($Minutes)
    $said = $false
    while ($true) {
        try { $r = & $Context.Api 'GET' 'domain-check' $null }
        catch {
            if ([string]$_.Exception.Data['Status'] -in '400', '404') { & $Context.Log "ServiceNow has no domain check ($($_.Exception.Message)); the join file checks the name instead" 'WARN'; return $null }
            throw
        }
        $state = [string]$r.state; $text = [string]$r.text
        if ($state -eq 'clear') { return $text }
        if ($state -in 'exists', 'failed') { throw "Nothing was erased. $(if ($text) { $text } else { "The domain check answered $state" })" }
        if ($state -ne 'pending') { throw "Nothing was erased. ServiceNow answered the domain check with '$state'" }
        if (-not $said) {
            & $Context.Log "Waiting for the Active Directory check of this device's name$(if ($text) { ": $text" })"
            if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -CreepTo 0.5 -Detail 'Checking the device name in Active Directory' }
            $said = $true
        }
        if ((Get-Date) -ge $until) { throw "Nothing was erased. The Active Directory check of this device's name did not answer within $Minutes minutes; Retry asks again" }
        $wait = [int]$r.retryAfter; if ($wait -lt 1 -or $wait -gt 60) { $wait = 5 }
        Wait-NimbusSeconds $wait
    }
}

function Get-NimbusDomainJoinSecret($Context, [string] $Name, [int] $Minutes = 5) {
    <# The domain join file (a job secret). ServiceNow answers 409 while Nimbus Server is still making it (asked again every
       5 s, up to -Minutes) and 404 with its reason when it cannot be made (the name exists in Active Directory, or the
       server failed): that reason is what IT sees. #>
    $until = (Get-Date).AddMinutes($Minutes)
    $said = $false
    while ($true) {
        try { return (Get-NimbusJobSecret $Context $Name) }
        catch {
            $st = [string]$_.Exception.Data['Status']; $msg = [string]$_.Exception.Data['Message']
            if ($st -eq '404' -and $msg) { throw "No domain join file: $msg" }
            if ($st -ne '409') { throw }
            if ((Get-Date) -ge $until) { throw "Nimbus Server did not make the domain join file within $Minutes minutes; Retry asks again" }
            if (-not $said) {
                & $Context.Log 'Waiting for Nimbus Server to make the domain join file'
                if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -CreepTo 0.8 -Detail 'Waiting for the domain join file' }
                $said = $true
            }
            $wait = [int]$_.Exception.Data['RetryAfter']; if ($wait -lt 1 -or $wait -gt 60) { $wait = 5 }
            Wait-NimbusSeconds $wait
        }
    }
}

function Set-NimbusGateRow($Context, [string] $Key, [string] $Icon, [string] $Detail) {
    # A ready check row on the splash that a step other than its own confirms (the engine's Set-GateItem does a step's own row).
    if (-not $Context.SplashState -or -not $Context.Splash) { return }
    try {
        $gate = @((& $Context.SplashState).gate)
        $item = $gate | Where-Object { $_.key -eq $Key } | Select-Object -First 1
        if (-not $item) { return }
        $item.icon = $Icon
        if ($Detail) { $item.detail = $(if ($Detail.Length -gt 90) { $Detail.Substring(0, 87) + '...' } else { $Detail }) }
        & $Context.Splash @{ gate = $gate }
    }
    catch { }
}

function Get-NimbusDomainState {
    <# Whether this Windows is joined to a domain, whether any domain controller of it answers from this network (dcFound), and
       whether the secure channel to it works (Test-ComputerSecureChannel: the domain accepts this computer account's password).
       ok, partOfDomain, domain, dcFound, why. #>
    $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
    $state = @{ partOfDomain = [bool]$cs.PartOfDomain; domain = [string]$cs.Domain; ok = $false; dcFound = $false; why = '' }
    if (-not $state.partOfDomain) { $state.why = 'Windows is not joined to a domain'; return $state }
    # A quick DNS look for the domain's domain controllers first: off the company network the record does not resolve, so the
    # domain controller locator's timeouts are never waited on (VM test 3: about 50 s for each look).
    $srv = $null; try { $srv = @(Resolve-DnsName -Name "_ldap._tcp.dc._msdcs.$($state.domain)" -Type SRV -QuickTimeout -ErrorAction Stop | Where-Object { $_.Type -eq 'SRV' }) } catch { }
    if (-not $srv.Count) { $state.why = "joined to $($state.domain); no domain controller answers from this network"; return $state }
    try { Add-Type -AssemblyName System.DirectoryServices; $null = [DirectoryServices.ActiveDirectory.Domain]::GetComputerDomain().FindDomainController(); $state.dcFound = $true }
    catch { $state.why = "joined to $($state.domain); no domain controller answers from this network"; return $state }
    try {
        $state.ok = [bool](Test-ComputerSecureChannel -ErrorAction Stop)
        if (-not $state.ok) { $state.why = "joined to $($state.domain), but its secure channel to the domain failed" }
    }
    catch { $state.why = "joined to $($state.domain), but no domain controller answered ($($_.Exception.Message))" }
    return $state
}

function Test-NimbusPowerOnline {
    # Whether the battery's driver says the charger is in (root\wmi BatteryStatus PowerOnline); $false when it says nothing.
    try { return [bool]@(Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus -ErrorAction Stop | Where-Object { $_.Active -ne $false -and $_.PowerOnline }).Count }
    catch { return $false }
}

function Invoke-StepPreflight($Step, $Context) {
    Assert-NimbusWinPE
    $firmware = $null
    $pe = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control' -Name PEFirmwareType -ErrorAction SilentlyContinue
    if ($pe) { $firmware = @{ 1 = 'BIOS'; 2 = 'UEFI' }[[int]$pe.PEFirmwareType] }
    # The disk the partition step will put Windows on, found the same way (no disk big enough, or a
    # plan disk that is not there, stops here too, before anything is erased), and its health.
    $disk = $null
    $part = @($Context.Plan.steps | Where-Object { $_.type -eq 'partition' }) | Select-Object -First 1
    if ($part) {
        try { $disk = (Get-NimbusPartitionDiskPlan $part).Windows }
        catch { throw ('Nothing was erased. ' + $_.Exception.Message) }
    }
    $problems = @(Test-NimbusPreflight $Context.Plan $Context.Variables $firmware $disk)
    if ($problems.Count) { throw ('Nothing was erased. ' + ($problems -join '. ') + '.') }
    # Hybrid jobs: this device's name must be free in Active Directory (or reusable) before anything is erased.
    $odj = @($Context.Plan.steps | Where-Object { $_.type -eq 'offline-domain-join' -and $_.disabled -ne $true }) | Select-Object -First 1
    $domainText = $null
    if ($odj -and (Test-NimbusCondition $odj.when $Context.Variables)) {
        $domainText = Wait-NimbusDomainCheck $Context ([int](Get-NimbusParam $odj 'checkMinutes' 2))
        if ($domainText) { & $Context.Log "Domain check: $domainText" }
    }
    # A laptop on a low battery waits for its charger rather than dying halfway (variable
    # NimbusMinBatteryPercent, default 30; 0 turns it off).
    $min = 30
    $set = $Context.Variables['NimbusMinBatteryPercent']
    if ($null -ne ($set -as [int])) { $min = [int]$set }
    # On AC by either reading (laptop (36b)): Win32_Battery's status (2 on AC, 3 full, 6 to 9 charging), or root\wmi's PowerOnline, since
    # laptops report 1 on AC at times (a charge threshold, Lenovo's conservation mode); such a laptop must not wait for a charger it has.
    $onAc = { param($b) ([int]$b.BatteryStatus -in 2, 3, 6, 7, 8, 9) -or (Test-NimbusPowerOnline) }
    $bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($min -gt 0 -and $bat -and -not (& $onAc $bat) -and [int]$bat.EstimatedChargeRemaining -lt $min) {
        if ($Context.Splash) { & $Context.Splash @{ title = 'Plug in the charger'; detail = "The battery is at $($bat.EstimatedChargeRemaining)%. Setup continues as soon as the charger is in." } }
        & $Context.Log "Battery at $($bat.EstimatedChargeRemaining)% and not charging; waiting for the charger"
        $until = (Get-Date).AddMinutes(30)
        while ((Get-Date) -lt $until) {
            Start-Sleep -Seconds 10
            $bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
            if (-not $bat -or (& $onAc $bat) -or [int]$bat.EstimatedChargeRemaining -ge $min) { break }
        }
        if ($bat -and -not (& $onAc $bat) -and [int]$bat.EstimatedChargeRemaining -lt $min) { throw "Nothing was erased. The battery is at $($bat.EstimatedChargeRemaining)% and no charger was plugged in." }
    }
    return @{ Message = "Checked before the wipe: firmware, plan, settings and power$(if ($domainText) { "; $domainText" })"; Data = @{ domainCheck = $domainText }; Friendly = 'Everything checks out' }
}
#endregion

function Invoke-StepPartition($Step, $Context) {
    Assert-NimbusWinPE
    $plan = Get-NimbusPartitionDiskPlan $Step
    $disk = $plan.Windows
    # Every other internal disk first (one of them may hold the old Windows), then the Windows disk.
    $script = (@($plan.Others | ForEach-Object { New-NimbusOtherDiskScript -DiskNumber $_.Disk.Number -Action $_.Action }) -join '') +
        (New-NimbusDiskpartScript -DiskNumber $disk.Number -DiskSizeMB ([long][math]::Floor($disk.Size / 1MB)) `
            -EfiMB ([int](Get-NimbusParam $Step 'efiMB' 260)) -RecoveryMB ([int](Get-NimbusParam $Step 'recoveryMB' 1024)))
    $file = Join-Path $env:TEMP 'nimbus-diskpart.txt'
    Set-Content -Path $file -Value $script -Encoding ASCII
    $gb = { param($d) [math]::Round($d.Size / 1GB) }
    & $Context.Log "Windows goes on disk $($disk.Number) ($($disk.FriendlyName), $(& $gb $disk) GB, $($disk.BusType) $($disk.MediaType)): $($plan.Why)" 'WARN'
    foreach ($o in $plan.Others) { & $Context.Log "Cleaning disk $($o.Disk.Number) ($($o.Disk.FriendlyName), $(& $gb $o.Disk) GB$(if ($o.Disk.HasWindows) { ', held Windows' })): $(if ($o.Action -eq 'data') { 'one empty Data partition' } else { 'left empty' })" 'WARN' }
    foreach ($s in $plan.Skipped) { & $Context.Log "Not touching disk $($s.Disk.Number) ($($s.Disk.FriendlyName)): $($s.Reason)" }
    # From the first diskpart on, the old Windows may be gone: a cancel then says so (the boot image reads Context.Wiped).
    $Context.Wiped = $true
    # The script starts with clean, so a retry is safe; the disk service can still be busy briefly.
    for ($attempt = 1; ; $attempt++) {
        try { Invoke-NimbusExe 'diskpart.exe' @('/s', $file) 'diskpart' | Out-Null; break }
        catch {
            if ($attempt -ge 3) { throw }
            & $Context.Log "diskpart attempt $attempt failed, retrying: $($_.Exception.Message)" 'WARN'
            Start-Sleep -Seconds 5
        }
    }
    foreach ($l in 'S', 'W', 'R') { if (-not (Test-Path "$($l):\")) { throw "Partition $l`: missing after diskpart" } }
    $Context.Target = @{ Disk = $disk.Number; System = 'S:'; Windows = 'W:'; Recovery = 'R:' }
    # From here the old Windows is gone: if the power goes, the boot image must find this job again
    # on the disk and carry on with it (a second hello for a running job stops it, contract draft 3).
    Save-NimbusResumeRecord $Context
    # And it boots back into Nimbus by itself: the recovery loader in the new EFI partition (HTTPS boot plan; only when the sequence
    # sets NimbusRecoveryLoader and NimbusBootLink). A safety net, so a failure here is a warning, not a stop.
    $loader = $null
    if ($Context.Variables -and [string]$Context.Variables['NimbusRecoveryLoader'] -match '^(true|1|yes)$') {
        try {
            $loader = Install-NimbusRecoveryLoader -System $Context.Target.System -Link (Resolve-NimbusBootLink ([string]$Context.Variables['NimbusBootLink']))
            # On the disk now, folder entries included (a power cut seconds later must still find it).
            Sync-NimbusVolumes $Context
            & $Context.Log "Recovery loader in the EFI partition: a restart before Windows is ready boots $($loader.link)"
        }
        catch { & $Context.Log "Recovery loader not installed: $($_.Exception.Message)" 'WARN' }
    }
    $row = { param($d, $role, $reason) [ordered]@{ number = $d.Number; model = $d.FriendlyName; serial = $d.SerialNumber; bus = $d.BusType; media = $d.MediaType
        sizeGB = & $gb $d; hadWindows = [bool]$d.HasWindows; role = $role; reason = $reason } }
    $disks = @(& $row $disk 'windows' $plan.Why) + @($plan.Others | ForEach-Object { & $row $_.Disk $_.Action $null }) + @($plan.Skipped | ForEach-Object { & $row $_.Disk 'untouched' $_.Reason })
    $n = @($plan.Others).Count
    return @{ Message = "Disk $($disk.Number) partitioned (EFI, MSR, Windows, Recovery), $($plan.Why)$(if ($n) { "; $n other disk(s) cleaned" })"
        Data = @{ disk = $disk.Number; model = $disk.FriendlyName; disks = $disks; recoveryLoader = $(if ($loader) { $loader.link } else { $null }) }
        Friendly = "Prepared the $(& $gb $disk) GB disk$(if ($n -eq 1) { ' and cleaned the other drive' } elseif ($n) { " and cleaned $n other drives" })" }
}

function Invoke-StepWindowsApply($Step, $Context) {
    Assert-NimbusWinPE
    if (-not $Context.Target) { throw 'windows-apply needs a partition step first' }
    # A try after the apply had started (self-healing retry): the Windows partition is formatted first, so a half-applied
    # image never mixes into the new one.
    if ($Context.Attempt -gt 1 -and $Context.ApplyStarted) {
        Format-Volume -DriveLetter ($Context.Target.Windows.TrimEnd(':')) -FileSystem NTFS -NewFileSystemLabel 'Windows' -Force -Confirm:$false | Out-Null
        & $Context.Log 'Formatted the Windows partition before applying again' 'WARN'
    }
    $Context.ApplyStarted = $false
    $w = $Context.Plan.windows
    if (-not $w.url) { throw 'The plan has no Windows download URL' }
    $imageName = if ($w.imageName) { $w.imageName } else { "Windows 11 $($w.edition)" }
    $cache = Join-Path $Context.Target.Windows 'NimbusCache'
    $file = Join-Path $cache ([IO.Path]::GetFileName(([Uri]$w.url).AbsolutePath))
    $stepId = $Step.id
    $post = $Context.Event
    $report = $Context.StepProgress
    $edition = $imageName
    # source "nimbus": this month's pre-patched image from our own storage (a WIM, in parallel pieces); else Microsoft's ESD.
    $from = $(if ([string]$w.source -eq 'nimbus') { 'Nimbus storage (updated image)' } else { 'Microsoft' })
    # The ring follows the download (0 to 40 percent of the step), then the apply (45 to 98).
    # ServiceNow gets an event every 10 percent of the download, the splash every 2.
    if ($report) { & $report -Fraction 0 -CreepTo 0.4 -Detail "Downloading $imageName from $from" }
    $posted = @{ last = 0 }
    # A Nimbus Offline stick (docs/18, milestone M2): Windows from the stick, only when ServiceNow allows it for this job and only the
    # bytes that match the plan's own hash; whatever is missing or does not match downloads below, as from any stick.
    $offline = $null
    try { $offline = Invoke-NimbusOfflineWindows -Context $Context -Windows $w -File $file -Report $report -ImageName $imageName }
    catch {
        if (Test-NimbusCancelRequested) { throw }
        & $Context.Log "The offline stick was not used ($($_.Exception.Message)); downloading Windows" 'WARN'; $offline = $null
    }
    $fromStick = [bool]($offline -and $offline.complete)
    if (-not $fromStick) { & $Context.Log "Downloading $(Split-Path $file -Leaf) from $from$(if ($w.build) { ", build $($w.build)" })" }
    $progress = {
        param($pct, $done, $total)
        # ServiceNow gets the same line with the overall percent from StepProgress (every 10 s); without a splash, every 10 percent here.
        if (-not $report -and $pct -ge $posted.last + 10) {
            $posted.last = $pct - ($pct % 10)
            & $post 'engine' $stepId 'progress' $null ("Windows download {0}% ({1:N1} of {2:N1} GB)" -f $pct, ($done / 1GB), ($total / 1GB)) @{}
        }
        if ($report) { & $report -Fraction (0.4 * $pct / 100) -Detail ("Downloading {0}: {1:N1} of {2:N1} GB" -f $edition, ($done / 1GB), ($total / 1GB)) }
    }.GetNewClosure()
    # Pieces at once: NimbusDownloadStreams (default 8; 1 is one stream, as the old Nimbus's curl). The rate goes in the result,
    # so a slow office shows in the job (Nick, 2026-10-12: 6.4 MB/s on the first live T480s, the old Nimbus took 3 to 4 minutes).
    $streams = 8
    if ($Context.Variables -and ($Context.Variables['NimbusDownloadStreams'] -as [int]) -ge 1) { $streams = [int]$Context.Variables['NimbusDownloadStreams'] }
    # Direct first, not through a proxy WinPE auto-detects (Get-NimbusDownloadRoute); NimbusDownloadProxy = direct | system forces one.
    $route = 'auto'
    if ($Context.Variables -and [string]$Context.Variables['NimbusDownloadProxy'] -in 'direct', 'system') { $route = [string]$Context.Variables['NimbusDownloadProxy'] }
    # One plain stream first (curl's way), kept when it reaches NimbusSingleFirstMBps (default 25; 0 = pieces at once).
    $singleFirst = 25
    if ($Context.Variables -and $null -ne ($Context.Variables['NimbusSingleFirstMBps'] -as [double]) -and "$($Context.Variables['NimbusSingleFirstMBps'])" -ne '') { $singleFirst = [double]$Context.Variables['NimbusSingleFirstMBps'] }
    # curl.exe first, as the old Nimbus did (NimbusDownloadTool = dotnet uses this engine's own downloader only).
    $tool = $(if ($Context.Variables -and [string]$Context.Variables['NimbusDownloadTool'] -eq 'dotnet') { 'dotnet' } else { 'auto' })
    $dlWatch = [Diagnostics.Stopwatch]::StartNew()
    $curlStreams = $(if ($Context.CurlStreams) { [int]$Context.CurlStreams } else { 6 })
    if ($Context.Variables -and ($Context.Variables['NimbusCurlStreams'] -as [int]) -ge 1) { $curlStreams = [int]$Context.Variables['NimbusCurlStreams'] }
    $dl = $null
    # All of it from the stick, checked against the plan's hash: nothing to download, and Microsoft's host is not even asked.
    if ($fromStick) {
        $dl = [pscustomobject]@{ Path = $file; Bytes = [long]$offline.bytesFromStick; ResumedFrom = [long]0; Streams = 0; Route = 'stick'; Tool = 'stick'; Pieces = 0; TransferSeconds = 0; CheckSeconds = 0 }
    }
    if (-not $dl -and $curlStreams -gt 1 -and $tool -ne 'dotnet') {
        try { $dl = Save-NimbusFileCurlParallel -Uri $w.url -Path $file -Sha256 $w.sha256 -Sha1 $w.sha1 -OnProgress $progress -Streams $curlStreams }
        catch {
            # Cancelled at the device: not downloaded another way.
            if (Test-NimbusCancelRequested) { throw }
            & $Context.Log "Windows in $curlStreams parts did not work ($($_.Exception.Message)); downloading it the usual way" 'WARN'; $dl = $null
        }
    }
    if (-not $dl) {
    $dl = Save-NimbusFile -Uri $w.url -Path $file -Sha256 $w.sha256 -Sha1 $w.sha1 -OnProgress $progress `
        -AllowHttpHosts $script:MicrosoftEsdHosts -Parallel $streams -Route $route -SingleFirstMBps $singleFirst -Tool $tool
    }
    $dlWatch.Stop()
    # The driver pack starts now, once Windows is down, and downloads (and unpacks) while Windows is applied: on a slow line the
    # two no longer share it (Nick, 2026-10-19: one office connection gives each device about 5 MB/s), and applying Windows
    # leaves the network idle for minutes. NimbusPrefetch=false turns it off. With Windows from an offline stick it started
    # before the copy instead (Invoke-NimbusOfflineWindows), since the network was idle then.
    if (-not ($offline -and $offline.packEarly)) { [void](Start-NimbusDriverPackPrefetch $Context 'while Windows is applied') }
    $dlBytes = [long]$dl.Bytes - [long]$dl.ResumedFrom
    if ($offline) { $offline.bytesDownloaded = $(if ($fromStick) { [long]0 } else { $dlBytes }) }
    $dlRate = $(if ($dlWatch.Elapsed.TotalSeconds -gt 0) { [math]::Round($dlBytes / 1MB / $dlWatch.Elapsed.TotalSeconds, 1) } else { 0 })
    $dlStreams = $(if ($dl.Streams) { [int]$dl.Streams } else { 1 })
    $dlText = '{0}m{1:00}s at {2} MB/s, {3} stream{4}, {5}' -f [int][math]::Floor($dlWatch.Elapsed.TotalMinutes), $dlWatch.Elapsed.Seconds, $dlRate, $dlStreams, $(if ($dlStreams -ne 1) { 's' }),
        $(if ($dl.Route -eq 'system') { "through the network's proxy" } else { 'direct' })
    if ($dl.SingleFirst -is [double] -or $dl.SingleFirst -is [int]) { $dlText += "; one stream first ran at $($dl.SingleFirst) MB/s, so pieces took over" }
    if ($dl.Tool -eq 'curl') { $dlText = '{0}m{1:00}s at {2} MB/s, curl{3}, direct' -f [int][math]::Floor($dlWatch.Elapsed.TotalMinutes), $dlWatch.Elapsed.Seconds, $dlRate, $(if ($dlStreams -gt 1) { ", $dlStreams at once" } else { '' }) }
    if ($dl.Pieces) { $dlText += '; last byte at {0}s, checked {1}s later, {2} pieces{3}' -f [int]$dl.TransferSeconds, $dl.CheckSeconds, $dl.Pieces, $(if ($dl.Attempts -gt 1) { ", $($dl.Attempts - 1) retried" } else { '' }) }
    if ($fromStick) {
        $dlText = 'copied from the USB stick in {0}m{1:00}s ({2} MB/s), checked against its SHA-256' -f [int][math]::Floor($offline.copySeconds / 60), ([int]$offline.copySeconds % 60),
            $(if ($offline.copySeconds -gt 0) { [math]::Round($offline.bytesFromStick / 1MB / $offline.copySeconds, 1) } else { 0 })
        & $Context.Log "Windows: $([math]::Round($offline.bytesFromStick / 1MB)) MB $dlText; nothing downloaded"
    }
    else { & $Context.Log "Windows download: $([math]::Round($dlBytes / 1MB)) MB in $dlText" }
    $index = Select-NimbusImageIndex -Images @(Get-WindowsImage -ImagePath $file) -ImageName $imageName
    & $Context.Log "Applying $imageName (index $index)"
    if ($report) { & $report -Fraction 0.45 -CreepTo 0.98 -Detail "Installing $imageName. $(if ($fromStick) { 'The copy from the USB stick matched its checksum.' } else { 'The download matched its checksum.' })" }
    $applied = @{ last = -1 }
    $Context.ApplyStarted = $true
    Invoke-NimbusApply -ImagePath $file -Index $index -ApplyPath ($Context.Target.Windows + '\') -OnProgress {
        param($pct)
        # A new creep from each real reading, so the ring keeps moving between them.
        if ($report -and $pct -ge $applied.last + 2) {
            $applied.last = $pct
            $f = 0.45 + 0.53 * $pct / 100
            & $report -Fraction $f -CreepTo ([math]::Min(0.98, $f + 0.05))
        }
    }.GetNewClosure()
    Remove-Item $cache -Recurse -Force
    $winDir = Join-Path $Context.Target.Windows 'Windows'
    Invoke-NimbusExe "$winDir\System32\bcdboot.exe" @($winDir, '/s', $Context.Target.System, '/f', 'UEFI') 'bcdboot' | Out-Null
    # The recovery loader leaves now that Windows' boot files are in place: nothing non-Microsoft stays on the device.
    $loaderGone = Remove-NimbusRecoveryLoader -System $Context.Target.System
    if ($loaderGone.removed.Count -or $loaderGone.fallbackReplaced) {
        & $Context.Log "Recovery loader removed ($($loaderGone.removed -join ', '))$(if ($loaderGone.fallbackReplaced) { "; the fallback boot file is Windows' boot manager again" })"
    }
    # The Azure Boot entry for the next reimage: on every image (Get-NimbusAzureBootPlan). The job stops here if it cannot be written.
    $azureBootText = ''
    $azureBoot = Get-NimbusAzureBootPlan $Context.Variables
    if ($azureBoot.wanted) {
        try {
            $bootLink = Resolve-NimbusBootLink $azureBoot.link
            $entry = Install-NimbusAzureBootEntry -System $Context.Target.System -Link $bootLink
            # For the Azure Boot test at the restart into Windows (Start-NimbusAzureBootTest): this entry, and the link it loads.
            $Context.AzureBootEntry = @{ entry = $entry.entry; link = $bootLink }
            Sync-NimbusVolumes $Context
            & $Context.Log "Azure Boot entry $($entry.entry), the loader in \EFI\Nimbus ($bootLink) for the next reimage$(if ($entry.afterWindows) { ', right after Windows Boot Manager' } else { ', last (no Windows Boot Manager entry found)' }); boot order $($entry.order -join ',')"
            $azureBootText = "; Azure Boot entry $($entry.entry), boot order $($entry.order -join ',')"
        }
        catch { throw "Azure Boot entry not written: $($_.Exception.Message)" }
        # Whether this firmware will run the entry's loader: never a reason to stop, the BIOS step turns the CA on where the maker allows.
        try {
            $trust = Get-NimbusSecureBootTrust
            $Context.SecureBootTrust = $trust
            if ($trust.known -and -not $trust.loaderTrusted) { $azureBootText += ' (Secure Boot does not trust its loader yet: no Microsoft third-party UEFI CA; the BIOS step allows it)' }
            elseif (-not $trust.known) { & $Context.Log "Azure Boot: $($trust.why)" }
        }
        catch { & $Context.Log "Azure Boot: Secure Boot trust not checked ($($_.Exception.Message))" }
    }
    # Windows RE on the recovery partition, registered offline.
    $winre = Join-Path $winDir 'System32\Recovery\Winre.wim'
    if (Test-Path $winre) {
        $reDir = Join-Path $Context.Target.Recovery 'Recovery\WindowsRE'
        New-Item -ItemType Directory -Force -Path $reDir | Out-Null
        attrib -s -h $winre
        Move-Item $winre $reDir -Force
        Invoke-NimbusExe "$winDir\System32\reagentc.exe" @('/setreimage', '/path', $reDir, '/target', $winDir) 'reagentc' | Out-Null
    }
    $resumedText = $(if ($dl.ResumedFrom -gt 0) { " (went on from $([math]::Round($dl.ResumedFrom / 1GB, 1)) GB kept from an earlier try)" } else { '' })
    $stickText = ''
    if ($offline -and $offline.bytesFromStick -gt 0 -and -not $fromStick) { $resumedText = " ($([math]::Round($offline.bytesFromStick / 1GB, 1)) GB of it from the USB stick, the rest downloaded)" }
    if ($offline -and -not $offline.bytesFromStick) { $stickText = "; the offline stick was not used: $($offline.why)" }
    $verified = $(if ($fromStick) { 'from the USB stick, verified' } else { 'download verified' })
    return @{ Message = "Applied $imageName, $([math]::Round($dl.Bytes / 1GB, 1)) GB $verified ($dlText)$resumedText$stickText$azureBootText"
        Data = @{ imageName = $imageName; index = $index; resumedFrom = $dl.ResumedFrom; downloadSeconds = [int]$dlWatch.Elapsed.TotalSeconds; downloadMBps = $dlRate; streams = $dlStreams; route = [string]$dl.Route
            transferSeconds = $dl.TransferSeconds; checkSeconds = $dl.CheckSeconds; pieces = $dl.Pieces
            offline = $(if ($offline) { $offline } else { $null })
            secureBootTrust = $(if ($azureBoot.wanted -and $Context.SecureBootTrust) { $Context.SecureBootTrust } else { $null }) }
        Friendly = "Installed $imageName"; GateDetail = $imageName }
}

function Expand-NimbusDriverPackWinPE([string] $File, [string] $OutDir, [string] $ExtractArgs, [int] $TimeoutMinutes = 20) {
    <# Unpacks a pack marked to unpack in Windows, here in WinPE: innoextract (64-bit) first, then the pack's own extractor when
       that is a 64-bit program (Dell Update Packages). Writes <OutDir>.json (how, exit code, seconds, driver files) when it is
       done, so the drivers step can use an unpack the prefetch did while Windows downloaded. Returns the same record. #>
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Remove-Item "$OutDir.json" -Force -ErrorAction SilentlyContinue
    # From an empty folder: files an earlier unpack left behind were counted as this one's (IMG0001127's retry said "unpacked with
    # innoextract in 1 s" for a Dell pack innoextract cannot open).
    Remove-Item $OutDir -Recurse -Force -ErrorAction SilentlyContinue
    $code = -1; $how = ''
    $ie = Get-NimbusTool 'innoextract'
    if ($ie) { $code = Invoke-NimbusExtractor $ie ('--silent --extract --output-dir "{0}" "{1}"' -f $OutDir, $File) $TimeoutMinutes; $how = 'innoextract' }
    Assert-NimbusNotCancelled
    $infs = @(Get-ChildItem $OutDir -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)
    if (-not $infs.Count -and $ExtractArgs -and (Test-NimbusExe64 $File)) {
        Remove-Item $OutDir -Recurse -Force -ErrorAction SilentlyContinue
        # Up to 15 min (was 5, for an extractor stuck on a hidden prompt; Lenovo's Inno Setup packs, which did that, go through
        # innoextract now): with its child processes waited for, Dell's Latitude 5450 pack takes about 5 min (IMG0001158: 291 s
        # alone, more while Windows is applied), and the early unpack stopped at 5 min left the drivers step to unpack again.
        $code = Invoke-NimbusExtractor $File $ExtractArgs.Replace('{dir}', $OutDir) ([math]::Min($TimeoutMinutes, 15)); $how = 'its own extractor'
        $infs = @(Get-ChildItem $OutDir -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)
    }
    $rec = [ordered]@{ how = $how; code = $code; seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1); infs = $infs.Count; file = $File }
    if ($infs.Count) { $rec | ConvertTo-Json -Compress | Set-Content "$OutDir.json" -Encoding UTF8 }
    return $rec
}

function Invoke-NimbusExtractor([string] $File, [string] $Arguments, [int] $TimeoutMinutes) {
    # OEM self-extractors run hidden and with a time limit: one that waits on a prompt nobody can
    # see (Lenovo's Inno Setup packs in WinPE did, 2026-10-02) is stopped with its children and
    # fails the step instead of hanging the job. Returns the exit code.
    $p = Start-Process -FilePath $File -ArgumentList $Arguments -PassThru -WindowStyle Hidden
    $null = $p.Handle   # first, or ExitCode can read empty afterwards
    $since = $(try { $p.StartTime.AddSeconds(-1) } catch { (Get-Date).AddSeconds(-5) })
    $until = (Get-Date).AddMinutes($TimeoutMinutes)
    # Each second: cancelled at the device stops it with its children at once.
    while (-not $p.WaitForExit(1000)) {
        if (Test-NimbusCancelRequested) { & taskkill.exe /PID $p.Id /T /F 2>&1 | Out-Null; throw (New-NimbusCancelError) }
        if ((Get-Date) -ge $until) {
            & taskkill.exe /PID $p.Id /T /F 2>&1 | Out-Null
            throw "The driver pack extractor did not finish within $TimeoutMinutes min and was stopped"
        }
    }
    # Done means everything it started is done too: Dell Update Packages hand the work to a child and exit, which kept writing and
    # holding files (IMG0001127, IMG0001128: "being used by another process" 14 s after the extractor returned, so the drivers step
    # failed its first try). Within the same time limit; what is still running then is stopped like the extractor itself.
    $left = @(Wait-NimbusProcessTree -RootId $p.Id -Since $since -Until $until)
    if ($left.Count) {
        # The list holds the whole tree; one may already have gone with another (its console host), which is fine.
        Stop-Process -Id $left -Force -ErrorAction SilentlyContinue
        throw "The driver pack extractor's own processes did not finish within $TimeoutMinutes min and were stopped"
    }
    return $p.ExitCode
}

function Wait-NimbusProcessTree {
    <# Waits until no process that -RootId started (or they started) is running, up to -Until; returns the IDs still running then
       (none: all done). Followed by parent ID, which Windows keeps after a parent exits; IDs seen once are kept across polls (a
       grandchild of an exited child is still found), and only processes started after -Since count, so a reused ID is never
       followed. #>
    param([Parameter(Mandatory)] [int] $RootId, [Parameter(Mandatory)] [datetime] $Since, [Parameter(Mandatory)] [datetime] $Until, [int] $PollMilliseconds = 500)
    $tree = New-Object 'System.Collections.Generic.HashSet[int]'; [void]$tree.Add($RootId)
    while ($true) {
        $all = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CreationDate -and $_.CreationDate -ge $Since })
        do {
            $grew = $false
            foreach ($x in $all) { if (-not $tree.Contains([int]$x.ProcessId) -and $tree.Contains([int]$x.ParentProcessId)) { [void]$tree.Add([int]$x.ProcessId); $grew = $true } }
        } while ($grew)
        $running = @($all | Where-Object { [int]$_.ProcessId -ne $RootId -and $tree.Contains([int]$_.ProcessId) } | ForEach-Object { [int]$_.ProcessId })
        if (-not $running.Count) { return @() }
        if (Test-NimbusCancelRequested) { Stop-Process -Id $running -Force -ErrorAction SilentlyContinue; throw (New-NimbusCancelError) }
        if ((Get-Date) -ge $Until) { return $running }
        Start-Sleep -Milliseconds $PollMilliseconds
    }
}

function Expand-NimbusDriverPack($Pack, [string] $File, [string] $Destination, [int] $TimeoutMinutes, $Log) {
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    switch ([string]$Pack.format) {
        'cab' { Invoke-NimbusExe 'expand.exe' @($File, '-F:*', $Destination) 'expand' | Out-Null }
        'zip' { $how = Expand-NimbusZip $File $Destination; & $Log "Driver pack unzipped ($how)" }
        'exe' {
            # OEM self-extractors; ServiceNow supplies the switches ({dir} is the target folder).
            $code = Invoke-NimbusExtractor $File ([string]$Pack.extractArgs).Replace('{dir}', $Destination) $TimeoutMinutes
            if ($code -ne 0) { throw "Driver pack extractor exited $code" }
        }
        'msi' {
            # Surface packs: an administrative install only unpacks the files (no extract switches needed).
            $msiexec = Join-Path $env:SystemRoot 'System32\msiexec.exe'
            if (-not (Test-Path $msiexec)) { throw 'This msi driver pack needs Windows to unpack (ServiceNow: extract in Windows)' }
            $code = Invoke-NimbusExtractor $msiexec "/a `"$File`" /qn TARGETDIR=`"$Destination`"" $TimeoutMinutes
            if ($code -notin 0, 3010) { throw "Unpacking the msi driver pack failed (msiexec $code)" }
        }
        default { throw "Unknown driver pack format '$($Pack.format)'" }
    }
    $count = @(Get-ChildItem $Destination -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue).Count
    if (-not $count) { throw 'The driver pack extracted no drivers (check its extract switches)' }
    & $Log "Driver pack extracted: $count driver file(s)"
    return $count
}

function Wait-NimbusDriverPack {
    <#
        A model ServiceNow has no driver pack for yet (a new Dell): it asked Nimbus Server for one (driver-pack) and the plan
        says { pending: true }. The drivers step asks GET job/{id}/driverpack every 15 s for up to -Minutes: 200 the pack
        (kept in the plan, so first boot has it too), 202 still being prepared, 404 none (the job goes on without, as before).
        Returns the pack, or $null.
    #>
    param($Context, $Pack, [int] $Minutes = 10, [int] $EverySeconds = 15)
    if (-not $Pack -or -not $Pack.pending) { return $Pack }
    if ($Context.FirstBoot) { return $null }
    $until = (Get-Date).AddMinutes($Minutes)
    while ($true) {
        try {
            $r = & $Context.Api 'GET' 'driverpack' $null
            if ($r -and $r.driverPack -and $r.driverPack.url) { $Context.Plan.driverPack = $r.driverPack; return $r.driverPack }
            if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -CreepTo 0.1 -Detail $(if ($r.message) { [string]$r.message } else { 'Getting the drivers for this new model ready' }) }
        }
        catch {
            $status = $_.Exception.Data['Status']
            if ($status -eq 404) { & $Context.Log "No driver pack for this model: $($_.Exception.Message)"; return $null }
            & $Context.Log "Asking for the driver pack failed ($($_.Exception.Message)); asking again" 'WARN'
        }
        if ((Get-Date) -ge $until) { & $Context.Log "The driver pack was not ready within $Minutes min; going on without it" 'WARN'; return $null }
        Wait-NimbusSeconds $EverySeconds
    }
}

function Get-NimbusInfIds([string] $Path) {
    <# The hardware IDs a driver file (.inf) names, upper-case: enumerator\rest (PCI\VEN_8086&DEV_9D3A, ACPI\INT3400,
       HDAUDIO\FUNC_01&VEN_10EC&DEV_0257) and star IDs (*PNP0C14). Windows matches these exactly against a device's IDs. #>
    $set = New-Object 'System.Collections.Generic.HashSet[string]'
    try { $text = [IO.File]::ReadAllText($Path).ToUpperInvariant() } catch { return $set }
    foreach ($m in [regex]::Matches($text, '(?<![A-Z0-9_\\])[A-Z0-9_{}\-]+\\[^\s,;"=%]+|(?<![A-Z0-9_])\*[A-Z0-9_]+')) { [void]$set.Add($m.Value.TrimEnd('.')) }
    return $set
}

#region Driver diagnostics for the job page (laptop's contract, 2026-10-19 11:45: data.drivers, data.version, data.problemDevices)
function Get-NimbusInfVersion([string] $Path) {
    <# A driver file's own facts from its [Version] section: Provider (a %token% looked up in [Strings], else a localized [Strings.xxxx])
       and DriverVer (date as yyyy-MM-dd, version). Empty strings when the file does not say. #>
    $out = @{ provider = ''; version = ''; date = '' }
    try { $text = [IO.File]::ReadAllText($Path) } catch { return $out }
    $section = ''; $ver = @{}; $strings = @{}; $local = @{}
    foreach ($raw in ($text -split "`r?`n")) {
        # A ; starts a comment, except inside quotes.
        $line = ([regex]::Match($raw, '^((?:[^;"]|"[^"]*")*)').Groups[1].Value).Trim()
        if (-not $line) { continue }
        if ($line -match '^\[(.+)\]$') { $section = $Matches[1].Trim().ToLowerInvariant(); continue }
        if ($line -notmatch '^([^=]+?)\s*=\s*(.*)$') { continue }
        $k = $Matches[1].Trim().ToLowerInvariant(); $v = $Matches[2].Trim()
        if ($section -eq 'version') { $ver[$k] = $v }
        elseif ($section -eq 'strings') { if (-not $strings.ContainsKey($k)) { $strings[$k] = $v.Trim('"') } }
        elseif ($section -like 'strings.*') { if (-not $local.ContainsKey($k)) { $local[$k] = $v.Trim('"') } }
    }
    $p = [string]$ver['provider']
    if ($p -match '^%(.+)%$') { $t = $Matches[1].ToLowerInvariant(); $p = $(if ($strings.ContainsKey($t)) { $strings[$t] } elseif ($local.ContainsKey($t)) { $local[$t] } else { '' }) }
    $out.provider = $p.Trim('"').Trim()
    if ([string]$ver['driverver'] -match '^\s*"?(\d{1,2})/(\d{1,2})/(\d{4})"?\s*(?:,\s*"?([0-9][0-9.]*))?') {
        $out.date = '{0}-{1:00}-{2:00}' -f $Matches[3], [int]$Matches[1], [int]$Matches[2]
        if ($Matches[4]) { $out.version = $Matches[4].TrimEnd('.') }
    }
    return $out
}

function Get-NimbusPnpDevices {
    # Every present device: its name, its IDs (upper case, hardware IDs first; bare classes left out as in Get-NimbusDeviceIds) and its
    # problem code (Win32_PnPEntity ConfigManagerErrorCode, 0 when it works).
    @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | ForEach-Object {
            $ids = @(@($_.HardwareID) + @($_.CompatibleID) | Where-Object { $_ } | ForEach-Object { ([string]$_).ToUpperInvariant() } |
                Where-Object { -not ($_ -match '(CC_|CLASS_)' -and $_ -notmatch '(VEN|VID|DEV|PID)_') })
            [pscustomobject]@{ name = [string]$_.Name; deviceId = [string]$_.DeviceID; hardwareId = [string]@($_.HardwareID)[0]; ids = $ids; code = [int]$_.ConfigManagerErrorCode }
        })
}

function ConvertFrom-NimbusPnputilOutput([string[]] $Lines, $Code = $null) {
    <# pnputil /add-driver /install's words, per driver file (by file name, lower case): added, already newer (a device keeps the same
       or a better driver it has) or failed (pnputil's line in detail). pnputil gives one exit code for the run (-Code): it goes on a
       failed file when it is not 0, and on every other file only when it asks for a restart (3010, 1641). #>
    $out = @{}; $cur = $null
    foreach ($l in @($Lines)) {
        $t = ([string]$l).Trim()
        if ($t -match '^Adding driver package:\s*(.+)$') { $cur = [IO.Path]::GetFileName($Matches[1].Trim()).ToLowerInvariant(); $out[$cur] = @{ result = 'added'; detail = ''; code = $null }; continue }
        if (-not $cur -or -not $t) { continue }
        if ($t -match '^Total driver packages|^Added driver packages') { $cur = $null; continue }
        if ($t -match '(?i)fail') { $out[$cur].result = 'failed'; $out[$cur].detail = $t }
        elseif ($t -match '(?i)up-to-date|newer|better driver' -and $out[$cur].result -ne 'failed') { $out[$cur].result = 'already newer' }
    }
    if ($null -ne $Code -and "$Code" -match '^-?\d+$') {
        foreach ($k in @($out.Keys)) {
            if (($out[$k].result -eq 'failed' -and [int]$Code -ne 0) -or [int]$Code -in 3010, 1641) { $out[$k].code = [int]$Code }
        }
    }
    return $out
}

function New-NimbusDriverRows {
    <# One row per driver file added for a device (the job page's Drivers tab): the device it is for (a device without a working driver
       first) and the ID that matched it, the file, its provider and version (Get-NimbusInfVersion), the result in words and the DISM or
       pnputil code when it is not 0. -Results: per file name (ConvertFrom-NimbusPnputilOutput), else -Result and -Code on every row. A
       file that names no present device gets no row. -Devices: Get-NimbusPnpDevices's rows. -Root: the unpacked pack, so each of its
       files also says where it is in the pack (infPath, forward slashes: Audio/Realtek/x64/HDXRT.inf), the key ServiceNow learns the
       model's drivers by (29a); a file outside the pack (the boot image's own) has none. #>
    param([string[]] $Infs, $Devices, [hashtable] $InfIds = @{}, [hashtable] $Results, [string] $Result = 'added', $Code = $null, [string] $Root)
    $cut = { param($s, $n) $s = [string]$s; if ($s.Length -gt $n) { $s.Substring(0, $n - 3) + '...' } else { $s } }
    $rootFull = $null; if ($Root) { try { $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\' } catch { $rootFull = $null } }
    $ordered = @(@($Devices | Where-Object { $_ -and [int]$_.code -ne 0 }) + @($Devices | Where-Object { $_ -and [int]$_.code -eq 0 }))
    $rows = New-Object System.Collections.Generic.List[object]
    foreach ($inf in @($Infs | Where-Object { $_ } | Select-Object -Unique)) {
        # A set to look in (Get-NimbusInfIds' set arrives here as a plain list: PowerShell unrolls it on return).
        $ids = New-Object 'System.Collections.Generic.HashSet[string]' (, [string[]]@($(if ($InfIds -and $InfIds.ContainsKey($inf)) { $InfIds[$inf] } else { Get-NimbusInfIds $inf })))
        $hit = $null; $hitId = $null
        foreach ($d in $ordered) { foreach ($id in @($d.ids)) { if ($ids.Contains([string]$id)) { $hit = $d; $hitId = [string]$id; break } }; if ($hit) { break } }
        if (-not $hit) { continue }
        $v = Get-NimbusInfVersion $inf
        $leaf = [IO.Path]::GetFileName($inf)
        $r = $(if ($Results -and $Results.ContainsKey($leaf.ToLowerInvariant())) { $Results[$leaf.ToLowerInvariant()] } else { @{ result = $Result; code = $Code } })
        $row = [ordered]@{ device = (& $cut $(if ($hit.name) { $hit.name } else { $hit.deviceId }) 80); hardwareId = (& $cut $hitId 100); inf = (& $cut $leaf 60)
            provider = (& $cut $v.provider 40); version = (& $cut ((@($v.version, $(if ($v.date) { "($($v.date))" })) | Where-Object { $_ }) -join ' ') 40); result = [string]$r.result }
        if ($rootFull) {
            $full = $inf; try { $full = [IO.Path]::GetFullPath($inf) } catch { }
            if ($full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) { $row.infPath = $full.Substring($rootFull.Length).Replace('\', '/') }
        }
        if ($null -ne $r.code -and "$($r.code)" -ne '' -and "$($r.code)" -ne '0') { $row.code = $r.code }
        $rows.Add($row)
    }
    return , ([object[]]$rows.ToArray())
}

function Limit-NimbusRows {
    <# Rows for an event's data within -MaxChars of JSON and -MaxRows: ServiceNow keeps an event's data only while it is under 8,000
       characters (it stores {"truncated":true} instead), except a drivers report (data.drivers, data.driversLate: up to 100,000, laptop
       2026-11-12; Get-NimbusDriverRowsMaxChars), and lists at most 200 items, so the step's other data must still fit. Failed rows first,
       then in order. Returns @{ rows; omitted }. #>
    param($Rows, [int] $MaxChars = 4500, [int] $MaxRows = 200)
    $all = @($Rows | Where-Object { $_ })
    $sorted = @(@($all | Where-Object { [string]$_.result -eq 'failed' }) + @($all | Where-Object { [string]$_.result -ne 'failed' }))
    $keep = New-Object System.Collections.Generic.List[object]; $size = 2
    foreach ($r in $sorted) {
        $n = (ConvertTo-Json -InputObject $r -Compress -Depth 3).Length + 1
        if ($keep.Count -ge $MaxRows -or $size + $n -gt $MaxChars) { break }
        $keep.Add($r); $size += $n
    }
    return @{ rows = [object[]]$keep.ToArray(); omitted = $sorted.Count - $keep.Count }
}

# ServiceNow (laptop, 2026-11-12, (28b)): a drivers report is stored up to 100,000 characters and the event endpoint takes a body up to
# 131,072; the engine keeps a drivers list within 90,000 and the whole event under 131,072 (Limit-NimbusEventBody).
$script:NimbusDriverRowsMaxChars = 90000
$script:NimbusEventBodyMaxChars = 131072

function Get-NimbusDriverRowsMaxChars($Context) {
    <# How many characters of JSON a drivers list (data.drivers or data.driversLate) may use on its event: 90,000, less where the sender
       passes on less (Context.EventDataLimit, 2,000 kept spare). The boot image's bootstrap passes 120,000, its rule for an event's data,
       so the list keeps 90,000 there as at first boot. A boot image phase that passes no limit is an older bootstrap, which drops data
       over 32,000 characters whole, so the list stays 2,000 under that. #>
    $max = $script:NimbusDriverRowsMaxChars
    $limit = 0
    if ($Context -and $Context.EventDataLimit) { $limit = [int]$Context.EventDataLimit }
    elseif ($Context -and -not $Context.FirstBoot -and ([string]$Context.Phase -eq 'winpe' -or $Context.IsWinPE)) { $limit = 32000 }
    if ($limit -gt 0) { $max = [math]::Min($max, $limit - 2000) }
    return [int][math]::Max(1000, $max)
}

function Limit-NimbusEventBody {
    <# An event as it goes to ServiceNow, its whole body under -MaxChars of JSON (the event endpoint takes up to 131,072 characters, laptop
       2026-11-12; 1,024 kept spare): a message over 2,000 characters is cut; then the longest list of drivers or problem devices loses rows
       from its end, counted in driversOmitted, driversLateOmitted or problemDevicesOmitted; data that still does not fit is replaced by
       { truncated, chars } (logged). The event is changed in place and returned. #>
    param($Event, [int] $MaxChars = $script:NimbusEventBodyMaxChars, [scriptblock] $Log)
    if ($null -eq $Event) { return $Event }
    $target = $MaxChars - 1024
    if ($Event.message -and ([string]$Event.message).Length -gt 2000) { $Event.message = ([string]$Event.message).Substring(0, 2000) + ' (cut)' }
    $size = { (ConvertTo-Json -InputObject $Event -Depth 10 -Compress).Length }
    $now = & $size
    if ($now -le $target) { return $Event }
    $data = $Event.data
    $omitKey = @{ drivers = 'driversOmitted'; driversLate = 'driversLateOmitted'; problemDevices = 'problemDevicesOmitted' }
    if ($data -is [System.Collections.IDictionary]) {
        for ($pass = 0; $pass -lt 40 -and $now -gt $target; $pass++) {
            $best = $null; $bestLen = 0
            foreach ($k in $omitKey.Keys) {
                if (-not $data.Contains($k)) { continue }
                $list = @($data[$k] | Where-Object { $null -ne $_ }); if (-not $list.Count) { continue }
                $len = (ConvertTo-Json -InputObject $list -Depth 8 -Compress).Length
                if ($len -gt $bestLen) { $best = $k; $bestLen = $len }
            }
            if (-not $best) { break }
            $list = @($data[$best] | Where-Object { $null -ne $_ })
            $cut = [int][math]::Min($list.Count, [math]::Ceiling(($now - $target) / [math]::Max(1.0, $bestLen / $list.Count)) + 1)
            $keep = $list.Count - $cut
            if ($keep -gt 0) { $data[$best] = @($list[0..($keep - 1)]) } else { $data[$best] = @() }
            $data[$omitKey[$best]] = [int]$data[$omitKey[$best]] + $cut
            $now = & $size
        }
    }
    if ($now -gt $target) {
        if ($Log) { & $Log "Event $($Event.seq) ($($Event.step) $($Event.status)): its data was $now characters, over what ServiceNow takes; sent without it" 'WARN' }
        $Event.data = @{ truncated = $true; chars = $now }
    }
    return $Event
}

function Get-NimbusDriverReport {
    <# The drivers step's rows (New-NimbusDriverRows, kept within ServiceNow's size: Limit-NimbusRows, Get-NimbusDriverRowsMaxChars) for its
       event, every row in the log as well (laptop, 2026-10-12: driver results in the logs on every job). -Key: drivers (added with the pack)
       or driversLate (installed after Windows started: the first boot rounds and the ready check, (29a)); -Root: the unpacked pack, for
       each row's infPath. Never a reason to stop: on an error, no rows. #>
    param([string[]] $Infs, [hashtable] $InfIds = @{}, $Context, [hashtable] $Results, [string] $Result = 'added', $Code = $null, $Devices = $null,
        [string] $Root, [ValidateSet('drivers', 'driversLate')] [string] $Key = 'drivers')
    try {
        if ($null -eq $Devices) { $Devices = @(Get-NimbusPnpDevices) }
        $rows = New-NimbusDriverRows -Infs $Infs -Devices $Devices -InfIds $InfIds -Results $Results -Result $Result -Code $Code -Root $Root
        if ($Context -and $Context.Log) {
            foreach ($r in $rows) { & $Context.Log ("Driver for {0} ({1}): {2}, {3} {4}, {5}{6}" -f $r.device, $r.hardwareId, $(if ($r.Contains('infPath')) { $r.infPath } else { $r.inf }), $r.provider, $r.version, $r.result, $(if ($r.Contains('code')) { " (code $($r.code))" })) }
        }
        $max = Get-NimbusDriverRowsMaxChars $Context
        $lim = Limit-NimbusRows $rows -MaxChars $max
        $out = @{ $Key = @($lim.rows) }
        if ($lim.omitted) { $out["${Key}Omitted"] = $lim.omitted; if ($Context -and $Context.Log) { & $Context.Log "Driver rows: $($lim.rows.Count) of $(@($rows).Count) in the step's data ($Key, up to $max characters); all of them are in this log" } }
        return $out
    }
    catch { if ($Context -and $Context.Log) { & $Context.Log "Driver rows not made: $($_.Exception.Message)" 'WARN' }; return @{ $Key = @() } }
}

function Add-NimbusLearnedInfs {
    <# The driver files earlier jobs of this model and pack needed after Windows started (the plan's driverPack.learned: paths relative to the
       unpacked pack, ServiceNow (29a)), added to the matched ones so they go into Windows offline too, each once: a device that only shows
       up after a driver of its own (Intel audio's codec) then needs no first boot rounds. Only files this pack has: a path that is missing,
       leaves the pack or is not an .inf counts as missing. Returns @{ infs (matched, then learned); added; already; missing }. #>
    param([string[]] $Match, $Learned, [Parameter(Mandatory)] [string] $Root)
    $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
    $seen = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $list = New-Object System.Collections.Generic.List[string]
    foreach ($m in @($Match | Where-Object { $_ })) { $f = [string]$m; try { $f = [IO.Path]::GetFullPath($f) } catch { }; if ($seen.Add($f)) { $list.Add([string]$m) } }
    $added = 0; $already = 0; $missing = 0
    foreach ($p in @($Learned | Where-Object { $_ })) {
        $rel = ([string]$p).Trim().Replace('/', '\').TrimStart('\')
        $full = $null
        if ($rel -match '\.inf$' -and $rel -notmatch '(^|\\)\.\.(\\|$)' -and $rel -notmatch ':') { try { $full = [IO.Path]::GetFullPath((Join-Path $rootFull $rel)) } catch { $full = $null } }
        if (-not $full -or -not $full.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase) -or -not [IO.File]::Exists($full)) { $missing++; continue }
        if ($seen.Add($full)) { $list.Add($full); $added++ } else { $already++ }
    }
    return @{ infs = [string[]]$list.ToArray(); added = $added; already = $already; missing = $missing }
}

function Use-NimbusLearnedInfs($Match, $Pack, [string] $Root, $Context) {
    <# The boot image's drivers step: the matched files plus the pack's learned ones (Add-NimbusLearnedInfs), said in the log, and
       data.learned { added, already, missing } for its event. No learned list (absent or empty): the matched files exactly, no data. #>
    $learned = @($Pack.learned | Where-Object { $_ })
    if (-not $learned.Count) { return @{ infs = @($Match); data = @{} } }
    $l = Add-NimbusLearnedInfs -Match @($Match) -Learned $learned -Root $Root
    if ($Context -and $Context.Log) { & $Context.Log "Learned drivers for this model and pack: $($l.added) of $($learned.Count) added from the learned list, $($l.already) matched already, $($l.missing) missing from this pack" $(if ($l.missing) { 'WARN' } else { 'INFO' }) }
    return @{ infs = @($l.infs); data = @{ learned = [ordered]@{ added = $l.added; already = $l.already; missing = $l.missing } } }
}

function Get-NimbusDriverPackVersion($Pack) {
    <# The pack's version or date when the maker gives one: the plan's own (version, date), else the maker's file name: Dell's revision
       (Latitude-5440-NXDJV_Win11_1.0_A06.exe: A06), a date (20240510: 2024-05-10), Lenovo's release month (tp_t14_w11_23h2_202405.exe:
       2024-05). $null when it says nothing. #>
    if (-not $Pack) { return $null }
    foreach ($k in 'version', 'date', 'released') { $v = $Pack.$k; if ($v) { return [string]$v } }
    $name = ''
    try { if ($Pack.url) { $name = [IO.Path]::GetFileNameWithoutExtension(([Uri][string]$Pack.url).AbsolutePath) } } catch { }
    foreach ($n in @($name, [string]$Pack.name)) {
        if (-not $n) { continue }
        if ($n -match '(?i)(?:^|[_\-. ])(A\d{2,3})(?:$|[_\-. ])') { return $Matches[1].ToUpperInvariant() }
        if ($n -match '(?:^|[_\-. ])(20\d{2})(0[1-9]|1[0-2])([0-3]\d)(?:$|[_\-. ])') { return "$($Matches[1])-$($Matches[2])-$($Matches[3])" }
        if ($n -match '(?:^|[_\-. ])(20\d{2})(0[1-9]|1[0-2])(?:$|[_\-. ])') { return "$($Matches[1])-$($Matches[2])" }
    }
    return $null
}

$script:NimbusProblemWords = @{ 1 = 'not configured'; 3 = 'driver may be damaged'; 10 = 'cannot start'; 12 = 'not enough free resources'; 14 = 'needs a restart'
    18 = 'driver needs reinstalling'; 19 = 'its registry settings are damaged'; 21 = 'being removed'; 22 = 'disabled'; 24 = 'not present or not working'; 28 = 'no driver'
    29 = 'disabled by the firmware'; 31 = 'not working properly'; 32 = 'driver service disabled'; 37 = 'driver failed to start'; 38 = 'previous driver still loaded'
    39 = 'driver damaged or missing'; 40 = 'driver registry entry damaged'; 41 = 'driver loaded, hardware not found'; 43 = 'stopped after reporting problems'
    47 = 'prepared for safe removal'; 48 = 'driver blocked by Windows'; 49 = 'registry too large'; 50 = 'driver cannot set its properties'; 52 = 'driver signature not verified' }

function Get-NimbusProblemDevices {
    <# The devices with a problem (Device Manager's mark: Win32_PnPEntity ConfigManagerErrorCode not 0; 45, not connected, is a device that
       is not there): { name, hardwareId, code, problem } for the job page, within -MaxChars of JSON (Limit-NimbusRows). An empty list
       when there are none (the page then says "No problem devices"). -Devices: Get-NimbusPnpDevices's rows (tests). #>
    param($Devices = $null, [int] $MaxChars = 1500)
    try { if ($null -eq $Devices) { $Devices = @(Get-NimbusPnpDevices) } } catch { $Devices = @() }
    $rows = @(foreach ($d in @($Devices | Where-Object { $_ -and [int]$_.code -ne 0 -and [int]$_.code -ne 45 })) {
            $name = $(if ($d.name) { [string]$d.name } else { [string]$d.deviceId }); if ($name.Length -gt 80) { $name = $name.Substring(0, 77) + '...' }
            $hw = [string]$d.hardwareId; if ($hw.Length -gt 100) { $hw = $hw.Substring(0, 97) + '...' }
            [ordered]@{ name = $name; hardwareId = $hw; code = [int]$d.code; problem = $(if ($script:NimbusProblemWords.ContainsKey([int]$d.code)) { $script:NimbusProblemWords[[int]$d.code] } else { "problem code $([int]$d.code)" }) }
        })
    return , @((Limit-NimbusRows $rows -MaxChars $MaxChars).rows)
}
#endregion

function Get-NimbusDeviceIds {
    <# Every present device's hardware and compatible IDs, upper-case. Bare classes (PCI\CC_0C03, USB\CLASS_09) are left out:
       they would claim generic drivers the device already has from Windows. -ProblemOnly: only devices without a working driver
       (no driver, failed to start, not configured). #>
    param([switch] $ProblemOnly)
    $ids = New-Object 'System.Collections.Generic.HashSet[string]'
    $devices = @(Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue)
    if ($ProblemOnly) { $devices = @($devices | Where-Object { [int]$_.ConfigManagerErrorCode -in 1, 10, 18, 28, 31, 37, 39 }) }
    foreach ($d in $devices) {
        foreach ($id in @($d.HardwareID) + @($d.CompatibleID)) {
            if (-not $id) { continue }
            $u = ([string]$id).ToUpperInvariant()
            if ($u -match '(CC_|CLASS_)' -and $u -notmatch '(VEN|VID|DEV|PID)_') { continue }
            [void]$ids.Add($u)
        }
    }
    return , $ids
}

function Select-NimbusMatchingInfs {
    <# The driver files whose IDs this device has (Nick, 2026-10-12, the first live T480s: "pay close attention" to the drivers
       step). A maker's pack names every model it covers; installing only what matches is most of the time saved. #>
    param($DeviceIds, [hashtable] $InfIds)
    @(foreach ($inf in $InfIds.Keys) { foreach ($id in $InfIds[$inf]) { if ($DeviceIds.Contains($id)) { $inf; break } } })
}

function Invoke-NimbusDriverCatchUp {
    <# Drivers for the devices that have none yet, from the model's unpacked pack (IMG0001269, Dell Pro 5 16: no audio after Ready). A
       driver reveals devices of its own (Intel's audio controller, then its bus, then the codec and its software parts; Intel's
       management engine bus), some only after a restart, so this runs in rounds with Windows looking for devices between them: at
       the drivers step, and once more at the ready check after the restart. Windows Update is not asked for a better driver while
       it runs (put back after). Returns @{ installed; rounds; codes; restart; infs; results (pnputil's words per file); infIds }. #>
    param([Parameter(Mandatory)] [string] $Expanded, [scriptblock] $Log = { }, [int] $Rounds = 3, [Parameter(Mandatory)] [string] $Batch)
    $infIds = @{}; foreach ($f in @(Get-ChildItem -LiteralPath $Expanded -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)) { $infIds[$f.FullName] = Get-NimbusInfIds $f.FullName }
    $done = New-Object 'System.Collections.Generic.HashSet[string]'
    $out = @{ installed = 0; rounds = 0; codes = @(); restart = $false; infs = @(); results = @{}; infIds = $infIds }
    if (-not $infIds.Count) { return $out }
    $search = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\DriverSearching'
    $searchWas = (Get-ItemProperty -Path $search -Name SearchOrderConfig -ErrorAction SilentlyContinue).SearchOrderConfig
    try {
        if (-not (Test-Path $search)) { New-Item -Path $search -Force | Out-Null }
        New-ItemProperty -Path $search -Name SearchOrderConfig -Value 0 -PropertyType DWord -Force | Out-Null
        for ($round = 1; $round -le $Rounds; $round++) {
            $new = @(Select-NimbusMatchingInfs (Get-NimbusDeviceIds -ProblemOnly) $infIds | Where-Object { -not $done.Contains($_) })
            if (-not $new.Count) { break }
            $out.rounds = $round
            foreach ($inf in $new) { [void]$done.Add($inf) }
            $b = "$Batch$round"
            Copy-NimbusDriverBatch -Infs $new -Batch $b
            $text = @(& pnputil.exe /add-driver (Join-Path $b '*.inf') /subdirs /install 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE
            $out.codes += $code; $out.installed += $new.Count; $out.infs += $new
            $said = ConvertFrom-NimbusPnputilOutput $text $code; foreach ($k in $said.Keys) { $out.results[$k] = $said[$k] }
            if ($code -eq 3010) { $out.restart = $true }
            & $Log "Drivers for devices without one, round ${round}: $($new.Count) file(s), pnputil $code`: $(($text | Where-Object { $_ -match 'Total|added|installed' } | Select-Object -Last 3) -join ' ')"
            Remove-Item -LiteralPath $b -Recurse -Force -ErrorAction SilentlyContinue
            # Windows looks for devices again, so the next round sees what these drivers revealed.
            & pnputil.exe /scan-devices 2>&1 | Out-Null
            Start-Sleep -Seconds 3
        }
    }
    finally {
        if ($null -ne $searchWas) { New-ItemProperty -Path $search -Name SearchOrderConfig -Value $searchWas -PropertyType DWord -Force | Out-Null }
        else { Remove-ItemProperty -Path $search -Name SearchOrderConfig -ErrorAction SilentlyContinue }
    }
    return $out
}

function Copy-NimbusDriverBatch {
    <# The given driver files, each in a copy of its own folder (with its subfolders) where every other .inf is removed, so one
       pnputil /subdirs call installs exactly these. -Move moves the folders instead (instant on the same disk), for a pack that is
       thrown away next (the drivers left for first boot: copying 101 folders took 66 s on a VM). Literal paths throughout:
       makers' folder names can hold [ and ], which PowerShell otherwise reads as wildcards (4 of 105 files looked missing). #>
    param([string[]] $Infs, [Parameter(Mandatory)] [string] $Batch, [switch] $Move)
    $keep = @{}; foreach ($inf in $Infs) { $keep[$inf.ToLowerInvariant()] = $true }
    $k = 0
    $copied = @()
    New-Item -ItemType Directory -Force -Path $Batch | Out-Null
    foreach ($dir in @($Infs | ForEach-Object { [IO.Path]::GetDirectoryName($_) } | Sort-Object -Unique)) {
        # A folder inside one already copied came with it.
        if (@($copied | Where-Object { $dir.StartsWith($_.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) }).Count) { continue }
        $copied += $dir
        $k++; $to = Join-Path $Batch "$k"
        if ($Move) { Move-Item -LiteralPath $dir -Destination $to -Force }
        else {
            New-Item -ItemType Directory -Force -Path $to | Out-Null
            Get-ChildItem -LiteralPath $dir -Force | Copy-Item -Destination $to -Recurse -Force
        }
        foreach ($other in @(Get-ChildItem -LiteralPath $to -Filter '*.inf' -File -Recurse)) { if (-not $keep[($dir + $other.FullName.Substring($to.Length)).ToLowerInvariant()]) { Remove-Item -LiteralPath $other.FullName -Force } }
    }
}

function Test-NimbusExe64([string] $Path) {
    # Whether this program is 64-bit (x64): WinPE runs no 32-bit programs.
    try {
        $fs = [IO.File]::OpenRead($Path)
        try { $b = New-Object byte[] 4096; [void]$fs.Read($b, 0, 4096) } finally { $fs.Dispose() }
        $pe = [BitConverter]::ToInt32($b, 0x3C)
        return ($pe -gt 0 -and $pe -lt 4090 -and [BitConverter]::ToUInt16($b, $pe + 4) -eq 0x8664)
    }
    catch { return $false }
}

function Add-NimbusDriversOffline([string[]] $Infs, [string] $Batch, [string] $Windows) {
    # These driver files into the new Windows before it starts (DISM, one call): Windows' own setup installs them. How long the
    # copy and DISM took is kept for the step result ($script:NimbusDriverAddTimes).
    $script:NimbusDriverAddTimes = @{}
    if (-not @($Infs).Count) { return 0 }
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Copy-NimbusDriverBatch -Infs $Infs -Batch $Batch
    $copy = $sw.Elapsed.TotalSeconds; $sw.Restart()
    Invoke-NimbusCancellableCommand 'Add-WindowsDriver' @{ Path = ($Windows.TrimEnd('\') + '\'); Driver = $Batch; Recurse = $true }
    $script:NimbusDriverAddTimes = @{ copySeconds = [math]::Round($copy, 1); dismSeconds = [math]::Round($sw.Elapsed.TotalSeconds, 1) }
    Remove-Item $Batch -Recurse -Force -ErrorAction SilentlyContinue
    return @($Infs).Count
}

# Driver classes that go into Windows before it starts even with NimbusDriversLate: what a device needs to start, reach the network
# and take input (CLAUDE.md: a device never comes up offline). Everything else (display, audio, camera, Bluetooth, sensors...)
# installs at first boot while enrollment and the Intune check run. A driver file whose class cannot be read counts as early.
$script:NimbusEarlyDriverClasses = 'Net', 'SCSIAdapter', 'HDC', 'System', 'HIDClass', 'Keyboard', 'Mouse', 'USB', 'USBDevice', 'Firmware'

function Get-NimbusInfClass([string] $Path) {
    # The Class= of a driver file's [Version] section ('' when it cannot be read).
    try { $m = [regex]::Match([IO.File]::ReadAllText($Path), '(?im)^\s*Class\s*=\s*"?([A-Za-z0-9_]+)'); if ($m.Success) { return $m.Groups[1].Value } } catch { }
    return ''
}

function Split-NimbusDriversByClass([string[]] $Infs) {
    # Early (added before Windows starts) and Late (installed at first boot) driver files, by class.
    $early = New-Object System.Collections.Generic.List[string]; $late = New-Object System.Collections.Generic.List[string]
    foreach ($inf in @($Infs)) {
        $c = Get-NimbusInfClass $inf
        if (-not $c -or $script:NimbusEarlyDriverClasses -contains $c) { $early.Add($inf) } else { $late.Add($inf) }
    }
    return [pscustomobject]@{ Early = @($early); Late = @($late) }
}

function Start-NimbusLateDrivers([string] $Batch, [int] $Count, [int] $TimeoutMinutes = 20, [string] $Dir = (Join-Path $env:ProgramData 'Nimbus\LateDrivers'), [string] $Tool = 'pnputil.exe') {
    <# The driver files left for Windows, installed in the background with one pnputil call (its output and exit code in -Dir), so
       first boot goes on with enrollment and the Intune check meanwhile; the ready check waits (Wait-NimbusLateDrivers). #>
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    $log = Join-Path $Dir 'pnputil.log'; $codeFile = Join-Path $Dir 'exitcode.txt'
    Remove-Item $codeFile -Force -ErrorAction SilentlyContinue
    $line = '"{3}" /add-driver "{0}\*.inf" /subdirs /install > "{1}" 2>&1 & echo !errorlevel! > "{2}"' -f $Batch, $log, $codeFile, $Tool
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\cmd.exe') -ArgumentList "/v:on /s /c `"$line`"" -WindowStyle Hidden -PassThru
    $st = [ordered]@{ pid = $p.Id; started = (Get-Date).ToString('o'); timeoutMinutes = $TimeoutMinutes; batch = $Batch; count = $Count; tool = $Tool }
    [IO.File]::WriteAllText((Join-Path $Dir 'state.json'), ($st | ConvertTo-Json -Compress))
    return [pscustomobject]$st
}

function Wait-NimbusLateDrivers {
    <# Waits for the drivers installing in the background (Start-NimbusLateDrivers), up to their timeout; started again when
       they stopped without an answer (a restart in between: pnputil skips what is already in). $null when none were left for
       Windows. ok, exitCode, minutes, count, restart (a driver asked for one: the end of first boot restarts), why. #>
    param($Context, [string] $Dir = (Join-Path $env:ProgramData 'Nimbus\LateDrivers'))
    $stateFile = Join-Path $Dir 'state.json'
    if (-not (Test-Path $stateFile)) { return $null }
    $st = Get-Content $stateFile -Raw | ConvertFrom-Json
    $codeFile = Join-Path $Dir 'exitcode.txt'
    if (-not (Test-Path $codeFile) -and -not (Get-Process -Id ([int]$st.pid) -ErrorAction SilentlyContinue)) {
        if ($Context -and $Context.Log) { & $Context.Log 'The drivers installing in the background stopped without an answer; installing them again' 'WARN' }
        $st = Start-NimbusLateDrivers -Batch ([string]$st.batch) -Count ([int]$st.count) -TimeoutMinutes ([int]$st.timeoutMinutes) -Dir $Dir -Tool $(if ($st.tool) { [string]$st.tool } else { 'pnputil.exe' })
    }
    $started = [datetime]$st.started
    $until = $started.AddMinutes([int]$st.timeoutMinutes)
    while (-not (Test-Path $codeFile) -and (Get-Date) -lt $until) { Send-NimbusWaitBeat $Context 'Waiting for the drivers installing in the background' $started; Start-Sleep -Seconds 5 }
    $minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
    if (-not (Test-Path $codeFile)) { return @{ ok = $false; minutes = $minutes; count = [int]$st.count; why = "the $($st.count) drivers left for Windows did not finish installing within $($st.timeoutMinutes) minutes (log: $Dir\pnputil.log)" } }
    Start-Sleep -Milliseconds 500
    $code = $null; try { $code = [int](([string](Get-Content $codeFile -Raw)).Trim()) } catch { }
    $said = @(Get-Content (Join-Path $Dir 'pnputil.log') -ErrorAction SilentlyContinue | Where-Object { $_ -match 'Total|Added|installed|Failed' } | Select-Object -Last 3) -join ' '
    $restart = $code -in 3010, 1641
    if ($restart) { Set-Content -Path (Join-Path $env:ProgramData 'Nimbus\restart-needed.txt') -Value 'drivers installed at first boot finish at a restart' -Encoding UTF8 }
    $ok = $code -in 0, 259, 3010, 1641
    if ($ok) { Remove-Item ([string]$st.batch) -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item $stateFile -Force -ErrorAction SilentlyContinue }
    return @{ ok = $ok; exitCode = $code; minutes = $minutes; count = [int]$st.count; restart = $restart; said = $said
        why = $(if ($ok) { '' } else { "the drivers left for Windows did not install (pnputil exit $code): $said" }) }
}

function Get-NimbusBootDriverInfs($Context) {
    # The boot image's own network and storage driver files this device's hardware names.
    $root = Join-Path $env:SystemDrive 'Nimbus\Drivers'
    if (-not $Context.Target -or -not (Test-Path $root)) { return @() }
    $infIds = @{}; foreach ($f in @(Get-ChildItem $root -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)) { $infIds[$f.FullName] = Get-NimbusInfIds $f.FullName }
    return @(Select-NimbusMatchingInfs (Get-NimbusDeviceIds) $infIds)
}

function Add-NimbusBootDriversOffline($Context, $Infs) {
    <# The boot image's own network and storage drivers this device matches go into the new Windows too (CLAUDE.md: a device
       never comes up offline in Windows; the Dell Pro 5 16 and IMG0001083 did, with no pack or none for their adapter).
       Returns the count. #>
    if ($null -eq $Infs) { $Infs = @(Get-NimbusBootDriverInfs $Context) }
    if (-not @($Infs).Count) { return 0 }
    try { return (Add-NimbusDriversOffline $Infs (Join-Path $Context.Target.Windows 'NimbusDrivers\boot') $Context.Target.Windows) }
    catch { & $Context.Log "Boot image drivers not added: $($_.Exception.Message)" 'WARN'; return 0 }
}

function Invoke-StepDrivers($Step, $Context) {
    Assert-NimbusPhase $Context
    # The step itself (Invoke-NimbusDriversRun), and at first boot the devices still without a working driver on its event, for the job
    # page (data.problemDevices, [] when there are none; the ready check sends them again).
    $r = Invoke-NimbusDriversRun $Step $Context
    if ($Context.FirstBoot -and $r -is [hashtable]) {
        if (-not ($r.Data -is [System.Collections.IDictionary])) { $r.Data = @{} }
        # The drivers installed after Windows started (29a): every first boot drivers event says, [] when none.
        if (-not $r.Data.Contains('driversLate')) { $r.Data.driversLate = @() }
        # A driver asked for a restart (pnputil 3010): the restart after this step must not be skipped (Get-NimbusRestartStepDecision).
        if ($r.RestartAfter) { $Context.DriversRestart = 'a driver asked for a restart (pnputil 3010)' }
        $r.Data.problemDevices = Get-NimbusProblemDevices
        if (@($r.Data.problemDevices).Count) { & $Context.Log "Devices with a problem after the drivers step: $((@($r.Data.problemDevices) | ForEach-Object { "$($_.name) (code $($_.code))" }) -join '; ')" 'WARN' }
        # The model's learned driver problems (HANDOFF (58e), (63c)): each one still missing, fixed or not on this device, for ServiceNow.
        $r.Data.driverRules = Get-NimbusDriverRuleState $Context.Plan
        foreach ($dr in @($r.Data.driverRules)) {
            & $Context.Log "Learned driver problem $($dr.key) (learned from $($dr.from)): $(switch ($dr.state) { 'missing' { "still missing ($($dr.name), code $($dr.code))" } 'fixed' { 'fixed, the device works now' } default { 'not on this device' } })" $(if ($dr.state -eq 'missing') { 'WARN' } else { 'INFO' })
        }
    }
    return $r
}

function Get-NimbusDriverRuleState {
    <# The plan's learned driver rules for this model (HANDOFF (58e), (63c): model.rules, kind driver, key = a hardware ID that had no
       working driver on an earlier job of the model): whether each is still missing here. state 'missing' (a device with that ID still
       has a problem: its name and code), 'fixed' (it is here and works now) or 'absent' (no device with that ID on this one). An empty
       list when the plan has none. -Devices: Get-NimbusPnpDevices's rows (tests). #>
    param($Plan, $Devices = $null)
    $rules = @($(if ($Plan -and $Plan.model) { @($Plan.model.rules) }) | Where-Object { $_ -and [string]$_.kind -eq 'driver' -and [string]$_.key })
    if (-not $rules.Count) { return , @() }
    try { if ($null -eq $Devices) { $Devices = @(Get-NimbusPnpDevices) } } catch { $Devices = @() }
    $out = @(foreach ($rule in $rules) {
            $key = ([string]$rule.key).ToUpperInvariant()
            $hits = @($Devices | Where-Object { $_ -and (@($_.ids) -contains $key -or ([string]$_.hardwareId).ToUpperInvariant() -eq $key) })
            $bad = @($hits | Where-Object { [int]$_.code -ne 0 -and [int]$_.code -ne 45 }) | Select-Object -First 1
            $row = [ordered]@{ key = [string]$rule.key; from = [string]$rule.from; state = $(if ($bad) { 'missing' } elseif (@($hits | Where-Object { [int]$_.code -eq 0 }).Count) { 'fixed' } else { 'absent' }) }
            if ($bad) { $row.name = [string]$bad.name; $row.code = [int]$bad.code }
            $row
        })
    return , $out
}

function Add-NimbusData([hashtable] $Data, [hashtable] $More) {
    # The step data with more keys in (the drivers rows).
    if ($More) { foreach ($k in $More.Keys) { $Data[$k] = $More[$k] } }
    return $Data
}

function Invoke-NimbusDriversRun($Step, $Context) {
    Assert-NimbusPhase $Context
    # The model's driver pack (ServiceNow picks it by maker and model). In the boot image it is
    # downloaded (usually already, during the Windows apply) and added to the new Windows offline.
    # Packs whose extractor needs full Windows (Lenovo's and HP's .exe: driverPack.extractIn =
    # "windows", as OSDCloud also does) are staged instead, and the drivers step in the first boot
    # phase extracts them and installs them with pnputil.
    # The boot image's network and storage drivers this device matches go in with the pack's own in one DISM call when those are
    # added offline below (each DISM call opens the new Windows again); on every other way out, on their own first.
    $bootAdded = 0
    $bootInfs = @(); if (-not $Context.FirstBoot) { $bootInfs = @(Get-NimbusBootDriverInfs $Context) }
    $bootAlone = { if ($bootInfs.Count) { $n = Add-NimbusBootDriversOffline $Context $bootInfs; if ($n) { & $Context.Log "Added $n network or storage driver(s) from the boot image to the new Windows" }; $n } else { 0 } }
    $pack = Wait-NimbusDriverPack $Context $Context.Plan.driverPack ([int](Get-NimbusParam $Step 'waitMinutes' 10))
    if (-not $pack -or -not $pack.url) {
        $bootAdded = & $bootAlone
        $words = $(if ($bootAdded) { "No driver pack for this model; the boot image's $bootAdded network and storage driver(s) were added" } else { 'No driver pack for this model; skipped' })
        return @{ Message = $words; Data = @{ skipped = $true; bootDrivers = $bootAdded }; Friendly = 'This model needs no extra drivers'; GateDetail = 'None needed for this model' }
    }
    # The pack's version or date for the job page (data.version), when the maker gives one.
    $packVersion = @{}; try { $pv = Get-NimbusDriverPackVersion $pack; if ($pv) { $packVersion.version = $pv } } catch { }
    $timeout = [int](Get-NimbusParam $Step 'extractTimeoutMinutes' 20)
    if ($Context.FirstBoot) {
        $staged = Join-Path $env:ProgramData 'Nimbus\Drivers'
        $file = Get-ChildItem $staged -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $file) { return @{ Message = 'No staged driver pack (added in the boot image)'; Data = @{ skipped = $true }; Friendly = 'The drivers were added before Windows started'; GateDetail = [string]$pack.name } }
        $expanded = Join-Path $staged 'expanded'
        $report = $Context.StepProgress
        $marker = Join-Path $staged 'injected.json'
        if (Test-Path $marker) {
            $inj = $null; try { $inj = Get-Content $marker -Raw | ConvertFrom-Json } catch { }
            $lateInfs = @(@($inj.late) | Where-Object { $_ } | ForEach-Object { [IO.Path]::Combine($expanded, [string]$_) } | Where-Object { Test-Path -LiteralPath $_ })
            if ($lateInfs.Count) {
                # Left for Windows (NimbusDriversLate): installing in the background while first boot goes on; the ready check waits.
                $batch = Join-Path $env:ProgramData 'Nimbus\LateDrivers\batch'
                Copy-NimbusDriverBatch -Infs $lateInfs -Batch $batch -Move
                $bg = Start-NimbusLateDrivers -Batch $batch -Count $lateInfs.Count -TimeoutMinutes ([int](Get-NimbusParam $Step 'lateTimeoutMinutes' 20))
                Remove-Item $staged -Recurse -Force -ErrorAction SilentlyContinue
                & $Context.Log "Installing $($lateInfs.Count) drivers in the background (pnputil, process $($bg.pid)); the ready check waits for them"
                return @{ Message = "Drivers: the ones Windows needs to start were added before it started; $($lateInfs.Count) more are installing in the background while setup continues"
                    Data = @{ name = $pack.name; late = $lateInfs.Count; background = $true }; Friendly = 'Installing the rest of the drivers'; GateDetail = 'Installing while setup continues'; GateIcon = 'wait' }
            }
            # The pack went into Windows in WinPE: devices that came up without a working driver get one here, in rounds, since a
            # driver reveals devices of its own (IMG0001269, Dell Pro 5 16: one round, then no audio). The unpacked pack stays for
            # the ready check, after the restart, which looks once more (Invoke-NimbusDriverCatchUp) and then removes it.
            if ($report) { & $report -Fraction 0.2 -CreepTo 0.9 -Detail 'Installing drivers for devices Windows found' }
            $cu = Invoke-NimbusDriverCatchUp -Expanded $expanded -Log $Context.Log -Batch (Join-Path $staged 'late')
            Get-ChildItem -LiteralPath $staged -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
            # These went in after Windows started: data.driversLate (29a), with each file's place in the pack.
            $drvRows = Get-NimbusDriverReport -Infs @($cu.infs) -InfIds $cu.infIds -Context $Context -Results $cu.results -Root $expanded -Key 'driversLate'
            return @{ Message = $(if ($cu.installed) { "Drivers were added before Windows started; $($cu.installed) more for devices Windows found ($($cu.rounds) round(s), pnputil $($cu.codes -join ', '))" } else { 'Drivers were added before Windows started; every device has one' })
                Data = (Add-NimbusData (Add-NimbusData @{ name = $pack.name; late = $cu.installed; rounds = $cu.rounds } $packVersion) $drvRows); Friendly = 'Every device has its driver'; GateDetail = [string]$pack.name; RestartAfter = $cu.restart }
        }
        if ($report) { & $report -Fraction 0 -CreepTo 0.15 -Detail 'Unpacking the drivers for this model' }
        $count = Expand-NimbusDriverPack $pack $file.FullName $expanded $timeout $Context.Log
        # Only the driver files this device's hardware names (Select-NimbusMatchingInfs): a Lenovo pack carries 120 to 180 for
        # every model and option it covers, and pnputil took 23 min for all 119 of a T480s pack. Each round copies the new
        # matches (their folders, without the pack's other .inf files) and installs them in one pnputil call: one call per file
        # took 2 to 3 min each on IMG0001074. Then Windows looks for devices again: a chipset or Serial IO driver reveals devices
        # of its own, which the next round matches. NimbusDriversAll=true installs every file in the pack, as before; so does a
        # pack where nothing matches.
        $infs = @(Get-ChildItem $expanded -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
        $infIds = @{}; foreach ($f in $infs) { $infIds[$f] = Get-NimbusInfIds $f }
        $all = $Context.Variables -and [string]$Context.Variables['NimbusDriversAll'] -match '^(true|1|yes)$'
        $done = New-Object 'System.Collections.Generic.HashSet[string]'
        $codes = @(); $rounds = 0; $restart = $false; $added = 0; $said = @{}
        $started = Get-Date
        # Windows asks Windows Update for a better driver at each device install; the pack's driver is the one wanted (put back after).
        $search = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\DriverSearching'
        $searchWas = (Get-ItemProperty -Path $search -Name SearchOrderConfig -ErrorAction SilentlyContinue).SearchOrderConfig
        try {
            if (-not (Test-Path $search)) { New-Item -Path $search -Force | Out-Null }
            New-ItemProperty -Path $search -Name SearchOrderConfig -Value 0 -PropertyType DWord -Force | Out-Null
            for ($round = 1; $round -le 3; $round++) {
                $want = $(if ($all) { $infs } else { @(Select-NimbusMatchingInfs (Get-NimbusDeviceIds) $infIds) })
                if ($round -eq 1 -and -not $want.Count) { & $Context.Log "No driver file in the pack names this device's hardware; installing all $count" 'WARN'; $all = $true; $want = $infs }
                $new = @($want | Where-Object { -not $done.Contains($_) })
                if (-not $new.Count) { break }
                $rounds = $round
                foreach ($inf in $new) { [void]$done.Add($inf) }
                # The round's files, each in a copy of its own folder with only the matched .inf files left in it.
                $batch = Join-Path $staged "round$round"
                Copy-NimbusDriverBatch -Infs $new -Batch $batch
                & $Context.Log "Drivers round ${round}: $($new.Count) matching driver file(s) of $count, one pnputil call"
                $seen = @{ n = $added; shown = [datetime]::MinValue }; $total = [math]::Max($done.Count, $want.Count)
                $out = @(& pnputil.exe /add-driver (Join-Path $batch '*.inf') /subdirs /install 2>&1 | ForEach-Object {
                        $line = "$_"
                        if ($line -match '^\s*Adding driver package') {
                            $seen.n++
                            if ($report -and ((Get-Date) - $seen.shown).TotalSeconds -ge 2) {
                                $seen.shown = Get-Date
                                $left = $(if ($seen.n -ge 3) { ((Get-Date) - $started).TotalSeconds / $seen.n * [math]::Max(0, $total - $seen.n) } else { -1 })
                                & $report -Fraction (0.15 + 0.8 * [math]::Min(1.0, $seen.n / $total)) -CreepTo 0.95 -StepSecondsLeft $left -Detail "Installing drivers: $($seen.n) of $total"
                            }
                        }
                        $line
                    })
                $code = $LASTEXITCODE; $codes += $code; $added = $seen.n
                $words = ConvertFrom-NimbusPnputilOutput $out $code; foreach ($k in $words.Keys) { $said[$k] = $words[$k] }
                # 0 added, 259 nothing new to install on this hardware, 3010 a restart finishes it.
                if ($code -eq 3010) { $restart = $true }
                elseif ($code -notin 0, 259) {
                    & $Context.Log "pnputil round $round exited $code`: $(($out | Select-Object -Last 3) -join ' ')" 'WARN'
                    if ($round -eq 1) {
                        # The failed event carries the rows too (the engine sends Context.FailData with it).
                        $Context.FailData = Add-NimbusData (Add-NimbusData @{ name = $pack.name } $packVersion) (Get-NimbusDriverReport -Infs @($done) -InfIds $infIds -Context $Context -Results $said -Code $code -Root $expanded)
                        throw "pnputil exited $code`: $(($out | Select-Object -Last 3) -join ' ')"
                    }
                }
                & $Context.Log "pnputil round $round exited $code`: $(($out | Where-Object { $_ -match 'Total|added|installed' } | Select-Object -Last 3) -join ' ')"
                Remove-Item $batch -Recurse -Force -ErrorAction SilentlyContinue
                if ($all) { break }
                # Windows looks for devices again, so the next round sees what these drivers revealed.
                & pnputil.exe /scan-devices 2>&1 | Out-Null
                Start-Sleep -Seconds 3
            }
        }
        finally {
            if ($null -ne $searchWas) { New-ItemProperty -Path $search -Name SearchOrderConfig -Value $searchWas -PropertyType DWord -Force | Out-Null }
            else { Remove-ItemProperty -Path $search -Name SearchOrderConfig -ErrorAction SilentlyContinue }
        }
        $took = (Get-Date) - $started
        & $Context.Log ("Drivers: {0} of {1} driver file(s) in {2} round(s), {3:mm\:ss}; pnputil {4}" -f $done.Count, $count, $rounds, $took, ($codes -join ', '))
        # The unpacked pack stays for the ready check (devices that only come up after the restart); the downloaded file goes now.
        Get-ChildItem -LiteralPath $staged -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
        $which = $(if ($all) { "all $count driver files" } else { "$($done.Count) of $count driver files matched this device" })
        $drvRows = Get-NimbusDriverReport -Infs @($done) -InfIds $infIds -Context $Context -Results $said -Root $expanded
        return @{ Message = ("Driver pack {0} installed in Windows ({1}, {2:m\m\ ss\s})" -f $pack.name, $which, $took)
            Data = (Add-NimbusData (Add-NimbusData @{ name = $pack.name; matched = $done.Count; total = $count; rounds = $rounds; seconds = [int]$took.TotalSeconds; exitCodes = $codes; all = [bool]$all } $packVersion) $drvRows)
            Friendly = 'Installed the drivers for this model'; GateDetail = [string]$pack.name; RestartAfter = $restart }
    }
    if (-not $Context.Target) { throw 'drivers in the boot image runs after the partition and Windows steps' }
    $work = Join-Path $Context.Target.Windows 'NimbusDrivers'
    $file = Join-Path $work ([IO.Path]::GetFileName(([Uri]$pack.url).AbsolutePath))
    $ready = Receive-NimbusPrefetch $Context 'drivers' $pack.url -TimeoutMinutes ([int](Get-NimbusParam $Step 'downloadTimeoutMinutes' 30))
    if ($ready) { & $Context.Log 'Driver pack was downloaded while Windows applied' }
    else { Save-NimbusFile -Uri $pack.url -Path $file -Sha256 $pack.sha256 -Sha1 $pack.sha1 | Out-Null }
    $inWinPE = [string]$pack.format -eq 'exe' -and [string]$pack.extractIn -eq 'windows' -and -not ($Context.Variables -and [string]$Context.Variables['NimbusDriversInWinPE'] -match '^(false|0|no)$')
    if ($inWinPE) {
        # Packs marked to unpack in Windows are unpacked here instead, no Defender scanning each file, and only the files this device's
        # hardware names go into Windows offline (Nick, 2026-10-15: 15 to 20 min in Windows, and adapters dropping mid-setup):
        # Lenovo's (Inno Setup) with the 64-bit innoextract; any other with its own extractor when that is a 64-bit program WinPE can
        # run (Dell's Update Packages are; Inno Setup's own is 32-bit). The unpacked pack stays for first boot, which only fills
        # devices that came up without a driver.
        $report = $Context.StepProgress
        if ($report) { & $report -Fraction 0.1 -CreepTo 0.5 -Detail 'Unpacking the drivers for this model' }
        $x = Join-Path $work 'x'
        $sw = [Diagnostics.Stopwatch]::StartNew()
        # Anything wrong here (unpacking, matching, DISM) falls back to the pack's own extractor in Windows, never stops the job.
        try {
        # Usually already unpacked while Windows downloaded (the prefetch, Start-NimbusPrefetch): then only matching and adding
        # are left here. Otherwise it is unpacked now.
        $early = $null
        if ($ready -and (Test-Path "$x.json")) { try { $early = Get-Content "$x.json" -Raw | ConvertFrom-Json } catch { } }
        if ($ready -and -not $early) {
            $why = $(if (Test-Path "$x.err") { (Get-Content "$x.err" -Raw).Trim() } else { 'it found no driver files' })
            & $Context.Log "The unpack while Windows was applied cannot be used ($why); unpacking now" 'WARN'
        }
        if ($early -and [string]$early.file -eq $file -and [int]$early.infs -gt 0) { $rec = $early; $how = "$($early.how) while Windows was applied"; $unpack = [double]$early.seconds }
        else { $rec = Expand-NimbusDriverPackWinPE -File $file -OutDir $x -ExtractArgs ([string]$pack.extractArgs) -TimeoutMinutes $timeout; $how = $rec.how; $unpack = $sw.Elapsed.TotalSeconds }
        $code = $rec.code
        $infs = @(Get-ChildItem $x -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
        if ($infs.Count) {
            $infIds = @{}; foreach ($f in $infs) { $infIds[$f] = Get-NimbusInfIds $f }
            $match = @(Select-NimbusMatchingInfs (Get-NimbusDeviceIds) $infIds)
            # NimbusDriversAll=true adds every file in the pack (as in Windows); the lab VMs use it, their hardware matching none.
            if ($Context.Variables -and [string]$Context.Variables['NimbusDriversAll'] -match '^(true|1|yes)$') { $match = $infs }
            # The files earlier jobs of this model and pack needed after Windows started (driverPack.learned, (29a)) go in with them.
            $learnedUse = Use-NimbusLearnedInfs $match $pack $x $Context; $match = @($learnedUse.infs)
            # NimbusDriversLate=true (Nick, 2026-10-23: yes, a bench test first): only what the device needs to start, reach the network
            # and take input goes in now; the rest installs at first boot while enrollment and the Intune check run.
            $late = @()
            if ($Context.Variables -and [string]$Context.Variables['NimbusDriversLate'] -match '^(true|1|yes)$') { $split = Split-NimbusDriversByClass $match; $match = $split.Early; $late = $split.Late }
            if ($report) { & $report -Fraction 0.55 -CreepTo 0.95 -Detail "Adding $($match.Count) drivers for this device to Windows" }
            $sw.Restart()
            $added = Add-NimbusDriversOffline (@($match) + @($bootInfs)) (Join-Path $work 'batch') $Context.Target.Windows
            $bootAdded = @($bootInfs).Count; $added -= $bootAdded
            $add = $sw.Elapsed.TotalSeconds
            $times = $script:NimbusDriverAddTimes
            # Each driver added for a device, for the job page (before the unpacked pack moves into Windows).
            $drvRows = Get-NimbusDriverReport -Infs (@($match) + @($bootInfs)) -InfIds $infIds -Context $Context -Root $x
            $drvRows = Add-NimbusData $drvRows $learnedUse.data
            $stage = Join-Path $Context.Target.Windows 'ProgramData\Nimbus\Drivers'
            New-Item -ItemType Directory -Force -Path $stage | Out-Null
            $lateRel = @($late | ForEach-Object { $_.Substring($x.TrimEnd('\').Length + 1) })
            Move-Item $x (Join-Path $stage 'expanded') -Force
            [IO.File]::WriteAllText((Join-Path $stage 'injected.json'), (@{ pack = [string]$pack.name; injected = $added; total = $infs.Count; late = $lateRel } | ConvertTo-Json -Compress))
            Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
            return @{ Message = ("Driver pack {0}: {1} of {2} driver files matched this device and were added before Windows starts (unpacked with {6} in {3:N0} s, added in {4:N0} s){5}{7}" -f $pack.name, $added, $infs.Count, $unpack, $add, $(if ($bootAdded) { "; plus $bootAdded from the boot image" } else { '' }), $how, $(if ($late.Count) { "; $($late.Count) more install at first boot while setup continues" } else { '' }))
                Data = (Add-NimbusData (Add-NimbusData @{ name = $pack.name; matched = $added; total = $infs.Count; unpackSeconds = [int]$unpack; addSeconds = [int]$add; bootDrivers = $bootAdded; offline = $true; unpackedWith = $how
                    copySeconds = $times.copySeconds; dismSeconds = $times.dismSeconds; late = $late.Count } $packVersion) $drvRows)
                Friendly = 'Added the drivers for this model'; GateDetail = $(if ($late.Count) { 'The rest install when Windows starts' } else { [string]$pack.name }); GateIcon = $(if ($late.Count) { 'wait' } else { 'ok' }) }
        }
        & $Context.Log "The pack could not be unpacked in WinPE ($how, exit $code); its own extractor runs in Windows instead" 'WARN'
        }
        catch {
            # Cancelled at the device: nothing is staged for Windows.
            if (Test-NimbusCancelRequested) { throw }
            & $Context.Log "Drivers in WinPE did not work ($($_.Exception.Message)); the pack's own extractor runs in Windows instead" 'WARN'
        }
        Remove-Item $x, (Join-Path $work 'batch') -Recurse -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path $file)) { throw "The driver pack file is gone after the WinPE attempt: $file" }
    }
    if ([string]$pack.extractIn -eq 'windows') {
        $bootAdded = & $bootAlone
        $stage = Join-Path $Context.Target.Windows 'ProgramData\Nimbus\Drivers'
        New-Item -ItemType Directory -Force -Path $stage | Out-Null
        Move-Item $file $stage -Force
        Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
        return @{ Message = "Driver pack $($pack.name) staged; its extractor runs in Windows"; Data = (Add-NimbusData @{ name = $pack.name; staged = $true } $packVersion)
            Friendly = 'Downloaded the drivers for this model'; GateDetail = 'Installs when Windows starts'; GateIcon = 'wait' }
    }
    # Packs that unpack in WinPE (Dell's, cab and zip packs): as with Lenovo's, only the files this device's hardware names go into
    # Windows (NimbusDriversAll=true: all of them), and first boot fills devices that came up without a driver.
    $expanded = Join-Path $work 'expanded'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Expand-NimbusDriverPack $pack $file $expanded $timeout $Context.Log | Out-Null
    $unpack = $sw.Elapsed.TotalSeconds
    $infs = @(Get-ChildItem $expanded -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
    $infIds = @{}; foreach ($f in $infs) { $infIds[$f] = Get-NimbusInfIds $f }
    $match = @(Select-NimbusMatchingInfs (Get-NimbusDeviceIds) $infIds)
    if ($Context.Variables -and [string]$Context.Variables['NimbusDriversAll'] -match '^(true|1|yes)$') { $match = $infs }
    $learnedUse = Use-NimbusLearnedInfs $match $pack $expanded $Context; $match = @($learnedUse.infs)
    $late = @()
    if ($Context.Variables -and [string]$Context.Variables['NimbusDriversLate'] -match '^(true|1|yes)$') { $split = Split-NimbusDriversByClass $match; $match = $split.Early; $late = $split.Late }
    $sw.Restart()
    try { $added = Add-NimbusDriversOffline (@($match) + @($bootInfs)) (Join-Path $work 'batch') $Context.Target.Windows }
    catch {
        # The failed event carries the drivers it was adding (the engine sends Context.FailData with it), DISM's code on each.
        $Context.FailData = Add-NimbusData (Add-NimbusData @{ name = $pack.name } $packVersion) (Get-NimbusDriverReport -Infs (@($match) + @($bootInfs)) -InfIds $infIds -Context $Context -Result 'failed' -Code ('0x{0:X8}' -f $_.Exception.HResult) -Root $expanded)
        throw
    }
    $bootAdded = @($bootInfs).Count; $added -= $bootAdded
    $add = $sw.Elapsed.TotalSeconds
    $times = $script:NimbusDriverAddTimes
    $drvRows = Get-NimbusDriverReport -Infs (@($match) + @($bootInfs)) -InfIds $infIds -Context $Context -Root $expanded
    $drvRows = Add-NimbusData $drvRows $learnedUse.data
    $stage = Join-Path $Context.Target.Windows 'ProgramData\Nimbus\Drivers'
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    $lateRel = @($late | ForEach-Object { $_.Substring($expanded.TrimEnd('\').Length + 1) })
    Move-Item $expanded (Join-Path $stage 'expanded') -Force
    [IO.File]::WriteAllText((Join-Path $stage 'injected.json'), (@{ pack = [string]$pack.name; injected = $added; total = $infs.Count; late = $lateRel } | ConvertTo-Json -Compress))
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
    return @{ Message = ("Driver pack {0}: {1} of {2} driver files matched this device and were added before Windows starts (unpacked in {3:N0} s, added in {4:N0} s){5}" -f $pack.name, $added, $infs.Count, $unpack, $add, $(if ($bootAdded) { "; plus $bootAdded from the boot image" } else { '' }))
        Data = (Add-NimbusData (Add-NimbusData @{ name = $pack.name; matched = $added; total = $infs.Count; unpackSeconds = [int]$unpack; addSeconds = [int]$add; bootDrivers = $bootAdded; offline = $true
            copySeconds = $times.copySeconds; dismSeconds = $times.dismSeconds; late = $late.Count } $packVersion) $drvRows)
        Friendly = 'Added the drivers for this model'; GateDetail = $(if ($late.Count) { 'The rest install when Windows starts' } else { [string]$pack.name }); GateIcon = $(if ($late.Count) { 'wait' } else { 'ok' }) }
}

function Invoke-StepProvisioningPackage($Step, $Context) {
    Assert-NimbusWinPE
    # The package link is a job secret: a short-lived URL to the Entra bulk enrollment package.
    $name = Get-NimbusParam $Step 'secret' 'provisioning-package'
    $sec = Get-NimbusJobSecret $Context $name
    $link = [string]$sec.value
    # Its SHA-256 comes with the plan step (params.sha256) or with the secret (sha256): the package is never taken unchecked.
    $sha = Get-NimbusParam $Step 'sha256' $null
    if (-not $sha -and $sec.sha256) { $sha = [string]$sec.sha256 }
    if (-not $sha) { throw 'Refusing the enrollment package: ServiceNow sent its link without a SHA-256 (the plan step params.sha256 or the secret sha256)' }
    # Staged, not added to the offline image: Windows took an offline package early in its setup, before the specialize pass named
    # the device, so IMG0001066 joined Entra as WIN-JJOMM98DPCL (laptop, 2026-10-11). First boot installs it under the device's own
    # name (Invoke-NimbusPendingEnrollment). params.offline = true keeps the old way.
    if ([bool](Get-NimbusParam $Step 'offline' $false)) {
        $file = Join-Path $Context.Target.Windows 'NimbusCache\enroll.ppkg'
        Save-NimbusFile -Uri $link -Path $file -Sha256 $sha | Out-Null
        Invoke-NimbusExe 'dism.exe' @("/Image:$($Context.Target.Windows)\", '/Add-ProvisioningPackage', "/PackagePath:$file") 'DISM Add-ProvisioningPackage' | Out-Null
        Remove-Item $file -Force
        return @{ Message = 'Provisioning package added to the offline image'; Data = @{ staged = $false } }
    }
    $dir = Join-Path $Context.Target.Windows 'ProgramData\Nimbus\enroll'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Save-NimbusFile -Uri $link -Path (Join-Path $dir 'enroll.ppkg') -Sha256 $sha | Out-Null
    [IO.File]::WriteAllText((Join-Path $dir 'pending.json'), (@{ step = [string]$Step.id; attempts = 0 } | ConvertTo-Json -Compress))
    # The ready check row waits: nothing is joined yet (IMG0001497's screen ticked "Joined to Microsoft Entra" here, before first boot).
    return @{ Message = "Enrollment package checked and staged; Windows applies it at first boot as $($Context.Plan.device.name)"; Data = @{ staged = $true }
        Friendly = 'Prepared the Microsoft Entra enrollment'; GateIcon = 'wait'; GateDetail = 'Joins at first boot, checked before sign-in' }
}

function Invoke-NimbusPendingEnrollment {
    <#
        First boot: the enrollment package staged in WinPE goes in now, with the device named and on the network
        (Install-ProvisioningPackage, quiet), so it joins Microsoft Entra and enrolls in Intune under its Nimbus name. Up to 3 tries
        across restarts, the network repaired between them. Its events carry the enrollment step's id. The ready check then confirms
        the join and the enrollment.
        Each try waits for the network first, up to NimbusJoinNetworkMinutes (10): (83e) case 7, the cable pulled as first boot began,
        made all 3 tries fail within a minute. The package used to be deleted then (and once applied), so a device that missed its
        join could never get it: the ready check waited for nothing and IT's Retry had nothing to apply. It now stays on the disk
        (pending.json says applied or given up) until the ready check confirms the join or the job ends (Remove-NimbusEnrollmentPackage),
        and the ready check applies it again (-Again: 3 new tries) when the device still shows no join, so the ready check's own
        retries and IT's Retry join the device. Returns $true, $false, or $null (none staged, or applied or given up before and not -Again).
    #>
    param($Context, [string] $Root = (Join-Path $env:ProgramData 'Nimbus\enroll'), [int] $RetrySeconds = 30, [switch] $Again,
        [double] $NetworkMinutes = -1, [scriptblock] $Reachable = { param($b) Test-NimbusServiceReachable $b }, [int] $PollSeconds = 5)
    $pkg = Join-Path $Root 'enroll.ppkg'; $meta = Join-Path $Root 'pending.json'
    if (-not (Test-Path $pkg)) { return $null }
    $info = Get-NimbusEnrollmentPending -Root $Root
    if (-not $Again -and ($info.applied -or $info.gaveUp)) { return $null }
    if ($Again) { $info.attempts = 0; $info.gaveUp = $false; $info.applied = $false }
    if ($NetworkMinutes -lt 0) {
        $NetworkMinutes = 10
        try { $v = $Context.Variables['NimbusJoinNetworkMinutes']; if ($null -ne $v -and [string]$v -ne '' -and $null -ne ([string]$v -as [double])) { $NetworkMinutes = [math]::Max(0, [double][string]$v) } } catch { }
    }
    $save = { $o = [ordered]@{ step = $info.step; attempts = $info.attempts; applied = $info.applied; gaveUp = $info.gaveUp; appliedAt = $info.appliedAt }; try { [IO.File]::WriteAllText($meta, ($o | ConvertTo-Json -Compress)) } catch { } }
    for ($try = $info.attempts + 1; $try -le 3; $try++) {
        # No network (no answer from ServiceNow): the join cannot work, so it waits for the network instead of spending its tries.
        if ($NetworkMinutes -gt 0 -and $Context.ApiBase -and -not (& $Reachable ([string]$Context.ApiBase))) {
            $netFrom = Get-Date; $netUntil = $netFrom.AddMinutes($NetworkMinutes); $healAt = $netFrom.AddSeconds(60); $back = $false
            & $Context.Event 'firstboot' $info.step 'info' $null "No network for the Microsoft Entra join yet; waiting up to $NetworkMinutes minutes for it before try $try" @{ waitingForNetwork = $true; attempt = $try }
            if ($Context.Splash) { try { & $Context.Splash @{ detail = 'Waiting for the network to join Microsoft Entra. Check the cable or the dock; setup carries on by itself once the network is back.' } } catch { } }
            while ((Get-Date) -lt $netUntil) {
                Start-Sleep -Seconds $PollSeconds
                if (& $Reachable ([string]$Context.ApiBase)) { $back = $true; break }
                if ((Get-Date) -ge $healAt) { [void](Repair-NimbusNetwork); $healAt = (Get-Date).AddSeconds(60) }
            }
            $waited = [int][math]::Round(((Get-Date) - $netFrom).TotalSeconds)
            & $Context.Event 'firstboot' $info.step 'info' $null $(if ($back) { "The network is back after $waited s; joining Microsoft Entra now" } else { "Still no network after $NetworkMinutes minutes; trying the join anyway" }) @{ waitingForNetwork = $false; networkBack = $back; waitedSeconds = $waited }
            if ($back) { [void](Repair-NimbusNetwork) }
        }
        $info.attempts = $try
        & $save
        # On a domain-joined (hybrid) device the package enrolls in Intune and joins Entra too (Nick, 2026-10-29: no Entra Connect for
        # this, the package does both), but the Entra side can show only after Ready (IMG0001137, a real hybrid device: not Entra
        # joined at Ready), so the ready check confirms the Intune enrollment and the ready watch records the Entra join.
        $inDomain = [bool](Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).PartOfDomain
        & $Context.Event 'firstboot' $info.step 'started' $null "$(if ($inDomain) { 'Enrolling in Intune' } else { 'Joining Microsoft Entra and Intune' }) as $env:COMPUTERNAME (the enrollment package)$(if ($try -gt 1) { ", try $try" })" @{}
        try {
            Install-ProvisioningPackage -PackagePath $pkg -ForceInstall -QuietInstall -LogsDirectoryPath (Join-Path $Root 'logs') -ErrorAction Stop | Out-Null
            # Kept until the ready check sees the join (an apply with no network can return without joining).
            $info.applied = $true; $info.appliedAt = (Get-Date).ToUniversalTime().ToString('o'); & $save
            # Ask Intune for its first check-in now, not when the ready check gets there (real Dells waited 4 to 5 min in that
            # check, 2026-10-12): it runs while the other first-boot steps do.
            try { [void](Start-NimbusIntuneSync) } catch { }
            & $Context.Event 'firstboot' $info.step 'succeeded' $null "Enrollment package applied in Windows as $env:COMPUTERNAME; the ready check confirms $(if ($inDomain) { 'the Intune enrollment (the Entra join is recorded after Ready)' } else { 'the Entra join and the Intune enrollment' })" @{ computerName = $env:COMPUTERNAME }
            return $true
        }
        catch {
            $why = $_.Exception.Message
            & $Context.Event 'firstboot' $info.step 'info' $null "The enrollment package did not apply (try $try of 3): $why" @{ error = $why; attempt = $try }
            if ($try -lt 3) { Start-Sleep -Seconds $RetrySeconds; [void](Repair-NimbusNetwork) }
        }
    }
    # Given up for now, but kept: the ready check applies it again (3 new tries) while the device shows no join, and so does IT's Retry.
    $info.gaveUp = $true; & $save
    return $false
}

function Get-NimbusEnrollmentPending {
    # The staged enrollment package's state (pending.json): its step, the tries so far, applied (and when), given up, and whether it is still on the disk.
    param([string] $Root = (Join-Path $env:ProgramData 'Nimbus\enroll'))
    $info = @{ step = 'provisioning-package'; attempts = 0; applied = $false; gaveUp = $false; appliedAt = $null; staged = (Test-Path (Join-Path $Root 'enroll.ppkg')) }
    try {
        $j = [IO.File]::ReadAllText((Join-Path $Root 'pending.json')) | ConvertFrom-Json
        if ($j.step) { $info.step = [string]$j.step }
        $info.attempts = [int]$j.attempts; $info.applied = [bool]$j.applied; $info.gaveUp = [bool]$j.gaveUp
        if ($j.appliedAt) { $info.appliedAt = [string]$j.appliedAt }
    }
    catch { }
    return $info
}

function Remove-NimbusEnrollmentPackage {
    # The staged enrollment package holds the tenant's bulk enrollment token: off the disk once the join is confirmed or the job ends.
    # Its install logs stay for the log upload. Returns whether a package was there.
    param([string] $Root = (Join-Path $env:ProgramData 'Nimbus\enroll'))
    $had = Test-Path (Join-Path $Root 'enroll.ppkg')
    Remove-Item (Join-Path $Root 'enroll.ppkg'), (Join-Path $Root 'pending.json') -Force -ErrorAction SilentlyContinue
    return $had
}

function Invoke-StepOfflineDomainJoin($Step, $Context) {
    Assert-NimbusWinPE
    # Hybrid jobs: the join file Nimbus Server made for this device's name (a job secret, released once). It goes into
    # the unattend (Invoke-StepUnattend, which must come after this step), so Windows joins the domain during its own
    # setup: djoin is not in WinPE. First boot removes it from the disk again (Clear-NimbusUnattendSecrets).
    $name = Get-NimbusParam $Step 'secret' 'odj'
    $blob = [string](Get-NimbusDomainJoinSecret $Context $name ([int](Get-NimbusParam $Step 'waitMinutes' 5))).value -replace '\s', ''
    if (-not $blob -or $blob -notmatch '^[A-Za-z0-9+/]+=*$') { throw 'ServiceNow gave no valid domain join file for this device' }
    $domain = [string](Get-NimbusParam $Step 'domain' '')
    # params.joinAt: first-boot (the default since 0.13.60) or setup. First boot joins after the local administrator is set, as SCCM
    # does (Nick, 2026-10-26: "it should be SET before it joins the domain"): once in the domain, the domain's password rules apply to
    # local accounts too, and refused the LocalAdmin password from Settings (IMG0001133). The file waits in ProgramData\Nimbus (SYSTEM
    # and Administrators only) for Invoke-NimbusPendingJoin; setup puts it in the unattend, and Windows joins in its own setup.
    if ([string](Get-NimbusParam $Step 'joinAt' 'first-boot') -eq 'setup') {
        $Context.OfflineJoin = $blob
        return @{ Message = "Domain join file received$(if ($domain) { " for $domain" }); Windows joins the domain during its setup"; Data = @{ domain = $domain; joinAt = 'setup' }
            Friendly = 'Prepared the domain join'; GateIcon = 'wait'; GateDetail = 'Checked when Windows is up' }
    }
    if (-not $Context.Target) { throw 'offline-domain-join runs after the partition and Windows steps' }
    $dir = Join-Path $Context.Target.Windows 'ProgramData\Nimbus'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    [IO.File]::WriteAllText((Join-Path $dir 'odj.pending'), $blob)
    $Context.OfflineJoinDeferred = $true
    return @{ Message = "Domain join file received$(if ($domain) { " for $domain" }); Windows joins the domain at first boot, after the local administrator is set"; Data = @{ domain = $domain; joinAt = 'first-boot' }
        Friendly = 'Prepared the domain join'; GateIcon = 'wait'; GateDetail = 'Joins once the local administrator is set' }
}

function Invoke-NimbusPendingJoin {
    <# First boot of a hybrid job (joinAt first-boot): the domain join file from the boot image goes into this Windows now
       (djoin /requestODJ /localos, offline: no domain controller needed) and takes effect at the next restart. Runs once the local
       administrator is set, or at once when the plan sets none. Returns $true when it joined (restart now), $false when nothing waits;
       throws with Windows' reason when the join fails (the file stays for Retry). #>
    param($Context, [string] $Root = (Join-Path $env:ProgramData 'Nimbus'))
    $file = Join-Path $Root 'odj.pending'
    if (-not (Test-Path -LiteralPath $file)) { return $false }
    if ((Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).PartOfDomain) { Remove-Item -LiteralPath $file -Force; return $false }
    # djoin reads the file its own /savefile writes: the base64 text in UTF-16 (IMG0001135: the plain text gave exit 87, "The
    # parameter is incorrect"). The forms it has been seen to take are tried in turn, each from a temporary file beside this one.
    $blob = ([IO.File]::ReadAllText($file)).Trim([char]0, ' ', "`r", "`n", [char]0xFEFF)
    $forms = [ordered]@{
        'UTF-16 with an ending null' = [Text.Encoding]::Unicode.GetBytes($blob + [char]0)
        'UTF-16' = [Text.Encoding]::Unicode.GetBytes($blob)
        'UTF-16 with a byte order mark' = [byte[]](@(0xFF, 0xFE) + [Text.Encoding]::Unicode.GetBytes($blob))
    }
    $tmp = Join-Path $Root 'odj.load'
    $tried = @()
    try {
        foreach ($form in $forms.Keys) {
            [IO.File]::WriteAllBytes($tmp, $forms[$form])
            $out = @(& (Join-Path $env:SystemRoot 'System32\djoin.exe') /requestODJ /loadfile $tmp /windowspath $env:SystemRoot /localos 2>&1 | ForEach-Object { "$_" })
            $code = $LASTEXITCODE
            if ($code -eq 0) {
                Remove-Item -LiteralPath $file -Force
                if ($Context.Log) { & $Context.Log "Domain join file applied (djoin /localos, $form); the join takes effect at the restart" }
                return $true
            }
            $tried += "$form`: exit $code, $(($out | Where-Object { $_.Trim() } | Select-Object -Last 1) -join ' ')"
            # Only a file djoin could not read is worth another form; any other refusal is the answer.
            if ($code -ne 87) { break }
        }
    }
    finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    throw "Windows did not take the domain join file (djoin): $($tried -join '; ')"
}

function Invoke-StepUnattend($Step, $Context) {
    Assert-NimbusWinPE
    $name = $Context.Plan.device.name
    $lang = Get-NimbusParam $Step 'language' 'en-US'
    # A hybrid job whose join file is gone (the device restarted in the boot image after the join step: the secret is
    # released once) must not quietly come up off the domain.
    $joinDone = @($Context.Plan.steps | Where-Object { $_.type -eq 'offline-domain-join' -and -not $_.disabled -and @($Context.DoneSteps) -contains $_.id }).Count
    if ($joinDone -and -not ($Context.OfflineJoin -or $Context.OfflineJoinDeferred -or (Test-Path (Join-Path $Context.Target.Windows 'ProgramData\Nimbus\odj.pending')))) { throw 'The domain join file was lost when the device restarted; start the job again for a new one' }
    $tz = Select-NimbusTimeZone -Plan $Context.Plan -Variables $Context.Variables -StepZone (Get-NimbusParam $Step 'timeZone' $null)
    if ($tz.Note) { & $Context.Log "Time zone: $($tz.Note)" }
    $xml = New-NimbusUnattend -ComputerName $name -Language $lang `
        -InputLocale (Get-NimbusParam $Step 'inputLocale' '0409:00000409') -TimeZone $tz.Zone `
        -SkipOobe ([bool](Get-NimbusParam $Step 'skipOobe' $true)) -OfflineJoinBlob ([string]$Context.OfflineJoin) `
        -SetupBeaconCommand $(if ([bool](Get-NimbusParam $Step 'setupBeacon' $true)) { Get-NimbusSetupBeaconCommand $Context.EngineVersion })
    $panther = Join-Path $Context.Target.Windows 'Windows\Panther'
    New-Item -ItemType Directory -Force -Path $panther | Out-Null
    Set-Content -Path (Join-Path $panther 'unattend.xml') -Value $xml -Encoding UTF8
    return @{ Message = "Named this device $name (language $lang, time zone $($tz.Zone), $($tz.From))"; Data = @{ name = $name; timeZone = $tz.Zone; timeZoneFrom = $tz.From }; Friendly = "Named this device $name" }
}

function Select-NimbusTimeZone {
    <# The device's time zone (Nick, 2026-11-06: Entra images have no domain controller to set it, and every one came up in Central).
       In order: the job's site (plan device.timeZone, a Windows time zone ID ServiceNow takes from the site the device is imaged for),
       the sequence variable OSDTimeZone, the step's params.timeZone, then Central. A name Windows does not know is passed over and
       said. Returns @{ Zone; From; Note }. #>
    param($Plan, $Variables, [string] $StepZone)
    $site = if ($Plan -and $Plan.device) { [string]$Plan.device.site } else { '' }
    $tries = @(
        @{ zone = $(if ($Plan -and $Plan.device) { [string]$Plan.device.timeZone } else { '' }); from = "from the site$(if ($site) { " $site" })" },
        @{ zone = $(if ($Variables) { [string]$Variables['OSDTimeZone'] } else { '' }); from = 'from OSDTimeZone' },
        @{ zone = $StepZone; from = 'from the step' })
    $notes = @()
    foreach ($t in $tries) {
        if (-not $t.zone) { continue }
        if ($t.zone -in $script:NimbusTimeZoneIds) { return @{ Zone = $t.zone; From = $t.from; Note = ($notes -join '; ') } }
        $notes += "'$($t.zone)' ($($t.from)) is not a Windows time zone, passed over"
    }
    return @{ Zone = 'Central Standard Time'; From = 'the default'; Note = ($notes -join '; ') }
}

function Invoke-StepStageFirstBoot($Step, $Context) {
    Assert-NimbusWinPE
    $w = $Context.Target.Windows
    $root = Join-Path $w 'ProgramData\Nimbus'
    $engineDir = Join-Path $root "Engine\$($Context.EngineVersion)"
    New-Item -ItemType Directory -Force -Path $engineDir, (Join-Path $root 'Logs') | Out-Null
    Copy-Item (Join-Path $Context.EngineDir '*') $engineDir -Recurse -Force
    # Lab builds trust the lab certificate; first boot needs it too.
    $trust = $null
    if ($Context.TrustCertFile) { Copy-Item $Context.TrustCertFile $root -Force; $trust = Split-Path $Context.TrustCertFile -Leaf }
    # First boot numbers its events from well above anything WinPE can still send after this step.
    # Stage stays 'winpe' until everything below is on the disk (the end of this step): a power cut
    # in between runs the boot image phase again rather than starting a half-staged Windows.
    $job = [ordered]@{ stage = 'winpe'; apiBase = $Context.ApiBase; jobId = $Context.Plan.jobId; jobToken = $Context.JobToken
        seq = [int](& $Context.CurrentSeq) + 1000; trustCert = $trust; plan = $Context.Plan; variables = $Context.Variables
        # Start screens 0.9.20: how many times this job imaged the device again after Windows' own setup broke (Test-NimbusWindowsSetupBroken).
        reimaged = [int]$Context.Reimaged }
    $job | ConvertTo-Json -Depth 20 | Set-Content (Join-Path $root 'job.json') -Encoding UTF8
    # Events the service could not take yet go along to first boot, and so does any later one.
    if ($Context.SetOutboxFile) { & $Context.SetOutboxFile (Join-Path $root 'outbox.json') }
    # The job token is a credential: SYSTEM and Administrators only.
    Invoke-NimbusExe 'icacls.exe' @($root, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F') 'icacls' | Out-Null
    $scripts = Join-Path $w 'Windows\Setup\Scripts'
    New-Item -ItemType Directory -Force -Path $scripts | Out-Null
    Set-Content -Path (Join-Path $scripts 'SetupComplete.cmd') -Value (New-NimbusSetupComplete -EngineVersion $Context.EngineVersion) -Encoding ASCII
    # The splash goes along: the viewer from the boot image, its session shell and the current
    # state, in a folder the splash session's account can read (not the job folder above). The
    # state says what the device will show after the restart, before first boot has started.
    # The staged state is what the splash in Windows shows until first boot takes over: Windows'
    # own setup is done by then. Elapsed time travels as a count, not a time: Windows reads the
    # hardware clock in a different time zone than the boot image.
    if ($Context.Splash -and $Context.SplashState) {
        $now = & $Context.SplashState
        $elapsed = $null
        if ($now.started) { $elapsed = [int][math]::Max(0, ((Get-Date).ToUniversalTime() - ([datetime]$now.started).ToUniversalTime()).TotalSeconds) }
        & $Context.Splash @{ subtitle = 'Setting up Windows'; title = 'Getting Windows ready to start'; detail = 'Copying the setup files into Windows' }
        $staged = @{}
        foreach ($k in $now.Keys) { $staged[$k] = $now[$k] }
        $staged.title = 'Setting up Windows'; $staged.detail = 'Windows is installed. Finishing the setup.'
        $staged.notice = 'Leave this device on and plugged in. Sign-in opens when every check passes.'
        $staged.phase = 3; $staged.started = $null; $staged.elapsedSeconds = $elapsed
        # From where the boot image phase ends, moving gently while Windows starts the first boot
        # task (over a minute on a slow device), so the ring is never frozen.
        $staged.creep = $null
        if ($null -ne $Context.WinPEEndPercent) {
            $staged.percent = $Context.WinPEEndPercent
            $staged.creep = @{ key = 'windows-start'; to = [math]::Min(99.0, $Context.WinPEEndPercent + 3.0); seconds = 120 }
        }
    }
    $splash = Join-Path $w 'ProgramData\NimbusSplash'
    New-Item -ItemType Directory -Force -Path (Join-Path $splash 'Viewer') | Out-Null
    if ($Context.SplashDir -and (Test-Path $Context.SplashDir)) { Copy-Item (Join-Path $Context.SplashDir '*') (Join-Path $splash 'Viewer') -Force }
    if ($staged) { $staged | ConvertTo-Json -Depth 8 | Set-Content -Path (Join-Path $splash 'splash.json') -Encoding UTF8 }
    elseif ($Context.SplashFile -and (Test-Path $Context.SplashFile)) { Copy-Item $Context.SplashFile (Join-Path $splash 'splash.json') -Force }
    Set-Content -Path (Join-Path $splash 'Start-NimbusSplash.vbs') -Value (New-NimbusSplashShell) -Encoding ASCII
    # Its PowerShell twin, for a Windows without VBScript: first boot picks one (Get-NimbusSplashShellCommand).
    Set-Content -Path (Join-Path $splash 'Start-NimbusSplash.ps1') -Value (New-NimbusSplashShellScript) -Encoding ASCII
    # Everything is written: flush it to the disk, and only then mark the job staged for first boot
    # (written through and flushed too). From here a boot image that starts again sends the
    # device to Windows; before here it runs the boot image phase again.
    Sync-NimbusVolumes $Context
    $job.stage = 'firstboot'
    # When Windows was handed the disk: a boot image that starts again later reads what Windows did since (Get-NimbusWindowsTrace).
    $job.stagedAt = (Get-Date).ToUniversalTime().ToString('o')
    $bytes = [Text.Encoding]::UTF8.GetBytes(($job | ConvertTo-Json -Depth 20))
    $fs = New-Object IO.FileStream ((Join-Path $root 'job.json'), [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::WriteThrough)
    try { $fs.Write($bytes, 0, $bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() }
    Sync-NimbusVolumes $Context
    return @{ Message = 'First boot staged with the splash session'; Data = @{} }
}

function Sync-NimbusVolumes($Context) {
    # The boot image caches writes: push the new Windows and its boot files to the disk now, so a
    # power cut cannot leave a staged Windows half written.
    foreach ($v in @($Context.Target.Windows, $Context.Target.System)) {
        if (-not $v) { continue }
        try { Write-VolumeCache -DriveLetter $v.TrimEnd(':') -ErrorAction Stop }
        catch { & $Context.Log "Could not flush ${v}: $($_.Exception.Message)" 'WARN' }
    }
}

#region BIOS (Lenovo BIOS WMI, Dell Command | Configure); every choice comes from the task sequence
function Get-NimbusBiosVendor([string] $Manufacturer) {
    if ($Manufacturer -match 'LENOVO') { return 'lenovo' }
    if ($Manufacturer -match 'Dell') { return 'dell' }
    return $null
}

function New-NimbusLenovoBiosPlan {
    <#
        Lenovo BIOS WMI calls (root\wmi), in order: load defaults, each setting, save. With the
        supervisor password every call carries ",<password>,ascii,us". Returns the calls with a
        Display text that never holds the password. Lenovo cannot set a first supervisor password
        over WMI: the password here is the one the device already has.
    #>
    param([hashtable] $Settings = @{}, [bool] $LoadDefaults, [string] $Password)
    foreach ($text in @($Settings.Keys) + @($Settings.Values) + @($Password)) {
        if ([string]$text -match ',') { throw "Lenovo BIOS values cannot contain a comma: $(if ($text -eq $Password) { 'the password' } else { $text })" }
    }
    $auth = if ($Password) { ",$Password,ascii,us" } else { '' }
    $mask = if ($Password) { ',***,ascii,us' } else { '' }
    $calls = @()
    if ($LoadDefaults) {
        $calls += @{ Class = 'Lenovo_LoadDefaultSettings'; Method = 'LoadDefaultSettings'; Argument = $auth.TrimStart(','); Display = "LoadDefaultSettings($($mask.TrimStart(',')))" }
    }
    foreach ($name in @($Settings.Keys | Sort-Object)) {
        $calls += @{ Class = 'Lenovo_SetBiosSetting'; Method = 'SetBiosSetting'; Argument = "$name,$($Settings[$name])$auth"; Display = "SetBiosSetting($name,$($Settings[$name])$mask)" }
    }
    $calls += @{ Class = 'Lenovo_SaveBiosSettings'; Method = 'SaveBiosSettings'; Argument = $auth.TrimStart(','); Display = "SaveBiosSettings($($mask.TrimStart(',')))" }
    return , $calls
}

function ConvertFrom-NimbusLenovoBiosLine([string] $Line) {
    # One Lenovo_BiosSetting CurrentSetting line: "Name,Value", "Name,Value;[Optional:A,B]" or with "[Status:ShowOnly]" (the BIOS shows
    # it but takes no change). Returns @{ name; value; options; readOnly }, or $null for an empty line.
    if (-not $Line -or $Line -notmatch ',') { return $null }
    $name, $rest = $Line -split ',', 2
    $value, $tail = $rest -split ';', 2
    $options = @()
    if ($tail -match '\[Optional:([^\]]*)\]') { $options = @($Matches[1] -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ }) }
    return @{ name = $name.Trim(); value = $value.Trim(); options = $options; readOnly = [bool]($tail -match '\[Status:\s*ShowOnly\s*\]') }
}

function Get-NimbusLenovoBiosKey([string] $Text) {
    # Names and values compare without case, spaces, dashes or underscores ("Secure Boot" is SecureBoot on a ThinkCentre).
    return ([string]$Text -replace '[\s_-]', '').ToLowerInvariant()
}

function Resolve-NimbusLenovoBiosValue([string] $Wanted, [string[]] $Options = @(), [string] $Current) {
    <# The model's own spelling of a wanted value (IMG0001275: a ThinkCentre takes Enabled where a ThinkPad takes Enable, and answers
       'Invalid Parameter' to the other). Exact first, then Enable and Enabled, Disable and Disabled. With the model's list of values:
       a value from it, or $null when it offers none of them. Without a list: the current value when it is the same one spelled the
       model's way, else the wanted value as the task sequence wrote it. #>
    $w = Get-NimbusLenovoBiosKey $Wanted
    $forms = @($w)
    if ($w -match 'e$') { $forms += "${w}d" }
    if ($w -match 'ed$') { $forms += $w.Substring(0, $w.Length - 1) }
    $pool = @($Options | Where-Object { $_ })
    if (-not $pool.Count) { $pool = @($Current | Where-Object { $_ }) }
    foreach ($f in $forms) {
        $hit = @($pool | Where-Object { (Get-NimbusLenovoBiosKey $_) -eq $f }) | Select-Object -First 1
        if ($hit) { return [string]$hit }
    }
    if (@($Options | Where-Object { $_ }).Count) { return $null }
    return $Wanted
}

function Select-NimbusLenovoBiosChanges {
    <#
        Which wanted Lenovo settings this model needs written. Current is Lenovo_BiosSetting's CurrentSetting lines. One task sequence
        serves many models, as Think BIOS Config does under SCCM, and a ThinkCentre has another list than a ThinkPad (IMG0001275), so:
        a setting the model does not have is left out (Missing); the wanted value is written the model's way (Enable or Enabled), from
        the values the model lists (-GetChoices, Lenovo_GetBiosSelections, else the line's [Optional:...]); a value the model does not
        offer is left out (NotOffered, "Name (wanted X; this model offers A, B)"); a setting the BIOS only shows is left out (ReadOnly);
        one already at the wanted value is left alone (Same), unless the defaults are loaded first (they may change it). Names compare
        without case or spaces, and Change uses the model's own name.
    #>
    param([hashtable] $Wanted = @{}, [string[]] $Current = @(), [bool] $LoadDefaults, [scriptblock] $GetChoices)
    $have = @{}
    foreach ($line in $Current) {
        $s = ConvertFrom-NimbusLenovoBiosLine $line
        if ($s -and -not $have.ContainsKey((Get-NimbusLenovoBiosKey $s.name))) { $have[(Get-NimbusLenovoBiosKey $s.name)] = $s }
    }
    $change = @{}; $missing = @(); $same = @(); $notOffered = @(); $readOnly = @()
    foreach ($name in @($Wanted.Keys | Sort-Object)) {
        $s = $have[(Get-NimbusLenovoBiosKey $name)]
        if (-not $s) { $missing += $name; continue }
        $options = @()
        if ($GetChoices) { try { $options = @(& $GetChoices $s.name | Where-Object { $_ }) } catch { } }
        if (-not $options.Count) { $options = @($s.options) }
        $value = Resolve-NimbusLenovoBiosValue -Wanted ([string]$Wanted[$name]) -Options $options -Current $s.value
        if ($null -eq $value) { $notOffered += "$name (wanted $($Wanted[$name]); this model offers $($options -join ', '))"; continue }
        if ((Get-NimbusLenovoBiosKey $value) -eq (Get-NimbusLenovoBiosKey $s.value) -and -not $LoadDefaults) { $same += $name; continue }
        if ($s.readOnly) { $readOnly += $name; continue }
        $change[$s.name] = $value
    }
    return @{ Change = $change; Missing = $missing; Same = $same; NotOffered = $notOffered; ReadOnly = $readOnly }
}

function Get-NimbusLenovoBiosChoices([string] $Name) {
    # The values this model's BIOS lists for one setting (Lenovo_GetBiosSelections, comma separated), or none on a model without it.
    if (-not $script:LenovoSelections) { $script:LenovoSelections = Get-WmiObject -Namespace 'root\wmi' -Class 'Lenovo_GetBiosSelections' -ErrorAction Stop | Select-Object -First 1 }
    $r = $script:LenovoSelections.GetBiosSelections($Name)
    return @(([string]$r.Selections) -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
}

function New-NimbusDellBiosPlan {
    <#
        Dell Command | Configure (cctk) runs, in order: the setup password (set, or change from the
        current one), load defaults (on its own: cctk refuses it with other options), then all
        settings in one run. Every run after the password carries --ValSetupPwd. Returns argument
        lists with a Display text that never holds a password.
        PasswordState: 'none' (no setup password yet), 'current' (the device has CurrentPassword).
    #>
    param([hashtable] $Settings = @{}, [bool] $LoadDefaults, [string] $DefaultsOption = '--sysdefaults=reset',
          [string] $Password, [string] $CurrentPassword, [ValidateSet('none', 'current')] [string] $PasswordState = 'current')
    $runs = @()
    $valid = $null
    if ($Password) {
        if ($PasswordState -eq 'none' -or -not $CurrentPassword) {
            $runs += @{ Args = @("--SetupPwd=$Password"); Display = 'cctk --SetupPwd=***' }
        }
        elseif ($CurrentPassword -ne $Password) {
            $runs += @{ Args = @("--SetupPwd=$Password", "--ValSetupPwd=$CurrentPassword"); Display = 'cctk --SetupPwd=*** --ValSetupPwd=***' }
        }
        $valid = $Password
    }
    elseif ($CurrentPassword -and $PasswordState -eq 'current') { $valid = $CurrentPassword }
    $tail = if ($valid) { @("--ValSetupPwd=$valid") } else { @() }
    $tailText = if ($valid) { ' --ValSetupPwd=***' } else { '' }
    if ($LoadDefaults) { $runs += @{ Args = @($DefaultsOption) + $tail; Display = "cctk $DefaultsOption$tailText" } }
    $names = @($Settings.Keys | Sort-Object)
    if ($names.Count) {
        $set = @($names | ForEach-Object { "--$_=$($Settings[$_])" })
        $runs += @{ Args = $set + $tail; Display = "cctk $($set -join ' ')$tailText"; Names = $names; Tail = $tail; TailText = $tailText }
    }
    return , $runs
}

#region Cancel at the device (boot image)
function Get-NimbusDeviceCancelMessage([bool] $Wiped, [string] $By = 'device') {
    # The cancelled event's message (ServiceNow's timeline): who cancelled, and what the cancel left behind.
    $who = $(if ($By -eq 'servicenow') { 'Cancelled in ServiceNow' } else { 'Cancelled at the device' })
    if ($Wiped) { return "${who}: Windows was already erased, so start the device again from Nimbus" }
    return "${who}: before the wipe, nothing changed"
}
# Who the cancel file speaks for: the person at the device (Esc, B), or ServiceNow (the cancel watch's control check).
$script:NimbusCancelBy = 'device'

function Test-NimbusDeviceCancel([string] $SplashFile) {
    <# Whether the person at the device cancelled the job on the boot screen (Nick, 2026-11-12: "how do i cancel an image if i selected
       wrong? ... I powered it off"): Esc and a confirm there leave <splash state file>.cancel, the file the bootstrap's countdown reads
       too. Removed when found, so one cancel is heard once. #>
    if (-not $SplashFile) { return $false }
    $f = "$SplashFile.cancel"
    if (-not [IO.File]::Exists($f)) { return $false }
    # B on the undo box before the wipe writes { "undo": true } (0.14.28, HANDOFF (58h)): Stop-NimbusDeviceCancel then goes back to the
    # menu instead of restarting. Esc and its confirm write nothing in it.
    # { "servicenow": true }: the job was cancelled in ServiceNow (Start-NimbusCancelWatch's control check), never an undo.
    $script:NimbusCancelUndo = $false; $script:NimbusCancelBy = 'device'
    try {
        $text = [IO.File]::ReadAllText($f)
        if ($text -match '"servicenow"\s*:\s*true') { $script:NimbusCancelBy = 'servicenow' }
        elseif ($text -match '"undo"\s*:\s*true') { $script:NimbusCancelUndo = $true }
    } catch { }
    try { [IO.File]::Delete($f) } catch { }
    return $true
}
$script:NimbusCancelUndo = $false

# The cancel file this engine run watches (Start-NimbusCancelWatch: the boot image phase only; first boot never sets it).
$script:NimbusCancelFile = $null
function Test-NimbusCancelRequested {
    # Whether the person at the device has cancelled: the boot screen's cancel file is there. It stays until the engine acts on it
    # (Test-NimbusDeviceCancel), so every long wait can end at once and the engine still takes the cancel.
    return [bool]($script:NimbusCancelFile -and [IO.File]::Exists($script:NimbusCancelFile))
}
function New-NimbusCancelError { $ex = New-Object Exception 'Cancelled at the device'; $ex.Data['NimbusCancelled'] = $true; return $ex }
function Assert-NimbusNotCancelled { if (Test-NimbusCancelRequested) { throw (New-NimbusCancelError) } }
function Wait-NimbusSeconds([double] $Seconds) {
    # A pause in slices of a second, ended by a cancel at the device (Assert-NimbusNotCancelled).
    $until = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $until) { Assert-NimbusNotCancelled; Start-Sleep -Milliseconds ([int][math]::Max(1, [math]::Min(1000, ($until - (Get-Date)).TotalMilliseconds))) }
    Assert-NimbusNotCancelled
}

# What the cancel watch stops (the long work of the boot image's steps): downloads, DISM, unpacking, and the maker's own extractors
# (they run from a NimbusDrivers folder), each with its children. Never BIOS tools, diskpart, bcdboot or the splash viewer.
$script:NimbusCancelKill = @('curl.exe', 'dism.exe', 'dismhost.exe', 'innoextract.exe', 'expand.exe', 'extrac32.exe', '7z.exe', '7za.exe', 'tar.exe', 'msiexec.exe')
$script:NimbusCancelWatchScript = {
    param([string] $File, [int] $Root, [double] $Poll, $State, [string[]] $Kill, [string] $Folder, [string] $ControlUri, [string] $Token, [double] $ControlSeconds)
    $rootStart = $null
    try { $rootStart = (Get-Process -Id $Root -ErrorAction Stop).StartTime } catch { }
    $nextControl = (Get-Date).AddSeconds($ControlSeconds)
    while (-not $State.Stop) {
        Start-Sleep -Milliseconds ([int]($Poll * 1000))
        if (-not [IO.File]::Exists($File)) {
            # A job cancelled in ServiceNow (laptop (81c): Cancel One, Cancel Batch with stopRunning) stops as a cancel at the device does:
            # only ServiceNow's own word (cancelled; the job's token lives an hour after it) writes the cancel file. A refusal, an error or
            # no answer is counted, never a cancel. Not while the engine waits for IT (ControlOff): that wait asks for itself.
            if ($ControlUri -and $ControlSeconds -gt 0 -and -not $State.ControlOff -and (Get-Date) -ge $nextControl) {
                $nextControl = (Get-Date).AddSeconds($ControlSeconds)
                try {
                    $r = Invoke-RestMethod -Method Get -Uri $ControlUri -Headers @{ Accept = 'application/json'; Authorization = "Bearer $Token" } -UseBasicParsing -TimeoutSec 10
                    # ServiceNow wraps every answer in result ({ "result": { "command": "cancelled" } }), as Invoke-NimbusApi unwraps it.
                    # 0.14.37 read the top level and never saw a cancel (BAT0000009, IMG0001474 imaged on after Cancel One).
                    if ($null -ne $r -and $r.PSObject.Properties.Name -contains 'result') { $r = $r.result }
                    $State.ControlChecks = [int]$State.ControlChecks + 1
                    $State.LastControl = [string]$r.command
                    if ([string]$r.state -eq 'cancelled' -or [string]$r.command -eq 'cancelled') {
                        [IO.File]::WriteAllText($File, '{ "servicenow": true }')
                        $State.ServiceNowCancel = $true
                    }
                }
                catch { $State.ControlErrors = [int]$State.ControlErrors + 1 }
            }
            if (-not [IO.File]::Exists($File)) { continue }
        }
        $State.Seen = $true
        try {
            $all = @(Get-CimInstance Win32_Process -ErrorAction Stop)
            # The engine's own process tree (started after it, so a reused process ID is never followed).
            $tree = New-Object 'System.Collections.Generic.HashSet[int]'; [void]$tree.Add($Root)
            do {
                $grew = $false
                foreach ($x in $all) {
                    if (-not $tree.Contains([int]$x.ProcessId) -and $tree.Contains([int]$x.ParentProcessId) -and (-not $rootStart -or -not $x.CreationDate -or $x.CreationDate -ge $rootStart)) { [void]$tree.Add([int]$x.ProcessId); $grew = $true }
                }
            } while ($grew)
            foreach ($x in $all) {
                if ([int]$x.ProcessId -eq $Root -or -not $tree.Contains([int]$x.ProcessId)) { continue }
                $name = ([string]$x.Name).ToLowerInvariant()
                if ($Kill -contains $name -or ($Folder -and ([string]$x.ExecutablePath) -like "*\$Folder\*")) {
                    & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID ([int]$x.ProcessId) /T /F 2>&1 | Out-Null
                    $State.Killed = @($State.Killed) + "$name $($x.ProcessId)"
                }
            }
        }
        catch { $State.Error = $_.Exception.Message }
    }
}

function Start-NimbusCancelWatch {
    <# Cancel at the device within seconds, during any step of the boot image phase (Nick's VM proof, 0.14.2: the cancel waited 12 minutes
       for Apply Windows): the steps' own waits end on the cancel file (Test-NimbusCancelRequested), and this watch, a runspace of the
       engine's own process, looks for the file every -PollSeconds and stops the steps' long-running child processes
       ($script:NimbusCancelKill), so a step blocked on one ends at once. It never removes the file: the engine does, when it takes the
       cancel. One watch at a time. Returns its state (Seen, Killed, Error, ControlChecks, ControlErrors, ServiceNowCancel; ControlOff
       pauses the control check).
       -ControlUri (GET job/{id}/control) with the job's -Token: every -ControlSeconds the watch asks ServiceNow too, and a job cancelled
       there writes the cancel file with { "servicenow": true } (laptop (81c): a batch's Cancel One and Cancel Batch with stopRunning
       stop the device while it images, not at its next wait). #>
    param([Parameter(Mandatory)] [string] $SplashFile, [int] $ProcessId = $PID, [double] $PollSeconds = 2, [string[]] $Kill = $script:NimbusCancelKill,
          [string] $ControlUri, [string] $Token, [double] $ControlSeconds = 60)
    Stop-NimbusCancelWatch
    $script:NimbusCancelFile = "$SplashFile.cancel"
    $state = [hashtable]::Synchronized(@{ Stop = $false; Seen = $false; Killed = @(); Error = $null; ControlChecks = 0; ControlErrors = 0; ServiceNowCancel = $false; ControlOff = $false })
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript($script:NimbusCancelWatchScript.ToString()).AddArgument($script:NimbusCancelFile).AddArgument($ProcessId).AddArgument($PollSeconds).AddArgument($state).AddArgument([string[]]$Kill).AddArgument('NimbusDrivers').AddArgument($ControlUri).AddArgument($Token).AddArgument($ControlSeconds)
    $global:NimbusCancelWatch = @{ PowerShell = $ps; Handle = $ps.BeginInvoke(); State = $state; File = $script:NimbusCancelFile }
    return $state
}

function Stop-NimbusCancelWatch {
    # The watch ends (the engine run is over); the next run starts its own.
    $w = $global:NimbusCancelWatch
    if (-not $w) { return }
    $global:NimbusCancelWatch = $null
    try { $w.State.Stop = $true; [void]$w.PowerShell.BeginStop($null, $null) } catch { }
}

#region Screenshots (HANDOFF (58b), Nick 2026-11-19: "Do 1 and 2 but it needs to be beautifully stored in servicenow")
# The splash takes the picture (it runs where the screen is: in Windows the engine runs as SYSTEM in another session and would see black);
# the engine or the freeze watch sends it to the job (POST job/{id}/screen), at most one a minute, never failing anything.
$script:NimbusShotLast = [datetime]::MinValue
$script:NimbusShotOff = $false
function Get-NimbusScreenShot {
    <# Asks the splash for a screenshot ("<splash file>.shot" with { id, reason }; Show-NimbusSplash's Invoke-ShotRequest) and waits at most
       -TimeoutSeconds for "<splash file>.shot-<id>.jpg". Returns the JPEG's bytes, or $null when the screen does not answer. #>
    param([Parameter(Mandatory)] [string] $SplashFile, [string] $Reason = 'attention', [double] $TimeoutSeconds = 8, [int] $SettleMs = 1500)
    # The screen just set (the attention screen) reaches the splash's state file and is drawn first: IMG0001413's picture showed the job
    # screen a moment before it.
    if ($SettleMs -gt 0) { Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds $SettleMs }
    $id = [guid]::NewGuid().ToString('N').Substring(0, 12)
    $jpg = "$SplashFile.shot-$id.jpg"
    [IO.File]::WriteAllText("$SplashFile.shot.part", (@{ id = $id; reason = $Reason } | ConvertTo-Json -Compress))
    Move-Item -LiteralPath "$SplashFile.shot.part" -Destination "$SplashFile.shot" -Force
    $until = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $until -and -not [IO.File]::Exists($jpg)) { Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 200 }
    if (-not [IO.File]::Exists($jpg)) { Remove-Item -LiteralPath "$SplashFile.shot" -Force -ErrorAction SilentlyContinue; return $null }
    try { return , [IO.File]::ReadAllBytes($jpg) } finally { Remove-Item -LiteralPath $jpg -Force -ErrorAction SilentlyContinue }
}

function Get-NimbusJpegSize([byte[]] $Bytes) {
    # Width and height from a JPEG's frame header (SOF0 to SOF3); @{ width = 0; height = 0 } when there is none.
    for ($i = 2; $i -lt $Bytes.Length - 9; ) {
        if ($Bytes[$i] -ne 0xFF) { $i++; continue }
        $m = $Bytes[$i + 1]
        if ($m -ge 0xC0 -and $m -le 0xC3) { return @{ height = ([int]$Bytes[$i + 5] -shl 8) + $Bytes[$i + 6]; width = ([int]$Bytes[$i + 7] -shl 8) + $Bytes[$i + 8] } }
        if ($m -eq 0xD8 -or $m -eq 0x01 -or ($m -ge 0xD0 -and $m -le 0xD7)) { $i += 2; continue }
        $i += 2 + ([int]$Bytes[$i + 2] -shl 8) + $Bytes[$i + 3]
    }
    return @{ width = 0; height = 0 }
}

function New-NimbusScreenPost([string] $ApiBase, [string] $JobId, [string] $Token, [int] $TimeoutSec = 30) {
    # One short POST job/{id}/screen with the job's own token, no retries (a picture never holds the device up). Returns the -Post block.
    $uri = $ApiBase.TrimEnd('/') + "/job/$([Uri]::EscapeDataString($JobId))/screen"
    return {
        param($Body)
        try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }
        Invoke-RestMethod -Method Post -Uri $uri -Body ([Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 4 -Compress))) -ContentType 'application/json; charset=utf-8' `
            -Headers @{ Accept = 'application/json'; Authorization = "Bearer $Token" } -UseBasicParsing -TimeoutSec $TimeoutSec
    }.GetNewClosure()
}

function Send-NimbusScreenShot {
    <# The device's screen to its job in ServiceNow (HANDOFF (58b)): { seq, phase, step, reason: attention | stuck | restart, width, height,
       contentType: image/jpeg, data: base64 }, at most 400,000 characters, at most one a minute. -Post sends the body (the engine's job
       API, or the freeze watch's own call). A ServiceNow without the route (404) is not asked again. Never throws; returns what happened. #>
    param([Parameter(Mandatory)] [string] $SplashFile, [Parameter(Mandatory)] [scriptblock] $Post, [string] $Step, [string] $Phase = 'engine',
          [ValidateSet('attention', 'stuck', 'restart')] [string] $Reason = 'attention', $Seq = 0, [scriptblock] $Log = { }, [double] $TimeoutSeconds = 8)
    if ($script:NimbusShotOff) { return 'off: this ServiceNow has no screen route' }
    if (((Get-Date) - $script:NimbusShotLast).TotalSeconds -lt 60) { return 'skipped: one a minute' }
    try {
        $bytes = Get-NimbusScreenShot -SplashFile $SplashFile -Reason $Reason -TimeoutSeconds $TimeoutSeconds
        if (-not $bytes) { & $Log 'Screenshot: the screen did not answer'; return 'no picture' }
        $b64 = [Convert]::ToBase64String($bytes)
        if ($b64.Length -gt 400000) { & $Log "Screenshot not sent: $($b64.Length) characters is over 400,000"; return 'too large' }
        $size = Get-NimbusJpegSize $bytes
        $script:NimbusShotLast = Get-Date
        & $Post ([ordered]@{ seq = [int]$Seq; phase = $Phase; step = $Step; reason = $Reason; width = $size.width; height = $size.height; contentType = 'image/jpeg'; data = $b64 }) | Out-Null
        & $Log "Screenshot sent to the job ($Reason, $($size.width)x$($size.height), $([math]::Round($bytes.Length / 1KB)) KB)"
        return 'sent'
    }
    catch {
        if ([string]$_.Exception.Data['Status'] -eq '404' -or $_.Exception.Message -match '\(404\)|\b404\b') { $script:NimbusShotOff = $true }
        & $Log "Screenshot not sent: $($_.Exception.Message)"
        return "failed: $($_.Exception.Message)"
    }
}
#endregion

#region Freeze watch (boot image, 0.14.23)
# IMG0001380 (2026-11-19, Dell Pro 5 14, MEX, nobody could see it): the boot image went silent at the start of s2 and sent nothing, not even
# its log, until ServiceNow called it lost 30 minutes later. Nick: "everything HAS to be logged". A thread of the engine's own process (it
# runs while the main thread is stuck in a call that never returns) tells ServiceNow when the running step has not moved for
# NimbusFreezeMinutes (10), with the log's last lines, and again every 20 minutes. Every log line, progress line and wait of the boot image
# phase is a heartbeat (Update-NimbusBeat); a call that hangs gives none.
$script:NimbusStepsFile = $PSCommandPath
$script:NimbusBeat = $null
function Update-NimbusBeat {
    <# The engine is alive. -Step and -Name: that step started. -Clear: no step runs (between steps, waiting for IT, the run is over), so
       nothing is reported. -Seq: the job's newest event number, which the watch's own event goes with. No watch running: does nothing. #>
    param([string] $Step, [string] $Name, [switch] $Clear, $Seq)
    $b = $script:NimbusBeat
    if (-not $b) { return }
    $b.At = [DateTime]::UtcNow
    if ($Clear) { $b.Step = $null; $b.Name = $null; $b.Since = $null }
    elseif ($Step) { $b.Step = $Step; $b.Name = $Name; $b.Since = [DateTime]::UtcNow }
    if ($null -ne $Seq -and "$Seq" -ne '') { $b.Seq = [int]$Seq }
}
# Every wait in this module is a heartbeat: the module's own Start-Sleep (not exported) beats, then sleeps as the cmdlet does. A step that
# waits for minutes on purpose (a download, IT, a retry) is never taken for a stuck one; a native call that never returns does not sleep.
function Start-Sleep {
    Update-NimbusBeat
    Microsoft.PowerShell.Utility\Start-Sleep @args
}

$script:NimbusFreezeWatchScript = {
    param($Beat, [string] $Uri, [string] $Token, [string] $LogFile, [string] $Module, [double] $FrozenMinutes, [double] $RepeatMinutes, [double] $Poll, [int] $Root,
          [string] $SplashFile, [string] $ApiBase, [string] $JobId, [double] $RestartMinutes, [string[]] $RestartedSteps, [string] $RestartMode)
    # Protect-NimbusLogText for the log lines (secrets masked, as every log upload is), loaded only for a first report (0.14.26): loading
    # the module at the start took CPU from the first steps.
    $loaded = $false
    $spell = $null; $last = $null
    while (-not $Beat.Stop) {
        Start-Sleep -Milliseconds ([int]($Poll * 1000))
        if ($Beat.Stop) { break }
        try { if ($Root -and -not (Get-Process -Id $Root -ErrorAction SilentlyContinue)) { break } } catch { }
        $step = [string]$Beat.Step
        if (-not $step) { $spell = $null; continue }
        $at = [datetime]$Beat.At
        $quiet = ([DateTime]::UtcNow - $at).TotalMinutes
        if ($quiet -lt $FrozenMinutes) { $spell = $null; continue }
        # Self-restart (HANDOFF (58c), Nick: "2 shoupd be a setting toggle"): a step stuck for RestartMinutes (0 = off, the setting
        # nimbus.freeze.restart) is restarted once per job (plan freeze.restartedSteps): a screenshot, an event that says so, the next start
        # set back to Nimbus (the boot image only), then the restart. The job carries on after it from the disk or from ServiceNow.
        # Only after this quiet spell was reported ($spell, 0.14.28: IMG0001412 restarted at the report time without the report first).
        if ($RestartMinutes -gt 0 -and $quiet -ge $RestartMinutes -and $spell -eq "$step|$($at.Ticks)" -and @($RestartedSteps) -notcontains $step -and -not $Beat.Restarting) {
            $Beat.Restarting = $step
            if (-not $loaded) { $loaded = $true; try { Import-Module $Module -Force -DisableNameChecking -ErrorAction Stop } catch { } }
            $rm = [int][math]::Floor($quiet); $rname = [string]$Beat.Name
            if ($SplashFile -and $ApiBase -and $JobId) {
                try { $Beat.Shot = Send-NimbusScreenShot -SplashFile $SplashFile -Post (New-NimbusScreenPost -ApiBase $ApiBase -JobId $JobId -Token $Token) -Step $step -Phase 'engine' -Reason 'restart' -Seq ([int]$Beat.Seq) }
                catch { $Beat.Shot = "failed: $($_.Exception.Message)" }
            }
            $rb = [ordered]@{ seq = [int]$Beat.Seq; time = [DateTime]::UtcNow.ToString('o'); phase = 'engine'; step = $step; status = 'info'; percent = $null
                message = "Restarting by itself to get past $step$(if ($rname) { " ($rname)" }) (stuck $rm minutes). The job carries on after the restart."
                data = [ordered]@{ frozen = [ordered]@{ step = $step; name = $rname; quietMinutes = $rm; restart = $true } } }
            try {
                Invoke-RestMethod -Method Post -Uri $Uri -Body ([Text.Encoding]::UTF8.GetBytes(($rb | ConvertTo-Json -Depth 6 -Compress))) -ContentType 'application/json; charset=utf-8' `
                    -Headers @{ Accept = 'application/json'; Authorization = "Bearer $Token" } -UseBasicParsing -TimeoutSec 30 | Out-Null
            }
            catch { $Beat.LastError = $_.Exception.Message }
            if ($RestartMode -eq 'reboot') {
                try { [void](Set-NimbusRestartIntoNimbus) } catch { $Beat.LastError = "next start not set: $($_.Exception.Message)" }
                & wpeutil.exe reboot
            }
            $Beat.Restarted = $step
            continue
        }
        # One report when a quiet spell reaches the limit, then one every -RepeatMinutes while it lasts.
        $key = "$step|$($at.Ticks)"
        if ($spell -eq $key -and $last -and ([DateTime]::UtcNow - $last).TotalMinutes -lt $RepeatMinutes) { continue }
        $spell = $key; $last = [DateTime]::UtcNow
        if (-not $loaded) { $loaded = $true; try { Import-Module $Module -Force -DisableNameChecking -ErrorAction Stop } catch { } }
        $tail = @()
        try {
            $fs = New-Object IO.FileStream ($LogFile, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
            try { $sr = New-Object IO.StreamReader ($fs); $lines = $sr.ReadToEnd() -split "`r?`n" } finally { $fs.Dispose() }
            $tail = @($lines | Where-Object { $_ } | Select-Object -Last 30 | ForEach-Object {
                $t = [string]$_; try { $t = Protect-NimbusLogText $t } catch { }; if ($t.Length -gt 300) { $t.Substring(0, 300) + '...' } else { $t } })
        }
        catch { $tail = @("The log could not be read: $($_.Exception.Message)") }
        $mins = [int][math]::Floor($quiet)
        $name = [string]$Beat.Name
        $body = [ordered]@{
            seq = [int]$Beat.Seq; time = [DateTime]::UtcNow.ToString('o'); phase = 'engine'; step = $step; status = 'info'; percent = $null
            message = "Nothing new from $step$(if ($name) { " ($name)" }) for $mins minutes: the device may be stuck in this step. Its last log lines are with this event."
            # Minutes only: the boot image's clock is often hours off (WinPE reads the firmware's local time as Pacific; IMG0001390 said 07:34
            # UTC at 05:34 UTC). ServiceNow has its own received time.
            data = [ordered]@{ frozen = [ordered]@{ step = $step; name = $name; quietMinutes = $mins
                    stepMinutes = $(if ($Beat.Since) { [int][math]::Floor(([DateTime]::UtcNow - [datetime]$Beat.Since).TotalMinutes) } else { $null }) }; logTail = $tail }
        }
        try {
            Invoke-RestMethod -Method Post -Uri $Uri -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 6 -Compress))) -ContentType 'application/json; charset=utf-8' `
                -Headers @{ Accept = 'application/json'; Authorization = "Bearer $Token" } -UseBasicParsing -TimeoutSec 30 | Out-Null
            $Beat.Reports++
        }
        catch { $Beat.LastError = $_.Exception.Message }
        # What the screen shows while it is stuck (HANDOFF (58b)): the splash is its own process, so it answers while this one is stuck.
        if ($SplashFile -and $ApiBase -and $JobId) {
            try { $Beat.Shot = Send-NimbusScreenShot -SplashFile $SplashFile -Post (New-NimbusScreenPost -ApiBase $ApiBase -JobId $JobId -Token $Token) -Step $step -Phase 'engine' -Reason 'stuck' -Seq ([int]$Beat.Seq) }
            catch { $Beat.Shot = "failed: $($_.Exception.Message)" }
        }
    }
}

function Start-NimbusFreezeWatch {
    <# Starts the freeze watch for this engine run (boot image only); one at a time. Returns its state (At, Step, Reports, LastError). #>
    param([Parameter(Mandatory)] [string] $ApiBase, [Parameter(Mandatory)] [string] $JobId, [Parameter(Mandatory)] [string] $Token, [string] $LogFile,
          [double] $FrozenMinutes = 10, [double] $RepeatMinutes = 20, [double] $PollSeconds = 30, [int] $ProcessId = $PID, [string] $SplashFile,
          [double] $RestartMinutes = 0, [string[]] $RestartedSteps = @(), [ValidateSet('reboot', 'test')] [string] $RestartMode = 'reboot')
    Stop-NimbusFreezeWatch
    $beat = [hashtable]::Synchronized(@{ At = [DateTime]::UtcNow; Step = $null; Name = $null; Since = $null; Seq = 0; Stop = $false; Reports = 0; LastError = $null; Shot = $null
        Restarting = $null; Restarted = $null })
    $script:NimbusBeat = $beat
    $uri = $ApiBase.TrimEnd('/') + "/job/$([Uri]::EscapeDataString($JobId))/event"
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript($script:NimbusFreezeWatchScript.ToString()).AddArgument($beat).AddArgument($uri).AddArgument($Token).AddArgument([string]$LogFile).AddArgument([string]$script:NimbusStepsFile).AddArgument($FrozenMinutes).AddArgument($RepeatMinutes).AddArgument($PollSeconds).AddArgument($ProcessId).AddArgument([string]$SplashFile).AddArgument($ApiBase).AddArgument($JobId).AddArgument($RestartMinutes).AddArgument([string[]]@($RestartedSteps)).AddArgument($RestartMode)
    $global:NimbusFreezeWatch = @{ PowerShell = $ps; Handle = $ps.BeginInvoke(); Beat = $beat }
    return $beat
}

function Stop-NimbusFreezeWatch {
    # The run is over (or cancelled): no more reports, and no more heartbeats are kept.
    $w = $global:NimbusFreezeWatch
    $script:NimbusBeat = $null
    if (-not $w) { return }
    $global:NimbusFreezeWatch = $null
    try { $w.Beat.Stop = $true; [void]$w.PowerShell.BeginStop($null, $null) } catch { }
}
#endregion

function Disable-NimbusUnfinishedWindows {
    <# After a cancel at the device once the disk was erased: the unfinished Windows on it must not start (it would open Windows setup,
       or run first boot for a cancelled job), so the restart reaches Nimbus. Windows' boot files leave the EFI partition (\EFI\Microsoft,
       and \EFI\BOOT\BOOTX64.EFI when it is not the Nimbus loader); the Nimbus loaders stay (the recovery loader in \EFI\BOOT, the
       Azure Boot entry's \EFI\Nimbus, which the firmware falls through to). The job record on the Windows volume is set aside
       (job.json.over, as the bootstrap does with a job that is over), so neither the boot image nor first boot carries the job on.
       Only ever the given volumes; never the running Windows. Returns what it did. #>
    param([Parameter(Mandatory)] [string] $System, [Parameter(Mandatory)] [string] $Windows)
    foreach ($v in $System, $Windows) { if ($v.TrimEnd('\') -ieq $env:SystemDrive -and $env:SystemDrive -ne 'X:') { throw "Refusing to change the running Windows ($v)" } }
    $out = [ordered]@{ windowsBootRemoved = $false; fallbackRemoved = $false; jobRecordSetAside = $false }
    $ms = Join-Path $System 'EFI\Microsoft'
    if (Test-Path -LiteralPath $ms) { Remove-Item -LiteralPath $ms -Recurse -Force; $out.windowsBootRemoved = $true }
    $fallback = Join-Path $System 'EFI\BOOT\BOOTX64.EFI'
    if ((Test-Path -LiteralPath $fallback) -and (Get-FileHash -LiteralPath $fallback -Algorithm SHA256).Hash.ToLower() -ne $script:NimbusLoaderFiles['shimx64.efi']) {
        Remove-Item -LiteralPath $fallback -Force; $out.fallbackRemoved = $true
    }
    $job = Join-Path $Windows 'ProgramData\Nimbus\job.json'
    if (Test-Path -LiteralPath $job) { Move-Item -LiteralPath $job -Destination "$job.over" -Force; $out.jobRecordSetAside = $true }
    return $out
}

function Set-NimbusRestartIntoNimbus {
    <# The next start, once, from the boot entry this boot came from (UEFI BootCurrent: the USB stick or Nimbus Azure Boot), so a restart
       after a cancel reaches Nimbus again even when Windows Boot Manager is first in the order (before the wipe the old Windows is still
       there). The boot image only. Returns the entry (Boot0003), or $null when the firmware does not say. #>
    Assert-NimbusWinPE
    Initialize-NimbusFirmware
    [NimbusFirmware]::EnablePrivilege()
    $cur = [NimbusFirmware]::Get('BootCurrent', $script:NimbusEfiGlobal)
    if (-not $cur -or $cur.Length -lt 2) { return $null }
    [NimbusFirmware]::Set('BootNext', $script:NimbusEfiGlobal, [byte[]]@($cur[0], $cur[1]), 7)
    return ('Boot{0:X4}' -f [BitConverter]::ToUInt16($cur, 0))
}

function Stop-NimbusDeviceCancel {
    <# The job ends at the device (the cancel file, Test-NimbusDeviceCancel): no further step runs. Says so on ServiceNow's timeline (a
       cancelled event, phase engine) and on the screen, keeps an erased disk from starting the unfinished Windows
       (Disable-NimbusUnfinishedWindows), sets the next start to Nimbus (Set-NimbusRestartIntoNimbus) and restarts after -Seconds, as the
       bootstrap does for a job cancelled in ServiceNow. Outside the boot image (tests) it does not restart and returns what it did. #>
    param([Parameter(Mandatory)] $Context, [string] $NextStepId, [int] $Seconds = 15)
    Stop-NimbusFreezeWatch
    # Undo before the wipe (0.14.28, HANDOFF (58h), Nick: "8 is good, i think he picked wrong name"): nothing was erased, so no restart and no
    # cancel screen: the job ends as "Changed at the device before the wipe" and the bootstrap goes back to its menu with the picks kept
    # (Context.Undo). Once the disk was touched it is an ordinary cancel.
    if ($script:NimbusCancelUndo -and -not $Context.Wiped) {
        $script:NimbusCancelUndo = $false
        $um = 'Changed at the device before the wipe: nothing was erased; back to the menu to pick again'
        if ($Context.Log) { & $Context.Log "$um$(if ($NextStepId) { " (the next step was $NextStepId)" })" 'WARN' }
        $ud = [ordered]@{ cancelledAt = 'device-before-wipe'; wiped = $false; nextStep = $NextStepId; logsSent = $false }
        # The logs first, as for every cancel: ServiceNow ends the job's token as it takes the cancelled event.
        if ($Context.Api -and $Context.LogFile -and $Context.ApiBase -and (Test-NimbusServiceReachable ([string]$Context.ApiBase))) {
            try { [void](Invoke-StepLogUpload @{ id = 'cancel-logs' } $Context); $ud.logsSent = $true } catch { if ($Context.Log) { & $Context.Log "The logs were not uploaded before the change: $($_.Exception.Message)" 'WARN' } }
        }
        try { & $Context.Event 'engine' $null 'cancelled' $null $um $ud } catch { if ($Context.Log) { & $Context.Log "The change could not be sent: $($_.Exception.Message)" 'WARN' } }
        $Context.Undo = $true
        return @{ undo = $true; wiped = $false; message = $um }
    }
    $script:NimbusCancelUndo = $false
    # Cancelled in ServiceNow while it imaged (the cancel watch's control check, laptop (81c)) or at the device: the same ending, its own words.
    $by = $(if ($script:NimbusCancelBy -eq 'servicenow') { 'servicenow' } else { 'device' }); $script:NimbusCancelBy = 'device'
    $wiped = [bool]$Context.Wiped
    $message = Get-NimbusDeviceCancelMessage $wiped $by
    $log = { param($m, $l = 'INFO') if ($Context.Log) { & $Context.Log $m $l } }
    & $log "$message ($(if ($by -eq 'servicenow') { 'ServiceNow answered cancelled to the control check' } else { "the boot screen's cancel" })$(if ($NextStepId) { "; the next step was $NextStepId" }))" 'WARN'
    $data = [ordered]@{ cancelledAt = $by; wiped = $wiped; nextStep = $NextStepId }
    if ($Context.IsWinPE) {
        if ($wiped -and $Context.Target) {
            try { $did = Disable-NimbusUnfinishedWindows -System $Context.Target.System -Windows $Context.Target.Windows; Sync-NimbusVolumes $Context; foreach ($k in $did.Keys) { $data[$k] = $did[$k] }; & $log "Unfinished Windows kept from starting: $(($did.Keys | Where-Object { $did[$_] }) -join ', ')" }
            catch { & $log "Could not keep the unfinished Windows from starting: $($_.Exception.Message)" 'WARN' }
        }
        try { $entry = Set-NimbusRestartIntoNimbus; $data.restartInto = $entry; & $log $(if ($entry) { "Next start: $entry (the entry this boot came from), once" } else { 'The firmware does not say which entry this boot came from; the boot order decides the next start' }) }
        catch { & $log "Next start not set: $($_.Exception.Message)" 'WARN' }
    }
    # The logs go up before the cancel event: ServiceNow ends the job token as it takes it (laptop, 2026-11-12), so nothing can follow it.
    # Only while the imaging service answers (a quick look), so a cancel with the network down restarts at once.
    $data.logsSent = $false
    if ($Context.Api -and $Context.LogFile) {
        if (Test-NimbusServiceReachable ([string]$Context.ApiBase)) {
            try { [void](Invoke-StepLogUpload @{ id = 'cancel-logs' } $Context); $data.logsSent = $true; & $log 'Uploaded the logs before the cancel' }
            catch { & $log "The logs were not uploaded before the cancel: $($_.Exception.Message)" 'WARN' }
        }
        else { & $log 'The logs were not uploaded before the cancel: the imaging service does not answer' 'WARN' }
    }
    # The last thing this job sends.
    try { & $Context.Event 'engine' $null 'cancelled' $null $message $data } catch { & $log "The cancel could not be sent: $($_.Exception.Message)" 'WARN' }
    $where = $(if ($by -eq 'servicenow') { 'Cancelled in ServiceNow' } else { 'Cancelled at this device' })
    if ($Context.SplashLine) { try { & $Context.SplashLine $where } catch { } }
    if ($Context.Splash) {
        $detail = $(if ($by -eq 'servicenow') {
                if ($wiped) { 'This job was cancelled in ServiceNow. Windows was already erased, so this device starts Nimbus again. Restarting in **{countdown}**.' }
                else { 'This job was cancelled in ServiceNow before the disk was erased. Nothing changed. Restarting into Nimbus in **{countdown}**.' } }
            elseif ($wiped) { 'Cancelled at this device. Windows was already erased, so this device starts Nimbus again: pick the right task sequence there. Restarting in **{countdown}**.' }
            else { 'Cancelled at this device before the disk was erased. Nothing changed. Restarting into Nimbus in **{countdown}** so you can pick again.' })
        try {
            & $Context.Splash @{ state = 'attention'; subtitle = $where; title = 'Cancelled'; eta = 'Restarting'; creep = $null; attentionUrl = $null; gateNote = ''
                detail = $detail; notice = 'If Nimbus does not start, start this device from the Nimbus USB stick or the Nimbus boot entry (F12).'
                countdownSeconds = $Seconds; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($Seconds).ToString('o') }
        }
        catch { }
    }
    if (Get-Command Write-NimbusSerial -ErrorAction SilentlyContinue) { try { Write-NimbusSerial "NIMBUS CANCELLED $by wiped=$wiped" } catch { } }
    $Context.Cancelled = $by
    # In the boot image the watch keeps stopping what is left of the step's work until the restart.
    if (-not $Context.IsWinPE) { Stop-NimbusCancelWatch; return @{ wiped = $wiped; message = $message; data = $data } }
    Start-Sleep -Seconds $Seconds
    & wpeutil.exe reboot
    while ($true) { Start-Sleep -Seconds 3600 }
}
#endregion

function Wait-NimbusEngineIT {
    <# In the boot image, a step that failed waits for IT here, inside the engine (Nick, 2026-11-05: "So how do we fix this from
       happening?"). Nothing ends, so Retry runs the step again and Skip goes on to the next one with the disk, Windows and every
       download this run already has; before, the stick's start screens ran the whole job again from the wipe (and, before 0.9.8,
       with the same step). It posts the step-less failure (ServiceNow: Needs attention), sends the logs, shows the attention
       screen and asks for IT's answer every -PollSeconds. Returns retry, skip, abort or cancelled (Resolve-NimbusControl), or
       device-cancel when the person at the device cancelled on the boot screen meanwhile. #>
    param([Parameter(Mandatory)] $Context, [string] $Phase = 'engine', [string] $StepId, [string] $Title, [string] $Reason, [int] $PollSeconds = 15)
    # Waiting for IT is not a stuck step (the freeze watch says nothing while it waits; Retry starts the step's beat again).
    Update-NimbusBeat -Clear
    & $Context.Event $Phase $null 'failed' $null "Needs attention: $Reason. Waiting for IT (retry, skip, abort)" @{ waitingForIT = $true; failedStep = $StepId }
    $logsSent = $true
    try { Invoke-StepLogUpload @{ id = 'failure-logs' } @{ Api = $Context.Api; LogFile = $Context.LogFile } | Out-Null } catch { $logsSent = $false }
    if (-not $Title) { $Title = 'Getting ready' }
    $where = $Title.Substring(0, 1).ToLowerInvariant() + $Title.Substring(1)
    $vars = $(if ($Context.Variables) { $Context.Variables } else { @{} })
    $notice = ((@([string]$(if ($vars['NimbusAttentionNotice']) { $vars['NimbusAttentionNotice'] } else { 'It is safe to leave this device on. It waits here until IT responds.' }), [string]$vars['NimbusSupportText']) | Where-Object { $_ }) -join ' ')
    if ($Context.Splash) {
        & $Context.Splash @{ state = 'attention'; subtitle = 'Paused, needs attention'; title = 'Needs attention'
            detail = "Setup stopped while **$where**. Nothing is lost. IT has been notified and can retry or skip this step remotely."
            notice = $notice; eta = 'Waiting for IT'; creep = $null; attentionUrl = $(if ($Context.Plan -and $Context.Plan.links) { $Context.Plan.links.job } else { $null })
            gateNote = 'Sign-in stays locked until IT retries or skips the failed step.' }
    }
    # What the device's screen shows, on the job (HANDOFF (58b)): IT sees it without anyone at the device. After the attention screen is up.
    if ($Context.SplashFile -and $Context.ApiBase -and $Context.JobToken -and $Context.Plan.jobId) {
        $post = New-NimbusScreenPost -ApiBase ([string]$Context.ApiBase) -JobId ([string]$Context.Plan.jobId) -Token ([string]$Context.JobToken)
        [void](Send-NimbusScreenShot -SplashFile ([string]$Context.SplashFile) -Post $post -Step $StepId -Phase $Phase -Reason 'attention' `
            -Seq $(if ($Context.CurrentSeq) { try { & $Context.CurrentSeq } catch { 0 } } else { 0 }) -Log $Context.Log)
    }
    if ($Context.Log) { & $Context.Log "Needs attention at step $StepId ($Reason); waiting for IT in the engine" 'ERROR' }
    $command = 'none'; $refused = 0
    # This wait asks ServiceNow for itself: the cancel watch's control check pauses meanwhile, so IT's answer is never taken from it.
    $watch = $global:NimbusCancelWatch; if ($watch -and $watch.State) { $watch.State.ControlOff = $true }
    try {
        while ($command -eq 'none') {
            Start-Sleep -Seconds $PollSeconds
            # The person at the device can cancel here too (the boot screen's Esc and confirm): the engine ends the job (Stop-NimbusDeviceCancel).
            if (Test-NimbusDeviceCancel ([string]$Context.SplashFile)) { if ($Context.Log) { & $Context.Log 'Cancelled at the device while it waited for IT' 'WARN' }; return 'device-cancel' }
            $resp = $null; $status = $null; $reached = $true
            try { $resp = & $Context.Api 'GET' 'control' $null } catch { $reached = $false; $status = $_.Exception.Data['Status'] }
            $answer = Resolve-NimbusControl $resp $status $refused
            $command = [string]$answer.command; $refused = $answer.refused
            if (-not $command) { $command = 'none' }
            # Logs that could not go when it failed (network down) go as soon as ServiceNow answers again.
            if (-not $logsSent -and $reached) { try { Invoke-StepLogUpload @{ id = 'failure-logs' } @{ Api = $Context.Api; LogFile = $Context.LogFile } | Out-Null; $logsSent = $true } catch { } }
        }
    }
    finally { if ($watch -and $watch.State) { $watch.State.ControlOff = $false } }
    if ($Context.Log) { & $Context.Log "IT sent: $command" }
    # Retry asks ServiceNow for the step's secrets again, so a password fixed in Settings meanwhile is the one used (as first boot does).
    if ($command -eq 'retry' -and $Context.SecretAnswers) {
        if (-not $Context.SecretEarlier) { $Context.SecretEarlier = @{} }
        foreach ($k in @($Context.SecretAnswers.Keys)) { $Context.SecretEarlier[$k] = $Context.SecretAnswers[$k] }
        $Context.SecretAnswers = @{}
    }
    if ($command -in 'retry', 'skip' -and $Context.Splash) {
        & $Context.Splash @{ state = 'progress'; subtitle = 'Installing Windows'; title = 'Carrying on'; eta = ''; attentionUrl = $null
            detail = $(if ($command -eq 'skip') { 'IT skipped the step that stopped.' } else { 'IT asked to try the step again.' }) }
    }
    return $command
}

function Get-NimbusBiosPasswordState([string] $Vendor) {
    <# Read only, in Windows: whether the maker's BIOS says its admin (setup, supervisor) password is set. Dell: the BIOS WMI interface
       (root/dcim/sysman/wmisecurity, PasswordObject Admin, IsPasswordSet); Lenovo: Lenovo_BiosPasswordSettings PasswordState, bit 2
       (supervisor). $null when this device does not say. #>
    try {
        if ($Vendor -eq 'dell') {
            $o = @(Get-CimInstance -Namespace 'root/dcim/sysman/wmisecurity' -ClassName PasswordObject -ErrorAction Stop | Where-Object { [string]$_.NameId -eq 'Admin' }) | Select-Object -First 1
            if ($o) { return [bool]([int]$o.IsPasswordSet) }
        }
        elseif ($Vendor -eq 'lenovo') {
            $o = @(Get-CimInstance -Namespace 'root/wmi' -ClassName Lenovo_BiosPasswordSettings -ErrorAction Stop) | Select-Object -First 1
            if ($o) { return [bool]([int]$o.PasswordState -band 2) }
        }
    }
    catch { }
    return $null
}

function Get-NimbusAzureBootState {
    <# Read only, at the ready check (Nick, 2026-11-06: "In our logs we should have it confirmed working and enabled. We will be relying on
       this for our fleet!"): the Nimbus Azure Boot entry is in the firmware and in its boot order, points at \EFI\Nimbus\shimx64.efi, and
       the loader files on the EFI partition match their pinned SHA-256. The partition is read through its own volume path: no drive
       letter, nothing changed. -Entries (number to ConvertFrom-NimbusLoadOption result), -Order and -Folder are for tests. #>
    param([string] $Description = 'Nimbus Azure Boot', $Entries, $Order, [string] $Folder)
    $out = [ordered]@{ entry = $null; position = $null; path = $null; inBootOrder = $false; filesOk = $null; why = @() }
    if ($null -eq $Entries) {
        Initialize-NimbusFirmware; [NimbusFirmware]::EnablePrivilege()
        $g = $script:NimbusEfiGlobal
        $ob = [NimbusFirmware]::Get('BootOrder', $g)
        $Order = @(if ($ob) { for ($i = 0; $i + 1 -lt $ob.Length; $i += 2) { [int][BitConverter]::ToUInt16($ob, $i) } })
        $Entries = @{}
        foreach ($n in 0..255) { $b = [NimbusFirmware]::Get(('Boot{0:X4}' -f $n), $g); if ($b) { $Entries[$n] = ConvertFrom-NimbusLoadOption $b } }
    }
    $order = @($Order | ForEach-Object { [int]$_ })
    foreach ($n in @($Entries.Keys | Sort-Object)) {
        $o = $Entries[$n]
        if (-not $o -or $o.Description -ne $Description) { continue }
        $out.entry = ('Boot{0:X4}' -f [int]$n); $out.path = $o.Path
        $out.inBootOrder = $order -contains [int]$n
        if ($out.inBootOrder) { $out.position = [array]::IndexOf($order, [int]$n) + 1 }
        break
    }
    if (-not $out.entry) { $out.why += 'no Nimbus Azure Boot entry in the firmware' }
    elseif ($out.path -ne '\EFI\Nimbus\shimx64.efi') { $out.why += "$($out.entry) points at $($out.path), not the Nimbus loader" }
    elseif (-not $out.inBootOrder) { $out.why += "$($out.entry) is not in the boot order" }
    if (-not $Folder) {
        $esp = @(Get-Partition -ErrorAction SilentlyContinue | Where-Object { [string]$_.GptType -eq '{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}' }) | Select-Object -First 1
        $vol = if ($esp) { @($esp.AccessPaths | Where-Object { $_ -like '\\?\Volume*' }) | Select-Object -First 1 }
        if ($vol) { $Folder = $vol.TrimEnd('\') + '\EFI\Nimbus' }
    }
    if ($Folder) {
        $bad = @()
        $sha = [Security.Cryptography.SHA256]::Create()
        foreach ($f in @(@('shimx64.efi', 'shimx64.efi'), @('ipxe.efi', 'ipxe.efi'), @('grubx64.efi', 'ipxe.efi'))) {
            $p = $Folder.TrimEnd('\') + '\' + $f[0]
            if (-not [IO.File]::Exists($p)) { $bad += "$($f[0]) missing"; continue }
            $h = ([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($p))) -replace '-', '').ToLower()
            if ($h -ne $script:NimbusLoaderFiles[$f[1]]) { $bad += "$($f[0]) changed" }
        }
        if (-not [IO.File]::Exists($Folder.TrimEnd('\') + '\autoexec.ipxe')) { $bad += 'autoexec.ipxe missing' }
        $out.filesOk = -not $bad.Count
        if ($bad.Count) { $out.why += "loader files: $($bad -join ', ')" }
    }
    else { $out.why += 'the EFI partition was not found, so the loader files were not checked' }
    return $out
}

function Get-NimbusFirmwareReport {
    <# At the ready check, for IT and never a reason to hold Ready (Nick, 2026-11-06: checks a tech "cannot do" on the device): whether
       Azure Boot can start here now and whether the BIOS says its admin password is set. Azure Boot is ready only when all of it holds:
       Secure Boot trusts its loader (the BIOS step may have allowed Microsoft's third-party UEFI CA, which took effect at the restart),
       the entry is in the boot order and points at the loader, and the loader files match their pinned SHA-256 (Get-NimbusAzureBootState).
       Returns @{ Text; Data }. -Trust, -Entry and -Vendor are for tests. #>
    param($Variables, $Trust, $Entry, [string] $Vendor, $PasswordSet = 'ask')
    $text = ''; $data = [ordered]@{}
    try {
        if ((Get-NimbusAzureBootPlan $Variables).wanted) {
            $t = if ($Trust) { $Trust } else { Get-NimbusSecureBootTrust }
            $e = if ($Entry) { $Entry } else { try { Get-NimbusAzureBootState } catch { [ordered]@{ entry = $null; filesOk = $null; why = @("the boot entry could not be read ($($_.Exception.Message))") } } }
            $why = @()
            if (-not $t.known) { $why += "Secure Boot not read ($($t.why))" } elseif (-not $t.loaderTrusted) { $why += 'Secure Boot does not trust the Microsoft third-party UEFI CA' }
            $why += @($e.why)
            $data.azureBoot = $(if ($t.known -and -not $t.loaderTrusted) { 'blocked' } elseif (-not $e.entry -or ($e.entry -and -not $e.inBootOrder) -or $e.filesOk -eq $false) { 'blocked' } elseif (-not $t.known -or $null -eq $e.filesOk) { 'unknown' } else { 'ready' })
            if ($e.entry) { $data.azureBootEntry = [string]$e.entry; if ($e.position) { $data.azureBootPosition = [int]$e.position } }
            if ($why.Count) { $data.azureBootWhy = ($why -join '; ') }
            $text += switch ($data.azureBoot) {
                'ready' { "; Azure Boot ready: Secure Boot trusts its loader, $($e.entry) is number $($e.position) in the boot order, the loader files match" }
                'blocked' { "; Azure Boot cannot start on this device: $($why -join '; ')" }
                default { "; Azure Boot not fully checked: $($why -join '; ')" }
            }
        }
        if (-not $PSBoundParameters.ContainsKey('Vendor')) { $Vendor = Get-NimbusBiosVendor ([string](Get-CimInstance Win32_ComputerSystem).Manufacturer) }
        if ($Vendor) {
            # A string test: $true -eq 'ask' is true in PowerShell.
            $pwSet = if ($PasswordSet -is [string] -and $PasswordSet -eq 'ask') { Get-NimbusBiosPasswordState $Vendor } else { $PasswordSet }
            if ($null -ne $pwSet) {
                # Not "biosPasswordSet": ServiceNow masks any field named like a password (IMG0001212 showed ***).
                $data.biosAdminSet = [bool]$pwSet
                $text += $(if ($pwSet) { '; BIOS password set (the BIOS says so)' } else { '; no BIOS password (the BIOS says none is set)' })
            }
        }
    }
    catch { $text += "; firmware not checked ($($_.Exception.Message))" }
    return @{ Text = $text; Data = $data }
}

function Get-NimbusDellUnavailableOptions([string[]] $Output, [string[]] $Names) {
    # The settings cctk says this model does not have ("The option 'TpmActivation' is not available or cannot be configured through
    # this tool", exit 42 on a Dell Pro 5 14, whose TPM is always on), as the task sequence names them.
    $text = $Output -join "`n"
    $said = @([regex]::Matches($text, "option '([^']+)' is not available") | ForEach-Object { $_.Groups[1].Value })
    $gone = @($Names | Where-Object { $n = $_; @($said | Where-Object { $_ -ieq $n }).Count })
    if ($gone.Count) { return $gone }
    # Dell Command | Configure 5.2 (IMG0001365, Dell Pro 5 14, 2026-11-19) names nothing: a setting this machine does not have is a
    # usage error (exit 150) that prints every option the machine has ("--SecureBoot", "*" after a read-only one, 164 of them). A name
    # missing from that list, or listed read-only, cannot be set here. Only a real list counts (20 options or more, read after its
    # header, so an error line that quotes a name is not taken as the list).
    if ($text -notmatch 'Usage error|Usage:') { return @() }
    $at = $text.IndexOf('Read-Only BIOS Features'); if ($at -lt 0) { $at = $text.IndexOf('Usage:') }
    $listed = @{}
    foreach ($m in [regex]::Matches($text.Substring([Math]::Max(0, $at)), '(?<![\w-])--(\w+)(\*?)')) { $listed[$m.Groups[1].Value] = [bool]$m.Groups[2].Value }
    if ($listed.Count -lt 20) { return @() }
    return @($Names | Where-Object { -not $listed.ContainsKey($_) -or $listed[$_] })
}

function Invoke-NimbusDellSettingsRun {
    <# One cctk settings run (New-NimbusDellBiosPlan's run with Names). A model without some of the settings fails the whole run
       (cctk applies none), so the run is made again without the settings cctk names as not available, until it passes; those go
       into -Unavailable (SCCM's .cctk file applied what the model has). Any other failure throws with cctk's words, passwords masked.
       Returns the Display of the run that passed, or $null when the model has none of the settings. #>
    param([Parameter(Mandatory)] [string] $Cctk, [Parameter(Mandatory)] $Run, [hashtable] $Settings, [System.Collections.Generic.List[string]] $Unavailable,
          [string[]] $Secrets = @(), [scriptblock] $Log = { })
    $names = @($Run.Names)
    while ($true) {
        $set = @($names | ForEach-Object { "--$_=$($Settings[$_])" })
        $display = "cctk $($set -join ' ')$($Run.TailText)"
        $out = @(& $Cctk @($set + @($Run.Tail)) 2>&1 | ForEach-Object { "$_" })
        $code = $LASTEXITCODE
        if ($code -eq 0) { return $display }
        $bad = @(Get-NimbusDellUnavailableOptions $out $names)
        if (-not $bad.Count) {
            # A usage error's last lines are only its option list; its first line says what happened.
            $text = if (($out -join ' ') -match 'Usage error') { 'Usage error: this Dell Command | Configure does not take one of these options as written' } else { (($out | Select-Object -Last 3) -join ' ') }
            foreach ($x in @($Secrets | Where-Object { $_ })) { $text = $text.Replace($x, '***') }
            throw "Dell BIOS $display failed ($code): $text"
        }
        foreach ($b in $bad) { if ($null -ne $Unavailable -and -not $Unavailable.Contains($b)) { $Unavailable.Add($b) } }
        & $Log "Dell BIOS: this model has no $($bad -join ', ') (cctk $code$(if ($code -eq 150) { ', usage error: not in the options it lists' })); setting the rest"
        $names = @($names | Where-Object { $bad -notcontains $_ })
        if (-not $names.Count) { return $null }
    }
}

function Invoke-NimbusDellThirdPartyCa {
    <# Lets Secure Boot trust Microsoft's third-party UEFI CA, which signs the Azure Boot loader (iPXE's shim), on a Dell that ships
       without it (Dell turns "Enable Microsoft UEFI CA" off on vPro models; Dell Pro 5 14, 2026-11-06: set to Enabled in BIOS setup,
       Azure Boot started at once). Nick: "Option B, automation is key. No manual steps". Runs before any other BIOS change in the
       session (IMG0001212 refused it with 43 right after them). Per name Dell uses (--MSUefiCA; newer guides also --LegacyMSUefiCA and
       --MicrosoftUefiCa): cctk without a password, then with the stored one (-GetPassword, asked once, only when needed). When cctk
       sets none, Dell's BIOS WMI interface is tried (Invoke-NimbusDellWmiCa, as Intune's Dell BIOS policies do). Best effort: never
       fails the BIOS step; every refusal is reported with the BIOS's current value and Dell's help. The db changes at the next restart;
       the ready check proves it. -Wmi is for tests. Returns @{ Set; Missing; Failed }. #>
    param([Parameter(Mandatory)] [string] $Cctk, [scriptblock] $GetPassword = { $null }, [scriptblock] $Log = { },
          [string[]] $Options = @('MSUefiCA', 'LegacyMSUefiCA', 'MicrosoftUefiCa'), [scriptblock] $Wmi)
    $set = @(); $missing = @(); $failed = @(); $listed = $false
    $pwState = @{ fetched = $false; value = $null }
    $password = { if (-not $pwState.fetched) { $pwState.fetched = $true; $pwState.value = & $GetPassword }; $pwState.value }
    $mask = { param([string] $t) if ($pwState.value) { $t = $t.Replace([string]$pwState.value, '***') }; ($t -replace '\s+', ' ').Trim() }
    foreach ($o in $Options) {
        $tries = @(@{ Args = @("--$o=Enabled"); Text = '' })
        $code = $null; $out = @(); $how = ''
        for ($t = 0; $t -lt 2; $t++) {
            if ($t -eq 1) {
                $pw = & $password
                if (-not $pw) { break }
                $tries += @{ Args = @("--$o=Enabled", "--ValSetupPwd=$pw"); Text = ' --ValSetupPwd=***' }
            }
            $out = @(& $Cctk @($tries[$t].Args) 2>&1 | ForEach-Object { "$_" })
            $code = $LASTEXITCODE; $how = $tries[$t].Text
            if ($code -in 0, 42, 65, 150 -or @(Get-NimbusDellUnavailableOptions $out @($o)).Count) { break }
        }
        if ($code -eq 0) { $set += "$o (cctk)"; & $Log "Dell BIOS: cctk --$o=Enabled$how (Microsoft third-party UEFI CA, for Azure Boot)"; continue }
        # 65 (150 from Dell Command | Configure 5.2, IMG0001365): it does not know the name (IMG0001212: MicrosoftUefiCa); it prints
        # every option it has, which shows IT the Secure Boot settings this Dell offers. Logged once.
        if ($code -in 65, 150) {
            $missing += $o
            if (-not $listed) { $listed = $true; $all = & $mask ($out -join ' '); & $Log "Dell BIOS: this Dell Command | Configure has no --$o; the options it lists: $($all.Substring(0, [Math]::Min(6000, $all.Length)))" }
            continue
        }
        if (@(Get-NimbusDellUnavailableOptions $out @($o)).Count) { $missing += $o; continue }
        $text = & $mask (($out | Select-Object -Last 2) -join ' ')
        # What the BIOS holds now and what Dell's help says the option takes (read only, no password).
        $now = & $mask (@(& $Cctk "--$o" 2>&1 | ForEach-Object { "$_" }) -join ' ')
        $help = & $mask (@(& $Cctk '-H' "--$o" 2>&1 | ForEach-Object { "$_" }) -join ' ')
        $failed += "$o ($code$(if ($text) { ": $text" })$(if ($now) { "; now: $($now.Substring(0, [Math]::Min(120, $now.Length)))" }))"
        & $Log "Dell BIOS: cctk --$o=Enabled$how refused ($code): $text; the BIOS now: $now; Dell's help: $($help.Substring(0, [Math]::Min(1500, $help.Length)))"
    }
    if (-not $set.Count) {
        $w = if ($Wmi) { & $Wmi (& $password) } else { Invoke-NimbusDellWmiCa -Password (& $password) -Log $Log }
        $set += @($w.Set); $failed += @($w.Failed | ForEach-Object { & $mask ([string]$_) })
    }
    $pwState.value = $null
    return @{ Set = $set; Missing = $missing; Failed = $failed }
}

function Invoke-NimbusLenovoThirdPartyCa {
    <# Lenovo's version of the Dell one: the setting a ThinkPad lists for Microsoft's third-party UEFI CA (its Lenovo_BiosSetting line, for
       example "Allow3rdPartyUEFICA,Disable;[Optional:Disable,Enable]") set to its enable value through Lenovo's BIOS WMI (SetBiosSetting,
       SaveBiosSettings), without and then with the supervisor password. Best effort: reported, never fails the BIOS step. The db changes
       at the next restart; the ready check proves it. -Apply is for tests (the settings and the password). Returns @{ Set; Missing; Failed }. #>
    param([Parameter(Mandatory)] [string] $Line, [scriptblock] $GetPassword = { $null }, [scriptblock] $Log = { }, [scriptblock] $Apply)
    $parts = $Line -split ',', 2
    $name = $parts[0].Trim()
    $value = $(if ($parts.Count -gt 1) { (($parts[1] -split ';')[0]).Trim() } else { '' })
    $opts = @(); if ($Line -match '\[Optional:([^\]]*)\]') { $opts = @($Matches[1] -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ }) }
    $on = @($opts | Where-Object { $_ -match '^(?i)enable' }) | Select-Object -First 1
    if (-not $on) { $on = 'Enable' }
    if ($value -match '^(?i)enable') { & $Log "Lenovo BIOS: $name is already $value"; return @{ Set = @("$name (already $value)"); Missing = @(); Failed = @() } }
    $run = if ($Apply) { $Apply } else {
        { param($settings, $pw)
            foreach ($c in (New-NimbusLenovoBiosPlan -Settings $settings -Password $pw)) {
                $wmi = Get-WmiObject -Namespace 'root\wmi' -Class $c.Class
                $r = if ($c.Argument) { $wmi.($c.Method)($c.Argument) } else { $wmi.($c.Method)() }
                if ([string]$r.return -ne 'Success') { throw "Lenovo BIOS $($c.Display) returned '$($r.return)'" }
            } } }
    $errors = @()
    foreach ($withPw in $false, $true) {
        $pw = if ($withPw) { & $GetPassword } else { $null }
        if ($withPw -and -not $pw) { break }
        try {
            & $run @{ $name = $on } $pw | Out-Null
            & $Log "Lenovo BIOS: $name set to $on$(if ($withPw) { ' with the supervisor password' }) (Microsoft third-party UEFI CA, for Azure Boot)"
            return @{ Set = @("$name (Lenovo BIOS WMI)"); Missing = @(); Failed = @() }
        }
        catch { $t = [string]$_.Exception.Message; if ($pw) { $t = $t.Replace([string]$pw, '***') }; $errors += $t }
        finally { $pw = $null }
    }
    & $Log "Lenovo BIOS: $name not set ($($errors -join '; ')); it holds $value and takes $($opts -join ', ')"
    return @{ Set = @(); Missing = @(); Failed = @("$name ($($errors -join '; ')); it holds $value") }
}

function Invoke-NimbusDellWmiCa {
    <# Dell's BIOS WMI interface (root\dcim\sysman\biosattributes, the one Intune's Dell BIOS policies and Dell's own scripts use), for
       the Microsoft UEFI CA when cctk sets none: every attribute named like UefiCa is read (what it holds and takes, logged), and each
       that is not Enabled is set to Enabled through BIOSAttributeInterface.SetAttribute, with the BIOS password when one is given
       (SecType 1, its UTF-8 bytes), then read back. Status 0 is success (1 failed, 2 invalid parameter, 3 access denied, 4 not
       supported, 5 memory error, 6 protocol error). -Attributes and -Invoke are for tests. Returns @{ Set; Failed }. #>
    param([string] $Password, [scriptblock] $Log = { }, $Attributes, [scriptblock] $Invoke)
    $out = @{ Set = @(); Failed = @() }
    $ns = 'root\dcim\sysman\biosattributes'
    $read = { if ($null -ne $Attributes) { @($Attributes) } else { @(Get-WmiObject -Namespace $ns -Class EnumerationAttribute -ErrorAction Stop) } }
    try { $all = & $read }
    catch { $out.Failed += "Dell BIOS WMI not available here ($($_.Exception.Message))"; & $Log "Dell BIOS WMI: not available here ($($_.Exception.Message))"; return $out }
    $ca = @($all | Where-Object { [string]$_.AttributeName -match '(?i)uefi_?ca' })
    if (-not $ca.Count) {
        $secure = @($all | Where-Object { [string]$_.AttributeName -match '(?i)secure|boot|ca$' } | ForEach-Object { "$($_.AttributeName)=$($_.CurrentValue)" })
        $out.Failed += 'Dell BIOS WMI has no Microsoft UEFI CA setting'
        & $Log "Dell BIOS WMI: no Microsoft UEFI CA setting; its Secure Boot and boot settings: $($secure -join ', ')"
        return $out
    }
    $codes = @{ 1 = 'failed'; 2 = 'invalid parameter'; 3 = 'access denied'; 4 = 'not supported'; 5 = 'memory error'; 6 = 'protocol error' }
    foreach ($a in $ca) {
        $name = [string]$a.AttributeName; $cur = [string]$a.CurrentValue; $possible = @($a.PossibleValue | ForEach-Object { [string]$_ })
        & $Log "Dell BIOS WMI: $name is $cur; it takes $($possible -join ', ')"
        if ($cur -eq 'Enabled') { $out.Set += "$name (already Enabled)"; continue }
        if ($possible.Count -and $possible -notcontains 'Enabled') { $out.Failed += "$name (WMI: does not take Enabled; it takes $($possible -join ', '))"; continue }
        try {
            $status = if ($Invoke) { & $Invoke $name $Password }
                else {
                    $bai = Get-WmiObject -Namespace $ns -Class BIOSAttributeInterface -ErrorAction Stop
                    $r = if ($Password) { $bytes = [Text.Encoding]::UTF8.GetBytes($Password); $bai.SetAttribute(1, $bytes.Length, $bytes, $name, 'Enabled') } else { $bai.SetAttribute(0, 0, 0, $name, 'Enabled') }
                    [int]$r.Status
                }
            if ([int]$status -eq 0) {
                $after = @(& $read | Where-Object { [string]$_.AttributeName -eq $name }) | Select-Object -First 1
                $out.Set += "$name (Dell BIOS WMI)"
                & $Log "Dell BIOS WMI: $name set to Enabled$(if ($Password) { ' with the BIOS password' }); it now reads $(if ($after) { [string]$after.CurrentValue } else { 'nothing' })"
            }
            else { $out.Failed += "$name (WMI $status$(if ($codes[[int]$status]) { ": $($codes[[int]$status])" }))"; & $Log "Dell BIOS WMI: $name refused, status $status $($codes[[int]$status])" }
        }
        catch { $out.Failed += "$name (WMI: $($_.Exception.Message))"; & $Log "Dell BIOS WMI: $name not set ($($_.Exception.Message))" }
    }
    return $out
}

function ConvertTo-NimbusHashtable($Object) {
    if ($null -eq $Object) { return @{} }
    if ($Object -is [hashtable]) { return $Object }
    $h = @{}; foreach ($p in $Object.PSObject.Properties) { $h[$p.Name] = [string]$p.Value }; return $h
}

function Invoke-NimbusBiosAttempts {
    <#
        Nick (2026-10-10): "Some machines have bios passwords some don't, so it should be try without first then use password if
        needed." Runs -Apply with no password; only when the BIOS refuses that, fetches the stored password (-GetPassword) and runs
        -Apply once more with it, so a device without a password never sees one. Returns @{ Done; PasswordUsed = 'none' | 'stored' }.
        Both refused throws with both reasons, or with one when they are the same (the password never appears in either).
    #>
    param([Parameter(Mandatory)] [scriptblock] $Apply, [Parameter(Mandatory)] [scriptblock] $GetPassword, [scriptblock] $Log = { }, [string] $Maker = 'The')
    $first = $null
    try { return @{ Done = @(& $Apply $null); PasswordUsed = 'none' } }
    catch { $first = $_.Exception.Message }
    $secretPw = & $GetPassword
    if (-not $secretPw) { throw "$Maker BIOS did not take the change without a password, and no BIOS password is stored to try: $first" }
    & $Log "$Maker BIOS did not take the change without a password ($first); trying the stored password"
    try { return @{ Done = @(& $Apply $secretPw); PasswordUsed = 'stored' } }
    catch {
        # The same failure both ways is not about the password (IMG0001365: cctk's usage error twice made one message of 1,500
        # characters that blamed the password); it is said once.
        $second = $_.Exception.Message
        if (($second -replace ' --ValSetupPwd=\*\*\*', '') -eq $first) { throw "$Maker BIOS did not take the change, with or without the stored password: $second" }
        throw "$Maker BIOS did not take the change without a password ($first) or with the stored password ($second)"
    }
    finally { $secretPw = $null }
}

function Get-NimbusLearnedBiosSkips {
    <# The plan's learned rules for this model (HANDOFF (58d): model.rules, kind bios-skip) that name one of -Names (case does not matter):
       @{ key; why; from } each, in the plan's own words. None when the plan has none. #>
    param($Plan, [string[]] $Names)
    $out = @()
    $rules = $(if ($Plan -and $Plan.model) { @($Plan.model.rules) } else { @() })
    foreach ($r in $rules) {
        if (-not $r -or [string]$r.kind -ne 'bios-skip' -or -not [string]$r.key) { continue }
        $hit = @($Names | Where-Object { $_ -ieq [string]$r.key }) | Select-Object -First 1
        if ($hit) { $out += @{ key = [string]$hit; why = [string]$r.why; from = [string]$r.from } }
    }
    return $out
}

function Invoke-NimbusBiosOneByOne {
    <#
        After the BIOS refused the settings together (cctk and Lenovo's WMI take all or none): each setting on its own, so one the
        BIOS will not take never keeps the others out. Without a password first, with the stored one (asked once) only when the BIOS
        refuses that. A stored password that never worked is offered at most -MaxPasswordFailures times, so a wrong one cannot lock
        the BIOS. -ApplyOne { param($name, $pw) } returns what it did, or throws. Returns @{ Done; Refused ("name (why)");
        RefusedNames; PasswordUsed = 'none' | 'stored' }. The password never appears in what it returns or logs.
    #>
    param([string[]] $Names, [Parameter(Mandatory)] [scriptblock] $ApplyOne, [scriptblock] $GetPassword = { $null }, [scriptblock] $Log = { },
          [string] $Maker = 'The', [int] $MaxPasswordFailures = 2)
    $oneDone = @(); $oneRefused = @(); $oneRefusedNames = @(); $pwWorked = $false; $pwFailures = 0
    $pwBox = @{ fetched = $false; value = $null }
    foreach ($oneName in @($Names | Where-Object { $_ })) {
        $oneWhy = $null
        try { $oneDone += @(& $ApplyOne $oneName $null); continue } catch { $oneWhy = $_.Exception.Message }
        if ($pwWorked -or $pwFailures -lt $MaxPasswordFailures) {
            if (-not $pwBox.fetched) { $pwBox.fetched = $true; $pwBox.value = & $GetPassword }
            if ($pwBox.value) {
                try { $oneDone += @(& $ApplyOne $oneName $pwBox.value); $pwWorked = $true; continue }
                catch {
                    if (-not $pwWorked) { $pwFailures++ }
                    $second = $_.Exception.Message
                    if (($second -replace ' --ValSetupPwd=\*\*\*', '' -replace ',\*\*\*,ascii,us', '') -ne $oneWhy) { $oneWhy = "$oneWhy; with the stored password: $second" }
                }
            }
        }
        if ($pwBox.value) { $oneWhy = $oneWhy.Replace([string]$pwBox.value, '***') }
        $oneRefused += "$oneName ($oneWhy)"; $oneRefusedNames += $oneName
        & $Log "$Maker BIOS: $oneName not taken, left as it was: $oneWhy"
    }
    $pwBox.value = $null
    return @{ Done = $oneDone; Refused = $oneRefused; RefusedNames = $oneRefusedNames; PasswordUsed = $(if ($pwWorked) { 'stored' } else { 'none' }) }
}

function Invoke-StepBiosSettings($Step, $Context) {
    Assert-NimbusWinPE
    <#
        Nick (2026-11-19): "We shouldn't be constantly having bios errors. The idea is to almost NEVER have an image in a skip step
        state." Every IT stop in 96 real jobs (IMG0001000 to 1390) was this step: IMG0001275 (Lenovo), 1365, 1376, 1379, 1381 (Dell Pro 5
        14). So BIOS settings never stop imaging: what the BIOS takes is set (one by one when it refuses them together), what it does
        not take is named on the timeline (Data.refused, Data.notApplied) and the job carries on. A refusal is not tried again by
        waiting (60 s, 300 s: the BIOS answers the same), since the step no longer throws for it. A cancel at the device still ends the
        job, and params.required (the sequence insists on the BIOS) still stops it as before.
    #>
    if ([bool](Get-NimbusParam $Step 'required' $false)) { return Invoke-NimbusBiosSettingsCore $Step $Context }
    try { return Invoke-NimbusBiosSettingsCore $Step $Context }
    catch {
        if ($_.Exception.Data -and $_.Exception.Data['NimbusCancelled']) { throw }
        $why = $_.Exception.Message
        & $Context.Log "BIOS settings not applied; imaging carries on (the BIOS is as it was): $why"
        return @{ Message = "BIOS settings not applied, imaging carries on (the BIOS is as it was; IT can set it later): $why"
            Data = @{ notApplied = $true; carriedOn = $true; error = $why }; Friendly = 'BIOS settings left as they were'; GateDetail = 'Left as they were' }
    }
}

function Invoke-NimbusBiosSettingsCore($Step, $Context) {
    # Defaults, settings and passwords for the device's maker, as the task sequence says. Other
    # makers (and VMs) skip, unless the step says the BIOS must be handled. Passwords are job
    # secrets: never logged, never posted, masked in every message.
    $cs = Get-CimInstance Win32_ComputerSystem
    $vendor = Get-NimbusBiosVendor $cs.Manufacturer
    $p = if ($vendor) { Get-NimbusParam $Step $vendor $null } else { $null }
    if (-not $p) {
        if ([bool](Get-NimbusParam $Step 'required' $false)) { throw "No BIOS settings in this task sequence for $($cs.Manufacturer)" }
        return @{ Message = "No BIOS settings for $($cs.Manufacturer); skipped"; Data = @{ skipped = $true }; Friendly = 'This model needs no BIOS changes'; GateDetail = 'None needed for this model' }
    }
    $secret = { param($name) if ($name) { [string](Get-NimbusJobSecret $Context $name).value } else { $null } }
    $settings = ConvertTo-NimbusHashtable $p.settings
    # Learned for this model (HANDOFF (58d), Nick: "Smart systems are the future ... it has to document clearly"): a setting a past job of
    # this model refused is left out up front, and the step says which rule did it and where it was learned (Get-NimbusLearnedBiosSkips).
    $learned = @(Get-NimbusLearnedBiosSkips -Plan $Context.Plan -Names @($settings.Keys))
    foreach ($r in $learned) { [void]$settings.Remove([string]$r.key) }
    if ($learned.Count) { & $Context.Log "BIOS: left out as learned for this model: $(@($learned | ForEach-Object { "$($_.key) ($($_.why))" }) -join '; ')" }
    $done = @(); $used = 'none'; $lenovoPick = $null
    # Settings the BIOS would not take even on their own (Invoke-NimbusBiosOneByOne): named, left as they were, the job carries on.
    $refused = @(); $refusedNames = @()
    # Without a password first, the stored one only when the BIOS asks for it (Invoke-NimbusBiosAttempts).
    $getPw = { & $secret $p.passwordSecret }
    $noteParts = @()
    # The Azure Boot loader needs Microsoft's third-party UEFI CA in the Secure Boot db (Get-NimbusSecureBootTrust): a Dell turns it on
    # here when it lacks it, the job writes the Azure Boot entry, and the sequence has not opted out (NimbusAllowThirdPartyCA false).
    $caWanted = $false
    $caState = @{}
    try {
        if ((Get-NimbusAzureBootPlan $Context.Variables).wanted -and -not ($Context.Variables -and [string]$Context.Variables['NimbusAllowThirdPartyCA'] -match '^(false|0|no)$')) {
            $trust = if ($Context.SecureBootTrust) { $Context.SecureBootTrust } else { Get-NimbusSecureBootTrust }
            $caState.Before = $trust
            $caWanted = [bool]($trust.known -and $trust.secureBoot -and -not $trust.loaderTrusted)
        }
    }
    catch { & $Context.Log "BIOS: Secure Boot trust not checked ($($_.Exception.Message))" }
    if ($vendor -eq 'lenovo') {
        # Read first (no password needed): only settings this model has and that differ get written.
        $current = @(Get-WmiObject -Namespace 'root\wmi' -Class 'Lenovo_BiosSetting' | ForEach-Object { [string]$_.CurrentSetting } | Where-Object { $_ })
        if ($caWanted) {
            # The model's own name for it (newer ThinkPads: "Allow Microsoft 3rd Party UEFI CA"), set through Lenovo's BIOS WMI (best effort).
            $caLine = @($current | Where-Object { $_ -match '^[^,]*(3rd|Third)\s*Party[^,]*,' }) | Select-Object -First 1
            if ($caLine) { $caState.Result = Invoke-NimbusLenovoThirdPartyCa -Line ([string]$caLine) -GetPassword $getPw -Log $Context.Log }
            else { $caState.Lenovo = 'none found'; & $Context.Log 'Lenovo BIOS: Secure Boot does not trust the Microsoft third-party UEFI CA (Azure Boot) and this model lists no setting for it' }
        }
        # The model's own values for each setting it has (a ThinkCentre spells them otherwise than a ThinkPad), best effort.
        $script:LenovoSelections = $null
        $pick = Select-NimbusLenovoBiosChanges -Wanted $settings -Current $current -LoadDefaults ([bool]$p.loadDefaults) -GetChoices { param($n) Get-NimbusLenovoBiosChoices $n }
        $lenovoPick = $pick
        if ($pick.Missing.Count) { & $Context.Log "Lenovo BIOS: not on this model, skipped: $($pick.Missing -join ', ')" }
        if ($pick.NotOffered.Count) { & $Context.Log "Lenovo BIOS: a value this model does not offer, skipped: $($pick.NotOffered -join '; ')" }
        if ($pick.ReadOnly.Count) { & $Context.Log "Lenovo BIOS: shown but not changeable on this model, skipped: $($pick.ReadOnly -join ', ')" }
        if ($pick.Same.Count) { & $Context.Log "Lenovo BIOS: already set: $($pick.Same -join ', ')" }
        if ($pick.Missing.Count) { $noteParts += "$($pick.Missing.Count) not on this model ($($pick.Missing -join ', '))" }
        if ($pick.NotOffered.Count) { $noteParts += "$($pick.NotOffered.Count) with a value this model does not offer ($($pick.NotOffered -join '; '))" }
        if ($pick.ReadOnly.Count) { $noteParts += "$($pick.ReadOnly.Count) not changeable on this model ($($pick.ReadOnly -join ', '))" }
        if ($pick.Same.Count) { $noteParts += "$($pick.Same.Count) already set" }
        $wantedCount = $settings.Count
        $settings = $pick.Change
        if (-not $settings.Count -and -not $p.loadDefaults) {
            $why = if ($noteParts) { $noteParts -join '; ' } else { 'nothing to change' }
            $caNote = if ($caState.Result -and @($caState.Result.Set).Count) { "; Secure Boot allows the Microsoft third-party UEFI CA after the restart, for Azure Boot ($(@($caState.Result.Set) -join ', '))" }
                elseif ($caState.Result) { "; Azure Boot will not start on this device: the BIOS took no Microsoft third-party UEFI CA setting ($(@($caState.Result.Failed) -join '; '))" }
                elseif ($caState.Lenovo) { '; Azure Boot will not start on this device: Secure Boot does not trust the Microsoft third-party UEFI CA and this model lists no setting for it' } else { '' }
            $learnNote = $(if ($learned.Count) { "; left out as learned for this model: $(@($learned | ForEach-Object { "$($_.key)$(if ($_.from) { " (learned from $($_.from))" })" }) -join ', ')" } else { '' })
            return @{ Message = "lenovo BIOS: nothing to write ($why)$learnNote$caNote"; Data = @{ vendor = $vendor; actions = @(); password = 'none'; skipped = $pick.Missing; notOnModel = $pick.Missing; notOffered = $pick.NotOffered; readOnly = $pick.ReadOnly; same = $pick.Same; thirdPartyCa = $caState.Result; learnedSkipped = @($learned) }
                      Friendly = "BIOS already as wanted ($wantedCount settings checked)"; GateDetail = 'Already as wanted' }
        }
        $apply = {
            param($pw)
            foreach ($c in (New-NimbusLenovoBiosPlan -Settings $settings -LoadDefaults ([bool]$p.loadDefaults) -Password $pw)) {
                $wmi = Get-WmiObject -Namespace 'root\wmi' -Class $c.Class
                $r = if ($c.Argument) { $wmi.($c.Method)($c.Argument) } else { $wmi.($c.Method)() }
                if ([string]$r.return -ne 'Success') { throw "Lenovo BIOS $($c.Display) returned '$($r.return)'" }
                & $Context.Log "Lenovo BIOS: $($c.Display)"
                $c.Display
            }
        }
        try { $a = Invoke-NimbusBiosAttempts -Apply $apply -GetPassword $getPw -Log $Context.Log -Maker 'Lenovo' }
        catch {
            # One the BIOS will not take (IMG0001275: SecureBoot 'Invalid Parameter') keeps none of the others out.
            $batchWhy = $_.Exception.Message
            & $Context.Log "Lenovo BIOS: the settings together were not taken ($batchWhy); setting each on its own"
            $a = Invoke-NimbusBiosOneByOne -Names @($settings.Keys | Sort-Object) -GetPassword $getPw -Log $Context.Log -Maker 'Lenovo' -ApplyOne {
                param($name, $pw)
                foreach ($c in (New-NimbusLenovoBiosPlan -Settings @{ $name = $settings[$name] } -Password $pw)) {
                    $wmi = Get-WmiObject -Namespace 'root\wmi' -Class $c.Class
                    $r = if ($c.Argument) { $wmi.($c.Method)($c.Argument) } else { $wmi.($c.Method)() }
                    if ([string]$r.return -ne 'Success') { throw "Lenovo BIOS $($c.Display) returned '$($r.return)'" }
                    & $Context.Log "Lenovo BIOS: $($c.Display)"
                    if ($c.Method -eq 'SetBiosSetting') { $c.Display }
                }
            }
            if (-not @($a.Done).Count) { throw $batchWhy }
            $refused = @($a.Refused); $refusedNames = @($a.RefusedNames)
        }
        $done = $a.Done; $used = $a.PasswordUsed
    }
    else {
        # Dell Command | Configure for WinPE (the x86_64 folder, zipped) from the task sequence.
        $tool = $p.tool
        if (-not $tool -or -not $tool.url) {
            # Until the tool is in the Content Library a Dell skips this step and says why, unless the step says the BIOS must be handled.
            if ([bool](Get-NimbusParam $Step 'required' $false)) { throw 'Dell BIOS settings need params.dell.tool (url and sha256 of Dell Command | Configure)' }
            return @{ Message = 'BIOS settings skipped: Dell tool not set'; Data = @{ skipped = $true }; Friendly = 'BIOS settings skipped: Dell tool not set'; GateDetail = 'Skipped: Dell tool not set' }
        }
        $dir = Join-Path $env:TEMP 'NimbusDcc'
        $zip = Join-Path $env:TEMP 'NimbusDcc.zip'
        Save-NimbusFile -Uri $tool.url -Path $zip -Sha256 $tool.sha256 | Out-Null
        Expand-NimbusZip $zip $dir | Out-Null
        $cctk = Get-ChildItem $dir -Recurse -Filter 'cctk.exe' | Select-Object -First 1
        $hapi = Get-ChildItem $dir -Recurse -Filter 'hapint64.exe' | Select-Object -First 1
        if (-not $cctk) { throw 'The Dell tool package has no cctk.exe' }
        # Dell Command | Configure 5.x has no hapint64.exe: its HAPI lives in dchapi64.dll beside cctk.exe. Older packages install the driver first.
        if ($hapi) { Invoke-NimbusExe $hapi.FullName @('-i', '-k', 'C-C-T-K', '-p', ($hapi.DirectoryName + '\')) 'Dell HAPI driver' | Out-Null }
        $defaultsOption = if ($p.defaultsOption) { [string]$p.defaultsOption } else { '--sysdefaults=reset' }
        $dellMissing = New-Object 'System.Collections.Generic.List[string]'
        $runDell = {
            param($pw, $current, $state)
            $plan = if ($state -eq 'first') { New-NimbusDellBiosPlan -Password $pw -PasswordState none }
                else { New-NimbusDellBiosPlan -Settings $settings -LoadDefaults ([bool]$p.loadDefaults) -DefaultsOption $defaultsOption -Password $pw -CurrentPassword $current -PasswordState $state }
            foreach ($run in $plan) {
                if ($run.Names) {
                    $shown = Invoke-NimbusDellSettingsRun -Cctk $cctk.FullName -Run $run -Settings $settings -Unavailable $dellMissing -Secrets @($pw, $current) -Log $Context.Log
                    if ($shown) { & $Context.Log "Dell BIOS: $shown"; $shown }
                    continue
                }
                $out = & $cctk.FullName @($run.Args) 2>&1 | ForEach-Object { "$_" }
                $code = $LASTEXITCODE
                if ($code -ne 0) {
                    $text = (($out | Select-Object -Last 3) -join ' ')
                    foreach ($s in @($pw, $current) | Where-Object { $_ }) { $text = $text.Replace($s, '***') }
                    throw "Dell BIOS $($run.Display) failed ($code): $text"
                }
                & $Context.Log "Dell BIOS: $($run.Display)"
                $run.Display
            }
        }
        # Microsoft's third-party UEFI CA first, before any other BIOS change in this session (IMG0001212 refused it right after them).
        if ($caWanted) {
            $caPw = { if ($p.passwordState -or $p.currentPasswordSecret) { & $secret $(if ($p.currentPasswordSecret) { $p.currentPasswordSecret } else { $p.passwordSecret }) } else { & $getPw } }
            $caState.Result = Invoke-NimbusDellThirdPartyCa -Cctk $cctk.FullName -GetPassword $caPw -Log $Context.Log
        }
        if ($p.passwordState -or $p.currentPasswordSecret) {
            # A sequence that manages the setup password itself (sets a first one, or changes it) keeps doing so.
            $pw = & $secret $p.passwordSecret
            $current = if ($p.currentPasswordSecret) { & $secret $p.currentPasswordSecret } else { $pw }
            $done = @(& $runDell $pw $current $(if ($p.passwordState) { [string]$p.passwordState } else { 'current' }))
            $used = 'managed'
        }
        else {
            try { $a = Invoke-NimbusBiosAttempts -Apply { param($pw) & $runDell $pw $pw 'current' } -GetPassword $getPw -Log $Context.Log -Maker 'Dell' }
            catch {
                # cctk applies none when it refuses one (IMG0001365/1376/1379/1381): each on its own, so the rest are still set.
                $batchWhy = $_.Exception.Message
                & $Context.Log "Dell BIOS: the settings together were not taken ($batchWhy); setting each on its own"
                $a = Invoke-NimbusBiosOneByOne -Names @($settings.Keys | Where-Object { -not $dellMissing.Contains([string]$_) } | Sort-Object) -GetPassword $getPw -Log $Context.Log -Maker 'Dell' -ApplyOne {
                    param($name, $pw)
                    $onePlan = New-NimbusDellBiosPlan -Settings @{ $name = $settings[$name] } -Password $pw -CurrentPassword $pw -PasswordState current
                    foreach ($run in $onePlan) {
                        if (-not $run.Names) { continue }
                        $shown = Invoke-NimbusDellSettingsRun -Cctk $cctk.FullName -Run $run -Settings $settings -Unavailable $dellMissing -Secrets @($pw) -Log $Context.Log
                        if ($shown) { & $Context.Log "Dell BIOS: $shown"; $shown }
                    }
                }
                if (-not @($a.Done).Count -and -not $dellMissing.Count) { throw $batchWhy }
                $refused = @($a.Refused); $refusedNames = @($a.RefusedNames)
            }
            $done = $a.Done; $used = $a.PasswordUsed
            # Accepted with no password: this Dell has none yet, so it gets the stored one last, as SCCM's SetDellBIOSPassword step did.
            # Not after a refusal: a Dell that refused a setting without a password may well have one already.
            if ($used -eq 'none' -and [bool]$p.setPasswordIfNone -and -not $refused.Count) {
                try {
                    $first = & $getPw
                    if (-not $first) { throw 'none is stored to set' }
                    $done += @(& $runDell $first $null 'first'); $used = 'first'
                }
                catch { $refused += "BIOS password not set ($($_.Exception.Message))"; & $Context.Log "Dell BIOS: the stored BIOS password was not set: $($_.Exception.Message)" }
                finally { $first = $null }
            }
        }
    }
    $pw = $null; $current = $null
    if ($caState.Result -and @($caState.Result.Set).Count) { $done = @($done) + @($caState.Result.Set | ForEach-Object { "Microsoft UEFI CA Enabled: $_" }) }
    $count = $settings.Count
    # Settings this model does not have (a Dell Pro 5 14 has no TpmActivation): the rest were set, and the step says which.
    $missing = @(if ($null -ne $dellMissing) { $dellMissing })
    if ($missing.Count) { $count -= $missing.Count; $noteParts = @($noteParts | Where-Object { $_ }) + @("not on this model: $($missing -join ', ')") }
    $count -= @($refusedNames | Where-Object { $missing -notcontains $_ }).Count
    if ($refused.Count) {
        $leftNames = @($refused | ForEach-Object { ([string]$_ -split ' [(]', 2)[0] }) -join ', '
        $noteParts = @($noteParts | Where-Object { $_ }) + @("left as they were: $leftNames")
    }
    $words = if ($p.loadDefaults -and $count) { "Applied the BIOS defaults and $count setting$(if ($count -ne 1) { 's' })" } elseif ($p.loadDefaults) { 'Applied the BIOS defaults' } else { "Applied $count BIOS setting$(if ($count -ne 1) { 's' })" }
    $how = switch ($used) { 'none' { 'no BIOS password needed' } 'stored' { 'with the stored BIOS password' } 'first' { 'had no BIOS password, the stored one is now set' } default { 'BIOS password set as the sequence says' } }
    if ($noteParts) { $words += " ($($noteParts -join '; '))" }
    # Microsoft's third-party UEFI CA for the Azure Boot loader: what the BIOS took, or plainly why Azure Boot will not start here.
    $caText = ''; $caData = $null
    if ($caState.Result) {
        $r = $caState.Result
        $caData = @{ set = @($r.Set); notOnModel = @($r.Missing); refused = @($r.Failed) }
        $caText = if (@($r.Set).Count) { "; Secure Boot allows the Microsoft third-party UEFI CA after the restart, for Azure Boot ($(@($r.Set) -join ', '))" }
            else { "; Azure Boot will not start on this device: Secure Boot does not trust the Microsoft third-party UEFI CA and this BIOS took no setting for it ($((@(@($r.Missing) | ForEach-Object { "$_ not on this model" }) + @($r.Failed)) -join '; '))" }
    }
    elseif ($caState.Lenovo) {
        $caData = @{ lenovoSetting = $caState.Lenovo }
        $caText = "; Azure Boot will not start on this device yet: Secure Boot does not trust the Microsoft third-party UEFI CA (this model's setting: $($caState.Lenovo))"
    }
    elseif ($caState.Before -and $caState.Before.known) { $caData = @{ alreadyTrusted = [bool]$caState.Before.loaderTrusted } }
    if ($caText) { $words += $(if ($caState.Result -and @($caState.Result.Set).Count) { '; Azure Boot allowed' } else { '; Azure Boot cannot start here' }) }
    # Lenovo's skipped settings (IMG0001275): already left out of the count, said in the words, and in the data as for Dell.
    $data = @{ vendor = $vendor; actions = $done; password = $used; notOnModel = $missing; thirdPartyCa = $caData }
    $refusedText = ''
    if ($refused.Count) { $data.refused = @($refused); $data.carriedOn = $true; $refusedText = "; not taken, left as they were (imaging carries on): $($refused -join '; ')" }
    if ($learned.Count) {
        $data.learnedSkipped = @($learned)
        $refusedText += "; left out as learned for this model: $(@($learned | ForEach-Object { "$($_.key)$(if ($_.from) { " (learned from $($_.from))" })" }) -join ', ')"
    }
    $lenovoNote = ''
    if ($lenovoPick) {
        $data.notOnModel = @($lenovoPick.Missing); $data.notOffered = @($lenovoPick.NotOffered); $data.readOnly = @($lenovoPick.ReadOnly); $data.same = @($lenovoPick.Same)
        $lenovoNote = (@($(if ($lenovoPick.Missing.Count) { "not on this model: $($lenovoPick.Missing -join ', ')" }), $(if ($lenovoPick.NotOffered.Count) { "a value this model does not offer: $($lenovoPick.NotOffered -join '; ')" }),
            $(if ($lenovoPick.ReadOnly.Count) { "not changeable on this model: $($lenovoPick.ReadOnly -join ', ')" })) | Where-Object { $_ }) -join '; '
        if ($lenovoNote) { $lenovoNote = "; $lenovoNote" }
    }
    return @{ Message = "$vendor BIOS ($how): $($done -join '; ')$(if ($missing.Count) { "; not on this model: $($missing -join ', ')" })$lenovoNote$refusedText$caText"
        Data = $data; Friendly = $words; GateDetail = $(if ($refused.Count) { 'Applied what this BIOS takes' } else { 'Applied; takes effect at the restart' }) }
}
#endregion

#region Generic steps: registry, scripts, built-in apps (anything a task sequence needs to change)
function ConvertTo-NimbusRegistryTarget([string] $Key, [bool] $Offline, [string] $WindowsDrive) {
    <#
        Where a task sequence registry key lives. Roots: HKLM\SOFTWARE, HKLM\SYSTEM and HKDU (the
        default user profile, so every new account gets it). In the boot image the applied
        Windows' hive files are loaded under HKLM\NimbusOffline_*; at first boot HKLM is the live
        registry and HKDU is the default user's hive file. Offline SYSTEM has no CurrentControlSet:
        it is ControlSet001.
    #>
    $k = ($Key -replace '^HKEY_LOCAL_MACHINE', 'HKLM' -replace '^HKLM:', 'HKLM' -replace '^(HKCU|HKEY_CURRENT_USER|HKU\\\.DEFAULT)', 'HKDU').TrimEnd('\')
    if ($k -match '^HKLM\\(SOFTWARE|SYSTEM)(\\.*)?$') { $hive = $Matches[1].ToUpperInvariant(); $rest = $Matches[2] }
    elseif ($k -match '^HKDU(\\.*)?$') { $hive = 'DEFAULTUSER'; $rest = $Matches[1] }
    else { throw "Registry key '$Key' is not under HKLM\SOFTWARE, HKLM\SYSTEM or HKDU (the default user)" }
    $rest = [string]$rest
    if ($hive -eq 'DEFAULTUSER') {
        $file = $WindowsDrive.TrimEnd('\') + '\Users\Default\NTUSER.DAT'
        return @{ Hive = $hive; File = $file; Mount = 'HKLM\NimbusDefaultUser'; Path = 'HKLM:\NimbusDefaultUser' + $rest }
    }
    if (-not $Offline) { return @{ Hive = $hive; File = $null; Mount = $null; Path = "HKLM:\$hive$rest" } }
    if ($hive -eq 'SYSTEM') { $rest = $rest -replace '^\\CurrentControlSet', '\ControlSet001' }
    return @{ Hive = $hive; File = ($WindowsDrive.TrimEnd('\') + "\Windows\System32\config\$hive"); Mount = "HKLM\NimbusOffline_$hive"; Path = "HKLM:\NimbusOffline_$hive$rest" }
}

function ConvertTo-NimbusRegistryData([string] $Type, $Value) {
    switch ($Type) {
        'DWord' { return [int]$Value }
        'QWord' { return [long]$Value }
        'MultiString' { return [string[]]@($Value) }
        'Binary' { if ($Value -is [string]) { return [byte[]]@(($Value -replace '[^0-9A-Fa-f]', '') -split '(..)' | Where-Object { $_ } | ForEach-Object { [Convert]::ToByte($_, 16) }) }; return [byte[]]@($Value) }
        default { return [string]$Value }
    }
}

function Invoke-StepRegistry($Step, $Context) {
    Assert-NimbusPhase $Context
    # Registry values from the task sequence: params.values = [{ key, name, type, value } or
    # { key, name, delete: true }]. In the boot image they go into the applied Windows before it
    # ever starts; at first boot into the running one. Types: String, ExpandString, DWord, QWord,
    # MultiString, Binary.
    $offline = -not $Context.FirstBoot
    if ($offline -and -not $Context.Target) { throw 'registry in the boot image runs after the partition and Windows steps' }
    $win = if ($offline) { $Context.Target.Windows } else { $env:SystemDrive }
    $values = @(Get-NimbusParam $Step 'values' @())
    if (-not $values.Count) { throw 'registry needs params.values' }
    $mounted = @()
    $done = 0
    try {
        foreach ($v in $values) {
            $t = ConvertTo-NimbusRegistryTarget -Key ([string]$v.key) -Offline $offline -WindowsDrive $win
            if ($t.Mount -and $mounted -notcontains $t.Mount) {
                Invoke-NimbusExe 'reg.exe' @('load', $t.Mount, $t.File) "Loading the $($t.Hive) hive" | Out-Null
                $mounted += $t.Mount
            }
            if ($v.delete) { Remove-ItemProperty -Path $t.Path -Name ([string]$v.name) -ErrorAction SilentlyContinue }
            else {
                $type = if ($v.type) { [string]$v.type } else { 'String' }
                if (-not (Test-Path $t.Path)) { New-Item -Path $t.Path -Force | Out-Null }
                New-ItemProperty -Path $t.Path -Name ([string]$v.name) -Value (ConvertTo-NimbusRegistryData $type $v.value) -PropertyType $type -Force | Out-Null
            }
            $done++
        }
    }
    finally {
        # A hive stays locked while anything holds a key from it.
        [gc]::Collect(); [gc]::WaitForPendingFinalizers()
        foreach ($m in $mounted) {
            for ($i = 0; $i -lt 5; $i++) { & reg.exe unload $m 2>&1 | Out-Null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep -Milliseconds 500 }
        }
    }
    $where = if ($offline) { 'in the new Windows' } else { 'in Windows' }
    return @{ Message = "Applied $done company setting$(if ($done -ne 1) { 's' }) to Windows"; Data = @{ count = $done; offline = [bool]$offline }
        Friendly = "Applied $done setting$(if ($done -ne 1) { 's' }) $where" }
}

function ConvertTo-NimbusScriptArguments($Arguments) {
    # Named parameters for the script, quoted for powershell.exe -File.
    if ($null -eq $Arguments) { return '' }
    if ($Arguments -is [string]) { return $Arguments }
    $pairs = if ($Arguments -is [System.Collections.IDictionary]) { $Arguments.GetEnumerator() | ForEach-Object { @($_.Key, $_.Value) } }
             else { $Arguments.PSObject.Properties | ForEach-Object { @($_.Name, $_.Value) } }
    $out = @()
    for ($i = 0; $i -lt @($pairs).Count; $i += 2) {
        $name = [string]@($pairs)[$i]; $value = @($pairs)[$i + 1]
        if ($name -notmatch '^[A-Za-z_]\w*$') { throw "Script argument name '$name' is not valid" }
        if ($value -is [bool]) { $out += $(if ($value) { "-$name" } else { "-$($name):`$false" }) }
        else { $out += ('-{0} "{1}"' -f $name, ([string]$value).Replace('"', '\"')) }
    }
    return ($out -join ' ')
}

function Invoke-StepRunScript($Step, $Context) {
    Assert-NimbusPhase $Context
    # A PowerShell script from the task sequence: HTTPS with a pinned SHA-256, run hidden (never a
    # window) with params.arguments, and with the task sequence variables as NIMBUS_<Name>
    # environment variables. Exit codes in params.successCodes pass (default 0 and 3010). A line
    # "NIMBUS-SET Name=Value" in its output sets a variable for later steps.
    $script = Get-NimbusParam $Step 'script' $null
    if (-not $script -or -not $script.url -or -not $script.sha256) { throw 'run-script needs params.script with url and sha256' }
    $name = [IO.Path]::GetFileName(([Uri]$script.url).AbsolutePath)
    if ($name -notmatch '\.ps1$') { $name = 'script.ps1' }
    # In the background at first boot (Test-NimbusScriptInBackground: the BitLocker script): started here, the next steps run meanwhile,
    # and the engine waits for it at the ready check (Complete-NimbusBackgroundStep), where its exit code decides as below. One run at a
    # time: a run still going from before (an earlier pass of the engine) is the one waited for.
    $inBackground = Test-NimbusScriptInBackground $Step $Context
    if ($inBackground) {
        if (-not ($Context.BackgroundRuns -is [hashtable])) { $Context.BackgroundRuns = @{} }
        $prev = $Context.BackgroundRuns[[string]$Step.id]
        if ($prev -and -not $prev.Process.HasExited) {
            return @{ Pending = $true; Message = "$name still runs in the background (process $($prev.Process.Id)); the ready check waits for it and its exit code decides"
                Data = @{ script = $name; background = $true }; Friendly = "$($Step.name) carries on in the background" }
        }
    }
    $file = Join-Path (Join-Path $env:TEMP ('NimbusScript-' + $Step.id)) $name
    Save-NimbusFile -Uri $script.url -Path $file -Sha256 $script.sha256 | Out-Null
    $timeout = [int](Get-NimbusParam $Step 'timeoutMinutes' 30)
    $codes = @(@(Get-NimbusParam $Step 'successCodes' @(0, 3010)) | ForEach-Object { [int]$_ })
    $psi = New-Object Diagnostics.ProcessStartInfo "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $psi.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" {1}' -f $file, (ConvertTo-NimbusScriptArguments (Get-NimbusParam $Step 'arguments' $null))
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    if ($Context.Variables) {
        foreach ($k in $Context.Variables.Keys) {
            $v = $Context.Variables[$k]
            if ($null -eq $v -or $k -notmatch '^[\w.]+$') { continue }
            $psi.EnvironmentVariables["NIMBUS_$k"] = $(if ($v -is [System.Collections.IList] -and $v -isnot [string]) { (@($v) -join ';') } else { [string]$v })
        }
    }
    $psi.EnvironmentVariables['NIMBUS_ENGINE'] = [string]$Context.EngineDir
    $psi.EnvironmentVariables['NIMBUS_WINDOWS'] = $(if ($Context.FirstBoot) { $env:SystemDrive } elseif ($Context.Target) { $Context.Target.Windows } else { '' })
    # A BitLocker script in the background may still run at Ready (Ready waits only until BitLocker is on and encrypting), so it runs with
    # its output and exit code in files the ready watch can read after this process has ended (Start-NimbusScriptRunToFile).
    if ($inBackground -and (Test-NimbusBitLockerScriptStep $Step)) { $run = Start-NimbusScriptRunToFile $psi $name $timeout $codes -Dir (Join-Path $env:ProgramData ('Nimbus\Scripts\' + $Step.id)) }
    else { $run = Start-NimbusScriptRun $psi $name $timeout $codes }
    if ($inBackground) {
        $Context.BackgroundRuns[[string]$Step.id] = $run
        & $Context.Log "$name started in the background (process $($run.Process.Id)); the next steps run meanwhile and the ready check waits for it"
        return @{ Pending = $true; Message = "$name started in the background (process $($run.Process.Id)); the next steps run meanwhile, and the ready check waits for it and its exit code decides"
            Data = @{ script = $name; background = $true }; Friendly = "Started $($Step.name) in the background" }
    }
    return (Complete-NimbusScriptRun $run $Context)
}

function Test-NimbusScriptInBackground($Step, $Context) {
    <# Whether a run-script step starts in the background at first boot (Nick, 2026-11-12: "These imaging times are horrible"; the company
       BitLocker script took 274 s of IMG0001294's 30 minutes, then the ready check waited 272 s more): params.background (true or false)
       decides; without it, a BitLocker script does (its file or step name says BitLocker), unless NimbusBitLockerWait=true. Never in the
       boot image, nor for the step the engine runs again in the foreground after a failure (Context.Foreground). #>
    if (-not $Context -or -not $Context.FirstBoot) { return $false }
    if ($Context.Foreground -and [string]$Context.Foreground -eq [string]$Step.id) { return $false }
    $b = Get-NimbusParam $Step 'background' $null
    if ($null -ne $b -and "$b" -ne '') { return ([string]$b -match '^(true|1|yes)$') }
    if ($Context.Variables -and [string]$Context.Variables['NimbusBitLockerWait'] -match '^(true|1|yes)$') { return $false }
    return (Test-NimbusBitLockerScriptStep $Step)
}

function Test-NimbusBitLockerScriptStep($Step) {
    # Whether a run-script step is a BitLocker script: its file or its step name says BitLocker (the company's Enable-CompanyBitLocker.ps1).
    $file = ''
    try { $s = Get-NimbusParam $Step 'script' $null; if ($s -and $s.url) { $file = [IO.Path]::GetFileName(([Uri][string]$s.url).AbsolutePath) } } catch { }
    return ("$file $($Step.name) $($Step.title)" -match '(?i)bitlocker')
}

function Start-NimbusScriptRun($Psi, [string] $Name, [int] $TimeoutMinutes, [int[]] $Codes) {
    # A run-script step's script started (no window), its output read as it comes. Complete-NimbusScriptRun waits for it.
    $p = [Diagnostics.Process]::Start($Psi)
    return @{ Process = $p; Stdout = $p.StandardOutput.ReadToEndAsync(); Stderr = $p.StandardError.ReadToEndAsync(); Name = $Name
        Started = Get-Date; TimeoutMinutes = $TimeoutMinutes; Codes = @($Codes) }
}

function Start-NimbusScriptRunToFile($Psi, [string] $Name, [int] $TimeoutMinutes, [int[]] $Codes, [Parameter(Mandatory)] [string] $Dir) {
    <# A run-script step's script started so it can outlive this process (a BitLocker script Ready did not wait for; the ready watch, another
       process, reads how it ended): through run.cmd in -Dir, its output into out.txt and its exit code into exitcode.txt, no pipes to this
       process. The output can hold a BitLocker recovery password: whoever reads it masks it and removes -Dir (Read-NimbusScriptFiles).
       Returns the run as Start-NimbusScriptRun does, plus OutFile, CodeFile and Dir. #>
    if (Test-Path -LiteralPath $Dir) { Remove-Item -LiteralPath $Dir -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    $out = Join-Path $Dir 'out.txt'; $code = Join-Path $Dir 'exitcode.txt'; $cmd = Join-Path $Dir 'run.cmd'
    # In a .cmd file a % starts a variable: the command line's own are doubled. The exit code line is read after the script has ended.
    $line = ('"{0}" {1}' -f $Psi.FileName, $Psi.Arguments).Replace('%', '%%')
    [IO.File]::WriteAllText($cmd, ("@echo off`r`n{0} > ""{1}"" 2>&1`r`n> ""{2}"" echo %errorlevel%`r`n" -f $line, $out, $code), (New-Object Text.ASCIIEncoding))
    $Psi.FileName = Join-Path $env:SystemRoot 'System32\cmd.exe'
    $Psi.Arguments = '/d /s /c ""' + $cmd + '""'
    $Psi.UseShellExecute = $false; $Psi.CreateNoWindow = $true; $Psi.RedirectStandardOutput = $false; $Psi.RedirectStandardError = $false
    $p = [Diagnostics.Process]::Start($Psi)
    $startedAt = $null; try { $startedAt = $p.StartTime } catch { }
    return @{ Process = $p; Name = $Name; Started = Get-Date; TimeoutMinutes = $TimeoutMinutes; Codes = @($Codes); OutFile = $out; CodeFile = $code; Dir = $Dir; ProcessStart = $startedAt }
}

function Read-NimbusScriptFiles([string] $OutFile, [string] $CodeFile, [string] $Dir, [switch] $Remove) {
    # What a script run to files said (Start-NimbusScriptRunToFile): @{ code (its exit code, $null when it has none); text (BitLocker keys
    # masked) }. -Remove: its folder goes once read (the output may have held a recovery password).
    $code = $null; $text = ''
    try { if ($CodeFile -and [IO.File]::Exists($CodeFile)) { $c = 0; if ([int]::TryParse(([IO.File]::ReadAllText($CodeFile)).Trim(), [ref]$c)) { $code = $c } } } catch { }
    try { if ($OutFile -and [IO.File]::Exists($OutFile)) { $text = Protect-NimbusLogText ([IO.File]::ReadAllText($OutFile)) } } catch { }
    if ($Remove -and $Dir) { Remove-Item -LiteralPath $Dir -Recurse -Force -ErrorAction SilentlyContinue }
    return @{ code = $code; text = $text }
}

function Complete-NimbusScriptRun($Run, $Context, [switch] $Beat, [scriptblock] $ReadyWhen, [double] $ReadyEverySeconds = 5) {
    <# The end of a run-script step's script, the same in the foreground and in the background: up to its time limit counted from its
       start (then stopped: "did not finish within"), its output in the log (BitLocker keys masked), NIMBUS-SET lines as variables, and
       its exit code against params.successCodes. Returns the step's result, or throws as the step does. -Beat: while it runs, ServiceNow
       hears that the wait goes on (Send-NimbusWaitBeat). -ReadyWhen (with -Beat): asked every -ReadyEverySeconds while the script runs;
       once it answers ok, the wait ends with @{ HandedOver; Seen } and the script runs on (Complete-NimbusBackgroundStep). #>
    $p = $Run.Process; $name = [string]$Run.Name; $timeout = [int]$Run.TimeoutMinutes
    $until = ([datetime]$Run.Started).AddMinutes($timeout)
    if ($Beat) {
        $look = Get-Date
        while (-not $p.WaitForExit(2000) -and (Get-Date) -lt $until) {
            Send-NimbusWaitBeat $Context "Waiting for $name to finish" ([datetime]$Run.Started)
            if ($ReadyWhen -and (Get-Date) -ge $look) {
                $look = (Get-Date).AddSeconds($ReadyEverySeconds)
                $seen = $null; try { $seen = & $ReadyWhen } catch { $seen = $null }
                if ($seen -and $seen.ok) { return @{ HandedOver = $true; Seen = $seen } }
            }
        }
    }
    $left = [int][math]::Max(0, [math]::Min([int]::MaxValue, ($until - (Get-Date)).TotalMilliseconds))
    if (-not $p.WaitForExit($left)) {
        # A run to files is cmd with the script below it: both go.
        if ($Run.OutFile) { try { & taskkill.exe /PID $p.Id /T /F 2>&1 | Out-Null } catch { } } else { try { $p.Kill() } catch { } }
        if ($Run.OutFile) { [void](Read-NimbusScriptFiles -Dir ([string]$Run.Dir) -Remove) }
        throw "$name did not finish within $timeout min"
    }
    $p.WaitForExit()
    if ($Run.OutFile) {
        $f = Read-NimbusScriptFiles -OutFile ([string]$Run.OutFile) -CodeFile ([string]$Run.CodeFile) -Dir ([string]$Run.Dir) -Remove
        $lines = @(([string]$f.text) -split "`r?`n" | Where-Object { $_.Trim() })
        if ($null -eq $f.code) { throw "$name stopped without an exit code: $(($lines | Select-Object -Last 2) -join ' ')" }
        $exit = [int]$f.code
    }
    else {
        $lines = @((Protect-NimbusLogText ($Run.Stdout.Result + "`n" + $Run.Stderr.Result)) -split "`r?`n" | Where-Object { $_.Trim() })
        $exit = $p.ExitCode
    }
    foreach ($l in ($lines | Select-Object -Last 60)) { & $Context.Log "  $name> $l" }
    $set = @{}
    foreach ($l in $lines) { if ($l -match '^NIMBUS-SET\s+([A-Za-z_][\w.]*)=(.*)$') { $set[$Matches[1]] = $Matches[2].Trim() } }
    if (@($Run.Codes) -notcontains $exit) { throw "$name exited $exit`: $(($lines | Select-Object -Last 2) -join ' ')" }
    $shown = Format-NimbusScriptValues $set
    $took = [int]((Get-Date) - [datetime]$Run.Started).TotalSeconds
    return @{ Message = "$name exited $exit$(if ($set.Count) { "; set $($shown.Text)" })"; Data = @{ exitCode = $exit; script = $name; set = $shown.Values; seconds = $took }; Variables = $set }
}

function Complete-NimbusBackgroundStep {
    <# The engine's wait for a step started in the background (a run-script step's script, Invoke-StepRunScript): its result as the step
       would have returned it in the foreground, or its error thrown. -AtReady (the ready check's wait; Nick, 2026-11-12: "As long as its
       encrypted yes"): a BitLocker script run to files is waited for only until the Windows volume is on and encrypting with its TPM
       protector (Get-NimbusBitLockerProgress, or Context.BitLockerProbe in tests), or until it ends, whichever comes first; when it ends
       first, its exit code and NIMBUS-SET values decide exactly as before. Still running then: it is handed to the ready watch
       (background-scripts.json, or Context.HandOverFile), which reports how it ends after Ready. NimbusBitLockerWaitScript=true waits for
       the script as before. #>
    param([Parameter(Mandatory)] $Context, [Parameter(Mandatory)] $Step, [switch] $AtReady)
    $id = [string]$Step.id
    $run = $(if ($Context.BackgroundRuns -is [hashtable]) { $Context.BackgroundRuns[$id] } else { $null })
    if (-not $run) { throw "$($Step.name) was not running in the background any more" }
    $probe = $null
    if ($AtReady -and $run.OutFile -and (Test-NimbusBitLockerScriptStep $Step) -and -not ($Context.Variables -and [string]$Context.Variables['NimbusBitLockerWaitScript'] -match '^(true|1|yes)$')) {
        $probe = $(if ($Context.BitLockerProbe) { $Context.BitLockerProbe } else { { Get-NimbusBitLockerProgress } })
    }
    try {
        $r = Complete-NimbusScriptRun $run $Context -Beat -ReadyWhen $probe
        if (-not $r.HandedOver) { return $r }
        $seen = $r.Seen; $name = [string]$run.Name
        $file = $(if ($Context.HandOverFile) { [string]$Context.HandOverFile } else { Join-Path $env:ProgramData 'Nimbus\background-scripts.json' })
        $entry = [ordered]@{ step = $id; name = $name; pid = $run.Process.Id; processStart = $(if ($run.ProcessStart) { ([datetime]$run.ProcessStart).ToUniversalTime().ToString('o') } else { $null })
            started = ([datetime]$run.Started).ToUniversalTime().ToString('o'); timeoutMinutes = [int]$run.TimeoutMinutes; codes = @($run.Codes)
            outFile = [string]$run.OutFile; codeFile = [string]$run.CodeFile; dir = [string]$run.Dir; mountPoint = $env:SystemDrive; percentAtReady = $seen.percent
            handedAt = (Get-Date).ToUniversalTime().ToString('o') }
        Add-NimbusBackgroundApp -Entry $entry -File $file
        if ($Context.Log) { & $Context.Log "$name still runs, and $($seen.text): Ready does not wait for the rest; the ready watch reports how it ends" }
        return @{ Message = "BitLocker is on and encrypting ($($seen.percent)%, TPM protector): Ready does not wait for $name to finish; the ready watch reports how it ends and when the drive is fully encrypted"
            Data = @{ script = $name; background = $true; encrypting = $true; readyBeforeScript = $true; percent = $seen.percent; volumeStatus = [string]$seen.status
                protectionStatus = [string]$seen.protection; tpm = [bool]$seen.tpm; seconds = [int]((Get-Date) - [datetime]$run.Started).TotalSeconds }
            Friendly = 'BitLocker is on and encrypting'; GateDetail = "Encrypting ($($seen.percent)%)" }
    }
    finally { $Context.BackgroundRuns.Remove($id) }
}

function Get-NimbusBitLockerProgress {
    <# The Windows volume's BitLocker state: @{ ok; done; percent; status; protection; tpm; text }. ok: on and encrypting with a TPM
       protector (Nick, 2026-11-12: Ready "As long as its encrypted"): ProtectionStatus On, or EncryptionPercentage above 0 while
       EncryptionInProgress or FullyEncrypted. done: fully encrypted. -Volume stands in for Get-BitLockerVolume in tests; a volume that
       cannot be read is not ok. #>
    param([string] $MountPoint = $env:SystemDrive, $Volume = $null)
    try { if ($null -eq $Volume) { $Volume = Get-BitLockerVolume -MountPoint $MountPoint -ErrorAction Stop } }
    catch { return @{ ok = $false; done = $false; percent = $null; status = ''; protection = ''; tpm = $false; text = "the BitLocker state could not be read ($($_.Exception.Message))" } }
    $pct = 0.0; try { $pct = [double]$Volume.EncryptionPercentage } catch { }
    $status = [string]$Volume.VolumeStatus; $prot = [string]$Volume.ProtectionStatus
    $tpm = [bool]@(@($Volume.KeyProtector) | Where-Object { $_ -and [string]$_.KeyProtectorType -match '^Tpm' }).Count
    $encrypting = ($prot -eq 'On') -or ($pct -gt 0 -and $status -in 'EncryptionInProgress', 'FullyEncrypted')
    $pctText = [math]::Round($pct, 1)
    return @{ ok = ($tpm -and $encrypting); done = ($status -eq 'FullyEncrypted' -or $pct -ge 100); percent = $pctText; status = $status; protection = $prot; tpm = $tpm
        text = "BitLocker is $pctText% encrypted ($status, protection $prot, $(if ($tpm) { 'TPM protector' } else { 'no TPM protector' }))" }
}

function Test-NimbusHandedScriptRunning($Entry) {
    # Whether a script Ready did not wait for still runs: no exit code yet, and its process is there (the same one: the same start time).
    if ($Entry.codeFile -and [IO.File]::Exists([string]$Entry.codeFile)) { return $false }
    $p = Get-Process -Id ([int]$Entry.pid) -ErrorAction SilentlyContinue
    if (-not $p) { return $false }
    if ($Entry.processStart) { try { if ([math]::Abs(($p.StartTime.ToUniversalTime() - ([datetime]$Entry.processStart).ToUniversalTime()).TotalSeconds) -gt 2) { return $false } } catch { } }
    return $true
}

function Wait-NimbusHandedScripts {
    <# Before first boot restarts once Ready came (Windows waits for a restart at the end): a BitLocker script Ready did not wait for
       (Complete-NimbusBackgroundStep) finishes first, up to its own time limit, so the restart never cuts it short; the ready watch then
       reads how it ended. -OnWait runs once, before the first wait (the screen says why). Returns how many it waited for. #>
    param([string] $File = (Join-Path $env:ProgramData 'Nimbus\background-scripts.json'), [scriptblock] $Log = { }, [double] $PollSeconds = 5, [scriptblock] $OnWait)
    $n = 0
    foreach ($e in (Read-NimbusBackgroundApps $File)) {
        if (-not (Test-NimbusHandedScriptRunning $e)) { continue }
        if (-not $n -and $OnWait) { try { & $OnWait } catch { } }
        $n++; & $Log "Waiting for $($e.name) to finish before the restart"
        $until = ([datetime]$e.started).ToUniversalTime().AddMinutes([double]$e.timeoutMinutes)
        while ((Test-NimbusHandedScriptRunning $e) -and (Get-Date).ToUniversalTime() -lt $until) { Start-Sleep -Milliseconds ([int]($PollSeconds * 1000)) }
    }
    return $n
}

function Update-NimbusBitLockerWatch {
    <# One look, for the ready watch, at a BitLocker script Ready did not wait for (background-scripts.json) and at the Windows volume; each
       change goes on the step's timeline once, through -Send (param $status, $message, $step, $data). The script's end: its exit code and
       NIMBUS-SET values against its success codes, as the ready check would have judged them; a failure, a stop without an exit code and
       its time limit passing are each a warning with what it said (data.warning), never silent. The volume: "BitLocker 100% encrypted"
       once it is fully encrypted. -Final: what is still open is said as it stands (the script still running, the percent so far).
       $W: the watch's state for one script, @{ entry; scriptDone; encDone }. Returns $true when nothing is left to watch. -Probe stands in
       for the volume in tests. #>
    param([Parameter(Mandatory)] [hashtable] $W, [Parameter(Mandatory)] [scriptblock] $Send, [datetime] $ReadyAt = (Get-Date), [switch] $Final,
        [scriptblock] $Probe, [scriptblock] $Log = { })
    $e = $W.entry; $step = [string]$e.step; $name = [string]$e.name
    $after = [math]::Max(0, [math]::Round(((Get-Date) - $ReadyAt).TotalMinutes, 1))
    if (-not $W.scriptDone) {
        $codes = @(@($e.codes) | Where-Object { "$_" -match '^-?\d+$' } | ForEach-Object { [int]$_ }); if (-not $codes.Count) { $codes = @(0, 3010) }
        # Running first: cmd writes the exit code before it ends, so a script that is gone has its file by now.
        $running = Test-NimbusHandedScriptRunning $e
        $until = ([datetime]$e.started).ToUniversalTime().AddMinutes([double]$e.timeoutMinutes)
        if ($e.codeFile -and [IO.File]::Exists([string]$e.codeFile)) {
            Start-Sleep -Milliseconds 200
            $f = Read-NimbusScriptFiles -OutFile ([string]$e.outFile) -CodeFile ([string]$e.codeFile) -Dir ([string]$e.dir) -Remove
            $lines = @(([string]$f.text) -split "`r?`n" | Where-Object { $_.Trim() })
            foreach ($l in ($lines | Select-Object -Last 60)) { & $Log "  $name> $l" }
            $set = @{}; foreach ($l in $lines) { if ($l -match '^NIMBUS-SET\s+([A-Za-z_][\w.]*)=(.*)$') { $set[$Matches[1]] = $Matches[2].Trim() } }
            $shown = Format-NimbusScriptValues $set
            if ($null -eq $f.code) {
                $null = & $Send 'info' "Warning: $name ended after Ready without an exit code; IT: check BitLocker on this device" $step @{ bitlockerScript = 'stopped'; warning = $true; minutesAfterReady = $after }
            }
            elseif ($codes -contains [int]$f.code) {
                $null = & $Send 'info' "$name finished after Ready: exited $($f.code)$(if ($set.Count) { "; set $($shown.Text)" })" $step @{ bitlockerScript = 'ok'; exitCode = [int]$f.code; set = $shown.Values; minutesAfterReady = $after }
            }
            else {
                $null = & $Send 'info' "Warning: $name exited $($f.code) after Ready: $(($lines | Select-Object -Last 2) -join ' '). IT: check BitLocker on this device" $step @{
                    bitlockerScript = 'failed'; warning = $true; exitCode = [int]$f.code; set = $shown.Values; minutesAfterReady = $after }
            }
            $W.scriptDone = $true
        }
        elseif (-not $running) {
            [void](Read-NimbusScriptFiles -Dir ([string]$e.dir) -Remove)
            $null = & $Send 'info' "Warning: $name stopped after Ready without an exit code (the device may have restarted); IT: check BitLocker on this device" $step @{ bitlockerScript = 'stopped'; warning = $true; minutesAfterReady = $after }
            $W.scriptDone = $true
        }
        elseif ((Get-Date).ToUniversalTime() -ge $until) {
            try { & taskkill.exe /PID ([int]$e.pid) /T /F 2>&1 | Out-Null } catch { }
            [void](Read-NimbusScriptFiles -Dir ([string]$e.dir) -Remove)
            $null = & $Send 'info' "Warning: $name did not finish within $($e.timeoutMinutes) min and was stopped after Ready; IT: check BitLocker on this device" $step @{ bitlockerScript = 'timeout'; warning = $true; minutesAfterReady = $after }
            $W.scriptDone = $true
        }
        elseif ($Final) {
            $null = & $Send 'info' "Warning: $name still runs at the end of the ready watch ($after min after Ready); how it ends is in its log on the device (ProgramData\Nimbus\BitLocker)" $step @{ bitlockerScript = 'running'; warning = $true; minutesAfterReady = $after }
            $W.scriptDone = $true
        }
    }
    if (-not $W.encDone) {
        $v = $(if ($Probe) { & $Probe } else { Get-NimbusBitLockerProgress -MountPoint $(if ($e.mountPoint) { [string]$e.mountPoint } else { $env:SystemDrive }) })
        if ($v -and $v.done) {
            $null = & $Send 'info' 'BitLocker 100% encrypted' $step @{ bitlocker = 'encrypted'; percent = 100; minutesAfterReady = $after }
            $W.encDone = $true
        }
        elseif ($Final) {
            $said = $(if ($v -and $null -ne $v.percent) { "BitLocker $($v.percent)% encrypted at the end of the ready watch ($after min after Ready); Windows finishes encrypting by itself" } else { "BitLocker: the drive's state could not be read at the end of the ready watch" })
            $null = & $Send 'info' $said $step @{ bitlocker = $(if ($v -and $null -ne $v.percent) { 'encrypting' } else { 'unknown' }); percent = $(if ($v) { $v.percent } else { $null }); volumeStatus = $(if ($v) { [string]$v.status } else { '' }); minutesAfterReady = $after }
            $W.encDone = $true
        }
    }
    return ([bool]$W.scriptDone -and [bool]$W.encDone)
}

function Format-NimbusScriptValues([hashtable] $Set) {
    <# What a script's NIMBUS-SET lines say, for the timeline (IMG0001203 said only "set BitLockerState"; the state was the point:
       waiting-for-key-backup). A value shows only when it is a short plain word and its name is nothing secret-like; any other shows
       as its name alone. Returns @{ Text; Values }. #>
    $parts = @(); $values = [ordered]@{}
    foreach ($k in @($Set.Keys | Sort-Object)) {
        $v = [string]$Set[$k]
        if ($k -notmatch '(?i)pass|pwd|secret|key|token|cred|cert' -and $v -match '^[A-Za-z0-9][\w.\-]{0,39}$') { $parts += "$k=$v"; $values[$k] = $v }
        else { $parts += $k }
    }
    return @{ Text = ($parts -join ', '); Values = $values }
}

function Select-NimbusAppxPackages($Packages, [string[]] $Patterns) {
    # Provisioned apps whose DisplayName matches one of the task sequence's patterns (wildcards).
    return , @($Packages | Where-Object { $n = $_.DisplayName; @($Patterns | Where-Object { $n -like $_ }).Count -gt 0 })
}

function Invoke-StepAppxRemove($Step, $Context) {
    Assert-NimbusPhase $Context
    # Built-in Store apps the task sequence does not want, removed from the image so no account
    # gets them; it also makes every first sign-in faster. params.packages: DisplayName patterns.
    $patterns = @(Get-NimbusParam $Step 'packages' @() | ForEach-Object { [string]$_ } | Where-Object { $_ })
    if (-not $patterns.Count) { throw 'appx-remove needs params.packages' }
    $target = if ($Context.FirstBoot) { @{ Online = $true } } elseif ($Context.Target) { @{ Path = ($Context.Target.Windows + '\') } } else { throw 'appx-remove in the boot image runs after the Windows step' }
    $remove = Select-NimbusAppxPackages @(Get-AppxProvisionedPackage @target) $patterns
    foreach ($a in $remove) { Remove-AppxProvisionedPackage @target -PackageName $a.PackageName | Out-Null }
    $names = @($remove | ForEach-Object { $_.DisplayName })
    return @{ Message = "Removed $($names.Count) built-in app$(if ($names.Count -ne 1) { 's' }): $($names -join ', ')"; Data = @{ removed = $names }
        Friendly = "Removed $($names.Count) built-in app$(if ($names.Count -ne 1) { 's' })" }
}
#endregion

#region Prefetch: later downloads run while Windows applies (network and CPU at the same time)
function Start-NimbusPrefetch($Context, [string] $Name, [string] $Uri, [string] $Path, [string] $Sha256, [string] $Sha1, [string] $UnpackDir, [string] $ExtractArgs) {
    # With -UnpackDir the driver pack is also unpacked as soon as it is down, still while Windows downloads (the network is the
    # wait there, so the processor is free): the drivers step then only matches and adds. Any unpack problem is left for the
    # drivers step, which unpacks again.
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript({
        param($Module, $Uri, $Path, $Sha256, $Sha1, $UnpackDir, $ExtractArgs)
        Import-Module $Module
        Save-NimbusFile -Uri $Uri -Path $Path -Sha256 $Sha256 -Sha1 $Sha1 -SingleFirstMBps 25 -Tool auto | Out-Null
        # Why an early unpack failed goes next to it (<dir>.err), for the drivers step's log; that step unpacks again.
        if ($UnpackDir) {
            Remove-Item "$UnpackDir.err" -Force -ErrorAction SilentlyContinue
            try { $null = Expand-NimbusDriverPackWinPE -File $Path -OutDir $UnpackDir -ExtractArgs $ExtractArgs }
            catch { try { Set-Content "$UnpackDir.err" $_.Exception.Message -Encoding UTF8 } catch { } }
        }
        $Path
    }).AddArgument((Join-Path $PSScriptRoot 'NimbusSteps.psm1')).AddArgument($Uri).AddArgument($Path).AddArgument($Sha256).AddArgument($Sha1).AddArgument($UnpackDir).AddArgument($ExtractArgs)
    if (-not $Context.Prefetch) { $Context.Prefetch = @{} }
    $Context.Prefetch[$Name] = @{ PowerShell = $ps; Handle = $ps.BeginInvoke(); Path = $Path; Uri = $Uri; Started = Get-Date }
}

function Receive-NimbusPrefetch($Context, [string] $Name, [string] $Uri, [int] $TimeoutMinutes = 30) {
    # The file, verified, when the prefetch for this URL finished; $null means download it now
    # (also when it is still running after TimeoutMinutes: it is stopped).
    if (-not $Context.Prefetch -or -not $Context.Prefetch[$Name]) { return $null }
    $f = $Context.Prefetch[$Name]
    $Context.Prefetch.Remove($Name)
    try {
        if ($f.Uri -ne $Uri) { return $null }
        # Each second: cancelled at the device ends the wait at once (the download is left; the device restarts).
        $until = (Get-Date).AddMinutes($TimeoutMinutes)
        while (-not $f.Handle.AsyncWaitHandle.WaitOne(1000)) {
            Assert-NimbusNotCancelled
            if ((Get-Date) -ge $until) { $f.PowerShell.Stop(); return $null }
        }
        [void]$f.PowerShell.EndInvoke($f.Handle)
        if ($f.PowerShell.Streams.Error.Count -or -not (Test-Path $f.Path)) { return $null }
        return $f.Path
    }
    catch { return $null }
    finally { $f.PowerShell.Dispose() }
}

function Start-NimbusDriverPackPrefetch($Context, [string] $While = 'while Windows is applied') {
    # The plan's driver pack downloads (and, for packs unpacked in Windows, unpacks) in the background from now on. $true when it started.
    $pack = $Context.Plan.driverPack
    $prefetch = -not ($Context.Variables -and [string]$Context.Variables['NimbusPrefetch'] -match '^(false|0|no)$')
    if (-not ($prefetch -and $pack -and $pack.url -and -not $pack.pending -and $Context.Target -and $Context.Target.Windows)) { return $false }
    $packFile = Join-Path (Join-Path $Context.Target.Windows 'NimbusDrivers') ([IO.Path]::GetFileName(([Uri]$pack.url).AbsolutePath))
    $unpackEarly = [string]$pack.format -eq 'exe' -and [string]$pack.extractIn -eq 'windows' -and -not ($Context.Variables -and [string]$Context.Variables['NimbusDriversInWinPE'] -match '^(false|0|no)$') -and
        -not ($Context.Variables -and [string]$Context.Variables['NimbusUnpackEarly'] -match '^(false|0|no)$')
    Start-NimbusPrefetch $Context 'drivers' $pack.url $packFile $pack.sha256 $pack.sha1 $(if ($unpackEarly) { Join-Path (Split-Path $packFile) 'x' } else { '' }) ([string]$pack.extractArgs)
    & $Context.Log "Downloading the driver pack $While$(if ($unpackEarly) { ', and unpacking it as soon as it is down' })"
    return $true
}
#endregion

#region Offline media (docs/18-offline-media.md, milestone M2): Windows from a Nimbus Offline stick, checked against the job's own plan
function Test-NimbusIsWinPE { (Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Control\MiniNT') -and $env:SystemDrive -eq 'X:' }

function Find-NimbusOfflineStick {
    <# A Nimbus Offline stick (or a DVD drive holding a Nimbus Offline ISO): \Nimbus\Offline\offline.json on a removable or CD drive,
       found by the file, not by the label (normal sticks are labelled NIMBUS too). WinPE only: nothing is ever read from a stick in full
       Windows (docs/18 section 4, bounds). offline.json is only an index for finding files (section 1c); the plan's own hashes decide
       what is used. Returns { root, dir, index, manifestSha256 (the SHA-256 of the exact bytes read), bytes } or $null. Never throws.
       -Roots and -AnyPhase are for tests. #>
    param([string[]] $Roots, [switch] $AnyPhase)
    if (-not $AnyPhase -and -not (Test-NimbusIsWinPE)) { return $null }
    if (-not $Roots) {
        $Roots = @(try { [IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -in 'Removable', 'CDRom' -and $_.IsReady } | ForEach-Object { $_.RootDirectory.FullName } } catch { })
    }
    foreach ($r in @($Roots)) {
        try {
            $f = Join-Path $r 'Nimbus\Offline\offline.json'
            if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { continue }
            if ((Get-Item -LiteralPath $f).Length -gt 4MB) { continue }
            $bytes = [IO.File]::ReadAllBytes($f)
            $sha = [Security.Cryptography.SHA256]::Create()
            try { $h = ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace '-', '').ToLowerInvariant() } finally { $sha.Dispose() }
            $ix = [Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xFEFF) | ConvertFrom-Json
            if ([int]$ix.format -ne 1 -or -not [string]$ix.id -or -not @($ix.items).Count) { continue }
            return [pscustomobject]@{ root = $r; dir = (Split-Path $f); index = $ix; manifestSha256 = $h; bytes = $bytes.Length }
        }
        catch { continue }
    }
    return $null
}

function Request-NimbusOfflineUse {
    <# Which of the stick's files this job may use. ServiceNow decides, live (age, enrollment package, replaced, retired: docs/18
       section 3): POST job/{id}/offline { mediaId, fingerprint, manifestSha256 } with the job's own token, at most -TimeoutSec.
       Its answer { state, goodThrough, daysLeft, message, newer, use: [ { hash, kind } ], downloadBytes } comes back as
       { state, why, use, answer }. No answer, an error or a ServiceNow without the route: nothing is used and the job images online,
       as from any stick. plan.offline.allowed false: nothing is used. Lab serials (NIMTEST*) with NimbusOfflineLab=all use every
       item without asking, so the device side is proven before ServiceNow's side exists (M3); the plan's hashes still decide. #>
    param($Context, $Stick, [int] $TimeoutSec = 15)
    $plan = $Context.Plan
    if ($plan.offline -and $plan.offline.allowed -eq $false) { return @{ state = 'off'; why = 'offline sticks are turned off for this job in ServiceNow'; use = @(); answer = $null } }
    $serial = [string]$plan.device.serial
    if ($Context.Variables -and [string]$Context.Variables['NimbusOfflineLab'] -eq 'all' -and $serial -match '^NIMTEST') {
        $all = @(foreach ($i in @($Stick.index.items)) { @{ hash = $(if ([string]$i.sha256) { [string]$i.sha256 } else { [string]$i.sha1 }); kind = [string]$i.kind } })
        return @{ state = 'lab'; why = "lab serial $serial with NimbusOfflineLab=all: every item, each checked against the plan"; use = $all; answer = $null }
    }
    if (-not $Context.ApiBase -or -not $Context.JobToken -or -not $plan.jobId) { return @{ state = 'unknown'; why = 'no job API to ask'; use = @(); answer = $null } }
    $uri = ([string]$Context.ApiBase).TrimEnd('/') + "/job/$([Uri]::EscapeDataString([string]$plan.jobId))/offline"
    $body = [ordered]@{ mediaId = [string]$Stick.index.id; fingerprint = [string]$Stick.index.fingerprint; manifestSha256 = [string]$Stick.manifestSha256 }
    try {
        try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }
        $r = Invoke-RestMethod -Method Post -Uri $uri -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Compress))) -ContentType 'application/json; charset=utf-8' `
            -Headers @{ Accept = 'application/json'; Authorization = "Bearer $([string]$Context.JobToken)" } -UseBasicParsing -TimeoutSec $TimeoutSec
        # ServiceNow wraps every answer in result, as Invoke-NimbusApi unwraps it.
        if ($null -ne $r -and $r.PSObject.Properties.Name -contains 'result') { $r = $r.result }
        return @{ state = [string]$r.state; why = [string]$r.message; use = @($r.use | Where-Object { $_ -and [string]$_.hash }); answer = $r }
    }
    catch {
        $m = $_.Exception.Message
        if ($m -match '\(404\)|\b404\b') { return @{ state = 'unknown'; why = 'ServiceNow does not answer for offline sticks yet (404)'; use = @(); answer = $null } }
        return @{ state = 'unknown'; why = "ServiceNow did not answer in time or refused ($m)"; use = @(); answer = $null }
    }
}

function Test-NimbusOfflineAllowed($Use, [string] $Hash) {
    # Whether ServiceNow's answer lets this job take the file with this hash (SHA-256 or SHA-1, any case) from the stick.
    if (-not $Hash -or -not $Use) { return $false }
    $h = $Hash.ToLowerInvariant()
    return [bool](@($Use.use) | Where-Object { $_ -and ([string]$_.hash).ToLowerInvariant() -eq $h } | Select-Object -First 1)
}

function Copy-NimbusOfflineWindows {
    <# Windows from the stick into the download's own work files (docs/18 section 4). Each piece of the stick's item (2,000,000,000 bytes
       each on FAT32) is copied into <Path>.dl at its offset and checked against its piece hash; good pieces go into <Path>.pieces, the
       record Save-NimbusFileCurlParallel goes on from, so the download then fetches only the gaps (a missing or bad piece is a gap) and
       makes the one final check. When every piece is good, the whole file is checked here against the plan's own hash as it is copied
       and kept as <Path>: nothing downloads and Microsoft's host is not even asked (HANDOFF (74b)(i)). Never throws (a stick pulled
       mid-copy leaves gaps), except when cancelled at the device. Returns { complete, bytesFromStick, pieces, gaps, seconds, why }. #>
    param([Parameter(Mandatory)] $Stick, [Parameter(Mandatory)] $Item, [Parameter(Mandatory)] [string] $Path, [string] $Sha256, [string] $Sha1,
          [scriptblock] $OnProgress, [int] $BufferMB = 8)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $res = [ordered]@{ complete = $false; bytesFromStick = [long]0; pieces = 0; gaps = 0; seconds = 0; why = '' }
    $expected = ([string]$(if ($Sha256) { $Sha256 } else { $Sha1 })).ToLowerInvariant()
    $total = [long]$Item.size
    if (-not $expected -or $total -le 0) { $res.why = 'the plan pins no hash for Windows, or the stick gives no size'; return $res }
    $itemHash = ([string]$(if ($Sha256) { $Item.sha256 } else { $Item.sha1 })).ToLowerInvariant()
    if ($itemHash -ne $expected) { $res.why = "the stick holds another Windows build than this job's"; return $res }
    # The index is not trusted: its pieces must lie inside the file, in order, without overlapping, and name files inside the stick's folder.
    $list = @(@($Item.pieces) | Where-Object { $_ } | Sort-Object { [long]$_.offset })
    $end = [long]0; $fits = $list.Count -gt 0
    foreach ($p in $list) {
        $pf = [string]$p.file
        if (-not $pf -or $pf -match '\.\.|^[\\/]|:' -or [long]$p.offset -lt $end -or [long]$p.size -le 0 -or [long]$p.offset + [long]$p.size -gt $total) { $fits = $false; break }
        $end = [long]$p.offset + [long]$p.size
    }
    if (-not $fits) { $res.why = "the stick's index does not fit the file (pieces overlap, run past its end or name a file outside the stick's folder)"; return $res }
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $work = "$Path.dl"; $piecesFile = "$Path.pieces"
    # What an earlier try of this step kept (the same record the download keeps), so a retried step copies only the rest.
    $done = New-Object 'Collections.Generic.SortedDictionary[long,long]'
    try {
        if ((Test-Path $piecesFile) -and (Test-Path $work) -and (Get-Item $work).Length -eq $total) {
            $saved = [IO.File]::ReadAllText($piecesFile) | ConvertFrom-Json
            if ([long]$saved.total -eq $total -and [string]$saved.expected -eq $expected) { foreach ($d in @($saved.done)) { $done[[long]$d.f] = [long]$d.t } }
        }
    }
    catch { $done.Clear() }
    $keptBytes = [long]0; foreach ($k in @($done.Keys)) { $keptBytes += $done[$k] - $k + 1 }
    if (-not $done.Count) { $fsNew = [IO.File]::Open($work, 'Create', 'ReadWrite', 'ReadWrite'); try { $fsNew.SetLength($total) } finally { $fsNew.Dispose() } }
    # The whole file is hashed as it is copied, while the pieces come in file order from the first byte with nothing kept from before.
    $full = New-NimbusHashAlgorithm -Sha1:(-not $Sha256); $fullAt = [long]0; $fullOk = -not $done.Count
    $buf = New-Object byte[] ($BufferMB * 1MB)
    $copied = [long]0; $next = 2; $beat = Get-Date
    $out = New-Object IO.FileStream($work, [IO.FileMode]::Open, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite, 1MB)
    try {
        foreach ($p in $list) {
            Assert-NimbusNotCancelled
            $from = [long]$p.offset; $size = [long]$p.size; $to = $from + $size - 1
            $covered = $false; foreach ($k in @($done.Keys)) { if ($k -le $from -and $done[$k] -ge $to) { $covered = $true; break } }
            if ($covered) { continue }
            if ($from -ne $fullAt) { $fullOk = $false }
            $src = Join-Path $Stick.dir ([string]$p.file)
            $ph = New-NimbusHashAlgorithm
            $good = $false; $why = ''
            try {
                $in = New-Object IO.FileStream($src, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read, 1MB, [IO.FileOptions]::SequentialScan)
                try {
                    if ($in.Length -ne $size) { throw "it is $($in.Length) bytes, the index says $size" }
                    [void]$out.Seek($from, 'Begin')
                    $left = $size
                    while ($left -gt 0) {
                        $n = $in.Read($buf, 0, [int][math]::Min([long]$buf.Length, $left))
                        if ($n -le 0) { throw 'it ended early' }
                        $out.Write($buf, 0, $n)
                        [void]$ph.TransformBlock($buf, 0, $n, $null, 0)
                        if ($fullOk) { [void]$full.TransformBlock($buf, 0, $n, $null, 0) }
                        $left -= $n; $copied += $n
                        if ($OnProgress) {
                            $pct = [int][math]::Min(99, 100 * ($keptBytes + $copied) / $total)
                            if ($pct -ge $next -or ((Get-Date) - $beat).TotalSeconds -ge 5) { & $OnProgress $pct ($keptBytes + $copied) $total; $beat = Get-Date; if ($pct -ge $next) { $next = $pct - ($pct % 2) + 2 } }
                        }
                    }
                }
                finally { $in.Dispose() }
                [void]$ph.TransformFinalBlock($buf, 0, 0)
                $good = ([BitConverter]::ToString($ph.Hash) -replace '-', '').ToLowerInvariant() -eq ([string]$p.sha256).ToLowerInvariant()
                if (-not $good) { $why = 'its SHA-256 does not match the index' }
            }
            catch {
                if (Test-NimbusCancelRequested) { throw }
                $why = $_.Exception.Message
            }
            finally { $ph.Dispose() }
            if ($good) { $done[$from] = $to; $res.pieces++; $res.bytesFromStick += $size; if ($fullOk) { $fullAt = $to + 1 } }
            else { $res.gaps++; $fullOk = $false; $res.why = "piece $($p.file) not used ($why), so it downloads" }
        }
    }
    finally { try { $out.Flush() } catch { }; $out.Dispose() }
    $res.seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1)
    if ($fullOk -and $fullAt -eq $total) {
        [void]$full.TransformFinalBlock($buf, 0, 0)
        $hash = ([BitConverter]::ToString($full.Hash) -replace '-', '').ToLowerInvariant(); $full.Dispose()
        if ($hash -eq $expected) {
            Move-Item -LiteralPath $work -Destination $Path -Force
            Remove-Item $piecesFile -Force -ErrorAction SilentlyContinue
            $res.complete = $true
            if ($OnProgress) { & $OnProgress 100 $total $total }
            return $res
        }
        # Every piece matched the index, but the whole does not match the plan: the index is wrong, so nothing copied is kept.
        Remove-Item $work, $piecesFile -Force -ErrorAction SilentlyContinue
        $res.bytesFromStick = 0; $res.pieces = 0; $res.why = "the stick's copy does not match this job's Windows hash, so it downloads whole"
        return $res
    }
    $full.Dispose()
    if (-not $res.why -and $done.Count) { $res.why = 'the stick does not hold all of it, so the rest downloads' }
    $kept = @(foreach ($k in @($done.Keys)) { [ordered]@{ f = $k; t = $done[$k] } })
    try { [IO.File]::WriteAllText($piecesFile, ([ordered]@{ total = $total; expected = $expected; done = $kept } | ConvertTo-Json -Depth 4 -Compress)) } catch { }
    return $res
}

function Invoke-NimbusOfflineWindows {
    <# The Apply Windows step's use of a Nimbus Offline stick (docs/18 section 4): finds the stick, asks ServiceNow what this job may take
       from it, starts the driver pack download before the copy when Windows comes from the stick (the network is idle then, HANDOFF (73e)),
       copies Windows into the download's work files and says the stick can be removed (nothing later reads it: WinPE runs from memory).
       Returns the job's offline record for the step's event { mediaId, name, manifestSha256, state, why, goodThrough, daysLeft,
       bytesFromStick, bytesDownloaded, copySeconds, complete, packEarly, items: [ { hash, kind, from: stick | partial | download } ] },
       or $null when there is no stick. -Roots and -AnyPhase are for tests. #>
    param($Context, $Windows, [Parameter(Mandatory)] [string] $File, [scriptblock] $Report, [string] $ImageName = 'Windows', [string[]] $Roots, [switch] $AnyPhase)
    $stick = Find-NimbusOfflineStick -Roots $Roots -AnyPhase:$AnyPhase
    if (-not $stick) { return $null }
    $ix = $stick.index
    $rec = [ordered]@{ mediaId = [string]$ix.id; name = [string]$ix.name; manifestSha256 = $stick.manifestSha256; state = ''; why = ''; goodThrough = [string]$ix.goodThrough; daysLeft = $null
        bytesFromStick = [long]0; bytesDownloaded = [long]0; copySeconds = 0; complete = $false; packEarly = $false; items = @() }
    & $Context.Log "Nimbus Offline stick found on $($stick.root): $(if ($ix.name) { $ix.name } else { 'no name' }) (id $($ix.id), offline.json SHA-256 $($stick.manifestSha256))"
    $use = Request-NimbusOfflineUse $Context $stick
    $rec.state = [string]$use.state; $rec.why = [string]$use.why
    if ($use.answer) {
        if ([string]$use.answer.goodThrough) { $rec.goodThrough = [string]$use.answer.goodThrough }
        if ($null -ne $use.answer.daysLeft) { $rec.daysLeft = $use.answer.daysLeft }
    }
    $hash = ([string]$(if ($Windows.sha256) { $Windows.sha256 } else { $Windows.sha1 })).ToLowerInvariant()
    $item = @($ix.items) | Where-Object { $_ -and [string]$_.kind -eq 'windows' -and ([string]$_.sha256 -eq $hash -or [string]$_.sha1 -eq $hash) } | Select-Object -First 1
    $removeLine = { if ($Context.SplashLine) { try { & $Context.SplashLine 'You can remove the USB stick now.' } catch { } } }
    if (-not (Test-NimbusOfflineAllowed $use $hash)) {
        & $Context.Log "The offline stick's Windows is not used: $(if ($rec.why) { $rec.why } else { "ServiceNow did not allow it ($($rec.state))" }); downloading Windows"
        $rec.items = @(@{ hash = $hash; kind = 'windows'; from = 'download' })
        & $removeLine
        return $rec
    }
    if (-not $item) {
        $rec.why = "the stick holds another Windows build than this job's"
        & $Context.Log "The offline stick's Windows is not used: $($rec.why); downloading Windows"
        $rec.items = @(@{ hash = $hash; kind = 'windows'; from = 'download' })
        & $removeLine
        return $rec
    }
    $rec.packEarly = [bool](Start-NimbusDriverPackPrefetch $Context 'while Windows is copied from the USB stick and applied')
    & $Context.Log "Copying Windows from the offline stick ($([math]::Round([long]$item.size / 1GB, 2)) GB in $(@($item.pieces).Count) pieces; ServiceNow: $($rec.state)$(if ($rec.goodThrough) { ", good through $($rec.goodThrough)" }))"
    $onCopy = $null
    if ($Report) {
        $onCopy = { param($pct, $got, $all) & $Report -Fraction (0.4 * $pct / 100) -Detail ('Copying {0} from the USB stick: {1:N1} of {2:N1} GB' -f $ImageName, ($got / 1GB), ($all / 1GB)) }.GetNewClosure()
    }
    $copy = Copy-NimbusOfflineWindows -Stick $stick -Item $item -Path $File -Sha256 ([string]$Windows.sha256) -Sha1 ([string]$Windows.sha1) -OnProgress $onCopy
    $rec.bytesFromStick = [long]$copy.bytesFromStick; $rec.copySeconds = $copy.seconds; $rec.complete = [bool]$copy.complete
    if ($copy.why) { $rec.why = [string]$copy.why }
    $rec.items = @(@{ hash = $hash; kind = 'windows'; from = $(if ($copy.complete) { 'stick' } elseif ($copy.bytesFromStick -gt 0) { 'partial' } else { 'download' }) })
    & $Context.Log $(if ($copy.complete) { "Windows copied from the offline stick and checked in $($copy.seconds) s" } else { "From the offline stick: $([math]::Round($copy.bytesFromStick / 1MB)) MB in $($copy.seconds) s, $($copy.gaps) piece(s) to download ($($copy.why))" })
    & $Context.Log 'You can remove the USB stick now (nothing later reads it)'
    & $removeLine
    if ($Report) { & $Report -Fraction 0.4 -Detail 'You can remove the USB stick now.' }
    return $rec
}
#endregion

function Invoke-StepRestart($Step, $Context) {
    Assert-NimbusPhase $Context
    # In the boot image: restart into the new Windows. At first boot: a restart the task sequence
    # asks for (drivers, settings that need one); first boot carries on with the next step after it.
    if ($Context.FirstBoot) {
        $d = Get-NimbusRestartStepDecision $Step $Context
        if (-not $d.restart) { return @{ Message = $d.message; Data = $d.data; Friendly = 'No restart needed' } }
        $Context.RestartNow = $true
        return @{ Message = $d.message; Data = $d.data; Friendly = 'Restarting to finish setting up' }
    }
    $Context.Restart = $true
    # A model's first image (plan.azureBootTest): this restart goes once through the device's own Nimbus Azure Boot entry, as a reimage
    # would, and the boot image loaded from Azure sends the device straight on into Windows. Never a reason to stop the job.
    if ($Context.Plan -and $Context.Plan.azureBootTest) {
        $t = $null
        try { $t = Start-NimbusAzureBootTest $Context }
        catch { $t = @{ data = @{ azureBootTest = 'skipped'; azureBootTestWhy = "it could not be set up: $($_.Exception.Message)" } } }
        if ($t.data.azureBootTest -eq 'starting') {
            return @{ Message = 'Restarting through Nimbus Azure Boot once to test it on this model (about 2 minutes), then into Windows'; Data = $t.data }
        }
        & $Context.Log "Azure Boot test not run: $($t.data.azureBootTestWhy)" 'WARN'
        # Switched off for real devices (NimbusAzureBootTestLive): the timeline says nothing of it.
        if ([string]$t.data.azureBootTestWhy -like '*(NimbusAzureBootTestRun)*') { return @{ Message = 'Restarting into Windows'; Data = $t.data } }
        return @{ Message = "Restarting into Windows (the Azure Boot test for this model did not run: $($t.data.azureBootTestWhy))"; Data = $t.data }
    }
    return @{ Message = 'Restarting into Windows'; Data = @{} }
}

function Test-NimbusDriversRestartStep($Step, $Plan) {
    # Whether this restart step is the one that finishes the drivers: the step before it in the plan (switched-off steps passed over)
    # is the drivers step ("Restart to finish drivers" after "Install staged drivers").
    $steps = @($Plan.steps | Where-Object { $_ })
    $i = -1; for ($k = 0; $k -lt $steps.Count; $k++) { if ([string]$steps[$k].id -eq [string]$Step.id) { $i = $k; break } }
    for ($k = $i - 1; $k -ge 0; $k--) { if ($steps[$k].disabled -eq $true) { continue }; return ([string]$steps[$k].type -eq 'drivers') }
    return $false
}

function Get-NimbusRestartStepDecision {
    <# Whether a restart step at first boot restarts, in words, with its step data: @{ restart; message; data }.
       Every restart step restarts only when Windows waits for one (Nick, 2026-10-12: the first live T480s restarted after its drivers
       for nothing); params.always = true restarts whatever. The restart after the drivers step (Test-NimbusDriversRestartStep; Nick
       approved, 2026-11-12: skip it when nothing needs it) restarts only when a driver asked for one (pnputil 3010 at the drivers step:
       Context.DriversRestart), Windows waits for one (Test-NimbusRestartPending), or a device waits for one to start (problem code 14,
       "needs a restart"); and not even then when first boot restarts right after anyway: a hybrid job's domain join file waits
       (odj.pending) and the next step is the local administrator, after which the join goes in and first boot restarts (IMG0001290: the
       drivers restart, then the join restart a minute later). -Devices, -Pending and -JoinFile stand in for Windows in tests. #>
    param($Step, $Context, $Devices = $null, [scriptblock] $Pending = { Test-NimbusRestartPending }, [string] $JoinFile = (Join-Path $env:ProgramData 'Nimbus\odj.pending'))
    $always = [string](Get-NimbusParam $Step 'always' $false) -in 'true', '1', 'yes'
    if ($always) { return @{ restart = $true; message = 'Restarting; setup carries on after the restart'; data = @{ always = $true } } }
    if (-not (Test-NimbusDriversRestartStep $Step $Context.Plan)) {
        if (& $Pending) { return @{ restart = $true; message = 'Restarting; setup carries on after the restart'; data = @{} } }
        return @{ restart = $false; message = 'No restart needed; nothing is waiting for one'; data = @{ skipped = $true } }
    }
    $why = $null
    if ($Context.DriversRestart) { $why = [string]$Context.DriversRestart }
    elseif (& $Pending) { $why = 'Windows is waiting for a restart (servicing or Windows Update)' }
    else {
        try { if ($null -eq $Devices) { $Devices = @(Get-NimbusPnpDevices) } } catch { $Devices = @() }
        $waiting = @($Devices | Where-Object { $_ -and [int]$_.code -eq 14 })
        if ($waiting.Count) { $why = "$($waiting.Count) device$(if ($waiting.Count -ne 1) { 's' }) start$(if ($waiting.Count -eq 1) { 's' }) only after a restart ($((@($waiting | Select-Object -First 3) | ForEach-Object { if ($_.name) { $_.name } else { $_.deviceId } }) -join ', '))" }
    }
    if (-not $why) { return @{ restart = $false; message = 'No restart needed: no driver asked for one'; data = @{ skipped = $true; driversRestart = 'not-needed' } } }
    # The domain join restart right after this covers it.
    $steps = @($Context.Plan.steps | Where-Object { $_ })
    $i = -1; for ($k = 0; $k -lt $steps.Count; $k++) { if ([string]$steps[$k].id -eq [string]$Step.id) { $i = $k; break } }
    $next = $null; for ($k = $i + 1; $k -lt $steps.Count; $k++) { if ($steps[$k].disabled -ne $true) { $next = $steps[$k]; break } }
    if ($next -and [string]$next.type -eq 'local-admin' -and @($Context.DoneSteps) -notcontains [string]$next.id -and $JoinFile -and (Test-Path -LiteralPath $JoinFile)) {
        return @{ restart = $false; message = "No restart needed now: $why; the domain join restarts the device right after the next step"; data = @{ skipped = $true; driversRestart = 'with-join-restart'; reason = $why } }
    }
    return @{ restart = $true; message = "Restarting to finish the drivers: $why"; data = @{ driversRestart = 'needed'; reason = $why } }
}
#endregion

#region Step handlers: first boot (full Windows, as SYSTEM)
function Test-NimbusLocalGroupMember([string] $Account, [string] $GroupSid = 'S-1-5-32-544') {
    <# Whether this local account is in a local group (Administrators by default), asked from the account's side and compared by
       SID. Get-LocalGroupMember names every member of the group, and on a domain-joined device that cannot reach a domain
       controller it fails on the domain members (VM run IMG0001117, 2026-10-23: 3.6 minutes, then "not in Administrators";
       then "already a member" on the next try). #>
    $u = [ADSI]"WinNT://$env:COMPUTERNAME/$Account,user"
    foreach ($g in @($u.Groups())) {
        try {
            $b = $g.GetType().InvokeMember('objectSid', 'GetProperty', $null, $g, $null)
            if ((New-Object Security.Principal.SecurityIdentifier($b, 0)).Value -eq $GroupSid) { return $true }
        } catch { }
    }
    return $false
}

function Invoke-StepLocalAdmin($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    $account = Get-NimbusParam $Step 'account' 'LocalAdmin'
    $name = Get-NimbusParam $Step 'secret' 'localadmin'
    $answer = Get-NimbusJobSecret $Context $name
    $value = [string]$answer.value
    if (-not $value) { throw "Secret $name came back empty" }
    # Proof that the password set is the one ServiceNow sent for this job (laptop, 2026-10-16): the same fingerprint, compared.
    $jobNumber = [string]$Context.Plan.jobNumber
    $fingerprint = $(if ($jobNumber) { Get-NimbusSecretFingerprint $jobNumber $value } else { $null })
    if ($fingerprint -and $answer.fingerprint -and $fingerprint -ne [string]$answer.fingerprint) {
        $value = $null
        throw "The password received is not the one ServiceNow sent (fingerprint $fingerprint here, $($answer.fingerprint) in ServiceNow); nothing was set"
    }
    $secure = ConvertTo-SecureString $value -AsPlainText -Force
    $existing = Get-LocalUser -Name $account -ErrorAction SilentlyContinue
    # A domain-joined device takes the domain's password rules for local accounts too (IMG0001133: the 9-character password from
    # Settings was refused 3 times, silently): said plainly, and no retries (the engine stops at once on this reason).
    try {
        if ($existing) { Set-LocalUser -Name $account -Password $secure -ErrorAction Stop; Enable-LocalUser -Name $account }
        else { New-LocalUser -Name $account -Password $secure -PasswordNeverExpires -Description 'Local admin until LAPS rotates it' -ErrorAction Stop | Out-Null }
    }
    catch {
        if ($_.Exception.GetType().Name -ne 'InvalidPasswordException') { throw }
        $inDomain = [bool](Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).PartOfDomain
        throw "The $(if ($inDomain) { "domain's" } else { "device's" }) password rules refuse the $account password from ServiceNow Settings (length, complexity or history; Windows: $($_.Exception.Message)). Set one that meets them in Settings, then Retry."
    }
    $admins = (Get-LocalGroup -SID 'S-1-5-32-544').Name
    if (-not (Test-NimbusLocalGroupMember $account)) {
        try { Add-LocalGroupMember -Group $admins -Member $account -ErrorAction Stop }
        catch { if ($_.FullyQualifiedErrorId -notlike 'MemberExists*' -and $_.Exception.GetType().Name -ne 'MemberExistsException') { throw } }
    }
    # Proof on the device (Nick: change the account name, and prove it): the account is in Administrators and its password signs
    # in (checked by Windows itself, no sign-in made). The password is dropped right after.
    $isAdmin = Test-NimbusLocalGroupMember $account
    Add-Type -AssemblyName System.DirectoryServices.AccountManagement
    $pc = New-Object DirectoryServices.AccountManagement.PrincipalContext([DirectoryServices.AccountManagement.ContextType]::Machine)
    $checkNote = ''
    try { $signsIn = $pc.ValidateCredentials($account, $value) }
    catch {
        # IMG0001082 (T480s, 2026-10-13): "the user has not been granted the requested logon type". Windows says that only after it
        # accepted the password: a policy already on the device (an Intune security baseline denies local accounts sign-in from
        # the network) refuses the kind of sign-in this check uses. The password is right; anything else still fails the step.
        if (-not (Test-NimbusLogonTypeDenied $_.Exception)) { throw }
        $signsIn = $true; $checkNote = ' (Windows accepted it; a policy on the device blocks local accounts from signing in over the network)'
    }
    finally { $pc.Dispose(); $value = $null }
    if (-not $isAdmin -or -not $signsIn) { throw "The local admin $account was set, but $(if (-not $isAdmin) { 'it is not in Administrators' } else { 'its password does not sign in' })" }
    # When it was set (no secret), so the ready watch can tell whether something (Intune LAPS) changes it before Ready.
    try {
        $set = (Get-LocalUser -Name $account).PasswordLastSet
        $rec = @{ account = $account; stepId = [string]$Step.id; setUtc = $(if ($set) { $set.ToUniversalTime().ToString('o') } else { (Get-Date).ToUniversalTime().ToString('o') }) }
        $dir = Join-Path $env:ProgramData 'Nimbus'
        if (Test-Path $dir) { $rec | ConvertTo-Json -Compress | Set-Content (Join-Path $dir 'local-admin.json') -Encoding UTF8 }
    }
    catch { if ($Context.Log) { & $Context.Log "Could not note when the local admin password was set: $($_.Exception.Message)" 'WARN' } }
    $data = @{ account = $account; administrator = $isAdmin; passwordChecked = $signsIn }
    if ($checkNote) { $data.networkLogonDenied = $true }
    if ($fingerprint) { $data.fingerprint = $fingerprint }
    return @{ Message = "$account set from ServiceNow (default until LAPS rotates it); in Administrators, password checked$checkNote$(if ($fingerprint) { "; fingerprint $fingerprint matches what ServiceNow sent" })"; Data = $data
        GateDetail = 'Password set from ServiceNow' }
}

function Clear-NimbusLastUser {
    # LogonUI offers the last account that signed in; after first boot that is the setup account.
    $key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\LogonUI'
    foreach ($n in 'LastLoggedOnUser', 'LastLoggedOnSAMUser', 'LastLoggedOnDisplayName', 'LastLoggedOnUserSID', 'SelectedUserSID', 'LastLoggedOnProvider') {
        Remove-ItemProperty -Path $key -Name $n -ErrorAction SilentlyContinue
    }
    # Winlogon keeps the name too, and a domain sign-in screen fills it in (Nick, 2026-11-02: Username NimbusSetup).
    $winlogon = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
    foreach ($n in 'LastUsedUsername', 'AltDefaultUserName') { Remove-ItemProperty -Path $winlogon -Name $n -ErrorAction SilentlyContinue }
}

function Invoke-StepBranding($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    # Lock screen and desktop wallpaper for every user, from the task sequence: HTTPS URLs with
    # pinned hashes (later the versioned branding bundle). PersonalizationCSP needs Enterprise or
    # Education; the images show from the next restart, so the sign-in screen already has them.
    $dir = Join-Path $env:WINDIR 'Web\Nimbus'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $csp = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\PersonalizationCSP'
    if (-not (Test-Path $csp)) { New-Item -Path $csp -Force | Out-Null }
    $set = @(); $proof = @{}
    foreach ($kind in @(@{ param = 'lockScreen'; csp = 'LockScreen'; words = 'lock screen' }, @{ param = 'wallpaper'; csp = 'Desktop'; words = 'wallpaper' })) {
        $image = Get-NimbusParam $Step $kind.param $null
        if ($image -and $image.url) {
            $ext = [IO.Path]::GetExtension(([Uri]$image.url).AbsolutePath)
            if ($ext -notin '.jpg', '.jpeg', '.png', '.bmp') { $ext = '.jpg' }
            $file = Join-Path $dir ($kind.param + $ext)
            Save-NimbusFile -Uri $image.url -Path $file -Sha256 $image.sha256 | Out-Null
        }
        else {
            # Not set in the task sequence: the Nimbus default that comes with the engine (Nick, 2026-10-12: "It should use default
            # nimbus until we set them on both"), each on its own. params.defaults = false leaves Windows' own.
            if ([string](Get-NimbusParam $Step 'defaults' $true) -in 'false', '0', 'no') { continue }
            $source = Join-Path $PSScriptRoot "nimbus-$($kind.param.ToLowerInvariant()).jpg"
            if (-not (Test-Path $source)) { continue }
            $file = Join-Path $dir ($kind.param + '.jpg')
            Copy-Item $source $file -Force
            $image = @{ sha256 = (Get-FileHash -Path $source -Algorithm SHA256).Hash.ToLowerInvariant(); default = $true }
        }
        foreach ($v in @(@("$($kind.csp)ImagePath", $file, 'String'), @("$($kind.csp)ImageUrl", $file, 'String'), @("$($kind.csp)ImageStatus", 1, 'DWord'))) {
            New-ItemProperty -Path $csp -Name $v[0] -Value $v[1] -PropertyType $v[2] -Force | Out-Null
        }
        # Proof (Nick: "I want them to 100% work"): read back what Windows will use and hash the image it points at.
        $back = Get-ItemProperty -Path $csp
        $onDisk = (Get-FileHash -Path $file -Algorithm SHA256).Hash.ToLowerInvariant()
        $ok = [string]$back."$($kind.csp)ImagePath" -eq $file -and [int]$back."$($kind.csp)ImageStatus" -eq 1 -and $onDisk -eq ([string]$image.sha256).ToLowerInvariant()
        if (-not $ok) { throw "The $($kind.words) did not set: Windows points at '$($back."$($kind.csp)ImagePath")', status $($back."$($kind.csp)ImageStatus")" }
        $proof[$kind.param] = @{ file = $file; sha256 = $onDisk; status = 1; default = [bool]$image.default }
        $set += $(if ($image.default) { "$($kind.words) (Nimbus default)" } else { $kind.words })
    }
    # No images in the task sequence: nothing to do, said plainly (it used to stop the job).
    if (-not $set.Count) { return @{ Message = 'No lock screen or wallpaper in this task sequence; skipped'; Data = @{ skipped = $true }; Friendly = 'No company images to set'; GateDetail = 'None set in the task sequence' } }
    $words = $set -join ' and '
    return @{ Message = "Branding set and checked: $($set -join ', ') (Windows points at each image, its SHA-256 matches)"; Data = @{ set = $set; proof = $proof }; Friendly = "Set the $words"; GateDetail = 'Shown from the next restart' }
}

function Invoke-StepSignInScreen($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    # Nobody is shown as signed in: the sign-in screen opens with empty fields for the user's work
    # account, and the setup account's last-user values are cleared.
    $hide = [bool](Get-NimbusParam $Step 'hideLastUser' $true)
    $sys = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
    New-ItemProperty -Path $sys -Name 'dontdisplaylastusername' -Value ([int]$hide) -PropertyType DWord -Force | Out-Null
    Clear-NimbusLastUser
    $words = if ($hide) { 'The sign-in screen opens with nobody signed in' } else { 'Prepared the sign-in screen' }
    return @{ Message = $(if ($hide) { 'The sign-in screen shows no previous user' } else { 'The sign-in screen keeps the last user' }); Data = @{ hideLastUser = $hide }; Friendly = $words }
}

function ConvertFrom-NimbusDsreg([string[]] $Lines) {
    # dsregcmd /status: whether Windows is Microsoft Entra joined, and to which tenant.
    $get = { param($k) $m = $Lines | Select-String -Pattern "^\s*$k\s*:\s*(.+?)\s*$" | Select-Object -First 1; if ($m) { $m.Matches[0].Groups[1].Value } else { '' } }
    return @{ entra = ((& $get 'AzureAdJoined') -eq 'YES'); tenant = (& $get 'TenantName'); domain = ((& $get 'DomainJoined') -eq 'YES') }
}

function Get-NimbusJoinState {
    <#
        Entra join from dsregcmd (and the Entra device ID); Intune enrollment from Windows' own MDM enrollment record (ProviderID
        "MS DM Server"), with the IDs that name it in Intune (Nick, 2026-10-11: "They are not in intune"): the Intune device ID
        (EntDMID), the MDM server, the enrolling account. An enrollment whose server is not Microsoft Intune does not count.
    #>
    $lines = @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
    $d = ConvertFrom-NimbusDsreg $lines
    $m = $lines | Select-String -Pattern '^\s*DeviceId\s*:\s*([0-9a-fA-F-]{36})' | Select-Object -First 1
    $d.entraDeviceId = $(if ($m) { $m.Matches[0].Groups[1].Value } else { '' })
    $d.intune = $false; $d.intuneDeviceId = ''; $d.mdmServer = ''; $d.enrolledBy = ''
    foreach ($k in @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue)) {
        $e = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
        if (-not $e -or [string]$e.ProviderID -ne 'MS DM Server') { continue }
        $dm = Get-ItemProperty (Join-Path $k.PSPath 'DMClient\MS DM Server') -ErrorAction SilentlyContinue
        $server = [string]$e.DiscoveryServiceFullURL
        $d.mdmServer = $server; $d.enrolledBy = [string]$e.UPN
        # Only a real ID: EntDMID reads 0 until Intune assigns one (IMG0001145, IMG0001148 at Ready).
        if ($dm -and [string]$dm.EntDMID -match '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$') { $d.intuneDeviceId = [string]$dm.EntDMID }
        # Intune's enrollment servers are under manage.microsoft.com (manage.microsoft.us and others for government clouds).
        if ($server -match '\.manage\.microsoft\.|manage\.microsoft\.com' -or -not $server) { $d.intune = $true }
    }
    return $d
}

function ConvertFrom-NimbusDmTime([string] $Text) {
    <# ConnInfo's ServerLastSuccessTime looks like UTC (20261029T135302Z) but is the device's local time (laptop, 2026-10-29:
       IMG0001148 checked in 1.8 minutes after a 13:51 CT Ready and it read 135302Z). Returned as real UTC in ISO 8601; text in
       any other shape comes back as it is. #>
    $t = [datetime]::MinValue
    if ([datetime]::TryParseExact(($Text -replace 'Z$', ''), "yyyyMMdd'T'HHmmss", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeLocal, [ref]$t)) {
        return $t.ToUniversalTime().ToString('o')
    }
    return $Text
}

function Get-NimbusIntuneSync {
    <#
        Whether Windows has finished an Intune check-in (an OMA-DM session with MS DM Server): the account's last-success time in
        ConnInfo, else DeviceManagement event 209 ("OMA-DM session ended") with success. Intune records the device's last sync and
        inventory (its serial) from that session, which is when Intune and IntuneSync list it. Returns @{ synced; when; source }.
    #>
    $when = $null; $src = $null
    foreach ($k in @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Accounts' -ErrorAction SilentlyContinue)) {
        $ci = Get-ItemProperty (Join-Path $k.PSPath 'Protected\ConnInfo') -ErrorAction SilentlyContinue
        if ($ci -and [string]$ci.ServerLastSuccessTime) { $when = ConvertFrom-NimbusDmTime ([string]$ci.ServerLastSuccessTime); $src = 'ConnInfo' }
    }
    if (-not $when) {
        try {
            $e = Get-WinEvent -LogName 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin' -FilterXPath '*[System[(EventID=209)]]' -MaxEvents 20 -ErrorAction Stop |
                Where-Object { $_.Message -match 'completed successfully|status: \(0x0\)' } | Select-Object -First 1
            if ($e) { $when = $e.TimeCreated.ToUniversalTime().ToString('o'); $src = 'event 209' }
        } catch { }
    }
    return @{ synced = [bool]$when; when = $when; source = $src }
}

function Resolve-NimbusControl {
    <#
        One answer to the device's control call while it waits for IT: the command to act on, and the refusals in a row so far.
        A job cancelled in ServiceNow ends on the device (laptop, 2026-10-12: a cancelled device kept waiting forever): ServiceNow
        says cancelled, or refuses the job (401, 403, 404, 410: its token is gone) three times in a row. A network error or a
        5xx is not a refusal and leaves the count as it was. The boot image has the same function (Start-Nimbus.ps1).
        -KeepWaiting: a wait for a person (the connect screen, the dashboard setup), where the device may sit off or asleep for hours
        and its token can lapse: refusals are only counted, never a cancel; only ServiceNow's own word (cancelled or abort) ends it.
    #>
    param($Response, $Status, [int] $Refused = 0, [switch] $KeepWaiting)
    if ($null -ne $Status -and "$Status" -match '^\d+$' -and [int]$Status -in 401, 403, 404, 410) {
        $n = $Refused + 1
        return @{ command = $(if ($n -ge 3 -and -not $KeepWaiting) { 'cancelled' } else { 'none' }); refused = $n }
    }
    if ($null -eq $Response) { return @{ command = 'none'; refused = $Refused } }
    $c = [string]$Response.command
    if ([string]$Response.state -eq 'cancelled' -or $c -eq 'cancelled') { $c = 'cancelled' }
    if ($c -notin 'retry', 'skip', 'abort', 'cancelled') { $c = 'none' }
    return @{ command = $c; refused = 0 }
}

function Update-NimbusPersonWait {
    <#
        A wait for a person (the connect screen, the dashboard setup) after one control call: whether it is over because ServiceNow has
        refused the job for -GraceHours in a row. The wait lasts while the job's token works, with no fixed end on the device (laptop,
        2026-11-13, (26) ASK 2: Keep Waiting moves the token past 72 h, 72 h at a time). At the cap ServiceNow lets the token lapse and the
        job needs attention; Keep Waiting there brings it back, so the device keeps waiting through -GraceHours of refusals (a day for IT
        to press it) before it gives up. -State: @{ refusedSince } kept between calls; $Refused: refusals in a row now (Resolve-NimbusControl).
        Returns @{ lapsed; hours }. -GraceHours 0: never over.
    #>
    param([Parameter(Mandatory)] [hashtable] $State, [int] $Refused, [datetime] $Now = (Get-Date), [double] $GraceHours = 24)
    if ($Refused -le 0) { $State.refusedSince = $null; return @{ lapsed = $false; hours = 0 } }
    if ($null -eq $State.refusedSince) { $State.refusedSince = $Now.ToUniversalTime() }
    $h = ($Now.ToUniversalTime() - ([datetime]$State.refusedSince)).TotalHours
    return @{ lapsed = ($GraceHours -gt 0 -and $h -ge $GraceHours); hours = [math]::Round($h, 1) }
}

function Test-NimbusViewerErrorLine([string] $Line) {
    # A line of the screen's viewer log (<splash.json>.viewer.log): an error it survived (Write-ViewerError, "HH:mm:ss message (line N)")
    # or a plain note (Write-ViewerNote: its screen size, a cancel asked). Only errors go to the job's timeline.
    return [bool]($Line -match '\(line \d+\)\s*$')
}

function Get-NimbusWinlogonWaits {
    <# Where a session start or sign-in spent its time: Winlogon's notification subscribers (Winlogon/Operational 811 began, 812
       finished, "<GPClient> ... notification event (0)") paired into how long each took, and the pauses of -GapSeconds or more between
       one finishing and the next beginning (IMG0001342: Group Policy 150 s at the session start, the profile 60 s at sign-in, then 60 s
       before the shell start, all off the company network). -Records: events with TimeCreated, Id, Message and RecordId (the log's
       own order, for events in the same instant). Longest first:
       @{ subscriber (empty for a pause); event; seconds; started; before (a pause: the subscriber that came next) }. #>
    param([object[]] $Records, [double] $GapSeconds = 10)
    $open = @{}; $out = @(); $lastEnd = $null
    foreach ($r in @($Records | Where-Object { $_ -and $_.Id -in 811, 812 } | Sort-Object TimeCreated, RecordId)) {
        $m = [regex]::Match([string]$r.Message, '<([^>]+)>.*?\((\d+)\)')
        if (-not $m.Success) { continue }
        $sub = $m.Groups[1].Value; $evn = [int]$m.Groups[2].Value; $key = "$sub|$evn"; $at = [datetime]$r.TimeCreated
        if ($r.Id -eq 811) {
            if ($lastEnd -and -not $open.Count -and ($at - $lastEnd).TotalSeconds -ge $GapSeconds) {
                $out += [pscustomobject]@{ subscriber = ''; event = $evn; seconds = [math]::Round(($at - $lastEnd).TotalSeconds, 1); started = $lastEnd; before = $sub }
            }
            $open[$key] = $at
        }
        elseif ($open.ContainsKey($key)) {
            $out += [pscustomobject]@{ subscriber = $sub; event = $evn; seconds = [math]::Round(($at - $open[$key]).TotalSeconds, 1); started = $open[$key]; before = '' }
            $open.Remove($key); $lastEnd = $at
        }
    }
    # Equal waits in the order they happened (Windows PowerShell's sort keeps no order of its own).
    return @($out | Sort-Object @{ Expression = 'seconds'; Descending = $true }, @{ Expression = 'started'; Descending = $false })
}

function Format-NimbusWinlogonWaits([object[]] $Waits, [double] $MinSeconds = 10, [int] $Top = 3) {
    # Get-NimbusWinlogonWaits in words for the job's timeline: "Group Policy at the session start 150 s; ...". Empty when nothing was slow.
    $names = @{ GPClient = 'Group Policy'; Profiles = 'the user profile'; TermSrv = 'Remote Desktop Services'; Sens = 'system event notifications'; TrustedInstaller = 'Windows servicing' }
    $when = @{ 0 = 'the session start'; 2 = 'sign-in'; 12 = 'the shell start' }
    # Flattened first: a list handed in inside another list still reads as its waits.
    $flat = @($Waits | ForEach-Object { $_ } | Where-Object { $_ -and $null -ne $_.PSObject.Properties['seconds'] })
    return (@($flat | Where-Object { [double]$_.seconds -ge $MinSeconds } | Select-Object -First $Top | ForEach-Object {
                $at = $(if ($when.ContainsKey([int]$_.event)) { $when[[int]$_.event] } else { "notification $($_.event)" })
                if ($_.subscriber) {
                    $who = $(if ($names.ContainsKey([string]$_.subscriber)) { $names[[string]$_.subscriber] } else { [string]$_.subscriber })
                    '{0} at {1} {2} s' -f $who, $at, $_.seconds
                }
                else {
                    $next = $(if ($names.ContainsKey([string]$_.before)) { $names[[string]$_.before] } else { [string]$_.before })
                    'a pause before {0} at {1} {2} s' -f $next, $at, $_.seconds
                }
            }) -join '; ')
}

function Save-NimbusSignInEvents {
    <# Windows' record of a stretch of time (a session start and sign-in) for support: every event of the logs that say why one is slow
       (Group Policy, Winlogon's subscribers, the User Profile Service, network identification, the shell) and the System log's warnings
       and errors, oldest first, into -Path. Returns the Winlogon waits (Get-NimbusWinlogonWaits). #>
    param([Parameter(Mandatory)] [datetime] $Since, [datetime] $Until = (Get-Date), [Parameter(Mandatory)] [string] $Path, [int] $MaxLines = 2000)
    $ev = @()
    foreach ($l in 'Microsoft-Windows-GroupPolicy/Operational', 'Microsoft-Windows-Winlogon/Operational', 'Microsoft-Windows-User Profile Service/Operational',
        'Microsoft-Windows-NetworkProfile/Operational', 'Microsoft-Windows-Shell-Core/Operational') {
        try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = $l; StartTime = $Since; EndTime = $Until } -ErrorAction Stop) } catch { }
    }
    try { $ev += @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; StartTime = $Since; EndTime = $Until; Level = 1, 2, 3 } -ErrorAction Stop) } catch { }
    $ev = @($ev | Sort-Object TimeCreated)
    $lines = @($ev | Select-Object -First $MaxLines | ForEach-Object {
            $msg = (([string]$_.Message) -replace '\s+', ' ').Trim(); if ($msg.Length -gt 400) { $msg = $msg.Substring(0, 400) }
            '{0:yyyy-MM-dd HH:mm:ss.fff} {1} {2}: {3}' -f $_.TimeCreated, $_.LogName, $_.Id, $msg })
    if (-not $lines.Count) { $lines = @("No events from $($Since.ToString('s')) to $($Until.ToString('s'))") }
    [IO.File]::WriteAllLines($Path, [string[]]$lines)
    # The waits one by one (never as one array inside another: IMG0001343's timing line failed on that).
    return @(Get-NimbusWinlogonWaits $ev)
}

function Start-NimbusIntuneSync {
    # An Intune check-in now, as the Company Portal's Sync does: the enrollment's own EnterpriseMgmt schedule.
    foreach ($en in @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue | Where-Object { [string](Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).ProviderID -eq 'MS DM Server' })) {
        $tasks = @(Get-ScheduledTask -TaskPath "\Microsoft\Windows\EnterpriseMgmt\$($en.PSChildName)\" -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like 'Schedule #3*' -or $_.TaskName -eq 'PushLaunch' })
        foreach ($tk in $tasks) { try { Start-ScheduledTask -InputObject $tk } catch { } }
    }
}

function Send-NimbusWaitBeat {
    <# Tells ServiceNow a long wait is still going, at most once every -EverySeconds: ServiceNow marks a job lost after 30 quiet
       minutes, and the ready check went quiet while it waited (IMG0001142: 30 minutes on Microsoft 365 Apps, then Needs Attention
       with the install still running). The device's line and the job's line say what is waited for and for how long. #>
    param($Context, [string] $What, [datetime] $Since, [int] $EverySeconds = 300)
    if (-not $Context) { return }
    $now = Get-Date
    if ($Context.LastWaitBeat -and ($now - [datetime]$Context.LastWaitBeat).TotalSeconds -lt $EverySeconds) { return }
    $Context.LastWaitBeat = $now
    $minutes = [int][math]::Floor(($now - $Since).TotalMinutes)
    $text = "$What, $minutes minute$(if ($minutes -ne 1) { 's' }) so far"
    try {
        if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -Detail $text }
        if ($Context.Log) { & $Context.Log "Heartbeat: $text" }
    }
    catch { if ($Context.Log) { & $Context.Log "Heartbeat could not be sent: $($_.Exception.Message)" 'WARN' } }
}

function Set-NimbusDefaultWallpaperImage {
    <# The company desktop wallpaper as Windows' own default image, so the first sign-in shows it (Nick, 2026-11-06: "Wallpaper did not
       set ... our policy in intune does not set the wallpaper so we need to set it the first time"): the default user's Wallpaper value
       alone loses to Windows' default theme at the first sign-in (IMG0001203). The image is the one a registry step of this job names
       (HKDU\Control Panel\Desktop, Wallpaper; the company wallpapers package puts the file there). Windows' img0.jpg and its 4K sizes
       are replaced, as SCCM's customization did (TrustedInstaller files: ownership to Administrators first). A user can still pick another.
       Never stops the job. -WindowsDir is for tests. Returns what it did, or why not. #>
    param($Plan, [string] $WindowsDir = $env:SystemRoot, [string] $DefaultProfile = (Join-Path $env:SystemDrive 'Users\Default'))
    $file = $null
    foreach ($s in @($Plan.steps | Where-Object { $_ -and $_.type -eq 'registry' -and $_.disabled -ne $true })) {
        foreach ($v in @($s.params.values)) { if ([string]$v.key -match '^(?i)HKDU\\Control Panel\\Desktop$' -and [string]$v.name -eq 'Wallpaper' -and [string]$v.value) { $file = [string]$v.value } }
    }
    if (-not $file) { return @{ set = $false; text = 'no company wallpaper in this sequence' } }
    if (-not (Test-Path -LiteralPath $file)) { return @{ set = $false; text = "the company wallpaper $file is not on the device" } }
    $targets = @(@(Join-Path $WindowsDir 'Web\Wallpaper\Windows\img0.jpg') + @(Get-ChildItem (Join-Path $WindowsDir 'Web\4K\Wallpaper\Windows') -Filter 'img0_*.jpg' -ErrorAction SilentlyContinue | ForEach-Object FullName)) |
        Where-Object { Test-Path -LiteralPath $_ }
    $done = 0; $failed = @()
    foreach ($t in $targets) {
        try {
            & takeown.exe /f $t /a 2>&1 | Out-Null
            & icacls.exe $t /grant '*S-1-5-32-544:F' '*S-1-5-18:F' 2>&1 | Out-Null
            Copy-Item -LiteralPath $file -Destination $t -Force -ErrorAction Stop
            $done++
        }
        catch { $failed += "$(Split-Path $t -Leaf): $($_.Exception.Message)" }
    }
    # Windows' cached copy for new profiles, so the first sign-in builds it from the new image.
    Remove-Item (Join-Path $DefaultProfile 'AppData\Roaming\Microsoft\Windows\Themes\TranscodedWallpaper') -Force -ErrorAction SilentlyContinue
    return @{ set = ($done -gt 0); images = $done; file = $file
        text = "Windows' default wallpaper is now $(Split-Path $file -Leaf) ($done of $(@($targets).Count) images)$(if ($failed) { "; not replaced: $($failed -join '; ')" })" }
}

function Invoke-StepGate($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    # Before the checks, never a reason to stop: the company wallpaper for the first sign-in.
    $wall = $null
    try { $wall = Set-NimbusDefaultWallpaperImage -Plan $Context.Plan; & $Context.Log "Wallpaper: $($wall.text)" }
    catch { & $Context.Log "Wallpaper: not set ($($_.Exception.Message))" }
    # Devices that came up only after the drivers restart (Intel audio's codec, IMG0001269) get theirs from the pack the drivers
    # step kept; then the pack goes. Never a reason to stop.
    $drivers = Join-Path $env:ProgramData 'Nimbus\Drivers'
    $driversLate = $null
    # What this pass installs goes on the ready check's event as data.driversLate (29a; [] when none), read before the pack goes.
    $lateRows = @{ driversLate = @() }
    if (Test-Path -LiteralPath (Join-Path $drivers 'expanded')) {
        try {
            $driversLate = Invoke-NimbusDriverCatchUp -Expanded (Join-Path $drivers 'expanded') -Log $Context.Log -Batch (Join-Path $drivers 'gate')
            if (@($driversLate.infs).Count) { $lateRows = Get-NimbusDriverReport -Infs @($driversLate.infs) -InfIds $driversLate.infIds -Context $Context -Results $driversLate.results -Root (Join-Path $drivers 'expanded') -Key 'driversLate' }
        }
        catch { & $Context.Log "Drivers after the restart: $($_.Exception.Message)" 'WARN' }
        finally { Remove-Item -LiteralPath $drivers -Recurse -Force -ErrorAction SilentlyContinue }
        if ($driversLate -and $driversLate.installed) { & $Context.Log "Ready check: $($driversLate.installed) driver file(s) for devices that came up after the restart" }
    }
    $checks = [ordered]@{}
    $checks.windows = [bool](Get-CimInstance Win32_OperatingSystem).Caption
    $checks.name = ($env:COMPUTERNAME -eq $Context.Plan.device.name)
    # The joins this job was asked to make (the enrollment package step on, its condition true): Entra joined and enrolled in
    # Intune, waited for a while (enrollment can trail Windows setup by minutes), so Ready means the device really joined.
    $ppkg = @($Context.Plan.steps | Where-Object { $_.type -eq 'provisioning-package' -and $_.disabled -ne $true }) | Select-Object -First 1
    $join = $null; $sync = $null; $checkInLater = $false
    $checkInFile = Join-Path $env:ProgramData 'Nimbus\intune-checkin.json'
    Remove-Item $checkInFile -Force -ErrorAction SilentlyContinue
    # A hybrid job runs the same package (Nick, 2026-10-26: "Its the same PPKG, even our SCCM image runs the PPKG to enroll the
    # device into intune immediately"): on a domain-joined device it enrolls in Intune and joins Entra (Nick, 2026-10-29: the package
    # does both, not Entra Connect), but a real hybrid device was not Entra joined yet at Ready (IMG0001137) while every lab one was,
    # so the check is the Intune enrollment; the Entra state goes in the dsreg data and the ready watch's check-in event.
    $odjStep = @($Context.Plan.steps | Where-Object { $_.type -eq 'offline-domain-join' -and $_.disabled -ne $true }) | Select-Object -First 1
    $hybrid = [bool]($odjStep -and (Test-NimbusCondition $odjStep.when $Context.Variables))
    if ($ppkg -and (Test-NimbusCondition $ppkg.when $Context.Variables)) {
        $from = Get-Date; $until = $from.AddMinutes([int](Get-NimbusParam $Step 'joinMinutes' 15))
        # (83e) case 7: a package given up with no network (or applied while it was out) is still on the disk; with no sign of a join
        # it goes in again, once per ready check (its own retries and IT's Retry each run it once more): at once when it was given up,
        # joinAgainMinutes (5) after it was applied otherwise, so a join already under way is not disturbed.
        $againAfter = [double](Get-NimbusParam $Step 'joinAgainMinutes' 5); $tried = $false
        $EnrollmentState = $(if ($Context.EnrollmentState) { $Context.EnrollmentState } else { { Get-NimbusEnrollmentPending } })
        $EnrollAgain = $(if ($Context.EnrollAgain) { $Context.EnrollAgain } else { { Invoke-NimbusPendingEnrollment $Context -Again } })
        $EnrollmentDone = $(if ($Context.EnrollmentDone) { $Context.EnrollmentDone } else { { Remove-NimbusEnrollmentPackage } })
        do {
            $join = Get-NimbusJoinState; if (($join.entra -or $hybrid) -and $join.intune) { break }
            $pend = & $EnrollmentState
            if (-not $tried -and $pend.staged -and -not $join.entra -and -not $join.intune) {
                $since = $null; if ($pend.appliedAt) { try { $since = ((Get-Date).ToUniversalTime() - ([datetime]$pend.appliedAt).ToUniversalTime()).TotalMinutes } catch { } }
                if ($pend.gaveUp -or -not $pend.applied -or $null -eq $since -or $since -ge $againAfter) {
                    $tried = $true
                    & $Context.Log "Ready check: no Microsoft Entra join or Intune enrollment yet and the enrollment package is still here ($(if ($pend.gaveUp) { 'given up' } elseif ($pend.applied) { "applied $([int]$since) minutes ago" } else { 'not applied' })); applying it again"
                    [void](& $EnrollAgain)
                    # Time for the join after it, whatever was left of the wait.
                    $until = [datetime]([math]::Max($until.Ticks, (Get-Date).AddMinutes($againAfter).Ticks))
                    continue
                }
            }
            Send-NimbusWaitBeat $Context 'Waiting for the Intune enrollment' $from; Start-Sleep -Seconds 10
        } while ((Get-Date) -lt $until)
        # Joined: the package (the tenant's enrollment token) is not needed on the disk any more.
        if (($join.entra -or $hybrid) -and $join.intune) { if (& $EnrollmentDone) { & $Context.Log 'Ready check: the join is confirmed, so the enrollment package is off the disk' } }
        # The screen's row (left waiting by the boot image step): what the ready check found.
        $joinedOk = [bool](($join.entra -or $hybrid) -and $join.intune)
        Set-NimbusGateRow $Context 'joined' $(if ($joinedOk) { 'ok' } else { 'bad' }) $(if ($joinedOk) { if ($hybrid) { 'Enrolled in Intune; the Entra join follows' } elseif ($join.tenant) { [string]$join.tenant } else { 'Joined and enrolled in Intune' } } elseif (-not $join.entra -and -not $hybrid) { 'Not joined yet' } else { 'No Intune enrollment yet' })
        if (-not $hybrid) { $checks.joined = [bool]$join.entra }
        $checks.intune = [bool]$join.intune
        # Enrolled is not enough (laptop, 2026-10-11: LAB-DIMTEST0002 enrolled but never checked in, so Intune had no serial and
        # IntuneSync did not list it): an Intune sync is asked for. Ready no longer waits for its first success (Nick, 2026-10-29:
        # IMG0001147 spent 17 of its 42 minutes on it): when it has not come by the end of the waits below, the ready watch confirms
        # it after Ready and reports it (intune-checkin.json). syncMinutes above 0 makes it a ready check again, waited for that long.
        if (($join.entra -or $hybrid) -and $join.intune) {
            $syncMinutes = [int](Get-NimbusParam $Step 'syncMinutes' 0)
            if ($syncMinutes -gt 0) {
                $from = Get-Date; $syncUntil = $from.AddMinutes($syncMinutes); $asked = [datetime]::MinValue
                do {
                    $sync = Get-NimbusIntuneSync; if ($sync.synced) { break }
                    if (((Get-Date) - $asked).TotalSeconds -ge 60) { Start-NimbusIntuneSync; $asked = Get-Date }
                    Send-NimbusWaitBeat $Context 'Waiting for the first Intune check-in' $from; Start-Sleep -Seconds 10
                } while ((Get-Date) -lt $syncUntil)
                $checks.intuneSync = [bool]$sync.synced
            }
            else { Start-NimbusIntuneSync; $checkInLater = $true }
        }
    }
    # Microsoft 365 Apps started in the background by the Office step: Ready waits for it (it overlapped the waits above).
    $office = Wait-NimbusOffice -Context $Context
    if ($null -ne $office) { $checks.office = [bool]$office.ok }
    # Drivers left for Windows (NimbusDriversLate), installing in the background since the drivers step: Ready waits for them too.
    $lateDrivers = Wait-NimbusLateDrivers -Context $Context
    if ($null -ne $lateDrivers) {
        $checks.drivers = [bool]$lateDrivers.ok
        Set-NimbusGateRow $Context 'drivers' $(if ($lateDrivers.ok) { 'ok' } else { 'bad' }) $(if ($lateDrivers.ok) { "$($lateDrivers.count) installed while setup ran$(if ($lateDrivers.restart) { '; finishing at a restart' })" } else { $lateDrivers.why })
    }
    # Hybrid jobs: Windows joined the domain in its setup (the join file); its secure channel to the domain proves it (the ready
    # check row "Joined to the domain", gate key domain), waited for up to domainMinutes while the network settles.
    $odj = @($Context.Plan.steps | Where-Object { $_.type -eq 'offline-domain-join' -and $_.disabled -ne $true }) | Select-Object -First 1
    $domain = $null
    if ($odj -and (Test-NimbusCondition $odj.when $Context.Variables)) {
        # Off the company network no domain controller answers at all: joined is enough then, and Windows connects to the domain on
        # the office network or VPN (Nick, 2026-10-23: "They should connect to the domain and still take us to the login screen").
        # A domain controller that answers but refuses this computer still fails the check.
        $from = Get-Date; $until = $from.AddMinutes([int](Get-NimbusParam $Step 'domainMinutes' 10))
        $offlineAfter = (Get-Date).AddSeconds([int](Get-NimbusParam $Step 'domainOfflineSeconds' 30))
        do {
            $domain = Get-NimbusDomainState
            if ($domain.ok) { break }
            if ($domain.partOfDomain -and -not $domain.dcFound -and (Get-Date) -ge $offlineAfter) { $domain.ok = $true; $domain.offline = $true; break }
            Send-NimbusWaitBeat $Context 'Waiting for the domain to answer' $from; Start-Sleep -Seconds 10
        } while ((Get-Date) -lt $until)
        $checks.domain = [bool]$domain.ok
        $Context.DomainState = $domain
        # With the connect screen armed (the Secure Client step), the VPN brings the domain in next.
        $offlineNote = $(if (Test-Path (Join-Path $env:ProgramData 'Nimbus\first-sign-in.json')) { 'connects over the VPN next' } else { 'connects on the office network' })
        Set-NimbusGateRow $Context 'domain' $(if ($domain.ok) { 'ok' } else { 'bad' }) $(if ($domain.offline) { "$($domain.domain) ($offlineNote)" } elseif ($domain.ok) { $domain.domain } else { $domain.why })
    }
    # The ConfigMgr client started in the background: when it is installed by now, its check-in is asked for here (never waited for, never
    # a reason to stop); else the ready watch does it after Ready.
    try { Invoke-NimbusConfigMgrFollowUp -Context $Context } catch { & $Context.Log "ConfigMgr client follow-up: $($_.Exception.Message)" 'WARN' }
    # The first check-in had the waits above to arrive; when it has not, the ready watch takes it over.
    if ($checkInLater) {
        $sync = Get-NimbusIntuneSync
        if ($sync.synced) { $checks.intuneSync = $true }
        else { [IO.File]::WriteAllText($checkInFile, (@{ step = [string]$Step.id; asked = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json -Compress)) }
    }
    $failed = @($checks.Keys | Where-Object { -not $checks[$_] })
    if ($failed.Count) {
        $why = @($failed | ForEach-Object { switch ($_) { 'office' { $office.why } 'domain' { $domain.why } 'drivers' { $lateDrivers.why } 'name' { "the device name is $env:COMPUTERNAME" } 'joined' { 'Windows is not Microsoft Entra joined (dsregcmd)' } 'intune' { 'Windows has no Intune enrollment yet' } 'intuneSync' { 'enrolled in Intune but it has not checked in yet' } default { $_ } } })
        throw "Ready gate failed: $($why -join '; ')"
    }
    # The checks in the words the splash uses, not their keys.
    $named = @{ windows = 'Windows installed'; name = 'device name'; drivers = 'drivers'; bios = 'BIOS settings'; joined = 'Microsoft Entra join'; domain = 'domain join'; intune = 'Intune enrollment'; intuneSync = 'first Intune check-in'; office = 'Microsoft 365 Apps'; admin = 'local administrator'; branding = 'lock screen and wallpaper' }
    $list = @(@($checks.Keys) | ForEach-Object { if ($named[[string]$_]) { $named[[string]$_] } else { [string]$_ } })
    $data = [ordered]@{}; foreach ($k in $checks.Keys) { $data[$k] = $checks[$k] }
    if ($join -and $join.tenant) { $data.tenant = $join.tenant }
    # What dsregcmd shows at Ready (laptop, 2026-10-26: record it for hybrid jobs): Entra joined, domain joined, the MDM enrollment.
    if ($join) { $data.dsreg = [ordered]@{ azureAdJoined = [bool]$join.entra; domainJoined = [bool]$join.domain; mdmEnrolled = [bool]$join.intune; mdmServer = [string]$join.mdmServer } }
    # The IDs that find this device in Entra and Intune (Graph managedDevices/{intuneDeviceId}, devices?$filter=deviceId eq ...).
    if ($join) { foreach ($k in 'entraDeviceId', 'intuneDeviceId', 'mdmServer', 'enrolledBy') { if ($join[$k]) { $data[$k] = $join[$k] } } }
    if ($sync -and $sync.when) { $data.intuneSynced = $sync.when }
    $later = ($checkInLater -and -not $checks.intuneSync)
    if ($later) { $data.intuneCheckIn = 'after Ready' }
    if ($office -and $office.ok) { $data.officeVersion = $office.version; $data.officeMinutes = $office.minutes }
    if ($domain -and $domain.ok) { $data.domainName = $domain.domain; $data.domainOffline = [bool]$domain.offline }
    if ($lateDrivers) { $data.lateDrivers = $lateDrivers.count; $data.lateDriversMinutes = $lateDrivers.minutes; $data.lateDriversExit = $lateDrivers.exitCode }
    # Each ID only when Windows has one (IMG0001137 said Entra device with nothing after it).
    $ids = (@($(if ($join -and $join.intuneDeviceId) { "Intune device $($join.intuneDeviceId)" }), $(if ($join -and $join.entraDeviceId) { "Entra device $($join.entraDeviceId)" })) | Where-Object { $_ }) -join ', '
    if ($ids) { $ids = "; $ids" }
    $fw = Get-NimbusFirmwareReport -Variables $Context.Variables
    foreach ($k in $fw.Data.Keys) { $data[$k] = $fw.Data[$k] }
    if ($wall) { $data.defaultWallpaper = [string]$wall.text }
    foreach ($k in $lateRows.Keys) { $data[$k] = $lateRows[$k] }
    # The devices still without a working driver at Ready, for the job page (the newest first boot list wins there; [] when none).
    $data.problemDevices = Get-NimbusProblemDevices
    if (@($data.problemDevices).Count) { & $Context.Log "Devices with a problem at the ready check: $((@($data.problemDevices) | ForEach-Object { "$($_.name) (code $($_.code))" }) -join '; ')" 'WARN' }
    return @{ Message = "Every ready check passed: $($list -join ', ')$(if ($join -and $join.tenant) { " ($($join.tenant))" })$ids$(if ($later) { '; the first Intune check-in is confirmed after Ready' })$($fw.Text)"; Data = $data; Friendly = 'Every ready check passed' }
}

function Wait-NimbusIntuneCheckIn {
    <# The first Intune check-in after Ready (the ready watch, when the ready check did not wait for it): a sync asked for once a
       minute, Windows read every -PollSeconds, up to -Minutes. Returns @{ synced; when; minutes } (minutes waited). -Probe and
       -Nudge stand in for Windows in tests. #>
    param([double] $Minutes = 13, [scriptblock] $Probe = { Get-NimbusIntuneSync }, [scriptblock] $Nudge = { Start-NimbusIntuneSync },
        [double] $PollSeconds = 10, [int] $NudgeSeconds = 60)
    $from = Get-Date; $until = $from.AddMinutes($Minutes); $asked = [datetime]::MinValue
    do {
        $s = & $Probe
        if ($s -and $s.synced) { return @{ synced = $true; when = $s.when; minutes = [math]::Round(((Get-Date) - $from).TotalMinutes, 1) } }
        if (((Get-Date) - $asked).TotalSeconds -ge $NudgeSeconds) { & $Nudge; $asked = Get-Date }
        Start-Sleep -Milliseconds ([int]($PollSeconds * 1000))
    } while ((Get-Date) -lt $until)
    return @{ synced = $false; when = $null; minutes = $Minutes }
}
#endregion

#region Cisco Secure Client (the step secure-client; ServiceNow side by the laptop, 2026-10-24)
function Get-NimbusMsiProperty([string] $Path, [string] $Name = 'ProductVersion') {
    # A property of an msi (read only, Windows Installer), or $null.
    try {
        $wi = New-Object -ComObject WindowsInstaller.Installer
        $db = $wi.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $wi, @($Path, 0))
        $view = $db.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $db, @("SELECT Value FROM Property WHERE Property = '$Name'"))
        [void]$view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null)
        $rec = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)
        $v = $(if ($rec) { [string]$rec.GetType().InvokeMember('StringData', 'GetProperty', $null, $rec, 1) } else { $null })
        [void]$view.GetType().InvokeMember('Close', 'InvokeMethod', $null, $view, $null)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($db)
        return $v
    }
    catch { return $null }
}

function Test-NimbusCiscoSigned([string] $Path) {
    # Signed by Cisco, and the signature is valid (Authenticode).
    $s = Get-AuthenticodeSignature -LiteralPath $Path -ErrorAction SilentlyContinue
    return [bool]($s -and $s.Status -eq 'Valid' -and $s.SignerCertificate -and $s.SignerCertificate.Subject -match 'O="?Cisco Systems')
}

function Install-NimbusMsi([string] $Path, [string] $LogFile, [int] $TimeoutSeconds = 600) {
    # msiexec /i quietly, no restart, verbose log; exit code ($null when stopped after -TimeoutSeconds).
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\msiexec.exe') -ArgumentList "/i `"$Path`" /qn /norestart /l*v `"$LogFile`"" -PassThru -WindowStyle Hidden
    if (-not $p.WaitForExit($TimeoutSeconds * 1000)) { try { $p.Kill() } catch { }; return $null }
    return $p.ExitCode
}

function Get-NimbusFirstSignInMode($Step) {
    <# How a remote hybrid device gets its first domain sign-in (params.firstSignIn): connect (the default, Nimbus's connect screen:
       the setup session connects the VPN and signs the user in once, so Windows remembers it), start-before-logon (Cisco's network
       sign-in button; needs a VPN connection that does not use SAML, which CONTOSO's does: IMG0001124, 2026-10-24) or off. Before
       firstSignIn there was only startBeforeLogon; its off still means off. #>
    $m = [string](Get-NimbusParam $Step 'firstSignIn' '')
    if (-not $m) { $m = $(if ([string](Get-NimbusParam $Step 'startBeforeLogon' '') -eq 'off') { 'off' } else { 'connect' }) }
    if ($m -notin 'connect', 'start-before-logon', 'off') { throw "firstSignIn is '$m'; it must be connect, start-before-logon or off" }
    return $m
}

function Get-NimbusSecureClientUi {
    # The Secure Client window (5.x csc_ui.exe, AnyConnect 4.x vpnui.exe), or $null.
    foreach ($p in "${env:ProgramFiles(x86)}\Cisco\Cisco Secure Client\UI\csc_ui.exe", "$env:ProgramFiles\Cisco\Cisco Secure Client\UI\csc_ui.exe",
        "${env:ProgramFiles(x86)}\Cisco\Cisco AnyConnect Secure Mobility Client\vpnui.exe") { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
    return $null
}

function Get-NimbusDomainNetbios([string] $DnsDomain) {
    # The domain's short name for DOMAIN\user, read locally (no domain controller needed): SYSTEM's USERDOMAIN on a domain member,
    # Winlogon's CachePrimaryDomain, else the first label of the DNS name.
    $d = [string]$env:USERDOMAIN
    if ($d -and $d -ne $env:COMPUTERNAME -and $d -notin 'WORKGROUP', 'NT AUTHORITY') { return $d.ToUpperInvariant() }
    $d = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -Name CachePrimaryDomain -ErrorAction SilentlyContinue).CachePrimaryDomain
    if ($d -and $d -ne $env:COMPUTERNAME) { return $d.ToUpperInvariant() }
    return ([string]($DnsDomain -split '\.')[0]).ToUpperInvariant()
}

function Test-NimbusDomainAnswers([string] $Domain, [int] $TimeoutMs = 1500) {
    <# Whether a domain controller of $Domain answers from this network right now: its DNS record, asked of every DNS server the
       adapters have (straight, so an answer cached from before the VPN connected never hides it), then its LDAP port. Quick off the
       company network. The connect screen has its own copy (it runs as the setup account, without this module). #>
    $servers = @(Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object { $_.ServerAddresses } | Where-Object { $_ } | Select-Object -Unique)
    $srv = @()
    foreach ($s in @($servers) + @($null)) {
        try {
            $q = @{ Name = "_ldap._tcp.dc._msdcs.$Domain"; Type = 'SRV'; QuickTimeout = $true; ErrorAction = 'Stop' }
            if ($s) { $q.Server = $s }
            $srv = @(Resolve-DnsName @q | Where-Object { $_.Type -eq 'SRV' } | Sort-Object Priority, Weight)
        }
        catch { }
        if ($srv.Count) { break }
    }
    foreach ($r in @($srv | Select-Object -First 3)) {
        $c = New-Object Net.Sockets.TcpClient
        try { if ($c.ConnectAsync([string]$r.NameTarget, [int]$r.Port).Wait($TimeoutMs) -and $c.Connected) { return $true } } catch { } finally { $c.Close() }
    }
    return $false
}

function Find-NimbusDomainProfile([string] $Account) {
    <# The Windows profile of an account (DOMAIN\user or user@domain): @{ sid; path; account } or $null. Windows makes a profile only
       for an account it has signed in, so for the connect screen it proves the sign-in worked. #>
    $list = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList'
    $sid = $null
    try { $sid = ([Security.Principal.NTAccount]$Account).Translate([Security.Principal.SecurityIdentifier]).Value } catch { }
    $hit = $null
    if ($sid) { $hit = Get-ItemProperty -LiteralPath (Join-Path $list $sid) -ErrorAction SilentlyContinue }
    else {
        # The name did not resolve (the VPN went down): a profile of a domain account (not this computer's) in a folder of that name.
        $machine = $null; try { $machine = (Get-LocalUser -ErrorAction Stop | Select-Object -First 1).SID.AccountDomainSid.Value } catch { }
        $name = (($Account -split '\\')[-1] -split '@')[0]
        $hit = @(Get-ChildItem -LiteralPath $list -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath -ErrorAction SilentlyContinue } |
            Where-Object { $_.PSChildName -like 'S-1-5-21-*' -and (-not $machine -or -not $_.PSChildName.StartsWith("$machine-")) -and
                (Split-Path ([string]$_.ProfileImagePath) -Leaf) -match ('^' + [regex]::Escape($name) + '(\.|$)') }) | Select-Object -First 1
        if ($hit) { $sid = $hit.PSChildName }
    }
    if (-not $hit) { return $null }
    $named = $Account; try { $named = ([Security.Principal.SecurityIdentifier]$sid).Translate([Security.Principal.NTAccount]).Value } catch { }
    return @{ sid = $sid; path = [string]$hit.ProfileImagePath; account = $named }
}

function Set-NimbusLastUser([string] $Account, [string] $Sid) {
    # The sign-in screen offers this account (DOMAIN\user), as after a sign-in of its own.
    $key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\LogonUI'
    if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
    foreach ($n in 'LastLoggedOnUser', 'LastLoggedOnSAMUser') { New-ItemProperty -Path $key -Name $n -Value $Account -PropertyType String -Force | Out-Null }
    New-ItemProperty -Path $key -Name 'LastLoggedOnUserSID' -Value $Sid -PropertyType String -Force | Out-Null
    New-ItemProperty -Path $key -Name 'SelectedUserSID' -Value $Sid -PropertyType String -Force | Out-Null
}

function Invoke-StepSecureClient($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    <# Cisco Secure Client at first boot (Nick, 2026-10-24: "sometimes we change our default anyconnect profile as well as version of
       cisco so we need to be able to easily change it within the task sequence"). params: core, sbl, profile (each { url, sha256 }
       from three Content Library items), profileName, version, firstSignIn (Get-NimbusFirstSignInMode; startBeforeLogon before
       it), timeoutMinutes. The VPN is installed when missing or older. firstSignIn connect (the default) arms the connect screen at
       the end of first boot (first-sign-in.json). start-before-logon installs the Start Before Login module too, sets the profile's
       UseStartBeforeLogon to true, and registers the one-time task that turns it off and removes the module after the first domain
       sign-in (packages\sbl-first-logon). Every file is hash-checked, the msis must be Cisco-signed and of `version`. #>
    . (Join-Path $PSScriptRoot 'Sbl\SblFirstLogon.Common.ps1')
    $version = [string](Get-NimbusParam $Step 'version' '')
    $firstSignIn = Get-NimbusFirstSignInMode $Step
    # The proof keeps the laptop's startBeforeLogon words: first-sign-in only for Cisco's own button.
    $mode = $(if ($firstSignIn -eq 'start-before-logon') { 'first-sign-in' } else { 'off' })
    $profileName = [string](Get-NimbusParam $Step 'profileName' 'SecureClient-Full.xml')
    if ($profileName -notmatch '^[A-Za-z0-9 ._-]+\.xml$') { throw "The profile name '$profileName' is not a plain .xml file name" }
    $timeout = [math]::Max(1, [math]::Min(60, [int](Get-NimbusParam $Step 'timeoutMinutes' 10)))
    $root = Join-Path $env:ProgramData 'Nimbus\SecureClient'
    [void][IO.Directory]::CreateDirectory($root)
    $logDir = $(if ($Context.LogFile) { Split-Path $Context.LogFile } else { $root })
    $get = {
        param([string] $Key, [string] $File, [bool] $Required)
        $f = Get-NimbusParam $Step $Key $null
        if (-not $f -or -not $f.url) { if ($Required) { throw "The Secure Client step has no $Key file (params.$Key { url, sha256 })" } else { return $null } }
        if ([string]$f.sha256 -notmatch '^[0-9a-fA-F]{64}$') { throw "The Secure Client step's $Key file has no SHA-256" }
        $path = Join-Path $root $File
        Save-NimbusFile -Uri ([string]$f.url) -Path $path -Sha256 ([string]$f.sha256) | Out-Null
        return $path
    }
    if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -CreepTo 0.3 -Detail 'Downloading Cisco Secure Client' }
    $coreMsi = & $get 'core' 'core-vpn.msi' $true
    $sblMsi = $(if ($mode -eq 'first-sign-in') { & $get 'sbl' 'sbl.msi' $true } else { $null })
    $profileFile = & $get 'profile' $profileName $false
    foreach ($m in @($coreMsi, $sblMsi) | Where-Object { $_ }) {
        if (-not (Test-NimbusCiscoSigned $m)) { throw "$(Split-Path $m -Leaf) is not signed by Cisco (or its signature is not valid); nothing was installed" }
        $v = Get-NimbusMsiProperty $m 'ProductVersion'
        if ($version -and $v -ne $version) { throw "$(Split-Path $m -Leaf) is version $v, not $version; nothing was installed" }
    }
    if ($profileFile) { try { $px = [xml][IO.File]::ReadAllText($profileFile); if ($px.DocumentElement.LocalName -ne 'AnyConnectProfile') { throw 'not an AnyConnectProfile' } } catch { throw "The profile is not a Secure Client profile ($($_.Exception.Message)); nothing was installed" } }
    $coreVersion = Get-NimbusMsiProperty $coreMsi 'ProductVersion'
    $restart = $false; $did = @(); $taskRegistered = $false
    # 1. Secure Client itself, when missing or older.
    $have = Get-SecureClientCore
    if (-not $have -or ($coreVersion -and [version]$have.Version -lt [version]$coreVersion)) {
        if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0.3 -CreepTo 0.7 -Detail "Installing Cisco Secure Client $coreVersion" }
        $code = Install-NimbusMsi -Path $coreMsi -LogFile (Join-Path $logDir 'secure-client-vpn.log') -TimeoutSeconds ($timeout * 60)
        if ($null -eq $code) { throw "Cisco Secure Client did not finish installing within $timeout minutes" }
        if ($code -notin 0, 3010, 1641) { throw "Cisco Secure Client did not install (msiexec $code; log secure-client-vpn.log)" }
        if ($code -ne 0) { $restart = $true }
        $did += "Secure Client $coreVersion installed$(if ($have) { " (was $($have.Version))" })"
        $have = Get-SecureClientCore
        if (-not $have) { throw 'Cisco Secure Client says it installed, but Windows does not list it' }
    }
    else { $did += "Secure Client $($have.Version) already installed" }
    # 2. The profile, in Secure Client's profile folder.
    $profilePath = Join-Path 'C:\ProgramData\Cisco\Cisco Secure Client\VPN\Profile' $profileName
    if ($profileFile) {
        [void][IO.Directory]::CreateDirectory((Split-Path $profilePath))
        Copy-Item -LiteralPath $profileFile -Destination $profilePath -Force
        $did += "profile $profileName placed"
    }
    # 3. Start Before Logon for the first sign-in.
    if ($mode -eq 'first-sign-in') {
        if (-not (Test-Path -LiteralPath $profilePath)) { throw "Start Before Logon needs the profile $profilePath, and the step has none" }
        $sbl = Get-SblModule
        if (-not $sbl -or $sbl.Version -ne $have.Version) {
            if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0.7 -CreepTo 0.9 -Detail 'Adding Start Before Logon for the first sign-in' }
            $code = Install-NimbusMsi -Path $sblMsi -LogFile (Join-Path $logDir 'secure-client-sbl.log') -TimeoutSeconds ($timeout * 60)
            if ($null -eq $code) { throw "The Start Before Login module did not finish installing within $timeout minutes" }
            if ($code -notin 0, 3010, 1641) { throw "The Start Before Login module did not install (msiexec $code; log secure-client-sbl.log)" }
            $did += 'Start Before Login module installed'
        }
        [void](Set-SblProfileFlag -Path $profilePath -On $true)
        # The one-time cleanup, out of the engine folder (Nimbus tidies that), registered as the package does.
        $state = Join-Path $env:ProgramData 'Nimbus\SblFirstLogon'
        [void][IO.Directory]::CreateDirectory($state)
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Sbl\Invoke-SblFirstLogonCleanup.ps1'), (Join-Path $PSScriptRoot 'Sbl\SblFirstLogon.Common.ps1') -Destination $state -Force
        $proof = Join-Path $env:ProgramData 'Nimbus\sbl-first-logon.installed'
        $a = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$state\Invoke-SblFirstLogonCleanup.ps1`" -ProfilePath `"$profilePath`" -StateDir `"$state`" -ProofFile `"$proof`""
        Register-ScheduledTask -TaskName $script:SblTaskName -Action (New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $a) `
            -Principal (New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest) `
            -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15)) `
            -Trigger (New-ScheduledTaskTrigger -AtLogOn) -Force | Out-Null
        $taskRegistered = [bool](Get-ScheduledTask -TaskName $script:SblTaskName -ErrorAction SilentlyContinue)
        Set-Content -LiteralPath $proof -Value "Start Before Logon for the first sign-in: Secure Client $($have.Version), set $(Get-Date -Format o)" -Encoding UTF8
        $did += 'Start Before Logon on for the first sign-in (the network sign-in button), turned off after it'
        # The module shows on the sign-in screen after a restart: the end of first boot restarts.
        $restart = $true
    }
    # 4. The connect screen for the first sign-in, shown by first boot once every check has passed (Wait-FirstBootConnect).
    $armFile = Join-Path $env:ProgramData 'Nimbus\first-sign-in.json'
    $vpnUi = Get-NimbusSecureClientUi
    $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
    # Only a domain member needs it: an Entra-only device signs in through the cloud.
    if ($firstSignIn -eq 'connect' -and -not $cs.PartOfDomain) { $firstSignIn = 'off'; $did += 'no connect screen (Windows is not in a domain)' }
    if ($firstSignIn -eq 'connect') {
        if (-not $vpnUi) { throw 'Cisco Secure Client is installed, but its window (csc_ui.exe) was not found, so the connect screen could not open it' }
        $dns = [string]$cs.Domain
        $netbios = [string](Get-NimbusParam $Step 'domainNetbios' '')
        if (-not $netbios -and $dns) { $netbios = Get-NimbusDomainNetbios $dns }
        [ordered]@{ mode = 'connect'; stepId = [string]$Step.id; vpnUi = $vpnUi; domain = $dns; netbios = $netbios; profileName = $profileName } |
            ConvertTo-Json | Set-Content -LiteralPath $armFile -Encoding UTF8
        $did += 'the connect screen opens for the first sign-in away from the office'
    }
    else { Remove-Item -LiteralPath $armFile -Force -ErrorAction SilentlyContinue }
    if ($restart) { Set-Content -Path (Join-Path $env:ProgramData 'Nimbus\restart-needed.txt') -Value 'Cisco Secure Client finishes at a restart' -Encoding UTF8 }
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    # The proof (laptop, 2026-10-24): versions installed, where the profile is and its SHA-256 (never its contents), the task.
    $sblNow = Get-SblModule
    $profileSha = $(if (Test-Path -LiteralPath $profilePath) { (Get-FileHash -LiteralPath $profilePath -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null })
    return @{ Message = "Cisco Secure Client: $($did -join '; ')"
        Data = @{ version = $have.Version; sblVersion = $(if ($sblNow) { $sblNow.Version } else { $null }); startBeforeLogon = $mode; firstSignIn = $firstSignIn; profileName = $profileName
            profilePath = $profilePath; profileSha256 = $profileSha; taskRegistered = $taskRegistered; restart = $restart; vpnUi = $vpnUi }
        Friendly = 'Set up Cisco Secure Client'
        GateDetail = "Secure Client $($have.Version)$(switch ($firstSignIn) { 'start-before-logon' { ', network sign-in for the first sign-in' } 'connect' { ', VPN sign-in to finish' } })" }
}
#endregion

#region Intune apps (.intunewin): the step intune-app (ServiceNow side by the laptop, 2026-10-23; engine 2026-10-24)
function Expand-NimbusIntuneWin {
    <# Opens a Win32 app package (.intunewin, made by Microsoft's IntuneWinAppUtil): an outer zip with
       IntuneWinPackage\Metadata\Detection.xml (the keys) and IntuneWinPackage\Contents\<FileName> (the content: an HMAC-SHA256
       of the rest, the AES IV, then the AES-256-CBC data). The HMAC and the decrypted content's SHA-256 must match
       Detection.xml before anything is unpacked into -Destination. Returns the package's name, setup file and size; throws
       with a plain reason. #>
    param([Parameter(Mandatory)] [string] $Path, [Parameter(Mandatory)] [string] $Destination)
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $tmp = Join-Path ([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($Destination))) ('iw-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    [void][IO.Directory]::CreateDirectory($tmp)
    try {
        $enc = Join-Path $tmp 'content.bin'; $plain = Join-Path $tmp 'content.zip'
        $zip = [IO.Compression.ZipFile]::OpenRead($Path)
        try {
            $entries = @($zip.Entries)
            $det = $entries | Where-Object { ($_.FullName -replace '\\', '/') -ieq 'IntuneWinPackage/Metadata/Detection.xml' } | Select-Object -First 1
            if (-not $det) { throw 'Not an Intune app package (.intunewin): it has no Detection.xml' }
            $sr = New-Object IO.StreamReader($det.Open()); try { [xml]$xml = $sr.ReadToEnd() } finally { $sr.Dispose() }
            $info = $xml.ApplicationInfo; $ei = $info.EncryptionInfo
            if (-not $ei -or -not $ei.EncryptionKey -or -not $ei.MacKey) { throw 'The package has no encryption keys in its Detection.xml' }
            if ($ei.FileDigestAlgorithm -and [string]$ei.FileDigestAlgorithm -ne 'SHA256') { throw "The package's digest is $($ei.FileDigestAlgorithm), not SHA256" }
            $fileName = [string]$info.FileName
            $ce = $entries | Where-Object { ($_.FullName -replace '\\', '/') -ieq "IntuneWinPackage/Contents/$fileName" } | Select-Object -First 1
            if (-not $ce) { throw "The package's content ($fileName) is missing" }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($ce, $enc, $true)
        }
        finally { $zip.Dispose() }
        $key = [Convert]::FromBase64String([string]$ei.EncryptionKey); $macKey = [Convert]::FromBase64String([string]$ei.MacKey)
        $iv = [Convert]::FromBase64String([string]$ei.InitializationVector); $mac = [Convert]::FromBase64String([string]$ei.Mac)
        $digest = [Convert]::FromBase64String([string]$ei.FileDigest)
        # 1. Integrity: the HMAC over everything after its own 32 bytes (the IV and the encrypted data).
        $fs = [IO.File]::OpenRead($enc)
        try {
            $head = New-Object byte[] 48
            if ($fs.Read($head, 0, 48) -ne 48) { throw "The package's content is too short" }
            [void]$fs.Seek(32, 'Begin')
            $hm = [Security.Cryptography.HMACSHA256]::new($macKey); try { $calc = $hm.ComputeHash($fs) } finally { $hm.Dispose() }
        }
        finally { $fs.Dispose() }
        $b64 = { param([byte[]] $b) [Convert]::ToBase64String($b) }
        if ((& $b64 $calc) -ne (& $b64 $mac) -or (& $b64 ([byte[]]$head[0..31])) -ne (& $b64 $mac)) { throw 'The package failed its integrity check (HMAC): it was changed or damaged' }
        if ((& $b64 ([byte[]]$head[32..47])) -ne (& $b64 $iv)) { throw "The package's content does not match its Detection.xml (IV)" }
        # 2. Decrypted (AES-256-CBC), then checked against the content's SHA-256.
        $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = $key; $aes.IV = $iv; $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'
        $in = [IO.File]::OpenRead($enc); $out = [IO.File]::Create($plain); $cs = $null
        try { [void]$in.Seek(48, 'Begin'); $cs = New-Object Security.Cryptography.CryptoStream($in, $aes.CreateDecryptor(), 'Read'); $cs.CopyTo($out) }
        catch { throw "The package could not be decrypted: $($_.Exception.GetBaseException().Message)" }
        finally { $out.Dispose(); if ($cs) { $cs.Dispose() } else { $in.Dispose() }; $aes.Dispose() }
        $sha = [Security.Cryptography.SHA256]::Create(); $ps = [IO.File]::OpenRead($plain)
        try { $got = $sha.ComputeHash($ps) } finally { $ps.Dispose(); $sha.Dispose() }
        if ((& $b64 $got) -ne (& $b64 $digest)) { throw "The decrypted package does not match its Detection.xml (SHA-256)" }
        Expand-NimbusZip $plain $Destination | Out-Null
        return [pscustomobject]@{ Name = [string]$info.Name; SetupFile = [string]$info.SetupFile; Size = [long]$info.UnencryptedContentSize; ToolVersion = [string]$info.ToolVersion }
    }
    finally { try { [IO.Directory]::Delete($tmp, $true) } catch { } }
}

function Invoke-NimbusAppCommand([string] $Command, [string] $WorkingDir, [int] $TimeoutSeconds = 900, [string] $LogFile) {
    <# An app's install command as this account (SYSTEM at first boot), in its unpacked folder, its output into -LogFile; it and
       everything it started are stopped after -TimeoutSeconds. exitCode ($null when stopped), timedOut, seconds. #>
    $Command = Get-NimbusAppCommandLine $Command $WorkingDir
    $psi = New-Object Diagnostics.ProcessStartInfo (Join-Path $env:SystemRoot 'System32\cmd.exe')
    $psi.Arguments = '/d /s /c "' + $Command + $(if ($LogFile) { ' > "' + $LogFile + '" 2>&1' } else { '' }) + '"'
    $psi.WorkingDirectory = $WorkingDir; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $p = [Diagnostics.Process]::Start($psi)
    if (-not $p.WaitForExit($TimeoutSeconds * 1000)) {
        & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID $p.Id /T /F 2>&1 | Out-Null
        return @{ exitCode = $null; timedOut = $true; seconds = $sw.Elapsed.TotalSeconds }
    }
    $p.WaitForExit()
    return @{ exitCode = $p.ExitCode; timedOut = $false; seconds = $sw.Elapsed.TotalSeconds }
}

function Test-NimbusAppCheck($Check) {
    <# An app's proof that it is installed: { file } (environment variables allowed), { registry: { key, name, value } } (no
       value: the value only has to exist) or { service, waitMinutes } (running, waiting for an installer that hands off to its own
       service and returns at once, as ccmsetup.exe does). ok, detail. No check: ok. #>
    if (-not $Check) { return @{ ok = $true; detail = 'no proof asked for' } }
    if ($Check.file) { $f = [Environment]::ExpandEnvironmentVariables([string]$Check.file); return @{ ok = [bool](Test-Path -LiteralPath $f); detail = $f } }
    if ($Check.registry) {
        $r = $Check.registry; $name = [string]$r.name
        $path = 'Registry::' + ([string]$r.key -replace '^HKLM\\', 'HKEY_LOCAL_MACHINE\' -replace '^HKCU\\', 'HKEY_CURRENT_USER\' -replace '^HKCR\\', 'HKEY_CLASSES_ROOT\')
        $where = "$($r.key)\$name"
        $v = $null
        try { $v = (Get-ItemProperty -LiteralPath $path -Name $name -ErrorAction Stop).$name } catch { return @{ ok = $false; detail = "$where not found" } }
        if ($null -ne $r.value -and "$($r.value)" -ne '' -and [string]$v -ne [string]$r.value) { return @{ ok = $false; detail = "$where is '$v', not '$($r.value)'" } }
        return @{ ok = $true; detail = $where }
    }
    if ($Check.service) {
        $name = [string]$Check.service; $until = (Get-Date).AddMinutes([math]::Max(0, [math]::Min(60, [int]$Check.waitMinutes)))
        while ($true) {
            $svc = Get-Service -Name $name -ErrorAction SilentlyContinue
            if ($svc -and $svc.Status -eq 'Running') { return @{ ok = $true; detail = "service $name is running" } }
            if ((Get-Date) -ge $until) { break }
            Start-Sleep 5
        }
        return @{ ok = $false; detail = $(if ($svc) { "service $name is $($svc.Status)" } else { "service $name is not installed" }) }
    }
    return @{ ok = $false; detail = 'the check names neither a file, a registry value nor a service' }
}

function Get-NimbusAppCommandLine([string] $Command, [string] $WorkingDir) {
    # A program named by its bare name that is in the package folder runs from there: Windows can be set not to look in the
    # current folder for programs (NoDefaultCurrentDirectoryInExePath), so "setup.exe /s" is made "<folder>\setup.exe" /s.
    $m = [regex]::Match($Command.Trim(), '^(?:"([^"]+)"|(\S+))(.*)$')
    if ($m.Success) {
        $first = $(if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value })
        $local = Join-Path $WorkingDir $first
        if (-not [IO.Path]::IsPathRooted($first) -and [IO.File]::Exists($local)) { return '"' + $local + '"' + $m.Groups[3].Value }
    }
    return $Command
}

function Get-NimbusAppProgramName([string] $Command) {
    # The program a command runs, without its folder or extension ("ccmsetup.exe /noservice ..." is ccmsetup).
    $m = [regex]::Match($Command.Trim(), '^(?:"([^"]+)"|(\S+))')
    $first = $(if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value })
    return [IO.Path]::GetFileNameWithoutExtension($first)
}

function Get-NimbusPrestageApps($Steps, $Variables) {
    <# The first boot app steps whose package the boot image fetches ahead (Nick, 2026-11-05: the ConfigMgr client's 2-minute download
       came out of imaging time): an intune-app step at first boot, not switched off, with its package link and SHA-256, its condition
       holding now (when it can be read now), and params.prestage not false. #>
    $vars = $(if ($Variables) { $Variables } else { @{} })
    return @($Steps | Where-Object {
        $_ -and [string]$_.type -eq 'intune-app' -and [string]$_.phase -eq 'firstboot' -and $_.disabled -ne $true -and $_.params -and $_.params.package -and
        [string]$_.params.package.url -match '^https://' -and [string]$_.params.package.sha256 -match '^[0-9a-fA-F]{64}$' -and
        [string]$_.params.prestage -notin 'false', '0', 'no' -and $(if ($_.when) { try { Test-NimbusCondition $_.when $vars } catch { $true } } else { $true })
    })
}

function Start-NimbusAppPrestage($Context, $Steps) {
    <# Starts fetching those packages in the background (after Windows is applied, so it never competes with the Windows download):
       each downloaded with its SHA-256 checked, opened and checked (Expand-NimbusIntuneWin) into <Windows>\ProgramData\Nimbus\Apps\<step>\files,
       then prestaged.json written last, so only a whole, checked copy is ever used. Returns how many. #>
    $apps = @(Get-NimbusPrestageApps $Steps $Context.Variables)
    if (-not $apps.Count -or -not $Context.Target -or -not $Context.Target.Windows) { return 0 }
    $root = Join-Path ($Context.Target.Windows.TrimEnd('\') + '\') 'ProgramData\Nimbus\Apps'
    $list = @($apps | ForEach-Object { @{ id = [string]$_.id; url = [string]$_.params.package.url; sha256 = [string]$_.params.package.sha256 } })
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript({
        param($Module, $Root, $List)
        Import-Module $Module
        foreach ($a in $List) {
            $dir = Join-Path $Root $a.id
            $sw = [Diagnostics.Stopwatch]::StartNew()
            try {
                Clear-NimbusAppDir $dir
                $file = Join-Path $dir 'package.intunewin'
                Save-NimbusFile -Uri $a.url -Path $file -Sha256 $a.sha256 | Out-Null
                $info = Expand-NimbusIntuneWin -Path $file -Destination (Join-Path $dir 'files')
                Remove-Item -LiteralPath $file -Force
                $rec = [ordered]@{ sha256 = $a.sha256.ToLowerInvariant(); name = $info.Name; setupFile = $info.SetupFile; size = $info.Size
                    seconds = [int]$sw.Elapsed.TotalSeconds; at = (Get-Date).ToUniversalTime().ToString('o') }
                [IO.File]::WriteAllText((Join-Path $dir 'prestaged.json'), ($rec | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
                "$($a.id): $(if ($info.Name) { $info.Name } else { $info.SetupFile }) ready for first boot ($([math]::Round($info.Size / 1MB)) MB, $([int]$sw.Elapsed.TotalSeconds) s)"
            }
            catch {
                # The pieces stay: first boot goes on from them (0.14.31; IMG0001418's 253 MB kept here were thrown away).
                Clear-NimbusAppDir $dir
                "$($a.id): not fetched ahead ($($_.Exception.Message)); first boot downloads it"
            }
        }
    }).AddArgument((Join-Path $PSScriptRoot 'NimbusSteps.psm1')).AddArgument($root).AddArgument($list)
    $Context.AppPrestage = @{ PowerShell = $ps; Handle = $ps.BeginInvoke(); Started = Get-Date; Count = $list.Count }
    return $list.Count
}

function Wait-NimbusAppPrestage($Context, [int] $TimeoutMinutes = 10) {
    # What the fetch ahead did, one line per app. Past the time limit it is stopped and first boot downloads what is missing (a
    # half-written copy has no prestaged.json, so it is never used).
    $p = $Context.AppPrestage
    if (-not $p) { return @() }
    $Context.AppPrestage = $null
    try {
        # Each second: cancelled at the device ends the wait at once (the engine takes the cancel next).
        $until = (Get-Date).AddMinutes($TimeoutMinutes)
        while (-not $p.Handle.AsyncWaitHandle.WaitOne(1000)) {
            if (Test-NimbusCancelRequested) { return @('Cancelled at the device: the apps fetched ahead were left') }
            if ((Get-Date) -ge $until) { $p.PowerShell.Stop(); return @("Fetching the apps ahead took over $TimeoutMinutes min and was stopped; first boot downloads them") }
        }
        return @($p.PowerShell.EndInvoke($p.Handle) | ForEach-Object { [string]$_ })
    }
    catch { return @("Fetching the apps ahead failed ($($_.Exception.Message)); first boot downloads them") }
    finally { try { $p.PowerShell.Dispose() } catch { } }
}

function Get-NimbusKeptMB([string] $Message) {
    # How much a failed download kept for the next try, from its words ("... 471 MB of it is kept; the next try goes on from there",
    # Save-NimbusFile): MB as a number, or $null when the failure kept nothing. The engine's retries read it (Invoke-StepTries, 0.14.32).
    $m = [regex]::Match([string]$Message, '([\d,]+) MB of it is kept')
    if (-not $m.Success) { return $null }
    return [int]($m.Groups[1].Value -replace ',', '')
}

function Clear-NimbusAppDir([string] $Dir) {
    <# An app's folder (Apps\<step>) made ready for a new try: the unpacked files and the fetched-ahead record go; a package cut off
       part way stays with where its pieces got to (package.intunewin with package.intunewin.parts), so the download goes on where an
       earlier try or the boot image's fetch ahead stopped. Save-NimbusFileParallel only takes pieces of this same file (size and hash),
       so another package's are never mixed in. A whole file (no .parts: it was not a package, or failed its check) goes too, and an
       empty folder with it. 0.14.31, IMG0001418: a 786 MB ConfigMgr client at a slow site started from zero on every try. #>
    if (-not $Dir -or -not (Test-Path -LiteralPath $Dir)) { return }
    $keep = $(if (Test-Path -LiteralPath (Join-Path $Dir 'package.intunewin.parts')) { @('package.intunewin', 'package.intunewin.parts') } else { @() })
    Get-ChildItem -LiteralPath $Dir -Force | Where-Object { $_.Name -notin $keep } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    if (-not @(Get-ChildItem -LiteralPath $Dir -Force -ErrorAction SilentlyContinue).Count) { Remove-Item -LiteralPath $Dir -Force -ErrorAction SilentlyContinue }
}

function Get-NimbusPrestagedApp([string] $Dir, [string] $Sha256) {
    # The copy the boot image fetched ahead into -Dir (Apps\<step>), when it is this same package and whole: its name, setup file and
    # size, as Expand-NimbusIntuneWin returns them; $null otherwise (then first boot downloads it).
    $f = Join-Path $Dir 'prestaged.json'
    if (-not $Sha256 -or -not (Test-Path -LiteralPath $f)) { return $null }
    try { $r = [IO.File]::ReadAllText($f) | ConvertFrom-Json } catch { return $null }
    if ([string]$r.sha256 -ne $Sha256.ToLowerInvariant() -or -not [string]$r.setupFile) { return $null }
    if (-not (Test-Path -LiteralPath (Join-Path (Join-Path $Dir 'files') ([string]$r.setupFile)))) { return $null }
    return [pscustomobject]@{ Name = [string]$r.name; SetupFile = [string]$r.setupFile; Size = [long]$r.size; Seconds = [int]$r.seconds; Staged = $true }
}

function Get-NimbusAppRestartCodes([string] $Command) {
    # Exit codes that mean installed, finishing at a restart: 3010 and 1641 (Windows Installer), and 7 from ccmsetup (the ConfigMgr
    # client's own code for it).
    return @(3010, 1641) + $(if ((Get-NimbusAppProgramName $Command) -eq 'ccmsetup') { @(7) } else { @() })
}

function Start-NimbusAppCommand([string] $Command, [string] $WorkingDir, [string] $LogFile, [string] $ExitCodeFile) {
    # The app's command started and left running (no window), its output into -LogFile; -ExitCodeFile gets its exit code when it ends
    # (cmd's delayed !errorlevel!, so only for commands without a "!"). Returns its process ID.
    $psi = New-Object Diagnostics.ProcessStartInfo (Join-Path $env:SystemRoot 'System32\cmd.exe')
    $line = (Get-NimbusAppCommandLine $Command $WorkingDir) + $(if ($LogFile) { ' > "' + $LogFile + '" 2>&1' } else { '' })
    if ($ExitCodeFile -and $Command -notmatch '!') {
        Remove-Item -LiteralPath $ExitCodeFile -Force -ErrorAction SilentlyContinue
        $psi.Arguments = '/d /v:on /s /c "' + $line + ' & echo !errorlevel! > "' + $ExitCodeFile + '""'
    }
    else { $psi.Arguments = '/d /s /c "' + $line + '"' }
    $psi.WorkingDirectory = $WorkingDir; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $p = [Diagnostics.Process]::Start($psi)
    return @{ pid = $p.Id }
}

function Test-NimbusConfigMgrApp([string] $Command, [string] $Dir) {
    # Whether an app step installs the ConfigMgr (SCCM) client: its command runs ccmsetup, or its package is the client's folder
    # (install.cmd beside ccmsetup.exe, Hybrid v12).
    if ((Get-NimbusAppProgramName $Command) -eq 'ccmsetup' -or $Command -match '(?i)\bccmsetup(\.exe)?\b') { return $true }
    return [bool]($Dir -and [IO.File]::Exists((Join-Path $Dir 'ccmsetup.exe')))
}

function Get-NimbusAppRunMode($Step, $Variables, [bool] $ConfigMgr) {
    <# How an intune-app step runs: background (params.background true: started, Ready does not wait, the ready watch confirms it after
       Ready) or foreground (installed and checked in the step). The ConfigMgr client always runs in the background (Nick, 2026-11-12: "On
       SCCM we should trigger a machine policy and make sure service is started for it to check in. We dont have to wait"), with the
       same command and the copy fetched in WinPE, unless the task sequence sets NimbusConfigMgrWait=true. #>
    if ([string](Get-NimbusParam $Step 'background' $false) -match '^(true|1|yes)$') { return 'background' }
    if ($ConfigMgr -and -not ($Variables -and [string]$Variables['NimbusConfigMgrWait'] -match '^(true|1|yes)$')) { return 'background' }
    return 'foreground'
}

function Invoke-NimbusConfigMgrCheckIn {
    <# Once the ConfigMgr client is installed (Nick, 2026-11-12: "trigger a machine policy and make sure service is started for it to check
       in"): the CcmExec service set to start automatically and running, then the client's own schedules asked for through its WMI
       (SMS_Client.TriggerSchedule): Machine Policy Retrieval and Evaluation {...0021}, Machine Policy Evaluation {...0022}, then
       discovery ({...0003}, else {...0103}). The client's WMI can take a moment after the service starts: the first schedule is asked
       for again every -PollSeconds for up to -WmiWaitSeconds. Never throws; ok only when the service runs and all three were asked for.
       -GetService, -SetAutomatic, -StartService and -Trigger stand in for Windows in tests. #>
    param([scriptblock] $GetService = { Get-Service -Name CcmExec -ErrorAction Stop },
        [scriptblock] $SetAutomatic = { Set-Service -Name CcmExec -StartupType Automatic -ErrorAction Stop },
        [scriptblock] $StartService = { Start-Service -Name CcmExec -ErrorAction Stop },
        [scriptblock] $Trigger = { param($id) Invoke-CimMethod -Namespace 'root\ccm' -ClassName SMS_Client -MethodName TriggerSchedule -Arguments @{ sScheduleID = $id } -ErrorAction Stop | Out-Null },
        [int] $WmiWaitSeconds = 120, [double] $PollSeconds = 5,
        # 0.14.22: after Ready (the ready watch), the service is waited for while ccmsetup still runs, up to this long. The client's files
        # (CcmExec.exe, the proof) are on the disk before client.msi registers the service: IMG0001376 was checked 1 minute after Ready,
        # with ccmsetup still installing, and reported "not installed". Before Ready it is 0: never a wait there.
        [int] $ServiceWaitSeconds = 0,
        [scriptblock] $SetupRunning = { [bool](Get-Process -Name ccmsetup -ErrorAction SilentlyContinue) },
        [string] $SetupLog = (Join-Path $env:SystemRoot 'ccmsetup\Logs\ccmsetup.log'),
        # How long the schedules after the first are asked for again (at most 30 s unless set). 0.14.33: the ready watch gives them 180 s;
        # right after install the client answered discovery {...0003} with "Not found" for 30 s (IMG0001418, IMG0001426, laptop (66d)).
        [int] $LaterWaitSeconds = -1)
    $out = [ordered]@{ ok = $false; service = ''; startMode = ''; madeAutomatic = $false; started = $false; triggers = [ordered]@{}; text = ''; setup = $null }
    $svc = $null
    try { $svc = & $GetService } catch { }
    $waitUntil = (Get-Date).AddSeconds([math]::Max(0, $ServiceWaitSeconds))
    while (-not $svc -and (Get-Date) -lt $waitUntil -and (& $SetupRunning)) {
        Start-Sleep -Milliseconds ([int]([math]::Max(0.05, $PollSeconds) * 1000))
        try { $svc = & $GetService } catch { }
    }
    # What ccmsetup's own log says (its return code and last error), on the event, so a client that did not install says why.
    $out.setup = Get-NimbusCcmSetupResult $SetupLog
    if (-not $svc) {
        $out.text = 'the CcmExec service is not installed' + $(if (& $SetupRunning) { '; ccmsetup is still running' } else { '' }) + $(if ($out.setup.text) { "; $($out.setup.text)" } else { '' })
        return $out
    }
    try { if ([string]$svc.StartType -ne 'Automatic') { & $SetAutomatic; $out.madeAutomatic = $true } } catch { $out.text = "CcmExec could not be set to start automatically: $($_.Exception.Message)" }
    # A start that fails here is said only if the service is still not running after the schedules (below): CcmExec restarts itself right
    # after ccmsetup ends, and a start asked in that moment can fail while the service comes back by itself.
    $startErr = $null
    try { if ([string]$svc.Status -ne 'Running') { & $StartService; $out.started = $true } } catch { $startErr = $_.Exception.Message }
    try { $svc = & $GetService } catch { }
    $out.service = [string]$svc.Status; $out.startMode = [string]$svc.StartType
    # Discovery by either of its two schedules (0.14.34): Microsoft's TriggerSchedule list names {...0003} "Data Discovery Record" and
    # {...0103} "Discovery Data Collection Cycle". A client just installed answered {...0003} with "Not found" for the full 180 s on a real
    # device (IMG0001435), so {...0103} is asked when {...0003} is not there; scheduleIds says which one the client took.
    $schedules = [ordered]@{ machinePolicy = @('{00000000-0000-0000-0000-000000000021}'); machinePolicyEvaluation = @('{00000000-0000-0000-0000-000000000022}')
        discovery = @('{00000000-0000-0000-0000-000000000003}', '{00000000-0000-0000-0000-000000000103}') }
    $out.scheduleIds = [ordered]@{}
    $first = $true
    foreach ($k in $schedules.Keys) {
        $until = (Get-Date).AddSeconds($(if ($first) { [math]::Max(0, $WmiWaitSeconds) } elseif ($LaterWaitSeconds -ge 0) { $LaterWaitSeconds } else { [math]::Min(30, [math]::Max(0, $WmiWaitSeconds)) }))
        $first = $false
        while ($true) {
            $why = $null
            foreach ($id in $schedules[$k]) {
                try { & $Trigger $id; $out.triggers[$k] = 'asked'; $out.scheduleIds[$k] = $id; break }
                catch { if (-not $why) { $why = $_.Exception.Message } }
            }
            if ($out.triggers[$k] -eq 'asked') { break }
            if ((Get-Date) -ge $until) { $out.triggers[$k] = "failed: $why"; break }
            Start-Sleep -Milliseconds ([int]($PollSeconds * 1000))
        }
    }
    # The service as it is after the schedules (0.14.35, IMG0001441): read 5 s after ccmsetup ended it said "stopped" (CcmExec restarting
    # itself) while machine policy was then asked for through it. Started now when it is still not running; this is the state given.
    try {
        $svc = & $GetService
        if ([string]$svc.Status -ne 'Running') { $startErr = $null; & $StartService; $out.started = $true; $svc = & $GetService }
    }
    catch { $startErr = $_.Exception.Message }
    if ($svc) { $out.service = [string]$svc.Status; $out.startMode = [string]$svc.StartType }
    if ($startErr -and $out.service -ne 'Running') { $out.text = (@($out.text, "CcmExec did not start: $startErr") | Where-Object { $_ }) -join '; ' }
    $asked = @($out.triggers.Keys | Where-Object { $out.triggers[$_] -eq 'asked' }).Count
    $out.ok = ($out.service -eq 'Running' -and $out.startMode -eq 'Automatic' -and $asked -eq $schedules.Count)
    $said = "CcmExec $(if ($out.service) { $out.service.ToLower() } else { 'unknown' }) ($($out.startMode)$(if ($out.madeAutomatic) { ', set to Automatic' })$(if ($out.started) { ', started' })); " +
        $(if ($asked -eq $schedules.Count) { 'machine policy and discovery asked for' } else { "asked for $asked of 3 schedules ($((@($out.triggers.Keys | Where-Object { $out.triggers[$_] -ne 'asked' } | ForEach-Object { "$_ $($out.triggers[$_])" })) -join '; '))" })
    $out.text = (@($out.text, $said) | Where-Object { $_ }) -join '; '
    return $out
}

function Get-NimbusCcmSetupResult([string] $Path = (Join-Path $env:SystemRoot 'ccmsetup\Logs\ccmsetup.log'),
    [scriptblock] $Running = { [bool](Get-Process -Name ccmsetup -ErrorAction SilentlyContinue) }) {
    <# What the ConfigMgr client setup's own log says last (0.14.22): its return code ("CcmSetup is exiting with return code 0": 0 done,
       7 a restart is needed, anything else failed; "CcmSetup failed with error code 0x80004004") and its last error (CMTrace type 3).
       Read while ccmsetup may still write it, entry by entry, newest first: an entry can run over several lines (client.msi's failure
       and its error code). 0.14.33, why it did not install when the log says (cause): ConfigMgr's own client push took over (push: a
       ccmsetup running as a service stops any other, IMG0001432), or a restart or shutdown cut client.msi short (restart: 0x8007045B,
       "Installation will be cancelled due to shutdown", or 0x800706BE, a call the restart broke; IMG0001425, 1427), or client.msi's own
       failure (msi), or its newest run has no return code and no ccmsetup runs any more (stopped: IMG0001425's first run, cut off by a
       restart without a word). ccmsetup's start-up lines about the client's WMI not being there yet (0x8004100e) and its profiler are
       never the last error: every first install writes them, and IMG0001425 said only "Failed to connect to machine policy namespace.
       0x8004100e". Returns @{ exitCode; failCode; error; cause; takenOver; unfinished; text }, $null and '' when the log is not there.
       -Running (whether a ccmsetup runs now) stands in for Windows in tests. #>
    $r = @{ exitCode = $null; failCode = ''; error = ''; cause = ''; takenOver = $false; unfinished = $null; text = '' }
    if (-not $Path -or -not [IO.File]::Exists($Path)) { return $r }
    $hr = ''; $msi = ''; $shutdown = $false; $sawEnd = $false
    $benign = '0x8004100[eE]|Unable to load profiler|Failed to read assigned site code'
    try {
        $fs = New-Object IO.FileStream ($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        try { $all = (New-Object IO.StreamReader ($fs)).ReadToEnd() } finally { $fs.Dispose() }
        $entries = [regex]::Matches($all, '<!\[LOG\[(.*?)\]LOG\]!><([^>]*)>', [Text.RegularExpressions.RegexOptions]::Singleline)
        for ($i = $entries.Count - 1; $i -ge 0; $i--) {
            $msg = ($entries[$i].Groups[1].Value -replace '\s+', ' ').Trim(); $attr = $entries[$i].Groups[2].Value
            if (-not $msg) { continue }
            if ($null -eq $r.exitCode -and -not $r.failCode) {
                if ($msg -match 'CcmSetup is exiting with return code (\d+)') { $r.exitCode = [int]$Matches[1] }
                elseif ($msg -match 'CcmSetup failed with error code (0x[0-9A-Fa-f]{8})') { $r.failCode = $Matches[1] }
            }
            if ($msg -match 'CcmSetup is exiting with return code|CcmSetup failed with error code') { $sawEnd = $true }
            # The newest run with no return code after its start: it is still going, or it was stopped (a restart cut it off without a
            # word on IMG0001425's first run).
            if ($null -eq $r.unfinished -and $msg -match 'ccmsetup started in process') { $r.unfinished = -not $sawEnd }
            if (-not $r.takenOver -and $msg -match 'An instance of ccmsetup is running as a service\. The current instance will be terminated') { $r.takenOver = $true }
            # Errors only: client.msi's rollback warnings carry codes of their own (IMG0001432: 0x80040154 after the 0x800706BE that mattered).
            if (-not $hr -and $attr -match 'type="3"' -and $msg -match 'The error code is ([0-9A-Fa-f]{8})') { $hr = $Matches[1].ToUpperInvariant() }
            if (-not $msi -and $msg -match 'client\.msi installation (?:failed\. Error text: ExitCode: |was cancelled \()(\d+)') { $msi = $Matches[1] }
            if (-not $shutdown -and $msg -match 'Installation will be cancelled due to shutdown') { $shutdown = $true }
            if (-not $r.error -and $attr -match 'type="3"' -and $msg -notmatch $benign) { $r.error = $msg }
        }
    }
    catch { $r.error = "its log could not be read: $($_.Exception.Message)" }
    $r.error = Protect-NimbusLogText ([string]$r.error); if ($r.error.Length -gt 240) { $r.error = $r.error.Substring(0, 240) + '...' }
    $parts = @()
    if ($null -ne $r.exitCode) { $parts += "ccmsetup ended with $($r.exitCode)$(if ($r.exitCode -eq 7) { ' (a restart is needed)' } elseif ($r.exitCode -ne 0) { ' (failed)' })" }
    elseif ($r.failCode) { $parts += "ccmsetup failed with $($r.failCode)" }
    if ($r.takenOver) { $r.cause = 'push'; $parts += "ConfigMgr's own client push took over (a ccmsetup running as a service stops any other)" }
    # A finished install (0) is not explained by a failure older than it, and a push that took over explains the rest: it stops the other
    # ccmsetup, whose client.msi then logs "cancelled due to shutdown" (1602) with no restart at all (IMG0001432).
    if ($r.exitCode -ne 0 -and -not $r.takenOver) {
        $msiText = $(if ($msi) { "client.msi $msi" } else { '' })
        if ($hr -eq '8007045B' -or $shutdown) {
            if (-not $r.cause) { $r.cause = 'restart' }
            $parts += "a restart or shutdown cut client.msi short ($((@($msiText, $(if ($hr -eq '8007045B') { '0x8007045B' })) | Where-Object { $_ }) -join ', '))" -replace ' \(\)$', ''
        }
        elseif ($hr -eq '800706BE') { if (-not $r.cause) { $r.cause = 'restart' }; $parts += "a call broke while client.msi ran (0x800706BE$(if ($msi) { ", client.msi $msi" })), as when Windows restarts" }
        elseif ($msi) { if (-not $r.cause) { $r.cause = 'msi' }; $parts += "client.msi failed with $msi$(if ($hr) { " (0x$hr)" })" }
        elseif ($r.unfinished -and -not $r.cause) {
            $up = $true; try { $up = [bool](& $Running) } catch { }
            if (-not $up) { $r.cause = 'stopped'; $parts += 'its last run stopped without a return code, as when Windows restarts under it' }
        }
        if ($r.error -and -not $r.cause) { $r.cause = 'error'; $parts += "its last error: $($r.error)" }
    }
    $r.unfinished = [bool]$r.unfinished
    $r.text = $parts -join '; '
    return $r
}

function Invoke-NimbusConfigMgrFollowUp {
    <# At the ready check, never waiting: a ConfigMgr client started in the background that is already installed gets its check-in now
       (Invoke-NimbusConfigMgrCheckIn), reported on its own step; the ready watch does it after Ready for one still installing (or when
       this did not get every schedule asked for). Never a reason to stop. -File is for tests. #>
    param($Context, [string] $File = (Join-Path $env:ProgramData 'Nimbus\background-apps.json'), [int] $WmiWaitSeconds = 20,
        [scriptblock] $CheckIn = { param($wait) Invoke-NimbusConfigMgrCheckIn -WmiWaitSeconds $wait })
    if (-not (Test-Path -LiteralPath $File)) { return }
    $list = Read-NimbusBackgroundApps $File
    # One the ready watch has not started yet (0.14.33: queued until first boot has ended) has nothing to follow up.
    foreach ($app in @($list | Where-Object { $_ -and $_.configMgr -and -not $_.followedUp -and -not $_.pending })) {
        try {
            $r = Test-NimbusBackgroundApp $app -NoWait
            if (-not $r.done) { if ($Context.Log) { & $Context.Log "$($app.label) still installing in the background ($($r.detail)); the ready watch asks for its check-in after Ready" }; continue }
            $code = Get-NimbusAppExitCode $app
            $cm = & $CheckIn $WmiWaitSeconds
            $minutes = [math]::Round(((Get-Date).ToUniversalTime() - ([datetime]$app.started).ToUniversalTime()).TotalMinutes, 1)
            if ($Context.Log) { & $Context.Log "$($app.label) installed in the background in about $minutes min$(if ($null -ne $code) { " (exit $code)" }): $($cm.text)" }
            if ($Context.Event) { & $Context.Event 'firstboot' ([string]$app.step) 'info' $null "$($app.label) installed in the background before Ready$(if ($null -ne $code) { " (exit $code)" }): $($cm.text)" @{ configMgr = $cm; beforeReady = $true; exitCode = $code; minutes = $minutes } }
            if ($cm.ok) { $app | Add-Member -NotePropertyName followedUp -NotePropertyValue ((Get-Date).ToUniversalTime().ToString('o')) -Force; Add-NimbusBackgroundApp -Entry $app -File $File }
        }
        catch { if ($Context.Log) { & $Context.Log "ConfigMgr client check-in before Ready: $($_.Exception.Message)" 'WARN' } }
    }
}

function Get-NimbusAppExitCode($App) {
    # A background app's exit code from its exit code file (Start-NimbusAppCommand -ExitCodeFile), or $null.
    if (-not $App.codeFile -or -not (Test-Path -LiteralPath ([string]$App.codeFile))) { return $null }
    $c = 0; if ([int]::TryParse(([string](Get-Content -LiteralPath ([string]$App.codeFile) -Raw)).Trim(), [ref]$c)) { return $c }
    return $null
}

function Read-NimbusBackgroundApps([string] $File = (Join-Path $env:ProgramData 'Nimbus\background-apps.json')) {
    # The background apps list as its entries. Windows PowerShell's ConvertFrom-Json hands a JSON array on as one object, so @() around
    # the pipe held the whole list as a single entry (it only worked while there was one app).
    if (-not (Test-Path -LiteralPath $File)) { return , @() }
    try { $parsed = [IO.File]::ReadAllText($File).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { return , @() }
    return , @($parsed | ForEach-Object { $_ } | Where-Object { $_ })
}

function Add-NimbusBackgroundApp($Entry, [string] $File = (Join-Path $env:ProgramData 'Nimbus\background-apps.json')) {
    # The list the ready watch works through after Ready; one entry per step, the newest kept.
    $list = Read-NimbusBackgroundApps $File
    $list = @($list | Where-Object { $_.step -ne $Entry.step }) + @([pscustomobject]$Entry)
    New-Item -ItemType Directory -Force -Path (Split-Path $File) | Out-Null
    [IO.File]::WriteAllText($File, (ConvertTo-Json @($list) -Depth 6), (New-Object Text.UTF8Encoding($false)))
}

function Test-NimbusBackgroundApp($App, [switch] $NoWait) {
    # Done when its proof is there and its setup program (ccmsetup for the ConfigMgr client, which hands off to a service of the
    # same name) is no longer running. -NoWait: a service proof is read once, not waited for (the ready check never waits on it).
    $proof = $App.check
    if ($NoWait -and $proof -and $proof.service) { $proof = @{ service = [string]$proof.service; waitMinutes = 0 } }
    $check = Test-NimbusAppCheck $proof
    $busy = [bool](@(Get-Process -Name ([string]$App.process) -ErrorAction SilentlyContinue).Count)
    return @{ done = ($check.ok -and -not $busy); ok = $check.ok; busy = $busy; detail = $check.detail }
}

function Test-NimbusConfigMgrHalfDone {
    <# The ConfigMgr client's proof is its files (CcmExec.exe), which client.msi lays down before it registers the CcmExec service. A restart
       in between leaves the files and no service, and nothing finishes it: ccmsetup ran in-process (IMG0001492, (83e) case 5: power cut
       50 s after Ready, the watch said "installed ... the CcmExec service is not installed" and never ran it again). With no ccmsetup
       running, the files without the service are not an installed client: answered as not installed, so the ready watch runs it once
       more. Any other app, a proof not there, or a ccmsetup still running (its own install or ConfigMgr's client push): as it was.
       -GetService stands in for Windows in tests. #>
    param($Result, $App, [scriptblock] $GetService = { Get-Service -Name CcmExec -ErrorAction Stop })
    if (-not $Result -or -not $Result.ok -or $Result.busy -or -not $App -or -not $App.configMgr) { return $Result }
    $svc = $null
    try { $svc = & $GetService } catch { }
    if ($svc) { return $Result }
    return @{ done = $false; ok = $false; busy = $false; halfDone = $true
        detail = "its files are there ($($Result.detail)) but not the CcmExec service, and no ccmsetup runs (a restart cut its setup short)" }
}

function Start-NimbusPendingBackgroundApps {
    <# The background apps a first boot step queued (0.14.33), started by the ready watch before it waits for anything, so first boot's
       last restart is behind them (IMG0001425, 1427, 1432: started before it, client.msi was cut short). Never a run for an app already
       there, and never a second setup program beside a running one: ConfigMgr's own client push runs ccmsetup as a service and stops any
       other ccmsetup (IMG0001432), so the watch waits for that one instead. Each entry then has its start time (the watch's time limit
       counts from it) and how it began (startedHow). Returns one line per app. -Start and -Test stand in for Windows in tests. #>
    param([string] $File = (Join-Path $env:ProgramData 'Nimbus\background-apps.json'),
        [scriptblock] $Start = { param($a) Start-NimbusAppCommand -Command ([string]$a.command) -WorkingDir ([string]$a.dir) -LogFile ([string]$a.log) -ExitCodeFile ([string]$a.codeFile) },
        [scriptblock] $Test = { param($a) Test-NimbusBackgroundApp $a -NoWait })
    $said = New-Object System.Collections.Generic.List[string]
    # foreach, not a pipe: the list comes back as one object (Read-NimbusBackgroundApps), which a pipe would hand on whole.
    foreach ($app in (Read-NimbusBackgroundApps $File)) {
        if (-not $app -or -not $app.pending) { continue }
        $how = ''
        try {
            $r = & $Test $app
            if ($r.busy) { $how = "not started: its setup program ($($app.process)) is already running$(if ($app.configMgr) { " (ConfigMgr's own client push)" }), so that one is waited for" }
            elseif ($r.ok) { $how = "not started: already installed ($($r.detail))" }
            else { $p = & $Start $app; $how = "started (process $($p.pid))" }
        }
        catch { $how = "could not be started ($($_.Exception.Message)); the ready watch runs it once more" }
        $app | Add-Member -NotePropertyName pending -NotePropertyValue $false -Force
        $app | Add-Member -NotePropertyName started -NotePropertyValue ((Get-Date).ToUniversalTime().ToString('o')) -Force
        $app | Add-Member -NotePropertyName startedHow -NotePropertyValue $how -Force
        Add-NimbusBackgroundApp -Entry $app -File $File
        $said.Add("$($app.label) $how")
    }
    return $said.ToArray()
}

function Invoke-StepIntuneApp($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    # A Win32 app package (.intunewin) from the Content Library, installed at first boot before the ready check (Nick, 2026-10-20:
    # InstallWallpapers.intunewin so the lock screen policy finds its files; 2026-10-24: the Cisco Start Before Logon module).
    # params: package { url, sha256 } (ServiceNow turns a Content Library file into a read link), command, check, timeoutMinutes.
    $pkg = Get-NimbusParam $Step 'package' $null
    $url = [string]$pkg.url; $sha = [string]$pkg.sha256
    if (-not $url -or $sha -notmatch '^[0-9a-fA-F]{64}$') { throw 'The Intune app step has no package link with its SHA-256 (params.package { url, sha256 })' }
    $command = [string](Get-NimbusParam $Step 'command' '')
    if (-not $command.Trim()) { throw 'The Intune app step has no install command' }
    $timeout = [math]::Max(1, [math]::Min(120, [int](Get-NimbusParam $Step 'timeoutMinutes' 15)))
    $root = Join-Path $env:ProgramData ('Nimbus\Apps\' + [string]$Step.id)
    $file = Join-Path $root 'package.intunewin'; $dir = Join-Path $root 'files'
    # Fetched ahead by the boot image while it finished (Start-NimbusAppPrestage): the same package, whole and checked, so no download here.
    $info = Get-NimbusPrestagedApp $root $sha
    if ($info) { & $Context.Log "Package fetched ahead by the boot image ($([math]::Round($info.Size / 1MB, 1)) MB, checked there in $($info.Seconds) s): no download at first boot" }
    else {
        # A new try keeps the pieces an earlier one (or the boot image's fetch ahead) got (Clear-NimbusAppDir): the download goes on from there.
        Clear-NimbusAppDir $root
        if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0 -CreepTo 0.3 -Detail 'Downloading the app' }
        $dl = Save-NimbusFile -Uri $url -Path $file -Sha256 $sha
        $info = Expand-NimbusIntuneWin -Path $file -Destination $dir
        # Went on from pieces an earlier try or the boot image kept (0.14.32): said, so a slow site's job page shows why it got there.
        if ($dl -and [long]$dl.ResumedFrom -gt 0) {
            $info | Add-Member -NotePropertyName ResumedMB -NotePropertyValue ([int][math]::Round([long]$dl.ResumedFrom / 1MB)) -Force
            & $Context.Log "Package download went on from $($info.ResumedMB) MB an earlier try kept"
        }
    }
    $aheadText = $(if ($info.Staged) { ', fetched ahead in the boot image' } elseif ($info.ResumedMB) { ", downloaded going on from $($info.ResumedMB) MB an earlier try kept" } else { '' })
    $label = $(if ($info.Name) { $info.Name } else { $info.SetupFile })
    $log = Join-Path $(if ($Context.LogFile) { Split-Path $Context.LogFile } else { $root }) ("app-$($Step.id).log")
    $configMgr = Test-NimbusConfigMgrApp $command $dir
    if ((Get-NimbusAppRunMode $Step $Context.Variables $configMgr) -eq 'background') {
        # Background (Nick, 2026-11-05: the ConfigMgr client's 14 minutes must not be imaging time, but it must end installed): started now and
        # left running, its files kept; the ready watch confirms the proof after Ready, runs the command once more if it is missing, and
        # reports either way (Add-NimbusBackgroundApp). The ConfigMgr client always (Get-NimbusAppRunMode), same command, from the copy
        # fetched in WinPE: once it is installed its CcmExec service is made sure of and machine policy and discovery are asked for
        # (Invoke-NimbusConfigMgrCheckIn), by the ready check when it is done by then, else by the ready watch after Ready. Its program to
        # wait on is ccmsetup, also when install.cmd starts it.
        # Queued here and started by the ready watch as soon as first boot has ended (0.14.33, Start-NimbusPendingBackgroundApps): a Hybrid
        # first boot ends with a restart for the domain join, which came 35 to 75 s after ccmsetup started here and cut client.msi short
        # (IMG0001425, 1427, 1432: 1603 with 0x8007045B, "a system shutdown is in progress"). Started after it, nothing cuts it short, and
        # it still finishes minutes after Ready, as before.
        $codeFile = Join-Path $root 'exitcode.txt'
        $entry = [ordered]@{ step = [string]$Step.id; label = $label; dir = $dir; root = $root; command = $command
            check = (Get-NimbusParam $Step 'check' $null); waitMinutes = [math]::Max(5, [math]::Min(120, [int](Get-NimbusParam $Step 'waitMinutes' 45)))
            timeoutMinutes = $timeout; process = $(if ($configMgr) { 'ccmsetup' } else { Get-NimbusAppProgramName $command }); started = (Get-Date).ToUniversalTime().ToString('o')
            codeFile = $codeFile; configMgr = $configMgr; log = $log; pending = $true }
        Add-NimbusBackgroundApp -Entry $entry
        $then = $(if ($configMgr) { 'Ready does not wait for it; once it is installed CcmExec is made sure of and machine policy and discovery are asked for by the ready watch' } else { 'the ready watch confirms it after Ready' })
        & $Context.Log "$label queued for the background: the ready watch starts it as soon as first boot has ended; $then"
        return @{ Message = "$label installs in the background, started as soon as first boot has ended so its last restart cannot cut it short ($([math]::Round($info.Size / 1MB, 1)) MB, package checked$aheadText); $then"
            Data = @{ name = $label; setupFile = $info.SetupFile; background = $true; startsAfterFirstBoot = $true; fetchedAhead = [bool]$info.Staged; configMgr = $configMgr }; Friendly = "$label installs in the background"; GateDetail = "$label installs in the background" }
    }
    & $Context.Log "Installing $label ($([math]::Round($info.Size / 1MB, 1)) MB, package checked): $command"
    if ($Context.StepProgress) { & $Context.StepProgress -Fraction 0.3 -CreepTo 0.95 -Detail "Installing $label" }
    $run = Invoke-NimbusAppCommand -Command $command -WorkingDir $dir -TimeoutSeconds ($timeout * 60) -LogFile $log
    $check = Test-NimbusAppCheck (Get-NimbusParam $Step 'check' $null)
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    if ($run.timedOut) { throw "$label did not finish installing within $timeout minutes (its output: $log)" }
    $restartCodes = Get-NimbusAppRestartCodes $command
    if ($run.exitCode -ne 0 -and $run.exitCode -notin $restartCodes) { throw "$label did not install (exit $($run.exitCode); its output: $log)" }
    if (-not $check.ok) { throw "$label installed (exit $($run.exitCode)) but its proof is missing: $($check.detail)" }
    $restart = $run.exitCode -in $restartCodes
    if ($restart) { Set-Content -Path (Join-Path $env:ProgramData 'Nimbus\restart-needed.txt') -Value "$label finishes installing at a restart" -Encoding UTF8 }
    return @{ Message = "Installed $label (exit $($run.exitCode), $([int]$run.seconds) s$aheadText$(if ($restart) { '; finishes at a restart' })); proof: $($check.detail)"
        Data = @{ name = $label; setupFile = $info.SetupFile; exitCode = $run.exitCode; seconds = [int]$run.seconds; proof = $check.detail; restart = $restart; fetchedAhead = [bool]$info.Staged }
        Friendly = "Installed $label"; GateDetail = $label }
}
#endregion

#region Microsoft 365 Apps (Office Deployment Tool)
function ConvertTo-NimbusOfficeConfig {
    <# The Office Deployment Tool configuration from the task sequence (config.office.com), made safe to run unattended: a
       <Configuration> that adds at least one product; nothing read from or written to a network share or plain HTTP (devices
       talk HTTPS only, and Office comes from Microsoft's CDN); always silent with the licence accepted (no window under the
       setup screen); its log in -LogPath when the file names none. Returns the XML, the product IDs, the channel and the bitness. #>
    param([Parameter(Mandatory)] [string] $Xml, [string] $LogPath)
    $doc = New-Object Xml.XmlDocument
    $doc.XmlResolver = $null
    try { $doc.LoadXml($Xml) } catch { throw "The Office configuration is not valid XML: $($_.Exception.Message)" }
    $root = $doc.DocumentElement
    if (-not $root -or $root.LocalName -ne 'Configuration') { throw 'The Office configuration must be an Office Deployment Tool <Configuration> (from config.office.com)' }
    $add = $root.SelectSingleNode('Add')
    $products = @($root.SelectNodes('Add/Product') | ForEach-Object { $_.GetAttribute('ID') } | Where-Object { $_ })
    if (-not $add -or -not $products.Count) { throw 'The Office configuration adds no product (<Add><Product ID="..."/></Add>)' }
    foreach ($n in @($root.SelectNodes('//*'))) {
        foreach ($a in @($n.Attributes)) {
            if ($a.Name -in 'SourcePath', 'DownloadPath', 'UpdatePath', 'Path' -and $a.Value -and $n.LocalName -ne 'Logging' -and $a.Value -notmatch '^https://') {
                throw "The Office configuration names $($a.Name)=`"$($a.Value)`"; devices download Office from Microsoft over HTTPS only (no network shares). Remove it."
            }
        }
    }
    $display = $root.SelectSingleNode('Display')
    if (-not $display) { $display = $doc.CreateElement('Display'); [void]$root.AppendChild($display) }
    $display.SetAttribute('Level', 'None'); $display.SetAttribute('AcceptEULA', 'TRUE')
    if ($LogPath -and -not $root.SelectSingleNode('Logging')) {
        $log = $doc.CreateElement('Logging'); $log.SetAttribute('Level', 'Standard'); $log.SetAttribute('Path', $LogPath); [void]$root.AppendChild($log)
    }
    return @{ Xml = $doc.OuterXml; Products = $products; Channel = [string]$add.GetAttribute('Channel'); Bitness = [string]$add.GetAttribute('OfficeClientEdition') }
}

function Test-NimbusMicrosoftSigned([string] $Path) {
    # A valid Authenticode signature by Microsoft Corporation (the Office Deployment Tool's setup.exe changes with every
    # release, so it is checked by its signer instead of a pinned hash).
    $sig = Get-AuthenticodeSignature -FilePath $Path
    return ($sig.Status -eq 'Valid' -and $sig.SignerCertificate -and $sig.SignerCertificate.Subject -match '(^|,\s*)O=Microsoft Corporation(,|$)')
}

function Save-NimbusSignedDownload {
    <# A small download with no pinned hash, for a file checked by its signer instead (Save-NimbusFile refuses any download
       without a hash, so the Office step never got its setup.exe: lab job on NIMTEST-02, 2026-10-26). HTTPS only, at most
       -MaxBytes, -Attempts tries; the caller checks the signature before running it. #>
    param([Parameter(Mandatory)] [string] $Uri, [Parameter(Mandatory)] [string] $Path, [long] $MaxBytes = 64MB, [int] $Attempts = 3, [int] $WaitSeconds = 5)
    if (-not (Test-NimbusDownloadAllowed -Uri $Uri)) { throw "Refusing a non-HTTPS download: $(([Uri]$Uri).Host)" }
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $ProgressPreference = 'SilentlyContinue'
    for ($i = 1; ; $i++) {
        try { Invoke-WebRequest -Uri $Uri -OutFile $Path -UseBasicParsing -TimeoutSec 300 }
        catch {
            Remove-Item $Path -Force -ErrorAction SilentlyContinue
            if ($i -ge $Attempts) { throw "Could not download $(Split-Path $Path -Leaf) from $(([Uri]$Uri).Host) ($Attempts tries): $($_.Exception.Message)" }
            Start-Sleep -Seconds ($WaitSeconds * $i); continue
        }
        $size = (Get-Item $Path).Length
        if ($size -gt $MaxBytes) { Remove-Item $Path -Force; throw ("Refusing {0}: {1:N1} MB, more than the {2:N0} MB expected" -f (Split-Path $Path -Leaf), ($size / 1MB), ($MaxBytes / 1MB)) }
        return [pscustomobject]@{ Path = $Path; Bytes = $size; Attempts = $i }
    }
}

function Get-NimbusOfficeState {
    # What Click-to-Run says is installed: the version and the product IDs.
    $c = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' -ErrorAction SilentlyContinue
    $ids = @(([string]$c.ProductReleaseIds) -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    return @{ installed = [bool]($c -and $c.VersionToReport); version = [string]$c.VersionToReport; products = $ids; platform = [string]$c.Platform; channel = [string]$c.UpdateChannel }
}

function Invoke-StepOfficeInstall($Step, $Context) {
    <# Microsoft 365 Apps from an Office Deployment Tool configuration (Nick, 2026-10-16: "add a new step to download office via
       XML configuration ... I dont want to add 10 minutes"). Office cannot install in WinPE, so this runs at first boot, and
       in the background: it overlaps the next first-boot steps and the ready check's Intune wait, and the ready check waits
       for it (Wait-NimbusOffice), as does every first boot restart (a restart would cut the install, and Click-to-Run does not
       install in the run before sign-in that follows one). In the foreground when params.background is false.
       params.config: { content } (the XML) or { url, sha256 }. #>
    Assert-NimbusFirstBoot $Context
    $cfg = Get-NimbusParam $Step 'config' $null
    if (-not $cfg -or -not ($cfg.content -or $cfg.url)) { throw 'The Office step has no configuration (params.config: the XML, or its link and SHA-256)' }
    # Click-to-Run does not install in the run before sign-in (Windows' setup phase after a first boot restart; IMG0001142 sat 45
    # minutes): the step belongs before the first restart, where it starts in the setup session and every restart waits for it.
    if ($Context.Mode -eq 'PreLogon' -and -not (Get-NimbusOfficeState).installed) {
        throw 'Microsoft 365 Apps cannot install after a first boot restart (Windows is still in its setup phase there, and Click-to-Run waits). Move the Office step before the first restart in the task sequence (the first first boot step), then press Retry.'
    }
    $dir = Join-Path $env:ProgramData 'Nimbus\Office'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    if ($cfg.content) { $text = [string]$cfg.content }
    else {
        if (-not $cfg.sha256) { throw 'Refusing the Office configuration: its link came without a SHA-256' }
        $src = Join-Path $dir 'source.xml'
        Save-NimbusFile -Uri ([string]$cfg.url) -Path $src -Sha256 ([string]$cfg.sha256) | Out-Null
        $text = [IO.File]::ReadAllText($src)
    }
    $conf = ConvertTo-NimbusOfficeConfig -Xml $text -LogPath (Join-Path $dir 'Logs')
    $have = Get-NimbusOfficeState
    if ($have.installed -and -not @($conf.Products | Where-Object { $have.products -notcontains $_ }).Count) {
        return @{ Message = "Microsoft 365 Apps already installed ($($have.version): $($have.products -join ', ')); nothing to do"; Data = @{ version = $have.version; products = $have.products }; Friendly = 'Microsoft 365 Apps already installed' }
    }
    [IO.File]::WriteAllText((Join-Path $dir 'configuration.xml'), $conf.Xml)
    Remove-Item (Join-Path $dir 'result.json') -Force -ErrorAction SilentlyContinue
    $setup = Join-Path $dir 'setup.exe'
    Save-NimbusSignedDownload -Uri ([string](Get-NimbusParam $Step 'setupUrl' 'https://officecdn.microsoft.com/pr/wsus/setup.exe')) -Path $setup | Out-Null
    if (-not (Test-NimbusMicrosoftSigned $setup)) { Remove-Item $setup -Force -ErrorAction SilentlyContinue; throw 'Refusing the Office Deployment Tool: its setup.exe is not signed by Microsoft' }
    $p = Start-Process -FilePath $setup -ArgumentList '/configure "configuration.xml"' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
    $null = $p.Handle   # keeps the exit code readable once it ends (Windows PowerShell)
    $timeout = [int](Get-NimbusParam $Step 'timeoutMinutes' 45)
    @{ pid = $p.Id; started = (Get-Date).ToString('o'); timeoutMinutes = $timeout; stepId = [string]$Step.id; products = $conf.Products } | ConvertTo-Json -Compress |
        Set-Content (Join-Path $dir 'state.json') -Encoding UTF8
    $Context.OfficeProcess = $p
    # In the background even with a restart later: every first boot restart waits for this install first (Invoke-NimbusEngine).
    $what = "$($conf.Products -join ', ')$(if ($conf.Channel) { ", $($conf.Channel) channel" })$(if ($conf.Bitness) { ", $($conf.Bitness)-bit" })"
    if ([string](Get-NimbusParam $Step 'background' $true) -in 'false', '0', 'no') {
        $r = Wait-NimbusOffice -Context $Context
        if (-not $r.ok) { throw $r.why }
        return @{ Message = "Microsoft 365 Apps installed ($what; version $($r.version)) in $($r.minutes) min"; Data = $r; Friendly = 'Installed Microsoft 365 Apps'; GateDetail = [string]$r.version }
    }
    return @{ Message = "Installing Microsoft 365 Apps in the background ($what); the ready check waits for it"; Data = @{ background = $true; products = $conf.Products; channel = $conf.Channel }
        Friendly = 'Microsoft 365 Apps are installing in the background'; GateIcon = 'run'; GateDetail = 'Installing' }
}

function Save-NimbusOfficeLogs {
    <# Click-to-Run's own logs next to the job's logs, so they go up with them: it writes them to the Windows temp folder, not the
       configuration's logging path (IMG0001142: the install stalled and its logs stayed on the device). Logs written since -Since,
       at most 6, each up to 20 MB, named office-*.log. The names of the copies. #>
    param($Context, [datetime] $Since, [string] $Dir = (Join-Path $env:ProgramData 'Nimbus\Office'), [string] $TempDir = (Join-Path $env:windir 'Temp'))
    if (-not $Context -or -not $Context.LogFile) { return @() }
    $to = Split-Path $Context.LogFile
    $mine = '^' + [regex]::Escape($env:COMPUTERNAME) + '-\d{8}-\d{4}[a-z]?\.log$'
    $logs = @(@(Get-ChildItem (Join-Path $Dir 'Logs') -File -ErrorAction SilentlyContinue) + @(Get-ChildItem $TempDir -File -Filter *.log -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match $mine -or $_.Name -like 'officeclicktorun*' }) |
        Where-Object { $_.LastWriteTime -ge $Since -and $_.Length -le 20MB } | Sort-Object LastWriteTime -Descending | Select-Object -First 6)
    $saved = foreach ($f in $logs) {
        $name = 'office-' + ($f.BaseName -replace '[^A-Za-z0-9._-]', '_') + '.log'
        try { Copy-Item $f.FullName (Join-Path $to $name) -Force; $name } catch { }
    }
    return @($saved)
}

function Wait-NimbusOffice {
    <# Waits for the Office install the Office step started (state.json), up to its timeout from when it started, then checks
       Click-to-Run has every product. $null when no install was started. Tidies the installer away (keeps its log). #>
    param($Context, [string] $Dir = (Join-Path $env:ProgramData 'Nimbus\Office'))
    $stateFile = Join-Path $Dir 'state.json'; $resultFile = Join-Path $Dir 'result.json'
    if (-not (Test-Path $stateFile)) {
        # Finished earlier (before a restart): the answer then.
        if (-not (Test-Path $resultFile)) { return $null }
        $saved = Get-Content $resultFile -Raw | ConvertFrom-Json
        $back = @{}; foreach ($p in $saved.PSObject.Properties) { $back[$p.Name] = $p.Value }
        return $back
    }
    $keep = { param($r) try { ($r | ConvertTo-Json -Compress -Depth 4) | Set-Content $resultFile -Encoding UTF8 } catch { }; $r }
    $st = Get-Content $stateFile -Raw | ConvertFrom-Json
    $started = [datetime]$st.started
    $until = $started.AddMinutes([int]$st.timeoutMinutes)
    $p = $(if ($Context -and $Context.OfficeProcess -and $Context.OfficeProcess.Id -eq [int]$st.pid) { $Context.OfficeProcess } else { Get-Process -Id ([int]$st.pid) -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'setup' } })
    while ($p -and -not $p.HasExited -and (Get-Date) -lt $until) { Send-NimbusWaitBeat $Context 'Waiting for Microsoft 365 Apps to finish installing' $started; Start-Sleep -Seconds 10 }
    $minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1)
    if ($p -and -not $p.HasExited) {
        $logs = Save-NimbusOfficeLogs -Context $Context -Since $started -Dir $Dir
        return @{ ok = $false; minutes = $minutes; logs = $logs; why = "Microsoft 365 Apps did not finish installing within $($st.timeoutMinutes) minutes$(if ($logs.Count) { " (Click-to-Run's logs go up with the job's logs: $($logs -join ', '))" })" }
    }
    $exit = $null; if ($p) { try { $exit = $p.ExitCode } catch { } }
    $have = Get-NimbusOfficeState
    $missing = @(@($st.products) | Where-Object { $have.products -notcontains $_ })
    Remove-Item (Join-Path $Dir 'setup.exe'), (Join-Path $Dir 'configuration.xml'), (Join-Path $Dir 'source.xml'), $stateFile -Force -ErrorAction SilentlyContinue
    if (-not $have.installed -or $missing.Count) {
        $logs = Save-NimbusOfficeLogs -Context $Context -Since $started -Dir $Dir
        return & $keep @{ ok = $false; minutes = $minutes; exitCode = $exit; logs = $logs; why = "Microsoft 365 Apps did not install (setup ended with $(if ($null -ne $exit) { $exit } else { 'no exit code' }); missing $(@($missing) -join ', '))$(if ($logs.Count) { ". Click-to-Run's logs go up with the job's logs: $($logs -join ', ')" })" }
    }
    return & $keep @{ ok = $true; minutes = $minutes; exitCode = $exit; version = $have.version; products = $have.products; channel = $have.channel }
}
#endregion

#region Wipe and Retire (NIST SP 800-88 Rev. 1: Purge where the drive can, else Clear; handoff 2026-10-09 18:45 and 22:00)
function Get-NimbusSampleOffsets {
    <# Where the verification samples go: -Count 4 KB blocks spread evenly from the first to the last block of the disk. #>
    param([Parameter(Mandatory)] [long] $Size, [int] $Count = 4096, [int] $Block = 4096)
    $last = [long][math]::Floor(($Size - $Block) / $Block)
    if ($last -lt 0) { return @() }
    $n = [int][math]::Min([long]$Count, [long]($last + 1))
    if ($n -le 1) { return @([long]0) }
    return @(for ($i = 0; $i -lt $n; $i++) { [long]([math]::Floor($i * $last / ($n - 1))) * $Block })
}

function Measure-NimbusSamples {
    <# The verification: a sample is erased when it no longer holds the marker written there before the erase. #>
    param([string[]] $Before, [string[]] $After)
    $changed = 0
    for ($i = 0; $i -lt $Before.Count; $i++) { if ($i -ge $After.Count -or $After[$i] -ne $Before[$i]) { $changed++ } }
    return @{ samples = $Before.Count; samplesChanged = $changed; verified = ($Before.Count -gt 0 -and $changed -eq $Before.Count) }
}

function Initialize-NimbusDiskIo {
    # Raw access to a physical disk (FileStream refuses device paths) and the drive's own sanitize. WinPE has csc (WinPE-NetFx).
    if ('NimbusDiskIo' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class NimbusDiskIo {
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sa, uint disposition, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(SafeFileHandle h, uint code, byte[] inBuf, int inSize, byte[] outBuf, int outSize, out int returned, IntPtr overlapped);
    static SafeFileHandle OpenHandle(int disk, uint flags) {
        SafeFileHandle h = CreateFile(@"\\.\PhysicalDrive" + disk, 0xC0000000, 3, IntPtr.Zero, 3, flags, IntPtr.Zero);
        if (h.IsInvalid) throw new IOException("Cannot open disk " + disk + " (error " + Marshal.GetLastWin32Error() + ")");
        return h;
    }
    // Read and write the whole disk, writes going straight to the drive.
    public static FileStream Open(int disk) { return new FileStream(OpenHandle(disk, 0x80000000), FileAccess.ReadWrite, 1, false); }
    // IOCTL_STORAGE_REINITIALIZE_MEDIA: the drive erases itself (NVMe Sanitize, or Format with secure erase).
    // method 1 block erase, 2 crypto erase. Returns 0, or the Windows error (not supported, invalid function...).
    public static int Sanitize(int disk, int method, int timeoutSeconds) {
        using (SafeFileHandle h = OpenHandle(disk, 0)) {
            byte[] b = new byte[16];
            BitConverter.GetBytes(16).CopyTo(b, 0); BitConverter.GetBytes(16).CopyTo(b, 4);
            BitConverter.GetBytes(timeoutSeconds).CopyTo(b, 8); BitConverter.GetBytes(method & 0xF).CopyTo(b, 12);
            int ret;
            return DeviceIoControl(h, 0x2D9640, b, 16, null, 0, out ret, IntPtr.Zero) ? 0 : Marshal.GetLastWin32Error();
        }
    }
    // ATA_PASS_THROUGH_EX (ntddscsi.h) with the data right after it: Length, AtaFlags, PathId, TargetId, Lun, Reserved,
    // DataTransferLength, TimeOutValue, ReservedAsUlong, DataBufferOffset (ULONG_PTR), PreviousTaskFile[8], CurrentTaskFile[8].
    // 48 bytes on x64 (DataBufferOffset 8-aligned at 24), 40 on x86.
    public static int HeadSize { get { return IntPtr.Size == 8 ? 48 : 40; } }
    static int RegsAt { get { return IntPtr.Size == 8 ? 32 : 24; } }
    public static byte[] PackAta(int flags, byte[] prev, byte[] cur, byte[] data, int timeoutSeconds) {
        int head = HeadSize, len = data == null ? 0 : data.Length;
        byte[] b = new byte[head + len];
        BitConverter.GetBytes((ushort)head).CopyTo(b, 0);
        BitConverter.GetBytes((ushort)flags).CopyTo(b, 2);
        BitConverter.GetBytes(len).CopyTo(b, 8);
        BitConverter.GetBytes(timeoutSeconds).CopyTo(b, 12);
        if (IntPtr.Size == 8) BitConverter.GetBytes((long)head).CopyTo(b, 24); else BitConverter.GetBytes(head).CopyTo(b, 20);
        Array.Copy(prev, 0, b, RegsAt, 8); Array.Copy(cur, 0, b, RegsAt + 8, 8);
        if (len > 0 && (flags & 4) != 0) Array.Copy(data, 0, b, head, len);
        return b;
    }
    // One ATA command through IOCTL_ATA_PASS_THROUGH (buffered). prev and cur (the 48-bit high bytes and the low bytes) come
    // back holding the registers the drive returned, data the bytes read. Returns 0, or the Windows error.
    public static int Ata(int disk, int flags, byte[] prev, byte[] cur, byte[] data, int timeoutSeconds) {
        byte[] b = PackAta(flags, prev, cur, data, timeoutSeconds);
        using (SafeFileHandle h = OpenHandle(disk, 0)) {
            int ret;
            if (!DeviceIoControl(h, 0x4D02C, b, b.Length, b, b.Length, out ret, IntPtr.Zero)) return Marshal.GetLastWin32Error();
        }
        Array.Copy(b, RegsAt, prev, 0, 8); Array.Copy(b, RegsAt + 8, cur, 0, 8);
        if (data != null && data.Length > 0 && (flags & 2) != 0) Array.Copy(b, HeadSize, data, 0, data.Length);
        return 0;
    }
}
'@
}

function Get-NimbusSampleHashes([int] $Disk, [long[]] $Offsets) {
    $sha = [Security.Cryptography.SHA256]::Create(); $buf = New-Object byte[] 4096
    $fs = [NimbusDiskIo]::Open($Disk)
    try {
        return @(foreach ($o in $Offsets) {
            [void]$fs.Seek($o, 'Begin'); $got = 0
            while ($got -lt 4096) { $n = $fs.Read($buf, $got, 4096 - $got); if ($n -le 0) { break }; $got += $n }
            [BitConverter]::ToString($sha.ComputeHash($buf, 0, 4096))
        })
    }
    finally { $fs.Dispose(); $sha.Dispose() }
}

function New-NimbusAtaSanitizeTaskFile {
    <# The ATA registers for SANITIZE DEVICE (B4h, a 48-bit command; ACS-3 7.36): status (SANITIZE STATUS EXT; -ClearFailure
       leaves a failed sanitize), crypto (CRYPTO SCRAMBLE EXT), block (BLOCK ERASE EXT) or overwrite (OVERWRITE EXT, one pass
       of zeros). Each erase sets FAILURE MODE, so a failed sanitize can be left and the drive Cleared instead. Cur holds the
       low bytes (features, count, LBA 7:0, 15:8, 23:16, device, command), Prev the high bytes of the 48-bit fields. #>
    param([Parameter(Mandatory)] [ValidateSet('status', 'crypto', 'block', 'overwrite')] [string] $Action, [switch] $ClearFailure)
    $features = @{ status = 0x00; crypto = 0x11; block = 0x12; overwrite = 0x14 }[$Action]
    # The signatures the standard asks for: 'Cryp', 'BkEr', and 'OW' in LBA 47:32 (LBA 31:0 is then the pattern, zeros).
    [long] $lba = @{ status = 0; crypto = 0x43727970; block = 0x426B4572; overwrite = 0x4F5700000000 }[$Action]
    # Count: status bit 0 clears a failed sanitize; the erases set FAILURE MODE (bit 4); overwrite also one pass (bits 3:0).
    $count = switch ($Action) { 'status' { if ($ClearFailure) { 0x01 } else { 0x00 } } 'overwrite' { 0x11 } default { 0x10 } }
    $cur = [byte[]]@($features, $count, ($lba -band 0xFF), (($lba -shr 8) -band 0xFF), (($lba -shr 16) -band 0xFF), 0x40, 0xB4, 0)
    $prev = [byte[]]@(0, 0, (($lba -shr 24) -band 0xFF), (($lba -shr 32) -band 0xFF), (($lba -shr 40) -band 0xFF), 0, 0, 0)
    return @{ Cur = $cur; Prev = $prev }
}

function Read-NimbusAtaIdentify([byte[]] $Data) {
    <# What ATA IDENTIFY DEVICE (512 bytes) says about sanitize: word 59 bit 12 (the SANITIZE feature set), 13 (CRYPTO SCRAMBLE
       EXT), 14 (OVERWRITE EXT), 15 (BLOCK ERASE EXT); word 217 is 1 on a solid-state drive (no rotation); words 27 to 46 the model. #>
    if (-not $Data -or $Data.Count -lt 512) { return $null }
    $word = { param($n) [int]([BitConverter]::ToUInt16($Data, $n * 2)) }
    $w59 = & $word 59; $w217 = & $word 217
    $model = -join @(for ($n = 27; $n -le 46; $n++) { $v = & $word $n; [char](($v -shr 8) -band 0xFF); [char]($v -band 0xFF) })
    return @{ sanitize = [bool]($w59 -band 0x1000); crypto = [bool]($w59 -band 0x2000); overwrite = [bool]($w59 -band 0x4000)
        block = [bool]($w59 -band 0x8000); solidState = ($w217 -eq 1); rotationRate = $w217; model = $model.Trim([char]0, ' ') }
}

function Read-NimbusAtaSanitizeStatus([byte[]] $Cur, [byte[]] $Prev) {
    <# The registers a SANITIZE command returns: Status (bit 0 error) and Error (bit 2 aborted) in Cur; for SANITIZE STATUS EXT
       also Count 15:8 in Prev[1] (bit 7 the last sanitize completed without error, 6 one is in progress, 5 the BIOS froze
       sanitize) and the progress in LBA 15:0 (Cur[3] and Cur[2], out of 65536). #>
    $hi = [int]$Prev[1]
    return @{ error = [bool]($Cur[6] -band 0x01); aborted = [bool]($Cur[0] -band 0x04); errorCode = [int]$Cur[0]
        completed = [bool]($hi -band 0x80); inProgress = [bool]($hi -band 0x40); frozen = [bool]($hi -band 0x20)
        progress = [math]::Round(((([int]$Cur[3]) -shl 8) + [int]$Cur[2]) / 65536, 3) }
}

function Invoke-NimbusAtaSanitize {
    <#
        NIST SP 800-88 Purge for an ATA (SATA) drive: the drive's own SANITIZE command, sent through Windows' ATA pass-through
        (Windows' storage sanitize call covers NVMe only). A solid-state drive gets CRYPTO SCRAMBLE EXT, else BLOCK ERASE EXT; a
        hard drive those or OVERWRITE EXT (one pass; NIST lists it as Purge for hard drives, not for solid-state ones).
        Nothing is sent when the drive has no SANITIZE feature set or the BIOS froze it at power-on: the step then Clears.
        Returns @{ ok; technique; tool; confirmed; note; facts }. Tests pass -Ata { param($Flags, $Prev, $Cur, $Length, $Timeout)
        @{ err; Prev; Cur; Data } } (the drive), -Probe (can the disk be read) and -Wait (the pause between status reads).
    #>
    param([int] $Disk = -1, [scriptblock] $Ata, [scriptblock] $Probe, [scriptblock] $Log = { param($m, $l) },
        [scriptblock] $Progress = { param($f, $t) }, [scriptblock] $Wait, [int] $PollSeconds = 5, [double] $SizeGB = 0, [int] $Minutes = 60)
    if (-not $Ata) {
        $Ata = { param($Flags, $Prev, $Cur, $Length, $Timeout)
            $hi = [byte[]]$Prev.Clone(); $lo = [byte[]]$Cur.Clone(); $buf = New-Object byte[] ([math]::Max(0, [int]$Length))
            $err = [NimbusDiskIo]::Ata($Disk, $Flags, $hi, $lo, $buf, $Timeout)
            @{ err = $err; Prev = $hi; Cur = $lo; Data = $buf } }
    }
    if (-not $Probe) { $Probe = { try { [void](Get-NimbusSampleHashes $Disk @([long]0)); $true } catch { $false } } }
    if (-not $Wait) { $Wait = { Start-Sleep -Seconds $PollSeconds } }
    $tool = 'ATA SANITIZE (the drive erases itself; Windows ATA pass-through)'
    $id = & $Ata 0x03 (New-Object byte[] 8) ([byte[]]@(0, 0, 0, 0, 0, 0x40, 0xEC, 0)) 512 10
    if ($id.err) { return @{ ok = $false; note = "the drive did not answer ATA IDENTIFY (Windows error $($id.err))" } }
    $facts = Read-NimbusAtaIdentify ([byte[]]$id.Data)
    if (-not $facts) { return @{ ok = $false; note = 'the drive answered ATA IDENTIFY with no data' } }
    $kind = $(if ($facts.solidState) { 'solid-state' } elseif ($facts.rotationRate -gt 1) { "$($facts.rotationRate) rpm" } else { 'rotation not reported' })
    & $Log "ATA IDENTIFY: $($facts.model), $kind; SANITIZE $(if ($facts.sanitize) { "supported (crypto scramble $($facts.crypto), block erase $($facts.block), overwrite $($facts.overwrite))" } else { 'not supported' })" 'INFO'
    if (-not $facts.sanitize) { return @{ ok = $false; facts = $facts; note = 'the drive has no ATA SANITIZE command (IDENTIFY word 59)' } }
    $methods = @()
    if ($facts.crypto) { $methods += @{ action = 'crypto'; name = 'crypto scramble' } }
    if ($facts.block) { $methods += @{ action = 'block'; name = 'block erase' } }
    if ($facts.overwrite -and -not $facts.solidState) { $methods += @{ action = 'overwrite'; name = 'overwrite by the drive, one pass of zeros' } }
    if (-not $methods.Count) { return @{ ok = $false; facts = $facts; note = "the drive's SANITIZE offers only OVERWRITE EXT, which is no Purge for a solid-state drive" } }
    $status = { param([bool] $Clear)
        $t = New-NimbusAtaSanitizeTaskFile -Action status -ClearFailure:$Clear
        $r = & $Ata 0x09 $t.Prev $t.Cur 0 30
        if ($r.err) { $null } else { Read-NimbusAtaSanitizeStatus ([byte[]]$r.Cur) ([byte[]]$r.Prev) } }
    $s = & $status $false
    if ($s -and $s.frozen) { return @{ ok = $false; facts = $facts; note = "the drive's SANITIZE is frozen (the BIOS locks it at power-on)" } }
    # A sanitize that failed before (on an earlier wipe) is left first, or the drive refuses everything else.
    if ($s -and $s.error) { [void](& $status $true) }
    $note = $null
    foreach ($m in $methods) {
        & $Log "Sending ATA SANITIZE: $($m.name)" 'WARN'
        $t = New-NimbusAtaSanitizeTaskFile -Action $m.action
        $r = & $Ata 0x09 $t.Prev $t.Cur 0 60
        if ($r.err -or (Read-NimbusAtaSanitizeStatus ([byte[]]$r.Cur) ([byte[]]$r.Prev)).error) {
            $note = "the drive refused $($m.name) ($(if ($r.err) { "Windows error $($r.err)" } else { 'ATA error 0x{0:X2}' -f [int]$r.Cur[0] }))"
            & $Log "ATA SANITIZE: $note" 'WARN'; [void](& $status $true); continue
        }
        # The drive works on its own now (it finishes even after a power cut); its status says when it is done.
        $limit = $(if ($m.action -eq 'overwrite') { [math]::Max($Minutes, [int][math]::Ceiling($SizeGB * 1024 / 50 / 60 * 2)) } else { $Minutes })
        $polls = [int][math]::Ceiling($limit * 60 / [math]::Max(1, $PollSeconds)); $quiet = 0; $done = $null
        for ($poll = 0; $poll -lt $polls; $poll++) {
            & $Wait
            $s = & $status $false
            if ($s -and $s.inProgress) { $quiet = 0; & $Progress $s.progress "$($m.name), $([math]::Round($s.progress * 100))%"; continue }
            if ($s -and $s.error) { $done = 'failed'; break }
            if ($s -and $s.completed) { $done = 'ok'; break }
            # No outcome in the registers (a controller that does not return them): done once the disk reads again, three times running.
            if (& $Probe) { $quiet++; if ($quiet -ge 3) { $done = 'unconfirmed'; break } } else { $quiet = 0 }
        }
        if (-not $done) { throw "The drive's SANITIZE ($($m.name)) did not finish within $limit minutes; it goes on inside the drive, which answers again when it is done" }
        if ($done -eq 'failed') { $note = "the drive reports that $($m.name) failed"; & $Log "ATA SANITIZE: $note" 'WARN'; [void](& $status $true); continue }
        & $Log "ATA SANITIZE: $($m.name) done$(if ($done -ne 'ok') { ' (the drive did not report the outcome; the markers decide)' })" 'INFO'
        return @{ ok = $true; technique = $m.name; tool = $tool; confirmed = ($done -eq 'ok'); facts = $facts
            note = $(if ($done -ne 'ok') { 'the drive did not report the outcome; every marker checked' } elseif ($note) { "after $note" }) }
    }
    return @{ ok = $false; facts = $facts; note = $note }
}

function Invoke-StepSecureErase($Step, $Context) {
    Assert-NimbusWinPE
    $want = [string](Get-NimbusParam $Step 'method' 'purge')
    $fallback = [string](Get-NimbusParam $Step 'fallback' 'overwrite')
    $count = [int](Get-NimbusParam $Step 'verifySamples' 4096)
    # How long a drive's own crypto scramble or block erase may take (an overwrite by a hard drive gets more, by its size).
    $purgeMinutes = [int](Get-NimbusParam $Step 'purgeMinutes' 60)
    # Every internal drive, whatever its size; never USB, SD, card readers, virtual disks or the boot stick.
    $plan = Select-NimbusDiskPlan -Disks @(Get-NimbusDiskInventory) -MinSizeGB 0 -AllDisks $true -OtherDisks empty
    $disks = @(@($plan.Windows) + @($plan.Others | ForEach-Object { $_.Disk }) | Where-Object { $_ })
    if (-not $disks.Count) { throw 'No internal drive found to wipe' }
    Initialize-NimbusDiskIo
    $report = $Context.StepProgress
    $rows = @(); $failed = @(); $i = 0
    foreach ($d in $disks) {
        $i++
        $label = "drive $i of $($disks.Count) ($([math]::Round($d.Size / 1GB)) GB $($d.FriendlyName))"
        $started = (Get-Date).ToUniversalTime().ToString('o')
        & $Context.Log "Wiping disk $($d.Number): $($d.FriendlyName), $($d.BusType), $([math]::Round($d.Size / 1GB)) GB, serial $($d.SerialNumber)" 'WARN'
        if ($report) { & $report -Fraction (($i - 1) / $disks.Count) -CreepTo (($i - 0.9) / $disks.Count) -Detail "Preparing $label" }
        # No partitions, so Windows holds no volume on it and every sector can be written.
        $script = (New-NimbusOtherDiskScript -DiskNumber $d.Number -Action empty) + "exit`r`n"
        $file = Join-Path $env:TEMP "nimbus-wipe-$($d.Number).txt"
        Set-Content -Path $file -Value $script -Encoding ASCII
        $Context.Wiped = $true
        Invoke-NimbusExe 'diskpart.exe' @('/s', $file) 'diskpart' | Out-Null
        # Markers: random 4 KB blocks spread across the disk. After the erase none may be left.
        $offsets = Get-NimbusSampleOffsets -Size $d.Size -Count $count
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $sha = [Security.Cryptography.SHA256]::Create(); $buf = New-Object byte[] 4096
        $fs = [NimbusDiskIo]::Open($d.Number)
        try { $marks = @(foreach ($o in $offsets) { $rng.GetBytes($buf); [void]$fs.Seek($o, 'Begin'); $fs.Write($buf, 0, 4096); [BitConverter]::ToString($sha.ComputeHash($buf)) }); $fs.Flush() }
        finally { $fs.Dispose(); $rng.Dispose(); $sha.Dispose() }
        $method = 'clear'; $technique = $null; $tool = $null; $note = $null; $bus = [string]$d.BusType; $ataFacts = $null
        # RAID: Intel RST or VMD in front of the drive (many Dells ship RAID On); the drive behind it may be NVMe or SATA, so both are tried.
        if ($want -eq 'purge' -and $bus -in 'NVMe', 'RAID') {
            if ($report) { & $report -Fraction (($i - 1) / $disks.Count) -CreepTo (($i - 0.5) / $disks.Count) -Detail "Purging $label (the drive erases itself)" }
            foreach ($m in @(@{ code = 2; name = 'crypto erase' }, @{ code = 1; name = 'block erase' })) {
                $err = [NimbusDiskIo]::Sanitize($d.Number, $m.code, 3600)
                if ($err -eq 0) { $method = 'purge'; $technique = $m.name; $tool = 'Windows storage sanitize (IOCTL_STORAGE_REINITIALIZE_MEDIA)'; break }
                $note = "the drive refused $($m.name) (Windows error $err)"
                & $Context.Log "Disk $($d.Number): $note" 'WARN'
            }
        }
        if ($want -eq 'purge' -and $method -ne 'purge' -and $bus -in 'SATA', 'ATA', 'RAID') {
            if ($report) { & $report -Fraction (($i - 1) / $disks.Count) -CreepTo (($i - 0.5) / $disks.Count) -Detail "Purging $label (the drive erases itself)" }
            $ataLog = { param($m, $l) & $Context.Log "Disk $($d.Number): $m" $l }
            $ataProgress = { param($f, $t) if ($report) { & $report -Fraction ((($i - 1) + 0.1 + 0.85 * $f) / $disks.Count) -Detail "Purging ${label}: $t" } }
            $ata = Invoke-NimbusAtaSanitize -Disk $d.Number -Log $ataLog -Progress $ataProgress -SizeGB ($d.Size / 1GB) -Minutes $purgeMinutes
            # What the drive itself says (ATA IDENTIFY), on the certificate: its model, the kind of medium and the sanitize commands it has.
            if ($ata.facts) { $f = $ata.facts; $ataFacts = [ordered]@{ model = $f.model; solidState = $f.solidState; rotationRate = $f.rotationRate; sanitize = $f.sanitize
                cryptoScramble = $f.crypto; blockErase = $f.block; overwrite = $f.overwrite } }
            if ($ata.ok) { $method = 'purge'; $technique = $ata.technique; $tool = $ata.tool; $note = $ata.note }
            else { $note = (@($note, $ata.note) | Where-Object { $_ }) -join '; '; & $Context.Log "Disk $($d.Number): no ATA purge, $($ata.note)" 'WARN' }
        }
        elseif ($want -eq 'purge' -and $method -ne 'purge' -and $bus -notin 'NVMe', 'RAID') { $note = "no purge command for a $bus drive here yet" }
        if ($method -ne 'purge') {
            if ($want -eq 'purge' -and $fallback -eq 'stop') { throw "Disk $($d.Number) ($($d.FriendlyName)) could not be purged ($note) and the sequence does not allow Clear" }
            # NIST Clear: one pass of zeros over every sector, then the same markers checked.
            $technique = 'overwrite, one pass of zeros'; $tool = 'Nimbus overwrite'
            $zero = New-Object byte[] (4MB); $done = [long]0; $tick = [Diagnostics.Stopwatch]::StartNew()
            $fs = [NimbusDiskIo]::Open($d.Number)
            try {
                while ($done -lt $d.Size) {
                    $n = [int][math]::Min([long]$zero.Length, [long]($d.Size - $done))
                    $fs.Write($zero, 0, $n); $done += $n
                    if ($report -and $tick.Elapsed.TotalSeconds -ge 2) {
                        $tick.Restart(); $f = $done / $d.Size
                        & $report -Fraction ((($i - 1) + 0.1 + 0.85 * $f) / $disks.Count) -Detail ("Overwriting {0}: {1:N0} of {2:N0} GB" -f $label, ($done / 1GB), ($d.Size / 1GB))
                    }
                }
                $fs.Flush()
            }
            finally { $fs.Dispose() }
        }
        $check = Measure-NimbusSamples -Before $marks -After (Get-NimbusSampleHashes $d.Number $offsets)
        $result = if ($check.verified) { 'erased' } else { 'failed' }
        if (-not $check.verified) { $failed += "disk $($d.Number) ($($check.samples - $check.samplesChanged) of $($check.samples) markers survived)" }
        & $Context.Log "Disk $($d.Number): $method by $technique; $($check.samplesChanged) of $($check.samples) markers gone ($result)" $(if ($check.verified) { 'INFO' } else { 'ERROR' })
        $rows += [ordered]@{ model = [string]$d.FriendlyName; serial = [string]$d.SerialNumber; bus = [string]$d.BusType; sizeGB = [math]::Round($d.Size / 1GB)
            method = $method; technique = $technique; tool = $tool; result = $result; verified = [bool]$check.verified; samples = $check.samples
            samplesChanged = $check.samplesChanged; started = $started; finished = (Get-Date).ToUniversalTime().ToString('o'); note = $note; ata = $ataFacts }
    }
    $overall = if (@($rows | Where-Object { $_.method -ne 'purge' }).Count) { 'clear' } else { 'purge' }
    $data = @{ method = $overall; disks = $rows }
    if ($failed.Count) { throw ("The wipe could not be verified on $($failed -join '; ')") }
    $word = if ($overall -eq 'purge') { 'Purged' } else { 'Cleared' }
    return @{ Message = "$word $($rows.Count) internal drive(s) (NIST SP 800-88 $overall), every marker gone"; Data = $data
        Friendly = "Wiped every internal drive ($($rows.Count))"; GateDetail = "$word and verified, $($rows.Count) drive(s)" }
}

function Invoke-StepPowerOff($Step, $Context) {
    Assert-NimbusWinPE
    # The end of a wipe: nothing follows in Windows, so the job's last event and the logs go before the power does.
    $seconds = [int](Get-NimbusParam $Step 'countdownSeconds' 30)
    if ($Context.Splash) {
        & $Context.Splash @{ state = 'ready'; subtitle = 'Wiped'; title = 'Wiped'; percent = 100; eta = 'Done'
            detail = "Every internal drive was erased and checked. This device turns off in **{countdown}**."
            notice = 'The certificate is on the job in ServiceNow.'; countdownSeconds = $seconds; countdownEnds = (Get-Date).ToUniversalTime().AddSeconds($seconds).ToString('o') }
    }
    try { Invoke-StepLogUpload @{ id = 'final-logs'; params = @{} } $Context | Out-Null } catch { & $Context.Log "Could not upload the logs: $($_.Exception.Message)" 'WARN' }
    & $Context.Event 'engine' $null 'succeeded' 100 'All steps finished; the device turns off' @{ poweredOff = $true }
    Start-Sleep -Seconds $seconds
    & wpeutil.exe shutdown | Out-Null
    # The power goes within moments; nothing after this step may run.
    Start-Sleep -Seconds 120
    return @{ Message = 'Turned off'; Data = @{}; Friendly = 'Turned off' }
}
#endregion

#region Dashboard displays (Nick, 2026-11-07: a display signs in by itself as its Microsoft 365 account and shows ServiceNow pages)
function Get-NimbusDashboardList {
    <# The dashboards a display can show, as ServiceNow defines them (Nick: "can we define them in servicenow directly? because typing
       a long URL would be rough"): the step's params.dashboards (in the task sequence), else the plan's dashboards (a list page in
       ServiceNow, later). Each: name, pages (https links), everySeconds (10 to 3600, 60), kiosk (full screen, true), teams (false),
       account (optional: the Microsoft 365 sign-in it usually uses). A dashboard with no name or a page that is not an https link is
       refused with the reason, so a slip in ServiceNow shows at the step, not on a display. #>
    param($Step, $Plan)
    $raw = @(Get-NimbusParam $Step 'dashboards' @())
    if (-not @($raw | Where-Object { $_ }).Count -and $Plan -and $Plan.dashboards) { $raw = @($Plan.dashboards) }
    $out = @(); $n = 0
    foreach ($d in @($raw | Where-Object { $_ })) {
        $n++
        $name = ([string]$d.name).Trim()
        if (-not $name) { throw "Dashboard $n in ServiceNow has no name" }
        $pages = @(@($d.pages) | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ })
        if (-not $pages.Count) { throw "Dashboard '$name' in ServiceNow has no page" }
        for ($i = 0; $i -lt $pages.Count; $i++) {
            $u = $null
            if (-not [Uri]::TryCreate($pages[$i], 'Absolute', [ref]$u) -or $u.Scheme -ne 'https' -or -not $u.Host) { throw "Dashboard '$name' in ServiceNow: page $($i + 1) is not an https link" }
        }
        $every = 60; if ($null -ne $d.everySeconds -and [string]$d.everySeconds -ne '') { $every = [int]$d.everySeconds }
        if ($every -lt 10 -or $every -gt 3600) { throw "Dashboard '$name' in ServiceNow: each page shows for 10 to 3600 seconds, not $every" }
        $out += [ordered]@{ name = $name; pages = $pages; everySeconds = $every; kiosk = ($d.kiosk -ne $false); teams = ($d.teams -eq $true); account = ([string]$d.account).Trim() }
    }
    return , $out
}

function Get-NimbusDashboardSummary($Dashboard) {
    # One line for the screen and the timeline: "2 pages, each for 60 s, full screen, Teams on".
    $n = @($Dashboard.pages).Count
    $parts = @("$n page$(if ($n -ne 1) { 's' })$(if ($n -gt 1) { ", each for $($Dashboard.everySeconds) s" })")
    if ($Dashboard.kiosk) { $parts += 'full screen' }
    $parts += $(if ($Dashboard.teams) { 'Teams on' } else { 'Teams off' })
    return ($parts -join ', ')
}

function Test-NimbusDashboardAccount {
    <# The account a display signs in with: a Microsoft 365 sign-in (name@company.com, Windows domain AzureAD), or with -AllowLocal a
       local account name (lab tests with stand-in accounts). Returns @{ ok; why; account; local; domain }. #>
    param([string] $Account, [switch] $AllowLocal, [string] $Domain = 'AzureAD')
    $a = ([string]$Account).Trim()
    if ($a -match '^[^@\s\\/"]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { return @{ ok = $true; why = ''; account = $a; local = $false; domain = $Domain } }
    if ($AllowLocal -and $a -match '^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$') { return @{ ok = $true; why = ''; account = $a; local = $true; domain = '.' } }
    return @{ ok = $false; why = 'Type the account as its Microsoft 365 sign-in, like name@company.com.'; account = $a; local = $false; domain = $Domain }
}

function Initialize-NimbusDashboardNative {
    # Windows' own calls for a display's automatic sign-in: the LSA secret Autologon keeps the password in, and a sign-in check.
    if ('NimbusLsa' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class NimbusLsa {
    [StructLayout(LayoutKind.Sequential)] struct LSA_UNICODE_STRING { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
    [StructLayout(LayoutKind.Sequential)] struct LSA_OBJECT_ATTRIBUTES { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
    [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr system, ref LSA_OBJECT_ATTRIBUTES attrs, uint access, out IntPtr handle);
    [DllImport("advapi32.dll")] static extern uint LsaStorePrivateData(IntPtr handle, ref LSA_UNICODE_STRING key, IntPtr data);
    [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr handle);
    [DllImport("advapi32.dll")] static extern int LsaNtStatusToWinError(uint status);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool LogonUser(string user, string domain, string password, int type, int provider, out IntPtr token);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    static LSA_UNICODE_STRING Make(string s) {
        LSA_UNICODE_STRING u = new LSA_UNICODE_STRING();
        u.Buffer = Marshal.StringToHGlobalUni(s); u.Length = (ushort)(s.Length * 2); u.MaximumLength = (ushort)(s.Length * 2 + 2);
        return u;
    }
    static void Free(LSA_UNICODE_STRING u) {
        if (u.Buffer == IntPtr.Zero) return;
        Marshal.Copy(new byte[u.MaximumLength], 0, u.Buffer, u.MaximumLength);
        Marshal.FreeHGlobal(u.Buffer);
    }
    // Stores an LSA secret (null deletes it). Returns 0 or the Windows error.
    public static int Store(string key, string value) {
        LSA_OBJECT_ATTRIBUTES attrs = new LSA_OBJECT_ATTRIBUTES(); attrs.Length = Marshal.SizeOf(typeof(LSA_OBJECT_ATTRIBUTES));
        IntPtr policy;
        uint st = LsaOpenPolicy(IntPtr.Zero, ref attrs, 0x000F0FFF, out policy);
        if (st != 0) return LsaNtStatusToWinError(st);
        LSA_UNICODE_STRING k = Make(key), d = new LSA_UNICODE_STRING(); IntPtr p = IntPtr.Zero;
        try {
            if (value != null) { d = Make(value); p = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(LSA_UNICODE_STRING))); Marshal.StructureToPtr(d, p, false); }
            st = LsaStorePrivateData(policy, ref k, p);
            return st == 0 ? 0 : LsaNtStatusToWinError(st);
        }
        finally { Free(k); Free(d); if (p != IntPtr.Zero) Marshal.FreeHGlobal(p); LsaClose(policy); }
    }
    // Whether Windows accepts this account and password (an interactive sign-in, nothing kept). 0 or the Windows error.
    public static int TestLogon(string user, string domain, string password) {
        IntPtr t;
        if (LogonUser(user, domain, password, 2, 0, out t)) { CloseHandle(t); return 0; }
        return Marshal.GetLastWin32Error();
    }
}
'@
}

function Get-NimbusLogonErrorText([int] $Code, [string] $Account) {
    # Windows' sign-in errors in words the tech can act on at the device.
    switch ($Code) {
        1326 { return 'The user name or password is incorrect.' }
        1327 { return "$Account cannot sign in here (an account restriction, such as sign-in hours or a blank password)." }
        1328 { return "$Account is not allowed to sign in at this time." }
        1329 { return "$Account is not allowed to sign in on this device." }
        1330 { return "The password of $Account has expired. Change it in Microsoft 365, then type the new one." }
        1331 { return "$Account is disabled." }
        1385 { return "$Account is not allowed to sign in at the keyboard on this device." }
        1907 { return "The password of $Account must be changed before it can sign in. Change it in Microsoft 365, then type the new one." }
        1909 { return "$Account is locked out. Wait or unlock it in Microsoft 365, then try again." }
        1311 { return 'Windows could not reach Microsoft to check the account. Check the network, then try again.' }
        default { return "Windows could not sign in as $Account (error $Code)." }
    }
}

function Test-NimbusDashboardSignIn {
    <# Checks the account and password with Windows before the display depends on them: a wrong password comes back on the setup
       screen at once instead of a stuck sign-in after the restart. A Microsoft 365 account is tried in its domain (AzureAD), then by
       its sign-in name alone. Returns @{ ok; code; why }. -Logon (user, domain, password) stands in for Windows in tests. #>
    param([Parameter(Mandatory)] [string] $Account, [string] $Domain, [Parameter(Mandatory)] [string] $Password, [scriptblock] $Logon)
    if (-not $Logon) { Initialize-NimbusDashboardNative; $Logon = { param($u, $d, $p) [NimbusLsa]::TestLogon($u, $d, $p) } }
    $local = -not $Domain -or $Domain -eq '.'
    $code = [int](& $Logon $Account $(if ($local) { '.' } else { $Domain }) $Password)
    # A Windows that does not take the domain name (no such domain, no logon servers for it): the sign-in name alone.
    if (-not $local -and $code -in 1355, 1311, 1317) { $code = [int](& $Logon $Account $null $Password) }
    return @{ ok = ($code -eq 0); code = $code; why = $(if ($code) { Get-NimbusLogonErrorText $code $Account } else { '' }) }
}

function Get-NimbusAutoLogonValues([string] $Account, [string] $Domain) {
    <# The Winlogon values for Windows' automatic sign-in, as Sysinternals Autologon writes them: the password is never among them
       (the LSA secret DefaultPassword holds it). A Microsoft 365 account signs in in the domain AzureAD. #>
    return [ordered]@{ AutoAdminLogon = '1'; DefaultUserName = $Account; DefaultDomainName = $(if ($Domain) { $Domain } else { '.' }) }
}

function Set-NimbusAutoLogon {
    # Windows signs this account in by itself at every start: the password as the LSA secret, the rest in Winlogon; no count, no
    # password in the registry.
    param([Parameter(Mandatory)] [string] $Account, [string] $Domain = '.', [Parameter(Mandatory)] [string] $Password)
    Initialize-NimbusDashboardNative
    $err = [NimbusLsa]::Store('DefaultPassword', $Password)
    if ($err) { throw "Windows did not keep the password for the automatic sign-in (error $err)" }
    $wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
    foreach ($kv in (Get-NimbusAutoLogonValues $Account $Domain).GetEnumerator()) { New-ItemProperty -Path $wl -Name $kv.Key -Value $kv.Value -PropertyType String -Force | Out-Null }
    Remove-ItemProperty -Path $wl -Name DefaultPassword, AutoLogonCount -ErrorAction SilentlyContinue
}

function Get-NimbusDashboardStartCommand {
    <# The dashboard starter at every sign-in, from HKLM Run, decided at imaging. Where Windows has wscript.exe: wscript and
       Start-NimbusDashboard.vbs (Get-NimbusDashboardVbsText), the ordinary, enterprise-common way: PowerShell is started with its
       window hidden from the start, so no window and no Windows Terminal tab ever shows (proved on NIMTEST-02, 25H2). Not
       conhost --headless (public EDR rules flag it, and an alert isolates the device), and not powershell.exe -WindowStyle Hidden alone
       (Windows 11 hands that console to Windows Terminal, whose window showed on NIMTEST-02 with engine 0.14.7). Where VBScript is gone
       (no wscript.exe): powershell.exe hidden itself, and the display account's default terminal is the console host
       (Set-NimbusDashboardDefaultConsole, and the starter itself), so the hidden window stays hidden. -WindowsDir stands in for
       Windows in tests. The starter acts only for the display's own account. #>
    param([Parameter(Mandatory)] [string] $Root, [string] $WindowsDir = $env:SystemRoot)
    $ws = Join-Path $WindowsDir 'System32\wscript.exe'
    if (Test-Path -LiteralPath $ws) { return ('"{0}" //B //Nologo "{1}"' -f $ws, (Join-Path $Root 'Start-NimbusDashboard.vbs')) }
    $ps = Join-Path $WindowsDir 'System32\WindowsPowerShell\v1.0\powershell.exe'
    return ('"{0}" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}"' -f $ps, (Join-Path $Root 'Start-NimbusDashboard.ps1'))
}

function Get-NimbusDashboardVbsText([Parameter(Mandatory)] [string] $Root) {
    # Start-NimbusDashboard.vbs: its only job is to start the starter with its window hidden (0) and not wait (False).
    return 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""' + (Join-Path $Root 'Start-NimbusDashboard.ps1') + '""", 0, False'
}

function Get-NimbusDashboardConsoleValues {
    # The console host (conhost) as the default terminal: an account's Console\%%Startup values (Settings, For developers, Terminal).
    $conhost = '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}'
    return , @(@('DelegationConsole', $conhost), @('DelegationTerminal', $conhost))
}

function Set-NimbusDashboardDefaultConsole {
    <# Only where VBScript is gone: accounts that first sign in after imaging (the display's, and the setup session's before it: first
       boot takes it out again with Clear-NimbusDefaultConsole) start with the console host as their default terminal, set in the
       default user's hive, so the starter's (or the splash shell's) hidden window stays hidden at the very first sign-in.
       -Reg (arguments) stands in for reg.exe in tests. #>
    param([string] $Hive = (Join-Path $env:SystemDrive 'Users\Default\NTUSER.DAT'), [scriptblock] $Reg = { param([string[]] $A) & "$env:SystemRoot\System32\reg.exe" @A 2>&1 | Out-Null; $LASTEXITCODE })
    $key = 'HKU\NimbusDashDefault'
    $code = & $Reg @('load', $key, $Hive)
    if ($code) { throw "The default user's hive could not be loaded (reg.exe $code)" }
    try {
        foreach ($v in (Get-NimbusDashboardConsoleValues)) {
            $code = & $Reg @('add', "$key\Console\%%Startup", '/v', $v[0], '/t', 'REG_SZ', '/d', $v[1], '/f')
            if ($code) { throw "The default terminal could not be set in the default user's hive (reg.exe $code)" }
        }
    }
    finally { [GC]::Collect(); [GC]::WaitForPendingFinalizers(); [void](& $Reg @('unload', $key)) }
}

function Clear-NimbusDefaultConsole {
    <# Takes the console host back out of the default user's hive (what Set-NimbusDashboardDefaultConsole set), so accounts made from it
       get Windows' own default terminal again: first boot, once the setup session no longer needs it (a dashboard display sets it again
       after the session). A value that is not there is no failure. -Reg (arguments) stands in for reg.exe in tests. #>
    param([string] $Hive = (Join-Path $env:SystemDrive 'Users\Default\NTUSER.DAT'), [scriptblock] $Reg = { param([string[]] $A) & "$env:SystemRoot\System32\reg.exe" @A 2>&1 | Out-Null; $LASTEXITCODE })
    $key = 'HKU\NimbusDefaultUser'
    $code = & $Reg @('load', $key, $Hive)
    if ($code) { throw "The default user's hive could not be loaded (reg.exe $code)" }
    try { foreach ($v in (Get-NimbusDashboardConsoleValues)) { [void](& $Reg @('delete', "$key\Console\%%Startup", '/v', $v[0], '/f')) } }
    finally { [GC]::Collect(); [GC]::WaitForPendingFinalizers(); [void](& $Reg @('unload', $key)) }
}

function Get-NimbusDashboardMachineValues {
    <# What a display needs beyond its sign-in, as registry values (path, name, value, type): no first sign-in animation, Edge without
       its first-run pages and without a copy kept running in the background (so the dashboard's own window opens as asked), no Windows
       Hello PIN set-up at the first sign-in unless -KeepHello, and the dashboard starter at every sign-in (Get-NimbusDashboardStartCommand). #>
    param([Parameter(Mandatory)] [string] $Root, [switch] $KeepHello)
    $v = @(
        , @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System', 'EnableFirstLogonAnimation', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'HideFirstRunExperience', 1, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'StartupBoostEnabled', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'BackgroundModeEnabled', 0, 'DWord')
        # A display loses power: no "Restore pages" bubble over the dashboard after it (NIMTEST-02).
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'HideRestoreDialogEnabled', 1, 'DWord')
        # No other bubble or tab over the pages either: the translate offer (NIMTEST-02, engine 0.14.7), Edge's recommendations and
        # promotional tabs, Microsoft Rewards, and the sync offer (the pages' own sign-in is untouched: BrowserSignin stays as it is).
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'TranslateEnabled', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'ShowRecommendationsEnabled', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'PromotionalTabsEnabled', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'ShowMicrosoftRewards', 0, 'DWord')
        , @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'SyncDisabled', 1, 'DWord')
        , @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'Nimbus Dashboard', (Get-NimbusDashboardStartCommand -Root $Root), 'String'))
    if (-not $KeepHello) {
        $v += , @('HKLM:\SOFTWARE\Policies\Microsoft\PassportForWork', 'Enabled', 0, 'DWord')
        $v += , @('HKLM:\SOFTWARE\Policies\Microsoft\PassportForWork', 'DisablePostLogonProvisioning', 1, 'DWord')
    }
    return , $v
}

function Set-NimbusDashboardMachine {
    param([Parameter(Mandatory)] [string] $Root, [switch] $KeepHello)
    foreach ($r in (Get-NimbusDashboardMachineValues -Root $Root -KeepHello:$KeepHello)) {
        if (-not (Test-Path $r[0])) { New-Item -Path $r[0] -Force | Out-Null }
        New-ItemProperty -Path $r[0] -Name $r[1] -Value $r[2] -PropertyType $r[3] -Force | Out-Null
    }
    # No VBScript on this Windows: the Run entry is powershell.exe itself, so the display account's terminal is the console host.
    # Never a reason to fail the display: the starter sets the same for its own account at every sign-in.
    if (-not (Test-Path -LiteralPath (Join-Path $env:SystemRoot 'System32\wscript.exe'))) {
        try { Set-NimbusDashboardDefaultConsole } catch { Write-Warning "Default terminal for new accounts not set: $($_.Exception.Message)" }
    }
}

function ConvertTo-NimbusUtcTime($Value) {
    # A time from JSON (a string in Windows PowerShell 5.1, a date in later ones) as UTC, or $null.
    if ($Value -is [datetime]) { return $Value.ToUniversalTime() }
    $t = [datetime]::MinValue
    if ([datetime]::TryParse([string]$Value, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind, [ref]$t)) { return $t.ToUniversalTime() }
    return $null
}

function Test-NimbusDashboardWindowReport {
    <# Whether the dashboard starter's report (dashboard-window.json in the display account's profile) shows the dashboard now, checked
       against Windows as the ready watch sees it from SYSTEM: the display account's report, fresh (written in the last -FreshSeconds),
       naming a window with a title, whose process is Edge (msedge) in that same user session, run by the profile's own account. An Edge
       process alone proves nothing (IMG0001313: Edge's start-up copies ran, no window showed, and Ready said it was showing). Returns
       @{ ok; why }. #>
    param($Report, [string] $Account, $Process, [string] $OwnerSid, [string] $ProfileSid, [datetime] $Now = (Get-Date), [int] $FreshSeconds = 30)
    if (-not $Report) { return @{ ok = $false; why = "the dashboard starter has not reported for $Account (it did not run, or did not take the signed-in account as the display's)" } }
    if ($Account -and [string]$Report.account -ine $Account) { return @{ ok = $false; why = "the dashboard starter reported for $($Report.account), not $Account" } }
    $at = ConvertTo-NimbusUtcTime $Report.at
    if (-not $at) { return @{ ok = $false; why = 'the dashboard starter''s report has no time' } }
    $age = ($Now.ToUniversalTime() - $at).TotalSeconds
    if ($age -gt $FreshSeconds) { return @{ ok = $false; why = "the dashboard starter stopped reporting $([int]$age) s ago" } }
    if (-not [int]$Report.pid -or -not ([string]$Report.title).Trim()) { return @{ ok = $false; why = 'Edge shows no dashboard window yet (the dashboard starter runs)' } }
    if (-not $Process -or [string]$Process.ProcessName -ne 'msedge') { return @{ ok = $false; why = "the dashboard window's process ($($Report.pid)) is not Edge, or has ended" } }
    if ([int]$Process.SessionId -le 0 -or [int]$Process.SessionId -ne [int]$Report.sessionId) { return @{ ok = $false; why = "Edge runs in session $($Process.SessionId), not in the display's session $($Report.sessionId)" } }
    if (-not $OwnerSid -or -not $ProfileSid -or $OwnerSid -ne $ProfileSid) { return @{ ok = $false; why = 'Edge does not run as the display''s account' } }
    return @{ ok = $true; why = '' }
}

function Get-NimbusDashboardWindowState {
    <# The ready watch's look at a dashboard display, from SYSTEM (which cannot see a signed-in session's windows, so the starter reports
       them from inside it): the signed-in profiles (not the setup account), the starter's report and log in each
       (AppData\Local\Nimbus\dashboard-window.json, dashboard.log), and the report's Edge process as Windows has it (its session and the
       account that runs it). Returns @{ ok; why; pid; sessionId; title; user; log } (log: that profile's dashboard.log, or ''). -Profiles
       (LocalPath, SID) stands in for the signed-in profiles in tests. #>
    param([string] $Account, [object[]] $Profiles)
    if ($null -eq $Profiles) { $Profiles = @(Get-CimInstance Win32_UserProfile -Filter 'Loaded = TRUE AND Special = FALSE' -ErrorAction SilentlyContinue) }
    $profiles = @($Profiles | Where-Object { $_ -and $_.LocalPath -and $_.LocalPath -notlike '*\NimbusSetup*' -and $_.LocalPath -notlike "$env:SystemRoot*" })
    if (-not $profiles.Count) { return @{ ok = $false; why = 'nobody is signed in (the automatic sign-in did not happen)'; pid = 0; sessionId = 0; title = ''; user = ''; log = '' } }
    $best = $null
    foreach ($p in $profiles) {
        $dir = Join-Path $p.LocalPath 'AppData\Local\Nimbus'
        $rf = Join-Path $dir 'dashboard-window.json'; $lf = Join-Path $dir 'dashboard.log'
        $report = $null; if (Test-Path -LiteralPath $rf) { try { $report = [IO.File]::ReadAllText($rf).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { } }
        # The display account's own report first, then any report, then a starter's log, then the first profile signed in.
        $c = @{ profile = $p; report = $report; log = $(if (Test-Path -LiteralPath $lf) { $lf } else { '' }) }
        $c.rank = $(if ($report -and [string]$report.account -ieq $Account) { 3 } elseif ($report) { 2 } elseif ($c.log) { 1 } else { 0 })
        if (-not $best -or $c.rank -gt $best.rank) { $best = $c }
    }
    $r = $best.report; $proc = $null; $owner = ''
    if ($r -and [int]$r.pid) {
        $proc = Get-Process -Id ([int]$r.pid) -ErrorAction SilentlyContinue
        try { $owner = [string](Invoke-CimMethod -InputObject (Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$r.pid)" -ErrorAction Stop) -MethodName GetOwnerSid -ErrorAction Stop).Sid } catch { }
    }
    $user = Split-Path $best.profile.LocalPath -Leaf
    $t = Test-NimbusDashboardWindowReport -Report $r -Account $Account -Process $proc -OwnerSid $owner -ProfileSid ([string]$best.profile.SID)
    if (-not $r -and -not $best.log) { $t.why = "the dashboard starter did not run for $user (no dashboard.log)" }
    return @{ ok = $t.ok; why = $t.why; pid = $(if ($r) { [int]$r.pid } else { 0 }); sessionId = $(if ($proc) { [int]$proc.SessionId } else { 0 })
        title = $(if ($r) { ([string]$r.title).Trim() } else { '' }); user = $user; log = $best.log }
}

function Wait-NimbusDashboardWindow {
    <# Ready's dashboard check: the dashboard counts as showing once the probe (Get-NimbusDashboardWindowState) has seen Edge's window
       for -HoldSeconds (10) without a break, the same Edge process throughout, within -Minutes (a window seen just before the time is
       up gets its -HoldSeconds). Returns @{ showing; why; state; seconds }. -Clock and -Pause stand in for time in tests. #>
    param([double] $Minutes = 5, [int] $HoldSeconds = 10, [Parameter(Mandatory)] [scriptblock] $Probe, [double] $PollSeconds = 5,
        [scriptblock] $Clock = { Get-Date }, [scriptblock] $Pause = { param($s) Start-Sleep -Milliseconds ([int]($s * 1000)) })
    $from = & $Clock; $until = $from.AddMinutes($Minutes); $since = $null; $seen = 0; $s = $null
    while ($true) {
        $s = & $Probe; $now = & $Clock
        if ($s -and $s.ok) {
            if (-not $since -or [int]$s.pid -ne $seen) { $since = $now; $seen = [int]$s.pid }
            if (($now - $since).TotalSeconds -ge $HoldSeconds) { return @{ showing = $true; why = ''; state = $s; seconds = [int]($now - $from).TotalSeconds } }
        }
        else { $since = $null }
        if ($now -ge $until -and (-not $since -or $now -ge $until.AddSeconds($HoldSeconds))) { break }
        & $Pause $PollSeconds
    }
    $why = $(if ($s -and $s.why) { [string]$s.why } elseif ($s -and $s.ok) { "Edge's window did not stay for $HoldSeconds s" } else { 'no answer from the check' })
    return @{ showing = $false; why = $why; state = $s; seconds = [int]((& $Clock) - $from).TotalSeconds }
}

function Get-NimbusDashboardLogTail([string] $Path, [int] $Lines = 15) {
    # The last lines of a display's dashboard.log (the starter's own words), scrubbed like every log that leaves the device, one by one
    # down the pipeline (none when there is no log), so @(...) around a call is the list.
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return }
    try { Get-Content -LiteralPath $Path -Tail $Lines -ErrorAction Stop | ForEach-Object { Protect-NimbusLogText ([string]$_) } } catch { }
}

function Invoke-StepDashboard($Step, $Context) {
    Assert-NimbusPhase $Context
    <# A dashboard display (Nick, 2026-11-07). Now: the dashboards from ServiceNow are checked, the dashboard starter goes in place, and
       the setup screen is armed. When every step has passed, first boot shows that screen (imaging time stops there): the tech picks
       the dashboard and types its account's password; Windows then signs that account in by itself at every start, and Edge shows the
       pages. Params: dashboards (see Get-NimbusDashboardList), domain (AzureAD), keepHello (false), allowLocal and createLocal (lab
       tests with stand-in local accounts). #>
    $list = Get-NimbusDashboardList -Step $Step -Plan $Context.Plan
    if (-not $list.Count) { throw "No dashboards are defined for this task sequence in ServiceNow (the dashboard step's dashboards)" }
    # Its own folder: %ProgramData%\Nimbus is for SYSTEM and administrators, and the starter runs as the display's account.
    $root = Join-Path $env:ProgramData 'NimbusDashboard'
    New-Item -ItemType Directory -Force -Path $root | Out-Null
    $starter = Join-Path $Context.EngineDir 'Start-NimbusDashboard.ps1'
    if (-not (Test-Path $starter)) { throw "The dashboard starter is not in this engine ($starter)" }
    Copy-Item $starter (Join-Path $root 'Start-NimbusDashboard.ps1') -Force
    # HKLM Run starts it through wscript and this .vbs where Windows has wscript.exe (Get-NimbusDashboardStartCommand).
    [IO.File]::WriteAllText((Join-Path $root 'Start-NimbusDashboard.vbs'), (Get-NimbusDashboardVbsText -Root $root), (New-Object Text.ASCIIEncoding))
    $arm = [ordered]@{ stepId = [string]$Step.id; dashboards = $list; domain = [string](Get-NimbusParam $Step 'domain' 'AzureAD')
        keepHello = [bool](Get-NimbusParam $Step 'keepHello' $false); allowLocal = [bool](Get-NimbusParam $Step 'allowLocal' $false); createLocal = [bool](Get-NimbusParam $Step 'createLocal' $false) }
    Save-NimbusJsonDurable -Path (Join-Path $env:ProgramData 'Nimbus\dashboard-arm.json') -Json ($arm | ConvertTo-Json -Depth 6)
    $names = @($list | ForEach-Object { $_.name })
    & $Context.Log "Dashboard display: $($list.Count) dashboard(s) from ServiceNow ($($names -join ', ')); the tech picks one when imaging is done"
    return @{ Message = "Dashboard display ready to set up: $($list.Count) dashboard(s) from ServiceNow; the tech picks one and types its password when imaging is done"
        Data = @{ dashboards = $names }; Friendly = 'Dashboard ready to set up'; GateDetail = "$($list.Count) dashboard(s) from ServiceNow" }
}
#endregion

#region Windows Update at first boot (fully updated by the end of the image, Nick 2026-10-09)
function Get-NimbusStepState($Step) {
    # What a step that spans restarts remembers (windows-update: rounds, what installed, what failed).
    $file = Join-Path $env:ProgramData "Nimbus\steps\$($Step.id).json"
    if (Test-Path $file) { try { return (Get-Content $file -Raw | ConvertFrom-Json) } catch { } }
    return $null
}
function Save-NimbusStepState($Step, $State) {
    $dir = Join-Path $env:ProgramData 'Nimbus\steps'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $State | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $dir "$($Step.id).json") -Encoding UTF8
}
function Clear-NimbusStepState($Step) { Remove-Item (Join-Path $env:ProgramData "Nimbus\steps\$($Step.id).json") -Force -ErrorAction SilentlyContinue }

function Select-NimbusWindowsUpdates {
    <#
        Which of the updates Windows Update offers this device are installed: what Windows would
        install by itself (cumulative, servicing stack, .NET, Defender definitions, and with -Drivers
        Microsoft's drivers and firmware). Left out, with the reason: optional updates (BrowseOnly,
        such as previews), feature updates (the device stays on the release the sequence chose),
        updates that need a person, drivers when they are off, and an update that already failed twice.
        Updates: @{ Id; Title; KB; Type = Software | Driver; Categories; BrowseOnly; NeedsPerson }.
    #>
    param([object[]] $Updates = @(), [bool] $Drivers = $true, [hashtable] $Failures = @{}, [hashtable] $Installed = @{})
    $install = @(); $left = @()
    foreach ($u in @($Updates | Where-Object { $_ })) {
        $why = $null
        if (@($u.Categories) -contains 'Upgrades' -or [string]$u.Title -match 'Feature update|Upgrade to Windows') { $why = 'a feature update (Windows stays on the release the sequence chose)' }
        elseif ($u.BrowseOnly) { $why = 'optional' }
        elseif ([string]$u.Type -eq 'Driver' -and -not $Drivers) { $why = 'drivers are off in this step' }
        # Windows Update marks most drivers as possibly asking the user; they install quietly (ForceQuiet), as Windows does.
        elseif ($u.NeedsPerson -and [string]$u.Type -ne 'Driver') { $why = 'it needs a person to install' }
        elseif ([int]$Failures[[string]$u.Id] -ge 2) { $why = 'it failed twice' }
        # Windows Update offers some updates again after they installed fine (the Windows Security platform update did,
        # every round on IMG0001058): installed twice is enough.
        elseif ([int]$Installed[[string]$u.Id] -ge 2) { $why = 'it installed twice and is still offered' }
        if ($why) { $left += @{ Update = $u; Reason = $why } } else { $install += $u }
    }
    return @{ Install = $install; Left = $left }
}

function Get-NimbusRestartReason {
    <# Why Windows is waiting for a restart, in words, or $null: the servicing stack, Windows Update, a new computer name or a
       domain join not finished. The end of first boot restarts only for one of these (Nick, 2026-10-23: no restart on the way
       to the sign-in screen). Files waiting to be replaced at the next start (PendingFileRenameOperations) do not count:
       Windows finishes those whenever it next restarts. #>
    if (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') { return 'Windows servicing is waiting for a restart' }
    if (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') { return 'Windows Update is waiting for a restart' }
    $active = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ActiveComputerName' -ErrorAction SilentlyContinue).ComputerName
    $next = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ComputerName' -ErrorAction SilentlyContinue).ComputerName
    if ($active -and $next -and $active -ne $next) { return "the new computer name $next takes effect at a restart" }
    if (Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Services\Netlogon\JoinDomain') { return 'the domain join finishes at a restart' }
    $flag = Join-Path $env:ProgramData 'Nimbus\restart-needed.txt'
    if (Test-Path $flag) { return ([string](Get-Content $flag -Raw)).Trim() }
    return $null
}

function Get-NimbusUserSessionIds([string] $User) {
    # The Windows sessions (ids) this local account has processes in.
    @(Get-Process -IncludeUserName -ErrorAction SilentlyContinue | Where-Object { $_.UserName -and ($_.UserName -split '\\')[-1] -eq $User -and $_.SessionId -gt 0 } |
        ForEach-Object { $_.SessionId } | Sort-Object -Unique)
}

function Get-NimbusBootId {
    # Windows counts its boots (BootId): a restart changes it, a clock change does not (LastBootUpTime moves with the clock). '' if unread.
    try { [string](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management\PrefetchParameters' -Name BootId -ErrorAction Stop).BootId }
    catch { '' }
}

function Get-NimbusSetupSessionLeft {
    <# The processes still in the setup session first boot signed out (job.logoffSessions): Ready waits until none are left, since
       LogonUI shows "Please wait" inside it while it signs out. Only in the boot that signed it out (job.logoffBoot, a BootId): after a
       restart that session is gone and its number comes back (the sign-in screen runs in session 1, where NimbusSetup was), so a watch
       started again by a restart after Ready waited 120 minutes for nothing and then said Windows setup did not finish (IMG0001488,
       a power cut 53 s after Ready, HANDOFF (83e) case 5). No saved boot (or none read now): as before. #>
    param([int[]] $Sessions, [string] $SavedBoot, [string] $BootNow, [object[]] $Processes)
    if (-not $Sessions -or -not $Sessions.Count) { return @() }
    if ($SavedBoot -and $BootNow -and $SavedBoot -ne $BootNow) { return @() }
    return @($Processes | Where-Object { $_ -and $Sessions -contains [int]$_.SessionId })
}

function Test-NimbusRestartPending {
    # The servicing stack or Windows Update waiting for a restart (a device never goes Ready like that).
    return [bool]((Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or
        (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'))
}

function Invoke-NimbusBackgroundWork {
    <# Runs -Script (given -Argument) in a background runspace and waits for it, for a call that blocks for many minutes (Windows
       Update's search and install: KB5127648 was still installing after 45 minutes on IMG0001122). Every -BeatSeconds this thread
       calls -OnBeat with the whole minutes so far, so a step can tell ServiceNow it is still working. After -TimeoutSeconds the
       work is left to finish on its own and the result says TimedOut: PowerShell's Stop() waits until a blocking call returns, so
       it can never cut one short. With no time left the work does not start. An error in the work is thrown here.
       Returns @{ TimedOut; Started; Seconds; Output }. #>
    param([Parameter(Mandatory)] [scriptblock] $Script, $Argument, [double] $TimeoutSeconds = [double]::MaxValue, [scriptblock] $OnBeat, [int] $BeatSeconds = 60)
    if ($TimeoutSeconds -le 0) { return @{ TimedOut = $true; Started = $false; Seconds = 0; Output = @() } }
    $bgWork = [PowerShell]::Create()
    [void]$bgWork.AddScript($Script)
    if ($PSBoundParameters.ContainsKey('Argument')) { [void]$bgWork.AddArgument($Argument) }
    $bgHandle = $bgWork.BeginInvoke()
    $bgClock = [Diagnostics.Stopwatch]::StartNew(); $bgNext = [double]$BeatSeconds
    while (-not $bgHandle.AsyncWaitHandle.WaitOne([int][math]::Ceiling(1000 * [math]::Max(0, [math]::Min($bgNext, $TimeoutSeconds) - $bgClock.Elapsed.TotalSeconds)))) {
        $bgSeconds = $bgClock.Elapsed.TotalSeconds
        if ($bgSeconds -ge $TimeoutSeconds) { [void]$bgWork.BeginStop($null, $null); return @{ TimedOut = $true; Started = $true; Seconds = [int]$bgSeconds; Output = @() } }
        if ($bgSeconds -ge $bgNext) { $bgNext = $bgSeconds + $BeatSeconds; if ($OnBeat) { & $OnBeat ([int][math]::Floor($bgSeconds / 60)) } }
    }
    try {
        $bgOut = @($bgWork.EndInvoke($bgHandle))
        if ($bgWork.Streams.Error.Count) { throw [string]$bgWork.Streams.Error[0] }
        return @{ TimedOut = $false; Started = $true; Seconds = [int]$bgClock.Elapsed.TotalSeconds; Output = $bgOut }
    }
    finally { $bgWork.Dispose() }
}

function Invoke-StepWindowsUpdate($Step, $Context) {
    Assert-NimbusFirstBoot $Context
    $drivers = -not ([string](Get-NimbusParam $Step 'drivers' $true) -in 'false', '0', 'no')
    $maxRounds = [int](Get-NimbusParam $Step 'maxRounds' 5)
    $maxMinutes = [int](Get-NimbusParam $Step 'maxMinutes' 90)
    $s = Get-NimbusStepState $Step
    $state = @{ round = 0; started = (Get-Date).ToUniversalTime().ToString('o'); installed = @(); failed = @(); failures = @{}; installs = @{}; restartedForPending = $false }
    if ($s) {
        foreach ($k in 'round', 'started', 'restartedForPending') { if ($null -ne $s.$k) { $state[$k] = $s.$k } }
        $state.installed = @($s.installed | Where-Object { $_ }); $state.failed = @($s.failed | Where-Object { $_ })
        if ($s.failures) { foreach ($p in $s.failures.PSObject.Properties) { $state.failures[$p.Name] = [int]$p.Value } }
        if ($s.installs) { foreach ($p in $s.installs.PSObject.Properties) { $state.installs[$p.Name] = [int]$p.Value } }
    }
    $report = $Context.StepProgress
    $short = { param($u) if ($u.KB) { "KB$($u.KB)" } else { [string]$u.Title } }
    $finish = {
        param([string] $Warning, $Left)
        Clear-NimbusStepState $Step
        $minutes = [int]((Get-Date).ToUniversalTime() - [datetime]::Parse($state.started).ToUniversalTime()).TotalMinutes
        $n = @($state.installed).Count
        $data = @{ rounds = $state.round; minutes = $minutes; drivers = $drivers; installed = @($state.installed); failed = @($state.failed)
            left = @($Left | ForEach-Object { @{ title = [string]$_.Update.Title; kb = [string]$_.Update.KB; reason = $_.Reason } }) }
        if ($Warning) { $data.warning = $Warning }
        return @{ Message = "Windows Update: $n installed in $($state.round) round(s), $minutes min$(if ($Warning) { ". $Warning" } else { '; nothing left' })"; Data = $data
            Friendly = $(if ($Warning) { 'Windows is up to date, with a warning for IT' } else { 'Windows is up to date' })
            GateDetail = $(if ($Warning) { $Warning } elseif ($n) { "$n update(s) installed" } else { 'Nothing to install' }) }
    }
    # Windows Update's calls block for many minutes, so the search and each download and install run in the background
    # (Invoke-NimbusBackgroundWork) while this thread tells ServiceNow every minute that it is still working, with the splash's
    # percent and line (IMG0001052 went "lost contact" after 30 quiet minutes), and stops the step at maxMinutes from its start, even
    # in the middle of a call (IMG0001122: 45 minutes in one install, which only the lab run's own time limit ended).
    $limit = [datetime]::Parse($state.started).ToUniversalTime().AddMinutes($maxMinutes)
    $secondsLeft = { ($limit - (Get-Date).ToUniversalTime()).TotalSeconds }
    $beat = {
        param([string] $What, [double] $Fraction, [int] $Minutes)
        $text = "$What, $Minutes minute$(if ($Minutes -ne 1) { 's' }) so far"
        try {
            $sent = Measure-Command { if ($report) { & $report -Fraction $Fraction -Detail $text } else { & $Context.Event 'firstboot' $Step.id 'progress' $null $text @{} } }
            & $Context.Log "Heartbeat: $text (sent in $([int]$sent.TotalSeconds) s)"
        }
        catch { & $Context.Log "Heartbeat could not be sent: $($_.Exception.Message)" 'WARN' }
    }
    $searchScript = {
        param($Criteria)
        $ErrorActionPreference = 'Stop'
        $ses = New-Object -ComObject Microsoft.Update.Session; $ses.ClientApplicationID = 'Nimbus'
        $searcher = $ses.CreateUpdateSearcher(); $searcher.Online = $true
        # Plain values only: the COM objects stay in this runspace (the install searches again by UpdateID).
        foreach ($u in $searcher.Search($Criteria).Updates) {
            [pscustomobject]@{ Id = [string]$u.Identity.UpdateID; Title = [string]$u.Title; KB = [string](@($u.KBArticleIDs) | Select-Object -First 1)
                Type = $(if ([int]$u.Type -eq 2) { 'Driver' } else { 'Software' }); Categories = @(foreach ($c in $u.Categories) { [string]$c.Name })
                BrowseOnly = [bool]$u.BrowseOnly; NeedsPerson = [bool]$u.InstallationBehavior.CanRequestUserInput }
        }
    }
    $installScript = {
        param($Id)
        $ses = New-Object -ComObject Microsoft.Update.Session; $ses.ClientApplicationID = 'Nimbus'
        $found = $ses.CreateUpdateSearcher().Search("UpdateID='$Id'")
        if ($found.Updates.Count -lt 1) { return @{ phase = 'search'; code = -1; hresult = 0; reboot = $false } }
        $up = $found.Updates.Item(0)
        if (-not $up.EulaAccepted) { $up.AcceptEula() }
        $one = New-Object -ComObject Microsoft.Update.UpdateColl; [void]$one.Add($up)
        if (-not $up.IsDownloaded) {
            $dl = $ses.CreateUpdateDownloader(); $dl.Updates = $one; $d = $dl.Download()
            if ([int]$d.ResultCode -notin 2, 3) { return @{ phase = 'download'; code = [int]$d.ResultCode; hresult = [int]$d.GetUpdateResult(0).HResult; reboot = $false } }
        }
        $in = $ses.CreateUpdateInstaller(); $in.ForceQuiet = $true; $in.Updates = $one
        $r = $in.Install()
        return @{ phase = 'install'; code = [int]$r.ResultCode; hresult = [int]$r.GetUpdateResult(0).HResult; reboot = [bool]$r.RebootRequired }
    }
    while ($true) {
        $elapsed = ((Get-Date).ToUniversalTime() - [datetime]::Parse($state.started).ToUniversalTime()).TotalMinutes
        if ($state.round -ge $maxRounds) { return (& $finish "Stopped after $maxRounds rounds; Windows Update may still offer more" @()) }
        if ($elapsed -ge $maxMinutes) { return (& $finish "Stopped after $maxMinutes minutes; Windows Update may still offer more" @()) }
        $state.round++
        $checking = "Checking Windows Update$(if ($state.round -gt 1) { " (round $($state.round))" })"
        if ($report) { & $report -Fraction 0 -CreepTo 0.1 -Detail $checking }
        # Right after a restart the update service can still be starting (0x8024001E on IMG0001058): a few tries before a round is lost.
        for ($try = 1; ; $try++) {
            try {
                $search = Invoke-NimbusBackgroundWork -Script $searchScript -Argument "IsInstalled=0 and IsHidden=0$(if (-not $drivers) { " and Type='Software'" })" `
                    -TimeoutSeconds (& $secondsLeft) -OnBeat { param($m) & $beat $checking 0 $m }
                break
            }
            catch { if ($try -ge 4) { throw }; & $Context.Log "Windows Update search failed (try $try): $($_.Exception.Message); trying again in 30 s" 'WARN'; Start-Sleep -Seconds 30 }
        }
        if ($search.TimedOut) {
            & $Context.Log "Windows Update was still checking at the $maxMinutes-minute limit; stopping the step" 'WARN'
            return (& $finish "Stopped at the $maxMinutes-minute limit while checking Windows Update; it may still offer more" @())
        }
        $offered = @($search.Output)
        $pick = Select-NimbusWindowsUpdates -Updates $offered -Drivers $drivers -Failures $state.failures -Installed $state.installs
        & $Context.Log "Windows Update round $($state.round): $(@($offered).Count) offered, $(@($pick.Install).Count) to install$(if (@($pick.Left).Count) { '; left out: ' + ((@($pick.Left) | ForEach-Object { "$(& $short $_.Update) ($($_.Reason))" }) -join ', ') })"
        if (-not @($pick.Install).Count) {
            if ((Test-NimbusRestartPending) -and -not $state.restartedForPending) {
                $state.restartedForPending = $true; Save-NimbusStepState $Step $state
                return @{ Again = $true; Message = 'Windows Update: a restart is pending; restarting before the last check'; Data = @{ round = $state.round } }
            }
            $twice = @($pick.Left | Where-Object { $_.Reason -eq 'it failed twice' })
            $warn = $(if ($twice.Count) { "$($twice.Count) update(s) did not install: $((@($twice) | ForEach-Object { & $short $_.Update }) -join ', ')" } else { $null })
            return (& $finish $warn $twice)
        }
        $restart = $false; $i = 0; $total = @($pick.Install).Count
        foreach ($u in $pick.Install) {
            $i++
            $name = & $short $u
            $doing = "Installing update $i of $total ($name)"
            $from = 0.1 + 0.85 * ($i - 1) / $total
            try {
                if ($report) { & $report -Fraction $from -CreepTo (0.1 + 0.85 * $i / $total) -Detail $doing }
                # Each update also on the timeline, a stored event, so ServiceNow holds off Lost Contact until the step's limit
                # (quietMinutes): a cumulative update can cut the network for 20 minutes (IMG0001057), and progress events keep no data.
                $left = & $secondsLeft
                if ($left -gt 0) { & $Context.Event 'firstboot' $Step.id 'info' $null $doing @{ kb = [string]$u.KB; title = $u.Title; quietMinutes = [int][math]::Ceiling($left / 60) } }
                $run = Invoke-NimbusBackgroundWork -Script $installScript -Argument ([string]$u.Id) -TimeoutSeconds $left -OnBeat { param($m) & $beat $doing $from $m }
                if ($run.TimedOut) {
                    $how = $(if ($run.Started) { "while installing $name ($([int]($run.Seconds / 60)) min in); it may still finish by itself" } else { "before installing $name" })
                    & $Context.Log "Windows Update stopped at the $maxMinutes-minute limit $how" 'WARN'
                    return (& $finish "Stopped at the $maxMinutes-minute limit $how" @(@{ Update = $u; Reason = 'the step reached its time limit' }))
                }
                $res = @($run.Output) | Select-Object -Last 1
                if (-not $res) { throw 'Windows Update gave no result' }
                if ([int]$res.code -notin 2, 3) { throw "$($res.phase) result $($res.code), 0x$('{0:X8}' -f [int]$res.hresult)" }
                if ($res.reboot) { $restart = $true }
                $state.installed += @{ title = $u.Title; kb = [string]$u.KB; type = $u.Type; round = $state.round }
                $state.installs[$u.Id] = [int]$state.installs[$u.Id] + 1
                & $Context.Log "Installed $name`: $($u.Title)$(if ($res.reboot) { ' (restart needed)' }) in $([int]($run.Seconds / 60)) min"
            }
            catch {
                $state.failures[$u.Id] = [int]$state.failures[$u.Id] + 1
                $state.failed += @{ title = $u.Title; kb = [string]$u.KB; round = $state.round; error = $_.Exception.Message }
                & $Context.Log "Update $name failed (try $($state.failures[$u.Id])): $($_.Exception.Message)" 'WARN'
            }
            Save-NimbusStepState $Step $state
        }
        if ($restart -or (Test-NimbusRestartPending)) {
            Save-NimbusStepState $Step $state
            return @{ Again = $true; Message = "Windows Update round $($state.round): $(@($state.installed | Where-Object { $_.round -eq $state.round }).Count) installed; restarting to finish them"
                Data = @{ round = $state.round }; Friendly = "Installed updates (round $($state.round)); restarting to finish them" }
        }
    }
}
#endregion

$script:Handlers = @{
    'facts' = 'Invoke-StepFacts'; 'wait' = 'Invoke-StepWait'; 'secret-check' = 'Invoke-StepSecretCheck'; 'office-install' = 'Invoke-StepOfficeInstall'; 'intune-app' = 'Invoke-StepIntuneApp'; 'secure-client' = 'Invoke-StepSecureClient'; 'dashboard' = 'Invoke-StepDashboard'
    'log-upload' = 'Invoke-StepLogUpload'; 'preflight' = 'Invoke-StepPreflight'; 'partition' = 'Invoke-StepPartition'; 'windows-apply' = 'Invoke-StepWindowsApply'
    'drivers' = 'Invoke-StepDrivers'; 'bios-settings' = 'Invoke-StepBiosSettings'; 'provisioning-package' = 'Invoke-StepProvisioningPackage'
    'unattend' = 'Invoke-StepUnattend'; 'stage-firstboot' = 'Invoke-StepStageFirstBoot'; 'restart' = 'Invoke-StepRestart'
    'offline-domain-join' = 'Invoke-StepOfflineDomainJoin'; 'windows-update' = 'Invoke-StepWindowsUpdate'; 'secure-erase' = 'Invoke-StepSecureErase'; 'power-off' = 'Invoke-StepPowerOff'
    'local-admin' = 'Invoke-StepLocalAdmin'; 'branding' = 'Invoke-StepBranding'; 'sign-in-screen' = 'Invoke-StepSignInScreen'; 'gate' = 'Invoke-StepGate'
    'registry' = 'Invoke-StepRegistry'; 'run-script' = 'Invoke-StepRunScript'; 'appx-remove' = 'Invoke-StepAppxRemove'
}
function Get-NimbusStepHandler([string] $Type) { return $script:Handlers[$Type] }

Export-ModuleMember -Function Get-NimbusStepHandler, Invoke-Step*, Invoke-NimbusApply, Clear-NimbusLastUser, Get-NimbusJobSecret, Get-NimbusSecretFingerprint, Get-NimbusLocalAdminChange, Test-NimbusLogonTypeDenied, Expand-NimbusDriverPackWinPE, Invoke-NimbusExtractor, Wait-NimbusProcessTree, Update-NimbusNicDriver, Get-NimbusNicDriverInfo, Measure-NimbusDownloadProbe, Optimize-NimbusNic, Measure-NimbusCurlSpeed, Measure-NimbusCurlParallel, Save-NimbusFileCurlParallel, New-NimbusHashAlgorithm, Test-NimbusLocalGroupMember, Get-NimbusRestartReason, Get-NimbusUserSessionIds, Get-NimbusBootId, Get-NimbusSetupSessionLeft, Get-NimbusInfClass, Split-NimbusDriversByClass, Copy-NimbusDriverBatch, Protect-NimbusLogText, Save-NimbusJoinLogs, Expand-NimbusIntuneWin, Invoke-NimbusAppCommand, Test-NimbusAppCheck, Get-NimbusMsiProperty, Test-NimbusCiscoSigned, Install-NimbusMsi, Start-NimbusLateDrivers, Wait-NimbusLateDrivers, Wait-NimbusDomainCheck, Get-NimbusDomainJoinSecret, Get-NimbusDomainState, Set-NimbusGateRow, Set-NimbusCurlOverride, ConvertTo-NimbusOfficeConfig, Test-NimbusMicrosoftSigned, Save-NimbusSignedDownload, Send-NimbusWaitBeat, Save-NimbusOfficeLogs, Get-NimbusOfficeState, Wait-NimbusOffice, `
    Get-NimbusVariableTable, Get-NimbusDeviceVariables, Resolve-NimbusValue, Test-NimbusCondition, Resolve-NimbusStep, `
    ConvertTo-NimbusRegistryTarget, ConvertTo-NimbusRegistryData, ConvertTo-NimbusScriptArguments, Select-NimbusAppxPackages, `
    Start-NimbusPrefetch, Receive-NimbusPrefetch, Start-NimbusDriverPackPrefetch, Test-NimbusIsWinPE, Find-NimbusOfflineStick, Request-NimbusOfflineUse, Test-NimbusOfflineAllowed, Copy-NimbusOfflineWindows, Invoke-NimbusOfflineWindows, Save-NimbusJsonDurable, Read-NimbusJsonDurable, Read-NimbusOutbox, Save-NimbusOutbox, Send-NimbusOutbox, Set-NimbusSetupPower, Restore-NimbusSetupPower, Get-NimbusActivePowerPlan, Save-NimbusResumeRecord, New-NimbusLoaderScript, Install-NimbusRecoveryLoader, Remove-NimbusRecoveryLoader, Get-NimbusAzureBootPlan, Get-NimbusAppCommandLine, Get-NimbusAppProgramName, Get-NimbusAppRestartCodes, Get-NimbusDellUnavailableOptions, Invoke-NimbusDellSettingsRun, Invoke-NimbusDellThirdPartyCa, Invoke-NimbusDellWmiCa, Invoke-NimbusLenovoThirdPartyCa, Test-NimbusVirtualMachine, Get-NimbusSecureBootTrust, Get-NimbusDeviceHealth, Format-NimbusHealthText, Get-NimbusScreenShot, Get-NimbusJpegSize, New-NimbusScreenPost, Send-NimbusScreenShot, Get-NimbusBiosPasswordState, Get-NimbusAzureBootState, Get-NimbusFirmwareReport, Format-NimbusScriptValues, Select-NimbusTimeZone, Set-NimbusDefaultWallpaperImage, Wait-NimbusEngineIT, Get-NimbusPrestageApps, Start-NimbusAppPrestage, Wait-NimbusAppPrestage, Get-NimbusPrestagedApp, Clear-NimbusAppDir, Get-NimbusKeptMB, Start-NimbusAppCommand, Add-NimbusBackgroundApp, Start-NimbusPendingBackgroundApps, Test-NimbusBackgroundApp, Test-NimbusConfigMgrHalfDone, Resolve-NimbusBootLink, New-NimbusFileLoadOption, ConvertFrom-NimbusPartitionInfo, Get-NimbusVolumePartition, ConvertFrom-NimbusLoadOption, Get-NimbusBootOrderWith, Install-NimbusAzureBootEntry, New-NimbusAzureTestScript, Get-NimbusAzureBootTestDecision, Get-NimbusLinkAdapters, Start-NimbusAzureBootTest, Get-NimbusAzureBootTestResult,Assert-NimbusFirstBoot, Assert-NimbusPhase, Expand-NimbusZip, Get-NimbusBiosVendor, New-NimbusLenovoBiosPlan, Invoke-NimbusDriverCatchUp, Select-NimbusLenovoBiosChanges, ConvertFrom-NimbusLenovoBiosLine, Get-NimbusLenovoBiosKey, Resolve-NimbusLenovoBiosValue, Get-NimbusLenovoBiosChoices, New-NimbusDellBiosPlan, Invoke-NimbusBiosAttempts, Get-NimbusLearnedBiosSkips, Invoke-NimbusBiosOneByOne, Invoke-NimbusBiosSettingsCore, Save-NimbusFile, Test-NimbusDownloadAllowed, Select-NimbusDiskPlan, Get-NimbusDiskSpeedRank, New-NimbusOtherDiskScript, Select-NimbusWindowsUpdates, Test-NimbusRestartPending, Invoke-NimbusBackgroundWork, Get-NimbusSampleOffsets, Measure-NimbusSamples, New-NimbusAtaSanitizeTaskFile, Read-NimbusAtaIdentify, Read-NimbusAtaSanitizeStatus, Invoke-NimbusAtaSanitize, Get-NimbusDashboardList, Get-NimbusDashboardSummary, Test-NimbusDashboardAccount, Initialize-NimbusDashboardNative, Get-NimbusLogonErrorText, Test-NimbusDashboardSignIn, Get-NimbusAutoLogonValues, Set-NimbusAutoLogon, Get-NimbusDashboardMachineValues, Set-NimbusDashboardMachine, Get-NimbusDashboardStartCommand, Get-NimbusDashboardVbsText, Get-NimbusDashboardConsoleValues, Set-NimbusDashboardDefaultConsole, Clear-NimbusDefaultConsole, ConvertTo-NimbusUtcTime, Test-NimbusDashboardWindowReport, Get-NimbusDashboardWindowState, Wait-NimbusDashboardWindow, Get-NimbusDashboardLogTail, Repair-NimbusNetwork, Test-NimbusServiceReachable, Wait-NimbusRetry, Save-NimbusFileParallel, New-NimbusDownloadError, Invoke-NimbusPendingEnrollment, Get-NimbusEnrollmentPending, Remove-NimbusEnrollmentPackage, Get-NimbusIntuneSync, ConvertFrom-NimbusDmTime, Start-NimbusIntuneSync, Wait-NimbusIntuneCheckIn, Resolve-NimbusControl, Update-NimbusPersonWait, Test-NimbusViewerErrorLine, Get-NimbusWinlogonWaits, Format-NimbusWinlogonWaits, Save-NimbusSignInEvents,ConvertFrom-NimbusDsreg, Get-NimbusJoinState, `
    Select-NimbusImageIndex, Test-NimbusComputerName, Test-NimbusPreflight, Add-NimbusPreflightStep, New-NimbusDiskpartScript, New-NimbusUnattend, `
    Invoke-NimbusPendingJoin, Get-NimbusFirstSignInMode, Get-NimbusSecureClientUi, Get-NimbusDomainNetbios, Test-NimbusDomainAnswers, Find-NimbusDomainProfile, Set-NimbusLastUser, `
    New-NimbusSetupComplete, Get-NimbusSetupBeaconCommand, New-NimbusSplashShell, New-NimbusSplashShellScript, Get-NimbusSplashShellCommand, Switch-NimbusSplashViewer, Clear-NimbusUnattendSecrets, Wait-NimbusDriverPack, Assert-NimbusWinPE, `
    Get-NimbusDeviceCancelMessage, Test-NimbusDeviceCancel, Disable-NimbusUnfinishedWindows, Stop-NimbusDeviceCancel, `
    Test-NimbusCancelRequested, Assert-NimbusNotCancelled, Wait-NimbusSeconds, Start-NimbusCancelWatch, Stop-NimbusCancelWatch, Update-NimbusBeat, Start-NimbusFreezeWatch, Stop-NimbusFreezeWatch, Invoke-NimbusCancellableCommand, `
    Get-NimbusInfVersion, ConvertFrom-NimbusPnputilOutput, New-NimbusDriverRows, Limit-NimbusRows, Get-NimbusDriverReport, Get-NimbusDriverPackVersion, Get-NimbusProblemDevices, Get-NimbusDriverRuleState, `
    Test-NimbusConfigMgrApp, Get-NimbusAppRunMode, Invoke-NimbusConfigMgrCheckIn, Get-NimbusCcmSetupResult, Invoke-NimbusConfigMgrFollowUp, Get-NimbusAppExitCode, Read-NimbusBackgroundApps, `
    Test-NimbusScriptInBackground, Start-NimbusScriptRun, Complete-NimbusScriptRun, Complete-NimbusBackgroundStep, `
    Get-NimbusDriverRowsMaxChars, Limit-NimbusEventBody, Add-NimbusLearnedInfs, Use-NimbusLearnedInfs, Test-NimbusDriversRestartStep, Get-NimbusRestartStepDecision, `
    Test-NimbusBitLockerScriptStep, Start-NimbusScriptRunToFile, Read-NimbusScriptFiles, Get-NimbusBitLockerProgress, Test-NimbusHandedScriptRunning, `
    Wait-NimbusHandedScripts, Update-NimbusBitLockerWatch
