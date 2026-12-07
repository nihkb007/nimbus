#Requires -Version 5.1
<#
.SYNOPSIS
    Checks the engine on any machine without touching a disk: every destructive step refuses to run
    outside WinPE, and the pure helpers (disk choice, image choice, names, unattend, diskpart,
    hash-checked HTTPS download) behave. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusEngine.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [string] $MockBase = 'https://127.0.0.1:8787',
    # Optional: a Windows ISO to check image selection against real data.
    [string] $WindowsIso
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'engine\NimbusSteps.psm1') -Force
Import-Module (Join-Path $repo 'lab\testloop\NimbusLab.psm1') -Force

$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
}
function Throws([scriptblock] $Block, [string] $Like = '*') {
    try { & $Block | Out-Null; return $false } catch { return ($_.Exception.Message -like $Like) }
}

#region Destructive steps refuse to run here
function Test-GuardFirst([string] $ModuleFile, [string] $Function) {
    # Static check, so a step that lost its guard is never called here (it could wipe this disk).
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($ModuleFile, [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $Function }, $true)
    if (-not $fn) { return $false }
    $first = @($fn.Body.EndBlock.Statements)[0]
    return ($first -and $first.Extent.Text.Trim() -in 'Assert-NimbusWinPE', 'Assert-NimbusPhase $Context')
}
$destructive = 'Invoke-StepPartition', 'Invoke-StepWindowsApply', 'Invoke-StepDrivers', 'Invoke-StepBiosSettings', 'Invoke-StepProvisioningPackage',
               'Invoke-StepUnattend', 'Invoke-StepStageFirstBoot', 'Invoke-StepRestart', 'Invoke-StepRegistry', 'Invoke-StepRunScript', 'Invoke-StepAppxRemove',
               'Invoke-StepOfflineDomainJoin', 'Invoke-StepSecureErase', 'Invoke-StepPowerOff', 'Invoke-StepDashboard'
$moduleFile = Join-Path $repo 'engine\NimbusSteps.psm1'

# Prove the static check catches a removed guard, on a copy with one guard taken out.
$broken = Join-Path $env:TEMP 'NimbusSteps-noguard.psm1'
(Get-Content $moduleFile -Raw) -replace '(function Invoke-StepPartition\(\$Step, \$Context\) \{\s*)Assert-NimbusWinPE', '$1' | Set-Content $broken
Check 'Guard check catches a step with its guard removed' { -not (Test-GuardFirst $broken 'Invoke-StepPartition') }
Remove-Item $broken -Force

$fake = @{ Plan = @{ device = @{ name = 'NIMTEST-X' }; windows = @{}; jobId = 'x' }; Log = {}; Api = { throw 'API must not be called' }
    Event = {}; Target = @{ Windows = 'W:'; System = 'S:'; Recovery = 'R:' }; CurrentSeq = { 0 } }
$step = @{ id = 't'; params = @{} }
Check 'Assert-NimbusWinPE refuses on full Windows' { Throws { Assert-NimbusWinPE } 'Refusing*' }
foreach ($h in $destructive) {
    $guarded = Test-GuardFirst $moduleFile $h
    Check "$h starts with the WinPE guard" ([scriptblock]::Create("`$$guarded"))
    # Only call a step whose first statement is the guard.
    if ($guarded) { Check "$h refuses outside WinPE" ([scriptblock]::Create("Throws { $h `$step `$fake } 'Refusing*'")) }
}
Check 'First-boot steps refuse in the boot phase' {
    (Throws { Invoke-StepLocalAdmin $step $fake } '*first boot only*') -and (Throws { Invoke-StepGate $step $fake } '*first boot only*') -and
        (Throws { Invoke-StepBranding $step $fake } '*first boot only*') -and (Throws { Invoke-StepSignInScreen $step $fake } '*first boot only*')
}
Check 'Apply errors come through unwrapped' { Throws { Invoke-NimbusApply -ImagePath (Join-Path $env:TEMP 'nimbus-missing.wim') -Index 1 -ApplyPath "$env:TEMP\" } 'The system cannot find*' }
#endregion

Check 'First-boot guard refuses on a machine that is not being imaged (no job file)' {
    (-not (Test-Path (Join-Path $env:ProgramData 'Nimbus\job.json'))) -and (Throws { Assert-NimbusFirstBoot @{ FirstBoot = $true } } '*first boot only*')
}
#endregion

#region Task sequence variables and conditions
$planV = [pscustomobject]@{ jobId = 'j1'; jobNumber = 'IMG0001042'; device = @{ name = 'NYC-L1'; serial = 'S1' }; sequence = @{ name = 'Std'; version = 3 }
    windows = @{ imageName = 'Windows 11 Enterprise'; build = '26100'; release = '24H2' }
    variables = [pscustomobject]@{ OSDTimeZone = 'Eastern Standard Time'; Wait = 0; Apps = @('a', 'b'); DeviceName = 'FROM-PLAN' } }
$v = Get-NimbusVariableTable $planV
Check 'Variables: plan values, built-ins added, the plan wins, names ignore case' {
    ($v['osdtimezone'] -eq 'Eastern Standard Time') -and ($v.JobNumber -eq 'IMG0001042') -and ($v.WindowsRelease -eq '24H2') -and ($v.DeviceName -eq 'FROM-PLAN')
}
Check 'Variables: a whole {{Name}} keeps its type; inside text it is filled in; defaults; lists and objects' {
    $r = Resolve-NimbusValue ([pscustomobject]@{ n = '{{Wait}}'; t = 'Job {{JobNumber}} in {{ OSDTimeZone }}'; d = '{{Missing|fallback}}'; e = '{{Missing|}}'
        list = @('{{JobNumber}}', 'x'); nested = @{ apps = '{{Apps}}' } }) $v
    ($r.n -is [int]) -and ($r.n -eq 0) -and ($r.t -eq 'Job IMG0001042 in Eastern Standard Time') -and ($r.d -eq 'fallback') -and ($r.e -eq '') -and
        ($r.list[0] -eq 'IMG0001042') -and (@($r.nested.apps).Count -eq 2)
}
Check 'Variables: a missing one without a default fails clearly' { Throws { Resolve-NimbusValue 'x {{NotSet}}' $v } "*'NotSet' is not set*" }
Check 'Conditions: equals (any case), in, match, exists, lists (all) and any' {
    $c = @{ Vendor = 'Dell'; Model = 'Latitude 7450'; Empty = '' }
    (Test-NimbusCondition @{ var = 'Vendor'; equals = 'dell' } $c) -and (Test-NimbusCondition @{ var = 'Vendor'; in = @('lenovo', 'dell') } $c) -and
    (Test-NimbusCondition @{ var = 'Model'; match = '^Latitude 7\d+' } $c) -and (Test-NimbusCondition @{ var = 'Empty'; exists = $false } $c) -and
    -not (Test-NimbusCondition @{ var = 'Vendor'; in = @('lenovo') } $c) -and -not (Test-NimbusCondition @{ var = 'Nope'; equals = 'x' } $c) -and
    -not (Test-NimbusCondition @(@{ var = 'Vendor'; equals = 'dell' }, @{ var = 'Model'; match = 'Precision' }) $c) -and
    (Test-NimbusCondition @{ any = @(@{ var = 'Vendor'; equals = 'hp' }, @{ var = 'Model'; match = 'Latitude' }) } $c) -and
    (Throws { Test-NimbusCondition @{ var = 'Vendor' } $c } '*needs equals*')
}
Check 'Conditions: a step from JSON (as ServiceNow sends it) resolves its params and wording' {
    $json = '{ "id": "s9", "type": "wait", "name": "Pause in {{OSDTimeZone}}", "title": "Waiting for {{JobNumber}}", "when": { "var": "Vendor", "equals": "dell" }, "params": { "seconds": "{{Wait}}" } }' | ConvertFrom-Json
    $r = Resolve-NimbusStep $json $v
    ($r.params.seconds -eq 0) -and ($r.title -eq 'Waiting for IMG0001042') -and ($r.name -eq 'Pause in Eastern Standard Time') -and ($r.when.var -eq 'Vendor') -and ($json.params.seconds -eq '{{Wait}}')
}
#endregion

#region Registry, scripts, apps (generic steps)
Check 'Registry: offline hives, CurrentControlSet becomes ControlSet001, the default user, online paths' {
    $a = ConvertTo-NimbusRegistryTarget 'HKLM\SOFTWARE\Policies\X' $true 'W:'
    $b = ConvertTo-NimbusRegistryTarget 'HKLM\SYSTEM\CurrentControlSet\Control\Y' $true 'W:'
    $c = ConvertTo-NimbusRegistryTarget 'HKCU\Software\Z' $true 'W:'
    $d = ConvertTo-NimbusRegistryTarget 'HKEY_LOCAL_MACHINE\SOFTWARE\X' $false 'C:'
    $e = ConvertTo-NimbusRegistryTarget 'HKDU\Software\Z' $false 'C:'
    ($a.File -eq 'W:\Windows\System32\config\SOFTWARE') -and ($a.Path -eq 'HKLM:\NimbusOffline_SOFTWARE\Policies\X') -and
    ($b.Path -eq 'HKLM:\NimbusOffline_SYSTEM\ControlSet001\Control\Y') -and ($c.File -eq 'W:\Users\Default\NTUSER.DAT') -and ($c.Path -eq 'HKLM:\NimbusDefaultUser\Software\Z') -and
    ($null -eq $d.File) -and ($d.Path -eq 'HKLM:\SOFTWARE\X') -and ($e.File -eq 'C:\Users\Default\NTUSER.DAT') -and
    (Throws { ConvertTo-NimbusRegistryTarget 'HKLM\SAM\X' $true 'W:' } '*not under*')
}
Check 'Registry: value types' {
    ((ConvertTo-NimbusRegistryData 'DWord' '1') -is [int]) -and ((ConvertTo-NimbusRegistryData 'QWord' 5) -is [long]) -and
    ((ConvertTo-NimbusRegistryData 'Binary' '0A ff 10') -join ',') -eq '10,255,16' -and ((ConvertTo-NimbusRegistryData 'MultiString' @('a', 'b')).Count -eq 2)
}
Check 'Scripts: named arguments quoted, switches, bad names refused' {
    ((ConvertTo-NimbusScriptArguments @{ Marker = 'a "b" c' }) -eq '-Marker "a \"b\" c"') -and ((ConvertTo-NimbusScriptArguments @{ Force = $true }) -eq '-Force') -and
    ((ConvertTo-NimbusScriptArguments '-Raw x') -eq '-Raw x') -and (Throws { ConvertTo-NimbusScriptArguments @{ 'a b' = 1 } } '*not valid*')
}
Check 'Apps: wildcard patterns pick the right provisioned apps' {
    $apps = @([pscustomobject]@{ DisplayName = 'Microsoft.XboxGamingOverlay' }, [pscustomobject]@{ DisplayName = 'Microsoft.WindowsCalculator' }, [pscustomobject]@{ DisplayName = 'Microsoft.BingNews' })
    $r = Select-NimbusAppxPackages $apps @('Microsoft.Xbox*', 'microsoft.bingnews')
    ($r.Count -eq 2) -and ($r.DisplayName -notcontains 'Microsoft.WindowsCalculator')
}
#endregion

Check 'Unzip without Expand-Archive (it does not load in WinPE); a zip-slip entry is refused' {
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zdir = Join-Path $env:TEMP ('nimbus-zip-' + [guid]::NewGuid().ToString('n').Substring(0, 8))
    New-Item -ItemType Directory -Force -Path "$zdir\src\pack" | Out-Null
    Set-Content "$zdir\src\pack\a.inf" 'x'; Set-Content "$zdir\src\pack\a.cat" 'y'
    [IO.Compression.ZipFile]::CreateFromDirectory("$zdir\src", "$zdir\good.zip")
    $how = Expand-NimbusZip "$zdir\good.zip" "$zdir\out"
    $evil = [IO.Compression.ZipFile]::Open("$zdir\evil.zip", 'Create')
    try { $e = $evil.CreateEntry('../escaped.txt'); $w = New-Object IO.StreamWriter($e.Open()); $w.Write('no'); $w.Dispose() } finally { $evil.Dispose() }
    $refused = Throws { Expand-NimbusZip "$zdir\evil.zip" "$zdir\out2" } 'Unsafe path*'
    $ok = ($how -eq 'dotnet') -and (Test-Path "$zdir\out\pack\a.inf") -and (Test-Path "$zdir\out\pack\a.cat") -and $refused -and -not (Test-Path "$zdir\escaped.txt")
    Remove-Item $zdir -Recurse -Force
    $ok
}

#region BIOS command building (runs only on physical Lenovo and Dell, in WinPE)
Check 'BIOS: maker detection' { ((Get-NimbusBiosVendor 'LENOVO') -eq 'lenovo') -and ((Get-NimbusBiosVendor 'Dell Inc.') -eq 'dell') -and ($null -eq (Get-NimbusBiosVendor 'innotek GmbH')) }
Check 'BIOS: Lenovo defaults, settings, save; supervisor password on every call, never shown' {
    $c = New-NimbusLenovoBiosPlan -Settings @{ VirtualizationTechnology = 'Enable'; SecureBoot = 'Enable' } -LoadDefaults $true -Password 'Sv-Pass9'
    ($c.Count -eq 4) -and ($c[0].Method -eq 'LoadDefaultSettings') -and ($c[0].Argument -eq 'Sv-Pass9,ascii,us') -and
        ($c[1].Argument -eq 'SecureBoot,Enable,Sv-Pass9,ascii,us') -and ($c[2].Argument -eq 'VirtualizationTechnology,Enable,Sv-Pass9,ascii,us') -and
        ($c[3].Method -eq 'SaveBiosSettings') -and ($c[3].Argument -eq 'Sv-Pass9,ascii,us') -and -not (($c.Display -join ' ') -match 'Sv-Pass9')
}
Check 'BIOS: Lenovo without a password; commas refused' {
    $c = New-NimbusLenovoBiosPlan -Settings @{ SecureBoot = 'Enable' } -LoadDefaults $false
    ($c.Count -eq 2) -and ($c[0].Argument -eq 'SecureBoot,Enable') -and ($c[1].Argument -eq '') -and
        (Throws { New-NimbusLenovoBiosPlan -Settings @{ BootOrder = 'a,b' } } '*comma*') -and (Throws { New-NimbusLenovoBiosPlan -Password 'x,y' } '*the password*')
}
Check 'BIOS: Lenovo writes only what this model has and what differs (SCCM''s 13 settings on a model missing two); defaults first keeps every setting the model has' {
    $wanted = @{ SecureBoot = 'Enable'; SecurityChip = 'Enable'; IPv6NetworkStack = 'Disable'; FnKeyAsPrimary = 'Enable'; WirelessAutoDisconnection = 'Enable'; ChargeInBatteryMode = 'Enable' }
    $current = @('SecureBoot,Enable;[Optional:Disable,Enable]', 'SecurityChip,Disable', 'ipv6networkstack,Enable;[Optional:Disable,Enable]', 'FnKeyAsPrimary,Enable', '', 'WakeOnLAN,ACOnly')
    $r = Select-NimbusLenovoBiosChanges -Wanted $wanted -Current $current
    $d = Select-NimbusLenovoBiosChanges -Wanted $wanted -Current $current -LoadDefaults $true
    $none = Select-NimbusLenovoBiosChanges -Wanted @{ SecureBoot = 'Enable' } -Current @('SecureBoot,Enable')
    ($r.Change.Count -eq 2) -and $r.Change['SecurityChip'] -eq 'Enable' -and $r.Change['ipv6networkstack'] -eq 'Disable' -and
        (($r.Missing -join ',') -eq 'ChargeInBatteryMode,WirelessAutoDisconnection') -and (($r.Same -join ',') -eq 'FnKeyAsPrimary,SecureBoot') -and
        ($d.Change.Count -eq 4) -and ($d.Same.Count -eq 0) -and ($none.Change.Count -eq 0) -and ($none.Same.Count -eq 1)
}
Check 'Domain controller probe (start screens 0.9.23, HANDOFF (61e): WinPE has no nslookup.exe, so every real job said none): the SRV answer is read in plain .NET (compressed names, the heaviest of the lowest priority first, the addresses the server added); another query''s answer, an error code or a cut packet is no answer; against a DNS server the office suffix that has no record falls back to its parent domain and LDAP answers' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    foreach ($fn in 'global:ConvertFrom-NimbusDnsAnswer', 'global:Resolve-NimbusSrv', 'global:Find-NimbusDomainController') {
        $def = $bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fn }, $true)
        Invoke-Expression ($def.Extent.Text -replace '^function global:', 'function ')
    }
    function Write-NimbusLog { param($m, $l) $script:dcLog = $m }
    # A DNS answer as a server writes it: the question, SRV records (the target's domain compressed to the question's), A records.
    $label = { param([string] $n) $b = New-Object System.Collections.Generic.List[byte]; foreach ($p in $n.Split('.')) { $x = [Text.Encoding]::ASCII.GetBytes($p); $b.Add([byte]$x.Length); $b.AddRange($x) }; , $b.ToArray() }
    $u16 = { param([int] $v) , [byte[]]@([byte]($v -shr 8), [byte]($v -band 0xFF)) }
    $mkAnswer = {
        param([int] $Id, [string] $QName, [int] $RCode, $Srv, $A, [string] $Zone)
        $p = New-Object System.Collections.Generic.List[byte]
        $p.AddRange((& $u16 $Id)); $p.AddRange([byte[]]@(0x81, [byte](0x80 -bor $RCode))); $p.AddRange((& $u16 1)); $p.AddRange((& $u16 @($Srv).Count)); $p.AddRange((& $u16 0)); $p.AddRange((& $u16 @($A).Count))
        $p.AddRange((& $label $QName)); $p.Add(0); $p.AddRange([byte[]]@(0, 33, 0, 1))
        # The zone's offset in the question, for compressed targets ("dc2" + pointer).
        $zoneAt = 12 + ($QName.Length - $Zone.Length)
        foreach ($s in @($Srv)) {
            $rd = New-Object System.Collections.Generic.List[byte]
            $rd.AddRange((& $u16 $s.priority)); $rd.AddRange((& $u16 $s.weight)); $rd.AddRange((& $u16 389))
            $host1 = $s.target.Substring(0, $s.target.Length - $Zone.Length - 1)
            $rd.AddRange((& $label $host1)); $rd.AddRange([byte[]]@([byte](0xC0 -bor ($zoneAt -shr 8)), [byte]($zoneAt -band 0xFF)))
            $p.AddRange([byte[]]@(0xC0, 0x0C, 0, 33, 0, 1, 0, 0, 0x0E, 0x10)); $p.AddRange((& $u16 $rd.Count)); $p.AddRange($rd.ToArray())
        }
        foreach ($a in @($A)) {
            $p.AddRange((& $label $a.name)); $p.Add(0); $p.AddRange([byte[]]@(0, 1, 0, 1, 0, 0, 0x0E, 0x10, 0, 4)); $p.AddRange([byte[]]@($a.ip.Split('.') | ForEach-Object { [byte]$_ }))
        }
        , $p.ToArray()
    }
    $q = '_ldap._tcp.dc._msdcs.corp.example.com'
    $srv = @(@{ priority = 0; weight = 50; target = 'dc1.corp.example.com' }, @{ priority = 0; weight = 100; target = 'dc2.corp.example.com' }, @{ priority = 10; weight = 900; target = 'dc9.corp.example.com' })
    $good = & $mkAnswer 0x1234 $q 0 $srv @(@{ name = 'dc2.corp.example.com'; ip = '10.1.2.3' }, @{ name = 'dc1.corp.example.com'; ip = '10.1.2.4' }) 'corp.example.com'
    $r = ConvertFrom-NimbusDnsAnswer $good 0x1234
    $parsed = $r.ok -and $r.srv.Count -eq 3 -and $r.srv[0].target -eq 'dc2.corp.example.com' -and $r.srv[1].target -eq 'dc1.corp.example.com' -and $r.srv[2].target -eq 'dc9.corp.example.com' -and
        $r.srv[0].port -eq 389 -and @($r.a['dc2.corp.example.com'])[0] -eq '10.1.2.3' -and @($r.a['dc1.corp.example.com'])[0] -eq '10.1.2.4'
    $other = (ConvertFrom-NimbusDnsAnswer $good 0x4321).ok
    $nx = ConvertFrom-NimbusDnsAnswer (& $mkAnswer 0x1234 $q 3 @() @() 'corp.example.com') 0x1234
    $cut = ConvertFrom-NimbusDnsAnswer ([byte[]]$good[0..40]) 0x1234
    # End to end: a DNS server on this machine (NXDOMAIN for the office's own zone, the SRV for its parent) and an LDAP port that answers.
    $udp = New-Object Net.Sockets.UdpClient (New-Object Net.IPEndPoint ([Net.IPAddress]::Loopback, 0)); $dnsPort = $udp.Client.LocalEndPoint.Port
    $ldap = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $ldap.Start(); $ldapPort = $ldap.LocalEndpoint.Port
    $ps = [powershell]::Create()
    # The builders go over as text (a script block belongs to the runspace that made it).
    [void]$ps.AddScript({
        param($udp, $mkText, $labelText, $u16Text)
        $mk = [scriptblock]::Create($mkText); $label = [scriptblock]::Create($labelText); $u16 = [scriptblock]::Create($u16Text)
        $udp.Client.ReceiveTimeout = 8000; $asked = @()
        for ($i = 0; $i -lt 4; $i++) {
            $from = New-Object Net.IPEndPoint ([Net.IPAddress]::Any, 0)
            try { $req = $udp.Receive([ref]$from) } catch { break }
            $id = ([int]$req[0] -shl 8) -bor [int]$req[1]
            $at = 12; $parts = @(); while ($req[$at] -ne 0) { $parts += [Text.Encoding]::ASCII.GetString($req, $at + 1, $req[$at]); $at += 1 + $req[$at] }
            $name = $parts -join '.'; $asked += $name
            $ans = if ($name -eq '_ldap._tcp.dc._msdcs.corp.example.com') {
                & $mk $id $name 0 @(@{ priority = 0; weight = 100; target = 'dc2.corp.example.com' }) @(@{ name = 'dc2.corp.example.com'; ip = '127.0.0.1' }) 'corp.example.com'
            } else { & $mk $id $name 3 @() @() 'x' }
            [void]$udp.Send($ans, $ans.Length, $from)
        }
        $asked
    }).AddArgument($udp).AddArgument($mkAnswer.ToString()).AddArgument($label.ToString()).AddArgument($u16.ToString())
    $h = $ps.BeginInvoke()
    try { $dc = Find-NimbusDomainController 'Office.Corp.Example.com' @('127.0.0.1') -DnsPort $dnsPort -LdapPort $ldapPort }
    finally { $udp.Close(); $ldap.Stop() }
    $asked = @($ps.EndInvoke($h)); $ps.Dispose()
    # No DNS server known: nothing asked, at once.
    $none = Find-NimbusDomainController 'corp.example.com' @() -DnsPort $dnsPort -LdapPort $ldapPort
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $parsed -and -not $other -and -not $nx.ok -and $nx.rcode -eq 3 -and -not $cut.ok -and
        $dc.name -eq 'dc2.corp.example.com' -and $dc.address -eq '127.0.0.1' -and $dc.answered -and $dc.domain -eq 'corp.example.com' -and $dc.ms -lt 3000 -and
        ($asked -join ',') -eq '_ldap._tcp.dc._msdcs.office.corp.example.com,_ldap._tcp.dc._msdcs.corp.example.com' -and
        -not $none.name -and -not $none.answered -and $none.ms -lt 200 -and $script:dcLog -like 'Network evidence: suffix corp.example.com, domain controller none found*' -and
        $src -notmatch 'nslookup\.exe @' -and $src -match '\$network\.dc = Find-NimbusDomainController \$network\.dnsSuffix @\(\$network\.dnsServers\)'
}
Check 'Boot image drivers: a dock adapter that comes up after the first look gets its driver while the network is awaited, once; nothing is re-read while nothing changes (ThinkPad USB-C Dock Gen 2, 2026-11-09)' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    foreach ($fn in 'Add-NimbusWinPEDrivers', 'global:Select-NimbusDriverInfs') {
        $def = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fn }, $true) | Select-Object -First 1
        Invoke-Expression $def.Extent.Text
    }
    $tmp = Join-Path $env:TEMP ('nimdock-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path (Join-Path $tmp 'Drivers\dell\network\rtl') | Out-Null
    Set-Content -Path (Join-Path $tmp 'Drivers\dell\network\rtl\rtump64x64.inf') -Value "[Realtek.NTamd64]`r`n%USB.DeviceDesc% = RTL, USB\VID_17EF&PID_A387&REV_3104"
    Set-Content -Path (Join-Path $tmp 'Drivers\dell\network\rtl\other.inf') -Value '[x]'
    $IsWinPE = $true; $ImageRoot = $tmp
    $script:NimbusDriversTried = $null; $script:NimbusDriverInfs = $null; $script:NimbusDriversSeen = $null
    $script:loaded = @(); $script:devs = @([pscustomobject]@{ Name = 'SM Bus Controller'; HardwareID = @('PCI\VEN_8086&DEV_7A23'); CompatibleID = @(); PNPDeviceID = 'PCI\SMBUS'; ConfigManagerErrorCode = 28 })
    function Get-CimInstance { param($ClassName, $Filter, $ErrorAction) $script:devs }
    function drvload.exe { $script:loaded += [string]$args[0]; 'DrvLoad: Successfully loaded' }
    function Write-NimbusLog { }
    function Add-NimbusSplashLine { }
    try {
        $first = Add-NimbusWinPEDrivers                      # at start: the dock is not there yet
        $quiet1 = Add-NimbusWinPEDrivers -Quiet              # nothing new: no driver file is read
        $script:NimbusDriverInfs = @('X:\does-not-exist.inf') # would throw if read again while nothing changed
        $quiet2 = Add-NimbusWinPEDrivers -Quiet
        $script:NimbusDriverInfs = $null
        $script:devs += [pscustomobject]@{ Name = 'USB 10/100/1G/2.5G LAN'; HardwareID = @('USB\VID_17EF&PID_A387&REV_3104', 'USB\VID_17EF&PID_A387'); CompatibleID = @(); PNPDeviceID = 'USB\VID_17EF&PID_A387\1'; ConfigManagerErrorCode = 28 }
        $late = Add-NimbusWinPEDrivers -Quiet                # the dock's adapter came up: its driver now
        $script:NimbusDriversSeen = 'changed'                 # even when the devices look new again, a file is loaded once
        $again = Add-NimbusWinPEDrivers -Quiet
    }
    finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    $waits = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    ($first -eq 0) -and ($quiet1 -eq 0) -and ($quiet2 -eq 0) -and ($late -eq 1) -and ($again -eq 0) -and
        ($script:loaded.Count -eq 1) -and ($script:loaded[0] -like '*rtump64x64.inf') -and
        ([regex]::Match($waits, '(?s)function Wait-Network.{0,1500}').Value -match 'Add-NimbusWinPEDrivers -Quiet')
}
Check 'Drivers: devices that come up later get theirs in rounds at the drivers step and again at the ready check from the kept pack (IMG0001269: no audio on a Dell Pro 5 16)' {
    $steps = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $empty = Join-Path $env:TEMP ('nimcu-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $empty | Out-Null
    try { $r = Invoke-NimbusDriverCatchUp -Expanded $empty -Batch (Join-Path $empty 'b') } finally { Remove-Item $empty -Recurse -Force }
    $gate = [regex]::Match($steps, '(?s)function Invoke-StepGate.{0,1500}').Value
    $drv = [regex]::Match($steps, '(?s)# The pack went into Windows in WinPE.{0,900}').Value
    ($r.installed -eq 0) -and ($r.rounds -eq 0) -and ($gate -match 'Invoke-NimbusDriverCatchUp') -and ($gate -match "Remove-Item -LiteralPath \`$drivers") -and
        ($drv -match 'Invoke-NimbusDriverCatchUp') -and ($drv -notmatch 'Remove-Item \$staged -Recurse')
}
Check 'BIOS: a ThinkCentre gets the ThinkPad list in its own spelling (IMG0001275: SecureBoot,Enable refused as Invalid Parameter while already Enabled)' {
    $wanted = [ordered]@{ SecureBoot = 'Enable'; SecurityChip = 'Enable'; WakeOnLAN = 'Disable'; FnKeyAsPrimary = 'Enable'; ThunderboltSecurityLevel = 'NoSecurity'; IPv6NetworkStack = 'Disable'; BootMode = 'Fast' }
    $wanted = @{} + $wanted
    $current = @('Secure Boot,Enabled;[Optional:Disabled,Enabled]', 'SecurityChip,Disabled', 'WakeOnLAN,Enabled;[Optional:Disabled,Enabled,Automatic]', 'ThunderboltSecurityLevel,UserAuthorization;[Optional:NoSecurity,UserAuthorization,SecureConnect]',
        'IPv6NetworkStack,Enabled;[Optional:Disabled,Enabled][Status:ShowOnly]', 'BootMode,Quick;[Optional:Quick,Diagnostics]')
    # SecurityChip lists no values on its line: Lenovo_GetBiosSelections answers for it.
    $choices = { param($n) if ($n -eq 'SecurityChip') { @('Disabled', 'Enabled') } }
    $r = Select-NimbusLenovoBiosChanges -Wanted $wanted -Current $current -GetChoices $choices
    # Without a list and with a value spelled the model's way already, it is the same; a broken GetChoices changes nothing.
    $bare = Select-NimbusLenovoBiosChanges -Wanted @{ SecureBoot = 'Enable' } -Current @('SecureBoot,Enabled') -GetChoices { throw 'no WMI' }
    $old = Select-NimbusLenovoBiosChanges -Wanted @{ SecurityChip = 'Enable' } -Current @('SecurityChip,Disable')
    (($r.Same -join ',') -eq 'SecureBoot') -and $r.Change['SecurityChip'] -eq 'Enabled' -and $r.Change['WakeOnLAN'] -eq 'Disabled' -and
        $r.Change['ThunderboltSecurityLevel'] -eq 'NoSecurity' -and -not $r.Change.ContainsKey('Secure Boot') -and
        (($r.Missing -join ',') -eq 'FnKeyAsPrimary') -and (($r.ReadOnly -join ',') -eq 'IPv6NetworkStack') -and
        (($r.NotOffered -join ',') -eq 'BootMode (wanted Fast; this model offers Quick, Diagnostics)') -and $r.Change.Count -eq 3 -and
        ($bare.Change.Count -eq 0) -and (($bare.Same -join ',') -eq 'SecureBoot') -and $old.Change['SecurityChip'] -eq 'Enable' -and
        ((Resolve-NimbusLenovoBiosValue -Wanted 'Enabled' -Options @('Disable', 'Enable')) -eq 'Enable') -and
        ($null -eq (Resolve-NimbusLenovoBiosValue -Wanted 'Enable' -Options @('On', 'Off')))
}
Check 'Engine version: engine.json and the version the engine reports are the same (0.13.77 shipped calling itself 0.13.76)' {
    $json = ([IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json).version
    $line = Select-String -Path (Join-Path $repo 'engine\Invoke-NimbusEngine.ps1') -Pattern "^\`$EngineVersion = '([\d.]+)'" | Select-Object -First 1
    $line -and $line.Matches[0].Groups[1].Value -eq $json
}
Check 'Azure Boot entry: an active UEFI load option, the description in UTF-16, then HD (partition, GPT, start, size, GUID), the file, the end node; read back the same; a bad path refused' {
    $g = [guid]'0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9'
    $b = New-NimbusFileLoadOption -Description 'Nimbus Azure Boot' -PartitionNumber 1 -StartLba 2048 -SizeLba 532480 -PartitionGuid $g -Path '\EFI\Nimbus\shimx64.efi'
    $o = ConvertFrom-NimbusLoadOption $b
    $at = 6 + ('Nimbus Azure Boot'.Length + 1) * 2
    $pathLen = [BitConverter]::ToUInt16($b, 4)
    $file = $at + 42
    ([BitConverter]::ToUInt32($b, 0) -eq 1) -and ($b.Length -eq $at + $pathLen) -and ($b[$at] -eq 4) -and ($b[$at + 1] -eq 1) -and ([BitConverter]::ToUInt16($b, $at + 2) -eq 42) -and
        ([BitConverter]::ToUInt32($b, $at + 4) -eq 1) -and ([BitConverter]::ToUInt64($b, $at + 8) -eq 2048) -and ([BitConverter]::ToUInt64($b, $at + 16) -eq 532480) -and
        ((New-Object Guid (,[byte[]]$b[($at + 24)..($at + 39)])) -eq $g) -and ($b[$at + 40] -eq 2) -and ($b[$at + 41] -eq 2) -and
        ($b[$file] -eq 4) -and ($b[$file + 1] -eq 4) -and (($b[($b.Length - 4)..($b.Length - 1)] -join ',') -eq '127,255,4,0') -and
        $o.Description -eq 'Nimbus Azure Boot' -and $o.Path -eq '\EFI\Nimbus\shimx64.efi' -and $o.Active -and
        (Throws { New-NimbusFileLoadOption -Description 'x' -PartitionNumber 1 -StartLba 1 -SizeLba 1 -PartitionGuid $g -Path 'EFI/x.efi' } '*full path*')
}
Check 'App proof: a service must be running; a missing one is reported at once with no wait, and waiting ends at the limit' {
    $up = Test-NimbusAppCheck ([pscustomobject]@{ service = 'Winmgmt' })
    $no = Test-NimbusAppCheck ([pscustomobject]@{ service = 'NimbusNoSuchService' })
    $t = [Diagnostics.Stopwatch]::StartNew(); $late = Test-NimbusAppCheck ([pscustomobject]@{ service = 'NimbusNoSuchService'; waitMinutes = 0 }); $t.Stop()
    $up.ok -and -not $no.ok -and $no.detail -like '*not installed*' -and -not $late.ok -and $t.Elapsed.TotalSeconds -lt 5
}
Check 'BIOS: a Dell with no password gets its first one on its own, never shown' {
    $r = New-NimbusDellBiosPlan -Password 'Dl-New1' -PasswordState none
    ($r.Count -eq 1) -and (($r[0].Args -join ' ') -eq '--SetupPwd=Dl-New1') -and ($r[0].Display -notmatch 'Dl-New1')
}
Check 'Dell BIOS: a setting the model does not have (cctk 42, "The option X is not available") is left out, the rest are set and it is reported; any other failure still stops with cctk''s words and no password' {
    $d = Join-Path $env:TEMP ('cctk-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        $cmd = "@echo off`r`necho %*>>`"%~dp0calls.txt`"`r`necho %* | findstr /i /c:`"--TpmActivation`" >nul && (echo The option 'TpmActivation' is not available or cannot be configured through this tool.& exit /b 42)`r`necho %* | findstr /i /c:`"--Wrong`" >nul && (echo Setup password is incorrect.& exit /b 58)`r`nexit /b 0`r`n"
        [IO.File]::WriteAllText("$d\cctk.cmd", $cmd)
        $settings = @{ SecureBoot = 'Enabled'; TpmActivation = 'Enabled'; Virtualization = 'Enabled' }
        $run = @(New-NimbusDellBiosPlan -Settings $settings -Password 'secret1' -CurrentPassword 'secret1' -PasswordState current) | Where-Object { $_.Names } | Select-Object -First 1
        $miss = New-Object 'System.Collections.Generic.List[string]'
        $shown = Invoke-NimbusDellSettingsRun -Cctk "$d\cctk.cmd" -Run $run -Settings $settings -Unavailable $miss -Secrets @('secret1')
        $calls = @(Get-Content "$d\calls.txt")
        $ok1 = $miss.Count -eq 1 -and $miss[0] -eq 'TpmActivation' -and $calls.Count -eq 2 -and $calls[0] -match 'TpmActivation' -and $calls[1] -notmatch 'TpmActivation' -and
            $calls[1] -match '--SecureBoot=Enabled' -and $calls[1] -match '--Virtualization=Enabled' -and $calls[1] -match '--ValSetupPwd=secret1' -and
            $shown -notmatch 'secret1' -and $shown -match 'ValSetupPwd=\*\*\*' -and $shown -notmatch 'TpmActivation'
        $s2 = @{ Wrong = '1' }
        $run2 = @(New-NimbusDellBiosPlan -Settings $s2 -Password 'secret1' -CurrentPassword 'secret1' -PasswordState current) | Where-Object { $_.Names } | Select-Object -First 1
        $err = $null; try { Invoke-NimbusDellSettingsRun -Cctk "$d\cctk.cmd" -Run $run2 -Settings $s2 -Unavailable $miss -Secrets @('secret1') | Out-Null } catch { $err = $_.Exception.Message }
        $only = @{ TpmActivation = 'Enabled' }
        $run3 = @(New-NimbusDellBiosPlan -Settings $only) | Where-Object { $_.Names } | Select-Object -First 1
        $none = Invoke-NimbusDellSettingsRun -Cctk "$d\cctk.cmd" -Run $run3 -Settings $only -Unavailable $miss
        $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
        $step = [regex]::Match($src, '(?s)function Invoke-NimbusBiosSettingsCore.*?\n}').Value
        $ok1 -and $err -like 'Dell BIOS cctk --Wrong=1 --ValSetupPwd=`*`*`* failed (58): *incorrect*' -and $err -notmatch 'secret1' -and $null -eq $none -and $miss.Count -eq 1 -and
            @(Get-NimbusDellUnavailableOptions @("The option 'tpmactivation' is not available") @('TpmActivation')).Count -eq 1 -and
            @(Get-NimbusDellUnavailableOptions @('Setup password is incorrect.') @('TpmActivation')).Count -eq 0 -and
            $step -match 'if \(\$run\.Names\) \{\s*\$shown = Invoke-NimbusDellSettingsRun' -and $step -match 'notOnModel = \$missing'
    } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Dell BIOS: Dell Command | Configure 5.2''s usage error (exit 150, IMG0001365) drops the settings missing from the options it lists, and read-only ones, and sets the rest; the CA names it does not know are not on this model, without a password try' {
    $d = Join-Path $env:TEMP ('cctk150-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        # The machine's options as Dell Command | Configure 5.2.2 lists them: three to a line, "*" after a read-only one.
        $have = @('ABIProvState*', 'PxeBootPriority', 'AdminSetupLockout', 'SecureBoot', 'AllowBiosDowngrade', 'HddInfo*', 'SafeAuthEnforce', 'ThunderboltBoot',
            'TpmClear*', 'TpmPpiClearOverride', 'TpmSecurity', 'UefiBootPathSecurity', 'UsbPowerShare', 'Virtualization', 'VtForDirectIo', 'MSUefiCA',
            'LegacyMSUefiCA', 'WakeOnLan', 'FnLock', 'PrimaryBattChargeCfg', 'WirelessLan', 'FnLockMode', 'PropOwnTag', 'WlanAutoSense')
        $rows = for ($i = 0; $i -lt $have.Count; $i += 3) { 'echo     ' + (($have[$i..([Math]::Min($i + 2, $have.Count - 1))] | ForEach-Object { ('--' + $_).PadRight(32) }) -join '') }
        $usage = @(':usage', 'echo Usage error.', 'echo Invalid option --TpmActivation', 'echo Dell Command Configure Version 5.2.2 292 (Windows - Mar 20 2026, 06:40:12)',
            'echo Usage: cctk --option[=argument]', 'echo Example: cctk -H --Asset', 'echo Note: Commands with * Symbol are Read-Only BIOS Features.') + @($rows) + @('exit /b 150')
        $cmd = "@echo off`r`necho %*>>`"%~dp0calls.txt`"`r`n" +
            "echo %* | findstr /i /c:`"--TpmActivation`" /c:`"--AdapterWarnings`" /c:`"--TpmClear=`" /c:`"--MicrosoftUefiCa`" >nul && goto usage`r`n" +
            "echo %* | findstr /i /c:`"--Typo=`" >nul && goto usage`r`nexit /b 0`r`n" + ($usage -join "`r`n") + "`r`n"
        [IO.File]::WriteAllText("$d\cctk.cmd", $cmd)
        $settings = @{ AdapterWarnings = 'Disabled'; SecureBoot = 'Enabled'; TpmActivation = 'Enabled'; TpmClear = 'Enabled'; Virtualization = 'Enabled' }
        $run = @(New-NimbusDellBiosPlan -Settings $settings -Password 'secret1' -CurrentPassword 'secret1' -PasswordState current) | Where-Object { $_.Names } | Select-Object -First 1
        $miss = New-Object 'System.Collections.Generic.List[string]'
        $logs = New-Object System.Collections.Generic.List[string]
        $shown = Invoke-NimbusDellSettingsRun -Cctk "$d\cctk.cmd" -Run $run -Settings $settings -Unavailable $miss -Secrets @('secret1') -Log { param($m) $logs.Add($m) }
        $calls = @(Get-Content "$d\calls.txt")
        $ok1 = (@($miss | Sort-Object) -join ',') -eq 'AdapterWarnings,TpmActivation,TpmClear' -and $calls.Count -eq 2 -and
            $calls[1] -eq '--SecureBoot=Enabled --Virtualization=Enabled --ValSetupPwd=secret1' -and $shown -eq 'cctk --SecureBoot=Enabled --Virtualization=Enabled --ValSetupPwd=***' -and
            @($logs | Where-Object { $_ -like '*has no AdapterWarnings, TpmActivation, TpmClear (cctk 150, usage error*' }).Count -eq 1
        # A usage error that names nothing missing (every name is listed, a value written wrong) still stops, in words, without the list.
        $s2 = @{ SecureBoot = 'Enabled'; Typo = 'x' }
        $usage2 = $cmd.Replace("--WlanAutoSense", "--WlanAutoSense --Typo")
        [IO.File]::WriteAllText("$d\cctk2.cmd", $usage2)
        $run2 = @(New-NimbusDellBiosPlan -Settings $s2) | Where-Object { $_.Names } | Select-Object -First 1
        $err = $null; try { Invoke-NimbusDellSettingsRun -Cctk "$d\cctk2.cmd" -Run $run2 -Settings $s2 -Unavailable $miss | Out-Null } catch { $err = $_.Exception.Message }
        # Too short to be the list, or no usage error: nothing is taken as missing.
        $short = @(Get-NimbusDellUnavailableOptions @('Usage error.', 'Usage: cctk --option[=argument]', '--SecureBoot --FnLock') @('TpmActivation')).Count
        $plain = @(Get-NimbusDellUnavailableOptions @('There was an error setting the option.') @('TpmActivation')).Count
        # The UEFI CA: a name this Dell Command | Configure does not know (150) is not on this model, asked once, with no password try.
        Remove-Item "$d\calls.txt"
        $asked = @{ n = 0 }; $ca = New-Object System.Collections.Generic.List[string]
        $r = Invoke-NimbusDellThirdPartyCa -Cctk "$d\cctk.cmd" -GetPassword { $asked.n++; 'secret1' } -Log { param($m) $ca.Add($m) } -Wmi { @{ Set = @(); Failed = @() } }
        $caCalls = @(Get-Content "$d\calls.txt")
        # Exit 150 alone (no list to read) is still a name it does not know: no password try either.
        [IO.File]::WriteAllText("$d\short.cmd", "@echo off`r`necho %*>>`"%~dp0short.txt`"`r`necho %* | findstr /i /c:`"--MicrosoftUefiCa`" >nul && (echo Usage error.& exit /b 150)`r`nexit /b 0`r`n")
        $r3 = Invoke-NimbusDellThirdPartyCa -Cctk "$d\short.cmd" -GetPassword { $asked.n++; 'secret1' } -Wmi { @{ Set = @(); Failed = @() } }
        $ok1 -and (@($r3.Missing) -join ',') -eq 'MicrosoftUefiCa' -and @(Get-Content "$d\short.txt").Count -eq 3 -and $err -like 'Dell BIOS cctk --SecureBoot=Enabled --Typo=x failed (150): Usage error: this Dell Command | Configure does not take*' -and $err -notmatch 'WlanAutoSense' -and
            $short -eq 0 -and $plain -eq 0 -and
            (@($r.Set) -join ',') -eq 'MSUefiCA (cctk),LegacyMSUefiCA (cctk)' -and (@($r.Missing) -join ',') -eq 'MicrosoftUefiCa' -and @($r.Failed).Count -eq 0 -and
            ($caCalls -join '|') -eq '--MSUefiCA=Enabled|--LegacyMSUefiCA=Enabled|--MicrosoftUefiCa=Enabled' -and $asked.n -eq 0 -and
            @($ca | Where-Object { $_ -like '*has no --MicrosoftUefiCa; the options it lists:*--SecureBoot*' }).Count -eq 1
    } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Background app: the program a command runs is what the ready watch waits on (ccmsetup, not the package''s install.cmd)' {
    (Get-NimbusAppProgramName 'ccmsetup.exe /noservice /source:"%CD%" /mp:x') -eq 'ccmsetup' -and (Get-NimbusAppProgramName '"C:\Program Files\App\setup.exe" /s') -eq 'setup' -and
        (Get-NimbusAppProgramName 'install.cmd') -eq 'install'
}
Check 'Logs: a BitLocker recovery password is masked in script output, in every uploaded log and in the ready watch log; the company BitLocker script never writes warnings' {
    $key = '123456-234567-345678-456789-567890-678901-789012-890123'
    $masked = Protect-NimbusLogText "1. Save this numerical recovery password:`r`n$key`r`nother 12345-1234"
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    # The script's end (output, masking, exit code) is one function for the foreground and the background run.
    $run = [regex]::Match($src, '(?s)function Complete-NimbusScriptRun.*?\n}').Value + [regex]::Match($src, '(?s)function Invoke-StepRunScript.*?\n}').Value
    $up = [regex]::Match($src, '(?s)function Invoke-StepLogUpload.*?\n}').Value
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $bl = [IO.File]::ReadAllText((Join-Path $repo 'packages\bitlocker\Enable-CompanyBitLocker.ps1'))
    $cmdlets = @([regex]::Matches($bl, '(?m)^\s*(?:if \(.*?\) \{ |else \{ |foreach \(.*?\) \{ )?((?:Enable|Add|Remove|Suspend|Resume|Backup|BackupToAAD)-BitLocker\w*)[^\r\n]*') | ForEach-Object { $_.Value })
    $masked -notmatch [regex]::Escape($key) -and $masked -match '\[BitLocker recovery key\]' -and $masked -match 'other 12345-1234' -and
        $run -match '\$lines = @\(\(Protect-NimbusLogText \(\$Run\.Stdout\.Result' -and $run -match 'return \(Complete-NimbusScriptRun \$run \$Context\)' -and $up -match 'Protect-NimbusLogText \(\[IO\.File\]::ReadAllText\(\$copy\)\)' -and
        $rw -match "(?m)^\s*\[IO\.File\]::WriteAllText\(\`$copy, \(Protect-NimbusLogText" -and
        $bl -match "\`$WarningPreference = 'SilentlyContinue'" -and $cmdlets.Count -ge 8 -and @($cmdlets | Where-Object { $_ -notmatch '@quiet 3>\$null 6>\$null' }).Count -eq 0 -and
        $bl.IndexOf('Add-BitLockerKeyProtector -MountPoint $drive -RecoveryPasswordProtector') -lt $bl.IndexOf('Enable-BitLocker -MountPoint')
}
Check 'Secure Boot trust: the Azure Boot loader runs only where the db holds Microsoft''s third-party CA (2011), or Secure Boot is off; an unreadable db is unknown' {
    $enc = [Text.Encoding]::ASCII
    $with = $enc.GetBytes('xx0..Microsoft Windows Production PCA 2011..Microsoft Corporation UEFI CA 2011..Windows UEFI CA 2023..')
    $without = $enc.GetBytes('xx0..Microsoft Windows Production PCA 2011..Windows UEFI CA 2023..Microsoft Option ROM UEFI CA 2023..')
    $a = Get-NimbusSecureBootTrust -Db $with -SecureBoot $true
    $b = Get-NimbusSecureBootTrust -Db $without -SecureBoot $true
    $c = Get-NimbusSecureBootTrust -Db $without -SecureBoot $false
    $d = Get-NimbusSecureBootTrust -Db $null -SecureBoot $true
    $a.known -and $a.loaderTrusted -and $a.thirdParty2011 -and $a.windows2011 -and $a.windows2023 -and -not $a.thirdParty2023 -and
        $b.known -and -not $b.loaderTrusted -and -not $b.thirdParty2011 -and -not $b.thirdParty2023 -and $b.windows2023 -and
        $c.loaderTrusted -and -not $d.known -and $d.why -like '*no Secure Boot db*'
}
Check 'Dell BIOS: the Microsoft third-party UEFI CA (Azure Boot) is tried first, without then with the BIOS password, then through Dell''s BIOS WMI; refusals are reported with the BIOS''s value and Dell''s help, never fatal, never show the password' {
    $d = Join-Path $env:TEMP ('cctkca-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        $cmd = "@echo off`r`necho %*>>`"%~dp0calls.txt`"`r`n" +
            "echo %* | findstr /i /c:`"-H `" >nul && (echo MSUefiCA: Enabled, Disabled, Hybrid& exit /b 0)`r`n" +
            "echo %* | findstr /i /c:`"--MSUefiCA=Enabled --ValSetupPwd`" >nul && (echo There was an error setting the option 'MSUefiCA' with --ValSetupPwd=secret1.& exit /b 43)`r`n" +
            "echo %* | findstr /i /c:`"--MSUefiCA=`" >nul && (echo Setup password is required.& exit /b 58)`r`n" +
            "echo %* | findstr /i /c:`"--LegacyMSUefiCA=`" >nul && (echo The option 'LegacyMSUefiCA' is not available or cannot be configured through this tool.& exit /b 42)`r`n" +
            "echo %* | findstr /i /c:`"--MicrosoftUefiCa=`" >nul && (echo --FnLock   --SecureBoot   --MSUefiCA& exit /b 65)`r`n" +
            "echo %* | findstr /i /c:`"--MSUefiCA`" >nul && (echo MSUefiCA=Disabled& exit /b 0)`r`nexit /b 0`r`n"
        [IO.File]::WriteAllText("$d\cctk.cmd", $cmd)
        $logs = New-Object System.Collections.Generic.List[string]
        $seen = @{ asked = 0; wmiPw = $null }
        $r = Invoke-NimbusDellThirdPartyCa -Cctk "$d\cctk.cmd" -GetPassword { $seen.asked++; 'secret1' } -Log { param($m) $logs.Add($m) } `
            -Wmi { param($pw) $seen.wmiPw = $pw; @{ Set = @('MSUefiCA (Dell BIOS WMI)'); Failed = @() } }
        $calls = @(Get-Content "$d\calls.txt")
        # Fast path: cctk takes every name without a password; no password is asked, WMI is not tried.
        [IO.File]::WriteAllText("$d\ok.cmd", "@echo off`r`necho %*>>`"%~dp0okcalls.txt`"`r`nexit /b 0`r`n")
        $fast = @{ asked = 0; wmi = 0 }
        $r2 = Invoke-NimbusDellThirdPartyCa -Cctk "$d\ok.cmd" -GetPassword { $fast.asked++; 'secret1' } -Wmi { $fast.wmi++; @{ Set = @(); Failed = @() } }
        $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
        $step = [regex]::Match($src, '(?s)function Invoke-NimbusBiosSettingsCore.*?\n}').Value
        $runDell = [regex]::Match($step, '(?s)\$runDell = \{.*?\n        \}').Value
        @($r.Set) -join ',' -eq 'MSUefiCA (Dell BIOS WMI)' -and @($r.Missing) -join ',' -eq 'LegacyMSUefiCA,MicrosoftUefiCa' -and @($r.Failed).Count -eq 1 -and
            $r.Failed[0] -like "MSUefiCA (43: There was an error setting the option 'MSUefiCA' with --ValSetupPwd=``*``*``*.; now: MSUefiCA=Disabled)" -and
            ($calls -join '|') -eq '--MSUefiCA=Enabled|--MSUefiCA=Enabled --ValSetupPwd=secret1|--MSUefiCA|-H --MSUefiCA|--LegacyMSUefiCA=Enabled|--MicrosoftUefiCa=Enabled' -and
            $seen.asked -eq 1 -and $seen.wmiPw -eq 'secret1' -and -not (@($logs) -match 'secret1') -and $r.Failed[0] -notmatch 'secret1' -and
            @($logs | Where-Object { $_ -like '*has no --MicrosoftUefiCa; the options it lists: --FnLock --SecureBoot --MSUefiCA' }).Count -eq 1 -and
            @($logs | Where-Object { $_ -like "*--MSUefiCA=Enabled --ValSetupPwd=``*``*``* refused (43)*the BIOS now: MSUefiCA=Disabled; Dell's help: MSUefiCA: Enabled, Disabled, Hybrid" }).Count -eq 1 -and
            @($r2.Set) -join ',' -eq 'MSUefiCA (cctk),LegacyMSUefiCA (cctk),MicrosoftUefiCa (cctk)' -and $fast.asked -eq 0 -and $fast.wmi -eq 0 -and @(Get-Content "$d\okcalls.txt").Count -eq 3 -and
            $runDell -and $runDell -notmatch 'ThirdPartyCa' -and
            $step -match '(?s)if \(\$caWanted\) \{.*?\$caState\.Result = Invoke-NimbusDellThirdPartyCa -Cctk \$cctk\.FullName -GetPassword \$caPw.*?\}\s*if \(\$p\.passwordState -or \$p\.currentPasswordSecret\)' -and
            $step -match '\$caWanted = \[bool\]\(\$trust\.known -and \$trust\.secureBoot -and -not \$trust\.loaderTrusted\)' -and $step -match "NimbusAllowThirdPartyCA'\] -match '\^\(false\|0\|no\)\$'" -and
            $step -match 'thirdPartyCa = \$caData' -and $step -match 'Azure Boot will not start on this device' -and $step -match 'Microsoft UEFI CA Enabled: ' -and
            $src -match 'secureBootTrust = \$\(if \(\$azureBoot\.wanted -and \$Context\.SecureBootTrust\)'
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Dell BIOS WMI: the Microsoft UEFI CA attribute is read (value, choices), set to Enabled with the password, reported; refused, missing or already Enabled is said plainly' {
    $attrs = @([pscustomobject]@{ AttributeName = 'MSUefiCA'; CurrentValue = 'Disabled'; PossibleValue = @('Enabled', 'Disabled', 'Hybrid') },
        [pscustomobject]@{ AttributeName = 'SecureBoot'; CurrentValue = 'Enabled'; PossibleValue = @('Enabled', 'Disabled') })
    $logs = New-Object System.Collections.Generic.List[string]
    $seen = @{ n = $null; p = $null; calls = 0 }
    $w1 = Invoke-NimbusDellWmiCa -Password 'secret1' -Attributes $attrs -Invoke { param($n, $p) $seen.n = $n; $seen.p = $p; $seen.calls++; 0 } -Log { param($m) $logs.Add($m) }
    $w2 = Invoke-NimbusDellWmiCa -Password 'secret1' -Attributes $attrs -Invoke { 3 }
    $w3 = Invoke-NimbusDellWmiCa -Attributes @($attrs[1]) -Invoke { 0 } -Log { param($m) $logs.Add($m) }
    $on = @([pscustomobject]@{ AttributeName = 'MSUefiCA'; CurrentValue = 'Enabled'; PossibleValue = @('Enabled', 'Disabled', 'Hybrid') })
    $w4 = Invoke-NimbusDellWmiCa -Attributes $on -Invoke { $seen.calls++; 0 }
    @($w1.Set) -join ',' -eq 'MSUefiCA (Dell BIOS WMI)' -and $seen.n -eq 'MSUefiCA' -and $seen.p -eq 'secret1' -and
        @($logs | Where-Object { $_ -eq 'Dell BIOS WMI: MSUefiCA is Disabled; it takes Enabled, Disabled, Hybrid' }).Count -eq 1 -and -not (@($logs) -match 'secret1') -and
        @($w2.Failed) -join ',' -eq 'MSUefiCA (WMI 3: access denied)' -and @($w2.Set).Count -eq 0 -and
        @($w3.Failed) -join ',' -eq 'Dell BIOS WMI has no Microsoft UEFI CA setting' -and @($logs | Where-Object { $_ -like '*Secure Boot and boot settings: SecureBoot=Enabled' }).Count -eq 1 -and
        @($w4.Set) -join ',' -eq 'MSUefiCA (already Enabled)' -and $seen.calls -eq 1
}
Check 'Ready check: Azure Boot is ready only when Secure Boot trusts the loader, the entry is in the boot order and the loader files match; the BIOS password is what the BIOS says; never holds Ready; a lab VM writes no entry so no Azure Boot line' {
    $ok = [ordered]@{ known = $true; secureBoot = $true; loaderTrusted = $true; why = '' }
    $no = [ordered]@{ known = $true; secureBoot = $true; loaderTrusted = $false; why = '' }
    $good = [ordered]@{ entry = 'Boot0002'; position = 2; path = '\EFI\Nimbus\shimx64.efi'; inBootOrder = $true; filesOk = $true; why = @() }
    $changed = [ordered]@{ entry = 'Boot0002'; position = 2; path = '\EFI\Nimbus\shimx64.efi'; inBootOrder = $true; filesOk = $false; why = @('loader files: shimx64.efi changed') }
    $none = [ordered]@{ entry = $null; position = $null; path = $null; inBootOrder = $false; filesOk = $true; why = @('no Nimbus Azure Boot entry in the firmware') }
    $r1 = Get-NimbusFirmwareReport -Variables @{} -Trust $ok -Entry $good -Vendor 'dell' -PasswordSet $true
    $r2 = Get-NimbusFirmwareReport -Variables @{} -Trust $no -Entry $good -Vendor 'dell' -PasswordSet $false
    $r3 = Get-NimbusFirmwareReport -Variables @{ LabVirtual = 'true' } -Trust $no -Entry $good -Vendor '' -PasswordSet $null
    $r4 = Get-NimbusFirmwareReport -Variables @{} -Trust $ok -Entry $good -Vendor 'lenovo' -PasswordSet $null
    $r5 = Get-NimbusFirmwareReport -Variables @{} -Trust $ok -Entry $changed -Vendor '' -PasswordSet $null
    $r6 = Get-NimbusFirmwareReport -Variables @{} -Trust $ok -Entry $none -Vendor '' -PasswordSet $null
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $r1.Text -eq '; Azure Boot ready: Secure Boot trusts its loader, Boot0002 is number 2 in the boot order, the loader files match; BIOS password set (the BIOS says so)' -and
        $r1.Data.azureBoot -eq 'ready' -and $r1.Data.azureBootEntry -eq 'Boot0002' -and $r1.Data.azureBootPosition -eq 2 -and $r1.Data.biosAdminSet -eq $true -and -not $r1.Data.Contains('azureBootWhy') -and
        $r2.Text -eq '; Azure Boot cannot start on this device: Secure Boot does not trust the Microsoft third-party UEFI CA; no BIOS password (the BIOS says none is set)' -and $r2.Data.azureBoot -eq 'blocked' -and $r2.Data.biosAdminSet -eq $false -and
        $r3.Text -eq '' -and $r3.Data.Count -eq 0 -and $r4.Text -like '; Azure Boot ready: *' -and -not $r4.Data.Contains('biosAdminSet') -and
        $r5.Data.azureBoot -eq 'blocked' -and $r5.Text -eq '; Azure Boot cannot start on this device: loader files: shimx64.efi changed' -and
        $r6.Data.azureBoot -eq 'blocked' -and $r6.Text -eq '; Azure Boot cannot start on this device: no Nimbus Azure Boot entry in the firmware' -and
        $gate -match '\$fw = Get-NimbusFirmwareReport -Variables \$Context\.Variables' -and $gate -match '\$\(\$fw\.Text\)"' -and
        $gate.IndexOf('$fw = Get-NimbusFirmwareReport') -gt $gate.IndexOf('throw "Ready gate failed')
}
Check 'Azure Boot entry check: finds the Nimbus entry and its place in the boot order, and the loader files on the EFI partition must match their pinned SHA-256 (read only)' {
    $d = Join-Path $env:TEMP ('efinimbus-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        $ipxeDir = Join-Path $repo 'engine\ipxe'
        Copy-Item (Join-Path $ipxeDir 'shimx64.efi') $d; Copy-Item (Join-Path $ipxeDir 'ipxe.efi') $d; Copy-Item (Join-Path $ipxeDir 'ipxe.efi') (Join-Path $d 'grubx64.efi')
        [IO.File]::WriteAllText((Join-Path $d 'autoexec.ipxe'), "#!ipxe`n")
        $entries = @{ 0 = @{ Description = 'Windows Boot Manager'; Path = '\EFI\Microsoft\Boot\bootmgfw.efi' }; 2 = @{ Description = 'Nimbus Azure Boot'; Path = '\EFI\Nimbus\shimx64.efi' } }
        $a = Get-NimbusAzureBootState -Entries $entries -Order @(0, 2, 1) -Folder $d
        $b = Get-NimbusAzureBootState -Entries $entries -Order @(0, 1) -Folder $d
        $c = Get-NimbusAzureBootState -Entries @{ 0 = $entries[0] } -Order @(0) -Folder $d
        [IO.File]::WriteAllBytes((Join-Path $d 'grubx64.efi'), [byte[]](1, 2, 3))
        Remove-Item (Join-Path $d 'autoexec.ipxe')
        $e = Get-NimbusAzureBootState -Entries $entries -Order @(0, 2) -Folder $d
        $a.entry -eq 'Boot0002' -and $a.position -eq 2 -and $a.inBootOrder -and $a.filesOk -eq $true -and @($a.why).Count -eq 0 -and
            $b.entry -eq 'Boot0002' -and -not $b.inBootOrder -and @($b.why) -contains 'Boot0002 is not in the boot order' -and
            $null -eq $c.entry -and @($c.why) -contains 'no Nimbus Azure Boot entry in the firmware' -and
            $e.filesOk -eq $false -and @($e.why) -contains 'loader files: grubx64.efi changed, autoexec.ipxe missing'
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Virtual machines: Hyper-V, Azure, VMware, VirtualBox, QEMU, KVM, Xen and Parallels are VMs, a Surface or a laptop is not; a VM gets no Azure Boot entry unless the sequence asks' {
    $vm = @(@('Microsoft Corporation', 'Virtual Machine'), @('VMware, Inc.', 'VMware7,1'), @('innotek GmbH', 'VirtualBox'), @('QEMU', 'Standard PC (Q35 + ICH9, 2009)'),
        @('Red Hat', 'KVM'), @('Xen', 'HVM domU'), @('Parallels International GmbH.', 'Parallels ARM Virtual Machine'), @('Amazon EC2', 't3.large'), @('Google', 'Google Compute Engine'))
    $real = @(@('Microsoft Corporation', 'Surface Laptop 6'), @('Dell Inc.', 'Dell Pro 5 14 P514260'), @('LENOVO', '20L8S2N800'), @('HP', 'HP EliteBook 840 G9'))
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $dev = [regex]::Match($src, '(?s)function Get-NimbusDeviceVariables.*?\n}').Value
    @($vm | Where-Object { -not (Test-NimbusVirtualMachine $_[0] $_[1]) }).Count -eq 0 -and @($real | Where-Object { Test-NimbusVirtualMachine $_[0] $_[1] }).Count -eq 0 -and
        (Get-NimbusAzureBootPlan @{ VirtualMachine = 'true' }).wanted -eq $false -and (Get-NimbusAzureBootPlan @{ VirtualMachine = 'false' }).wanted -eq $true -and
        (Get-NimbusAzureBootPlan @{ VirtualMachine = 'true'; NimbusHttpBootEntry = 'true' }).wanted -eq $true -and (Get-NimbusAzureBootPlan @{}).wanted -eq $true -and
        (Test-NimbusCondition @(@{ var = 'VirtualMachine'; notEquals = 'true' }) @{ VirtualMachine = 'true' }) -eq $false -and
        (Test-NimbusCondition @(@{ var = 'VirtualMachine'; notEquals = 'true' }) @{ VirtualMachine = 'false' }) -eq $true -and
        (Test-NimbusCondition @(@{ var = 'VirtualMachine'; notEquals = 'true' }) @{}) -eq $true -and
        $dev -match "VirtualMachine = \`$\(if \(Test-NimbusVirtualMachine"
}
Check 'Lenovo BIOS: the model''s third-party UEFI CA setting is set to its enable value, without then with the supervisor password; already on is said, a refusal is reported and never shows the password' {
    $logs = New-Object System.Collections.Generic.List[string]
    $seen = @{ calls = @(); asked = 0 }
    $line = 'Allow3rdPartyUEFICA,Disable;[Optional:Disable,Enable]'
    # Refused without a password, taken with it.
    $a = Invoke-NimbusLenovoThirdPartyCa -Line $line -GetPassword { $seen.asked++; 'svp1' } -Log { param($m) $logs.Add($m) } -Apply {
        param($s, $pw) $seen.calls += "$(@($s.Keys)[0])=$(@($s.Values)[0])|$pw"; if (-not $pw) { throw "Lenovo BIOS SetBiosSetting returned 'Access Denied'" } }
    $b = Invoke-NimbusLenovoThirdPartyCa -Line 'Allow3rdPartyUEFICA,Enable;[Optional:Disable,Enable]' -Apply { throw 'must not run' }
    $c = Invoke-NimbusLenovoThirdPartyCa -Line 'Allow3rdPartyUEFICA,Disable' -GetPassword { 'svp1' } -Log { param($m) $logs.Add($m) } -Apply { param($s, $pw) throw "Lenovo BIOS SetBiosSetting($pw) returned 'Invalid Parameter'" }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-NimbusBiosSettingsCore.*?\n}').Value
    @($a.Set) -join ',' -eq 'Allow3rdPartyUEFICA (Lenovo BIOS WMI)' -and ($seen.calls -join ' ') -eq 'Allow3rdPartyUEFICA=Enable| Allow3rdPartyUEFICA=Enable|svp1' -and $seen.asked -eq 1 -and
        @($logs | Where-Object { $_ -eq 'Lenovo BIOS: Allow3rdPartyUEFICA set to Enable with the supervisor password (Microsoft third-party UEFI CA, for Azure Boot)' }).Count -eq 1 -and
        @($b.Set) -join ',' -eq 'Allow3rdPartyUEFICA (already Enable)' -and
        @($c.Set).Count -eq 0 -and @($c.Failed).Count -eq 1 -and $c.Failed[0] -like "Allow3rdPartyUEFICA (*Invalid Parameter*); it holds Disable" -and $c.Failed[0] -notmatch 'svp1' -and -not (@($logs) -match 'svp1') -and
        $step -match 'if \(\$caLine\) \{ \$caState\.Result = Invoke-NimbusLenovoThirdPartyCa -Line \(\[string\]\$caLine\) -GetPassword \$getPw' -and $step -match 'thirdPartyCa = \$caState\.Result'
}
Check 'Wallpaper: the company image a registry step names becomes Windows'' default image (img0 and its 4K sizes) and the cached copy goes; no company wallpaper or a missing file changes nothing; the ready check calls it first and never stops on it' {
    $d = Join-Path $env:TEMP ('wall-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        $win = Join-Path $d 'Windows'; $prof = Join-Path $d 'Default'
        New-Item -ItemType Directory -Force (Join-Path $win 'Web\Wallpaper\Windows'), (Join-Path $win 'Web\4K\Wallpaper\Windows'), (Join-Path $prof 'AppData\Roaming\Microsoft\Windows\Themes') | Out-Null
        [IO.File]::WriteAllText((Join-Path $win 'Web\Wallpaper\Windows\img0.jpg'), 'windows')
        foreach ($n in 'img0_1920x1200.jpg', 'img0_3840x2160.jpg') { [IO.File]::WriteAllText((Join-Path $win "Web\4K\Wallpaper\Windows\$n"), 'windows') }
        [IO.File]::WriteAllText((Join-Path $prof 'AppData\Roaming\Microsoft\Windows\Themes\TranscodedWallpaper'), 'cache')
        $company = Join-Path $d 'DesktopWallpaper_v1.jpg'; [IO.File]::WriteAllText($company, 'company')
        $plan = [pscustomobject]@{ steps = @([pscustomobject]@{ type = 'registry'; params = [pscustomobject]@{ values = @(
            [pscustomobject]@{ key = 'HKDU\Control Panel\Desktop'; name = 'Wallpaper'; value = $company }, [pscustomobject]@{ key = 'HKDU\Control Panel\Desktop'; name = 'WallpaperStyle'; value = '10' }) } }) }
        $a = Set-NimbusDefaultWallpaperImage -Plan $plan -WindowsDir $win -DefaultProfile $prof
        $all = @(Get-ChildItem (Join-Path $win 'Web') -Recurse -Filter 'img0*.jpg' | ForEach-Object { [IO.File]::ReadAllText($_.FullName) })
        $none = Set-NimbusDefaultWallpaperImage -Plan ([pscustomobject]@{ steps = @() }) -WindowsDir $win -DefaultProfile $prof
        $plan.steps[0].params.values[0].value = (Join-Path $d 'missing.jpg')
        $gone = Set-NimbusDefaultWallpaperImage -Plan $plan -WindowsDir $win -DefaultProfile $prof
        $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
        $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
        $a.set -and $a.images -eq 3 -and $a.text -eq "Windows' default wallpaper is now DesktopWallpaper_v1.jpg (3 of 3 images)" -and $all.Count -eq 3 -and @($all | Where-Object { $_ -ne 'company' }).Count -eq 0 -and
            -not (Test-Path (Join-Path $prof 'AppData\Roaming\Microsoft\Windows\Themes\TranscodedWallpaper')) -and
            -not $none.set -and $none.text -eq 'no company wallpaper in this sequence' -and -not $gone.set -and $gone.text -like '*missing.jpg is not on the device' -and
            $gate -match '(?s)Assert-NimbusFirstBoot \$Context\s*# Before the checks.*?try \{ \$wall = Set-NimbusDefaultWallpaperImage -Plan \$Context\.Plan' -and $gate -match 'defaultWallpaper = \[string\]\$wall\.text'
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Time zone: the job''s site first (plan device.timeZone), then OSDTimeZone, then the step, then Central; a name Windows does not know is passed over and said' {
    $plan = [pscustomobject]@{ device = [pscustomobject]@{ name = 'X'; site = 'NYC'; timeZone = 'Eastern Standard Time' } }
    $a = Select-NimbusTimeZone -Plan $plan -Variables @{ OSDTimeZone = 'Pacific Standard Time' } -StepZone 'Mountain Standard Time'
    $b = Select-NimbusTimeZone -Plan ([pscustomobject]@{ device = [pscustomobject]@{ name = 'X' } }) -Variables @{ OSDTimeZone = 'Pacific Standard Time' } -StepZone 'Mountain Standard Time'
    $c = Select-NimbusTimeZone -Plan ([pscustomobject]@{ device = [pscustomobject]@{ timeZone = 'Mars Standard Time' } }) -Variables @{} -StepZone 'Mountain Standard Time'
    $d = Select-NimbusTimeZone -Plan $null -Variables $null -StepZone ''
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepUnattend.*?\n}').Value
    $a.Zone -eq 'Eastern Standard Time' -and $a.From -eq 'from the site NYC' -and $b.Zone -eq 'Pacific Standard Time' -and $b.From -eq 'from OSDTimeZone' -and
        $c.Zone -eq 'Mountain Standard Time' -and $c.Note -like "*'Mars Standard Time' (from the site) is not a Windows time zone*" -and
        $d.Zone -eq 'Central Standard Time' -and $d.From -eq 'the default' -and $step -match '-TimeZone \$tz\.Zone' -and $step -match 'timeZone = \$tz\.Zone'
}
Check 'Run script: what NIMBUS-SET says shows on the timeline (BitLockerState=waiting-for-key-backup), never a secret-like name or an odd value' {
    $f = Format-NimbusScriptValues @{ BitLockerState = 'waiting-for-key-backup'; AdminPassword = 'abc123'; RecoveryKey = '111'; Note = 'two words'; Zone = 'CHI' }
    $f.Text -eq 'AdminPassword, BitLockerState=waiting-for-key-backup, Note, RecoveryKey, Zone=CHI' -and $f.Values.Count -eq 2 -and $f.Values.BitLockerState -eq 'waiting-for-key-backup' -and
        -not $f.Values.Contains('AdminPassword') -and (Format-NimbusScriptValues @{}).Text -eq ''
}
Check 'Intune app: ccmsetup exit 7 means installed after a restart (like 3010); 7 from any other program is still a failure; the step uses these codes' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepIntuneApp.*?\n}').Value
    $c = Get-NimbusAppRestartCodes 'ccmsetup.exe /noservice /source:"%CD%" SMSMP=x'; $o = Get-NimbusAppRestartCodes 'install.cmd'
    ($c -contains 7) -and ($c -contains 3010) -and ($c -contains 1641) -and ($o -notcontains 7) -and ($o -contains 3010) -and
        $step -match '\$restartCodes = Get-NimbusAppRestartCodes \$command' -and $step -match '-notin \$restartCodes' -and $step -match '\$restart = \$run\.exitCode -in \$restartCodes'
}
Check 'Background app: started and left running with its output in a log, listed for the ready watch (one entry per step), and done only when its proof is there and its setup program has ended' {
    $d = Join-Path $env:TEMP ('nimbus-bg-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $d | Out-Null
    $proof = Join-Path $d 'proof.txt'; $list = Join-Path $d 'list.json'
    [IO.File]::WriteAllText((Join-Path $d 'setup.cmd'), "@echo off`r`nping -n 4 127.0.0.1 >nul`r`necho done > `"$proof`"`r`n")
    $w = [Diagnostics.Stopwatch]::StartNew()
    $st = Start-NimbusAppCommand -Command 'setup.cmd' -WorkingDir $d -LogFile (Join-Path $d 'out.log')
    $quick = $w.Elapsed.TotalSeconds
    Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's9'; label = 'old' })
    Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's9'; label = 'Test app'; process = 'nimbus-no-such-setup'; check = [pscustomobject]@{ file = $proof } })
    $entries = @(Get-Content $list -Raw | ConvertFrom-Json)
    $before = Test-NimbusBackgroundApp $entries[0]
    $until = (Get-Date).AddSeconds(30); do { Start-Sleep 1; $after = Test-NimbusBackgroundApp $entries[0] } while (-not $after.done -and (Get-Date) -lt $until)
    $busy = Test-NimbusBackgroundApp ([pscustomobject]@{ process = 'powershell'; check = [pscustomobject]@{ file = $proof } })
    Remove-Item $d -Recurse -Force
    $st.pid -gt 0 -and $quick -lt 3 -and $entries.Count -eq 1 -and $entries[0].label -eq 'Test app' -and -not $before.done -and $after.done -and $after.ok -and -not $busy.done -and $busy.ok
}
Check 'Azure Boot entry: the partition comes from the volume itself, and on this PC it matches what Windows says about the same drive' {
    $v = Get-NimbusVolumePartition $env:SystemDrive
    $c = Get-Partition -DriveLetter $env:SystemDrive.TrimEnd(':')
    $s = (Get-Disk -Number $c.DiskNumber).LogicalSectorSize
    $v.Number -eq $c.PartitionNumber -and $v.StartLba -eq ($c.Offset / $s) -and $v.SizeLba -eq ($c.Size / $s) -and $v.Guid -eq [guid]$c.Guid -and $v.Type -eq [guid]$c.GptType
}
Check 'Azure Boot is on every real image by default, with the fixed link; lab VMs skip it; a sequence can turn it off or on on purpose or name its own link' {
    $real = Get-NimbusAzureBootPlan @{}
    $none = Get-NimbusAzureBootPlan $null
    $lab = Get-NimbusAzureBootPlan @{ LabVirtual = 'true' }
    $off = Get-NimbusAzureBootPlan @{ NimbusHttpBootEntry = 'false' }
    $labOn = Get-NimbusAzureBootPlan @{ LabVirtual = 'true'; NimbusHttpBootEntry = 'true'; NimbusBootLink = 'http://10.0.2.2:8089/nimbus.iso' }
    $real.wanted -and $none.wanted -and $real.link -like 'https://*/boot/{signing}/nimbus-boot.iso' -and -not $lab.wanted -and -not $off.wanted -and
        $labOn.wanted -and $labOn.link -eq 'http://10.0.2.2:8089/nimbus.iso'
}
Check 'Azure Boot link: {signing} becomes the signing that booted this device; a link without it stays as it is; no signing known is refused' {
    $a = Resolve-NimbusBootLink 'https://site.example/boot/{signing}/nimbus-boot.iso' '2023'
    $b = Resolve-NimbusBootLink 'https://site.example/boot/2011/nimbus-boot.iso' '2023'
    ($a -eq 'https://site.example/boot/2023/nimbus-boot.iso') -and ($b -eq 'https://site.example/boot/2011/nimbus-boot.iso') -and
        (Throws { Resolve-NimbusBootLink 'https://site.example/{signing}/a.iso' 'x' } '*which signing*')
}
Check 'Azure Boot entry: placed right after Windows Boot Manager, moved there when already listed, last when there is no Windows entry; nothing else moves; refused outside WinPE' {
    $a = Get-NimbusBootOrderWith -Order @(1, 2, 3) -Entry 5 -After 1
    $b = Get-NimbusBootOrderWith -Order @(5, 1, 2) -Entry 5 -After 1
    $c = Get-NimbusBootOrderWith -Order @(2, 3) -Entry 5 -After $null
    $d = Get-NimbusBootOrderWith -Order @() -Entry 5 -After 1
    $e = Get-NimbusBootOrderWith -Order @(2, 1) -Entry 5 -After 1
    (($a -join ',') -eq '1,5,2,3') -and (($b -join ',') -eq '1,5,2') -and (($c -join ',') -eq '2,3,5') -and (($d -join ',') -eq '5') -and (($e -join ',') -eq '2,1,5') -and
        (Throws { Install-NimbusAzureBootEntry -System 'S:' -Link 'https://a/b.iso' } '*WinPE*')
}
Check 'Ready check: the Intune check-in is read from Windows (here, not enrolled: no check-in), and asking for a sync is harmless' {
    $s = Get-NimbusIntuneSync; Start-NimbusIntuneSync
    $s.Contains('synced') -and $s.synced -eq $false -and $null -eq $s.when
}
Check 'Driver pack extractor: returns only when the processes it started are done too (Dell Update Packages hand off to a child and exit; IMG0001127, IMG0001128), with its own exit code' {
    # A real parent that starts a 4 s child and exits at once with 7, as a Dell Update Package does.
    $w = [Diagnostics.Stopwatch]::StartNew()
    $code = Invoke-NimbusExtractor 'cmd.exe' '/c start "" /min powershell.exe -NoProfile -Command Start-Sleep 4 & exit /b 7' 2
    $t = $w.Elapsed.TotalSeconds
    $code -eq 7 -and $t -ge 3.5 -and $t -lt 60
}
Check 'Driver pack extractor: a child still running at the time limit is reported (the extractor stops it); a parent with no children returns at once' {
    $p = Start-Process 'cmd.exe' '/c start "" /min powershell.exe -NoProfile -Command Start-Sleep 30 & exit /b 0' -PassThru -WindowStyle Hidden
    $null = $p.Handle; $since = $p.StartTime.AddSeconds(-1); [void]$p.WaitForExit(10000)
    $left = @(Wait-NimbusProcessTree -RootId $p.Id -Since $since -Until (Get-Date).AddSeconds(3))
    Stop-Process -Id $left -Force -ErrorAction SilentlyContinue
    # Windows ends processes asynchronously: gone within a few seconds.
    $gone = $false; for ($i = 0; $i -lt 20 -and -not $gone; $i++) { $gone = -not @(Get-Process -Id $left -ErrorAction SilentlyContinue).Count; if (-not $gone) { Start-Sleep -Milliseconds 250 } }
    $w = [Diagnostics.Stopwatch]::StartNew()
    $q = Start-Process 'cmd.exe' '/c exit /b 0' -PassThru -WindowStyle Hidden; $null = $q.Handle; $qs = $q.StartTime.AddSeconds(-1); [void]$q.WaitForExit(10000)
    $none = @(Wait-NimbusProcessTree -RootId $q.Id -Since $qs -Until (Get-Date).AddSeconds(20))
    $left.Count -ge 1 -and $gone -and $none.Count -eq 0 -and $w.Elapsed.TotalSeconds -lt 10
}
Check 'Driver pack extractor: stopping what outlived the time limit never throws on a process that is already gone (the engine stops on errors)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $f = [regex]::Match($src, '(?s)function Invoke-NimbusExtractor.*?\n}').Value
    $f -match [regex]::Escape('Stop-Process -Id $left -Force -ErrorAction SilentlyContinue') -and $f -notmatch 'foreach \(\$id in \$left\)'
}
Check 'Driver pack unpack in WinPE starts from an empty folder (IMG0001127''s retry counted the Dell extractor''s leftovers as an innoextract unpack)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $f = [regex]::Match($src, '(?s)function Expand-NimbusDriverPackWinPE.*?\n}').Value
    $f.IndexOf('Remove-Item $OutDir -Recurse -Force') -gt 0 -and $f.IndexOf('Remove-Item $OutDir -Recurse -Force') -lt $f.IndexOf("Get-NimbusTool 'innoextract'")
}
Check 'Driver pack unpack in WinPE: the pack''s own extractor may take 15 min with its children (Dell: about 5 min, so the early unpack was stopped at 5), and why an early unpack failed reaches the drivers step''s log' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $f = [regex]::Match($src, '(?s)function Expand-NimbusDriverPackWinPE.*?\n}').Value
    $pre = [regex]::Match($src, '(?s)function Start-NimbusPrefetch.*?\n}').Value
    # The drivers step's body is Invoke-NimbusDriversRun (Invoke-StepDrivers adds the first boot problem devices around it).
    $drv = [regex]::Match($src, '(?s)function Invoke-NimbusDriversRun.*?\n}').Value
    $f -match [regex]::Escape('([math]::Min($TimeoutMinutes, 15)); $how = ''its own extractor''') -and $f -notmatch [regex]::Escape('Min($TimeoutMinutes, 5)') -and
        $pre -match [regex]::Escape('Set-Content "$UnpackDir.err" $_.Exception.Message') -and
        $drv -match [regex]::Escape('if ($ready -and -not $early)') -and $drv -match 'The unpack while Windows was applied cannot be used'
}
Check 'Recovery loader: after the wipe the signed shim is the fallback boot file with iPXE and a sanboot script that names each failure; after bcdboot nothing of it stays and the fallback is Windows'' boot manager' {
    $esp = Join-Path $env:TEMP ('nimbus-esp-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $esp | Out-Null
    try {
        $src = Join-Path $repo 'engine\ipxe'
        $shim = (Get-FileHash (Join-Path $src 'shimx64.efi')).Hash; $snp = (Get-FileHash (Join-Path $src 'ipxe.efi')).Hash
        $r = Install-NimbusRecoveryLoader -System $esp -Link 'https://example.blob.core.windows.net/nimbus-boot/2023/nimbus.iso' -Source $src
        $boot = Join-Path $esp 'EFI\BOOT'
        $in = ((Get-FileHash (Join-Path $boot 'BOOTX64.EFI')).Hash -eq $shim) -and ((Get-FileHash (Join-Path $boot 'ipxe.efi')).Hash -eq $snp) -and
            ((Get-FileHash (Join-Path $boot 'grubx64.efi')).Hash -eq $snp) -and
            ([IO.File]::ReadAllText((Join-Path $boot 'autoexec.ipxe')) -match '(?m)^sanboot --no-describe https://example\.blob\.core\.windows\.net/nimbus-boot/2023/nimbus\.iso \|\| goto nolink$') -and
            ([IO.File]::ReadAllText((Join-Path $boot 'autoexec.ipxe')) -match '(?m)^dhcp \|\| goto nonet$') -and
            ([IO.File]::ReadAllText((Join-Path $boot 'autoexec.ipxe')) -match 'no network address yet \(error \$\{errno\}\)')
        # bcdboot left the shim in place (case 1): the fallback becomes Windows' boot manager; then (case 2) bcdboot wrote it.
        New-Item -ItemType Directory -Force (Join-Path $esp 'EFI\Microsoft\Boot') | Out-Null
        Set-Content (Join-Path $esp 'EFI\Microsoft\Boot\bootmgfw.efi') 'windows boot manager'
        $g1 = Remove-NimbusRecoveryLoader -System $esp
        $left1 = @(Get-ChildItem $boot -Name)
        $isMgr = (Get-Content (Join-Path $boot 'BOOTX64.EFI') -Raw).Trim() -eq 'windows boot manager'
        [void](Install-NimbusRecoveryLoader -System $esp -Link 'http://10.0.2.2:8089/nimbus.iso' -Source $src)
        Set-Content (Join-Path $boot 'bootx64.efi') 'windows boot manager written by bcdboot'
        $g2 = Remove-NimbusRecoveryLoader -System $esp
        $in -and $r.files.Count -eq 4 -and $g1.fallbackReplaced -and $g1.removed.Count -eq 3 -and $left1.Count -eq 1 -and $isMgr -and
            -not $g2.fallbackReplaced -and $g2.removed.Count -eq 3 -and @(Get-ChildItem $boot -Name).Count -eq 1
    } finally { Remove-Item $esp -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Recovery loader: only the pinned signed files are written (a changed byte is refused); the link must be one http or https URL' {
    $tmp = Join-Path $env:TEMP ('nimbus-ipxe-' + [guid]::NewGuid().ToString('N')); $esp = "$tmp-esp"; New-Item -ItemType Directory -Force $tmp, $esp | Out-Null
    try {
        Copy-Item (Join-Path $repo 'engine\ipxe\*.efi') $tmp
        $b = [IO.File]::ReadAllBytes((Join-Path $tmp 'ipxe.efi')); $b[200] = $b[200] -bxor 1; [IO.File]::WriteAllBytes((Join-Path $tmp 'ipxe.efi'), $b)
        (Throws { Install-NimbusRecoveryLoader -System $esp -Link 'https://x.test/n.iso' -Source $tmp } '*ipxe.efi does not match its pinned SHA-256*') -and
            -not (Test-Path (Join-Path $esp 'EFI\BOOT\BOOTX64.EFI')) -and
            (Throws { New-NimbusLoaderScript 'https://x.test/a.iso sanboot http://evil' } '*one http or https URL*') -and (Throws { New-NimbusLoaderScript 'file:/x.iso' } '*one http or https URL*') -and
            (Throws { New-NimbusLoaderScript '' } '*one http or https URL*') -and
            (New-NimbusLoaderScript 'https://x.test/b/n.iso') -match ':nolink\necho Nimbus could not load the boot image from https://x\.test/b/n\.iso \(error \$\{errno\}\)\. The line above says why; details: https://ipxe\.org/err/\$\{errno\} '
    } finally { Remove-Item $tmp, $esp -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Azure Boot test script (29b, 30b): the usual loader (wimboot, then sanboot) with each stage told to ServiceNow by GET with the nonce (dhcp with the chip, files, booting; a wimboot failure with its error), safe to stay on the device; two tries, then the firmware starts Windows; every command that can fail has its own way on' {
    $n = 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0'
    $s = New-NimbusAzureTestScript -Link 'https://x.test/boot/2023/nimbus-boot.iso' -ApiBase 'https://dev.example.test/api/x_nim/v1/' -Nonce $n
    $lines = @($s -split "`n" | Where-Object { $_ -ne '' })
    $t = "https://dev.example.test/api/x_nim/v1/boot/azure-test/$n"
    $f = 'https://x.test/boot/2023'
    $r = { param([string] $Q) "imgfetch --name report $t`?$Q || echo (Nimbus could not report the Azure Boot test step: error `${errno})" }
    $at = { param([string] $Line) [array]::IndexOf($lines, $Line) }
    $order = @('set tries:int32 0', ':retry', 'inc tries', 'iseq ${tries} 3 && goto giveup || goto try', ':try', 'dhcp || goto nonet', (& $r 'stage=dhcp&chip=${net0/chip}'), 'imgfree',
        "kernel $f/wimboot gui || goto files", "initrd $f/bootx64.efi bootx64.efi || goto files", "initrd $f/BCD BCD || goto files", "initrd $f/boot.sdi boot.sdi || goto files",
        "initrd $f/boot.wim boot.wim || goto files", (& $r 'stage=files'), (& $r 'stage=booting'), 'boot || goto booting',
        ':files', (& $r 'stage=files&errno=${err}'), 'goto san', ':booting', (& $r 'stage=booting&errno=${err}'), ':san',
        'sanboot --no-describe https://x.test/boot/2023/nimbus-boot.iso || goto nolink', ':nonet', ':nolink', ':giveup')
    $pos = @($order | ForEach-Object { & $at $_ })
    $sorted = -not ($pos -contains -1); for ($i = 1; $i -lt $pos.Count; $i++) { if ($pos[$i] -le $pos[$i - 1]) { $sorted = $false } }
    # No network or no boot image: back to :retry (so the try count ends it); giving up exits to the firmware.
    $tail = { param([string] $Label) $i = & $at $Label; @($lines[($i + 1)..([math]::Min($lines.Count - 1, $i + 4))]) -join "`n" }
    $loops = (& $tail ':nonet') -match '(?s)sleep 30\ngoto retry' -and (& $tail ':nolink') -match '(?s)sleep 30\ngoto retry' -and (& $tail ':giveup') -match '(?s)^echo .*\nsleep 5\nexit'
    # Every command line that can fail carries || (an iPXE script stops at the first failing command without one).
    $bare = @($lines | Where-Object { $_ -match '^(dhcp|kernel|initrd|imgfetch|boot|sanboot|iseq)\b' -and $_ -notmatch '\|\|' })
    # The usual loader's own steps are all in it, so leaving it in place changes nothing for a later reimage.
    $usual = @((New-NimbusLoaderScript 'https://x.test/boot/2023/nimbus-boot.iso') -split "`n" | Where-Object { $_ -match '^(dhcp|kernel|initrd|boot|sanboot) ' })
    $same = @($usual | Where-Object { $lines -notcontains ($_ -replace 'goto san$', 'goto files' -replace '^boot \|\| goto files$', 'boot || goto booting') }).Count -eq 0
    $sorted -and $loops -and $same -and $bare.Count -eq 0 -and $s.StartsWith('#!ipxe') -and
        (Throws { New-NimbusAzureTestScript -Link 'https://x.test/a.iso' -ApiBase 'https://a.test/api' -Nonce 'xyz' } '*nonce*') -and
        (Throws { New-NimbusAzureTestScript -Link 'https://x.test/a.iso' -ApiBase 'http://a.test/api' -Nonce $n } '*https*')
}
Check 'Azure Boot test, the device (29b, 30b): only a reason of this device skips it (no entry, Secure Boot refusing the loader, Wi-Fi only; unknown adapters still test); in WinPE the test script goes in with the usual one kept, the marker on the Windows disk, then the entry as the next boot once, and the bootstrap keeps that next boot; a failure puts everything back; the restart step never stops the job for it' {
    $test = [pscustomobject]@{ nonce = 'ab' * 20; loader = 'wimboot-1' }
    $entry = @{ entry = 'Boot0003'; link = 'https://x.test/boot/2023/nimbus-boot.iso' }
    $eth = [pscustomobject]@{ Status = 'Up'; PhysicalMediaType = '802.3' }; $wifi = [pscustomobject]@{ Status = 'Up'; PhysicalMediaType = 'Native 802.11' }
    $down = [pscustomobject]@{ Status = 'Disconnected'; PhysicalMediaType = '802.3' }
    $d1 = Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Trust @{ known = $true; loaderTrusted = $true } -Adapters @($eth, $wifi)
    $d2 = Get-NimbusAzureBootTestDecision -Test $test -Entry $null -Adapters @($eth)
    $d3 = Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Trust @{ known = $true; loaderTrusted = $false } -Adapters @($eth)
    $d4 = Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Adapters @($wifi, $down)
    $d5 = Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Adapters @()
    $d6 = Get-NimbusAzureBootTestDecision -Test ([pscustomobject]@{ loader = 'wimboot-1' }) -Entry $entry -Adapters @($eth)
    $d7 = Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Adapters @($eth) -Enabled $false
    # WinPE has no NetAdapter module (IMG0001339: the test skipped itself over Get-NetAdapter): the adapters come from WMI there, and
    # neither WinPE path of the test calls Get-NetAdapter.
    $wmi = @([pscustomobject]@{ Name = 'Intel(R) Ethernet Connection I219-LM'; Description = 'Intel(R) Ethernet Connection I219-LM'; NetConnectionStatus = 2 },
        [pscustomobject]@{ Name = 'Intel(R) Wi-Fi 6E AX211 160MHz'; Description = 'Intel(R) Wi-Fi 6E AX211 160MHz'; NetConnectionStatus = 2 },
        [pscustomobject]@{ Name = 'Realtek USB GbE Family Controller'; Description = 'Realtek USB GbE Family Controller'; NetConnectionStatus = 7 })
    $mapped = @(Get-NimbusLinkAdapters -Wmi $wmi)
    $wifiOnly = @(Get-NimbusLinkAdapters -Wmi @($wmi[1], $wmi[2]))
    $winpeOk = $mapped.Count -eq 3 -and $mapped[0].Status -eq 'Up' -and $mapped[0].PhysicalMediaType -eq '802.3' -and $mapped[1].PhysicalMediaType -eq 'Native 802.11' -and $mapped[2].Status -eq 'Disconnected' -and
        (Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Adapters $mapped).run -and -not (Get-NimbusAzureBootTestDecision -Test $test -Entry $entry -Adapters $wifiOnly).run -and
        ((Get-Command Start-NimbusAzureBootTest).ScriptBlock.ToString()) -notmatch 'Get-NetAdapter' -and
        ([System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null).Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Complete-NimbusAzureBootTest' }, $true)).Extent.Text -notmatch 'Get-NetAdapter'
    # Off for real devices again (0.14.22, IMG0001369); the switch and the sequence variable stay.
    $live = & (Get-Module NimbusSteps) { $script:NimbusAzureBootTestLive }
    $gate = ((Get-Command Start-NimbusAzureBootTest).ScriptBlock.ToString()) -match "NimbusAzureBootTestRun'\] -match '\^\(true\|1\|yes\)\$'"
    # Start-NimbusAzureBootTest itself, its WinPE guard taken out, on temporary folders, inside the module (so its own helpers are the ones used).
    $root = Join-Path ([IO.Path]::GetTempPath()) ("nimbus-abt-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $sys = Join-Path $root 'S'; $win = Join-Path $root 'W'
    New-Item -ItemType Directory -Force -Path (Join-Path $sys 'EFI\Nimbus'), $win | Out-Null
    [IO.File]::WriteAllText((Join-Path $sys 'EFI\Nimbus\autoexec.ipxe'), "#!ipxe`necho usual`n")
    $mod = Get-Module NimbusSteps
    $code = ((Get-Command Start-NimbusAzureBootTest).ScriptBlock.ToString()) -replace 'Assert-NimbusWinPE', ''
    $run = { param($Code, $Ctx, $SetNext, [switch] $Fail)
        function Sync-NimbusVolumes($Context) { if ($Fail) { throw 'disk gone' } }
        $f = [scriptblock]::Create($Code)
        & $f -Context $Ctx -Adapters @([pscustomobject]@{ Status = 'Up'; PhysicalMediaType = '802.3' }) -SetNext $SetNext }
    $next = New-Object System.Collections.Generic.List[int]
    $ctx = @{ Plan = [pscustomobject]@{ azureBootTest = $test }; AzureBootEntry = $entry; ApiBase = 'https://dev.example.test/api/x_nim/v1'; Log = { param($m, $l) }
        Variables = @{ NimbusAzureBootTestRun = 'true' }
        Target = @{ System = $sys; Windows = $win } }
    $r = & $mod $run $code $ctx ({ param($n) $next.Add($n) }.GetNewClosure())
    $dir = Join-Path $sys 'EFI\Nimbus'
    $now = [IO.File]::ReadAllText((Join-Path $dir 'autoexec.ipxe')); $kept = [IO.File]::ReadAllText((Join-Path $dir 'autoexec.ipxe.normal'))
    $marker = [IO.File]::ReadAllText((Join-Path $win 'ProgramData\Nimbus\azure-boot-test.json')) | ConvertFrom-Json
    $ok1 = $r.data.azureBootTest -eq 'starting' -and $r.data.azureBootTestEntry -eq 'Boot0003' -and $now -match 'boot/azure-test/abab' -and $kept -match 'echo usual' -and
        $marker.nonce -eq ('ab' * 20) -and $marker.entry -eq 'Boot0003' -and $marker.started -and $next.Count -eq 1 -and $next[0] -eq 3 -and $ctx.AzureBootTest -eq 'Boot0003'
    # A failure before the next boot is set: the usual script back, no marker, nothing set, the error passed on.
    Remove-Item (Join-Path $dir 'autoexec.ipxe.normal'), (Join-Path $win 'ProgramData\Nimbus\azure-boot-test.json') -Force
    [IO.File]::WriteAllText((Join-Path $dir 'autoexec.ipxe'), "#!ipxe`necho usual`n")
    $next.Clear(); $ctx2 = @{} + $ctx; $ctx2.Remove('AzureBootTest')
    $threw = $false; try { [void](& $mod $run $code $ctx2 ({ param($n) $next.Add($n) }.GetNewClosure()) -Fail) } catch { $threw = $_.Exception.Message -like '*disk gone*' }
    $ok2 = $threw -and [IO.File]::ReadAllText((Join-Path $dir 'autoexec.ipxe')) -match 'echo usual' -and -not (Test-Path (Join-Path $dir 'autoexec.ipxe.normal')) -and
        -not (Test-Path (Join-Path $win 'ProgramData\Nimbus\azure-boot-test.json')) -and $next.Count -eq 0 -and -not $ctx2.AzureBootTest
    Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
    # The restart step and the bootstrap around it.
    $restart = ((Get-Command Invoke-StepRestart).ScriptBlock.ToString())
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $apply = ((Get-Command Invoke-StepWindowsApply -ErrorAction SilentlyContinue).ScriptBlock.ToString())
    $wired = $restart -match '(?s)try \{ \$t = Start-NimbusAzureBootTest \$Context \}\s*catch \{ \$t = @\{ data = @\{ azureBootTest = ''skipped''' -and
        $boot -match '\$global:Nimbus\.AzureBootTest = \[string\]\$context\.AzureBootTest' -and $boot -match 'if \(-not \$global:Nimbus\.AzureBootTest\) \{ \[void\]\(Set-NimbusBootToWindows\) \}' -and
        $apply -match '\$Context\.AzureBootEntry = @\{ entry = \$entry\.entry; link = \$bootLink \}'
    $d1.run -and -not $d2.run -and $d2.why -like '*no Nimbus Azure Boot entry*' -and -not $d3.run -and $d3.why -like '*Secure Boot*' -and -not $d4.run -and $d4.why -like '*Wi-Fi*' -and
        $d5.run -and -not $d6.run -and -not $d7.run -and $d7.why -like '*(NimbusAzureBootTestRun)*' -and $live -eq $false -and $gate -and $ok1 -and $ok2 -and $wired -and $winpeOk
}
Check 'Azure Boot test, the way back (29b, 30b): the boot image that loads from Azure finds the marker next to the job record, posts done without sign-in (model, firmware, chip, signing, seconds), puts the usual script back and marks the marker done before restarting into Windows; first boot sends back with the test seconds, or failed when WinPE never confirmed, once, then removes the marker' {
    $t0 = [datetime]'2026-11-13T20:00:00Z'
    $back = Get-NimbusAzureBootTestResult ([pscustomobject]@{ nonce = 'ab'; entry = 'Boot0003'; started = $t0.ToString('o'); done = $t0.AddSeconds(96).ToString('o') }) -Now $t0.AddMinutes(9)
    $fail = Get-NimbusAzureBootTestResult ([pscustomobject]@{ nonce = 'ab'; entry = 'Boot0003'; started = $t0.ToString('o') }) -Now $t0.AddSeconds(150)
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $bfn = { param($name) ($bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)).Extent.Text }
    $complete = & $bfn 'Complete-NimbusAzureBootTest'; $resume = & $bfn 'Resume-NimbusLocalJob'
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $c1 = $complete -match 'Invoke-NimbusApi ''POST'' "boot/azure-test/\$\(\$m\.nonce\)/done" \$body \$null' -and
        $complete.IndexOf('Restore-NimbusAzureBootScript') -gt $complete.IndexOf('/done') -and $complete.IndexOf('-NotePropertyName done') -gt $complete.IndexOf('Restore-NimbusAzureBootScript') -and
        $complete -match 'model = ' -and $complete -match 'firmware = ' -and $complete -match 'nic = ' -and $complete -match 'bootSigning = ' -and $complete -match 'seconds = \$seconds'
    $c2 = $resume.IndexOf('Complete-NimbusAzureBootTest $Local') -gt 0 -and $resume.IndexOf('Complete-NimbusAzureBootTest $Local') -lt $resume.IndexOf('Set-NimbusBootToWindows')
    $c3 = $fb -match "(?s)Get-NimbusAzureBootTestResult .{0,200}Send-FirstBootEvent 'firstboot' \`$null 'info' \`$null \`$r\.message \`$r\.data.{0,200}Remove-Item -LiteralPath \`$azureMarker"
    # Not confirmed here: no count (from the restart to first boot holds Windows setup, which is imaging time; laptop (31a)).
    $back.data.azureBootTest -eq 'back' -and $back.data.azureBootTestSeconds -eq 96 -and $fail.data.azureBootTest -eq 'failed' -and $fail.data.azureBootTestStage -eq 'notConfirmed' -and
        $null -eq $fail.data.azureBootTestSeconds -and $fail.data.ContainsKey('azureBootTestSeconds') -and $c1 -and $c2 -and $c3
}
Check 'Back in the boot image after Windows had the disk (0.9.20, IMG0001365): Windows'' setup, domain join, driver and Nimbus logs read from the disk with secrets cut, setup errors, crash dumps, ran or not since staging; each return counted and numbered apart; a loop (Windows silent between returns, or 6 returns) stops for IT; logs go up after the one-time start is set' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $bfn = { param($name) ($bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and ($n.Name -eq $name -or $n.Name -eq "global:$name") }, $true)).Extent.Text }
    $stub = -not (Get-Command Write-NimbusLog -ErrorAction SilentlyContinue)
    if ($stub) { function global:Write-NimbusLog([string] $Message, [string] $Level) { } }
    foreach ($f in 'Protect-NimbusBootLogText', 'Get-NimbusLocalRoot', 'Get-NimbusWindowsTrace', 'Add-NimbusBootReturn', 'Save-NimbusBootReturn', 'Test-NimbusBootLoop') { . ([scriptblock]::Create((& $bfn $f))) }
    $d = Join-Path $env:TEMP ('wtrace-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        # The join data short enough (80) that only its own rule cuts it, not the long-run one.
        $key = '123456-234567-345678-456789-567890-678901-789012-890123'; $blob = 'QUJD' * 20
        $files = [ordered]@{
            'Windows\Panther\setupact.log' = @('2026-11-19 18:36:01, Info [Setup] specialize started', "2026-11-19 18:36:02, Info key $key")
            'Windows\Panther\setuperr.log' = @('2026-11-19 18:38:10, Error [Shell Unattend] first', '', '2026-11-19 18:38:11, Error [DJOIN.EXE] Unattended Join: NetProvisionComputerAccount failed: 0x54b')
            'Windows\Panther\UnattendGC\setupact.log' = @("<AccountData>$blob</AccountData>", 'done')
            'Windows\debug\NetSetup.LOG' = @('NetpProvisionComputerAccount: Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123', 'NetpJoinDomain: status 0x0')
            'ProgramData\Nimbus\Logs\firstboot-setup-20261119.log' = @('upload https://x.blob.core.windows.net/c/x?sv=1&sig=SECRETSIG123&se=2 done')
            'Windows\Minidump\111926-01.dmp' = @('dump') }
        $t1 = [datetime]::SpecifyKind([datetime]'2026-11-19 18:30:00', 'Utc')
        foreach ($k in $files.Keys) {
            $p = Join-Path $d $k; New-Item -ItemType Directory -Force -Path (Split-Path $p) | Out-Null
            [IO.File]::WriteAllLines($p, [string[]]$files[$k]); [IO.File]::SetLastWriteTimeUtc($p, $t1.AddMinutes(8))
        }
        $out = Join-Path $d 'X\trace'
        $tr = Get-NimbusWindowsTrace -Root $d -OutDir $out -Since $t1 -NoRegistry -NoFirmware
        $names = @($tr.files | ForEach-Object { Split-Path $_ -Leaf })
        $all = (@($tr.files | ForEach-Object { [IO.File]::ReadAllText($_) }) -join "`n")
        $later = Get-NimbusWindowsTrace -Root $d -OutDir (Join-Path $d 'X\trace2') -Since $t1.AddHours(1) -NoRegistry -NoFirmware
        $empty = Get-NimbusWindowsTrace -Root (Join-Path $d 'none') -OutDir (Join-Path $d 'X\trace3') -NoRegistry -NoFirmware
        $c1 = $tr.ran -and $tr.lastWrite -eq $t1.AddMinutes(8) -and -not $later.ran -and -not $empty.ran -and $null -eq $empty.lastWrite -and
            (($names | Sort-Object) -join ',') -eq 'windows-domain-join-netsetup.log,windows-nimbus-firstboot-setup-20261119.log,windows-setup-setupact.log,windows-setup-setuperr.log,windows-setup-unattendgc-setupact.log' -and
            $all -notmatch [regex]::Escape($key) -and $all -notmatch 'SECRETSIG123' -and $all -notmatch 'abcdefghijklmnop' -and $all -notmatch 'QUJDQUJD' -and
            $all -match '\[BitLocker recovery key\]' -and $all -match '<AccountData>\[cut\]</AccountData>' -and $all -match 'sig=\[cut\]' -and $all -match 'specialize started' -and
            @($tr.errors).Count -eq 2 -and $tr.errors[-1] -like '*NetProvisionComputerAccount failed: 0x54b' -and @($tr.dumps).Count -eq 1 -and $tr.dumps[0] -like '111926-01.dmp (*' -and
            $tr.summary -like 'Windows ran on the disk after first boot was staged (last write 18:38 UTC)*last setup error: *0x54b*crash dumps: 111926-01.dmp*' -and
            $later.summary -like 'Windows had not run on the disk since first boot was staged*' -and -not $tr.startupRepair
        # Returns: counted beside the job record, with when Windows last wrote at the last one.
        $local = [pscustomobject]@{ Path = (Join-Path $d 'ProgramData\Nimbus\job.json') }
        $r1 = Add-NimbusBootReturn $local; Save-NimbusBootReturn $r1 $null
        $r2 = Add-NimbusBootReturn $local; Save-NimbusBootReturn $r2 $t1.AddMinutes(8)
        $r3 = Add-NimbusBootReturn $local
        $c2 = $r1.count -eq 1 -and $null -eq $r1.previousWindowsWrite -and $r2.count -eq 2 -and $null -eq $r2.previousWindowsWrite -and $r3.count -eq 3 -and $r3.previousWindowsWrite -eq $t1.AddMinutes(8) -and
            (Get-NimbusLocalRoot ([pscustomobject]@{ Path = '\\?\Volume{ab12}\ProgramData\Nimbus\job.json' })) -eq '\\?\Volume{ab12}\' -and (Get-NimbusLocalRoot ([pscustomobject]@{ Path = 'D:\ProgramData\Nimbus\job.json' })) -eq 'D:\'
        # A loop: Windows silent between two returns (or never ran), or 6 returns. Windows' own restarts with a stick left in are none.
        $a = $t1.AddMinutes(5); $b = $t1.AddMinutes(9)
        $c3 = -not (Test-NimbusBootLoop 1 $null $null) -and (Test-NimbusBootLoop 2 $null $null) -and -not (Test-NimbusBootLoop 2 $b $a) -and (Test-NimbusBootLoop 2 $a $a) -and
            -not (Test-NimbusBootLoop 3 $b $null) -and (Test-NimbusBootLoop 6 $b $a) -and -not (Test-NimbusBootLoop 5 $b $a)
        $resume = & $bfn 'Resume-NimbusLocalJob'; $sendLogs = & $bfn 'Send-NimbusLogs'
        $else = $resume.Substring($resume.IndexOf('Get-NimbusWindowsTrace'))
        # The restart into Windows (not the broken-setup path, which never sets the one-time start).
        $back = $resume.Substring($resume.IndexOf("if (`$Local.stage -eq 'firstboot' -and -not `$test)"))
        $c4 = $resume -match '\$ret = Add-NimbusBootReturn \$Local' -and $resume -match '\$global:Nimbus\.Seq = \[int\]\$Local\.seq - 500 \+ \[Math\]::Min\(20 \* \(\$ret\.count - 1\), 180\)' -and
            $back.IndexOf('[void](Set-NimbusBootToWindows)') -gt 0 -and $back.IndexOf('[void](Set-NimbusBootToWindows)') -lt $back.IndexOf('Send-NimbusLogs -Extra') -and
            $else -match "(?s)if \(\`$loop\) \{.*Send-NimbusEvent 'boot' \`$null 'failed' \`$null \`$reason.*Wait-ForIT \`$reason 'Restarting into Windows'" -and
            $else -match 'Test-NimbusBootLoop \$ret\.count \$write \$ret\.previousWindowsWrite' -and $sendLogs -match 'param\(\[string\[\]\] \$Extra'
        $c1 -and $c2 -and $c3 -and $c4
    }
    finally {
        Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue
        if ($stub) { Remove-Item function:global:Write-NimbusLog -ErrorAction SilentlyContinue }
    }
}
Check 'Windows'' own setup cut off (0.9.20, lab reproduction of IMG0001365: SetupPhase 4, SystemSetupInProgress 1, ChildCompletion setup.exe 1, then "Windows installation cannot proceed"): the job''s engine bootstrap takes over first (a stick''s own is older); the boot image never sends the device back into it; it images it again in the same job once by itself, a second time waits for IT; a setup that finished its part is left alone' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $bfn = { param($name) ($bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and ($n.Name -eq $name -or $n.Name -eq "global:$name") }, $true)).Extent.Text }
    foreach ($f in 'ConvertFrom-NimbusRegQuery', 'Test-NimbusWindowsSetupBroken', 'Get-NimbusLocalRoot', 'Add-NimbusBootReturn', 'Save-NimbusBootReturn', 'Test-NimbusBootLoop') { . ([scriptblock]::Create((& $bfn $f))) }
    # reg.exe's own lines, as Setup's command prompt showed them on the broken lab VM.
    $reg = ConvertFrom-NimbusRegQuery @('', 'HKEY_LOCAL_MACHINE\OFF\Setup', '    SetupPhase    REG_DWORD    0x4', '    SystemSetupInProgress    REG_DWORD    0x1', '    OOBEInProgress    REG_DWORD    0x1',
        '    CmdLine    REG_SZ    oobe\windeploy.exe', '    OsLoaderPath    REG_SZ    \') @('SetupPhase', 'SystemSetupInProgress', 'OOBEInProgress', 'CmdLine')
    $child = ConvertFrom-NimbusRegQuery @('HKEY_LOCAL_MACHINE\OFF\Setup\Status\ChildCompletion', '    setup.exe    REG_DWORD    0x1') @('setup.exe')
    $cut = @{ ran = $true; errors = @(); setup = [ordered]@{ SetupPhase = '0x4'; SystemSetupInProgress = '0x1'; OOBEInProgress = '0x1'; ChildSetup = '0x1' } }
    $done = @{ ran = $true; errors = @(); setup = [ordered]@{ SetupPhase = '0x4'; SystemSetupInProgress = '0x1'; ChildSetup = '0x3' } }
    $failed = @{ ran = $true; setup = @{}; errors = @('2026-11-19 15:33:31, Error [windeploy.exe] Failure occured during online installation; cannot complete installation. Err = 0x8007001F') }
    $c1 = $reg.Count -eq 4 -and $reg.SetupPhase -eq '0x4' -and $reg.CmdLine -eq 'oobe\windeploy.exe' -and $child['setup.exe'] -eq '0x1' -and
        (Test-NimbusWindowsSetupBroken $cut).broken -and (Test-NimbusWindowsSetupBroken $cut).why -like '*cut off part way (setup phase 0x4)*' -and
        -not (Test-NimbusWindowsSetupBroken $done).broken -and (Test-NimbusWindowsSetupBroken $failed).broken -and
        -not (Test-NimbusWindowsSetupBroken @{ ran = $false; errors = @(); setup = $cut.setup }).broken -and -not (Test-NimbusWindowsSetupBroken $null).broken
    # The return itself, Resume-NimbusLocalJob as written, with the device's side stood in.
    . ([scriptblock]::Create((& $bfn 'Resume-NimbusLocalJob')))
    $d = Join-Path $env:TEMP ('broken-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force (Join-Path $d 'ProgramData\Nimbus') | Out-Null
    $sent = New-Object System.Collections.Generic.List[object]; $calls = New-Object System.Collections.Generic.List[string]
    function Write-NimbusLog { }
    function Invoke-NimbusJobApi { param($m, $p) @{ engine = @{ version = '0.14.22'; manifestUrl = 'https://x.test/m.json'; manifestSha256 = 'ab' } } }
    function Update-NimbusBootstrap { param($h) $calls.Add("update:$($h.engine.version)") }
    function Complete-NimbusAzureBootTest { $null }
    function Get-NimbusWindowsTrace { $cut + @{ lastWrite = [datetime]::UtcNow; files = @(); dumps = @(); blueScreen = ''; startupRepair = $false; summary = 'Windows ran on the disk' } }
    function Send-NimbusEvent { param($phase, $step, $status, $pct, $msg, $data) $sent.Add(@{ status = $status; msg = $msg; data = $data }) }
    function Send-NimbusLogs { param($Extra) $calls.Add('logs'); $true }
    function Set-NimbusBootToWindows { $calls.Add('bootnext'); $true }
    function Set-NimbusSplash { param($p) $calls.Add("splash:$($p.title)") }
    function Wait-ForIT { param($r, $t) $calls.Add("wait:$t"); 'retry' }
    function Stop-NimbusCancelledJob { $calls.Add('stop') }
    $global:Nimbus = @{ ApiBases = @('https://x.test/api'); ApiIndex = 0; LogFile = (Join-Path $d 'X\nimbus.log'); Seq = 0 }
    try {
        $script:reimaged = 0
        $l1 = [pscustomobject]@{ Path = (Join-Path $d 'ProgramData\Nimbus\job.json'); stage = 'firstboot'; jobId = 'j1'; jobToken = 't'; apiBase = 'https://x.test/api'; seq = 1100; stagedAt = (Get-Date).AddMinutes(-5).ToUniversalTime().ToString('o') }
        $r1 = Resume-NimbusLocalJob $l1
        $first = $sent.ToArray(); $firstCalls = $calls.ToArray(); $re1 = $script:reimaged
        $sent.Clear(); $calls.Clear(); $script:reimaged = 0
        $l2 = [pscustomobject]@{ Path = (Join-Path $d 'ProgramData\Nimbus\job.json'); stage = 'firstboot'; jobId = 'j1'; jobToken = 't'; apiBase = 'https://x.test/api'; seq = 3200; reimaged = 1 }
        $r2 = Resume-NimbusLocalJob $l2
        $second = $sent.ToArray(); $secondCalls = $calls.ToArray(); $re2 = $script:reimaged
    }
    finally { $script:reimaged = 0; Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
    $c2 = $r1 -eq 'resume' -and $re1 -eq 1 -and $firstCalls[0] -eq 'update:0.14.22' -and $secondCalls[0] -eq 'update:0.14.22' -and $l1.stage -eq 'winpe' -and $firstCalls -notcontains 'bootnext' -and $firstCalls -contains 'logs' -and @($firstCalls | Where-Object { $_ -like 'wait:*' }).Count -eq 0 -and
        $first.Count -eq 2 -and $first[0].data.setupBroken -and $first[0].msg -like '*cut off part way*"Windows installation cannot proceed". Imaging this device again from the start' -and
        $first[1].msg -like "Imaging this device again from the start: Windows' own setup was interrupted*" -and $first[1].data.reimage -eq 1 -and $firstCalls -contains 'splash:Imaging this device again' -and
        $r2 -eq 'resume' -and $re2 -eq 2 -and $secondCalls -contains 'wait:Imaging this device again' -and $secondCalls -notcontains 'bootnext' -and
        @($second | Where-Object { $_.status -eq 'failed' -and $_.msg -like "Windows' own setup broke again after this device was imaged again*Retry images it again*" }).Count -eq 1
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $c3 = $src -match 'reimaged = \[int\]\$Context\.Reimaged' -and $boot -match 'Reimaged = \[int\]\$script:reimaged'
    $c1 -and $c2 -and $c3
}
Check 'Windows setup beacon (0.14.22, IMG0001365): the unattend''s specialize pass runs Send-NimbusSetupBeacon.ps1 first (the staged engine''s, through cmd.exe), which posts "Windows started its own setup" with the job''s token, numbered below first boot and apart each time; no network costs it seconds and never fails setup' {
    $cmd = Get-NimbusSetupBeaconCommand '0.14.22'
    $x = [xml](New-NimbusUnattend -ComputerName 'LAB-X1' -SetupBeaconCommand $cmd -OfflineJoinBlob 'QUJD')
    $ns = New-Object Xml.XmlNamespaceManager $x.NameTable; $ns.AddNamespace('u', 'urn:schemas-microsoft-com:unattend')
    $run = $x.SelectSingleNode("//u:settings[@pass='specialize']/u:component[@name='Microsoft-Windows-Deployment']/u:RunSynchronous/u:RunSynchronousCommand", $ns)
    $plain = [xml](New-NimbusUnattend -ComputerName 'LAB-X1')
    $tooLong = $false; try { New-NimbusUnattend -ComputerName 'LAB-X1' -SetupBeaconCommand ('x' * 260) | Out-Null } catch { $tooLong = $true }
    $badVer = $false; try { Get-NimbusSetupBeaconCommand '0.14.22 & del' | Out-Null } catch { $badVer = $true }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $name = [regex]::Match($src, '(?s)\$xml = New-NimbusUnattend -ComputerName \$name.*?\n    \$panther').Value
    $stage = [regex]::Match($src, '(?s)function Invoke-StepStageFirstBoot.*?\n}').Value
    $files = @((Get-Content (Join-Path $repo 'engine\engine.json') -Raw | ConvertFrom-Json).files)
    $c1 = $cmd -eq 'cmd.exe /c powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%ProgramData%\Nimbus\Engine\0.14.22\Send-NimbusSetupBeacon.ps1"' -and
        $run -and $run.Order -eq '1' -and $run.Path -eq $cmd -and $x.SelectSingleNode("//u:settings[@pass='specialize']/u:component[@name='Microsoft-Windows-UnattendedJoin']", $ns) -and
        -not $plain.SelectSingleNode("//u:component[@name='Microsoft-Windows-Deployment']", $ns) -and $tooLong -and $badVer -and
        $name -match "-SetupBeaconCommand \`$\(if \(\[bool\]\(Get-NimbusParam \`$Step 'setupBeacon' \`$true\)\) \{ Get-NimbusSetupBeaconCommand \`$Context\.EngineVersion \}\)" -and
        $stage.IndexOf('$job.stagedAt = (Get-Date).ToUniversalTime()') -gt $stage.IndexOf("`$job.stage = 'firstboot'") -and $stage.IndexOf("`$job.stage = 'firstboot'") -gt 0 -and
        $stage.IndexOf('$job.stagedAt') -lt $stage.LastIndexOf('ConvertTo-Json -Depth 20') -and $files -contains 'Send-NimbusSetupBeacon.ps1'
    # The script itself, as Windows runs it, against a stand-in service on this machine.
    $d = Join-Path $env:TEMP ('beacon-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    try {
        [IO.File]::WriteAllText("$d\job.json", (@{ apiBase = "http://127.0.0.1:$port/api/v1/"; jobId = 'job1'; jobToken = 'tok-beacon-1'; seq = 2000 } | ConvertTo-Json))
        $script = Join-Path $repo 'engine\Send-NimbusSetupBeacon.ps1'
        $start = { param([int] $Tries, [int] $Timeout) Start-Process powershell.exe -PassThru -WindowStyle Hidden -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$script`"",
            '-JobFile', "`"$d\job.json`"", '-LogFile', "`"$d\beacon.log`"", '-Tries', $Tries, '-TimeoutSec', $Timeout, '-PauseSec', '1') }
        $serve = {
            $until = (Get-Date).AddSeconds(30)
            while (-not $l.Pending()) { if ((Get-Date) -gt $until) { return $null }; Start-Sleep -Milliseconds 100 }
            $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 10000
            $buf = New-Object byte[] 65536; $got = New-Object IO.MemoryStream; $text = ''
            do { $n = $s.Read($buf, 0, $buf.Length); $got.Write($buf, 0, $n); $text = [Text.Encoding]::UTF8.GetString($got.ToArray()) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
            $len = 0; if ($text -match '(?i)Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
            $head = $text.IndexOf("`r`n`r`n") + 4
            while (($got.Length - $head) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $got.Write($buf, 0, $n) }
            $text = [Text.Encoding]::UTF8.GetString($got.ToArray())
            $ok = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: 2`r`nConnection: close`r`n`r`n{}")
            $s.Write($ok, 0, $ok.Length); $s.Flush(); $c.Close()
            return @{ line = ($text -split "`r`n")[0]; auth = [regex]::Match($text, '(?im)^Authorization:\s*(.+?)\r?$').Groups[1].Value; body = ($text.Substring($head) | ConvertFrom-Json) }
        }
        $p1 = & $start 2 8; $q1 = & $serve; $null = $p1.WaitForExit(30000)
        $p2 = & $start 2 8; $q2 = & $serve; $null = $p2.WaitForExit(30000)
        $l.Stop()
        $t0 = Get-Date; $p3 = & $start 2 2; $null = $p3.WaitForExit(40000); $secs = ((Get-Date) - $t0).TotalSeconds
        $log = [IO.File]::ReadAllText("$d\beacon.log")
        $c2 = $q1 -and $q1.line -eq 'POST /api/v1/job/job1/event HTTP/1.1' -and $q1.auth -eq 'Bearer tok-beacon-1' -and $q1.body.seq -eq 1700 -and $q1.body.phase -eq 'firstboot' -and
            $q1.body.step -eq 'windows-start' -and $q1.body.status -eq 'info' -and $q1.body.message -eq 'Windows started its own setup (specialize pass)' -and $q1.body.data.pass -eq 'specialize' -and
            $q1.body.data.times -eq 1 -and $p1.ExitCode -eq 0 -and
            $q2 -and $q2.body.seq -eq 1710 -and $q2.body.message -eq 'Windows started its own setup again (specialize pass, 2 times)' -and $p2.ExitCode -eq 0 -and
            $p3.HasExited -and $p3.ExitCode -eq 0 -and $secs -lt 25 -and $log -match 'ServiceNow not reached; Windows setup goes on' -and $log -notmatch 'tok-beacon-1' -and
            [IO.File]::ReadAllText("$d\setup-beacon.txt").Trim() -eq '3'
        $c1 -and $c2
    }
    finally { try { $l.Stop() } catch { }; Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Recovery loader: wimboot first (the four files from the ISO''s own folder, each named), the whole ISO by sanboot only when a wimboot download fails' {
    $s = New-NimbusLoaderScript 'https://x.test/boot/2023/nimbus-boot.iso'
    $lines = @($s -split "`n")
    $at = { param([string] $Line) [array]::IndexOf($lines, $Line) }
    $f = 'https://x.test/boot/2023'
    $order = @('dhcp || goto nonet', 'imgfree', "kernel $f/wimboot gui || goto san", "initrd $f/bootx64.efi bootx64.efi || goto san", "initrd $f/BCD BCD || goto san",
        "initrd $f/boot.sdi boot.sdi || goto san", "initrd $f/boot.wim boot.wim || goto san", 'boot || goto san', ':san', 'sanboot --no-describe https://x.test/boot/2023/nimbus-boot.iso || goto nolink', ':nonet', ':nolink')
    $pos = @($order | ForEach-Object { & $at $_ })
    $sorted = $true; for ($i = 1; $i -lt $pos.Count; $i++) { if ($pos[$i] -le $pos[$i - 1]) { $sorted = $false } }
    # Between :san and sanboot the half-loaded wimboot files are freed; nothing but dhcp may jump past wimboot.
    $san = & $at ':san'
    $q = New-NimbusLoaderScript 'https://x.test/b/n.iso?v=2'
    $pos[0] -gt 0 -and $sorted -and $lines[0] -eq '#!ipxe' -and ($lines[($san + 1)..($pos[9] - 1)] -contains 'imgfree') -and
        @($lines | Where-Object { $_ -match '^(kernel|initrd|boot)\b' -and $_ -notmatch '\|\| goto san$' }).Count -eq 0 -and
        @($lines | Where-Object { $_ -match '^sanboot ' }).Count -eq 1 -and @($lines | Where-Object { $_ -eq 'goto retry' }).Count -eq 2 -and
        $s -notmatch [char]0x2014 -and $s -notmatch "`r" -and
        $q -match '(?m)^kernel https://x\.test/b/wimboot gui ' -and $q -match '(?m)^sanboot --no-describe https://x\.test/b/n\.iso\?v=2 '
}
Check 'Recovery loader: wired in (installed only with NimbusRecoveryLoader, after the resume record, never stopping imaging; removed after bcdboot) and shipped in the engine package' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $part = [regex]::Match($src, '(?s)function Invoke-StepPartition.*?\n}').Value
    $apply = [regex]::Match($src, '(?s)function Invoke-StepWindowsApply.*?\n}').Value
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $pinOk = @('shimx64.efi', 'ipxe.efi' | Where-Object { $src -match ("'$_' = '" + (Get-FileHash (Join-Path $repo "engine\ipxe\$_")).Hash.ToLower() + "'") }).Count -eq 2
    $inst = [regex]::Match($src, '(?s)function Install-NimbusRecoveryLoader.*?\n}').Value
    # Durable before a power cut (IMG0001155: the EFI partition was empty after one): write-through files, then the volume flushed.
    $inst -match [regex]::Escape('[IO.FileOptions]::WriteThrough') -and $inst -match [regex]::Escape('$fs.Flush($true)') -and $inst -notmatch 'Copy-Item|WriteAllText' -and
        $part.IndexOf('Sync-NimbusVolumes $Context') -gt $part.IndexOf('Install-NimbusRecoveryLoader') -and
    $part.IndexOf('Install-NimbusRecoveryLoader') -gt $part.IndexOf('Save-NimbusResumeRecord $Context') -and
        $part -match [regex]::Escape("[string]`$Context.Variables['NimbusRecoveryLoader'] -match '^(true|1|yes)$'") -and
        $part -match "catch \{ & \`$Context\.Log `"Recovery loader not installed: .*'WARN' \}" -and
        $apply.IndexOf('Remove-NimbusRecoveryLoader') -gt $apply.IndexOf('bcdboot.exe') -and
        @($spec.files) -contains 'ipxe/shimx64.efi' -and @($spec.files) -contains 'ipxe/ipxe.efi' -and @($spec.features) -contains 'recovery-loader' -and $pinOk
}
Check 'Server kit: every file engine.json lists travels in the kit (Build-NimbusServer.ps1 copies only the folders it names; 0.1.88 left engine\ipxe out)' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $build = [IO.File]::ReadAllText((Join-Path $repo 'server\Build-NimbusServer.ps1'))
    $prefixes = @($spec.sources.PSObject.Properties.Name)
    $missing = @(@($spec.files) | Where-Object { $f = $_; -not @($prefixes | Where-Object { $f.StartsWith($_) }).Count } | Where-Object {
        $dir = Split-Path ($_ -replace '/', '\') -Parent
        $key = $(if ($dir) { "engine\$dir\*" } else { 'engine\*' })
        -not $build.Contains("'$key' = '$((Split-Path ('engine\' + ($_ -replace '/', '\')) -Parent))'")
    })
    $missing.Count -eq 0 -and @($spec.files) -contains 'ipxe/shimx64.efi'
}
Check 'Intune check-in time: ConnInfo''s local time marked Z becomes real UTC (laptop, 2026-10-29); other text comes back as it is' {
    $want = ([datetime]::new(2026, 10, 29, 13, 53, 2, [DateTimeKind]::Local)).ToUniversalTime().ToString('o')
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $sync = [regex]::Match($src, '(?s)function Get-NimbusIntuneSync.*?\n}').Value
    ((ConvertFrom-NimbusDmTime '20261029T135302Z') -eq $want) -and ((ConvertFrom-NimbusDmTime '20261029T135302') -eq $want) -and
        ((ConvertFrom-NimbusDmTime '2026-10-29T18:53:02.0000000Z') -eq '2026-10-29T18:53:02.0000000Z') -and
        $sync -match [regex]::Escape('$when = ConvertFrom-NimbusDmTime ([string]$ci.ServerLastSuccessTime)')
}
Check 'Intune check-in after Ready: found on the third read with one sync asked for; never seen gives up after its minutes, asking again' {
    $n = @{ probe = 0; nudge = 0 }
    $ok = Wait-NimbusIntuneCheckIn -Minutes 1 -PollSeconds 0.05 -Probe { $n.probe++; @{ synced = ($n.probe -ge 3); when = $(if ($n.probe -ge 3) { '2026-10-29T18:40:00Z' }) } }.GetNewClosure() -Nudge { $n.nudge++ }.GetNewClosure()
    $first = @{ probe = $n.probe; nudge = $n.nudge }
    $n.probe = 0; $n.nudge = 0
    $w = [Diagnostics.Stopwatch]::StartNew()
    $none = Wait-NimbusIntuneCheckIn -Minutes 0.01 -PollSeconds 0.05 -NudgeSeconds 0 -Probe { $n.probe++; @{ synced = $false } }.GetNewClosure() -Nudge { $n.nudge++ }.GetNewClosure()
    $ok.synced -and $ok.when -eq '2026-10-29T18:40:00Z' -and $first.probe -eq 3 -and $first.nudge -eq 1 -and
        -not $none.synced -and $none.minutes -eq 0.01 -and $n.nudge -ge 2 -and $n.nudge -eq $n.probe -and $w.Elapsed.TotalSeconds -lt 5
}
Check 'Intune check-in: Ready does not wait for it by default (syncMinutes 0: one sync asked, checked after the other waits, handed to the ready watch); syncMinutes above 0 still makes it a ready check' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $g = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $handOff = $g.IndexOf('if ($checkInLater) {')
    $g -match "Get-NimbusParam \`$Step 'syncMinutes' 0\)" -and $g -notmatch "'syncMinutes' 15" -and
        $g -match [regex]::Escape('else { Start-NimbusIntuneSync; $checkInLater = $true }') -and
        # Checked after the Office, late drivers and domain waits, before the checks are judged; the file only when not checked in yet.
        $handOff -gt $g.IndexOf('Wait-NimbusOffice') -and $handOff -gt $g.IndexOf('Get-NimbusDomainState') -and $handOff -lt $g.IndexOf('$failed = @($checks.Keys') -and
        $g -match [regex]::Escape('if ($sync.synced) { $checks.intuneSync = $true }') -and $g -match "else \{ \[IO\.File\]::WriteAllText\(\`$checkInFile" -and
        $g.IndexOf('Remove-Item $checkInFile') -gt 0 -and $g.IndexOf('Remove-Item $checkInFile') -lt $g.IndexOf('Get-NimbusJoinState') -and
        # The ready watch confirms it after the Ready event, inside the token's 15 minutes, before reporting ends; cleanup removes the file.
        $rw.IndexOf("Join-Path `$root 'intune-checkin.json'") -gt $rw.IndexOf("Send-WatchEvent 'succeeded' 100") -and
        $rw.IndexOf('Wait-NimbusIntuneCheckIn -Minutes $mins') -lt $rw.LastIndexOf('Wait-WatchOutbox') -and
        $rw -match [regex]::Escape('[math]::Min(14,') -and $rw -match "intuneCheckIn = 'missing'" -and $rw -match "intuneCheckIn = 'ok'" -and
        $rw -match [regex]::Escape("(Join-Path `$root 'local-admin.json'), (Join-Path `$root 'intune-checkin.json')")
}
Check 'Intune device ID: only a real ID is reported (EntDMID reads 0 until Intune assigns one); the after-Ready check-in event carries it' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $js = [regex]::Match($src, '(?s)function Get-NimbusJoinState.*?\n}').Value
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $m = [regex]::Match($js, "\[string\]\`$dm\.EntDMID -match '([^']+)'")
    $m.Success -and ('0' -notmatch $m.Groups[1].Value) -and ('' -notmatch $m.Groups[1].Value) -and ('aa09ebef-6e3d-40f4-911a-4f10aa2b1e6b' -match $m.Groups[1].Value) -and
        $js -notmatch [regex]::Escape('if ($dm -and $dm.EntDMID)') -and
        $rw -match [regex]::Escape('if ($js.intuneDeviceId) { $data.intuneDeviceId = $js.intuneDeviceId }')
}
Check 'Entra join after Ready: both check-in events record what Windows shows (a real hybrid device was not Entra joined at Ready); the Ready line names only the IDs Windows has' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $g = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $idsLine = [regex]::Match($g, '(?m)^\s*\$ids = .*$').Value
    # The Ready line's ID list, run as written: no Intune ID and an Entra ID gives only the Entra one; neither gives nothing.
    $one = & ([scriptblock]::Create("`$join = @{ intuneDeviceId = ''; entraDeviceId = 'e1' }; $idsLine; if (`$ids) { `$ids = `"; `$ids`" }; `$ids"))
    $none = & ([scriptblock]::Create("`$join = @{ intuneDeviceId = ''; entraDeviceId = '' }; $idsLine; if (`$ids) { `$ids = `"; `$ids`" }; `$ids"))
    $one -eq '; Entra device e1' -and [string]::IsNullOrEmpty($none) -and
        @([regex]::Matches($rw, [regex]::Escape('$data.entraJoined = [bool]$js.entra'))).Count -eq 2 -and $rw -match "not Microsoft Entra joined yet" -and
        $src -notmatch 'Entra join follows by itself' -and $src -notmatch 'comes later with Entra Connect'
}
Check 'Enrollment: the staged package goes in at first boot under the device name, once; a failing one is tried 3 times and given up but kept (0.14.41)' {
    $root = Join-Path $env:TEMP ('nimbus-enroll-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $root | Out-Null
    $ev = New-Object System.Collections.Generic.List[object]
    $ctx = @{ Event = { param($ph, $st, $status, $pc, $msg, $data) $ev.Add(@{ step = $st; status = $status; message = $msg }) }.GetNewClosure() }
    $calls = @{ n = 0; fail = $false }
    function global:Install-ProvisioningPackage { param($PackagePath, [switch] $ForceInstall, [switch] $QuietInstall, $LogsDirectoryPath) $calls.n++; if ($calls.fail) { throw 'The package is not valid' } }
    try {
        Set-Content (Join-Path $root 'enroll.ppkg') 'pkg'; Set-Content (Join-Path $root 'pending.json') '{"step":"s7","attempts":0}'
        $ok = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0
        $again = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0
        $first = $calls.n
        Set-Content (Join-Path $root 'enroll.ppkg') 'pkg'; Set-Content (Join-Path $root 'pending.json') '{"step":"s7","attempts":0}'; $calls.fail = $true
        $bad = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0
        $kept = Get-NimbusEnrollmentPending -Root $root
        $later = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0
        $ok -eq $true -and $null -eq $again -and $first -eq 1 -and $bad -eq $false -and $calls.n -eq 4 -and (Test-Path (Join-Path $root 'enroll.ppkg')) -and
            $kept.gaveUp -and $kept.attempts -eq 3 -and $kept.staged -and $null -eq $later -and
            @($ev | Where-Object { $_.step -eq 's7' -and $_.status -eq 'succeeded' -and $_.message -like 'Enrollment package applied in Windows as*' }).Count -eq 1 -and
            @($ev | Where-Object { $_.status -eq 'info' -and $_.message -like '*try 3 of 3*' }).Count -eq 1
    } finally { Remove-Item function:global:Install-ProvisioningPackage -ErrorAction SilentlyContinue }
}
Check 'Enrollment with no network ((83e) case 7, 0.14.41): each try waits for the network first, then joins; -Again gives a kept package 3 new tries; removed once done' {
    $root = Join-Path $env:TEMP ('nimbus-enroll-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $root | Out-Null
    $ev = New-Object System.Collections.Generic.List[object]; $said = New-Object System.Collections.Generic.List[string]
    $ctx = @{ ApiBase = 'https://sn.invalid/api'; Variables = @{}; Event = { param($ph, $st, $status, $pc, $msg, $data) $ev.Add(@{ step = $st; status = $status; message = $msg }) }.GetNewClosure()
        Splash = { param($patch) $said.Add([string]$patch.detail) }.GetNewClosure() }
    $net = @{ upAfter = 3; asked = 0 }
    $reach = { param($b) $net.asked++; $net.asked -gt $net.upAfter }.GetNewClosure()
    $calls = @{ n = 0; fail = $false; askedWhenDown = 0 }
    function global:Install-ProvisioningPackage { param($PackagePath, [switch] $ForceInstall, [switch] $QuietInstall, $LogsDirectoryPath) $calls.n++; if ($calls.fail) { throw 'No connection to Microsoft Entra' } }
    function global:Repair-NimbusNetwork { 'repaired' }
    try {
        Set-Content (Join-Path $root 'enroll.ppkg') 'pkg'; Set-Content (Join-Path $root 'pending.json') '{"step":"s7","attempts":0}'
        # The network answers on the 4th look: the try waits for it, then applies once.
        $ok = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0 -Reachable $reach -PollSeconds 0
        $s1 = Get-NimbusEnrollmentPending -Root $root
        $waitSaid = @($ev | Where-Object { $_.status -eq 'info' -and $_.message -like 'No network for the Microsoft Entra join yet; waiting up to 10 minutes for it before try 1' }).Count
        $backSaid = @($ev | Where-Object { $_.status -eq 'info' -and $_.message -like 'The network is back after * s; joining Microsoft Entra now' }).Count
        # Given up with the network down and NimbusJoinNetworkMinutes 0 (no wait): kept; a normal start leaves it, -Again tries 3 more.
        Set-Content (Join-Path $root 'pending.json') '{"step":"s7","attempts":0}'; $calls.fail = $true; $calls.n = 0; $ctx.Variables['NimbusJoinNetworkMinutes'] = '0'
        $bad = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0 -Reachable { $false }
        $none = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0 -Reachable { $false }
        $calls.fail = $false
        $again = Invoke-NimbusPendingEnrollment $ctx -Root $root -RetrySeconds 0 -Again -Reachable { $true }
        $s2 = Get-NimbusEnrollmentPending -Root $root
        $had = Remove-NimbusEnrollmentPackage -Root $root
        $gone = -not (Test-Path (Join-Path $root 'enroll.ppkg')) -and -not (Test-Path (Join-Path $root 'pending.json'))
        $twice = Remove-NimbusEnrollmentPackage -Root $root
        $ok -eq $true -and $s1.applied -and $s1.appliedAt -and -not $s1.gaveUp -and $s1.staged -and $waitSaid -eq 1 -and $backSaid -eq 1 -and $net.asked -eq 4 -and
            @($said | Where-Object { $_ -like 'Waiting for the network to join Microsoft Entra*' }).Count -eq 1 -and
            $bad -eq $false -and $null -eq $none -and $calls.n -eq 4 -and $again -eq $true -and $s2.applied -and -not $s2.gaveUp -and $s2.attempts -eq 1 -and
            $had -eq $true -and $gone -and $twice -eq $false
    } finally { Remove-Item function:global:Install-ProvisioningPackage, function:global:Repair-NimbusNetwork -ErrorAction SilentlyContinue; Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Ready check ((83e) case 7, 0.14.41): a kept package with no join goes in again once per ready check (at once when given up, 5 min after an apply), never while a join shows; the join removes it' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $loop = [regex]::Match($src, "(?s)        \`$from = Get-Date; \`$until = \`$from\.AddMinutes\(\[int\]\(Get-NimbusParam \`$Step 'joinMinutes' 15\)\).*?off the disk' \} \}").Value
    $run = {
        param([hashtable] $Pend, [int] $JoinAfterAgain = 1, [bool] $EntraOnly = $false, [double] $AgainMinutes = 5)
        $r = @{ again = 0; done = 0; looks = 0 }
        $Context = @{ Log = { param($m) }; EnrollmentState = { $Pend }.GetNewClosure(); EnrollAgain = { $r.again++ }.GetNewClosure(); EnrollmentDone = { $r.done++; $true }.GetNewClosure() }
        $Step = @{ id = 's18' }; $hybrid = $false
        function Get-NimbusParam($S, $Name, $Default) { if ($Name -eq 'joinMinutes') { 0 } elseif ($Name -eq 'joinAgainMinutes') { $AgainMinutes } else { $Default } }
        function Get-NimbusJoinState { $r.looks++; if ($EntraOnly) { return @{ entra = $true; intune = $false } }; $j = ($r.again -ge $JoinAfterAgain -and $JoinAfterAgain -gt 0); @{ entra = $j; intune = $j } }
        function Send-NimbusWaitBeat { }
        function Start-Sleep { }
        . ([scriptblock]::Create($loop))
        $r.joined = [bool]($join.entra -and $join.intune); $r
    }
    $gaveUp = & $run @{ staged = $true; gaveUp = $true; applied = $false }
    $recent = & $run @{ staged = $true; applied = $true; appliedAt = (Get-Date).ToUniversalTime().AddMinutes(-1).ToString('o') }
    $old = & $run @{ staged = $true; applied = $true; appliedAt = (Get-Date).ToUniversalTime().AddMinutes(-6).ToString('o') }
    $under = & $run @{ staged = $true; gaveUp = $true } -EntraOnly $true
    $nopkg = & $run @{ staged = $false; gaveUp = $true }
    $once = & $run @{ staged = $true; gaveUp = $true } -JoinAfterAgain 0 -AgainMinutes 0.0005
    $loop.Length -gt 500 -and
        $gaveUp.again -eq 1 -and $gaveUp.joined -and $gaveUp.done -eq 1 -and
        $recent.again -eq 0 -and -not $recent.joined -and $recent.done -eq 0 -and
        $old.again -eq 1 -and $old.joined -and
        $under.again -eq 0 -and $nopkg.again -eq 0 -and
        $once.again -eq 1 -and -not $once.joined -and $once.done -eq 0
}
Check 'Enrollment package off the disk at Ready and when a job ends without it; the Windows setup milestone is queued even when ServiceNow is out (0.14.41, IMG0001496)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $secrets = [regex]::Match($fb, '(?s)function Remove-JobSecrets \{.*?\n\}').Value
    $ready = [regex]::Match($fb, '(?s)\$job\.firstbootDone = \$true.{0,400}').Value
    $setup = [regex]::Match($fb, "(?s)if \(Set-SplashStart -Attempts 2\).{0,1400}").Value
    $milestone = $setup.IndexOf("Send-FirstBootEvent 'firstboot' 'windows-setup'")
    $secrets -match 'Remove-NimbusEnrollmentPackage' -and $ready -match 'Remove-NimbusEnrollmentPackage' -and $milestone -gt 0 -and
        # The milestone is outside the try that holds the start time call: its own try comes after that one's catch.
        $setup.IndexOf("catch { Write-FirstBootLog `"Splash start time not set yet") -gt 0 -and $setup.IndexOf("catch { Write-FirstBootLog `"Splash start time not set yet") -lt $milestone
}
Check 'Screen: "Joined to Microsoft Entra" waits after the boot image stages the package and is ticked (or marked bad) by the ready check (0.14.41, IMG0001497)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $ppkg = [regex]::Match($src, '(?s)function Invoke-StepProvisioningPackage.*?\n}').Value
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $staged = [regex]::Match($ppkg, '(?s)Enrollment package checked and staged.{0,300}').Value
    $staged -match "GateIcon = 'wait'" -and $staged -match "GateDetail = 'Joins at first boot" -and
        $gate -match "Set-NimbusGateRow \`$Context 'joined' \`$\(if \(\`$joinedOk\) \{ 'ok' \} else \{ 'bad' \}\)" -and
        $gate.IndexOf("Set-NimbusGateRow `$Context 'joined'") -gt $gate.IndexOf('$EnrollmentDone')
}
Check 'Ready check: Entra join read from dsregcmd (joined, tenant; not joined; domain joined), and the real dsregcmd here parses' {
    $yes = ConvertFrom-NimbusDsreg @('+------+', '| Device State |', '             AzureAdJoined : YES', '          EnterpriseJoined : NO', '              DomainJoined : NO', '                TenantName : Contoso Ltd')
    $no = ConvertFrom-NimbusDsreg @('             AzureAdJoined : NO', '              DomainJoined : YES')
    $here = Get-NimbusJoinState
    $yes.entra -and $yes.tenant -eq 'Contoso Ltd' -and -not $yes.domain -and -not $no.entra -and $no.domain -and $here.Contains('entra') -and $here.Contains('intune') -and
        $here.Contains('intuneDeviceId') -and $here.Contains('entraDeviceId') -and -not $here.intune
}
Check 'BIOS: tried without a password first; the stored one only when the BIOS refuses, never fetched when not needed; both reasons when both fail' {
    # A stand-in BIOS: refuses any call that does not carry its own password ($null = no password set on this device).
    $device = { param($has) { param($pw) if ($has -and $pw -ne $has) { throw "returned 'Access Denied'" }; 'SetBiosSetting(SecureBoot,Enable)' }.GetNewClosure() }
    $asked = @{ n = 0 }; $stored = { $asked.n++; 'Sv-Pass9' }.GetNewClosure()
    $open = Invoke-NimbusBiosAttempts -Apply (& $device $null) -GetPassword $stored -Maker 'Lenovo'
    $openAsked = $asked.n
    $locked = Invoke-NimbusBiosAttempts -Apply (& $device 'Sv-Pass9') -GetPassword $stored -Maker 'Lenovo'
    $wrong = $null; try { Invoke-NimbusBiosAttempts -Apply (& $device 'Other-1') -GetPassword $stored -Maker 'Dell' | Out-Null } catch { $wrong = $_.Exception.Message }
    $none = $null; try { Invoke-NimbusBiosAttempts -Apply (& $device 'Other-1') -GetPassword { $null } -Maker 'Dell' | Out-Null } catch { $none = $_.Exception.Message }
    # Two different reasons are both given; the same one both ways (IMG0001365: cctk's usage error, the second only adding
    # --ValSetupPwd=***) is given once and does not blame the password.
    $two = $null; try { Invoke-NimbusBiosAttempts -Apply { param($pw) if ($pw) { throw 'Setup password is incorrect.' }; throw 'Password required.' } -GetPassword $stored -Maker 'Dell' | Out-Null } catch { $two = $_.Exception.Message }
    $same = $null; try { Invoke-NimbusBiosAttempts -Apply { param($pw) throw "Dell BIOS cctk --SecureBoot=Enabled$(if ($pw) { ' --ValSetupPwd=***' }) failed (150): Usage error" } -GetPassword $stored -Maker 'Dell' | Out-Null } catch { $same = $_.Exception.Message }
    $open.PasswordUsed -eq 'none' -and $openAsked -eq 0 -and @($open.Done).Count -eq 1 -and $locked.PasswordUsed -eq 'stored' -and
        $wrong -eq "Dell BIOS did not take the change, with or without the stored password: returned 'Access Denied'" -and $wrong -notlike '*Sv-Pass9*' -and
        $two -eq 'Dell BIOS did not take the change without a password (Password required.) or with the stored password (Setup password is incorrect.)' -and
        $same -eq 'Dell BIOS did not take the change, with or without the stored password: Dell BIOS cctk --SecureBoot=Enabled --ValSetupPwd=*** failed (150): Usage error' -and
        $none -like '*no BIOS password is stored*'
}
Check 'Device health (0.14.26, Nick: "3 is awesome if it doesnt add time"): disk wear, uncorrected errors, heat and battery charge against its design, said plainly for IT; a healthy device warns nothing; nothing reported, nothing said; read after Ready by the ready watch, never in the boot image' {
    $disks = @([pscustomobject]@{ DeviceId = '0'; FriendlyName = 'SAMSUNG MZVL2512'; HealthStatus = 'Healthy'; MediaType = 'SSD'; BusType = 'NVMe' },
        [pscustomobject]@{ DeviceId = '1'; FriendlyName = 'Old SATA'; HealthStatus = 'Warning'; MediaType = 'HDD'; BusType = 'SATA' })
    $worn = Get-NimbusDeviceHealth -Disks $disks -Counters @{ '0' = [pscustomobject]@{ Wear = 93; Temperature = 41; PowerOnHours = 20123; ReadErrorsUncorrected = 0; WriteErrorsUncorrected = 0 }
        '1' = [pscustomobject]@{ Temperature = 72; ReadErrorsUncorrected = 3; WriteErrorsUncorrected = 1 } } -Battery @{ design = 57000; full = 28500; cycles = 812 }
    $fine = Get-NimbusDeviceHealth -Disks @($disks[0]) -Counters @{ '0' = [pscustomobject]@{ Wear = 4; Temperature = 35 } } -Battery @{ design = 57000; full = 55100 }
    $none = Get-NimbusDeviceHealth -Disks @() -Counters @{} -Battery $null
    $real = Get-NimbusDeviceHealth
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $facts = [regex]::Match($src, '(?s)function Invoke-StepFacts.*?\n}').Value
    $rwh = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $ok = @($worn.warnings) -join ' | ' -eq 'The disk (SAMSUNG MZVL2512) is 93% worn out: replace it soon | The disk (Old SATA) has 4 errors it could not correct: replace it soon | The disk (Old SATA) is at 72 C | The battery holds 50% of the charge it was made for: replace it soon' -and
        $worn.disks[0].wear -eq 93 -and $worn.disks[0].powerOnHours -eq 20123 -and $worn.disks[1].health -eq 'Warning' -and $worn.battery.healthPercent -eq 50 -and $worn.battery.cycles -eq 812 -and
        @($fine.warnings).Count -eq 0 -and $fine.battery.healthPercent -eq 97 -and -not $fine.battery.Contains('cycles') -and
        @($none.warnings).Count -eq 0 -and $null -eq $none.battery -and @($none.disks).Count -eq 0 -and
        $real.ms -lt 10000 -and $null -ne $real.disks -and
        (Format-NimbusHealthText $worn) -eq 'disk wear 93%; battery health 50%; The disk (SAMSUNG MZVL2512) is 93% worn out: replace it soon; The disk (Old SATA) has 4 errors it could not correct: replace it soon; The disk (Old SATA) is at 72 C; The battery holds 50% of the charge it was made for: replace it soon' -and
        (Format-NimbusHealthText $none) -eq 'disk and battery health: nothing reported' -and
        # 0.14.26: read after Ready by the ready watch, never in the boot image (there it cost the facts step 3 to 4 s on a one-CPU VM,
        # IMG0001393/1394, even on its own thread): the facts step has none of it, the watch sends it right after the Ready event.
        $facts -notmatch 'Get-NimbusDeviceHealth|HealthRun|BeginInvoke' -and
        $rwh.IndexOf('$health = Get-NimbusDeviceHealth') -gt $rwh.IndexOf("'Ready: Windows setup finished and the sign-in screen is up'") -and
        $rwh -match 'Send-WatchEvent ''info'' \$null "Device health: \$healthText" \$null @\{ health = \$health \}'
    # A failure says what it read (the suite once failed here while a lab VM wrote to this disk).
    if (-not $ok) { throw "worn: $(@($worn.warnings) -join ' | '); fine: $(@($fine.warnings).Count) warnings, battery $($fine.battery.healthPercent); real: $($real.ms) ms, $(@($real.disks).Count) disk(s)" }
    $ok
}
Check 'Screenshot (0.14.27, HANDOFF (58b)): the real splash takes the picture on request (a JPEG at most 1280 wide), the engine sends it to job/{id}/screen with the job''s token, its size and reason; a second within a minute is not sent; a ServiceNow without the route (404) is not asked again; the attention waits and the freeze watch ask for it' {
    $d = Join-Path $env:TEMP ('shot-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    $sf = Join-Path $d 'splash.json'
    $m = Get-Module NimbusSteps
    & $m { $script:NimbusShotLast = [datetime]::MinValue; $script:NimbusShotOff = $false }
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    # The stand-in service answers on its own thread (the send waits for its answer).
    $serveText = {
        param($l, [double] $Within, [int] $Code = 200)
        $until = (Get-Date).AddSeconds($Within)
        while (-not $l.Pending()) { if ((Get-Date) -gt $until) { return $null }; Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 100 }
        $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 10000
        $buf = New-Object byte[] 65536; $got = New-Object IO.MemoryStream; $text = ''
        do { $n = $s.Read($buf, 0, $buf.Length); $got.Write($buf, 0, $n); $text = [Text.Encoding]::UTF8.GetString($got.ToArray()) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
        $len = 0; if ($text -match '(?i)Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
        $head = $text.IndexOf("`r`n`r`n") + 4
        while (($got.Length - $head) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $got.Write($buf, 0, $n) }
        $text = [Text.Encoding]::UTF8.GetString($got.ToArray())
        $reply = if ($Code -eq 200) { "HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: 11`r`nConnection: close`r`n`r`n{`"ok`":true}" } else { "HTTP/1.1 404 Not Found`r`nContent-Type: application/json`r`nContent-Length: 2`r`nConnection: close`r`n`r`n{}" }
        $ok = [Text.Encoding]::ASCII.GetBytes($reply); $s.Write($ok, 0, $ok.Length); $s.Flush(); $c.Close()
        return @{ line = ($text -split "`r`n")[0]; auth = [regex]::Match($text, '(?im)^Authorization:\s*(.+?)\r?$').Groups[1].Value; body = ($text.Substring($head) | ConvertFrom-Json) }
    }
    $p = $null
    try {
        # The real splash (no state file: its starting screen), in a window on this machine; the picture never leaves this machine.
        $splash = Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'
        $p = Start-Process powershell.exe -PassThru -ArgumentList @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', "`"$splash`"", '-StateFile', "`"$sf`"", '-Windowed')
        $bytes = Get-NimbusScreenShot -SplashFile $sf -Reason 'attention' -TimeoutSeconds 60
        $size = Get-NimbusJpegSize $bytes
        $jpeg = $bytes -and $bytes.Length -gt 2000 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8
        $logs = New-Object System.Collections.Generic.List[string]; $log = { param($x) $logs.Add($x) }.GetNewClosure()
        $post = New-NimbusScreenPost -ApiBase "http://127.0.0.1:$port/api/v1/" -JobId 'job1' -Token 'tok-shot-1'
        $srv = [PowerShell]::Create(); [void]$srv.AddScript($serveText.ToString()).AddArgument($l).AddArgument(90).AddArgument(200); $srvAsync = $srv.BeginInvoke()
        $sent = Send-NimbusScreenShot -SplashFile $sf -Post $post -Step 's6' -Phase 'engine' -Reason 'attention' -Seq 41 -Log $log -TimeoutSeconds 60
        $q1 = @($srv.EndInvoke($srvAsync))[0]; $srv.Dispose()
        $second = Send-NimbusScreenShot -SplashFile $sf -Post $post -Step 's6' -Reason 'attention' -Log $log
        # A ServiceNow without the route: the real 404 answer once, then not asked again.
        & $m { $script:NimbusShotLast = [datetime]::MinValue }
        $srv = [PowerShell]::Create(); [void]$srv.AddScript($serveText.ToString()).AddArgument($l).AddArgument(90).AddArgument(404); $srvAsync = $srv.BeginInvoke()
        $miss = Send-NimbusScreenShot -SplashFile $sf -Post $post -Step 's6' -Log $log -TimeoutSeconds 60
        [void]$srv.EndInvoke($srvAsync); $srv.Dispose()
        & $m { $script:NimbusShotLast = [datetime]::MinValue }
        $after404 = Send-NimbusScreenShot -SplashFile $sf -Post { param($b) throw 'must not be called' } -Step 's6' -Log $log
    }
    finally {
        if ($p) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
        & $m { $script:NimbusShotLast = [datetime]::MinValue; $script:NimbusShotOff = $false }
        $l.Stop(); Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue
    }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $it = [regex]::Match($src, '(?s)function Wait-NimbusEngineIT.*?\n}').Value
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $sp = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))
    $b = $q1.body
    $ok = $jpeg -and $size.width -gt 0 -and $size.width -le 1280 -and $size.height -gt 0 -and $sent -eq 'sent' -and
        $q1.line -eq 'POST /api/v1/job/job1/screen HTTP/1.1' -and $q1.auth -eq 'Bearer tok-shot-1' -and $b.seq -eq 41 -and $b.phase -eq 'engine' -and $b.step -eq 's6' -and
        $b.reason -eq 'attention' -and $b.contentType -eq 'image/jpeg' -and $b.width -gt 0 -and $b.width -le 1280 -and $b.height -gt 0 -and $b.data.Length -gt 1000 -and $b.data.Length -le 400000 -and
        $second -eq 'skipped: one a minute' -and $miss -like 'failed:*404*' -and $after404 -eq 'off: this ServiceNow has no screen route' -and
        $it.IndexOf('Send-NimbusScreenShot') -gt $it.IndexOf("state = 'attention'") -and $it.IndexOf("state = 'attention'") -gt 0 -and
        $fb -match "Send-NimbusScreenShot -SplashFile \(Join-Path \`$splashDir 'splash\.json'\)" -and
        $src -match "Send-NimbusScreenShot -SplashFile \`$SplashFile -Post \(New-NimbusScreenPost -ApiBase \`$ApiBase -JobId \`$JobId -Token \`$Token\) -Step \`$step -Phase 'engine' -Reason 'stuck'" -and
        $sp -match '(?s)if \(-not \$script:demoStates\) \{ Invoke-ShotRequest \}' -and $sp -match 'TotalMilliseconds -lt 900\) \{ return \}'
    if (-not $ok) { throw "jpeg $jpeg $($size.width)x$($size.height); sent $sent; q1 $($q1.line) $($q1.auth); body $($b.seq) $($b.step) $($b.reason) $($b.width)x$($b.height) $(([string]$b.data).Length); second $second; miss $miss; after $after404; logs $(@($logs) -join ' | ')" }
    $ok
}
Check 'Freeze self-restart (0.14.27, HANDOFF (58c)): a step stuck for the restart time says so ("Restarting by itself to get past ...", data.frozen.restart) and restarts once; a step this job already restarted for is only reported; off (0) never restarts; the engine takes the plan''s freeze block (at least 15 minutes) and a lab twin''s shorter time' {
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    $got = New-Object System.Collections.Generic.List[object]
    $srvText = {
        param($l, $got, [double] $Within)
        $until = (Get-Date).AddSeconds($Within)
        while ((Get-Date) -lt $until) {
            if (-not $l.Pending()) { Start-Sleep -Milliseconds 100; continue }
            $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 10000
            $buf = New-Object byte[] 65536; $ms = New-Object IO.MemoryStream; $text = ''
            do { $n = $s.Read($buf, 0, $buf.Length); $ms.Write($buf, 0, $n); $text = [Text.Encoding]::UTF8.GetString($ms.ToArray()) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
            $len = 0; if ($text -match '(?i)Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
            $head = $text.IndexOf("`r`n`r`n") + 4
            while (($ms.Length - $head) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $ms.Write($buf, 0, $n) }
            $text = [Text.Encoding]::UTF8.GetString($ms.ToArray())
            $ok = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: 2`r`nConnection: close`r`n`r`n{}"); $s.Write($ok, 0, $ok.Length); $s.Flush(); $c.Close()
            $got.Add(($text.Substring($head) | ConvertFrom-Json))
        }
    }
    $d = Join-Path $env:TEMP ('frz-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    $log = Join-Path $d 'nimbus.log'; [IO.File]::WriteAllLines($log, [string[]]@('line 1', 'Step s2 (partition): Erase the drives and partition'))
    $srv = [PowerShell]::Create(); [void]$srv.AddScript($srvText.ToString()).AddArgument($l).AddArgument($got).AddArgument(40); $h = $srv.BeginInvoke()
    try {
        $api = "http://127.0.0.1:$port/api/v1/"
        $st = Start-NimbusFreezeWatch -ApiBase $api -JobId 'job1' -Token 'tok-r' -LogFile $log -FrozenMinutes 0.02 -RepeatMinutes 5 -PollSeconds 0.25 -RestartMinutes 0.06 -RestartMode test
        Update-NimbusBeat -Step 's2' -Name 'Erase the drives and partition' -Seq 12
        $until = (Get-Date).AddSeconds(20); while (-not $st.Restarted -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 200 }
        $restartedFirst = $st.Restarted
        Stop-NimbusFreezeWatch
        # Already restarted for s2 in this job: only reported.
        $st2 = Start-NimbusFreezeWatch -ApiBase $api -JobId 'job1' -Token 'tok-r' -LogFile $log -FrozenMinutes 0.02 -RepeatMinutes 5 -PollSeconds 0.25 -RestartMinutes 0.06 -RestartedSteps @('s2') -RestartMode test
        Update-NimbusBeat -Step 's2' -Name 'Erase the drives and partition' -Seq 20
        Start-Sleep -Seconds 6
        $second = $st2.Restarted; Stop-NimbusFreezeWatch
        # A restart time shorter than the report time: still reported first, then restarted (0.14.28, IMG0001412).
        $st4 = Start-NimbusFreezeWatch -ApiBase $api -JobId 'job1' -Token 'tok-r' -LogFile $log -FrozenMinutes 0.05 -RepeatMinutes 5 -PollSeconds 0.25 -RestartMinutes 0.02 -RestartMode test
        Update-NimbusBeat -Step 's5' -Name 'Add drivers' -Seq 50
        $until = (Get-Date).AddSeconds(20); while (-not $st4.Restarted -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 200 }
        $short = $st4.Restarted; Stop-NimbusFreezeWatch
        # Off.
        $st3 = Start-NimbusFreezeWatch -ApiBase $api -JobId 'job1' -Token 'tok-r' -LogFile $log -FrozenMinutes 0.02 -RepeatMinutes 5 -PollSeconds 0.25 -RestartMinutes 0 -RestartMode test
        Update-NimbusBeat -Step 's3' -Name 'Apply Windows' -Seq 30
        Start-Sleep -Seconds 6
        $off = $st3.Restarted; Stop-NimbusFreezeWatch
    }
    finally { Stop-NimbusFreezeWatch; try { $srv.Stop() } catch { }; $srv.Dispose(); $l.Stop(); Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
    $all = @($got.ToArray())
    $rs = @($all | Where-Object { $_.data.frozen.restart })
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $ix = { param($pred) for ($i = 0; $i -lt $all.Count; $i++) { if (& $pred $all[$i]) { return $i } }; return -1 }
    $s5report = & $ix { param($e) $e.step -eq 's5' -and $e.data.frozen -and -not $e.data.frozen.restart }
    $s5restart = & $ix { param($e) $e.step -eq 's5' -and $e.data.frozen.restart }
    $s2report = & $ix { param($e) $e.step -eq 's2' -and $e.data.frozen -and -not $e.data.frozen.restart }
    $s2restart = & $ix { param($e) $e.step -eq 's2' -and $e.data.frozen.restart }
    $rs = @($all | Where-Object { $_.data.frozen.restart -and $_.step -eq 's2' })
    $short -eq 's5' -and $s5report -ge 0 -and $s5restart -gt $s5report -and $s2report -ge 0 -and $s2restart -gt $s2report -and
        $eng -match "-and -not \(\(\`$vars\['NimbusFreezeMinutes'\] -as \[double\]\) -ge 1\)\) \{ \`$freezeMinutes = \[double\]\`$fz\.reportMinutes \}" -and
    $restartedFirst -eq 's2' -and $null -eq $second -and $null -eq $off -and $rs.Count -eq 1 -and $rs[0].step -eq 's2' -and $rs[0].seq -eq 12 -and
        $rs[0].message -like 'Restarting by itself to get past s2 (Erase the drives and partition) (stuck * minutes). The job carries on after the restart.' -and
        @($all | Where-Object { $_.step -eq 's2' -and -not $_.data.frozen.restart -and $_.data.frozen }).Count -ge 2 -and @($all | Where-Object { $_.step -eq 's3' -and $_.data.frozen }).Count -ge 1 -and
        $eng -match "\`$restartMinutes = \[math\]::Max\(15\.0, " -and $eng -match "\[string\]\`$vars\['LabVirtual'\] -eq 'true' -and \(\`$vars\['NimbusLabFreezeRestartMinutes'\]" -and
        $eng -match '\$restartedSteps = @\(\$\(if \(\$fz\) \{ @\(\$fz\.restartedSteps\) \}\)'
}
Check 'Start over (start screens 0.9.21, HANDOFF (58g), (62d)): the first Start says replace: false and ServiceNow''s existingJob answer goes to the screen without starting; the card''s Enter says replace: true and starts; imaging elsewhere (409) is said in ServiceNow''s words and puts the card away' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $def = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-NimbusMenuAction' }, $true) | Select-Object -First 1
    . ([scriptblock]::Create($def.Extent.Text))
    $sent = New-Object System.Collections.Generic.List[object]
    $answers = New-Object System.Collections.Generic.Queue[object]
    function Write-NimbusLog { }
    function Add-NimbusSplashLine { }
    function Write-NimbusSerial { }
    function Invoke-NimbusApi { param($Method, $Path, $Body, $Token, [switch] $Quick) $sent.Add(@{ path = $Path; body = $Body }); $a = $answers.Dequeue(); if ($a -is [Exception]) { throw $a }; $a }
    $hello = [pscustomobject]@{ claimToken = 't' }
    $x = [pscustomobject]@{ number = 'IMG0001380'; state = 'imaging'; step = 's2'; stepName = 'Erase the drives and partition'; startedBy = 'Pat Example'; minutesAgo = 2 }
    $answers.Enqueue([pscustomobject]@{ status = 'existingJob'; existingJob = $x })
    $first = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; sequenceId = 'seq1'; site = 'MEX'; replace = $false }) $hello 'ABC123'
    $answers.Enqueue([pscustomobject]@{ jobId = 'j2'; jobNumber = 'IMG0001381' })
    $again = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; sequenceId = 'seq1'; site = 'MEX'; replace = $true }) $hello 'ABC123'
    $ex = New-Object Exception 'refused'; $ex.Data['Status'] = 409; $ex.Data['Code'] = 'imaging_elsewhere'
    $ex.Data['Message'] = "This device's serial is imaging elsewhere right now (IMG0001405, at Lab pause, less than a minute ago). Check the serial."
    $answers.Enqueue($ex)
    $busy = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; sequenceId = 'seq1'; site = 'MEX'; replace = $true }) $hello 'ABC123'
    $sent[0].path -eq 'boot/menu/ABC123/start' -and $sent[0].body.replace -eq $false -and $sent[0].body.Contains('replace') -and
        $first.Patch.existingJob.number -eq 'IMG0001380' -and $first.Patch.errorView -eq 'details' -and -not $first.Claimed -and
        $sent[1].body.replace -eq $true -and $again.Claimed.jobNumber -eq 'IMG0001381' -and
        $busy.Patch.error -eq "This device's serial is imaging elsewhere right now (IMG0001405, at Lab pause, less than a minute ago). Check the serial." -and
        $busy.Patch.Contains('existingJob') -and $null -eq $busy.Patch.existingJob
}
Check 'Scheduled job start (start screens 0.9.24, laptop (71a)): the one-key Start sends only scheduledJob and replace false (a wipe adds confirmSerial) and goes on as claimed; gone or not allowed answers lights the list with the card''s reason (scheduledRefused) and no error line; a wrong serial stays on Check and start; another open job is said in words on the list' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $def = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-NimbusMenuAction' }, $true) | Select-Object -First 1
    . ([scriptblock]::Create($def.Extent.Text))
    $sent = New-Object System.Collections.Generic.List[object]
    $answers = New-Object System.Collections.Generic.Queue[object]
    function Write-NimbusLog { }
    function Add-NimbusSplashLine { }
    function Write-NimbusSerial { }
    function Invoke-NimbusApi { param($Method, $Path, $Body, $Token, [switch] $Quick) $sent.Add(@{ path = $Path; body = $Body }); $a = $answers.Dequeue(); if ($a -is [Exception]) { throw $a }; $a }
    $hello = [pscustomobject]@{ claimToken = 't' }
    $refuse = { param($St, $Code, $Msg) $e = New-Object Exception 'refused'; $e.Data['Status'] = $St; $e.Data['Code'] = $Code; $e.Data['Message'] = $Msg; $e }
    $answers.Enqueue([pscustomobject]@{ status = 'claimed'; jobId = 'j1'; jobNumber = 'IMG0001450' })
    $ok = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; scheduledJob = 'IMG0001450'; replace = $false; menuShownAt = 'a'; startPressedAt = 'b' }) $hello 'TTG6GQ'
    $answers.Enqueue((& $refuse 409 'scheduled_job_gone' 'That scheduled job is no longer waiting for this device. Pick a task sequence from the menu.'))
    $gone = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; scheduledJob = 'IMG0001450'; replace = $false }) $hello 'TTG6GQ'
    $answers.Enqueue((& $refuse 403 'not_allowed' ''))
    $notAllowed = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; scheduledJob = 'IMG0001450'; replace = $false }) $hello 'TTG6GQ'
    $answers.Enqueue((& $refuse 400 'confirm_serial' ''))
    $serial = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; scheduledJob = 'IMG0001451'; replace = $false; confirmSerial = 'ZZZZ' }) $hello 'TTG6GQ'
    $answers.Enqueue([pscustomobject]@{ status = 'existingJob'; existingJob = [pscustomobject]@{ number = 'IMG0001449'; state = 'imaging'; stepName = 'Apply Windows' } })
    $other = Invoke-NimbusMenuAction ([pscustomobject]@{ action = 'start'; scheduledJob = 'IMG0001450'; replace = $false }) $hello 'TTG6GQ'
    $b0 = $sent[0].body
    $sent[0].path -eq 'boot/menu/TTG6GQ/start' -and $b0.scheduledJob -eq 'IMG0001450' -and $b0.replace -eq $false -and @($b0.Keys).Count -eq 2 -and $ok.Claimed.jobNumber -eq 'IMG0001450' -and
        $gone.Patch.errorView -eq 'list' -and $gone.Patch.error -eq '' -and $gone.Patch.scheduledRefused.number -eq 'IMG0001450' -and
        $gone.Patch.scheduledRefused.why -eq 'That scheduled job is no longer waiting for this device. Pick a task sequence from the menu.' -and
        $notAllowed.Patch.scheduledRefused.why -eq 'Your tech code cannot start this job. Pick a task sequence from the menu.' -and
        $sent[3].body.confirmSerial -eq 'ZZZZ' -and $serial.Patch.errorView -eq 'details' -and $serial.Patch.error -eq 'Those are not the last four characters of this serial.' -and -not $serial.Patch.Contains('scheduledRefused') -and
        $other.Patch.errorView -eq 'list' -and $other.Patch.error -like 'This device also has IMG0001449 open (Apply Windows)*' -and -not $other.Claimed
}
Check 'Restart pickup (start screens 0.9.21, HANDOFF (62b)): the same job picked up after the device restarted itself numbers its events after the last one ServiceNow has (hello seq 9: next event 10), not from 1 again where they read as resends (IMG0001412); without resumed restart or a usable seq nothing changes; set before anything is sent' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $assigned = $bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -eq "`$hello.status -eq 'assigned'" }, $true)
    $pick = $assigned.Find({ param($n) $n -is [System.Management.Automation.Language.IfStatementAst] -and $n.Clauses[0].Item1.Extent.Text -match "resumed" }, $true)
    $send = $bootAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Send-NimbusEvent' }, $true)
    Invoke-Expression ($send.Extent.Text -replace '^function global:', 'function ')
    function Confirm-NimbusSplash { }
    function Send-NimbusBootOutbox { }
    function Write-NimbusLog { }
    $saved = $global:Nimbus
    $runPick = [scriptblock]::Create($pick.Extent.Text)
    $try = {
        param($hello)
        $global:Nimbus = @{ Seq = 0; Outbox = [System.Collections.Generic.List[object]]::new(); EventDataLimit = 0 }
        . $runPick
        Send-NimbusEvent 'engine' 's1' 'started' 0 'x' @{}
        [int]$global:Nimbus.Outbox[0].seq
    }
    try {
        $after = & $try @{ status = 'assigned'; resumed = 'restart'; jobId = 'j1'; seq = 9 }
        $plain = & $try @{ status = 'assigned'; jobId = 'j1'; seq = 9 }
        $other = & $try @{ status = 'assigned'; resumed = 'claim'; jobId = 'j1'; seq = 9 }
        $noSeq = & $try @{ status = 'assigned'; resumed = 'restart'; jobId = 'j1' }
        $bad = & $try @{ status = 'assigned'; resumed = 'restart'; jobId = 'j1'; seq = 'nine' }
        $zero = & $try @{ status = 'assigned'; resumed = 'restart'; jobId = 'j1'; seq = 0 }
    }
    finally { $global:Nimbus = $saved }
    $body = $assigned.Clauses[0].Item2.Extent.Text
    $after -eq 10 -and $plain -eq 1 -and $other -eq 1 -and $noSeq -eq 1 -and $bad -eq 1 -and $zero -eq 1 -and
        $pick.Extent.StartOffset -lt $body.IndexOf('Start-Countdown') + $assigned.Clauses[0].Item2.Extent.StartOffset -and
        $body.IndexOf('Start-Countdown') -gt 0 -and $body.IndexOf('Send-NimbusEvent') -gt $body.IndexOf('Start-Countdown')
}
Check 'Undo before the wipe (0.14.28 + start screens 0.9.21, HANDOFF (58h)): B''s cancel file ({ "undo": true }) ends the job as changed before the wipe with no restart and Context.Undo; after the disk was touched it is an ordinary cancel; the engine shows the undo box until the erase starts; the bootstrap goes back to its menu with the picks' {
    $d = Join-Path $env:TEMP ('undo-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    $sf = Join-Path $d 'splash.json'
    try {
        $ev = New-Object System.Collections.Generic.List[object]
        $ctx = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $false; Log = { param($m, $l) }; Event = { param($p, $s, $st, $pc, $m, $dt) $ev.Add(@{ phase = $p; step = $s; status = $st; message = $m; data = $dt }) }.GetNewClosure() }
        Set-Content -LiteralPath "$sf.cancel" -Value '{ "undo": true }'
        $heard = Test-NimbusDeviceCancel $sf
        $r = Stop-NimbusDeviceCancel -Context $ctx -NextStepId 'preflight'
        # Esc's cancel (no undo in the file), and B after the wipe started: ordinary cancels.
        $ev2 = New-Object System.Collections.Generic.List[object]
        $ctx2 = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $true; Log = { param($m, $l) }; Event = { param($p, $s, $st, $pc, $m, $dt) $ev2.Add(@{ status = $st; data = $dt }) }.GetNewClosure() }
        Set-Content -LiteralPath "$sf.cancel" -Value '{ "undo": true }'
        [void](Test-NimbusDeviceCancel $sf); $r2 = Stop-NimbusDeviceCancel -Context $ctx2 -NextStepId 's3'
        $ctx3 = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $false; Log = { param($m, $l) }; Event = { param($p, $s, $st, $pc, $m, $dt) } }
        Set-Content -LiteralPath "$sf.cancel" -Value 'esc'
        [void](Test-NimbusDeviceCancel $sf); [void](Stop-NimbusDeviceCancel -Context $ctx3 -NextStepId 'preflight')
        # With the service answering, the logs go up before the cancelled event (it ends the job's token); with it silent, at once without them.
        $ulog = Join-Path $d 'engine.log'; Set-Content $ulog 'engine log'
        $ul = New-Object System.Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), 0; $ul.Start(); $uport = $ul.LocalEndpoint.Port
        try {
            $calls4 = New-Object System.Collections.Generic.List[string]; $ev4 = New-Object System.Collections.Generic.List[object]
            $ctx4 = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $false; LogFile = $ulog; ApiBase = "https://127.0.0.1:$uport"; Log = { param($m, $l) }
                Api = { param($m, $p, $b) $calls4.Add("api $m $p"); @{ uploadUrl = 'https://127.0.0.1:1/logs/job?sig=x' } }.GetNewClosure()
                Event = { param($p, $s, $st, $pc, $m, $dt) $calls4.Add("event $st"); $ev4.Add($dt) }.GetNewClosure() }
            Set-Content -LiteralPath "$sf.cancel" -Value '{ "undo": true }'
            [void](Test-NimbusDeviceCancel $sf); $r4 = Stop-NimbusDeviceCancel -Context $ctx4 -NextStepId 'preflight'
        }
        finally { $ul.Stop() }
        $calls5 = New-Object System.Collections.Generic.List[string]; $ev5 = New-Object System.Collections.Generic.List[object]
        $ctx5 = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $false; LogFile = $ulog; ApiBase = "https://127.0.0.1:$uport"; Log = { param($m, $l) }
            Api = { param($m, $p, $b) $calls5.Add("api $m $p"); @{ uploadUrl = 'https://127.0.0.1:1/logs/job?sig=x' } }.GetNewClosure()
            Event = { param($p, $s, $st, $pc, $m, $dt) $calls5.Add("event $st"); $ev5.Add($dt) }.GetNewClosure() }
        Set-Content -LiteralPath "$sf.cancel" -Value '{ "undo": true }'
        $t5 = Get-Date; [void](Test-NimbusDeviceCancel $sf); $r5 = Stop-NimbusDeviceCancel -Context $ctx5 -NextStepId 'preflight'; $s5 = ((Get-Date) - $t5).TotalSeconds
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
    $logsFirst = ($calls4 -join ',') -eq 'api POST logsas,event cancelled' -and $r4.undo -and $ctx4.Undo -and $ev4[0].Contains('logsSent') -and
        ($calls5 -join ',') -eq 'event cancelled' -and $r5.undo -and $ev5[0].logsSent -eq $false -and $s5 -lt 10
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    # The box is offered only for a job picked at this device's menu (0.9.22): set where the menu start is taken, cleared for every new request.
    $logsFirst -and $heard -and $r.undo -and $ctx.Undo -and $ev.Count -eq 1 -and $ev[0].status -eq 'cancelled' -and $ev[0].phase -eq 'engine' -and $null -eq $ev[0].step -and
        $ev[0].data.cancelledAt -eq 'device-before-wipe' -and $ev[0].message -like 'Changed at the device before the wipe*' -and
        -not $r2.undo -and -not $ctx2.Undo -and $ev2[0].data.cancelledAt -eq 'device' -and -not $ctx3.Undo -and
        $boot -match '(?s)\$engineOk = Invoke-Engine \$entry \$plan\s*#[^\n]*\n\s*if \(-not \$engineOk -and \$script:lastUndo\) \{' -and
        $boot -match '\$script:menuPrefill = @\{ sequenceId = \[string\]\$plan\.sequence\.id; site = \[string\]\$plan\.device\.site; name = \[string\]\$plan\.device\.name \}' -and
        $boot -match '\$first\.menuPrefill = \$script:menuPrefill; \$first\.undo = \$null' -and $boot -match '\$script:lastUndo = \[bool\]\$context\.Undo' -and
        $boot -match 'CanUndo = \[bool\]\$script:pickedHere' -and $boot -match '(?s)if \(\$script:MenuTiming\) \{\s*#[^\n]*\n\s*#[^\n]*\n\s*\$script:pickedHere = \$true' -and
        $boot -match 'function Request-Job\(\$Facts\) \{\s*\$script:pickedHere = \$false' -and
        $boot -match '(?s)\$script:lastUndo = \$false; \$script:menuPrefill = \$null\s*while \(\$true\) \{\s*while \(\$true\) \{'
}
Check 'Freeze watch (0.14.23, IMG0001380): a step with no heartbeat for the limit is told to ServiceNow once, with the job''s token, its event number and the log''s last lines (a recovery key masked), again only after the repeat time; between steps it says nothing; a new quiet step is told at once; nothing after it stops; the engine wires it in the boot image only' {
    $d = Join-Path $env:TEMP ('freeze-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    $log = Join-Path $d 'nimbus.log'
    [IO.File]::WriteAllLines($log, [string[]]@((1..40 | ForEach-Object { "line $_" }) + @('BitLocker: 123456-123456-123456-123456-123456-123456-123456-123456', 'Step s2 (partition): Erase the drives and partition')))
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    $serve = {
        param([double] $Within)
        $until = (Get-Date).AddSeconds($Within)
        while (-not $l.Pending()) { if ((Get-Date) -gt $until) { return $null }; Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 100 }
        $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 10000
        $buf = New-Object byte[] 65536; $got = New-Object IO.MemoryStream; $text = ''
        do { $n = $s.Read($buf, 0, $buf.Length); $got.Write($buf, 0, $n); $text = [Text.Encoding]::UTF8.GetString($got.ToArray()) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
        $len = 0; if ($text -match '(?i)Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
        $head = $text.IndexOf("`r`n`r`n") + 4
        while (($got.Length - $head) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $got.Write($buf, 0, $n) }
        $text = [Text.Encoding]::UTF8.GetString($got.ToArray())
        $ok = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: application/json`r`nContent-Length: 2`r`nConnection: close`r`n`r`n{}")
        $s.Write($ok, 0, $ok.Length); $s.Flush(); $c.Close()
        return @{ line = ($text -split "`r`n")[0]; auth = [regex]::Match($text, '(?im)^Authorization:\s*(.+?)\r?$').Groups[1].Value; body = ($text.Substring($head) | ConvertFrom-Json) }
    }
    try {
        $st = Start-NimbusFreezeWatch -ApiBase "http://127.0.0.1:$port/api/v1/" -JobId 'job1' -Token 'tok-freeze-1' -LogFile $log -FrozenMinutes 0.04 -RepeatMinutes 0.25 -PollSeconds 0.25
        Update-NimbusBeat -Step 's2' -Name 'Erase the drives and partition' -Seq 77
        $q1 = & $serve 20
        $early = & $serve 6
        Update-NimbusBeat -Clear
        $between = & $serve 5
        Update-NimbusBeat -Step 's3' -Name 'Apply Windows' -Seq 80
        $q2 = & $serve 10
        Stop-NimbusFreezeWatch
        Update-NimbusBeat -Step 's4' -Name 'Remove consumer apps' -Seq 81
        $after = & $serve 5
        $b = $q1.body
        $tail = @($b.data.logTail)
        $c1 = $q1 -and $q1.line -eq 'POST /api/v1/job/job1/event HTTP/1.1' -and $q1.auth -eq 'Bearer tok-freeze-1' -and $b.seq -eq 77 -and $b.phase -eq 'engine' -and $b.step -eq 's2' -and
            $b.status -eq 'info' -and $b.message -like 'Nothing new from s2 (Erase the drives and partition) for * minutes: the device may be stuck in this step. Its last log lines are with this event.' -and
            $b.data.frozen.step -eq 's2' -and $b.data.frozen.name -eq 'Erase the drives and partition' -and $null -ne $b.data.frozen.stepMinutes -and
            -not ($b.data.frozen.PSObject.Properties.Name -match 'lastBeat|stepStarted') -and $tail.Count -eq 30 -and
            $tail[-1] -eq 'Step s2 (partition): Erase the drives and partition' -and ($tail -join ' ') -notmatch '123456-123456' -and ($tail -join ' ') -match '\[BitLocker recovery key\]' -and
            $null -eq $early -and $null -eq $between -and $q2 -and $q2.body.step -eq 's3' -and $q2.body.seq -eq 80 -and $null -eq $after -and $st.Stop -and $st.Reports -eq 2
    }
    finally { Stop-NimbusFreezeWatch; $l.Stop(); Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $it = [regex]::Match($src, '(?s)function Wait-NimbusEngineIT.*?\n}').Value
    $cancel = [regex]::Match($src, '(?s)function Stop-NimbusDeviceCancel.*?\n}').Value
    $c1 -and $eng -match "if \(\`$phase -eq 'winpe' -and \`$Context\.IsWinPE -and \`$Context\.ApiBase -and \`$Context\.JobToken -and \`$plan\.jobId\) \{\s*try \{" -and
        $eng -match '(?m)^\s*\[void\]\(Start-NimbusFreezeWatch -ApiBase \(\[string\]\$Context\.ApiBase\) -JobId \(\[string\]\$plan\.jobId\) -Token \(\[string\]\$Context\.JobToken\) -LogFile \(\[string\]\$Context\.LogFile\) -FrozenMinutes \$freezeMinutes -SplashFile \(\[string\]\$Context\.SplashFile\) `\s*-RestartMinutes \$restartMinutes -RestartedSteps \$restartedSteps\)' -and
        $eng -match '\$Context\.Log = \{ param\(\$m, \$l = ''INFO''\) & \$beatLog \$m \$l; Update-NimbusBeat -Seq' -and
        $eng -match '(?s)for \(\$mi = 0; \$mi -lt \$mine\.Count; \$mi\+\+\) \{\s*#[^\n]*\n\s*Update-NimbusBeat -Clear' -and
        $eng -match "'started' \`$percentBefore \`$step\.name @\{ etaSeconds = \`$stepEta \}\s*Update-NimbusBeat -Step \(\[string\]\`$step\.id\)" -and
        $eng -match "(?s)if \(\`$phase -eq 'winpe'\) \{(?:\s*#[^\n]*|\s*\`$cw = [^\n]*|\s*if \(\`$cw [^\n]*)*\s*Stop-NimbusCancelWatch; Stop-NimbusFreezeWatch\s*\}" -and
        $eng -match "\[string\]\`$vars\['LabVirtual'\] -eq 'true' -and \[string\]\`$vars\['NimbusLabFreezeAtStep'\] -eq \[string\]\`$step\.id" -and
        $it -match 'Update-NimbusBeat -Clear' -and $cancel -match 'Stop-NimbusFreezeWatch' -and $src -match '(?s)function Start-Sleep \{\s*Update-NimbusBeat\s*Microsoft\.PowerShell\.Utility\\Start-Sleep @args' -and
        # 0.14.26: the module is loaded only for a first report, never at the start (it took CPU from the first steps).
        $(($w = [regex]::Match($src, '(?s)\$script:NimbusFreezeWatchScript = \{.*?\n\}').Value) -and
            $w.IndexOf('Import-Module $Module') -gt $w.IndexOf('while (-not $Beat.Stop)') -and $w.IndexOf('while (-not $Beat.Stop)') -gt 0 -and
            $w.IndexOf('if (-not $loaded) { $loaded = $true; try { Import-Module $Module') -gt 0)
}
Check 'BIOS one by one (Nick: "almost NEVER ... a skip step state"): each setting on its own after a refusal together; the password asked once, a wrong one offered at most twice, never shown' {
    # A stand-in BIOS with a password: refuses anything without it, and refuses one setting even with it.
    $calls = New-Object System.Collections.Generic.List[string]
    # (The list goes in as a parameter: a closure made inside a Check cannot see the Check's own variables.)
    $bios = { param($has, $bad, $seen) { param($name, $pw) $seen.Add("$name|$pw"); if ($has -and $pw -ne $has) { throw "SetBiosSetting($name) returned 'Access Denied'$(if ($pw) { " for $pw" })" }
        if ($name -eq $bad) { throw "SetBiosSetting($name) returned 'Invalid Parameter'" }; "SetBiosSetting($name)" }.GetNewClosure() }
    $asked = @{ n = 0 }; $logs = New-Object System.Collections.Generic.List[string]
    $log = { param($m) $logs.Add($m) }.GetNewClosure(); $stored = { $asked.n++; 'Sv-Pass9' }.GetNewClosure()
    $a = Invoke-NimbusBiosOneByOne -Names @('A', 'B', 'C') -ApplyOne (& $bios 'Sv-Pass9' 'B' $calls) -GetPassword $stored -Log $log -Maker 'Lenovo'
    $aCalls = $calls.ToArray(); $calls.Clear()
    # A wrong stored password: tried for two settings only, then not offered again (a BIOS can lock after a few wrong passwords).
    $w = Invoke-NimbusBiosOneByOne -Names @('A', 'B', 'C', 'D', 'E') -ApplyOne (& $bios 'Right-1' '' $calls) -GetPassword { 'Wrong-2' } -Log $log -Maker 'Dell'
    $wPw = @($calls | Where-Object { $_ -like '*|Wrong-2' }).Count; $calls.Clear()
    # No password on the device: the refused one is named, the others are set, no password is fetched when none is stored.
    $n = Invoke-NimbusBiosOneByOne -Names @('A', 'B') -ApplyOne (& $bios $null 'A' $calls) -GetPassword { $null }
    @($a.Done) -join ',' -eq 'SetBiosSetting(A),SetBiosSetting(C)' -and @($a.RefusedNames) -join ',' -eq 'B' -and $a.PasswordUsed -eq 'stored' -and $asked.n -eq 1 -and
        $a.Refused[0] -like "B (SetBiosSetting(B) returned 'Access Denied'; with the stored password: SetBiosSetting(B) returned 'Invalid Parameter')" -and
        ($aCalls -join ' ') -eq 'A| A|Sv-Pass9 B| B|Sv-Pass9 C| C|Sv-Pass9' -and
        @($w.Done).Count -eq 0 -and @($w.RefusedNames).Count -eq 5 -and $wPw -eq 2 -and $w.PasswordUsed -eq 'none' -and -not (@($w.Refused) -match 'Wrong-2') -and
        -not (@($logs) -match 'Wrong-2|Sv-Pass9') -and @($n.Done) -join ',' -eq 'SetBiosSetting(B)' -and @($n.RefusedNames) -join ',' -eq 'A' -and $n.PasswordUsed -eq 'none'
}
Check 'BIOS settings never stop imaging: any failure becomes "not applied, imaging carries on" (no 60 s / 300 s tries); a cancel at the device and params.required still end the step' {
    $ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\NimbusSteps.psm1'), [ref]$null, [ref]$null)
    $def = $ast.FindAll({ param($x) $x -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq 'Invoke-StepBiosSettings' }, $true) | Select-Object -First 1
    $body = ($def.Body.Extent.Text.Trim() -replace '^\{', '') -replace '\}$', ''
    $f = [scriptblock]::Create("param(`$Step, `$Context)`n$body")
    $logs = New-Object System.Collections.Generic.List[string]
    $ctx = @{ Log = { param($m) $logs.Add($m) } }
    $plain = [pscustomobject]@{ params = [pscustomobject]@{} }; $req = [pscustomobject]@{ params = [pscustomobject]@{ required = $true } }
    function Assert-NimbusWinPE { }
    function Get-NimbusParam($Step, [string] $Name, $Default) { if ($Step.params -and $null -ne $Step.params.$Name) { return $Step.params.$Name }; $Default }
    function Invoke-NimbusBiosSettingsCore($Step, $Context) { throw 'Dell BIOS did not take the change, with or without the stored password: Dell BIOS cctk --AdapterWarnings=Disabled failed (150): Usage error' }
    $r = & $f $plain $ctx
    $stopReq = $null; try { & $f $req $ctx | Out-Null } catch { $stopReq = $_.Exception.Message }
    function Invoke-NimbusBiosSettingsCore($Step, $Context) { $ex = New-Object Exception 'Cancelled at the device'; $ex.Data['NimbusCancelled'] = $true; throw $ex }
    $stopCancel = $null; try { & $f $plain $ctx | Out-Null } catch { $stopCancel = $_.Exception.Message }
    function Invoke-NimbusBiosSettingsCore($Step, $Context) { @{ Message = 'lenovo BIOS: nothing to write'; Data = @{ vendor = 'lenovo' } } }
    $ok = & $f $plain $ctx
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $core = [regex]::Match($src, '(?s)function Invoke-NimbusBiosSettingsCore.*?\n}').Value
    $r.Message -like 'BIOS settings not applied, imaging carries on (the BIOS is as it was; IT can set it later): Dell BIOS did not take the change*' -and $r.Data.notApplied -and $r.Data.carriedOn -and
        $r.Friendly -eq 'BIOS settings left as they were' -and @($logs | Where-Object { $_ -like 'BIOS settings not applied; imaging carries on*' }).Count -eq 1 -and
        $stopReq -like 'Dell BIOS did not take*' -and $stopCancel -eq 'Cancelled at the device' -and $ok.Message -eq 'lenovo BIOS: nothing to write' -and
        $body.Trim().StartsWith('Assert-NimbusWinPE') -and
        @([regex]::Matches($core, 'Invoke-NimbusBiosOneByOne -Names')).Count -eq 2 -and $core -match 'refused = @\(\$refused\); \$data\.carriedOn = \$true' -and
        $core -match "if \(\`$used -eq 'none' -and \[bool\]\`$p\.setPasswordIfNone -and -not \`$refused\.Count\)"
}
Check 'BIOS settings, the whole Dell step against a stand-in cctk: a value the model refuses (even with the password) and an option it lacks leave the rest set, the job carries on, no password shown' {
    $d = Join-Path $env:TEMP ('cctk1by1-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    $m = Get-Module NimbusSteps
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        # The device has setup password secret1. Without it: 43. TpmActivation: not on this model. UefiBootPathSecurity's value: refused even with it.
        $cmd = "@echo off`r`necho %*>>`"%~dp0calls.txt`"`r`n" +
            "echo %* | findstr /i /c:`"--TpmActivation`" >nul && (echo The option 'TpmActivation' is not available.& exit /b 119)`r`n" +
            "echo %* | findstr /i /c:`"--ValSetupPwd=secret1`" >nul || (echo There was an error setting the option.& exit /b 43)`r`n" +
            "echo %* | findstr /i /c:`"--UefiBootPathSecurity=`" >nul && (echo Invalid argument value for UefiBootPathSecurity.& exit /b 41)`r`nexit /b 0`r`n"
        [IO.File]::WriteAllText("$d\cctk.cmd", $cmd)
        & $m { param($c)
            $script:FakeCctk = $c
            $script:Orig = @{ save = ${function:Save-NimbusFile}; zip = ${function:Expand-NimbusZip}; secret = ${function:Get-NimbusJobSecret} }
            function script:Get-CimInstance { [pscustomobject]@{ Manufacturer = 'Dell Inc.' } }
            function script:Get-ChildItem { param($Path, [switch] $Recurse, $Filter) if ($Filter -eq 'cctk.exe') { [pscustomobject]@{ FullName = $script:FakeCctk; DirectoryName = (Split-Path $script:FakeCctk) } } }
            function script:Save-NimbusFile { }
            function script:Expand-NimbusZip { }
            function script:Get-NimbusJobSecret { param($Context, $Name) [pscustomobject]@{ value = 'secret1' } } } "$d\cctk.cmd"
        $logs = New-Object System.Collections.Generic.List[string]
        $ctx = @{ Log = { param($x) $logs.Add($x) }.GetNewClosure(); Variables = @{ NimbusHttpBootEntry = 'false' } }
        $step = [pscustomobject]@{ id = 's6'; params = [pscustomobject]@{ dell = [pscustomobject]@{ tool = [pscustomobject]@{ url = 'https://example.invalid/dcc.zip'; sha256 = 'x' }
            passwordSecret = 'bios-dell'; setPasswordIfNone = $true; settings = [pscustomobject]@{ SecureBoot = 'Enabled'; TpmActivation = 'Enabled'; TpmSecurity = 'Enabled'
            UefiBootPathSecurity = 'AlwaysExceptInternalHddPxe'; Virtualization = 'Enabled' } } } }
        $r = & $m { param($s, $c) Invoke-NimbusBiosSettingsCore $s $c } $step $ctx
        $calls = @(Get-Content "$d\calls.txt")
        $all = "$($r.Message) $($r.Friendly) $(@($r.Data.refused) -join ' ') $(@($logs) -join ' ')"
        $r.Data.password -eq 'stored' -and @($r.Data.notOnModel) -join ',' -eq 'TpmActivation' -and @($r.Data.refused).Count -eq 1 -and $r.Data.refused[0] -like 'UefiBootPathSecurity (*Invalid argument value*' -and
            $r.Data.carriedOn -and @($r.Data.actions).Count -eq 3 -and (@($r.Data.actions) -join ' ') -match '--SecureBoot=Enabled' -and (@($r.Data.actions) -join ' ') -match '--TpmSecurity=Enabled' -and
            (@($r.Data.actions) -join ' ') -match '--Virtualization=Enabled' -and $r.Message -like '*not taken, left as they were (imaging carries on): UefiBootPathSecurity (*' -and
            $r.Friendly -like 'Applied 3 BIOS settings (not on this model: TpmActivation; left as they were: UefiBootPathSecurity)*' -and $r.GateDetail -eq 'Applied what this BIOS takes' -and
            $all -notmatch 'secret1' -and @($calls | Where-Object { $_ -match '--SetupPwd=' }).Count -eq 0 -and
            @($logs | Where-Object { $_ -like 'Dell BIOS: the settings together were not taken*setting each on its own' }).Count -eq 1
    }
    finally {
        & $m { foreach ($n in 'Get-CimInstance', 'Get-ChildItem') { Remove-Item "function:script:$n" -ErrorAction SilentlyContinue }
            if ($script:Orig) { Set-Item function:script:Save-NimbusFile $script:Orig.save; Set-Item function:script:Expand-NimbusZip $script:Orig.zip; Set-Item function:script:Get-NimbusJobSecret $script:Orig.secret }
            $script:FakeCctk = $null; $script:Orig = $null }
        Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue
    }
}
Check 'BIOS learned for the model (0.14.27, HANDOFF (58d)): a setting the plan''s model.rules says this model refuses is left out up front (cctk never asked), the rest go through together, the step names the rule and the job it was learned from; other kinds, no plan, no match: nothing left out' {
    $plan = [pscustomobject]@{ model = [pscustomobject]@{ key = 'Dell Inc.|Dell Pro 5 14 P514260'; rules = @(
        [pscustomobject]@{ kind = 'bios-skip'; key = 'uefibootpathsecurity'; value = 'AlwaysExceptInternalHddPxe'; why = 'this model''s BIOS refused UefiBootPathSecurity=AlwaysExceptInternalHddPxe (cctk 41)'; from = 'IMG0001376' }
        [pscustomobject]@{ kind = 'driver'; key = 'PCI\VEN_8086&DEV_A0F0'; why = 'x'; from = 'IMG0001377' }) } }
    $one = @(Get-NimbusLearnedBiosSkips -Plan $plan -Names @('SecureBoot', 'UefiBootPathSecurity'))
    $none = @(Get-NimbusLearnedBiosSkips -Plan $null -Names @('UefiBootPathSecurity')) + @(Get-NimbusLearnedBiosSkips -Plan $plan -Names @('SecureBoot'))
    $d = Join-Path $env:TEMP ('cctklearn-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    $m = Get-Module NimbusSteps
    try {
        New-Item -ItemType Directory -Force $d | Out-Null
        $cmd = "@echo off`r`necho %*>>`"%~dp0calls.txt`"`r`n" +
            "echo %* | findstr /i /c:`"--ValSetupPwd=secret1`" >nul || (echo There was an error setting the option.& exit /b 43)`r`n" +
            "echo %* | findstr /i /c:`"--UefiBootPathSecurity=`" >nul && (echo Invalid argument value for UefiBootPathSecurity.& exit /b 41)`r`nexit /b 0`r`n"
        [IO.File]::WriteAllText("$d\cctk.cmd", $cmd)
        & $m { param($c)
            $script:FakeCctk = $c
            $script:Orig = @{ save = ${function:Save-NimbusFile}; zip = ${function:Expand-NimbusZip}; secret = ${function:Get-NimbusJobSecret} }
            function script:Get-CimInstance { [pscustomobject]@{ Manufacturer = 'Dell Inc.' } }
            function script:Get-ChildItem { param($Path, [switch] $Recurse, $Filter) if ($Filter -eq 'cctk.exe') { [pscustomobject]@{ FullName = $script:FakeCctk; DirectoryName = (Split-Path $script:FakeCctk) } } }
            function script:Save-NimbusFile { }
            function script:Expand-NimbusZip { }
            function script:Get-NimbusJobSecret { param($Context, $Name) [pscustomobject]@{ value = 'secret1' } } } "$d\cctk.cmd"
        $logs = New-Object System.Collections.Generic.List[string]
        $ctx = @{ Log = { param($x) $logs.Add($x) }.GetNewClosure(); Variables = @{ NimbusHttpBootEntry = 'false' }; Plan = $plan }
        $step = [pscustomobject]@{ id = 's6'; params = [pscustomobject]@{ dell = [pscustomobject]@{ tool = [pscustomobject]@{ url = 'https://example.invalid/dcc.zip'; sha256 = 'x' }
            passwordSecret = 'bios-dell'; settings = [pscustomobject]@{ SecureBoot = 'Enabled'; TpmSecurity = 'Enabled'; UefiBootPathSecurity = 'AlwaysExceptInternalHddPxe' } } } }
        $r = & $m { param($s, $c) Invoke-NimbusBiosSettingsCore $s $c } $step $ctx
        $calls = @(Get-Content "$d\calls.txt")
    }
    finally {
        & $m { foreach ($n in 'Get-CimInstance', 'Get-ChildItem') { Remove-Item "function:script:$n" -ErrorAction SilentlyContinue }
            if ($script:Orig) { Set-Item function:script:Save-NimbusFile $script:Orig.save; Set-Item function:script:Expand-NimbusZip $script:Orig.zip; Set-Item function:script:Get-NimbusJobSecret $script:Orig.secret }
            $script:FakeCctk = $null; $script:Orig = $null }
        Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue
    }
    $one.Count -eq 1 -and $one[0].key -eq 'UefiBootPathSecurity' -and $one[0].from -eq 'IMG0001376' -and $none.Count -eq 0 -and
        -not ($calls -match 'UefiBootPathSecurity') -and $r.Data.learnedSkipped -and @($r.Data.learnedSkipped).Count -eq 1 -and @($r.Data.learnedSkipped)[0].key -eq 'UefiBootPathSecurity' -and
        @($r.Data.learnedSkipped)[0].from -eq 'IMG0001376' -and -not $r.Data.refused -and @($r.Data.actions).Count -eq 1 -and
        (@($r.Data.actions) -join ' ') -match '--SecureBoot=Enabled --TpmSecurity=Enabled' -and
        $r.Message -like '*left out as learned for this model: UefiBootPathSecurity (learned from IMG0001376)*' -and
        @($logs | Where-Object { $_ -like 'BIOS: left out as learned for this model: UefiBootPathSecurity (this model''s BIOS refused*' }).Count -eq 1 -and
        @($logs | Where-Object { $_ -like '*setting each on its own*' }).Count -eq 0
}
Check 'BIOS settings, the whole Lenovo step against a stand-in BIOS WMI: SecureBoot refused as on IMG0001275 (Invalid Parameter) leaves the other settings set and saved, the job carries on, no password shown' {
    $m = Get-Module NimbusSteps
    try {
        & $m {
            $script:LenovoCalls = New-Object System.Collections.Generic.List[string]
            $script:Orig = @{ secret = ${function:Get-NimbusJobSecret} }
            function script:Get-CimInstance { [pscustomobject]@{ Manufacturer = 'LENOVO' } }
            function script:Get-NimbusJobSecret { param($Context, $Name) [pscustomobject]@{ value = 'svp1' } }
            function script:Get-WmiObject { param($Namespace, $Class, $ErrorAction)
                switch ($Class) {
                    'Lenovo_BiosSetting' { foreach ($l in 'SecureBoot,Disable;[Optional:Disable,Enable]', 'FnKeyAsPrimary,Disable;[Optional:Disable,Enable]', 'IPv6NetworkStack,Enable;[Optional:Disable,Enable]') { [pscustomobject]@{ CurrentSetting = $l } } }
                    'Lenovo_GetBiosSelections' { $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod GetBiosSelections { param($n) [pscustomobject]@{ Selections = 'Disable,Enable' } }; $o }
                    'Lenovo_SetBiosSetting' { $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod SetBiosSetting { param($a) $script:LenovoCalls.Add("set $a")
                        if ($a -notmatch ',svp1,ascii,us$') { return [pscustomobject]@{ return = 'Access Denied' } }
                        if ($a -like 'SecureBoot,*') { return [pscustomobject]@{ return = 'Invalid Parameter' } }; [pscustomobject]@{ return = 'Success' } }; $o }
                    'Lenovo_SaveBiosSettings' { $o = [pscustomobject]@{}; $o | Add-Member ScriptMethod SaveBiosSettings { param($a) $script:LenovoCalls.Add("save $a")
                        if ($a -ne 'svp1,ascii,us') { return [pscustomobject]@{ return = 'Access Denied' } }; [pscustomobject]@{ return = 'Success' } }; $o }
                } } }
        $logs = New-Object System.Collections.Generic.List[string]
        $ctx = @{ Log = { param($x) $logs.Add($x) }.GetNewClosure(); Variables = @{ NimbusHttpBootEntry = 'false' } }
        $step = [pscustomobject]@{ id = 's6'; params = [pscustomobject]@{ lenovo = [pscustomobject]@{ passwordSecret = 'bios-lenovo'
            settings = [pscustomobject]@{ SecureBoot = 'Enable'; FnKeyAsPrimary = 'Enable'; IPv6NetworkStack = 'Disable' } } } }
        $r = & $m { param($s, $c) Invoke-NimbusBiosSettingsCore $s $c } $step $ctx
        $calls = @(& $m { $script:LenovoCalls.ToArray() })
        $saved = @($calls | Where-Object { $_ -eq 'save svp1,ascii,us' }).Count
        $all = "$($r.Message) $($r.Friendly) $(@($r.Data.refused) -join ' ') $(@($logs) -join ' ')"
        $r.Data.password -eq 'stored' -and @($r.Data.refused).Count -eq 1 -and $r.Data.refused[0] -like "SecureBoot (*'Invalid Parameter'*" -and $r.Data.carriedOn -and
            (@($r.Data.actions) -join '|') -eq 'SetBiosSetting(FnKeyAsPrimary,Enable,***,ascii,us)|SetBiosSetting(IPv6NetworkStack,Disable,***,ascii,us)' -and $saved -eq 2 -and
            $r.Friendly -like 'Applied 2 BIOS settings (left as they were: SecureBoot)*' -and $r.Message -like '*not taken, left as they were (imaging carries on): SecureBoot (*' -and
            $all -notmatch 'svp1' -and @($logs | Where-Object { $_ -like 'Lenovo BIOS: the settings together were not taken*setting each on its own' }).Count -eq 1
    }
    finally {
        & $m { foreach ($n in 'Get-CimInstance', 'Get-WmiObject') { Remove-Item "function:script:$n" -ErrorAction SilentlyContinue }
            if ($script:Orig) { Set-Item function:script:Get-NimbusJobSecret $script:Orig.secret }; $script:Orig = $null; $script:LenovoCalls = $null; $script:LenovoSelections = $null }
    }
}
Check 'BIOS: Dell first password, then defaults alone, then settings, all validated, never shown' {
    $r = New-NimbusDellBiosPlan -Settings @{ TpmSecurity = 'Enabled'; SecureBoot = 'Enabled' } -LoadDefaults $true -Password 'Dl-New1' -PasswordState none
    ($r.Count -eq 3) -and (($r[0].Args -join ' ') -eq '--SetupPwd=Dl-New1') -and (($r[1].Args -join ' ') -eq '--sysdefaults=reset --ValSetupPwd=Dl-New1') -and
        (($r[2].Args -join ' ') -eq '--SecureBoot=Enabled --TpmSecurity=Enabled --ValSetupPwd=Dl-New1') -and -not (($r.Display -join ' ') -match 'Dl-New1')
}
Check 'BIOS: Dell password change, same password and no password' {
    $change = New-NimbusDellBiosPlan -Password 'Dl-New1' -CurrentPassword 'Dl-Old0'
    $same = New-NimbusDellBiosPlan -Settings @{ SecureBoot = 'Enabled' } -Password 'Dl-New1' -CurrentPassword 'Dl-New1'
    $none = New-NimbusDellBiosPlan -Settings @{ SecureBoot = 'Enabled' }
    (($change[0].Args -join ' ') -eq '--SetupPwd=Dl-New1 --ValSetupPwd=Dl-Old0') -and -not ($change[0].Display -match 'Dl-') -and
        ($same.Count -eq 1) -and (($same[0].Args -join ' ') -eq '--SecureBoot=Enabled --ValSetupPwd=Dl-New1') -and
        ($none.Count -eq 1) -and (($none[0].Args -join ' ') -eq '--SecureBoot=Enabled')
}
#endregion

#region Engine runs: what the splash gets
$engineScript = Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'
function New-SplashContext($Steps) {
    $ctx = @{ Plan = @{ jobId = 'test'; steps = $Steps }; Phase = 'winpe'; Log = {}; CurrentSeq = { 0 }
        Events = New-Object System.Collections.Generic.List[object]
        Api = { param($m, $p, $b) @{ value = 'test-secret-value' } }
        State = @{ started = $null; gate = @(@{ key = 'windows'; icon = 'wait'; text = 'Windows installed' }) }
        Patches = New-Object System.Collections.Generic.List[object]; Lines = New-Object System.Collections.Generic.List[string] }
    $ctx.Splash = { param([hashtable] $p) foreach ($k in $p.Keys) { $ctx.State[$k] = $p[$k] }; $ctx.Patches.Add($p) }.GetNewClosure()
    $ctx.SplashState = { $ctx.State }.GetNewClosure()
    $ctx.SplashLine = { param([string] $t) $ctx.Lines.Add($t) }.GetNewClosure()
    $ctx.Event = { param($phase, $step, $status, $percent, $message, $data) $ctx.Events.Add(@{ step = $step; status = $status; message = $message; percent = $percent; phase = $phase; data = $data }) }.GetNewClosure()
    return $ctx
}
Check 'Engine run: the ready check drops rows this device will not do at the start (Entra on a hybrid job, a switched-off step), keeps the rest' {
    $hy = New-SplashContext @(@{ id = 's1'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } },
        @{ id = 's2'; type = 'provisioning-package'; name = 'Entra'; phase = 'firstboot'; when = @(@{ var = 'JoinMethod'; equals = 'entra' }); params = @{} },
        @{ id = 's3'; type = 'offline-domain-join'; name = 'Domain'; phase = 'firstboot'; when = @(@{ var = 'JoinMethod'; equals = 'hybrid' }); params = @{} },
        @{ id = 's4'; type = 'secure-client'; name = 'VPN'; phase = 'firstboot'; disabled = $true; params = @{} })
    $hy.Variables = @{ JoinMethod = 'hybrid' }
    $hy.State.gate = @(@{ key = 'windows'; icon = 'wait'; text = 'Windows installed' }, @{ key = 'joined'; icon = 'wait'; text = 'Joined to Microsoft Entra' },
        @{ key = 'domain'; icon = 'wait'; text = 'Joined to the domain' }, @{ key = 'vpn'; icon = 'wait'; text = 'Company VPN' }, @{ key = 'bios'; icon = 'wait'; text = 'BIOS settings' })
    [void]@(& $engineScript -Context $hy)
    $keys = @($hy.State.gate | ForEach-Object { $_.key })
    $firstGate = [array]::IndexOf(@($hy.Patches | ForEach-Object { $_.ContainsKey('gate') }), $true)
    $firstStep = [array]::IndexOf(@($hy.Patches | ForEach-Object { [bool]$_.creep }), $true)
    ($keys -join ',') -eq 'windows,domain,bios' -and $firstGate -ge 0 -and ($firstStep -lt 0 -or $firstGate -lt $firstStep)
}
Check 'Engine run, undo before the wipe (0.14.28, the approved mockup): the box (name, site, sequence) shows before the first step and goes as the first erase step that runs comes up, before it starts; its bar runs over the usual times of the steps before it (9 + 6 = 15 s), by weight without them; an erase step whose condition does not hold is passed over; none after the wipe, in first boot or with no erase step' {
    $runUndo = {
        param($Steps, $Timing, $Vars, [switch] $Wiped, [string] $Phase = 'winpe', [switch] $NoUndo)
        $u = New-SplashContext $Steps
        $u.Phase = $Phase; if ($Wiped) { $u.Wiped = $true }
        if (-not $NoUndo) { $u.CanUndo = $true }
        if ($Vars) { $u.Variables = $Vars }
        if ($Timing) { $u.Plan.timing = @{ stepSeconds = $Timing } }
        $u.Plan.device = @{ name = 'MEX-L8PR2CP4'; site = 'MEX' }; $u.Plan.sequence = @{ name = 'Windows 11 25H2 (Hybrid)' }
        $order = New-Object System.Collections.Generic.List[string]; $undos = New-Object System.Collections.Generic.List[object]
        $sp0 = $u.Splash; $ev0 = $u.Event
        $u.Splash = { param([hashtable] $p) if ($p.ContainsKey('undo')) { $order.Add($(if ($p.undo) { 'undo-on' } else { 'undo-off' })); if ($p.undo) { $undos.Add($p.undo) } }; & $sp0 $p }.GetNewClosure()
        $u.Event = { param($phase, $step, $status, $percent, $message, $data) $order.Add("$step $status"); & $ev0 $phase $step $status $percent $message $data }.GetNewClosure()
        [void]@(& $engineScript -Context $u)
        @{ order = $order.ToArray(); undos = $undos.ToArray() }   # (@() of a List[object] of hashtables throws in PowerShell 5.1)
    }
    # As on a real device: facts, the engine's check before the wipe (its own step here, refusing off WinPE, so the run goes on), the erase.
    $before = @(@{ id = 's1'; type = 'wait'; name = 'Facts'; params = @{ seconds = 0 } }, @{ id = 's1b'; type = 'wait'; name = 'More facts'; params = @{ seconds = 0 } },
        @{ id = 'preflight'; type = 'preflight'; name = 'Check before the wipe'; continueOnError = $true; params = @{} })
    $erase = @{ id = 's2'; type = 'partition'; name = 'Erase'; continueOnError = $true; params = @{} }
    $after = @{ id = 's3'; type = 'wait'; name = 'After'; params = @{ seconds = 0 } }
    $a = & $runUndo ($before + @($erase, $after)) @{ s1 = 9; s1b = 6; preflight = 3; s2 = 40 }
    $o = $a.order
    $on = [array]::IndexOf($o, 'undo-on'); $off = [array]::IndexOf($o, 'undo-off')
    $preDone = [math]::Max([array]::IndexOf($o, 'preflight succeeded'), [array]::IndexOf($o, 'preflight failed'))
    $first = $on -ge 0 -and $on -lt [array]::IndexOf($o, 's1 started') -and $preDone -gt 0 -and $off -gt $preDone -and
        $off -lt [array]::IndexOf($o, 's2 started') -and @($o | Where-Object { $_ -like 'undo-*' }).Count -eq 2 -and
        $a.undos.Count -eq 1 -and $a.undos[0].seconds -eq 18 -and $a.undos[0].name -eq 'MEX-L8PR2CP4' -and $a.undos[0].site -eq 'MEX' -and $a.undos[0].sequence -eq 'Windows 11 25H2 (Hybrid)'
    $b = & $runUndo ($before + @($erase, $after)) $null
    $byWeight = $b.undos.Count -eq 1 -and $b.undos[0].seconds -is [int] -and $b.undos[0].seconds -ge 5 -and $b.undos[0].seconds -le 120 -and $b.undos[0].seconds -ne 18
    # An erase step skipped by its condition (an Entra-only one on a hybrid job) is passed over: the box goes at the one that runs, and the
    # bar leaves the skipped step's time out.
    $skipErase = @{ id = 's2'; type = 'partition'; name = 'Erase (entra)'; continueOnError = $true; params = @{}; when = @(@{ var = 'JoinMethod'; equals = 'entra' }) }
    $wipe = @{ id = 's2b'; type = 'secure-erase'; name = 'Wipe'; continueOnError = $true; params = @{} }
    $skipBefore = @{ id = 's1c'; type = 'wait'; name = 'Entra only'; params = @{ seconds = 0 }; when = @(@{ var = 'JoinMethod'; equals = 'entra' }) }
    $c = & $runUndo (@($before[0], $before[1], $skipBefore, $before[2]) + @($skipErase, $wipe, $after)) @{ s1 = 9; s1b = 6; s1c = 50; preflight = 3; s2 = 40 } @{ JoinMethod = 'hybrid' }
    $co = $c.order
    $skipped = $c.undos.Count -eq 1 -and $c.undos[0].seconds -eq 18 -and [array]::IndexOf($co, 's1c skipped') -ge 0 -and [array]::IndexOf($co, 's2 skipped') -ge 0 -and
        [array]::IndexOf($co, 'undo-off') -gt [array]::IndexOf($co, 's2 skipped') -and [array]::IndexOf($co, 'undo-off') -lt [array]::IndexOf($co, 's2b started')
    # None: after the wipe (a resume past s2), in first boot, and without an erase step.
    $d = & $runUndo ($before + @($erase, $after)) @{ s1 = 9 } -Wiped
    $e = & $runUndo @(@{ id = 'f1'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } }, @{ id = 'f2'; type = 'partition'; name = 'Erase'; phase = 'firstboot'; continueOnError = $true; params = @{} }) $null -Phase 'firstboot'
    $f = & $runUndo ($before + @($after)) $null
    # Nor where the bootstrap cannot go back to its menu or the job was not picked there (no Context.CanUndo, 0.14.29: an older stick, an
    # assignment, a claim, a restart pickup).
    $g = & $runUndo ($before + @($erase, $after)) @{ s1 = 9 } -NoUndo
    $none = -not ($d.order -match '^undo') -and -not ($e.order -match '^undo') -and -not ($f.order -match '^undo') -and -not ($g.order -match '^undo') -and
        @($g.order | Where-Object { $_ -eq 's2 started' }).Count -eq 1
    $first -and $byWeight -and $skipped -and $none
}
$okRun = New-SplashContext @(@{ id = 's1'; type = 'facts'; name = 'Facts'; params = @{} }, @{ id = 's2'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } },
    @{ id = 's3'; type = 'secret-check'; name = 'Secret'; params = @{ name = 'localadmin' } })
$okResult = @(& $engineScript -Context $okRun)[-1]
Check 'Engine run: plain sentences in the splash log, not the technical log' {
    $okResult -and (($okRun.Lines -join '|') -eq 'Checked this device|Finished waiting|Checked access to ServiceNow')
}
Check 'Engine run: percent climbs by weight to 100, each step creeps towards its end' {
    $p = @($okRun.Patches | Where-Object { $_.ContainsKey('percent') } | ForEach-Object { [int]$_.percent })
    $rising = $true; for ($i = 1; $i -lt $p.Count; $i++) { if ($p[$i] -lt $p[$i - 1]) { $rising = $false } }
    $first = $okRun.Patches | Where-Object { $_.creep } | Select-Object -First 1
    $rising -and ($p[-1] -eq 100) -and ($first.creep.key -eq 's1') -and ([math]::Abs($first.creep.to - 100 / 3) -lt 0.01) -and ($first.title -eq 'Checking this device')
}
Check 'Engine run: ServiceNow gets the overall percent and line the device shows, at most every 10 s and only on a change' {
    $w = $okRun.StepWeight; $n0 = $okRun.Events.Count
    $w.creepSeconds = 0; $w.shown = 0.0
    $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.5 -Detail 'Installing drivers: 20 of 40'
    $first = $okRun.Events[$okRun.Events.Count - 1]
    & $okRun.StepProgress -Fraction 0.6 -Detail 'Installing drivers: 24 of 40'
    $throttled = $okRun.Events.Count -eq $n0 + 1
    $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.6
    $carried = $okRun.Events[$okRun.Events.Count - 1].message -eq 'Installing drivers: 24 of 40'
    $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.6
    $unchanged = $okRun.Events.Count -eq $n0 + 2
    $expected = [int][math]::Floor(100 * ($w.before + ($w.after - $w.before) * 0.5) / $w.total)
    $first.status -eq 'progress' -and $first.step -eq 's3' -and $first.phase -eq 'engine' -and $first.percent -eq $expected -and $first.percent -gt 0 -and
        $first.message -eq 'Installing drivers: 20 of 40' -and $throttled -and $carried -and $unchanged
}
Check 'Engine run: during a slow step ServiceNow gets the percent the ring shows (its creep ahead of the measured value), never back, never past the step' {
    $w = $okRun.StepWeight
    $from = 100 * $w.before / $w.total; $to = 100 * $w.after / $w.total
    $w.shown = 0.0; $w.creepFrom = $from; $w.creepTo = $to; $w.creepSeconds = 100; $w.creepStart = (Get-Date).AddSeconds(-50); $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.0 -Detail 'Downloading Windows 11 Enterprise: 0.1 of 4.8 GB'
    $ring = $okRun.Events[$okRun.Events.Count - 1]
    # The splash's curve (Get-Creep): halfway through the time is 0.9 * (1 - 0.5 * 0.5) = 67.5% of the way.
    $mid = [int][math]::Floor($from + ($to - $from) * 0.675)
    # Later the creep is long done: 90% of the way, as the splash; a lower measured value never takes it back.
    $w.creepStart = (Get-Date).AddSeconds(-1000); $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.1 -Detail 'Downloading Windows 11 Enterprise: 0.5 of 4.8 GB'
    $cap = $okRun.Events[$okRun.Events.Count - 1]
    [math]::Abs($ring.percent - $mid) -le 1 -and $ring.percent -gt [int][math]::Floor($from) -and $cap.percent -eq [int][math]::Floor($from + ($to - $from) * 0.9)
}
Check 'Engine run: ServiceNow gets the time left the device shows (etaSeconds) at each step start and progress: falling, the screen''s number, never below the steps after the creep' {
    $starts = @($okRun.Events | Where-Object { $_.status -eq 'started' -and $_.step })
    $etas = @($starts | ForEach-Object { [int]$_.data.etaSeconds })
    $falling = $true; for ($i = 1; $i -lt $etas.Count; $i++) { if ($etas[$i] -ge $etas[$i - 1]) { $falling = $false } }
    $screen = @($okRun.Patches | Where-Object { $_.creep -and $_.title } | ForEach-Object { [int]$_.creep.eta })
    $w = $okRun.StepWeight
    $w.creepEta = 600; $w.creepSeconds = 120; $w.creepStart = (Get-Date).AddSeconds(-60); $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.2 -Detail 'Installing drivers: 8 of 40'
    $mid = [int]$okRun.Events[$okRun.Events.Count - 1].data.etaSeconds
    $w.creepStart = (Get-Date).AddSeconds(-1000); $w.posted = [datetime]::MinValue
    & $okRun.StepProgress -Fraction 0.3 -Detail 'Installing drivers: 12 of 40'
    $floor = [int]$okRun.Events[$okRun.Events.Count - 1].data.etaSeconds
    $starts.Count -eq 3 -and $falling -and $etas[0] -gt 0 -and ($etas -join ',') -eq ($screen -join ',') -and [math]::Abs($mid - 540) -le 2 -and $floor -eq 480
}
Check 'Engine run: usual step times from past runs (plan.timing.stepSeconds) set those steps'' creep and time left; a step without one keeps its weight at the pace' {
    $timed = New-SplashContext @(@{ id = 's1'; type = 'facts'; name = 'Facts'; params = @{} }, @{ id = 's2'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } },
        @{ id = 's3'; type = 'wait'; name = 'Pause again'; params = @{ seconds = 0 } })
    # As ServiceNow's JSON arrives on the device (an object, not a hashtable), with a bad value that is ignored.
    $timed.Plan.timing = [pscustomobject]@{ stepSeconds = [pscustomobject]@{ s1 = 120; s3 = 30; s9 = 'x' } }
    [void]@(& $engineScript -Context $timed)
    $creep = @{}; foreach ($p in @($timed.Patches | Where-Object { $_.creep -and $_.title })) { $creep[[string]$p.creep.key] = $p.creep }
    $eta = @{}; foreach ($e in @($timed.Events | Where-Object { $_.status -eq 'started' -and $_.step })) { $eta[[string]$e.step] = [int]$e.data.etaSeconds }
    & $timed.StepProgress -Fraction 0.5 -CreepTo 0.9 -Detail 'Halfway'
    $half = $timed.Patches[$timed.Patches.Count - 1].creep
    $creep.s1.seconds -eq 120 -and $creep.s3.seconds -eq 30 -and $creep.s2.seconds -gt 0 -and $creep.s2.seconds -ne 120 -and
        $eta.s3 -eq 30 -and $eta.s2 -eq ($creep.s2.seconds + 30) -and $eta.s1 -ge 150 -and $creep.s1.eta -eq $eta.s1 -and
        $half.eta -eq 15 -and $half.seconds -eq 12
}
Check 'Engine run: no secret value reaches the splash' { -not (($okRun.Patches | ConvertTo-Json -Depth 8) -match 'test-secret-value') }
Check 'Step progress: a fraction of the step, with a creep and time left' {
    & $okRun.StepProgress -Fraction 0.5 -CreepTo 0.9 -Detail 'Halfway'
    $last = $okRun.Patches[$okRun.Patches.Count - 1]
    ($last.percent -eq 83) -and ([math]::Abs($last.creep.to - 290 / 3) -lt 0.01) -and ($last.creep.eta -eq 4) -and ($last.detail -eq 'Halfway')
}
Check 'Step progress: a step that knows its pace sets the creep and time left itself' {
    & $okRun.StepProgress -Fraction 0.5 -CreepTo 0.9 -Detail 'Measured' -StepSecondsLeft 200
    $last = $okRun.Patches[$okRun.Patches.Count - 1]; $w = $okRun.StepWeight
    ($last.creep.seconds -eq 200) -and ($last.creep.eta -eq [int](200 + ($w.total - $w.after) * $w.spw))
}
$varRun = New-SplashContext @(
    @{ id = 'v1'; type = 'wait'; name = 'Not for this maker'; gate = 'bios'; when = @{ var = 'Vendor'; equals = 'no-such-maker' }; params = @{ seconds = 0 } },
    @{ id = 'v2'; type = 'wait'; name = 'Pause'; title = 'Pausing for {{JobNumber}}'; params = @{ seconds = '{{Wait}}' } },
    @{ id = 'v3'; type = 'wait'; name = 'Needs a variable'; params = @{ seconds = '{{NotSet}}' } })
$varRun.Plan.variables = @{ Wait = 0 }; $varRun.Plan.jobNumber = 'IMG0001042'
$varRun.State.gate = @(@{ key = 'bios'; icon = 'wait'; text = 'BIOS settings' }, @{ key = 'windows'; icon = 'wait'; text = 'Windows installed' })
$varResult = @(& $engineScript -Context $varRun)[-1]
Check 'Engine run: a condition skips (and drops its ready check row), variables fill in, wording overrides, a missing variable stops cleanly' {
    $skipped = $varRun.Events | Where-Object { $_.step -eq 'v1' -and $_.status -eq 'skipped' }
    $failed = $varRun.Events | Where-Object { $_.step -eq 'v3' -and $_.status -eq 'failed' }
    $titled = $varRun.Patches | Where-Object { $_.title -eq 'Pausing for IMG0001042' }
    (-not $varResult) -and $skipped -and $titled -and ($failed.message -like "*'NotSet' is not set*") -and
        (@($varRun.State.gate).Count -eq 1) -and ($varRun.State.gate[0].key -eq 'windows') -and ($varRun.Variables.Vendor) -and ($varRun.Variables.Phase -eq 'winpe')
}
$offRun = New-SplashContext @(
    @{ id = 'd1'; type = 'wait'; name = 'Join Entra'; gate = 'bios'; disabled = $true; skipReason = 'Intune test limit reached (3 of 3)'; params = @{ seconds = '{{NotSet}}' } },
    @{ id = 'd2'; type = 'user-capture'; name = 'Copy the user files off'; disabled = $true; params = @{} },
    @{ id = 'd3'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } })
$offRun.State.gate = @(@{ key = 'bios'; icon = 'wait'; text = 'BIOS settings' }, @{ key = 'windows'; icon = 'wait'; text = 'Windows installed' })
$offResult = @(& $engineScript -Context $offRun)[-1]
Check 'Engine run: a step ServiceNow switched off is skipped with its reason on the timeline and the screen, even a type this engine lacks' {
  try {
    $ev = $offRun.Events.ToArray()
    $s1 = @($ev | Where-Object { $_.step -eq 'd1' -and $_.status -eq 'skipped' })
    $s2 = @($ev | Where-Object { $_.step -eq 'd2' -and $_.status -eq 'skipped' })
    $ran = @($ev | Where-Object { ($_.step -eq 'd1' -or $_.step -eq 'd2') -and ($_.status -eq 'started' -or $_.status -eq 'failed') })
    $lines = @($offRun.Lines.ToArray() | Where-Object { $_ -like 'Skipped Join Entra: Intune test limit*' })
    $gate = @($offRun.State.gate)
    if (-not ($offResult -and $s1.Count -eq 1 -and $s1[0].message -eq 'Skipped: Intune test limit reached (3 of 3)' -and $s2.Count -eq 1 -and
        $s2[0].message -like 'Skipped: switched off*' -and $ran.Count -eq 0 -and $lines.Count -eq 1 -and $gate.Count -eq 1 -and $gate[0].key -eq 'windows')) {
        throw ("result {0}; s1 '{1}'; s2 '{2}'; ran {3}; lines {4}; gate {5}" -f [bool]$offResult, ($s1 | ForEach-Object { $_.message }), ($s2 | ForEach-Object { $_.message }), $ran.Count, (@($offRun.Lines) -join ' | '), $gate.Count)
    }
    $true
  } catch { throw "$($_.Exception.Message) AT $($_.InvocationInfo.ScriptLineNumber)" }
}
$badRun = New-SplashContext @(@{ id = 's1'; type = 'windows-apply'; name = 'Apply Windows'; params = @{} })
$badResult = @(& $engineScript -Context $badRun)[-1]
Check 'Engine run: a failed step marks its ready check and says why' {
    (-not $badResult) -and ($badRun.State.gate[0].icon -eq 'bad') -and ($badRun.State.gate[0].detail -like 'Refusing*') -and
        ($badRun.FailureTitle -eq 'Installing Windows') -and ($badRun.Lines[-1] -like 'Error: Refusing*')
}
#endregion

#region Wipe verification
Check 'Wipe: samples spread from the first to the last 4 KB block, aligned, as many as asked (fewer on a tiny disk)' {
    $o = @(Get-NimbusSampleOffsets -Size (80GB) -Count 4096); $t = @(Get-NimbusSampleOffsets -Size (16KB) -Count 4096)
    $o.Count -eq 4096 -and $o[0] -eq 0 -and $o[-1] -eq (80GB - 4096) -and @($o | Where-Object { $_ % 4096 }).Count -eq 0 -and
        (@($o | Sort-Object -Unique).Count -eq 4096) -and $t.Count -eq 4 -and $t[-1] -eq 12288 -and
        (@(Get-NimbusSampleOffsets -Size (16TB) -Count 4096))[-1] -eq (16TB - 4096)
}
Check 'Wipe: verified only when every marker is gone; one surviving marker fails it' {
    $before = @('a', 'b', 'c'); $ok = Measure-NimbusSamples -Before $before -After @('x', 'y', 'z'); $bad = Measure-NimbusSamples -Before $before -After @('x', 'b', 'z')
    $ok.verified -and $ok.samplesChanged -eq 3 -and -not $bad.verified -and $bad.samplesChanged -eq 2 -and -not (Measure-NimbusSamples -Before @() -After @()).verified
}
function New-FakeAtaDrive([int] $Word59, [int] $Word217 = 1, [string[]] $Refuse = @(), [switch] $Frozen, [switch] $NoIdentify, [switch] $NoHob, [int] $Polls = 2, [string[]] $FailLater = @()) {
    # A SATA drive as the ATA standard describes it: IDENTIFY (word 59 sanitize bits, word 217 rotation, the model byte-swapped),
    # SANITIZE erases that run for $Polls status reads, SANITIZE STATUS EXT (Count 15:8 in Prev[1]), refusals as ABORT.
    $id = New-Object byte[] 512
    [BitConverter]::GetBytes([uint16]$Word59).CopyTo($id, 118); [BitConverter]::GetBytes([uint16]$Word217).CopyTo($id, 434)
    $name = 'NIMBUS TEST DRIVE'.PadRight(40)
    for ($n = 0; $n -lt 20; $n++) { $id[54 + 2 * $n] = [byte][char]$name[2 * $n + 1]; $id[55 + 2 * $n] = [byte][char]$name[2 * $n] }
    $drive = @{ id = $id; refuse = $Refuse; frozen = [bool]$Frozen; noId = [bool]$NoIdentify; noHob = [bool]$NoHob; polls = $Polls; failLater = $FailLater
        busy = 0; failed = $false; completed = $false; readable = $true; action = $null; sent = New-Object System.Collections.Generic.List[string]; progress = 0 }
    $drive.ata = { param($Flags, $Prev, $Cur, $Length, $Timeout)
        $ok = [byte[]]@(0, 0, 0, 0, 0, 0x40, 0x50, 0); $abort = [byte[]]@(4, 0, 0, 0, 0, 0x40, 0x51, 0)
        if ([int]$Cur[6] -eq 0xEC) {
            $drive.sent.Add("identify/$Flags/$Length")
            if ($drive.noId) { return @{ err = 1; Prev = $Prev; Cur = $Cur; Data = $null } }
            return @{ err = 0; Prev = (New-Object byte[] 8); Cur = $ok; Data = $drive.id }
        }
        $f = [int]$Cur[0]
        if ($f -eq 0) {
            $drive.sent.Add("status/$($Cur[1])/$Flags")
            if ($Cur[1] -band 1) { $drive.failed = $false }
            if ($drive.busy -gt 0) {
                $drive.busy--
                if ($drive.busy -eq 0) { if ($drive.failLater -contains $drive.action) { $drive.failed = $true } else { $drive.completed = $true }; $drive.readable = $true }
            }
            $hi = 0; if ($drive.completed) { $hi += 0x80 }; if ($drive.busy -gt 0) { $hi += 0x40 }; if ($drive.frozen) { $hi += 0x20 }
            if ($drive.noHob) { $hi = 0 }
            $c = $(if ($drive.failed) { $abort } else { [byte[]]@(0, 0, 0x00, 0x80, 0, 0x40, 0x50, 0) })
            return @{ err = 0; Prev = [byte[]]@(0, $hi, 0, 0, 0, 0, 0, 0); Cur = $c }
        }
        $what = @{ 0x11 = 'crypto'; 0x12 = 'block'; 0x14 = 'overwrite' }[$f]
        $drive.sent.Add(('{0}/{1:X2}/{2:X2}{3:X2}{4:X2}{5:X2}{6:X2}{7:X2}/{8}' -f $what, $Cur[1], $Prev[4], $Prev[3], $Prev[2], $Cur[4], $Cur[3], $Cur[2], [int]$Flags))
        if ($drive.frozen -or $drive.refuse -contains $what) { return @{ err = 0; Prev = (New-Object byte[] 8); Cur = $abort } }
        $drive.action = $what; $drive.busy = $drive.polls; $drive.completed = $false; $drive.readable = $false
        return @{ err = 0; Prev = (New-Object byte[] 8); Cur = $ok }
    }.GetNewClosure()
    $drive.probe = { $drive.readable }.GetNewClosure()
    return $drive
}
function Invoke-FakeAtaSanitize($Drive, [int] $Minutes = 60) {
    $lines = New-Object System.Collections.Generic.List[string]; $ticks = @{ n = 0 }
    $r = Invoke-NimbusAtaSanitize -Ata $Drive.ata -Probe $Drive.probe -Wait { } -Minutes $Minutes -SizeGB 500 `
        -Log { param($m, $l) $lines.Add("$l $m") }.GetNewClosure() -Progress { param($f, $t) $ticks.n++ }.GetNewClosure()
    return @{ r = $r; lines = $lines; ticks = $ticks.n; sent = @($Drive.sent) }
}
Check 'Wipe (SATA Purge): the SANITIZE registers carry the ACS-3 signatures, FAILURE MODE and one overwrite pass; status can clear a failure' {
    $hex = { param($t) ((@($t.Cur) + @($t.Prev)) | ForEach-Object { '{0:X2}' -f $_ }) -join '' }
    (& $hex (New-NimbusAtaSanitizeTaskFile crypto)) -eq '1110707972' + '40B400' + '0000430000000000' -and
        (& $hex (New-NimbusAtaSanitizeTaskFile block)) -eq '121072456B' + '40B400' + '0000420000000000' -and
        (& $hex (New-NimbusAtaSanitizeTaskFile overwrite)) -eq '1411000000' + '40B400' + '000000574F000000' -and
        (& $hex (New-NimbusAtaSanitizeTaskFile status -ClearFailure)) -eq '0001000000' + '40B400' + '0000000000000000' -and
        (& $hex (New-NimbusAtaSanitizeTaskFile status)) -eq '0000000000' + '40B400' + '0000000000000000'
}
Check 'Wipe (SATA Purge): IDENTIFY word 59 and 217 and the byte-swapped model are read; the status registers give progress, frozen and errors' {
    $ssd = Read-NimbusAtaIdentify (New-FakeAtaDrive 0xB000).id
    $hdd = Read-NimbusAtaIdentify (New-FakeAtaDrive 0x5000 7200).id
    $s = Read-NimbusAtaSanitizeStatus ([byte[]]@(4, 0, 0, 0x80, 0, 0x40, 0x51, 0)) ([byte[]]@(0, 0x60, 0, 0, 0, 0, 0, 0))
    $ssd.sanitize -and $ssd.crypto -and $ssd.block -and -not $ssd.overwrite -and $ssd.solidState -and $ssd.model -eq 'NIMBUS TEST DRIVE' -and
        $hdd.sanitize -and $hdd.overwrite -and -not $hdd.crypto -and -not $hdd.solidState -and $hdd.rotationRate -eq 7200 -and
        $s.error -and $s.aborted -and $s.inProgress -and $s.frozen -and -not $s.completed -and $s.progress -eq 0.5 -and
        $null -eq (Read-NimbusAtaIdentify (New-Object byte[] 100))
}
Check 'Wipe (SATA Purge): a solid-state drive gets CRYPTO SCRAMBLE EXT, polled to completed without error, confirmed' {
    $x = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000)
    $x.r.ok -and $x.r.technique -eq 'crypto scramble' -and $x.r.confirmed -and $x.r.tool -like 'ATA SANITIZE*' -and -not $x.r.note -and $x.ticks -eq 1 -and
        ($x.sent -join ',') -eq 'identify/3/512,status/0/9,crypto/10/000043727970/9,status/0/9,status/0/9'
}
Check 'Wipe (SATA Purge): a refused crypto scramble is left (status clears the failure) and block erase does it, noted' {
    $x = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -Refuse crypto)
    $x.r.ok -and $x.r.technique -eq 'block erase' -and $x.r.note -eq 'after the drive refused crypto scramble (ATA error 0x04)' -and
        ($x.sent -join ',') -eq 'identify/3/512,status/0/9,crypto/10/000043727970/9,status/1/9,block/10/0000426B4572/9,status/0/9,status/0/9'
}
Check 'Wipe (SATA Purge): a crypto scramble the drive reports as failed is cleared and block erase follows' {
    $x = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -FailLater crypto)
    $x.r.ok -and $x.r.technique -eq 'block erase' -and $x.r.note -eq 'after the drive reports that crypto scramble failed' -and
        @($x.sent | Where-Object { $_ -eq 'status/1/9' }).Count -eq 1 -and @($x.lines | Where-Object { $_ -like 'WARN*failed*' }).Count -eq 1
}
Check 'Wipe (SATA Purge): nothing is sent when the BIOS froze sanitize, the drive has none, only OVERWRITE on a solid-state drive, or no IDENTIFY' {
    $frozen = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -Frozen)
    $none = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0x0000)
    $ssdOw = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0x5000 1)
    $noId = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -NoIdentify)
    $erases = @(@($frozen.sent) + @($none.sent) + @($ssdOw.sent) + @($noId.sent) | Where-Object { $_ -match '^(crypto|block|overwrite)/' }).Count
    -not $frozen.r.ok -and $frozen.r.note -like '*frozen*BIOS*' -and -not $none.r.ok -and $none.r.note -like '*no ATA SANITIZE*word 59*' -and
        -not $ssdOw.r.ok -and $ssdOw.r.note -like '*only OVERWRITE EXT*solid-state*' -and -not $noId.r.ok -and $noId.r.note -eq 'the drive did not answer ATA IDENTIFY (Windows error 1)' -and
        $erases -eq 0
}
Check 'Wipe (SATA Purge): a hard drive with only OVERWRITE EXT gets one pass of zeros by the drive (Purge for a hard drive)' {
    $x = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0x5000 7200)
    $x.r.ok -and $x.r.technique -eq 'overwrite by the drive, one pass of zeros' -and $x.r.confirmed -and
        @($x.sent | Where-Object { $_ -eq 'overwrite/11/4F5700000000/9' }).Count -eq 1
}
Check 'Wipe (SATA Purge): a controller that returns no status bits: done once the disk reads again three times, unconfirmed, the markers decide' {
    $x = Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -NoHob -Polls 4)
    $x.r.ok -and -not $x.r.confirmed -and $x.r.note -like '*did not report the outcome*' -and @($x.sent | Where-Object { $_ -like 'status/0/*' }).Count -eq (1 + 4 + 2)
}
Check 'Wipe (SATA Purge): a sanitize still running at the time limit stops the step, saying it goes on inside the drive' {
    Throws { Invoke-FakeAtaSanitize (New-FakeAtaDrive 0xB000 -Polls 1000) -Minutes 1 } '*did not finish within 1 minutes*goes on inside the drive*'
}
Check 'Wipe (SATA Purge): ATA_PASS_THROUGH_EX is laid out as ntddscsi.h (x64: 48 bytes, offset at 24, registers at 32 and 40); the step sends SATA and RAID drives to it' {
    & (Get-Module NimbusSteps) { Initialize-NimbusDiskIo }
    $data = New-Object byte[] 512; $data[0] = 0xAB
    $in = [NimbusDiskIo]::PackAta(0x03, [byte[]]@(1, 2, 3, 4, 5, 6, 7, 8), [byte[]]@(9, 10, 11, 12, 13, 14, 0xEC, 16), $data, 10)
    $out = [NimbusDiskIo]::PackAta(0x05, (New-Object byte[] 8), (New-Object byte[] 8), $data, 30)
    $src = [IO.File]::ReadAllText($moduleFile)
    [IntPtr]::Size -eq 8 -and [NimbusDiskIo]::HeadSize -eq 48 -and $in.Length -eq 560 -and [BitConverter]::ToUInt16($in, 0) -eq 48 -and
        [BitConverter]::ToUInt16($in, 2) -eq 3 -and [BitConverter]::ToInt32($in, 8) -eq 512 -and [BitConverter]::ToInt32($in, 12) -eq 10 -and
        [BitConverter]::ToInt64($in, 24) -eq 48 -and $in[32] -eq 1 -and $in[39] -eq 8 -and $in[40] -eq 9 -and $in[46] -eq 0xEC -and
        $in[48] -eq 0 -and $out[48] -eq 0xAB -and
        $src -match "\`$bus -in 'SATA', 'ATA', 'RAID'" -and $src -match 'Invoke-NimbusAtaSanitize -Disk \$d\.Number' -and $src -match 'note = \$note; ata = \$ataFacts \}'
}
Check 'Wipe: the steps refuse to run outside WinPE' {
    (Throws { Invoke-StepSecureErase @{ id = 'w'; params = @{} } @{} } '*WinPE*') -and (Throws { Invoke-StepPowerOff @{ id = 'p'; params = @{} } @{} } '*WinPE*')
}
#endregion

#region Dashboard displays
Check 'Dashboard: the list from ServiceNow (step params, else the plan) with defaults; a missing name or page, an http page or 5 s per page is refused with the reason' {
    $step = @{ params = @{ dashboards = @(
        [pscustomobject]@{ name = ' CHI NOC wall '; pages = @('https://example.service-now.com/a', ' https://example.service-now.com/b '); account = 'noc@contoso.com' },
        [pscustomobject]@{ name = 'Ops room'; pages = @('https://example.service-now.com/c'); everySeconds = 30; kiosk = $false; teams = $true }) } }
    $l = Get-NimbusDashboardList -Step $step -Plan $null
    $fromPlan = Get-NimbusDashboardList -Step @{ params = @{} } -Plan ([pscustomobject]@{ dashboards = @(@{ name = 'Plan one'; pages = @('https://x.example.com/') }) })
    $bad = { param($d) try { Get-NimbusDashboardList -Step @{ params = @{ dashboards = @($d) } } -Plan $null | Out-Null; '' } catch { $_.Exception.Message } }
    $l.Count -eq 2 -and $l[0].name -eq 'CHI NOC wall' -and $l[0].pages[1] -eq 'https://example.service-now.com/b' -and $l[0].everySeconds -eq 60 -and $l[0].kiosk -and -not $l[0].teams -and
        $l[0].account -eq 'noc@contoso.com' -and $l[1].everySeconds -eq 30 -and -not $l[1].kiosk -and $l[1].teams -and $fromPlan.Count -eq 1 -and $fromPlan[0].name -eq 'Plan one' -and
        (& $bad @{ pages = @('https://a.example.com') }) -like '*has no name*' -and (& $bad @{ name = 'X'; pages = @() }) -like "*'X'*has no page*" -and
        (& $bad @{ name = 'X'; pages = @('http://a.example.com') }) -like '*page 1 is not an https link*' -and (& $bad @{ name = 'X'; pages = @('https://a.example.com'); everySeconds = 5 }) -like '*10 to 3600*' -and
        (Get-NimbusDashboardSummary $l[0]) -eq '2 pages, each for 60 s, full screen, Teams off' -and (Get-NimbusDashboardSummary $l[1]) -eq '1 page, Teams on'
}
Check 'Dashboard: the account is a Microsoft 365 sign-in (domain AzureAD); a local name only for lab stand-ins; the sign-in check words Windows'' errors and tries the sign-in name alone when the domain is refused' {
    $m365 = Test-NimbusDashboardAccount -Account ' noc-display@contoso.com '
    $localNo = Test-NimbusDashboardAccount -Account 'nimdash'
    $localYes = Test-NimbusDashboardAccount -Account 'nimdash' -AllowLocal
    $junk = Test-NimbusDashboardAccount -Account 'not an account' -AllowLocal
    $calls = New-Object System.Collections.Generic.List[string]
    $win = { param($u, $d, $p) $calls.Add("$u|$d"); if ($p -ne 'right') { return 1326 }; if ($d -eq 'AzureAD') { return 1355 }; return 0 }.GetNewClosure()
    $ok = Test-NimbusDashboardSignIn -Account 'noc@contoso.com' -Domain 'AzureAD' -Password 'right' -Logon $win
    $wrong = Test-NimbusDashboardSignIn -Account 'noc@contoso.com' -Domain 'AzureAD' -Password 'nope' -Logon $win
    $loc = Test-NimbusDashboardSignIn -Account 'nimdash' -Domain '.' -Password 'right' -Logon $win
    $m365.ok -and $m365.account -eq 'noc-display@contoso.com' -and $m365.domain -eq 'AzureAD' -and -not $m365.local -and -not $localNo.ok -and $localNo.why -like '*name@company.com*' -and
        $localYes.ok -and $localYes.local -and $localYes.domain -eq '.' -and -not $junk.ok -and
        $ok.ok -and ($calls[0] -eq 'noc@contoso.com|AzureAD') -and ($calls[1] -eq 'noc@contoso.com|') -and -not $wrong.ok -and $wrong.code -eq 1326 -and $wrong.why -eq 'The user name or password is incorrect.' -and
        $loc.ok -and $calls[-1] -eq 'nimdash|.' -and (Get-NimbusLogonErrorText 1330 'a@b.com') -like '*a@b.com*expired*' -and (Get-NimbusLogonErrorText 9999 'a@b.com') -like '*error 9999*'
}
Check 'Dashboard: the automatic sign-in never puts the password in the registry (the LSA secret holds it); the display''s machine settings and the starter at every sign-in; Windows Hello stays only when asked' {
    $v = Get-NimbusAutoLogonValues 'noc@contoso.com' 'AzureAD'
    $m = Get-NimbusDashboardMachineValues -Root 'C:\ProgramData\NimbusDashboard'
    $keep = Get-NimbusDashboardMachineValues -Root 'C:\ProgramData\NimbusDashboard' -KeepHello
    $run = @($m | Where-Object { $_[1] -eq 'Nimbus Dashboard' })[0]
    $hello = @($m | Where-Object { $_[0] -like '*PassportForWork' }).Count; $helloKept = @($keep | Where-Object { $_[0] -like '*PassportForWork' }).Count
    Initialize-NimbusDashboardNative
    ($v.Keys -join ',') -eq 'AutoAdminLogon,DefaultUserName,DefaultDomainName' -and $v.AutoAdminLogon -eq '1' -and $v.DefaultDomainName -eq 'AzureAD' -and -not $v.Contains('DefaultPassword') -and
        (Get-NimbusAutoLogonValues 'nimdash' '.').DefaultDomainName -eq '.' -and
        $run[0] -like 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run' -and $run[2] -eq (Get-NimbusDashboardStartCommand -Root 'C:\ProgramData\NimbusDashboard') -and
        @($m | Where-Object { $_[1] -eq 'HideFirstRunExperience' -and $_[2] -eq 1 }).Count -eq 1 -and @($m | Where-Object { $_[1] -eq 'EnableFirstLogonAnimation' -and $_[2] -eq 0 }).Count -eq 1 -and
        @($m | Where-Object { $_[0] -like '*\Policies\Microsoft\Edge' -and $_[1] -eq 'HideRestoreDialogEnabled' -and $_[2] -eq 1 }).Count -eq 1 -and
        # IMG0001321: "Translate page from Russian?" over the dashboard; no other Edge bubble or promotional tab either.
        (@(foreach ($pol in @(@('TranslateEnabled', 0), @('ShowRecommendationsEnabled', 0), @('PromotionalTabsEnabled', 0), @('ShowMicrosoftRewards', 0), @('SyncDisabled', 1))) {
                    @($m | Where-Object { $_[0] -eq 'HKLM:\SOFTWARE\Policies\Microsoft\Edge' -and $_[1] -eq $pol[0] -and $_[2] -eq $pol[1] -and $_[3] -eq 'DWord' }).Count }) -join ',') -eq '1,1,1,1,1' -and
        @($m | Where-Object { $_[1] -eq 'BrowserSignin' }).Count -eq 0 -and
        $hello -eq 2 -and $helloKept -eq 0 -and ('NimbusLsa' -as [type]).GetMethod('Store') -and ('NimbusLsa' -as [type]).GetMethod('TestLogon')
}
Check 'Dashboard starter: only the display''s own account (any case); one page full screen is Edge''s kiosk, several pages one full-screen window with a tab each, not full screen a maximized window' {
    . (Join-Path $repo 'engine\Start-NimbusDashboard.ps1')
    $one = Get-EdgeArguments ([pscustomobject]@{ pages = @('https://a.example.com/x'); kiosk = $true })
    $many = Get-EdgeArguments ([pscustomobject]@{ pages = @('https://a.example.com/x', 'https://a.example.com/y'); kiosk = $true })
    $win = Get-EdgeArguments ([pscustomobject]@{ pages = @('https://a.example.com/x'); kiosk = $false })
    $cloud = [pscustomobject]@{ account = 'NOC@contoso.com'; local = $false }; $loc = [pscustomobject]@{ account = 'nimdash'; local = $true }
    ($one[0..2] -join ' ') -eq '--kiosk https://a.example.com/x --edge-kiosk-type=fullscreen' -and $many -contains '--start-fullscreen' -and $many[-2] -eq 'https://a.example.com/x' -and $many[-1] -eq 'https://a.example.com/y' -and
        $win -contains '--start-maximized' -and $win -notcontains '--kiosk' -and
        (Test-DashboardAccount $cloud @{ upn = 'noc@CONTOSO.com'; name = 'noc' }) -and -not (Test-DashboardAccount $cloud @{ upn = 'someone@contoso.com'; name = 'x' }) -and
        (Test-DashboardAccount $loc @{ upn = ''; name = 'NimDash' }) -and -not (Test-DashboardAccount $loc @{ upn = ''; name = 'pat' })
}
Check 'Dashboard in first boot: the wait stops imaging time; the automatic sign-in is set after the setup session is gone and the password dropped; the run has no time limit (it waits while the token works); the ready watch checks Edge opened' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1')); $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $kiosk = $fb.IndexOf("`nRemove-Kiosk`r`n"); $auto = $fb.IndexOf('Set-NimbusAutoLogon -Account $dashSet.account')
    $fb -match "function Wait-FirstBootDashboard" -and $fb -match "state = 'dashboard'[^\r\n]*elapsedStop = \`$imagedAt" -and $fb -match 'rsa\.Decrypt\(' -and
        $kiosk -gt 0 -and $auto -gt $kiosk -and $fb -match 'finally \{ \$dashSet\.password = \$null \}' -and $fb -match "type -eq 'dashboard' -and[^\r\n]*runHours = 0 \}" -and
        $fb -notmatch 'Write-FirstBootLog[^\r\n]*\$pw\b' -and $rw -match 'Wait-NimbusDashboardWindow -Minutes \$mins' -and $rw -match 'powercfg\.exe /change \$a 0'
}
Check 'Dashboard starter at sign-in (IMG0001313, IMG0001321): where Windows has wscript.exe, HKLM Run is wscript and Start-NimbusDashboard.vbs, which starts PowerShell hidden; that command line, started as Explorer starts Run entries, really runs the starter under wscript with no visible console window; the dashboard step writes the .vbs; never conhost --headless (EDR rules); with no wscript.exe, powershell.exe hidden itself' {
    $cmd = Get-NimbusDashboardStartCommand -Root 'C:\ProgramData\NimbusDashboard'
    $want = '"' + $env:SystemRoot + '\System32\wscript.exe" //B //Nologo "C:\ProgramData\NimbusDashboard\Start-NimbusDashboard.vbs"'
    $run = @((Get-NimbusDashboardMachineValues -Root 'C:\ProgramData\NimbusDashboard') | Where-Object { $_[1] -eq 'Nimbus Dashboard' })[0]
    $noVbs = Join-Path $env:TEMP ('nimbus-dash-novbs-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path (Join-Path $noVbs 'System32') | Out-Null
    $fallback = Get-NimbusDashboardStartCommand -Root 'C:\ProgramData\NimbusDashboard' -WindowsDir $noVbs
    Remove-Item $noVbs -Recurse -Force -ErrorAction SilentlyContinue
    $vbs = Get-NimbusDashboardVbsText -Root 'C:\ProgramData\NimbusDashboard'
    # Live: the Run value started as Explorer starts it (a normal window asked for), the .vbs as the step writes it, and a stand-in
    # starter that notes its own process, its parent and whether its console window is visible.
    $root = Join-Path $env:TEMP ('nimbus-dash-run-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path $root | Out-Null
    $mark = Join-Path $root 'ran.txt'
    [IO.File]::WriteAllText((Join-Path $root 'Start-NimbusDashboard.vbs'), (Get-NimbusDashboardVbsText -Root $root), (New-Object Text.ASCIIEncoding))
    [IO.File]::WriteAllText((Join-Path $root 'Start-NimbusDashboard.ps1'), (@(
            'Add-Type -Namespace NimbusRunTest -Name Con -MemberDefinition ''[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);'''
            '$me = Get-CimInstance Win32_Process -Filter "ProcessId = $PID"'
            "Set-Content -LiteralPath '$mark' -Value @(('ran ' + [Diagnostics.Process]::GetCurrentProcess().ProcessName), ('visible ' + [NimbusRunTest.Con]::IsWindowVisible([NimbusRunTest.Con]::GetConsoleWindow())), ('parent ' + `$me.ParentProcessId))"
        ) -join "`r`n"))
    $line = [string]@((Get-NimbusDashboardMachineValues -Root $root) | Where-Object { $_[1] -eq 'Nimbus Dashboard' })[0][2]
    $ran = @(); $exe = ''; $p = $null
    if ($line -match '^"([^"]+)"\s+(.*)$') {
        $exe = Split-Path $Matches[1] -Leaf
        $p = Start-Process -FilePath $Matches[1] -ArgumentList $Matches[2] -WindowStyle Normal -PassThru
        if (-not $p.WaitForExit(60000)) { $p.Kill() }
        for ($i = 0; $i -lt 120 -and -not (Test-Path $mark); $i++) { Start-Sleep -Milliseconds 250 }
        Start-Sleep -Milliseconds 300
        if (Test-Path $mark) { $ran = @([IO.File]::ReadAllLines($mark)) }
    }
    Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
    $fn = (Get-Command Invoke-StepDashboard).ScriptBlock.ToString(); $set = (Get-Command Set-NimbusDashboardMachine).ScriptBlock.ToString()
    # The starter's parent is the Run entry's own program (wscript, which has ended by now: it does not wait).
    if ($exe -ne 'wscript.exe' -or ($ran -join '|') -ne "ran powershell|visible False|parent $($p.Id)") { throw "Run entry $exe started: $($ran -join ' / ')" }
    $cmd -eq $want -and $run[2] -eq $want -and $run[2] -notmatch 'conhost|--headless' -and
        $fallback -eq ('"' + $noVbs + '\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\ProgramData\NimbusDashboard\Start-NimbusDashboard.ps1"') -and
        $vbs -eq 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\ProgramData\NimbusDashboard\Start-NimbusDashboard.ps1""", 0, False' -and
        $fn -match "WriteAllText\(\(Join-Path \`$root 'Start-NimbusDashboard\.vbs'\), \(Get-NimbusDashboardVbsText -Root \`$root\)" -and $fn -notmatch "Remove-Item \(Join-Path \`$root 'Start-NimbusDashboard\.vbs'\)" -and
        $set -match "if \(-not \(Test-Path -LiteralPath \(Join-Path \`$env:SystemRoot 'System32\\wscript\.exe'\)\)\) \{\s+try \{ Set-NimbusDashboardDefaultConsole \}"
}
Check 'Dashboard starter without VBScript (no wscript.exe): the display account''s default terminal is the console host, so powershell.exe -WindowStyle Hidden stays hidden: in the default user''s hive at imaging (loaded, both values, always unloaded) and by the starter for its own account; nothing changes where wscript.exe is' {
    $values = Get-NimbusDashboardConsoleValues
    $script:dcCalls = New-Object Collections.Generic.List[string]
    Set-NimbusDashboardDefaultConsole -Hive 'C:\Users\Default\NTUSER.DAT' -Reg { param([string[]] $A) $script:dcCalls.Add($A -join ' '); 0 }
    $ok = @($script:dcCalls)
    $script:dcCalls.Clear()
    $failed = Throws { Set-NimbusDashboardDefaultConsole -Hive 'x' -Reg { param([string[]] $A) $script:dcCalls.Add($A[0]); if ($A[0] -eq 'add') { 5 } else { 0 } } } '*default terminal*'
    $afterFail = @($script:dcCalls) -join ','
    . (Join-Path $repo 'engine\Start-NimbusDashboard.ps1')
    $base = 'HKCU:\Software\NimbusTest-' + [guid]::NewGuid().ToString('N').Substring(0, 8); $key = "$base\Console\%%Startup"
    $noVbs = Join-Path $env:TEMP ('nimbus-dash-novbs-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path (Join-Path $noVbs 'System32') | Out-Null
    try {
        $withVbs = Set-DashboardConsoleHost -Key $key -WindowsDir $env:SystemRoot; $untouched = -not (Test-Path -LiteralPath $key)
        $first = Set-DashboardConsoleHost -Key $key -WindowsDir $noVbs; $again = Set-DashboardConsoleHost -Key $key -WindowsDir $noVbs
        $set = Get-ItemProperty -LiteralPath $key
    }
    finally { Remove-Item $base -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item $noVbs -Recurse -Force -ErrorAction SilentlyContinue }
    $g = '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}'
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\Start-NimbusDashboard.ps1'))
    (($values | ForEach-Object { $_ -join '=' }) -join ',') -eq "DelegationConsole=$g,DelegationTerminal=$g" -and
        ($ok -join ' | ') -eq "load HKU\NimbusDashDefault C:\Users\Default\NTUSER.DAT | add HKU\NimbusDashDefault\Console\%%Startup /v DelegationConsole /t REG_SZ /d $g /f | add HKU\NimbusDashDefault\Console\%%Startup /v DelegationTerminal /t REG_SZ /d $g /f | unload HKU\NimbusDashDefault" -and
        $failed -and $afterFail -eq 'load,add,unload' -and
        $withVbs -eq $false -and $untouched -and $first -eq $true -and $again -eq $false -and $set.DelegationConsole -eq $g -and $set.DelegationTerminal -eq $g -and
        $src -match 'try \{ if \(Set-DashboardConsoleHost\) \{'
}
Check 'Dashboard starter: a local display account is found by its name when whoami /upn prints nothing (IMG0001313: $null.Trim() lost the name, the log said "Signed in as  ," and Edge never opened); a Microsoft 365 one by its sign-in name; the real starter takes this account' {
    . (Join-Path $repo 'engine\Start-NimbusDashboard.ps1')   # and its error handling (Continue), as at a sign-in
    $loc =[pscustomobject]@{ account = $env:USERNAME.ToUpper(); local = $true }; $cloud = [pscustomobject]@{ account = 'NOC@contoso.com'; local = $false }
    $none = Get-DashboardIdentity -Upn { }
    $errOnly = Get-DashboardIdentity -Upn { cmd.exe /c 'echo ERROR: Unable to get User Principal Name (UPN) 1>&2' 2>$null }
    $upn = Get-DashboardIdentity -Upn { '', '  noc@contoso.com  ' }
    $real = Get-DashboardIdentity
    # The real starter, as Windows starts it at a sign-in (-File, its own error handling), against this account and against another
    # one: it takes this account (it stops at the one-starter-per-sign-in lock, held here, so no Edge opens), and says no to the other
    # with the name it found. Its log goes to a stand-in LOCALAPPDATA.
    $work = Join-Path $env:TEMP ('nimbus-dash-id-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path $work | Out-Null
    $starter = Join-Path $work 'Start-NimbusDashboard.ps1'; Copy-Item (Join-Path $repo 'engine\Start-NimbusDashboard.ps1') $starter
    $logs = @{}; $held = New-Object Threading.Mutex($false, 'Local\NimbusDashboard'); $own = $held.WaitOne(0); $oldLad = $env:LOCALAPPDATA
    try {
        if (-not $own) { throw 'The dashboard lock is taken on this machine; the live part cannot run safely' }
        foreach ($who in @(@{ k = 'me'; a = $env:USERNAME }, @{ k = 'other'; a = 'someone-else' })) {
            $cfgFile = Join-Path $work "$($who.k).json"
            [IO.File]::WriteAllText($cfgFile, (@{ name = 'Test wall'; account = $who.a; local = $true; pages = @('https://example.com/'); everySeconds = 20; kiosk = $true; teams = $false } | ConvertTo-Json))
            $env:LOCALAPPDATA = Join-Path $work "lad-$($who.k)"
            $p = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', "`"$starter`"", '-Config', "`"$cfgFile`"", '-Seconds', '1') -WindowStyle Hidden -PassThru
            if (-not $p.WaitForExit(60000)) { $p.Kill(); throw 'The starter did not stop at the lock within 60 s' }
            $lf = Join-Path $env:LOCALAPPDATA 'Nimbus\dashboard.log'
            $logs[$who.k] = $(if (Test-Path $lf) { [IO.File]::ReadAllText($lf) } else { '' })
        }
    }
    finally { $env:LOCALAPPDATA = $oldLad; if ($own) { $held.ReleaseMutex() }; $held.Dispose(); Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
    $none.upn -eq '' -and $none.name -eq $env:USERNAME -and $errOnly.upn -eq '' -and $errOnly.name -eq $env:USERNAME -and $upn.upn -eq 'noc@contoso.com' -and
        $real.name -eq $env:USERNAME -and (Test-DashboardAccount $loc $none) -and (Test-DashboardAccount $cloud $upn) -and -not (Test-DashboardAccount $cloud $none) -and
        $logs.me -notmatch "not the display's account" -and $logs.other -match "Signed in as '[^']*' '$([regex]::Escape($env:USERNAME))', not the display's account \(someone-else\)"
}
Check 'Dashboard starter: Edge''s window is a visible, unowned top-level window with a title of an Edge process in this session (never a bubble, a hidden or untitled window, another program''s or another session''s), found in Windows'' own window list; a moment without it opens no second window; it reports that window for the ready watch; the display is kept awake with a flag Windows PowerShell 5.1 can pass (0x80000003 as UInt32)' {
    . (Join-Path $repo 'engine\Start-NimbusDashboard.ps1')
    # NIMTEST-02: Process.MainWindowHandle named an untitled Edge bubble now and then, and the starter opened a second window.
    $bubble = [pscustomobject]@{ Pid = 14; Handle = 4141; Visible = $true; Owned = $false; Title = '' }
    $hidden = [pscustomobject]@{ Pid = 14; Handle = 4242; Visible = $false; Owned = $false; Title = 'Edge hidden' }
    $popup = [pscustomobject]@{ Pid = 14; Handle = 4343; Visible = $true; Owned = $true; Title = 'Translate' }
    $notEdge = [pscustomobject]@{ Pid = 99; Handle = 4545; Visible = $true; Owned = $false; Title = 'Task Manager' }
    $frame = [pscustomobject]@{ Pid = 14; Handle = 4444; Visible = $true; Owned = $false; Title = ' Incident queue - ServiceNow and 1 more page - Microsoft Edge ' }
    $w = Get-EdgeWindow -Windows @($bubble, $hidden, $popup, $notEdge, $frame) -EdgeIds @(14, 15) -SessionId 2
    $nothing = Get-EdgeWindow -Windows @($bubble, $hidden, $popup, $notEdge) -EdgeIds @(14, 15) -SessionId 2
    $noEdge = Get-EdgeWindow -Windows @($frame) -EdgeIds @() -SessionId 2
    $live = @(Get-DashboardTopWindows)
    $cfg = [pscustomobject]@{ account = 'nimdash'; name = 'Lab wall' }
    $now = [datetime]'2026-11-13T07:00:00Z'
    $rep = New-DashboardWindowReport $cfg $w $now; $none = New-DashboardWindowReport $cfg $null $now
    # Written again and again (NIMTEST-02: File.Replace with $null refused every swap, so the file kept its first report).
    $windowFile = Join-Path $env:TEMP ('nimbus-dash-window-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.json')
    Write-DashboardWindowReport $none; $first = [IO.File]::ReadAllText($windowFile) | ConvertFrom-Json
    Write-DashboardWindowReport $rep; $second = [IO.File]::ReadAllText($windowFile) | ConvertFrom-Json
    Write-DashboardWindowReport $none; $third = [IO.File]::ReadAllText($windowFile) | ConvertFrom-Json
    $leftTmp = Test-Path "$windowFile.tmp"; Remove-Item $windowFile, "$windowFile.tmp" -Force -ErrorAction SilentlyContinue
    if ($first.pid -ne 0 -or $second.pid -ne 14 -or $third.pid -ne 0 -or $leftTmp) { throw "Report not rewritten: $($first.pid), $($second.pid), $($third.pid), tmp left $leftTmp" }
    $flags = Get-DashboardAwakeFlags
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\Start-NimbusDashboard.ps1'))
    $w.Id -eq 14 -and [long]$w.MainWindowHandle -eq 4444 -and $w.SessionId -eq 2 -and $null -eq $nothing -and $null -eq $noEdge -and
        $live.Count -gt 0 -and @($live | Where-Object { $_.Pid -gt 0 -and $_.Handle }).Count -gt 0 -and
        $rep.pid -eq 14 -and $rep.sessionId -eq 2 -and $rep.title -eq 'Incident queue - ServiceNow and 1 more page - Microsoft Edge' -and $rep.account -eq 'nimdash' -and
        $rep.at -eq $now.ToUniversalTime().ToString('o') -and $none.pid -eq 0 -and $none.title -eq '' -and
        $flags -is [uint32] -and $flags -eq [Convert]::ToUInt32('80000003', 16) -and $src -notmatch '\[uint32\]0x' -and $src -notmatch 'WScript\.Shell' -and $src -notmatch 'MainWindowHandle -ne' -and
        $src -match 'if \(\$opens -and \$misses -lt 3\) \{ Start-Sleep -Seconds 2; continue \}' -and $src -match 'Write-DashboardWindowReport \(New-DashboardWindowReport \$cfg \$win\)'
}
Check 'Dashboard starter, Edge in front (IMG0001321): a Windows Start or Search panel over Edge is closed (Esc to the panel) and Edge brought forward; another program is never sent Esc; the page turn''s Ctrl+Tab goes only to Edge, never into a panel or another window; Windows'' foreground calls are real' {
    . (Join-Path $repo 'engine\Start-NimbusDashboard.ps1')
    $win = [pscustomobject]@{ Id = 14; SessionId = 1; MainWindowHandle = [IntPtr]4444; MainWindowTitle = 'Lab wall - Microsoft Edge' }
    # Stand-ins: the windows in front, one per look; Esc and Focus noted (Focus brings Edge forward only when $script:sdFocusWorks).
    $run = { param([object[]] $Fronts, [bool] $FocusWorks = $true)
        $script:sdFronts = [Collections.ArrayList]@($Fronts); $script:sdLog = New-Object Collections.Generic.List[string]; $script:sdFocusWorks = $FocusWorks
        $r = Show-DashboardEdge $win -Foreground { $f = $script:sdFronts[0]; if ($script:sdFronts.Count -gt 1) { $script:sdFronts.RemoveAt(0) }; $f } `
            -Esc { $script:sdLog.Add("esc to $($script:sdFronts[0].Name)") } -Pause { } `
            -Focus { param($h) $script:sdLog.Add("focus $h"); if ($script:sdFocusWorks) { $script:sdFronts.Clear(); [void]$script:sdFronts.Add([pscustomobject]@{ Pid = 14; Handle = 4444; Name = 'msedge' }) } }
        return @{ front = $r.front; closed = $r.closed; did = (@($script:sdLog) -join '; ') } }
    $edgeFront = & $run @([pscustomobject]@{ Pid = 14; Handle = 4444; Name = 'msedge' })
    $search = & $run @([pscustomobject]@{ Pid = 77; Handle = 7777; Name = 'SearchHost' }, [pscustomobject]@{ Pid = 77; Handle = 7777; Name = 'SearchHost' })
    $start = & $run @([pscustomobject]@{ Pid = 78; Handle = 7878; Name = 'StartMenuExperienceHost' }, [pscustomobject]@{ Pid = 78; Handle = 7878; Name = 'StartMenuExperienceHost' })
    $other = & $run @([pscustomobject]@{ Pid = 90; Handle = 9090; Name = 'Taskmgr' }, [pscustomobject]@{ Pid = 90; Handle = 9090; Name = 'Taskmgr' })
    $stuck = & $run @([pscustomobject]@{ Pid = 77; Handle = 7777; Name = 'SearchHost' }, [pscustomobject]@{ Pid = 77; Handle = 7777; Name = 'SearchHost' }) $false
    $live = Get-DashboardForeground
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\Start-NimbusDashboard.ps1'))
    $edgeFront.front -and $edgeFront.did -eq '' -and
        $search.front -and $search.closed -eq 'SearchHost' -and $search.did -eq 'esc to SearchHost; focus 4444' -and
        $start.front -and $start.closed -eq 'StartMenuExperienceHost' -and
        $other.front -and $other.closed -eq '' -and $other.did -eq 'focus 4444' -and
        -not $stuck.front -and $stuck.did -eq 'esc to SearchHost; focus 4444' -and
        (Test-DashboardShellPanel 'ShellExperienceHost') -and -not (Test-DashboardShellPanel 'msedge') -and -not (Test-DashboardShellPanel 'explorer') -and
        $null -ne $live -and $live.PSObject.Properties.Name -contains 'Pid' -and ('NimbusDashWindows' -as [type]).GetMethod('Focus') -and
        $src -notmatch 'AppActivate' -and $src -match "if \(\`$f\.front\) \{ Start-Sleep -Milliseconds 300; \[Windows\.Forms\.SendKeys\]::SendWait\('\^\{TAB\}'\)" -and
        @([regex]::Matches($src, "SendWait\('\^\{TAB\}'\)")).Count -eq 1 -and $src -match '\$settleUntil = \(Get-Date\)\.AddMinutes\(2\)'
}
Check 'Ready watch dashboard check: only Edge''s window, reported fresh from the display''s session and confirmed from SYSTEM (an Edge process in that session, run by that profile''s account), counts; a missing or stale report, no window, another process, session or account never does' {
    $now = [datetime]'2026-11-13T07:00:00Z'
    $good = [pscustomobject]@{ account = 'nimdash'; pid = 500; sessionId = 1; title = 'Lab wall'; at = $now.AddSeconds(-4).ToString('o') }
    $edge = [pscustomobject]@{ ProcessName = 'msedge'; SessionId = 1 }
    $t = { param($r, $p, $o = 'S-1-5-21-1', $a = 'nimdash') Test-NimbusDashboardWindowReport -Report $r -Account $a -Process $p -OwnerSid $o -ProfileSid 'S-1-5-21-1' -Now $now }
    $ok = & $t $good $edge
    # IMG0001313: the starter never ran past its account check (no report) while Edge's start-up copies ran in the session.
    $noReport = & $t $null $edge
    $noWindow = & $t ([pscustomobject]@{ account = 'nimdash'; pid = 0; sessionId = 1; title = ''; at = $now.ToString('o') }) $edge
    $stale = & $t ([pscustomobject]@{ account = 'nimdash'; pid = 500; sessionId = 1; title = 'Lab wall'; at = $now.AddSeconds(-90).ToString('o') }) $edge
    $notEdge = & $t $good ([pscustomobject]@{ ProcessName = 'notepad'; SessionId = 1 })
    $ended = & $t $good $null
    $session = & $t $good ([pscustomobject]@{ ProcessName = 'msedge'; SessionId = 2 })
    $owner = & $t $good $edge 'S-1-5-21-9'
    $acct = & $t $good $edge 'S-1-5-21-1' 'noc@contoso.com'
    $asDate = & $t ([pscustomobject]@{ account = 'nimdash'; pid = 500; sessionId = 1; title = 'Lab wall'; at = $now.AddSeconds(-4) }) $edge
    $ok.ok -and $asDate.ok -and -not $noReport.ok -and $noReport.why -match 'has not reported' -and -not $noWindow.ok -and $noWindow.why -match 'no dashboard window' -and
        -not $stale.ok -and $stale.why -match 'stopped reporting 90 s ago' -and -not $notEdge.ok -and -not $ended.ok -and -not $session.ok -and $session.why -match 'session 2' -and
        -not $owner.ok -and -not $acct.ok
}
Check 'Ready watch dashboard check: the signed-in profiles from SYSTEM: the display''s report and log found in its profile, its process looked up in Windows (this test''s own PowerShell is not Edge), a profile with only a log or nothing says why, the log tail is scrubbed' {
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $work = Join-Path $env:TEMP ('nimbus-dash-st-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $mk = { param($name, [switch] $Report, [switch] $Log)
        $d = Join-Path $work "$name\AppData\Local\Nimbus"; New-Item -ItemType Directory -Force -Path $d | Out-Null
        if ($Report) { [IO.File]::WriteAllText((Join-Path $d 'dashboard-window.json'), (@{ account = 'nimdash'; dashboard = 'Lab wall'; pid = $PID; sessionId = (Get-Process -Id $PID).SessionId; title = 'Lab wall'; at = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json)) }
        if ($Log) { [IO.File]::WriteAllText((Join-Path $d 'dashboard.log'), "2026-11-13 00:53:24 Opening the dashboard in Edge`r`n2026-11-13 00:53:25 key 123456-234567-345678-456789-567890-678901-789012-890123`r`n") }
        [pscustomobject]@{ LocalPath = (Join-Path $work $name); SID = $sid } }
    try {
        $setup = [pscustomobject]@{ LocalPath = 'C:\Users\NimbusSetup'; SID = 'S-1-5-21-0' }
        $withReport = Get-NimbusDashboardWindowState -Account 'nimdash' -Profiles @($setup, (& $mk 'other'), (& $mk 'nimdash' -Report -Log))
        $logOnly = Get-NimbusDashboardWindowState -Account 'nimdash' -Profiles @((& $mk 'logonly' -Log))
        $nothing = Get-NimbusDashboardWindowState -Account 'nimdash' -Profiles @((& $mk 'bare'))
        $nobody = Get-NimbusDashboardWindowState -Account 'nimdash' -Profiles @($setup)
        $tail = @(Get-NimbusDashboardLogTail $withReport.log)
    }
    finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
    $withReport.user -eq 'nimdash' -and -not $withReport.ok -and $withReport.pid -eq $PID -and $withReport.why -match 'is not Edge' -and $withReport.log -like '*\nimdash\AppData\Local\Nimbus\dashboard.log' -and
        -not $logOnly.ok -and $logOnly.why -match 'has not reported' -and $logOnly.log -like '*\logonly\*' -and
        -not $nothing.ok -and $nothing.why -match 'did not run for bare \(no dashboard\.log\)' -and $nothing.log -eq '' -and
        -not $nobody.ok -and $nobody.why -match 'nobody is signed in' -and
        # As the ready watch calls it: no log is an empty list (not a list holding an empty one, which put "dashboard.log: " lines on the event).
        $tail.Count -eq 2 -and $tail[1] -match '\[BitLocker recovery key\]' -and $tail[1] -notmatch '123456-234567' -and @(Get-NimbusDashboardLogTail '').Count -eq 0 -and
        @(Get-NimbusDashboardLogTail (Join-Path $env:TEMP 'no-such-dashboard.log')).Count -eq 0
}
Check 'Ready watch dashboard check: showing only after Edge''s window stayed 10 s in a row (same Edge process); a break or a new process starts the 10 s again; a window seen just before the time is up still gets its 10 s; never showing says why; the watch uploads the starter''s log and puts its last lines on the event' {
    $run = { param([object[]] $Seq, [double] $Minutes = 1)
        $script:dwT = [datetime]'2026-11-13T07:00:00Z'; $script:dwI = 0; $script:dwSeq = $Seq
        Wait-NimbusDashboardWindow -Minutes $Minutes -HoldSeconds 10 -PollSeconds 5 -Clock { $script:dwT } -Pause { param($s) $script:dwT = $script:dwT.AddSeconds($s) } -Probe {
            $v = $script:dwSeq[[math]::Min($script:dwI, $script:dwSeq.Count - 1)]; $script:dwI++
            if ($v -is [int] -and $v -gt 0) { @{ ok = $true; pid = $v; why = '' } } else { @{ ok = $false; pid = 0; why = [string]$v } } } }
    $steady = & $run @(7, 7, 7, 7)
    $broken = & $run @(7, 'Edge shows no dashboard window yet', 7, 7, 7, 7)
    $newProc = & $run @(7, 8, 8, 8, 8)
    $never = & $run @('the dashboard starter has not reported for nimdash') 0.5
    $late = & $run @('a', 'a', 'a', 'a', 'a', 'a', 7, 7, 7, 7) 0.5
    $flap = & $run @(7, 'gone', 7, 'gone', 7, 'gone', 7, 'gone') 0.5
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $steady.showing -and $steady.seconds -eq 10 -and $broken.showing -and $broken.seconds -eq 20 -and $newProc.showing -and $newProc.seconds -eq 15 -and
        -not $never.showing -and $never.why -eq 'the dashboard starter has not reported for nimdash' -and $never.seconds -eq 30 -and
        $late.showing -and $late.seconds -eq 40 -and -not $flap.showing -and
        $rw -notmatch 'Get-Process -Name msedge' -and $rw -match 'Wait-NimbusDashboardWindow -Minutes \$mins -HoldSeconds 10 -Probe' -and $rw -match 'Get-NimbusDashboardWindowState -Account' -and
        $rw -match 'if \(\$st -and \$st\.log\) \{ \$dashLogs = @\(\$st\.log\) \}' -and $rw -match 'Send-WatchLog \$dashLogs' -and $rw -match 'dashboardLog = \$tail' -and $rw -match "did not open within \`$mins minutes: \`$\(\`$dw\.why\)"
}
#endregion
#region Windows Update choice
function U($id, $title, $type = 'Software', $cats = @('Security Updates'), [switch] $Optional, [switch] $Person) {
    [pscustomobject]@{ Id = $id; Title = $title; KB = ''; Type = $type; Categories = $cats; BrowseOnly = [bool]$Optional; NeedsPerson = [bool]$Person } }
$offered = @((U 'cu' '2026-10 Cumulative Update for Windows 11'), (U 'def' 'Security Intelligence Update for Microsoft Defender' -cats @('Definition Updates')),
    (U 'drv' 'Intel - Net - 1.2.3' 'Driver' @('Drivers') -Person), (U 'fu' 'Windows 11, version 26H2' -cats @('Upgrades')), (U 'fu2' 'Feature update to Windows 11, version 25H2'),
    (U 'pre' '2026-10 Cumulative Update Preview for Windows 11' -Optional), (U 'eula' 'Asks a question' -Person), (U 'bad' '2026-09 .NET Framework update'))
Check 'Windows Update: what Windows installs by itself, with drivers; never a feature update, a preview or one needing a person' {
    $p = Select-NimbusWindowsUpdates -Updates $offered -Drivers $true -Failures @{ bad = 1 }
    (@($p.Install | ForEach-Object { $_.Id }) -join ',') -eq 'cu,def,drv,bad' -and
    (@($p.Left | Where-Object { $_.Reason -like 'a feature update*' }).Count -eq 2) -and (@($p.Left | Where-Object { $_.Reason -eq 'optional' }).Count -eq 1) }
Check 'Windows Update: drivers off leaves drivers out; an update that failed twice is left out' {
    $p = Select-NimbusWindowsUpdates -Updates $offered -Drivers $false -Failures @{ bad = 2 }
    (@($p.Install | ForEach-Object { $_.Id }) -join ',') -eq 'cu,def' -and @($p.Left | Where-Object { $_.Reason -eq 'it failed twice' }).Count -eq 1 -and
    @($p.Left | Where-Object { $_.Reason -like 'drivers are off*' }).Count -eq 1 }
Check 'Windows Update: an update offered again after installing twice is set aside, not installed a third time' {
    $p = Select-NimbusWindowsUpdates -Updates @((U 'sec' 'Update for Windows Security platform - KB5007651'), (U 'cu' 'CU')) -Installed @{ sec = 2 }
    (@($p.Install | ForEach-Object { $_.Id }) -join ',') -eq 'cu' -and @($p.Left | Where-Object { $_.Reason -like 'it installed twice*' }).Count -eq 1
}
Check 'Windows Update: nothing offered, nothing to install' { $p = Select-NimbusWindowsUpdates -Updates @(); @($p.Install).Count -eq 0 -and @($p.Left).Count -eq 0 }
Check 'Windows Update: the step refuses to run outside a device being imaged' { Throws { Invoke-StepWindowsUpdate @{ id = 'wu'; params = @{} } @{ FirstBoot = $false } } 'This step runs at first boot only*' }
# IMG0001122: one install blocked for 45 minutes. A blocking .NET call stands in for Windows Update's COM calls.
Check 'Background work: a blocking call is waited out with a beat every second, and its result comes back' {
    $beats = New-Object System.Collections.ArrayList
    $r = Invoke-NimbusBackgroundWork -Script { param($ms) [Threading.Thread]::Sleep($ms); 'done' } -Argument 2600 -TimeoutSeconds 30 -BeatSeconds 1 -OnBeat { param($m) [void]$beats.Add($m) }
    -not $r.TimedOut -and $r.Started -and ((@($r.Output) -join '') -eq 'done') -and $beats.Count -ge 2 -and $beats[0] -eq 0 }
Check 'Background work: the time limit ends the wait in the middle of a blocking call (Stop() would wait for it to return)' {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $r = Invoke-NimbusBackgroundWork -Script { [Threading.Thread]::Sleep(20000); 'done' } -TimeoutSeconds 1.5 -BeatSeconds 1
    $r.TimedOut -and $r.Started -and @($r.Output).Count -eq 0 -and $clock.Elapsed.TotalSeconds -lt 5 }
Check 'Background work: an error in the work is thrown, never an empty result; with no time left it does not start' {
    $none = Invoke-NimbusBackgroundWork -Script { 'ran' } -TimeoutSeconds 0
    (Throws { Invoke-NimbusBackgroundWork -Script { $ErrorActionPreference = 'Stop'; [IO.File]::ReadAllText('Z:\nimbus\no-such-file.txt') } } '*no-such-file*') -and
    (Throws { Invoke-NimbusBackgroundWork -Script { Write-Error 'search said no'; 'x' } } '*search said no*') -and $none.TimedOut -and -not $none.Started }
Check 'Windows Update: search and installs wait in the background up to the step limit; each update is a stored info event with quietMinutes; no Stop()' {
    $body = (Get-Command Invoke-StepWindowsUpdate).ScriptBlock.ToString()
    ([regex]::Matches($body, '(?s)Invoke-NimbusBackgroundWork -Script \$(search|install)Script .*?-TimeoutSeconds (\(& \$secondsLeft\)|\$left) -OnBeat')).Count -eq 2 -and
    $body -match "\`$left = & \`$secondsLeft\s+if \(\`$left -gt 0\) \{ & \`$Context\.Event 'firstboot' \`$Step\.id 'info' .*quietMinutes" -and
    $body -notmatch '\.Stop\(\)' -and $body -notmatch 'WaitOne' }
$flaky = New-SplashContext @(@{ id = 'r1'; type = 'secret-check'; name = 'Secret'; params = @{ name = 'localadmin' } })
$flaky.Plan.variables = @{ NimbusAutoRetrySeconds = '0,0' }; $flaky.Tries = 0
$flaky.Api = { param($m, $p, $b) $flaky.Tries++; if ($flaky.Tries -le 2) { throw 'ServiceNow did not answer' }; @{ value = 'test-secret-value' } }.GetNewClosure()
$flakyResult = @(& $engineScript -Context $flaky)[-1]
Check 'Self-healing: a step that fails twice then works carries on by itself (two "trying again" events, no failure)' {
    $ev = @($flaky.Events | Where-Object { $_.step -eq 'r1' })
    $flakyResult -and @($ev | Where-Object { $_.status -eq 'info' -and $_.message -like '*trying again by itself*' }).Count -eq 2 -and
        @($ev | Where-Object { $_.status -eq 'succeeded' }).Count -eq 1 -and -not @($ev | Where-Object { $_.status -eq 'failed' }).Count
}
$dead = New-SplashContext @(@{ id = 'r2'; type = 'secret-check'; name = 'Secret'; params = @{ name = 'localadmin'; retries = 1 } })
$dead.Plan.variables = @{ NimbusAutoRetrySeconds = '0' }
$dead.Api = { param($m, $p, $b) throw 'ServiceNow is down' }
$deadResult = @(& $engineScript -Context $dead)[-1]
Check 'Self-healing: a step that keeps failing asks IT after its tries (params.retries), and a refusal is never retried' {
    $ev = @($dead.Events | Where-Object { $_.step -eq 'r2' })
    $refused = @($badRun.Events | Where-Object { $_.status -eq 'info' -and $_.message -like '*trying again*' }).Count
    (-not $deadResult) -and @($ev | Where-Object { $_.status -eq 'info' }).Count -eq 1 -and @($ev | Where-Object { $_.status -eq 'failed' }).Count -eq 1 -and $refused -eq 0
}
Check 'Self-healing for slow downloads (engine 0.14.32, IMG0001418): a try whose download kept more than the try before does not count against the retries (no retries left, it still goes on and finishes), a try that kept no more counts as usual, NimbusDownloadExtraTries caps it, and plain failures read as before' {
    $runTries = {
        param([string[]] $Fails, [int] $Retries, [string] $Extra)
        $c = New-SplashContext @(@{ id = 'g1'; type = 'secret-check'; name = 'Secret'; params = @{ name = 'localadmin'; retries = $Retries } })
        $c.Plan.variables = @{ NimbusAutoRetrySeconds = '0' }
        if ($Extra) { $c.Plan.variables.NimbusDownloadExtraTries = $Extra }
        $calls = @{ n = 0 }
        $c.Api = { param($m, $p, $b) $calls.n++; if ($calls.n -le $Fails.Count) { throw $Fails[$calls.n - 1] }; @{ value = 'test-secret-value' } }.GetNewClosure()
        $ok = @(& $engineScript -Context $c)[-1]
        @{ ok = $ok; calls = $calls.n; ev = @($c.Events | Where-Object { $_.step -eq 'g1' -and $_.status -eq 'info' }); failed = @($c.Events | Where-Object { $_.step -eq 'g1' -and $_.status -eq 'failed' }).Count }
    }
    $k = { param([string] $mb) "Could not download from examplenimbus.blob.core.windows.net (Timeout). The network may block it. $mb MB of it is kept; the next try goes on from there" }
    # No retries at all, but the download gets further each time: it carries on and finishes.
    $a = & $runTries @((& $k '100'), (& $k '250'), (& $k '1,234')) 0
    # Stuck at the same amount: the first try counts as going on (more than nothing), the rest as usual (retries 1).
    $b = & $runTries @((& $k 100), (& $k 100), (& $k 100), (& $k 100)) 1
    # Capped: two extra tries at most.
    $c2 = & $runTries @((& $k 10), (& $k 20), (& $k 30), (& $k 40)) 0 '2'
    # Plain failures: the same words and count as before.
    $d = & $runTries @('ServiceNow is down', 'ServiceNow is down', 'ServiceNow is down') 2
    (Get-NimbusKeptMB 'x. 1,234 MB of it is kept; the next try') -eq 1234 -and $null -eq (Get-NimbusKeptMB 'ServiceNow is down') -and
        $a.ok -and $a.calls -eq 4 -and $a.ev.Count -eq 3 -and $a.failed -eq 0 -and $a.ev[0].message -like 'Failed, trying again by itself in 0 s (try 2; the download is getting further, 100 MB kept):*' -and
        $a.ev[2].data.keptMB -eq 1234 -and $a.ev[2].data.goingOn -eq $true -and
        -not $b.ok -and $b.calls -eq 3 -and $b.failed -eq 1 -and $b.ev[0].data.goingOn -eq $true -and $b.ev[1].data.goingOn -eq $false -and $b.ev[1].message -like '*(try 3 of 3)*' -and
        -not $c2.ok -and $c2.calls -eq 3 -and $c2.failed -eq 1 -and
        -not $d.ok -and $d.calls -eq 3 -and $d.ev[0].message -like 'Failed, trying again by itself in 0 s (try 2 of 3): *' -and $d.ev[1].message -like '*(try 3 of 3)*' -and $d.ev[0].data.goingOn -eq $false
}
#endregion

#region Disk choice
function D($n, $bus, $gb, $name = 'disk', $media = $null, [switch] $Windows, [switch] $Stick, [switch] $ReadOnly) {
    [pscustomobject]@{ Number = $n; BusType = $bus; Size = [long]$gb * 1GB; FriendlyName = $name; IsReadOnly = [bool]$ReadOnly; MediaType = $media
        HasWindows = [bool]$Windows; IsBootMedia = [bool]$Stick; SerialNumber = "S$n" } }
Check 'Disk inventory: a partition letter PowerShell has no drive for (BitLocker-locked C: on a live T480s) reads as no Windows, no throw' {
    $free = [string](@([char[]](70..90) | Where-Object { -not [IO.Directory]::Exists("$($_):\") }) | Select-Object -Last 1)
    $m = Get-Module NimbusSteps
    # Stand-ins for the Storage cmdlets while FakeLetter is set; the real ones otherwise.
    & $m { param($l) $script:FakeLetter = $l
        function script:Get-Disk { if ($script:FakeLetter) { [pscustomobject]@{ Number = 0; FriendlyName = 'SAMSUNG NVMe'; SerialNumber = 'X'; BusType = 'NVMe'; Size = 256GB; IsReadOnly = $false; IsOffline = $false; HealthStatus = 'Healthy' } } else { Storage\Get-Disk @args } }
        function script:Get-PhysicalDisk { if ($script:FakeLetter) { [pscustomobject]@{ DeviceId = '0'; MediaType = 'SSD' } } else { Storage\Get-PhysicalDisk @args } }
        function script:Get-Partition { if ($script:FakeLetter) { [pscustomobject]@{ DriveLetter = [char]$script:FakeLetter } } else { Storage\Get-Partition @args } } } $free
    try { $inv = @(& $m { Get-NimbusDiskInventory }); $ok = $inv.Count -eq 1 -and -not $inv[0].HasWindows -and -not $inv[0].IsBootMedia }
    catch { $ok = $false }
    finally { & $m { $script:FakeLetter = $null } }
    # The old check (Join-Path on that letter) throws what IMG0001072 showed, so this test catches it coming back.
    $old = $false; try { Join-Path "$($free):\" 'Windows' -ErrorAction Stop | Out-Null } catch { $old = $_.Exception.Message -like 'Cannot find drive*' }
    $ok -and $old
}
Check 'Skip in the boot image: the failed step goes on the list the next engine run passes over (once); retry, abort or a failure outside a step change nothing; the loop uses it' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $def = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Resolve-NimbusSkippedSteps' }, $true) | Select-Object -First 1
    $body = ($def.Body.Extent.Text -replace '^\{', '') -replace '\}$', ''; $f = [scriptblock]::Create($body)
    $a = & $f @() 'skip' 's6'; $b = & $f $a 'skip' 's6'; $c = & $f $b 'retry' 's9'; $d = & $f $c 'skip' ''; $e = & $f $null 'skip' 's7'; $g = & $f $a 'abort' 's9'
    $bootText = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    (@($a) -join ',') -eq 's6' -and (@($b) -join ',') -eq 's6' -and (@($c) -join ',') -eq 's6' -and (@($d) -join ',') -eq 's6' -and (@($e) -join ',') -eq 's7' -and (@($g) -join ',') -eq 's6' -and
        $bootText -match 'DoneSteps = @\(\$script:itSkipped\)' -and $bootText -match '\$script:lastFailedStep = \[string\]\$context\.FailedStepId' -and
        $bootText -match '\$script:itSkipped = Resolve-NimbusSkippedSteps \$script:itSkipped \$decision \$script:lastFailedStep' -and
        $bootText.IndexOf('Resolve-NimbusSkippedSteps $script:itSkipped') -gt $bootText.IndexOf('$decision = Wait-ForIT')
}
Check 'Boot image: a failed step waits for IT inside the engine (Needs attention, attention screen, logs tried); skip, retry, abort and a cancelled job come back as such; retry asks for the secrets again' {
    $run = {
        param([string[]] $Commands, [string] $State)
        $events = New-Object System.Collections.Generic.List[string]; $splash = New-Object System.Collections.Generic.List[string]
        $q = New-Object System.Collections.Queue; foreach ($c in $Commands) { $q.Enqueue($c) }
        $ctx = @{ Variables = @{}; LogFile = $null; SecretAnswers = @{ bios = 'x' }
            Event = { param($ph, $st, $status, $pct, $msg, $data) $events.Add("$ph|$st|$status|$msg") }.GetNewClosure()
            Api = { param($m, $path, $b) if ($path -eq 'control') { [pscustomobject]@{ command = $q.Dequeue(); state = $State } } else { throw 'no logs in the test' } }.GetNewClosure()
            Splash = { param($p) $splash.Add([string]$p.state) }.GetNewClosure() }
        $a = Wait-NimbusEngineIT -Context $ctx -Phase engine -StepId s6 -Title 'BIOS settings' -Reason 'BIOS settings failed: x' -PollSeconds 0
        @{ answer = $a; events = @($events); splash = @($splash); ctx = $ctx }
    }
    $sk = & $run @('none', 'none', 'skip') 'needs_attention'
    $re = & $run @('retry') 'needs_attention'
    $ab = & $run @('abort') 'needs_attention'
    $ca = & $run @('none') 'cancelled'
    $sk.answer -eq 'skip' -and $sk.events.Count -eq 1 -and $sk.events[0] -like 'engine||failed|Needs attention: BIOS settings failed: x. Waiting for IT*' -and
        ($sk.splash -join ',') -eq 'attention,progress' -and $sk.ctx.SecretAnswers.ContainsKey('bios') -and
        $re.answer -eq 'retry' -and $re.ctx.SecretAnswers.Count -eq 0 -and $re.ctx.SecretEarlier['bios'] -eq 'x' -and
        $ab.answer -eq 'abort' -and ($ab.splash -join ',') -eq 'attention' -and $ca.answer -eq 'cancelled'
}
Check 'Boot image: the engine waits for IT only in the boot image (not first boot, which has its own wait), retries a step in place and skips on to the next' {
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $eng -match 'for \(\$mi = 0; \$mi -lt \$mine\.Count; \$mi\+\+\) \{(\s*#[^\n]*\n)?(\s*Update-NimbusBeat -Clear)?(\s*Send-HealthWhenDone)?\s*\$i = \$mine\[\$mi\]' -and $eng -notmatch '(?m)^foreach \(\$i in \$mine\)' -and
        $eng -match "if \(\`$Context\.IsWinPE -and -not \`$Context\.FirstBoot -and \[string\]\(Get-VarValue 'NimbusEngineWaitsForIT' 'true'\)" -and
        $eng -match "if \(\`$answer -eq 'retry'\) \{[^}]*\`$mi--; continue" -and $eng -match "'skipped' \`$percentAfter 'Skipped by IT; the job goes on from here'"
}
Check 'Cancel heard at the device: cancelled or abort ends the wait; three refusals in a row (token gone) mean cancelled; a network error is not a refusal; boot image and engine agree' {
    $bootAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $def = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Resolve-NimbusWaitAnswer' }, $true) | Select-Object -First 1
    $body = ($def.Body.Extent.Text -replace '^\{', '') -replace '\}$', ''; $boot = [scriptblock]::Create($body)
    $ok = $true
    foreach ($f in @({ param($r, $s, $n) Resolve-NimbusControl $r $s $n }, { param($r, $s, $n) & $boot $r $s $n })) {
        $a = & $f ([pscustomobject]@{ command = 'none'; state = 'cancelled' }) $null 0
        $b = & $f ([pscustomobject]@{ command = 'abort' }) $null 0
        $c = & $f ([pscustomobject]@{ command = 'retry' }) $null 2
        $n1 = & $f $null 401 0; $n2 = & $f $null 404 $n1.refused; $net = & $f $null $null $n2.refused; $n3 = & $f $null 410 $net.refused
        $five = & $f $null 503 1
        $odd = & $f ([pscustomobject]@{ command = 'reboot-now' }) $null 0
        $ok = $ok -and $a.command -eq 'cancelled' -and $b.command -eq 'abort' -and $c.command -eq 'retry' -and $c.refused -eq 0 -and
            $n1.command -eq 'none' -and $n2.command -eq 'none' -and $net.refused -eq 2 -and $net.command -eq 'none' -and $n3.command -eq 'cancelled' -and
            $five.command -eq 'none' -and $five.refused -eq 1 -and $odd.command -eq 'none'
    }
    # Both wait loops use it, and the boot image ends a cancelled job instead of waiting on.
    $bootText = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $fbText = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $ok -and $bootText -match 'Resolve-NimbusWaitAnswer \$resp \$status \$refused' -and $bootText -match "decision -in 'abort', 'cancelled'" -and
        $fbText -match 'Resolve-NimbusControl \$resp \$status \$refused' -and $fbText -match "command -in 'abort', 'cancelled'"
}
Check 'Drivers: only the pack files naming this device''s hardware (exact IDs, star IDs, ACPI); a bare class never matches; a missed pack falls back to all' {
    $m = Get-Module NimbusSteps
    $dir = Join-Path $env:TEMP ('nim-inf-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $dir | Out-Null
    Set-Content "$dir\chipset.inf" "[Models.NTamd64]`r`n%Dev1% = Install, PCI\VEN_8086&DEV_9D3A ; comment`r`n%Dev2% = Install,PCI\VEN_8086&DEV_9D3B"
    Set-Content "$dir\power.inf" "[Models.NTamd64]`r`n%Pm% = Pm_Inst, ACPI\LEN0068`r`n%Wmi% = Wmi_Inst, *PNP0C14"
    Set-Content "$dir\audio.inf" "[Models.NTamd64]`r`n%A% = A_Inst, HDAUDIO\FUNC_01&VEN_10EC&DEV_0257&SUBSYS_17AA2258"
    Set-Content "$dir\other.inf" "[Models.NTamd64]`r`n%X% = X_Inst, PCI\VEN_10DE&DEV_1C8D`r`n%Y% = Y_Inst, PCI\VEN_8086&DEV_9D3A0"
    Set-Content "$dir\classonly.inf" "[Models.NTamd64]`r`n%U% = U_Inst, PCI\CC_0C0330"
    $ids = @{}; foreach ($f in Get-ChildItem $dir -Filter *.inf) { $ids[$f.FullName] = & $m { param($x) Get-NimbusInfIds $x } $f.FullName }
    $dev = New-Object 'System.Collections.Generic.HashSet[string]'
    foreach ($d in 'PCI\VEN_8086&DEV_9D3A&SUBSYS_225D17AA&REV_21', 'PCI\VEN_8086&DEV_9D3A', 'ACPI\LEN0068', '*PNP0C14', 'HDAUDIO\FUNC_01&VEN_10EC&DEV_0257&SUBSYS_17AA2258&REV_1000', 'HDAUDIO\FUNC_01&VEN_10EC&DEV_0257&SUBSYS_17AA2258') { [void]$dev.Add($d) }
    $hit = @(& $m { param($d, $i) Select-NimbusMatchingInfs $d $i } $dev $ids | ForEach-Object { Split-Path $_ -Leaf } | Sort-Object)
    # The real device list leaves bare classes out (PCI\CC_0C0330 would claim the generic USB driver Windows already has).
    $real = & $m { Get-NimbusDeviceIds }
    $noClass = -not @($real | Where-Object { $_ -match '\\(CC_|CLASS_)' -and $_ -notmatch '(VEN|VID|DEV|PID)_' }).Count
    Remove-Item $dir -Recurse -Force
    # The step itself: matched files only, and every file when nothing matches (old behaviour).
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    ($hit -join ',') -eq 'audio.inf,chipset.inf,power.inf' -and $noClass -and $real.Count -gt 10 -and
        $src -match 'Select-NimbusMatchingInfs \(Get-NimbusDeviceIds\) \$infIds' -and $src -match "No driver file in the pack names this device's hardware; installing all"
}
Check 'Branding: a lock screen or wallpaper the task sequence does not set is the Nimbus default, shipped with the engine' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $ok = $true
    foreach ($k in 'lockScreen', 'wallpaper') {
        $name = "nimbus-$($k.ToLowerInvariant()).jpg"
        $file = Join-Path $repo "engine\$name"
        $ok = $ok -and (@($spec.files) -contains $name) -and (Test-Path $file) -and (Get-Item $file).Length -gt 50KB -and (Get-Item $file).Length -lt 2MB
        # A real JPEG (FF D8 FF), 16:9.
        $b = [IO.File]::ReadAllBytes($file); $ok = $ok -and $b[0] -eq 0xFF -and $b[1] -eq 0xD8 -and $b[2] -eq 0xFF
    }
    $ok -and $src -match 'Join-Path \$PSScriptRoot "nimbus-\$\(\$kind.param.ToLowerInvariant\(\)\).jpg"' -and $src -match 'Nimbus default'
}
Check 'Drivers: one batch per round holds exactly the matched files, each with its folder and subfolders, no other .inf' {
    $m = Get-Module NimbusSteps
    $pack = Join-Path $env:TEMP ('nim-pack-' + [guid]::NewGuid().ToString('N')); $batch = Join-Path $pack 'batch'
    foreach ($d in 'chipset', 'chipset\sub', 'chipset2', 'audio', 'other') { New-Item -ItemType Directory -Force (Join-Path $pack $d) | Out-Null }
    foreach ($f in 'chipset\a.inf', 'chipset\b.inf', 'chipset\a.cat', 'chipset\sub\c.inf', 'chipset\sub\c.sys', 'audio\x.inf', 'audio\x.cat', 'other\y.inf', 'chipset2\z.inf') { Set-Content (Join-Path $pack $f) 'x' }
    & $m { param($i, $b) Copy-NimbusDriverBatch -Infs $i -Batch $b } @((Join-Path $pack 'chipset\a.inf'), (Join-Path $pack 'chipset\sub\c.inf'), (Join-Path $pack 'audio\x.inf'), (Join-Path $pack 'chipset2\z.inf')) $batch
    $got = @(Get-ChildItem $batch -Recurse -File | ForEach-Object { $_.FullName.Substring($batch.Length + 1) } | Sort-Object)
    $infs = @($got | Where-Object { $_ -like '*.inf' })
    $ok = ($infs -join ',') -eq '1\x.inf,2\a.inf,2\sub\c.inf,3\z.inf' -and $got -contains '2\a.cat' -and $got -contains '2\sub\c.sys' -and $got -contains '1\x.cat' -and -not ($got -like '*y.inf') -and -not ($got -like '*b.inf')
    [IO.Directory]::Delete($pack, $true)
    $ok
}
Check 'Drivers in WinPE: a pack''s own extractor is tried there only when it is a 64-bit program (WinPE runs no 32-bit ones)' {
    $m = Get-Module NimbusSteps
    $x64 = & $m { param($p) Test-NimbusExe64 $p } (Join-Path $env:SystemRoot 'System32\cmd.exe')
    $x86 = & $m { param($p) Test-NimbusExe64 $p } (Join-Path $env:SystemRoot 'SysWOW64\cmd.exe')
    $none = & $m { param($p) Test-NimbusExe64 $p } (Join-Path $repo 'engine\engine.json')
    $x64 -and -not $x86 -and -not $none
}
Check 'Disk: NVMe chosen over a USB stick, the stick untouched' { $p = Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 512), (D 1 'USB' 64)); $p.Windows.Number -eq 0 -and @($p.Others).Count -eq 0 }
Check 'Disk: VirtualBox SATA disk chosen' { (Select-NimbusDiskPlan -Disks @((D 0 'SATA' 80))).Windows.Number -eq 0 }
Check 'Disk: two internal disks: fastest gets Windows, the other is cleaned as Data' {
    $p = Select-NimbusDiskPlan -Disks @((D 0 'SATA' 1000 'hdd' 'HDD' -Windows), (D 1 'NVMe' 512))
    $p.Windows.Number -eq 1 -and $p.Why -like 'the fastest (NVMe)*' -and @($p.Others).Count -eq 1 -and $p.Others[0].Disk.Number -eq 0 -and $p.Others[0].Action -eq 'data' }
Check 'Disk: SSD beats HDD and unknown media; the largest of equally fast' {
    (Select-NimbusDiskPlan -Disks @((D 0 'SATA' 2000 'a' 'HDD'), (D 1 'SATA' 256 'b' 'SSD'), (D 2 'SATA' 500 'c'))).Windows.Number -eq 1 -and
    (Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 256), (D 1 'NVMe' 1024), (D 2 'NVMe' 512))).Windows.Number -eq 1 }
Check 'Disk: largest, smallest and previous' {
    $set = @((D 0 'NVMe' 256), (D 1 'SATA' 2000 'big' 'HDD'), (D 2 'SATA' 500 'old' 'SSD' -Windows), (D 3 'SATA' 40 'tiny' 'SSD'))
    (Select-NimbusDiskPlan -Disks $set -TargetDisk largest).Windows.Number -eq 1 -and (Select-NimbusDiskPlan -Disks $set -TargetDisk smallest).Windows.Number -eq 0 -and
    (Select-NimbusDiskPlan -Disks $set -TargetDisk previous).Windows.Number -eq 2 -and
    (Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 256), (D 1 'SATA' 500)) -TargetDisk previous).Windows.Number -eq 0 }
Check 'Disk: every other internal disk is cleaned, small ones too; empty when asked; none when allDisks is false' {
    $set = @((D 0 'NVMe' 512), (D 1 'SATA' 1000), (D 2 'SATA' 16))
    $a = Select-NimbusDiskPlan -Disks $set; $e = Select-NimbusDiskPlan -Disks $set -OtherDisks empty; $n = Select-NimbusDiskPlan -Disks $set -AllDisks 'false'
    (@($a.Others | ForEach-Object { $_.Disk.Number }) -join ',') -eq '1,2' -and @($e.Others | Where-Object { $_.Action -ne 'empty' }).Count -eq 0 -and
    @($n.Others).Count -eq 0 -and @($n.Skipped).Count -eq 2 }
Check 'Disk: the boot stick, read-only disks, USB, SD and virtual disks are never touched' {
    $p = Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 512), (D 1 'SATA' 64 'stick' -Stick), (D 2 'SATA' 500 'ro' -ReadOnly), (D 3 'USB' 128), (D 4 'SD' 64), (D 5 'File Backed Virtual' 100), (D 6 'iSCSI' 1000))
    $p.Windows.Number -eq 0 -and @($p.Others).Count -eq 0 -and (@($p.Skipped | ForEach-Object { $_.Disk.Number }) -join ',') -eq '1,2' }
Check 'Disk: plan diskNumber picks among two, the other is cleaned' { $p = Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 512), (D 1 'SATA' 1000)) -DiskNumber 1; $p.Windows.Number -eq 1 -and $p.Others[0].Disk.Number -eq 0 }
Check 'Disk: plan cannot pick a USB disk' { Throws { Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 512), (D 1 'USB' 128)) -DiskNumber 1 } '*not an internal disk*' }
Check 'Disk: none big enough' { Throws { Select-NimbusDiskPlan -Disks @((D 0 'NVMe' 32)) } 'No internal disk*' }
Check 'Disk: virtual and file-backed disks ignored' { Throws { Select-NimbusDiskPlan -Disks @((D 0 'File Backed Virtual' 100), (D 1 'Virtual' 100)) } 'No internal disk*' }
Check 'Diskpart: another disk becomes one Data partition, or empty' {
    $d = New-NimbusOtherDiskScript -DiskNumber 2; $e = New-NimbusOtherDiskScript -DiskNumber 3 -Action empty
    $d -match 'select disk 2' -and $d -match 'clean' -and $d -match 'convert gpt' -and $d -match 'label="Data"' -and $d -notmatch 'assign' -and
    $e -match 'select disk 3' -and $e -match 'convert gpt' -and $e -notmatch 'create partition' }
#endregion

#region Image choice, names, unattend, diskpart, SetupComplete
$images = @([pscustomobject]@{ ImageIndex = 1; ImageName = 'Windows 11 Education' }, [pscustomobject]@{ ImageIndex = 3; ImageName = 'Windows 11 Enterprise' },
            [pscustomobject]@{ ImageIndex = 4; ImageName = 'Windows 11 Enterprise N' }, [pscustomobject]@{ ImageIndex = 5; ImageName = 'Windows 11 Pro' })
Check 'Image: exact name, not the N edition' { (Select-NimbusImageIndex -Images $images -ImageName 'Windows 11 Enterprise') -eq 3 }
Check 'Image: missing edition fails with the list' { Throws { Select-NimbusImageIndex -Images $images -ImageName 'Windows 11 IoT' } '*Available:*' }
Check 'Names: valid' { (Test-NimbusComputerName 'BEJ-L1234567890') -and (Test-NimbusComputerName 'NIMTEST-VM-0001') }
Check 'Names: invalid' { -not ((Test-NimbusComputerName 'BEJ-L12345678901') -or (Test-NimbusComputerName '12345') -or (Test-NimbusComputerName 'BAD_NAME') -or (Test-NimbusComputerName '-LEAD') -or (Test-NimbusComputerName '')) }
Check 'Unattend: valid XML with the name and no password' {
    $text = New-NimbusUnattend -ComputerName 'BEJ-L1234567890' -TimeZone 'A & B'
    $xml = [xml]$text
    $ns = @{ u = 'urn:schemas-microsoft-com:unattend' }
    $name = (Select-Xml -Xml $xml -XPath '//u:ComputerName' -Namespace $ns).Node.InnerText
    ($name -eq 'BEJ-L1234567890') -and ($text -notmatch 'Password') -and ((Select-Xml -Xml $xml -XPath '//u:TimeZone' -Namespace $ns).Node.InnerText -eq 'A & B')
}
Check 'Unattend: skips OOBE by default, not with -SkipOobe $false' { ((New-NimbusUnattend -ComputerName 'LAB-LX') -match '<SkipMachineOOBE>true') -and -not ((New-NimbusUnattend -ComputerName 'LAB-LX' -SkipOobe $false) -match 'SkipMachineOOBE') -and ([xml](New-NimbusUnattend -ComputerName 'LAB-LX' -SkipOobe $false)) }
Check 'Offline domain join: the join file goes into specialize (UnattendedJoin AccountData), only when given' {
    $blob = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes('fake join file for LAB-LIMTEST0001'))
    [xml]$with = New-NimbusUnattend -ComputerName 'LAB-LIMTEST0001' -OfflineJoinBlob ($blob.Substring(0, 20) + "`r`n" + $blob.Substring(20))
    [xml]$without = New-NimbusUnattend -ComputerName 'LAB-LIMTEST0001'
    $ns = @{ u = 'urn:schemas-microsoft-com:unattend' }
    $node = Select-Xml -Xml $with -Namespace $ns -XPath "//u:settings[@pass='specialize']/u:component[@name='Microsoft-Windows-UnattendedJoin']/u:Identification/u:Provisioning/u:AccountData"
    $node -and $node.Node.InnerText -eq $blob -and -not (Select-Xml -Xml $without -Namespace $ns -XPath "//u:component[@name='Microsoft-Windows-UnattendedJoin']") -and
        (Throws { New-NimbusUnattend -ComputerName 'LAB-X' -OfflineJoinBlob 'not base64 <xml/>' } '*not valid base64*')
}
Check 'Offline domain join: first boot empties the join file in every unattend copy, and leaves others alone' {
    $w = Join-Path $env:TEMP ('nimbus-odj-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path "$w\Panther\Unattend", "$w\System32\Sysprep" | Out-Null
    $secret = '<unattend><AccountData>QUJDRA==</AccountData><ComputerName>LAB-X</ComputerName></unattend>'
    Set-Content "$w\Panther\unattend.xml" $secret; Set-Content "$w\Panther\Unattend\unattend.xml" $secret; Set-Content "$w\System32\Sysprep\unattend.xml" '<unattend><ComputerName>LAB-X</ComputerName></unattend>'
    $n = Clear-NimbusUnattendSecrets -WindowsDir $w
    $left = (Get-ChildItem $w -Recurse -Filter unattend.xml | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join ' '
    $again = Clear-NimbusUnattendSecrets -WindowsDir $w
    Remove-Item $w -Recurse -Force
    $n -eq 2 -and $again -eq 0 -and $left -notmatch 'QUJDRA' -and $left -match 'LAB-X'
}
Check 'Driver packs: a pending pack is waited for (202, then the pack); none (404) goes on without; first boot never waits' {
    $counter = @{ n = 0 }
    $answers = @(@{ pending = $true; message = 'Nimbus Server is getting the drivers for this model' }, @{ driverPack = @{ name = 'Dell Latitude 5450 Win11 A08'; url = 'https://downloads.dell.com/x.exe'; sha256 = ('a' * 64) } })
    $ctx = @{ Plan = @{ driverPack = @{ pending = $true } }; Log = { param($m, $l) }; Api = { param($m, $p, $b) $a = $answers[[math]::Min($counter.n, 1)]; $counter.n++; [pscustomobject]$a }.GetNewClosure() }
    $got = Wait-NimbusDriverPack $ctx $ctx.Plan.driverPack -Minutes 1 -EverySeconds 0
    $none = @{ Plan = @{ driverPack = @{ pending = $true } }; Log = { param($m, $l) }; Api = { param($m, $p, $b) $e = New-Object Exception 'none: no pack for Latitude 9999'; $e.Data['Status'] = 404; throw $e } }
    $first = @{ FirstBoot = $true; Plan = @{}; Log = { param($m, $l) }; Api = { throw 'must not be called' } }
    $got.name -eq 'Dell Latitude 5450 Win11 A08' -and $ctx.Plan.driverPack.url -eq 'https://downloads.dell.com/x.exe' -and $counter.n -eq 2 -and
        $null -eq (Wait-NimbusDriverPack $none $none.Plan.driverPack -Minutes 1 -EverySeconds 0) -and
        $null -eq (Wait-NimbusDriverPack $first @{ pending = $true }) -and (Wait-NimbusDriverPack $first @{ url = 'u' }).url -eq 'u'
}
Check 'Unattend: refuses a bad name' { Throws { New-NimbusUnattend -ComputerName 'way-too-long-name-1' } 'Invalid computer name*' }
Check 'Diskpart: refuses a disk too small for Windows' { Throws { New-NimbusDiskpartScript -DiskNumber 0 -DiskSizeMB 20000 } 'Disk too small*' }
Check 'Diskpart: UEFI layout on the chosen disk' {
    $s = New-NimbusDiskpartScript -DiskNumber 3 -DiskSizeMB 81920
    ($s -match 'select disk 3') -and ($s -match 'convert gpt') -and ($s -match 'create partition efi size=260') -and
    ($s -match 'create partition msr size=16') -and ($s -match 'create partition primary size=80612') -and ($s -notmatch 'shrink') -and ($s -match 'de94bba4-06d1-4d40-a16a-bfd50179d6ac') -and ($s -match 'gpt attributes=0x8000000000000001')
}
Check 'SetupComplete starts the first-boot engine' { (New-NimbusSetupComplete -EngineVersion '0.2.0') -match 'Nimbus\\Engine\\0\.2\.0\\Invoke-NimbusFirstBoot\.ps1" -Mode Setup' }
#endregion

#region Hash-checked HTTPS download, against the lab mock
Initialize-NimLabTrust -CertFile (Join-Path $LabDir 'certs\nimbus-lab.cer')
Start-NimLabMock -LabDir $LabDir -MockBase $MockBase | Out-Null
$engineVersion = ([IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json).version
$engineText = Invoke-RestMethod -Uri "$MockBase/lab/media/engine/$engineVersion/manifest.json?sig=lab" -UseBasicParsing
$file = $engineText.files | Where-Object path -eq 'NimbusSteps.psm1'
$url = "$MockBase/lab/media/engine/$engineVersion/NimbusSteps.psm1?sig=lab"
$tmp = Join-Path $env:TEMP ("nimbus-dl-" + [guid]::NewGuid())
Check 'Download: right SHA-256 accepted, bytes match' {
    $r = Save-NimbusFile -Uri $url -Path "$tmp\ok.bin" -Sha256 $file.sha256
    ($r.Bytes -eq $file.size) -and ((Get-FileHash "$tmp\ok.bin").Hash -eq $file.sha256.ToUpper())
}
Check 'Download: progress reported up to 100 percent' {
    $seen = New-Object System.Collections.Generic.List[int]
    Save-NimbusFile -Uri $url -Path "$tmp\progress.bin" -Sha256 $file.sha256 -OnProgress { param($p, $d, $t) $seen.Add($p) }.GetNewClosure() | Out-Null
    ($seen.Count -ge 1) -and ($seen[$seen.Count - 1] -eq 100)
}
Check 'Prefetch: a download in the background is handed over verified; another URL is not' {
    $pctx = @{}
    Start-NimbusPrefetch $pctx 'drivers' $url "$tmp\prefetch.bin" $file.sha256 $null
    $got = Receive-NimbusPrefetch $pctx 'drivers' $url
    Start-NimbusPrefetch $pctx 'drivers' $url "$tmp\prefetch2.bin" $file.sha256 $null
    $other = Receive-NimbusPrefetch $pctx 'drivers' "$url&other=1"
    Start-NimbusPrefetch $pctx 'drivers' $url "$tmp\prefetch3.bin" ('0' * 64) $null
    $bad = Receive-NimbusPrefetch $pctx 'drivers' $url
    ($got -eq "$tmp\prefetch.bin") -and ((Get-FileHash $got).Hash -eq $file.sha256.ToUpper()) -and ($null -eq $other) -and ($null -eq $bad) -and -not (Test-Path "$tmp\prefetch3.bin")
}
Check 'Download: wrong hash rejected and the file deleted' {
    (Throws { Save-NimbusFile -Uri $url -Path "$tmp\bad.bin" -Sha256 ('0' * 64) } 'Hash mismatch*') -and -not (Test-Path "$tmp\bad.bin")
}
Check 'Download: SHA-1 supported' {
    $sha1 = (Get-FileHash "$tmp\ok.bin" -Algorithm SHA1).Hash
    (Save-NimbusFile -Uri $url -Path "$tmp\sha1.bin" -Sha1 $sha1).Bytes -eq $file.size
}
Check 'Fetch ahead: in the background, a download that is not a package leaves nothing for first boot (no copy, no prestaged.json) and says first boot downloads it; nothing to fetch starts nothing' {
    $w = Join-Path $env:TEMP ('pre-w-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force $w | Out-Null
        $ctx = @{ Target = @{ Windows = $w }; Variables = @{} }
        $steps = @([pscustomobject]@{ id = 's17c'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ package = [pscustomobject]@{ url = $url; sha256 = $file.sha256 } } })
        $n = Start-NimbusAppPrestage $ctx $steps
        $lines = @(Wait-NimbusAppPrestage $ctx -TimeoutMinutes 2)
        $empty = @{ Target = @{ Windows = $w }; Variables = @{} }
        $none = (Start-NimbusAppPrestage $empty @()) -eq 0 -and @(Wait-NimbusAppPrestage $empty).Count -eq 0
        $n -eq 1 -and $lines.Count -eq 1 -and $lines[0] -like 's17c: not fetched ahead (*first boot downloads it' -and -not (Test-Path "$w\ProgramData\Nimbus\Apps\s17c") -and
            $null -eq $ctx.AppPrestage -and $none
    } finally { Remove-Item $w -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Download: plain HTTP refused' { Throws { Save-NimbusFile -Uri 'http://127.0.0.1:8787/x' -Path "$tmp\x.bin" -Sha256 ('0' * 64) } '*non-HTTPS*' }
Check 'Engine: carries the boot image bootstrap with its version, so older sticks fetch the right one' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $own = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1')), "\`$BootstrapVersion = '([\d.]+)'").Groups[1].Value
    $own -and $spec.bootstrap -eq $own -and @($spec.files) -contains 'Bootstrap/Start-Nimbus.ps1' -and $spec.sources.'Bootstrap/' -eq '../boot/bootstrap/'
}
Check 'Engine: the splash ships with it, byte for byte the boot image''s (one copy, boot\splash)' {
    $listed = @($engineText.files | Where-Object { $_.path -like 'Splash/*' })
    # Every file of the splash (boot\splash) ships with the engine, so the engine's viewer is complete.
    $ok = $listed.Count -ge 3 -and $listed.Count -eq @(Get-ChildItem (Join-Path $repo 'boot\splash') -File).Count
    foreach ($f in $listed) {
        $src = Join-Path $repo ('boot\splash\' + $f.path.Substring(7))
        $r = Save-NimbusFile -Uri "$MockBase/lab/media/engine/$engineVersion/$($f.path)?sig=lab" -Path (Join-Path $tmp ($f.path -replace '/', '\')) -Sha256 $f.sha256
        $ok = $ok -and ((Get-FileHash $src).Hash -eq $f.sha256.ToUpper()) -and ($r.Bytes -eq $f.size)
    }
    $ok
}
Check 'Engine: publishing reads the splash from boot\splash' {
    Import-Module (Join-Path $repo 'connector\NimbusPublish.psm1') -Force
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $engineDir = Join-Path $repo 'engine'
    ((Get-NimbusEngineSource -EngineDir $engineDir -Spec $spec -Path 'Splash/Show-NimbusSplash.ps1') -eq [IO.Path]::GetFullPath((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))) -and
        ((Get-NimbusEngineSource -EngineDir $engineDir -Spec $spec -Path 'NimbusSteps.psm1') -eq [IO.Path]::GetFullPath((Join-Path $engineDir 'NimbusSteps.psm1')))
}
Check 'Splash takeover: none without a viewer, same for the same files, running after a retry' {
    $a = Join-Path $tmp 'splash-a'; $b = Join-Path $tmp 'splash-b'; $c = Join-Path $tmp 'splash-c'
    foreach ($d in $a, $b, $c) { New-Item -ItemType Directory -Force -Path $d | Out-Null; Copy-Item (Join-Path $repo 'boot\splash\*') $d }
    Add-Content (Join-Path $c 'Show-NimbusSplash.ps1') '# changed'
    $none = Switch-NimbusSplashViewer -From $a -To (Join-Path $tmp 'no-splash') -StateFile "$tmp\s.json"
    $same = Switch-NimbusSplashViewer -From $a -To $b -StateFile "$tmp\s.json"
    # A stand-in whose command line names the engine's viewer, as when a retry runs the engine again.
    $p = Start-Process powershell.exe -ArgumentList ('-NoProfile -WindowStyle Hidden -Command "Start-Sleep 30 # {0}"' -f (Join-Path $c 'Show-NimbusSplash.ps1')) -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 2
    try { $running = Switch-NimbusSplashViewer -From $a -To $c -StateFile "$tmp\s.json" } finally { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    ($none -eq 'none') -and ($same -eq 'same') -and ($running -eq 'running')
}
$esd = @('dl.delivery.mp.microsoft.com', '*.dl.delivery.mp.microsoft.com')
Check 'HTTP allowed only to Microsoft ESD hosts' {
    (Test-NimbusDownloadAllowed -Uri 'https://anything.example/x') -and
    (Test-NimbusDownloadAllowed -Uri 'http://dl.delivery.mp.microsoft.com/files/a.esd' -AllowHttpHosts $esd) -and
    (Test-NimbusDownloadAllowed -Uri 'http://2.tlu.dl.delivery.mp.microsoft.com/files/a.esd' -AllowHttpHosts $esd) -and
    -not (Test-NimbusDownloadAllowed -Uri 'http://dl.delivery.mp.microsoft.com/files/a.esd') -and
    -not (Test-NimbusDownloadAllowed -Uri 'http://dl.delivery.mp.microsoft.com.evil.example/a.esd' -AllowHttpHosts $esd) -and
    -not (Test-NimbusDownloadAllowed -Uri 'http://evildl.delivery.mp.microsoft.com/a.esd' -AllowHttpHosts $esd) -and
    -not (Test-NimbusDownloadAllowed -Uri 'http://example.com/a.esd' -AllowHttpHosts $esd) -and
    -not (Test-NimbusDownloadAllowed -Uri 'ftp://dl.delivery.mp.microsoft.com/a.esd' -AllowHttpHosts $esd)
}
Check 'HTTP to an allowed host still needs a hash' {
    Throws { Save-NimbusFile -Uri 'http://dl.delivery.mp.microsoft.com/files/a.esd' -Path "$tmp\z.bin" -AllowHttpHosts $esd } '*no hash*'
}
# A dropped connection (the mock cuts it once, after 1 MB of 3 MB) and a host without ranges.
$block = [byte[]](0..250 | ForEach-Object { ($_ * 31 + 7) % 251 })
$size = 3MB
$all3 = New-Object byte[] $size
for ($o = 0; $o -lt $size; $o += 251) { [Array]::Copy($block, 0, $all3, $o, [math]::Min(251, $size - $o)) }
$sha3 = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($all3)) -replace '-', '').ToLowerInvariant()
$key = [guid]::NewGuid().ToString('N')
Check 'Download: a dropped connection resumes where it stopped (HTTP range), hash checks out' {
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1048576&key=$key" -Path "$tmp\resume.bin" -Sha256 $sha3
    if ($r.ResumedFrom -ne 1048576 -or $r.Attempts -ne 2 -or (Get-Item "$tmp\resume.bin").Length -ne $size) { throw "resumed from $($r.ResumedFrom), $($r.Attempts) attempt(s)" }
    $true
}
Check 'Download: a host without ranges starts over after a drop, hash checks out' {
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1048576&key=$key-nr&norange=1" -Path "$tmp\restart.bin" -Sha256 $sha3
    if ($r.ResumedFrom -ne 0 -or $r.Attempts -ne 2 -or (Get-Item "$tmp\restart.bin").Length -ne $size) { throw "resumed from $($r.ResumedFrom), $($r.Attempts) attempt(s)" }
    $true
}
Check 'Download: a connection that trickles is dropped and resumed (not 35 minutes at 1 KB a second)' {
    # The mock slows to 1 KB a second after 1 MB, once; the stall check (here 4 s, 64 KB) reconnects and resumes.
    $t = [Diagnostics.Stopwatch]::StartNew()
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&trickle=1048576&key=$key-tr" -Path "$tmp\trickle.bin" -Sha256 $sha3 -StallSeconds 4 -MinBytesPerStall 64KB
    if ($r.Attempts -ne 2 -or $r.ResumedFrom -lt 1048576 -or (Get-Item "$tmp\trickle.bin").Length -ne $size -or $t.Elapsed.TotalSeconds -gt 40) {
        throw "$($r.Attempts) attempt(s), resumed from $($r.ResumedFrom), $([int]$t.Elapsed.TotalSeconds) s" }
    $true
}
Check 'Download: a large file comes in pieces at once (parallel ranges), whole-file hash checked' {
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-par" -Path "$tmp\par.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    if ($r.Streams -ne 4 -or (Get-Item "$tmp\par.bin").Length -ne $size -or $r.Hash -ne $sha3) { throw "$($r.Streams) stream(s), $($r.Bytes) bytes" }
    $true
}
Check 'Download: a piece whose connection is cut resumes on its own; a host without ranges falls back to one stream' {
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1048576&key=$key-pardrop" -Path "$tmp\pardrop.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    $n = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&norange=1&key=$key-parnr" -Path "$tmp\parnr.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    $r.Streams -eq 4 -and (Get-FileHash "$tmp\pardrop.bin").Hash -eq $sha3.ToUpper() -and $n.Streams -eq 1 -and $n.Hash -eq $sha3
}
Check 'Download: direct first, not through a proxy Windows names (WPAD in WinPE sent the live ESD through a slow office proxy); the proxy only when direct gets no answer' {
    if (-not ('NimDeadProxy' -as [type])) {
        Add-Type -TypeDefinition 'public class NimDeadProxy : System.Net.IWebProxy { public System.Net.ICredentials Credentials { get; set; } public System.Uri GetProxy(System.Uri u) { return new System.Uri("http://127.0.0.1:9/"); } public bool IsBypassed(System.Uri u) { return false; } }'
    }
    $saved = [Net.WebRequest]::DefaultWebProxy
    $m = Get-Module NimbusSteps
    $u = "$MockBase/lab/media/test/$size`?sig=lab&key=$key-route"
    try {
        # No proxy named: direct, nothing probed.
        [Net.WebRequest]::DefaultWebProxy = $null
        & $m { $script:NimbusDownloadRoute = @{} }
        $none = & $m { param($x) Get-NimbusDownloadRoute -Uri $x } 'http://192.0.2.1/a.esd'
        # A proxy named: a host that answers directly goes direct; one that gives no answer at all (TEST-NET) keeps the proxy.
        [Net.WebRequest]::DefaultWebProxy = New-Object NimDeadProxy
        & $m { $script:NimbusDownloadRoute = @{} }
        $reach = & $m { param($x) Get-NimbusDownloadRoute -Uri $x -ProbeMs 5000 } $u
        $unreach = & $m { param($x) Get-NimbusDownloadRoute -Uri $x -ProbeMs 3000 } 'http://192.0.2.1/a.esd'
        $forced = & $m { param($x) Get-NimbusDownloadRoute -Uri $x -Route system } $u
        # Downloads still work and report the route, in one stream and in pieces.
        & $m { $script:NimbusDownloadRoute = @{} }
        $one = Save-NimbusFile -Uri $u -Path "$tmp\route1.bin" -Sha256 $sha3 -Parallel 1
        $many = Save-NimbusFile -Uri $u -Path "$tmp\route4.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
        # Every download request goes without the proxy when direct: the probe, each piece, and one stream.
        $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
        $wired = ([regex]::Matches($src, 'if \(\$(direct|Direct)\) \{ \$(probe|req)\.Proxy = \$null \}')).Count -eq 3
        $none -eq 'direct' -and $reach -eq 'direct' -and $unreach -eq 'system' -and $forced -eq 'system' -and
            $one.Route -eq 'direct' -and $one.Hash -eq $sha3 -and $many.Route -eq 'direct' -and $many.Streams -eq 4 -and $many.Hash -eq $sha3 -and $wired
    }
    finally { [Net.WebRequest]::DefaultWebProxy = $saved; & $m { $script:NimbusDownloadRoute = @{} } }
}
Check 'Download: one plain stream first, as curl (office network: 8 range pieces ran at 6 to 8 MB/s); kept when fast, dropped for pieces when slow' {
    $fast = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-sf1" -Path "$tmp\sf1.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -SingleFirstMBps 0.01 -SingleFirstSeconds 1
    $w = [Diagnostics.Stopwatch]::StartNew()
    $slow = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&trickle=1048576&key=$key-sf2" -Path "$tmp\sf2.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -SingleFirstMBps 50 -SingleFirstSeconds 2
    $took = $w.Elapsed.TotalSeconds
    # Pieces an earlier try left are never thrown away for a first stream.
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    if (-not ($fast.Streams -eq 1 -and $fast.SingleFirst -eq 'kept' -and $fast.Hash -eq $sha3)) { throw "fast: $($fast.Streams) $($fast.SingleFirst)" }
    if (-not ($slow.Streams -eq 4 -and ($slow.SingleFirst -as [double]) -lt 50 -and $slow.Hash -eq $sha3 -and $took -lt 30)) { throw "slow: $($slow.Streams) $($slow.SingleFirst) $([int]$took) s" }
    $src -match '-not \(Test-Path "\$Path\.parts"\)' -and $src -match 'User-Agent'
}
Check 'Download with curl.exe (the old Nimbus way): Microsoft-signed tools ship with the engine; right hash kept, wrong hash deleted, a refusal stops at once' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $shipped = @($spec.files) -contains 'curl.bin' -and @($spec.files) -contains 'innoextract-win64.zip'
    $sig = Get-AuthenticodeSignature (Join-Path $repo 'engine\curl.bin')
    $signed = $sig.Status -eq 'Valid' -and $sig.SignerCertificate.Subject -match 'O=Microsoft Corporation'
    $m = Get-Module NimbusSteps
    $ie = & $m { Get-NimbusTool 'innoextract' }
    $ver = (& $ie --version 2>&1 | Select-Object -First 1)
    # 64-bit: WinPE runs no 32-bit programs (the official 32-bit build failed there).
    $peb = [IO.File]::ReadAllBytes($ie); $x64 = [BitConverter]::ToUInt16($peb, [BitConverter]::ToInt32($peb, 0x3C) + 4) -eq 0x8664
    $u = "$MockBase/lab/media/test/$size`?sig=lab&key=$key-curl"
    # The lab's own certificate for curl (Windows' trusted roots do not hold it), as PEM.
    $pem = Join-Path $tmp 'nimbus-lab.pem'; $cer = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $LabDir 'certs\nimbus-lab.cer')
    [IO.File]::WriteAllText($pem, "-----BEGIN CERTIFICATE-----`n$([Convert]::ToBase64String($cer.RawData, 'InsertLineBreaks'))`n-----END CERTIFICATE-----`n")
    $r = Save-NimbusFile -Uri $u -Path "$tmp\curl1.bin" -Sha256 $sha3 -Tool curl -CurlCaFile $pem
    $bad = Throws { Save-NimbusFile -Uri $u -Path "$tmp\curl2.bin" -Sha256 ('0' * 64) -Tool curl -CurlCaFile $pem } 'Hash mismatch*'
    $gone = -not (Test-Path "$tmp\curl2.bin")
    $w = [Diagnostics.Stopwatch]::StartNew()
    $refused = Throws { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=wrong" -Path "$tmp\curl3.bin" -Sha256 $sha3 -Tool auto -CurlCaFile $pem }
    if (-not ($r.Tool -eq 'curl' -and $r.Hash -eq $sha3 -and $r.Bytes -eq $size)) { throw "curl: $($r.Tool) $($r.Bytes)" }
    $shipped -and $signed -and $ver -match 'innoextract 1\.(9|10)' -and $x64 -and $bad -and $gone -and $refused -and $w.Elapsed.TotalSeconds -lt 60
}
# Windows at once into one file (curl, 2026-10-23): pieces written in place and hashed as they land, no parts to join.
$pemAt = Join-Path $tmp 'nimbus-lab-at-once.pem'; $cerAt = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $LabDir 'certs\nimbus-lab.cer')
[IO.File]::WriteAllText($pemAt, "-----BEGIN CERTIFICATE-----`n$([Convert]::ToBase64String($cerAt.RawData, 'InsertLineBreaks'))`n-----END CERTIFICATE-----`n")
$atOnce = @{ Streams = 3; PieceMax = 512KB; PieceMin = 128KB; CaFile = $pemAt; Sha256 = $sha3 }
Check 'Download at once into one file (curl): pieces written in place, hashed as they land, smaller pieces at the end; nothing left beside the file' {
    $seen = New-Object System.Collections.Generic.List[int]
    $r = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-ao" -Path "$tmp\ao.bin" @atOnce -OnProgress { param($p, $d, $t) $seen.Add($p) }.GetNewClosure()
    $left = @(Get-ChildItem $tmp -Filter 'ao.bin*' | Where-Object { $_.Name -ne 'ao.bin' }).Count
    if (-not ($r.Hash -eq $sha3 -and (Get-FileHash "$tmp\ao.bin").Hash -eq $sha3.ToUpper() -and $r.Pieces -ge 7 -and $r.Attempts -eq 1 -and $left -eq 0 -and $seen[$seen.Count - 1] -eq 100)) {
        throw "$($r.Pieces) pieces, $($r.Attempts) attempt(s), $left left over" }
    $true
}
Check 'Download at once: a piece whose connection is cut goes on from its last byte; a trickling piece is left after the stall limit' {
    $r = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1300000&key=$key-aodrop" -Path "$tmp\aodrop.bin" @atOnce
    $t = [Diagnostics.Stopwatch]::StartNew()
    $s = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&trickle=65536&key=$key-aotr" -Path "$tmp\aotr.bin" @atOnce -StallSeconds 4
    if (-not ($r.Hash -eq $sha3 -and $r.Attempts -ge 2 -and $s.Hash -eq $sha3 -and $s.Attempts -ge 2 -and $t.Elapsed.TotalSeconds -lt 40)) {
        throw "drop: $($r.Attempts) attempt(s); trickle: $($s.Attempts) attempt(s), $([int]$t.Elapsed.TotalSeconds) s" }
    $true
}
Check 'Download at once: a host without ranges, a refusal (HTTP 403) and a wrong hash stop at once in words; an error page is never written into the file' {
    $w = [Diagnostics.Stopwatch]::StartNew()
    $nr = Throws { Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&norange=1&key=$key-aonr" -Path "$tmp\aonr.bin" @atOnce } '*does not serve parts*'
    $bad = Throws { Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-aobad" -Path "$tmp\aobad.bin" -Streams 3 -PieceMax 512KB -PieceMin 128KB -CaFile $pemAt -Sha256 ('0' * 64) } 'Hash mismatch*'
    $badLeft = @(Get-ChildItem $tmp -Filter 'aobad.bin*').Count
    $ref = Throws { Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&refuse=1300000&key=$key-aoref" -Path "$tmp\aoref.bin" @atOnce } '*could not be finished*403*'
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $nr -and $bad -and $badLeft -eq 0 -and $ref -and $w.Elapsed.TotalSeconds -lt 20 -and $src -match "'-L -f -s -S"
}
Check 'Download at once: a piece answered 416 (Range Not Satisfiable) inside the size the host gave is tried again, not final (0.14.40, IMG0001493: one piece in a network blip sent the whole download to its fallback)' {
    $w = [Diagnostics.Stopwatch]::StartNew()
    $r = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&range416=1300000&key=$key-ao416" -Path "$tmp\ao416.bin" @atOnce
    $left = @(Get-ChildItem $tmp -Filter 'ao416.bin*' | Where-Object { $_.Name -ne 'ao416.bin' }).Count
    if (-not ($r.Hash -eq $sha3 -and $r.Attempts -ge 2 -and $left -eq 0 -and $w.Elapsed.TotalSeconds -lt 30)) {
        throw "hash ok $($r.Hash -eq $sha3), $($r.Attempts) attempt(s), $left left, $([int]$w.Elapsed.TotalSeconds) s" }
    $true
}
Check 'Drivers: the boot image network and storage drivers go in with the pack in one DISM call when the pack is added offline, on their own on every other way out' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    ([regex]::Matches($src, [regex]::Escape('Add-NimbusDriversOffline (@($match) + @($bootInfs))'))).Count -eq 2 -and
    ([regex]::Matches($src, [regex]::Escape('$bootAdded = & $bootAlone'))).Count -eq 2 -and $src -notmatch 'Add-NimbusBootDriversOffline \$Context;'
}
Check 'Download at once: a try cut off keeps what is down; the next try (a good link) goes on from it and hashes the kept part from the disk' {
    $err = $null
    try { Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&refuse=1300000&key=$key-aocut" -Path "$tmp\aocut.bin" @atOnce | Out-Null } catch { $err = $_.Exception.Message }
    $kept = (Test-Path "$tmp\aocut.bin.dl") -and (Test-Path "$tmp\aocut.bin.pieces")
    $r = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-aocut2" -Path "$tmp\aocut.bin" @atOnce
    if (-not ($err -and $kept -and $r.ResumedFrom -gt 0 -and $r.ResumedFrom -lt $size -and $r.Hash -eq $sha3 -and -not (Test-Path "$tmp\aocut.bin.pieces") -and -not (Test-Path "$tmp\aocut.bin.dl"))) {
        throw "error '$err', kept $kept, resumed from $($r.ResumedFrom)" }
    $true
}
#region Offline media, milestone M2 (docs/18 section 4): Windows from a Nimbus Offline stick, checked against the job's own plan
$offSha = { param([byte[]] $b) $a = [Security.Cryptography.SHA256]::Create(); try { ([BitConverter]::ToString($a.ComputeHash($b)) -replace '-', '').ToLowerInvariant() } finally { $a.Dispose() } }
$stickRoot = Join-Path $tmp 'stick'; $stickDir = Join-Path $stickRoot 'Nimbus\Offline'
New-Item -ItemType Directory -Force -Path (Join-Path $stickDir 'Windows') | Out-Null
$stickPieces = @(for ($i = 0; $i -lt 3; $i++) {
    $len = $(if ($i -lt 2) { 1MB } else { $size - 2MB })
    $part = New-Object byte[] $len; [Array]::Copy($all3, $i * 1MB, $part, 0, $len)
    $pname = 'Windows\win.esd.00{0}' -f ($i + 1)
    [IO.File]::WriteAllBytes((Join-Path $stickDir $pname), $part)
    [pscustomobject]@{ file = $pname; offset = [long]($i * 1MB); size = [long]$len; sha256 = (& $offSha $part) }
})
$winItem = [pscustomobject]@{ kind = 'windows'; id = 'win1'; size = [long]$size; sha256 = $sha3; pieces = $stickPieces }
$offIndex = [ordered]@{ format = 1; id = 'media1'; environment = 'dev'; release = '25H2'; version = '1.0'; name = 'Nimbus Offline 25H2 1.0'; built = '2026-12-04T00:00:00Z'
    goodThrough = '2027-01-02'; fingerprint = 'fp1'; boot = '1.9.0'; items = @($winItem, [pscustomobject]@{ kind = 'content'; id = 'c1'; file = 'Content\c1\pkg.intunewin'; size = 10; sha256 = ('ab' * 32) }) }
[IO.File]::WriteAllText((Join-Path $stickDir 'offline.json'), ($offIndex | ConvertTo-Json -Depth 6))
$offHash = (Get-FileHash (Join-Path $stickDir 'offline.json') -Algorithm SHA256).Hash.ToLowerInvariant()
Check 'Offline stick (docs/18, M2): found by \Nimbus\Offline\offline.json on any drive given, its exact bytes hashed; never outside WinPE; another format is no stick' {
    $none = New-Item -ItemType Directory -Force -Path (Join-Path $tmp 'nostick')
    $f = Find-NimbusOfflineStick -Roots @("$($none.FullName)\", "$stickRoot\") -AnyPhase
    $notPe = Find-NimbusOfflineStick -Roots @("$stickRoot\")
    $f2root = Join-Path $tmp 'stick2'; New-Item -ItemType Directory -Force -Path "$f2root\Nimbus\Offline" | Out-Null
    [IO.File]::WriteAllText("$f2root\Nimbus\Offline\offline.json", '{ "format": 2, "id": "x", "items": [ { "kind": "windows" } ] }')
    $f2 = Find-NimbusOfflineStick -Roots @("$f2root\") -AnyPhase
    $f.root -eq "$stickRoot\" -and $f.manifestSha256 -eq $offHash -and $f.index.id -eq 'media1' -and @($f.index.items).Count -eq 2 -and $null -eq $notPe -and $null -eq $f2 -and -not (Test-NimbusIsWinPE)
}
Check 'Offline stick: every piece good is Windows whole, checked against the plan''s hash as it is copied; nothing downloads and nothing is left beside the file' {
    $stick = Find-NimbusOfflineStick -Roots @("$stickRoot\") -AnyPhase
    $seen = New-Object System.Collections.Generic.List[int]
    $r = Copy-NimbusOfflineWindows -Stick $stick -Item $winItem -Path "$tmp\offw\win.esd" -Sha256 $sha3 -BufferMB 1 -OnProgress { param($p, $d, $t) $seen.Add($p) }.GetNewClosure()
    $left = @(Get-ChildItem "$tmp\offw" | Where-Object { $_.Name -ne 'win.esd' }).Count
    if (-not ($r.complete -and $r.bytesFromStick -eq $size -and $r.pieces -eq 3 -and $r.gaps -eq 0 -and (Get-FileHash "$tmp\offw\win.esd").Hash -eq $sha3.ToUpper() -and $left -eq 0 -and $seen[$seen.Count - 1] -eq 100)) {
        throw "complete $($r.complete), $($r.bytesFromStick) bytes, $($r.pieces) pieces, $left left, why '$($r.why)'" }
    $true
}
Check 'Offline stick: a damaged piece is a gap; the download goes on from the same record, fetches only that piece and checks the whole' {
    $bad = Join-Path $tmp 'stickbad'; Copy-Item $stickRoot $bad -Recurse
    $p2 = Join-Path $bad 'Nimbus\Offline\Windows\win.esd.002'; $b = [IO.File]::ReadAllBytes($p2); $b[1000] = $b[1000] -bxor 0xFF; [IO.File]::WriteAllBytes($p2, $b)
    $stick = Find-NimbusOfflineStick -Roots @("$bad\") -AnyPhase
    $r = Copy-NimbusOfflineWindows -Stick $stick -Item $winItem -Path "$tmp\offg\win.esd" -Sha256 $sha3
    $rec = [IO.File]::ReadAllText("$tmp\offg\win.esd.pieces") | ConvertFrom-Json
    $d = Save-NimbusFileCurlParallel -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-offg" -Path "$tmp\offg\win.esd" @atOnce
    if (-not (-not $r.complete -and $r.gaps -eq 1 -and $r.bytesFromStick -eq 2MB -and $r.why -like '*win.esd.002*does not match*' -and
        @($rec.done).Count -eq 2 -and [long]$rec.done[0].t -eq 1MB - 1 -and [long]$rec.done[1].f -eq 2MB -and $rec.expected -eq $sha3 -and
        $d.ResumedFrom -eq 2MB -and $d.Hash -eq $sha3 -and -not (Test-Path "$tmp\offg\win.esd.pieces"))) {
        throw "copy: complete $($r.complete), gaps $($r.gaps), $($r.bytesFromStick) bytes, why '$($r.why)'; download resumed from $($d.ResumedFrom)" }
    $true
}
Check 'Offline stick: another Windows build, an index whose pieces overlap or leave the stick''s folder, and pieces true to the index but not to the plan copy nothing' {
    $stick = Find-NimbusOfflineStick -Roots @("$stickRoot\") -AnyPhase
    $other = Copy-NimbusOfflineWindows -Stick $stick -Item $winItem -Path "$tmp\offo\win.esd" -Sha256 ('1' * 64)
    $esc = $winItem | ConvertTo-Json -Depth 5 | ConvertFrom-Json; $esc.pieces[1].file = '..\..\x.bin'
    $escR = Copy-NimbusOfflineWindows -Stick $stick -Item $esc -Path "$tmp\offe\win.esd" -Sha256 $sha3
    $over = $winItem | ConvertTo-Json -Depth 5 | ConvertFrom-Json; $over.pieces[2].offset = 1MB + 10
    $overR = Copy-NimbusOfflineWindows -Stick $stick -Item $over -Path "$tmp\offv\win.esd" -Sha256 $sha3
    # The index's piece hashes match its pieces, but the pieces are another file: the plan's own hash refuses the whole.
    $liar = Join-Path $tmp 'stickliar'; Copy-Item $stickRoot $liar -Recurse
    $liarItem = $winItem | ConvertTo-Json -Depth 5 | ConvertFrom-Json
    foreach ($lp in $liarItem.pieces) { $z = New-Object byte[] ([long]$lp.size); [IO.File]::WriteAllBytes((Join-Path $liar "Nimbus\Offline\$($lp.file)"), $z); $lp.sha256 = & $offSha $z }
    $lstick = Find-NimbusOfflineStick -Roots @("$liar\") -AnyPhase
    $liarR = Copy-NimbusOfflineWindows -Stick $lstick -Item $liarItem -Path "$tmp\offl\win.esd" -Sha256 $sha3
    $other.why -like '*another Windows build*' -and -not (Test-Path "$tmp\offo") -and $escR.why -like '*does not fit*' -and $overR.why -like '*does not fit*' -and
        -not (Test-Path "$tmp\offe") -and -not $liarR.complete -and $liarR.bytesFromStick -eq 0 -and $liarR.why -like "*does not match this job's Windows hash*" -and
        @(Get-ChildItem "$tmp\offl" -ErrorAction SilentlyContinue).Count -eq 0
}
Check 'Offline stick: ServiceNow decides what a job takes (POST job/{id}/offline with the job''s token); turned off, no answer or 404 is online; lab serials with NimbusOfflineLab=all take all' {
    $stick = Find-NimbusOfflineStick -Roots @("$stickRoot\") -AnyPhase
    $off = Request-NimbusOfflineUse @{ Plan = @{ offline = @{ allowed = $false }; device = @{ serial = 'NIMTEST0001' } }; Variables = @{ NimbusOfflineLab = 'all' } } $stick
    $lab = Request-NimbusOfflineUse @{ Plan = @{ device = @{ serial = 'NIMTEST0001' }; jobId = 'j1' }; Variables = @{ NimbusOfflineLab = 'all' } } $stick
    $real = Request-NimbusOfflineUse @{ Plan = @{ device = @{ serial = 'PF4ABCDE' }; jobId = 'j1' }; Variables = @{ NimbusOfflineLab = 'all' } } $stick
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    $serveJson = {
        param($l, [double] $Within, [int] $Code, [string] $Json)
        $until = (Get-Date).AddSeconds($Within)
        while (-not $l.Pending()) { if ((Get-Date) -gt $until) { return $null }; Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 100 }
        $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 10000
        $buf = New-Object byte[] 65536; $got = New-Object IO.MemoryStream; $text = ''
        do { $n = $s.Read($buf, 0, $buf.Length); $got.Write($buf, 0, $n); $text = [Text.Encoding]::UTF8.GetString($got.ToArray()) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
        $len = 0; if ($text -match '(?i)Content-Length:\s*(\d+)') { $len = [int]$Matches[1] }
        $head = $text.IndexOf("`r`n`r`n") + 4
        while (($got.Length - $head) -lt $len) { $n = $s.Read($buf, 0, $buf.Length); if ($n -le 0) { break }; $got.Write($buf, 0, $n) }
        $text = [Text.Encoding]::UTF8.GetString($got.ToArray())
        $jb = [Text.Encoding]::UTF8.GetBytes($Json)
        $reply = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $Code $(if ($Code -eq 200) { 'OK' } else { 'Not Found' })`r`nContent-Type: application/json`r`nContent-Length: $($jb.Length)`r`nConnection: close`r`n`r`n")
        $s.Write($reply, 0, $reply.Length); $s.Write($jb, 0, $jb.Length); $s.Flush(); $c.Close()
        return @{ line = ($text -split "`r`n")[0]; auth = [regex]::Match($text, '(?im)^Authorization:\s*(.+?)\r?$').Groups[1].Value; body = ($text.Substring($head) | ConvertFrom-Json) }
    }
    $actx = @{ Plan = @{ device = @{ serial = 'PF4ABCDE' }; jobId = 'job1' }; ApiBase = "http://127.0.0.1:$port/api/v1/"; JobToken = 'tok-off-1'; Variables = @{} }
    try {
        # As ServiceNow answers: wrapped in result (Invoke-NimbusApi unwraps it; the engine's own calls must too).
        $answer = '{"result":{"state":"good","goodThrough":"2027-01-02","daysLeft":12,"message":"This stick has Windows 11 25H2 for offline imaging, good through January 2.","use":[{"hash":"' + $sha3 + '","kind":"windows"}],"downloadBytes":0}}'
        $srv = [PowerShell]::Create(); [void]$srv.AddScript($serveJson.ToString()).AddArgument($l).AddArgument(30).AddArgument(200).AddArgument($answer); $async = $srv.BeginInvoke()
        $ask = Request-NimbusOfflineUse $actx $stick
        $q = @($srv.EndInvoke($async))[0]; $srv.Dispose()
        $srv = [PowerShell]::Create(); [void]$srv.AddScript($serveJson.ToString()).AddArgument($l).AddArgument(30).AddArgument(404).AddArgument('{}'); $async = $srv.BeginInvoke()
        $miss = Request-NimbusOfflineUse $actx $stick
        [void]$srv.EndInvoke($async); $srv.Dispose()
        $t = [Diagnostics.Stopwatch]::StartNew()
        $silent = Request-NimbusOfflineUse $actx $stick -TimeoutSec 2
        $silentTook = $t.Elapsed.TotalSeconds
    }
    finally { $l.Stop() }
    if (-not ($q.line -eq 'POST /api/v1/job/job1/offline HTTP/1.1' -and $q.auth -eq 'Bearer tok-off-1' -and $q.body.mediaId -eq 'media1' -and $q.body.fingerprint -eq 'fp1' -and $q.body.manifestSha256 -eq $offHash)) {
        throw "request: '$($q.line)' '$($q.auth)' $($q.body | ConvertTo-Json -Compress)" }
    $off.state -eq 'off' -and -not @($off.use).Count -and $lab.state -eq 'lab' -and (Test-NimbusOfflineAllowed $lab $sha3.ToUpper()) -and $real.state -eq 'unknown' -and -not @($real.use).Count -and
        $ask.state -eq 'good' -and (Test-NimbusOfflineAllowed $ask $sha3) -and -not (Test-NimbusOfflineAllowed $ask ('ab' * 32)) -and $ask.answer.daysLeft -eq 12 -and
        $miss.state -eq 'unknown' -and $miss.why -like '*404*' -and $silent.state -eq 'unknown' -and $silentTook -lt 10
}
Check 'Offline stick: the Apply Windows part: allowed, Windows whole from the stick, the driver pack started before the copy, the screen says the stick can go; not allowed or no stick: online' {
    $logs = New-Object System.Collections.Generic.List[string]; $lines = New-Object System.Collections.Generic.List[string]; $rep = New-Object System.Collections.Generic.List[string]
    $log = { param($m, $lv) $logs.Add($m) }.GetNewClosure(); $sl = { param($t) $lines.Add($t) }.GetNewClosure()
    $report = { param([double] $Fraction, [double] $CreepTo, [string] $Detail) if ($Detail) { $rep.Add($Detail) } }.GetNewClosure()
    $ctx = @{ Plan = @{ device = @{ serial = 'NIMTEST0001' }; jobId = 'j1'; driverPack = @{ url = $url; sha256 = $file.sha256 } }; Target = @{ Windows = "$tmp\offT" }
        Variables = @{ NimbusOfflineLab = 'all' }; Log = $log; SplashLine = $sl }
    $rec = Invoke-NimbusOfflineWindows -Context $ctx -Windows @{ sha256 = $sha3 } -File "$tmp\offi\win.esd" -Report $report -ImageName 'Windows 11 Enterprise' -Roots @("$stickRoot\") -AnyPhase
    $pack = Receive-NimbusPrefetch $ctx 'drivers' $url
    $ctx2 = @{ Plan = @{ device = @{ serial = 'PF4ABCDE' }; jobId = 'j1' }; Variables = @{ NimbusOfflineLab = 'all' }; Log = $log; SplashLine = $sl }
    $rec2 = Invoke-NimbusOfflineWindows -Context $ctx2 -Windows @{ sha256 = $sha3 } -File "$tmp\offi2\win.esd" -Roots @("$stickRoot\") -AnyPhase
    $none = Invoke-NimbusOfflineWindows -Context $ctx -Windows @{ sha256 = $sha3 } -File "$tmp\offi3\win.esd" -Roots @("$tmp\nostick\") -AnyPhase
    if (-not ($rec.complete -and $rec.items[0].from -eq 'stick' -and $rec.bytesFromStick -eq $size -and $rec.mediaId -eq 'media1' -and $rec.manifestSha256 -eq $offHash -and $rec.state -eq 'lab' -and
        $rec.packEarly -and $pack -and (Get-FileHash $pack).Hash -eq $file.sha256.ToUpper() -and (Get-FileHash "$tmp\offi\win.esd").Hash -eq $sha3.ToUpper())) {
        throw "allowed: complete $($rec.complete), from $($rec.items[0].from), pack early $($rec.packEarly) '$pack', why '$($rec.why)'" }
    $lines -contains 'You can remove the USB stick now.' -and @($rep | Where-Object { $_ -like 'Copying Windows 11 Enterprise from the USB stick: *' }).Count -ge 1 -and
        @($logs | Where-Object { $_ -like 'Downloading the driver pack while Windows is copied from the USB stick and applied*' }).Count -eq 1 -and
        -not $rec2.complete -and $rec2.items[0].from -eq 'download' -and $rec2.state -eq 'unknown' -and -not (Test-Path "$tmp\offi2") -and $null -eq $none
}
Check 'Offline stick: the Apply Windows step asks before it downloads, skips the download when the stick gave it all, starts the driver pack once, and reports what came from where' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepWindowsApply\b.*?\n}').Value
    $iOff = $step.IndexOf('Invoke-NimbusOfflineWindows -Context $Context'); $iCurl = $step.IndexOf('Save-NimbusFileCurlParallel -Uri'); $iPack = $step.IndexOf("Start-NimbusDriverPackPrefetch `$Context 'while Windows is applied'")
    $iOff -gt 0 -and $iOff -lt $iCurl -and $iPack -gt $iCurl -and $step -match [regex]::Escape('if (-not ($offline -and $offline.packEarly))') -and
        $step -match [regex]::Escape('if (-not $dl -and $curlStreams -gt 1') -and $step -match [regex]::Escape("Route = 'stick'") -and $step -match 'offline = \$\(if \(\$offline\)' -and
        $step -notmatch 'Start-NimbusPrefetch \$Context' -and ([regex]::Matches($src, 'Start-NimbusPrefetch \$Context ''drivers''')).Count -eq 1
}
#endregion
Check 'Download: a parallel piece that trickles is dropped and resumed on its own while the others go on' {
    $t = [Diagnostics.Stopwatch]::StartNew()
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&trickle=1048576&key=$key-partr" -Path "$tmp\partr.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -StallSeconds 4 -MinBytesPerStall 64KB
    if ($r.Streams -ne 4 -or $r.Hash -ne $sha3 -or $t.Elapsed.TotalSeconds -gt 40) { throw "$($r.Streams) stream(s), $([int]$t.Elapsed.TotalSeconds) s" }
    $true
}
Check 'Download: a parallel piece whose server goes silent (connection open, nothing coming) is left after the stall limit and resumed' {
    $t = [Diagnostics.Stopwatch]::StartNew()
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&stall=1048576&key=$key-parst" -Path "$tmp\parst.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -StallSeconds 4 -MinBytesPerStall 64KB
    if ($r.Streams -ne 4 -or $r.Hash -ne $sha3 -or $t.Elapsed.TotalSeconds -gt 40) { throw "$($r.Streams) stream(s), $([int]$t.Elapsed.TotalSeconds) s" }
    $true
}
Check 'Download: a refused link (403 mid-download) stops at once in plain words with the pieces kept; the next try with a good link goes on from them' {
    $t = [Diagnostics.Stopwatch]::StartNew(); $err = $null
    try { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&refuse=1572864&key=$key-ref" -Path "$tmp\ref.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 | Out-Null } catch { $err = $_.Exception.Message }
    $secs = $t.Elapsed.TotalSeconds; $parts = Test-Path "$tmp\ref.bin.parts"
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-ref2" -Path "$tmp\ref.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    if ($err -notlike '*refused the download (HTTP 403)*' -or $secs -gt 15 -or -not $parts -or $r.ResumedFrom -ne 1572864 -or $r.Hash -ne $sha3 -or (Test-Path "$tmp\ref.bin.parts")) {
        throw "error '$err' after $([int]$secs) s, parts kept $parts, resumed from $($r.ResumedFrom)" }
    $true
}
Check 'Download: a parallel try cut off (pieces out of tries, the network gone) says how much is kept, never restarts from zero; the next try goes on' {
    $err = $null
    try { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1048576&key=$key-cut" -Path "$tmp\cut.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -Attempts 1 | Out-Null } catch { $err = $_.Exception.Message }
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-cut2" -Path "$tmp\cut.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    # Pieces 1, 3 and 4 whole (768 KB each) and piece 2 up to the cut at 1 MB: 2.5 MB kept of 3.
    if ($err -notlike '*MB of it is kept; the next try goes on from there*' -or $r.ResumedFrom -ne 2621440 -or $r.Hash -ne $sha3) { throw "error '$err', resumed from $($r.ResumedFrom)" }
    $true
}
Check 'Download: pieces kept for another file (a different hash) are not reused' {
    $other = '1' * 64
    Set-Content "$tmp\cut.bin.parts" ('{"total":' + $size + ',"expected":"' + $other + '","pieces":[{"from":0,"to":' + ($size - 1) + ',"pos":' + $size + '}]}')
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-other" -Path "$tmp\cut.bin" -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    $r.ResumedFrom -eq 0 -and $r.Hash -eq $sha3 -and $r.Streams -eq 4
}
Check 'Download pieces (engine 0.14.32, IMG0001418: pieces at MEX used up their tries between drops and ended every try at about 70%): a piece whose connection drops again and again but brings data each time goes on to the end (only tries that bring nothing count); one that is truly stuck still gives up and says how much is kept' {
    # Two pieces of 1.5 MB, two tries each. Piece 0 is cut four times, every time after more than 256 KB: it finishes.
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=400000,800000,1100000,1400000&key=$key-many" -Path "$tmp\many.bin" -Sha256 $sha3 -Parallel 2 -ParallelMinBytes 0 -Attempts 2 -MinBytesPerStall 262144
    # The same kind of cuts, but each brings less than counts as getting somewhere (2 MB here): the tries count and the piece gives up.
    # (Cuts that bring nothing at all are not used: .NET quietly sends a GET again when its connection drops before any answer.)
    $err = $null
    try { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=400000,800000&key=$key-stuck" -Path "$tmp\stuck.bin" -Sha256 $sha3 -Parallel 2 -ParallelMinBytes 0 -Attempts 2 -MinBytesPerStall 2097152 | Out-Null }
    catch { $err = $_.Exception.Message }
    $r.Hash -eq $sha3 -and $r.Streams -eq 2 -and (Get-Item "$tmp\many.bin").Length -eq $size -and $err -like '*MB of it is kept; the next try goes on from there*'
}
Check 'App packages (engine 0.14.31, IMG0001418: a 786 MB ConfigMgr client at a slow site started from zero on every try): a new try of the app step and the boot image''s fetch ahead keep the pieces an earlier try got (the unpacked files and the fetched-ahead record go), so the download goes on from there' {
    $app = Join-Path $tmp 'Apps\s17c'
    New-Item -ItemType Directory -Force -Path (Join-Path $app 'files') | Out-Null
    Set-Content (Join-Path $app 'files\old.txt') 'old'; Set-Content (Join-Path $app 'prestaged.json') '{}'; Set-Content (Join-Path $app 'stray.tmp') 'x'
    # Try 1 (the fetch ahead): cut off after 1 MB with pieces kept; its failure clears the folder as the code does.
    Clear-NimbusAppDir $app
    $file = Join-Path $app 'package.intunewin'
    $err = $null
    try { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&drop=1048576&key=$key-app1" -Path $file -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0 -Attempts 1 | Out-Null } catch { $err = $_.Exception.Message }
    Clear-NimbusAppDir $app
    $left = @(Get-ChildItem -LiteralPath $app -Force | ForEach-Object { $_.Name } | Sort-Object)
    # Try 2 (first boot): goes on from the kept pieces.
    Clear-NimbusAppDir $app
    $r = Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=lab&key=$key-app2" -Path $file -Sha256 $sha3 -Parallel 4 -ParallelMinBytes 0
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $pre = [regex]::Match($src, '(?s)function Start-NimbusAppPrestage.*?\n}').Value
    $step = [regex]::Match($src, '(?s)function Invoke-StepIntuneApp\(.*?\n}').Value
    $err -like '*MB of it is kept; the next try goes on from there*' -and ($left -join ',') -eq 'package.intunewin,package.intunewin.parts' -and
        $r.ResumedFrom -gt 0 -and $r.Hash -eq $sha3 -and
        $pre -match '(?s)try \{\s*Clear-NimbusAppDir \$dir\s*\r?\n\s*\$file = ' -and $pre -match '(?s)catch \{\s*#[^\n]*\n\s*Clear-NimbusAppDir \$dir' -and $pre -notmatch 'Remove-Item -LiteralPath \$dir -Recurse' -and
        $step -match '(?s)Clear-NimbusAppDir \$root\s*\r?\n[^\n]*\n\s*(\$dl = )?Save-NimbusFile -Uri \$url' -and $step.IndexOf('Remove-Item -LiteralPath $root -Recurse') -gt $step.IndexOf('Save-NimbusFile -Uri $url')
}
Check 'Download: a 4xx is final (no retries)' { Throws { Save-NimbusFile -Uri "$MockBase/lab/media/test/$size`?sig=wrong" -Path "$tmp\no.bin" -Sha256 $sha3 } '*403*' }
Check 'Download errors in plain words: 404 (withdrawn), 403 (refused), DNS, no connection' {
    $m = @{}
    foreach ($case in @(@('404', "$MockBase/lab/media/test/notanumber?sig=lab"), @('403', "$MockBase/lab/media/test/1024?sig=wrong"),
                        @('dns', 'https://nimbus-no-such-host.invalid/x.bin'), @('connect', 'https://127.0.0.1:1/x.bin'))) {
        try { Save-NimbusFile -Uri $case[1] -Path "$tmp\e.bin" -Sha256 $sha3 -Attempts 1 | Out-Null; $m[$case[0]] = 'no error' } catch { $m[$case[0]] = $_.Exception.Message }
    }
    if ($m['404'] -notlike '*no longer at its address*' -or $m['403'] -notlike '*refused the download*' -or
        $m['dns'] -notlike '*Could not find nimbus-no-such-host.invalid*' -or $m['connect'] -notlike '*Could not download from 127.0.0.1*') { throw ($m.Values -join ' | ') }
    $true
}
Check 'Download errors in plain words for a parallel download too: a piece that could not find the host says DNS, not the raw exception' {
    $ex = New-Object Exception 'Parallel download failed: Piece 0-9: Exception calling "GetResponse" with "0" argument(s): "The remote name could not be resolved"'
    $ex.Data['Kind'] = 'NameResolutionFailure'
    (New-NimbusDownloadError $ex 'http://dl.delivery.mp.microsoft.com/x.esd' $null).Message -like 'Could not find dl.delivery.mp.microsoft.com on the network (DNS)*'
}
Check 'Download: no hash refused' { Throws { Save-NimbusFile -Uri $url -Path "$tmp\y.bin" } '*no hash*' }
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
#endregion

#region Hybrid join: the Active Directory name check before the wipe, the join file wait, the domain row (contract 2026-10-20 09:30)
function New-NimbusTestApiError([int] $Status, [string] $Message, [int] $RetryAfter = 1) {
    $ex = New-Object Exception "API GET failed: $Status $Message"; $ex.Data['Status'] = $Status; $ex.Data['Message'] = $Message; $ex.Data['RetryAfter'] = $RetryAfter; $ex
}
function New-NimbusTestApi([object[]] $Answers) {
    # Answers in turn (the last one repeats); an exception is thrown, anything else returned.
    $state = @{ calls = 0; paths = New-Object System.Collections.Generic.List[string] }
    $api = { param($m, $p, $b) $state.paths.Add($p); $a = $Answers[[math]::Min($state.calls, $Answers.Count - 1)]; $state.calls++; if ($a -is [Exception]) { throw $a }; [pscustomobject]$a }.GetNewClosure()
    @{ State = $state; Api = $api }
}
Check 'Hybrid: the domain check waits while pending (retryAfter), then goes on with the clear answer' {
    $t = New-NimbusTestApi @(@{ state = 'pending'; text = 'Asking Active Directory'; retryAfter = 1 }, @{ state = 'clear'; text = 'NYC-LTEST01 is free in Active Directory' })
    $w = [Diagnostics.Stopwatch]::StartNew()
    $text = Wait-NimbusDomainCheck @{ Api = $t.Api; Log = { } } 1
    $text -eq 'NYC-LTEST01 is free in Active Directory' -and $t.State.calls -eq 2 -and $t.State.paths[0] -eq 'domain-check' -and $w.Elapsed.TotalSeconds -ge 1
}
Check 'Hybrid: a name already in Active Directory, a failed check and no answer in time all stop before the wipe, in words; an older ServiceNow is skipped' {
    $exists = New-NimbusTestApi @(@{ state = 'exists'; text = 'NYC-LTEST01 already exists in Active Directory (CN=NYC-LTEST01,OU=Lab). Remove it in AD, then press Retry.' })
    $failed = New-NimbusTestApi @(@{ state = 'failed'; text = 'Nimbus Server could not reach a domain controller' })
    $slow = New-NimbusTestApi @(@{ state = 'pending'; retryAfter = 1 })
    $old = New-NimbusTestApi @((New-NimbusTestApiError 400 'Requested URI does not represent any resource'))
    (Throws { Wait-NimbusDomainCheck @{ Api = $exists.Api; Log = { } } 1 } 'Nothing was erased. NYC-LTEST01 already exists in Active Directory*press Retry.') -and
    (Throws { Wait-NimbusDomainCheck @{ Api = $failed.Api; Log = { } } 1 } 'Nothing was erased. Nimbus Server could not reach a domain controller') -and
    (Throws { Wait-NimbusDomainCheck @{ Api = $slow.Api; Log = { } } 0 } "Nothing was erased. The Active Directory check*did not answer within 0 minutes*") -and
    ($null -eq (Wait-NimbusDomainCheck @{ Api = $old.Api; Log = { } } 1))
}
Check 'Hybrid: the join file is waited for while Nimbus Server makes it (409); its reason when it cannot (404); no endless wait' {
    $ok = New-NimbusTestApi @((New-NimbusTestApiError 409 'pending'), (New-NimbusTestApiError 409 'pending'), @{ name = 'odj'; value = 'QUJD' })
    $sec = Get-NimbusDomainJoinSecret @{ Api = $ok.Api; Log = { } } 'odj' 1
    $no = New-NimbusTestApi @((New-NimbusTestApiError 404 'NYC-LTEST01 already exists in Active Directory. Remove it in AD, then press Retry.'))
    $slow = New-NimbusTestApi @((New-NimbusTestApiError 409 'pending'))
    $sec.value -eq 'QUJD' -and $ok.State.calls -eq 3 -and $ok.State.paths[0] -eq 'secret/odj' -and
    (Throws { Get-NimbusDomainJoinSecret @{ Api = $no.Api; Log = { } } 'odj' 1 } 'No domain join file: NYC-LTEST01 already exists in Active Directory*') -and
    (Throws { Get-NimbusDomainJoinSecret @{ Api = $slow.Api; Log = { } } 'odj' 0 } 'Nimbus Server did not make the domain join file within 0 minutes*')
}
Check 'Hybrid: wired in: the preflight checks the name before the battery wait and the wipe, the join step waits for the file, the ready check confirms the domain (row domain)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $pre = [regex]::Match($src, '(?s)function Invoke-StepPreflight.*?\n}').Value
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $join = [regex]::Match($src, '(?s)function Invoke-StepOfflineDomainJoin.*?\n}').Value
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $pre.IndexOf('Wait-NimbusDomainCheck') -gt 0 -and $pre.IndexOf('Wait-NimbusDomainCheck') -lt $pre.IndexOf('Win32_Battery') -and
    $join -match 'Get-NimbusDomainJoinSecret' -and $gate -match 'Get-NimbusDomainState' -and $gate -match "'domain' \{ \`$domain\.why \}" -and
    $gate -match "Set-NimbusGateRow \`$Context 'domain'" -and
    # A domain that is not joined fails the ready check: its result counts before the checks are judged.
    $gate.IndexOf('$checks.domain = [bool]$domain.ok') -gt 0 -and $gate.IndexOf('$checks.domain = [bool]$domain.ok') -lt $gate.IndexOf('$failed = @($checks.Keys') -and $eng -match "done = 'Prepared the domain join'; weight = 1; rail = 3; gate = 'domain' \}"
}
Check 'Local admin: membership is asked from the account (by SID), never by listing Administrators (domain members need a domain controller); already a member is fine' {
    $me = $env:USERNAME
    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepLocalAdmin.*?\n}').Value
    ((Test-NimbusLocalGroupMember $me) -eq $isAdmin) -and -not (Test-NimbusLocalGroupMember $me 'S-1-5-32-546') -and
        $step -notmatch 'Get-LocalGroupMember' -and $step -match "MemberExists" -and $step -match 'Test-NimbusLocalGroupMember \$account'
}
Check 'Hybrid: off the company network (no domain controller answers) joined is enough after a grace; a domain controller that refuses this computer still fails' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $state = [regex]::Match($src, '(?s)function Get-NimbusDomainState.*?\n}').Value
    $gate -match [regex]::Escape('if ($domain.partOfDomain -and -not $domain.dcFound -and (Get-Date) -ge $offlineAfter) { $domain.ok = $true; $domain.offline = $true; break }') -and
        $gate -match "'domainOfflineSeconds' 30" -and $state -match 'GetComputerDomain\(\)\.FindDomainController\(\)' -and
        $state.IndexOf('$state.dcFound = $true') -gt 0 -and $state.IndexOf('$state.dcFound = $true') -lt $state.IndexOf('[bool](Test-ComputerSecureChannel')
}
Check 'Final restart: only when Windows waits for one (servicing, Windows Update, a new name, a domain join); otherwise the ready watch starts and the setup session signs out' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $end = $fb.Substring($fb.IndexOf('$readySeconds ='))
    $why = Get-NimbusRestartReason
    $mine = @(Get-NimbusUserSessionIds $env:USERNAME)
    ($null -eq $why -or $why -is [string]) -and $mine.Count -ge 1 -and $mine[0] -ge 1 -and
        $end.IndexOf('Get-NimbusUserSessionIds $KioskUser') -lt $end.IndexOf('Remove-Kiosk') -and
        $end -match "(?s)if \(\`$restartWhy\) \{\s*Write-FirstBootLog[^\n]*\n\s*Restart-Computer -Force\s*\n.*?Start-Sleep -Seconds 300 \}\s*\}\s*else \{\s*if \(\`$Mode -eq 'PreLogon'\) \{ Stop-FirstBootViewer \}.*?Start-ScheduledTask -TaskName 'Nimbus Ready Watch'" -and
        $end -match '& \$logoffExe \$s' -and ([regex]::Matches($end, 'Restart-Computer')).Count -eq 1
}
Check 'Late drivers: classes a device needs to start, reach the network and take input go in early; display, audio, camera and the rest wait for first boot; an unreadable class counts as early' {
    $d = Join-Path $env:TEMP ('late-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); [void][IO.Directory]::CreateDirectory($d)
    try {
        $mk = { param($n, $body, $enc) $f = Join-Path $d $n; [IO.File]::WriteAllText($f, $body, $enc); $f }
        $net = & $mk 'net.inf' "[Version]`r`nSignature=`"`$Windows NT`$`"`r`nClass=Net`r`n" ([Text.Encoding]::ASCII)
        $gfx = & $mk 'gfx.inf' "[Version]`r`nClass = Display`r`n" ([Text.Encoding]::Unicode)
        $aud = & $mk 'aud.inf' "[version]`r`nclass=MEDIA`r`n" ([Text.Encoding]::ASCII)
        $sys = & $mk 'chip.inf' "[Version]`r`nClass=System`r`n" ([Text.Encoding]::ASCII)
        $none = & $mk 'none.inf' "[Version]`r`nSignature=x`r`n" ([Text.Encoding]::ASCII)
        $s = Split-NimbusDriversByClass @($net, $gfx, $aud, $sys, $none)
        (Get-NimbusInfClass $gfx) -eq 'Display' -and (@($s.Early) -join ',') -eq "$net,$sys,$none" -and (@($s.Late) -join ',') -eq "$gfx,$aud"
    } finally { [IO.Directory]::Delete($d, $true) }
}
Check 'Late drivers: installed in the background (one call, its exit code kept), the ready check waits; a restart asked for is passed on; a failure says why; no endless wait' {
    $d = Join-Path $env:TEMP ('lated-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); [void][IO.Directory]::CreateDirectory("$d\batch")
    $savedPd = $env:ProgramData; $env:ProgramData = Join-Path $d 'pd'; [void][IO.Directory]::CreateDirectory("$env:ProgramData\Nimbus")
    try {
        $fake = Join-Path $d 'fake-pnputil.cmd'
        [IO.File]::WriteAllText($fake, "@echo off`r`necho Args: %*`r`necho Added driver packages:  2`r`nexit /b %FAKE_PNPUTIL_EXIT%`r`n")
        $env:FAKE_PNPUTIL_EXIT = '3010'
        $st = Start-NimbusLateDrivers -Batch "$d\batch" -Count 2 -TimeoutMinutes 1 -Dir "$d\a" -Tool $fake
        $r = Wait-NimbusLateDrivers -Dir "$d\a"
        $flag = Test-Path "$env:ProgramData\Nimbus\restart-needed.txt"
        $argsSeen = [IO.File]::ReadAllText("$d\a\pnputil.log")
        [void][IO.Directory]::CreateDirectory("$d\batch")
        $env:FAKE_PNPUTIL_EXIT = '5'
        $null = Start-NimbusLateDrivers -Batch "$d\batch" -Count 2 -TimeoutMinutes 1 -Dir "$d\b" -Tool $fake
        $bad = Wait-NimbusLateDrivers -Dir "$d\b"
        [void][IO.Directory]::CreateDirectory("$d\c")
        [IO.File]::WriteAllText("$d\c\state.json", (@{ pid = $PID; started = (Get-Date).AddMinutes(-30).ToString('o'); timeoutMinutes = 1; batch = "$d\batch"; count = 3; tool = $fake } | ConvertTo-Json -Compress))
        $slow = Wait-NimbusLateDrivers -Dir "$d\c"
        $none = Wait-NimbusLateDrivers -Dir "$d\nothing"
        if (-not ($r.ok -and $r.exitCode -eq 3010 -and $r.restart -and $flag -and $r.said -like '*Added driver packages*' -and $argsSeen -like "*/add-driver*$d\batch\*.inf*/subdirs /install*" -and -not (Test-Path "$d\a\state.json"))) { throw "3010: $($r | ConvertTo-Json -Compress)" }
        if (-not (-not $bad.ok -and $bad.exitCode -eq 5 -and $bad.why -like '*pnputil exit 5*')) { throw "5: $($bad | ConvertTo-Json -Compress)" }
        if (-not (-not $slow.ok -and $slow.why -like '*did not finish installing within 1 minutes*')) { throw "slow: $($slow | ConvertTo-Json -Compress)" }
        $null -eq $none -and (Get-NimbusRestartReason) -eq 'drivers installed at first boot finish at a restart'
    } finally { $env:ProgramData = $savedPd; Remove-Item Env:\FAKE_PNPUTIL_EXIT -ErrorAction SilentlyContinue; [IO.Directory]::Delete($d, $true) }
}
Check 'Driver batches: only the chosen .inf files stay, folders named with [ and ] work, nested folders come once; -Move moves instead of copying' {
    $d = Join-Path $env:TEMP ('batch-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        $src = Join-Path $d 'src'
        foreach ($rel in 'Audio [Realtek]\a.inf', 'Audio [Realtek]\other.inf', 'Audio [Realtek]\a.sys', 'Gfx\x64\g.inf', 'Gfx\g2.inf', 'Cam\c.inf') {
            $f = Join-Path $src $rel; [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($f)); [IO.File]::WriteAllText($f, 'x') }
        $want = @((Join-Path $src 'Audio [Realtek]\a.inf'), (Join-Path $src 'Gfx\x64\g.inf'), (Join-Path $src 'Gfx\g2.inf'))
        Copy-NimbusDriverBatch -Infs $want -Batch (Join-Path $d 'copy')
        $copied = @(Get-ChildItem -LiteralPath (Join-Path $d 'copy') -Recurse -File | ForEach-Object { $_.Name } | Sort-Object) -join ','
        $srcKept = [IO.File]::Exists((Join-Path $src 'Audio [Realtek]\other.inf'))
        Copy-NimbusDriverBatch -Infs $want -Batch (Join-Path $d 'move') -Move
        $moved = @(Get-ChildItem -LiteralPath (Join-Path $d 'move') -Recurse -File | ForEach-Object { $_.Name } | Sort-Object) -join ','
        $copied -eq 'a.inf,a.sys,g.inf,g2.inf' -and $srcKept -and $moved -eq 'a.inf,a.sys,g.inf,g2.inf' -and -not [IO.Directory]::Exists((Join-Path $src 'Gfx')) -and [IO.Directory]::Exists((Join-Path $src 'Cam'))
    } finally { [IO.Directory]::Delete($d, $true) }
}
Check 'Hybrid join logs: NetSetup.LOG and setup''s join lines go up with the logs, plus what Windows says now; the join file''s secret never does' {
    $d = Join-Path $env:TEMP ('jl-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        $win = Join-Path $d 'Windows'; [void][IO.Directory]::CreateDirectory("$win\debug"); [void][IO.Directory]::CreateDirectory("$win\Panther\UnattendGC"); [void][IO.Directory]::CreateDirectory("$d\Logs")
        $blob = 'ARAIAMzMzMyIAQAAAAAAAAAAAgABAAAAAQAAAAQAAgABAAAAAQAAAGABAAABAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='
        [IO.File]::WriteAllText("$win\debug\NetSetup.LOG", "10/23/2026 18:50:01:123 NetpRequestOfflineDomainJoin: blob $blob`r`n10/23/2026 18:50:02:456 NetpJoinDomainLocal: status: 0x0`r`n")
        [IO.File]::WriteAllText("$win\Panther\UnattendGC\setupact.log", "2026-10-23 18:49:55, Info [DJOIN.EXE] Unattended Join: Begin`r`n2026-10-23 18:49:56, Info other line`r`n2026-10-23 18:49:57, Info [DJOIN.EXE] Unattended Join: Exit`r`n")
        $files = @(Save-NimbusJoinLogs -Dir "$d\Logs" -WindowsDir $win)
        $all = ($files | ForEach-Object { [IO.File]::ReadAllText($_) }) -join "`n"
        $names = @($files | ForEach-Object { Split-Path $_ -Leaf }) -join ','
        $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
        $names -eq 'windows-netsetup.log,windows-join-setup.log,domain-state.log' -and $all -notmatch [regex]::Escape($blob.Substring(0, 60)) -and $all -match '<removed>' -and
            $all -match 'NetpJoinDomainLocal: status: 0x0' -and $all -match 'Unattended Join: Exit' -and $all -notmatch 'other line' -and $all -match 'Part of a domain: ' -and
            $src -match 'Save-NimbusJoinLogs -Dir \(Split-Path \$Context\.LogFile\)'
    } finally { [IO.Directory]::Delete($d, $true) }
}
Check 'Sign-in screen: after the setup session signs out, Ready waits until nothing is left in that session (LogonUI shows Please wait inside it while it signs out)' {
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $fb -match "(?s)logoffSessions -NotePropertyValue @\(\`$kioskSessions\).*?Save-Job.*?Start-ScheduledTask -TaskName 'Nimbus Ready Watch'.*?logoffExe" -and
        $rw -match [regex]::Escape('$state.signIn -and $leftIn.Count -eq 0)') -and $rw -match 'logoffSessions'
}
Check 'Ready watch started again by a restart after Ready (IMG0001488, (83e) case 5): the signed-out session counts only in its own boot; Ready is not said twice' {
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    # After a restart, session 1 is the sign-in screen's own (LogonUI): it must not hold Ready back when the boot changed.
    $procs = @([pscustomobject]@{ ProcessName = 'LogonUI'; SessionId = 1 }, [pscustomobject]@{ ProcessName = 'svchost'; SessionId = 0 })
    $same = @(Get-NimbusSetupSessionLeft -Sessions @(1) -SavedBoot '57' -BootNow '57' -Processes $procs)
    $after = @(Get-NimbusSetupSessionLeft -Sessions @(1) -SavedBoot '57' -BootNow '58' -Processes $procs)
    $noSaved = @(Get-NimbusSetupSessionLeft -Sessions @(1) -SavedBoot '' -BootNow '58' -Processes $procs)
    $none = @(Get-NimbusSetupSessionLeft -Sessions @() -SavedBoot '57' -BootNow '57' -Processes $procs)
    $same.Count -eq 1 -and $same[0].ProcessName -eq 'LogonUI' -and $after.Count -eq 0 -and $noSaved.Count -eq 1 -and $none.Count -eq 0 -and
        (Get-NimbusBootId) -match '^\d+$' -and
        $fb -match "(?s)logoffSessions -NotePropertyValue @\(\`$kioskSessions\).*?logoffBoot -NotePropertyValue \(Get-NimbusBootId\).*?Save-Job" -and
        $rw -match [regex]::Escape('$script:BootNow = Get-NimbusBootId') -and
        $rw -match [regex]::Escape('Get-NimbusSetupSessionLeft -Sessions $old -SavedBoot ([string]$script:Job.logoffBoot) -BootNow $script:BootNow') -and
        # Ready's time is kept; a watch that finds it says the restart (info) and never sends Ready (succeeded) again.
        $rw -match "(?s)if \(\`$prevReady\) \{.*?Send-WatchEvent 'info'[^\r\n]*restarted[^\r\n]*Ready stands.*?\}\s*else \{\s*Send-WatchEvent 'succeeded' 100.*?readyAt -NotePropertyValue \`$readyAt\.ToUniversalTime\(\)\.ToString\('o'\)" -and
        $rw -notmatch "(?s)if \(\`$prevReady\) \{[^}]*Send-WatchEvent 'succeeded'"
}
Check 'Hybrid: the domain controller is looked up in DNS first (no locator timeouts off the network); the log upload uses the ready check''s answer' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $state = [regex]::Match($src, '(?s)function Get-NimbusDomainState.*?\n}').Value
    $w = [Diagnostics.Stopwatch]::StartNew(); $none = $null; try { $none = Resolve-DnsName -Name '_ldap._tcp.dc._msdcs.nimbus-no-such-domain.invalid' -Type SRV -QuickTimeout -ErrorAction Stop } catch { }
    $quick = $w.Elapsed.TotalSeconds
    $state.IndexOf('Resolve-DnsName') -gt 0 -and $state.IndexOf('Resolve-DnsName') -lt $state.IndexOf('FindDomainController') -and $null -eq $none -and $quick -lt 10 -and
        $src -match 'Save-NimbusJoinLogs -Dir \(Split-Path \$Context\.LogFile\) -State \$Context\.DomainState' -and $src -match "'domainOfflineSeconds' 30"
}
#region Intune apps (.intunewin)
function New-NimbusTestIntuneWin([string] $SourceDir, [string] $OutFile, [string] $SetupFile, [switch] $Tamper, [switch] $WrongDigest) {
    # A package laid out as IntuneWinAppUtil makes it: content zip, AES-256-CBC with a random key and IV, HMAC-SHA256 over IV and
    # data in front, Detection.xml with the keys, all in an outer zip.
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $work = Join-Path (Split-Path $OutFile) ('mk-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); [void][IO.Directory]::CreateDirectory($work)
    $inner = Join-Path $work 'content.zip'; [IO.Compression.ZipFile]::CreateFromDirectory($SourceDir, $inner)
    $plain = [IO.File]::ReadAllBytes($inner)
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $key = New-Object byte[] 32; $macKey = New-Object byte[] 32; $iv = New-Object byte[] 16
    $rng.GetBytes($key); $rng.GetBytes($macKey); $rng.GetBytes($iv)
    $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = $key; $aes.IV = $iv; $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'
    $cipher = $aes.CreateEncryptor().TransformFinalBlock($plain, 0, $plain.Length)
    $ivc = [byte[]]($iv + $cipher)
    $mac = [Security.Cryptography.HMACSHA256]::new($macKey).ComputeHash($ivc)
    $content = [byte[]]($mac + $ivc)
    if ($Tamper) { $content[$content.Length - 5] = $content[$content.Length - 5] -bxor 0xFF }
    $digest = [Security.Cryptography.SHA256]::Create().ComputeHash($plain)
    if ($WrongDigest) { $digest[0] = $digest[0] -bxor 1 }
    $pkg = Join-Path $work 'pkg'; [void][IO.Directory]::CreateDirectory("$pkg\IntuneWinPackage\Metadata"); [void][IO.Directory]::CreateDirectory("$pkg\IntuneWinPackage\Contents")
    [IO.File]::WriteAllBytes("$pkg\IntuneWinPackage\Contents\IntunePackage.intunewin", $content)
    $b = { param($x) [Convert]::ToBase64String([byte[]]$x) }
    [IO.File]::WriteAllText("$pkg\IntuneWinPackage\Metadata\Detection.xml", @"
<ApplicationInfo xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ToolVersion="1.8.6.0">
  <Name>$SetupFile</Name>
  <UnencryptedContentSize>$($plain.Length)</UnencryptedContentSize>
  <FileName>IntunePackage.intunewin</FileName>
  <SetupFile>$SetupFile</SetupFile>
  <EncryptionInfo>
    <EncryptionKey>$(& $b $key)</EncryptionKey>
    <MacKey>$(& $b $macKey)</MacKey>
    <InitializationVector>$(& $b $iv)</InitializationVector>
    <Mac>$(& $b $mac)</Mac>
    <ProfileIdentifier>ProfileVersion1</ProfileIdentifier>
    <FileDigest>$(& $b $digest)</FileDigest>
    <FileDigestAlgorithm>SHA256</FileDigestAlgorithm>
  </EncryptionInfo>
</ApplicationInfo>
"@)
    if (Test-Path $OutFile) { Remove-Item $OutFile -Force }
    [IO.Compression.ZipFile]::CreateFromDirectory($pkg, $OutFile)
    [IO.Directory]::Delete($work, $true)
}
Check 'Intune app: a .intunewin is opened (Detection.xml keys, HMAC checked, AES-256-CBC, SHA-256 checked) and unpacked; a changed, damaged or foreign file is refused before anything runs' {
    $d = Join-Path $env:TEMP ('iwt-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        [void][IO.Directory]::CreateDirectory("$d\src\sub")
        [IO.File]::WriteAllText("$d\src\Install-Test.ps1", 'exit 0'); [IO.File]::WriteAllText("$d\src\sub\image.jpg", ('x' * 5000))
        New-NimbusTestIntuneWin -SourceDir "$d\src" -OutFile "$d\good.intunewin" -SetupFile 'Install-Test.ps1'
        New-NimbusTestIntuneWin -SourceDir "$d\src" -OutFile "$d\tampered.intunewin" -SetupFile 'Install-Test.ps1' -Tamper
        New-NimbusTestIntuneWin -SourceDir "$d\src" -OutFile "$d\digest.intunewin" -SetupFile 'Install-Test.ps1' -WrongDigest
        $info = Expand-NimbusIntuneWin -Path "$d\good.intunewin" -Destination "$d\out"
        $ok = $info.SetupFile -eq 'Install-Test.ps1' -and [IO.File]::ReadAllText("$d\out\sub\image.jpg").Length -eq 5000 -and (Test-Path "$d\out\Install-Test.ps1")
        $t = Throws { Expand-NimbusIntuneWin -Path "$d\tampered.intunewin" -Destination "$d\out2" } '*integrity check (HMAC)*'
        $g = Throws { Expand-NimbusIntuneWin -Path "$d\digest.intunewin" -Destination "$d\out3" } '*does not match its Detection.xml (SHA-256)*'
        Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory("$d\src", "$d\plain.zip")
        $n = Throws { Expand-NimbusIntuneWin -Path "$d\plain.zip" -Destination "$d\out4" } 'Not an Intune app package*'
        $ok -and $t -and $g -and $n -and -not (Test-Path "$d\out2\Install-Test.ps1") -and -not (Test-Path "$d\out3\Install-Test.ps1")
    } finally { [IO.Directory]::Delete($d, $true) }
}
Check 'Intune app: the install command runs in the unpacked folder with its output kept; exit codes come back; a command past its time limit is stopped with what it started' {
    $d = Join-Path $env:TEMP ('iwc-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); [void][IO.Directory]::CreateDirectory($d)
    try {
        [IO.File]::WriteAllText("$d\inst.cmd", "@echo installing from %CD%`r`necho done> proof.txt`r`nexit /b 3010`r`n")
        $r = Invoke-NimbusAppCommand -Command 'inst.cmd' -WorkingDir $d -TimeoutSeconds 60 -LogFile "$d\out.log"
        $fail = Invoke-NimbusAppCommand -Command 'cmd /c exit 1603' -WorkingDir $d -TimeoutSeconds 60 -LogFile "$d\fail.log"
        $w = [Diagnostics.Stopwatch]::StartNew()
        $slow = Invoke-NimbusAppCommand -Command 'ping -n 30 127.0.0.1' -WorkingDir $d -TimeoutSeconds 2 -LogFile "$d\slow.log"
        $r.exitCode -eq 3010 -and (Test-Path "$d\proof.txt") -and ([IO.File]::ReadAllText("$d\out.log") -like "*installing from $d*") -and
            $fail.exitCode -eq 1603 -and $slow.timedOut -and $null -eq $slow.exitCode -and $w.Elapsed.TotalSeconds -lt 15
    } finally { Start-Sleep -Milliseconds 500; [IO.Directory]::Delete($d, $true) }
}
Check 'Intune app: the proof is a file or a registry value (with or without the value it must have); no proof asked is fine' {
    $f = Join-Path $env:TEMP ('iwp-' + [guid]::NewGuid().ToString('N').Substring(0, 6) + '.txt'); [IO.File]::WriteAllText($f, 'x')
    try {
        $pn = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').ProductName
        (Test-NimbusAppCheck ([pscustomobject]@{ file = $f })).ok -and -not (Test-NimbusAppCheck ([pscustomobject]@{ file = "$f.missing" })).ok -and
            (Test-NimbusAppCheck ([pscustomobject]@{ registry = [pscustomobject]@{ key = 'HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; name = 'ProductName' } })).ok -and
            (Test-NimbusAppCheck ([pscustomobject]@{ registry = [pscustomobject]@{ key = 'HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; name = 'ProductName'; value = $pn } })).ok -and
            -not (Test-NimbusAppCheck ([pscustomobject]@{ registry = [pscustomobject]@{ key = 'HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion'; name = 'ProductName'; value = 'Not Windows' } })).ok -and
            -not (Test-NimbusAppCheck ([pscustomobject]@{ registry = [pscustomobject]@{ key = 'HKLM\SOFTWARE\Nimbus-No-Such-Key'; name = 'X' } })).ok -and
            (Test-NimbusAppCheck $null).ok
    } finally { Remove-Item $f -Force }
}
Check 'Fetch ahead: only first boot intune-app steps with an https package link and SHA-256, not switched off, prestage not false, their condition holding' {
    $sha = 'a' * 64
    $pk = { param($url, $h) [pscustomobject]@{ url = $url; sha256 = $h } }
    $steps = @(
        [pscustomobject]@{ id = 'a'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ package = (& $pk 'https://x/a' $sha) } },
        [pscustomobject]@{ id = 'b'; type = 'intune-app'; phase = 'winpe'; params = [pscustomobject]@{ package = (& $pk 'https://x/b' $sha) } },
        [pscustomobject]@{ id = 'c'; type = 'intune-app'; phase = 'firstboot'; disabled = $true; params = [pscustomobject]@{ package = (& $pk 'https://x/c' $sha) } },
        [pscustomobject]@{ id = 'd'; type = 'registry'; phase = 'firstboot'; params = [pscustomobject]@{ package = (& $pk 'https://x/d' $sha) } },
        [pscustomobject]@{ id = 'e'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ package = (& $pk 'https://x/e' '') } },
        [pscustomobject]@{ id = 'f'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ prestage = $false; package = (& $pk 'https://x/f' $sha) } },
        [pscustomobject]@{ id = 'g'; type = 'intune-app'; phase = 'firstboot'; when = [pscustomobject]@{ var = 'JoinMethod'; equals = 'hybrid' }; params = [pscustomobject]@{ package = (& $pk 'https://x/g' $sha) } },
        [pscustomobject]@{ id = 'h'; type = 'intune-app'; phase = 'firstboot'; when = [pscustomobject]@{ var = 'JoinMethod'; equals = 'entra' }; params = [pscustomobject]@{ package = (& $pk 'https://x/h' $sha) } },
        [pscustomobject]@{ id = 'i'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ package = (& $pk 'http://x/i' $sha) } },
        [pscustomobject]@{ id = 'j'; type = 'intune-app'; phase = 'firstboot'; params = [pscustomobject]@{ prestage = 'false'; package = (& $pk 'https://x/j' $sha) } }
    )
    $ids = @(Get-NimbusPrestageApps $steps @{ JoinMethod = 'hybrid' } | ForEach-Object { $_.id })
    ($ids -join ',') -eq 'a,g' -and @(Get-NimbusPrestageApps @() @{}).Count -eq 0
}
Check 'Fetch ahead: first boot uses a fetched copy only when it is the same package (SHA-256) and whole (prestaged.json written last, and the setup file there)' {
    $d = Join-Path $env:TEMP ('pre-' + [guid]::NewGuid().ToString('N').Substring(0, 6))
    try {
        New-Item -ItemType Directory -Force "$d\files" | Out-Null
        $sha = 'AB' * 32
        $none = $null -eq (Get-NimbusPrestagedApp $d $sha)
        [IO.File]::WriteAllText("$d\prestaged.json", ([ordered]@{ sha256 = $sha.ToLowerInvariant(); name = 'ConfigMgr client'; setupFile = 'install.cmd'; size = 1048576; seconds = 70 } | ConvertTo-Json))
        $noSetup = $null -eq (Get-NimbusPrestagedApp $d $sha)
        Set-Content "$d\files\install.cmd" 'echo x'
        $r = Get-NimbusPrestagedApp $d $sha
        $other = $null -eq (Get-NimbusPrestagedApp $d ('CD' * 32))
        $noSha = $null -eq (Get-NimbusPrestagedApp $d '')
        $none -and $noSetup -and $other -and $noSha -and $r.Staged -and $r.SetupFile -eq 'install.cmd' -and $r.Name -eq 'ConfigMgr client' -and $r.Size -eq 1048576 -and $r.Seconds -eq 70
    } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Fetch ahead: the engine starts it after Apply Windows (boot image only) and finishes it before first boot is staged or the restart; the app step uses the copy before downloading and removes nothing first' {
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepIntuneApp.*?\n}').Value
    $eng -match "-not \`$Context\.FirstBoot -and \`$step\.type -eq 'windows-apply'\) \{\s*try \{ \`$n = Start-NimbusAppPrestage \`$Context \`$all" -and
        $eng -match "-not \`$Context\.FirstBoot -and \`$step\.type -in 'stage-firstboot', 'restart' -and \`$Context\.AppPrestage\) \{\s*\`$ahead = @\(Wait-NimbusAppPrestage \`$Context\)" -and
        $eng.IndexOf('Wait-NimbusAppPrestage') -lt $eng.IndexOf('$stepStartedAt = Get-Date') -and
        $step.IndexOf('Get-NimbusPrestagedApp $root $sha') -gt 0 -and $step.IndexOf('Get-NimbusPrestagedApp $root $sha') -lt $step.IndexOf('Save-NimbusFile') -and
        $step.IndexOf('Get-NimbusPrestagedApp $root $sha') -lt $step.IndexOf('Remove-Item -LiteralPath $root -Recurse -Force')
}
Check 'Intune app: the step type is known, listed in features (so ServiceNow turns it on), owns the ready check row apps, and is refused outside first boot' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    @($spec.features) -contains 'intune-app' -and (Get-NimbusStepHandler 'intune-app') -eq 'Invoke-StepIntuneApp' -and $eng -match "'intune-app'\s*= @\{[^\n]*gate = 'apps'" -and
        (Throws { Invoke-StepIntuneApp ([pscustomobject]@{ id = 'x'; params = @{} }) @{ FirstBoot = $false } } '*first boot only*')
}
#endregion
Check 'Secure Client: only Cisco-signed msis with a valid signature pass (a Microsoft-signed or unsigned file does not); the msi version is read from the msi itself' {
    $unsigned = Join-Path $env:TEMP ('sc-' + [guid]::NewGuid().ToString('N').Substring(0, 6) + '.msi'); [IO.File]::WriteAllText($unsigned, 'x')
    try {
        $msi = Get-ChildItem "$env:SystemRoot\Installer" -Filter '*.msi' -ErrorAction SilentlyContinue | Select-Object -First 1
        $v = $(if ($msi) { Get-NimbusMsiProperty $msi.FullName 'ProductVersion' } else { '1.0' })
        -not (Test-NimbusCiscoSigned (Join-Path $repo 'engine\curl.bin')) -and -not (Test-NimbusCiscoSigned $unsigned) -and $v -match '^\d+(\.\d+)+' -and
            $null -eq (Get-NimbusMsiProperty $unsigned 'ProductVersion')
    } finally { Remove-Item $unsigned -Force }
}
Check 'Secure Client: the step type is known and listed in features, owns the ready check row vpn, ships the first sign-in cleanup scripts, checks signature and version before installing anything, and refuses outside first boot' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepSecureClient.*?\n}').Value
    $shipped = @('Sbl/SblFirstLogon.Common.ps1', 'Sbl/Invoke-SblFirstLogonCleanup.ps1') | ForEach-Object { (@($spec.files) -contains $_) -and (Test-Path (Join-Path $repo ('packages\sbl-first-logon\' + $_.Substring(4)))) }
    @($spec.features) -contains 'secure-client' -and (Get-NimbusStepHandler 'secure-client') -eq 'Invoke-StepSecureClient' -and $eng -match "'secure-client'\s*= @\{[^\n]*gate = 'vpn'" -and
        $spec.sources.'Sbl/' -eq '../packages/sbl-first-logon/' -and @($shipped) -notcontains $false -and
        $step.IndexOf('Test-NimbusCiscoSigned') -gt 0 -and $step.IndexOf('Test-NimbusCiscoSigned') -lt $step.IndexOf('Install-NimbusMsi') -and
        $step.IndexOf("-ne `$version") -gt 0 -and $step.IndexOf("-ne `$version") -lt $step.IndexOf('Install-NimbusMsi') -and
        (Throws { Invoke-StepSecureClient ([pscustomobject]@{ id = 'x'; params = @{} }) @{ FirstBoot = $false } } '*first boot only*')
}
Check 'First sign-in: connect is the default; firstSignIn wins; startBeforeLogon off still means off; anything else is refused' {
    $m = { param($p) Get-NimbusFirstSignInMode ([pscustomobject]@{ id = 'v'; params = $p }) }
    (& $m @{}) -eq 'connect' -and (& $m @{ startBeforeLogon = 'first-sign-in' }) -eq 'connect' -and (& $m @{ startBeforeLogon = 'off' }) -eq 'off' -and
        (& $m @{ firstSignIn = 'start-before-logon'; startBeforeLogon = 'off' }) -eq 'start-before-logon' -and (& $m @{ firstSignIn = 'off' }) -eq 'off' -and
        (Throws { & $m @{ firstSignIn = 'maybe' } } '*must be connect*')
}
Check 'First sign-in: the Secure Client step downloads the Start Before Login module only for start-before-logon, and arms the connect screen only on a domain member' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $step = [regex]::Match($src, '(?s)function Invoke-StepSecureClient.*?\n}').Value
    $step -match "\`$sblMsi = \`$\(if \(\`$mode -eq 'first-sign-in'\) \{ & \`$get 'sbl'" -and $step -match "-not \`$cs\.PartOfDomain\) \{ \`$firstSignIn = 'off'" -and
        $step.IndexOf("first-sign-in.json") -gt 0 -and $step -match "else \{ Remove-Item -LiteralPath \`$armFile"
}
Check 'First sign-in: no domain controller answers for a domain that does not exist (quickly)' {
    $t = [Diagnostics.Stopwatch]::StartNew(); $r = Test-NimbusDomainAnswers 'nimbus-test.invalid'; $t.Stop()
    -not $r -and $t.Elapsed.TotalSeconds -lt 30
}
Check 'First sign-in: the profile proof finds this account (both ways: an account without a profile is not found)' {
    $me = [Security.Principal.WindowsIdentity]::GetCurrent()
    $f = Find-NimbusDomainProfile $me.Name
    $f -and $f.sid -eq $me.User.Value -and (Test-Path $f.path) -and $null -eq (Find-NimbusDomainProfile 'NIMBUS-NO-SUCH\nobody-here-1234')
}
Check 'First sign-in: the short domain name falls back to the first label of the DNS name' {
    $saved = $env:USERDOMAIN
    try { $env:USERDOMAIN = $env:COMPUTERNAME; $n = Get-NimbusDomainNetbios 'contoso.example.com' } finally { $env:USERDOMAIN = $saved }
    $n -eq 'CONTOSO' -or $n -eq ([string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -Name CachePrimaryDomain -ErrorAction SilentlyContinue).CachePrimaryDomain).ToUpperInvariant()
}
Check 'First sign-in: first boot shows the connect screen after every check and before Ready, offers the account after the session is removed, and its run has no time limit (the wait ends itself)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $wait = $fb.IndexOf('$signedIn = Wait-FirstBootConnect $arm'); $ready = $fb.IndexOf("Add-FirstBootSplashLine 'Ready for sign-in'")
    $remove = $fb.LastIndexOf("`nRemove-Kiosk"); $offer = $fb.IndexOf('Set-NimbusLastUser $signedIn.account')
    $wait -gt $fb.IndexOf('if ($ok.Count -and $ok[-1] -eq $true) { break }') -and $wait -lt $ready -and $offer -gt $remove -and
        $fb -match "'connect' \}\)\.Count\) \{ \`$runHours = 0 \}" -and $fb -notmatch "runHours = 72" -and $fb -match "Register-SystemTask \`$RunTask \`$PSCommandPath '-Mode Run' -LimitHours \`$runHours" -and
        $fb -match 'ExecutionTimeLimit \(New-TimeSpan -Hours \(\[math\]::Max\(0, \$LimitHours\)\)\)' -and
        $fb -match 'Find-NimbusDomainProfile \$user' -and $fb -match "Clear-DnsClientCache"
}
Check 'First sign-in: the wait for a person is not imaging time (the clock stops at the connect screen, kept across restarts; Ready and ServiceNow get the imaging time)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $sp = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))
    $fb -match "if \(-not \`$global:NimbusFirstBoot\.Job\.imagedAt\)" -and $fb -match 'elapsedStop = \$imagedAt' -and $fb -match "firstSignIn = 'waiting'; imagedAt = " -and
        $fb -match 'imagingMinutes = \$imagingMinutes \}' -and $fb -match '\$end = \$\(if \(\$job\.imagedAt\)' -and $sp -match 'if \(\$s\.started -and \$s\.elapsedStop\)'
}
Check 'First sign-in: Windows Update does not restart the device while the setup session is signed in (recorded, so it is put back)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $fb -match "Set-RegValue 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU' 'NoAutoRebootWithLoggedOnUsers' 1" -and
        $fb -match "Set-RegValue 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU' 'NoAutoUpdate' 1"
}
Check 'First sign-in: the connect screen ships with the engine and is wired into the splash' {
    $spec = [IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json
    $sp = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))
    @($spec.files) -contains 'Splash/NimbusConnect.ps1' -and @($spec.features) -contains 'first-sign-in-connect' -and $sp -match "\. \(Join-Path \`$PSScriptRoot 'NimbusConnect.ps1'\)" -and $sp -match 'Apply-ConnectState \$s'
}
Check 'First sign-in: the connect screen turns what was typed into DOMAIN\user, and Windows reasons into plain words' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusConnect.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-ConnectAccount', 'Get-ConnectSignInError') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    (Get-ConnectAccount 'nick' 'CONTOSO') -eq 'CONTOSO\nick' -and (Get-ConnectAccount ' contoso\nick ' 'CONTOSO') -eq 'CONTOSO\nick' -and (Get-ConnectAccount 'user@contoso.example' 'CONTOSO') -eq 'CONTOSO\nick' -and
        $null -eq (Get-ConnectAccount '  ' 'CONTOSO') -and $null -eq (Get-ConnectAccount '\nick' 'CONTOSO') -and
        (Get-ConnectSignInError 'This command cannot be run due to the error: The user name or password is incorrect.') -like 'That user name or password is not right*' -and
        (Get-ConnectSignInError 'There are currently no logon servers available to service the logon request.') -like '*Connect the VPN first*' -and
        (Get-ConnectSignInError 'The referenced account is currently locked out and may not be logged on to.') -like '*locked*' -and
        (Get-ConnectSignInError 'Something new') -eq 'Windows could not sign you in: Something new'
}
Check 'First sign-in: the connect screen closes an Explorer in its own session, only as the setup account on a device (never a desktop of yours)' {
    $c = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1'))
    $c -match "\`$env:USERNAME -eq 'NimbusSetup' -and -not \(\`$Demo -or \`$Windowed -or \`$RecordTo\)" -and $c -match 'Get-Process -Name explorer[^\n]*SessionId -eq \$mySession[^\n]*Stop-Process'
}
Check 'First sign-in: the Secure Client button finds a hidden window of its process and shows it (and nothing for another title)' {
    $code = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1')), "(?s)\`$script:cxWindowsCode = @'\r?\n(.*?)\r?\n'@").Groups[1].Value
    if (-not ('NimbusConnectWindows' -as [type])) { Add-Type -TypeDefinition $code -ErrorAction Stop }
    $p = Start-Process powershell.exe -ArgumentList '-NoProfile -WindowStyle Hidden -Command "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = ''Cisco Secure Client''; $null = $f.Handle; [Windows.Forms.Application]::Run()"' -PassThru
    try {
        $before = $null; for ($i = 0; $i -lt 20 -and -not $before; $i++) { Start-Sleep -Milliseconds 500; $before = @([NimbusConnectWindows]::Show([int[]]@($p.Id), 'Cisco|Secure Client|AnyConnect')) }
        Start-Sleep -Milliseconds 500
        $after = @([NimbusConnectWindows]::Show([int[]]@($p.Id), 'Cisco|Secure Client|AnyConnect'))
        $none = @([NimbusConnectWindows]::Show([int[]]@($p.Id), 'Nothing-Like-This'))
        ($before -join ';') -like 'Cisco Secure Client (hidden, *' -and ($after -join ';') -like 'Cisco Secure Client (visible, *' -and $none.Count -eq 0
    }
    finally { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
}
Check 'First sign-in: a Secure Client window off the screen is moved onto it and brought forward (Raise), one on the screen stays where it is' {
    $code = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1')), "(?s)\`$script:cxWindowsCode = @'\r?\n(.*?)\r?\n'@").Groups[1].Value
    if (-not ('NimbusConnectWindows' -as [type])) { Add-Type -TypeDefinition $code -ErrorAction Stop }
    $p = Start-Process powershell.exe -ArgumentList '-NoProfile -WindowStyle Hidden -Command "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object Windows.Forms.Form; $f.Text = ''Cisco Secure Client''; $f.StartPosition = ''Manual''; $f.Left = -3000; $f.Top = 50; $f.Width = 400; $f.Height = 300; $f.Show(); $f.Hide(); $f.Show(); [Windows.Forms.Application]::Run($f)"' -PassThru
    try {
        $before = $null; for ($i = 0; $i -lt 20 -and -not $before; $i++) { Start-Sleep -Milliseconds 500; $before = @([NimbusConnectWindows]::Find([int[]]@($p.Id), 'Cisco', $false)) | Where-Object { $_ -like '*(visible,*' } }
        $raised = @([NimbusConnectWindows]::Raise([int[]]@($p.Id), 'Cisco'))
        Start-Sleep -Milliseconds 800
        $after = @([NimbusConnectWindows]::Find([int[]]@($p.Id), 'Cisco', $false))[0]
        $again = @([NimbusConnectWindows]::Raise([int[]]@($p.Id), 'Cisco'))
        $before -match 'at -3000,' -and ($raised -join ';') -match 'moved onto the screen' -and $after -match 'at (\d+),(\d+)\)' -and [int]$Matches[1] -ge 0 -and
            ($again -join ';') -notmatch 'moved onto the screen' -and ($again -join ';') -match 'brought to the front'
    }
    finally { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
}
Check 'First sign-in: the notification area takes an icon as Shell_NotifyIcon sends it (version 4, tip) and clicks it as Explorer does (a test class name, never the real tray here)' {
    $code = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1')), "(?s)\`$script:cxWindowsCode = @'\r?\n(.*?)\r?\n'@").Groups[1].Value
    $code = $code.Replace('"Shell_TrayWnd"', '"NimbusTestTrayWnd"').Replace('NimbusConnectWindows', 'NimbusTestWindows').Replace('NimbusConnectTray', 'NimbusTestTray')
    $probe = @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Windows.Forms;
public class NimbusTestOwner : NativeWindow {
    public List<string> Got = new List<string>();
    public NimbusTestOwner() { CreateHandle(new CreateParams()); }
    protected override void WndProc(ref Message m) { if (m.Msg == 0x8001) Got.Add(((long)m.LParam & 0xffff).ToString("x") + "/" + (((long)m.LParam >> 16) & 0xffff)); base.WndProc(ref m); }
}
public static class NimbusTestSend {
    [StructLayout(LayoutKind.Sequential)] struct CDS { public IntPtr dwData; public int cbData; public IntPtr lpData; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, ref CDS l);
    public static long Tray(int msg, IntPtr owner, int id, int cb, string tip, int version) {
        var b = new byte[8 + 956]; BitConverter.GetBytes(0x34753423).CopyTo(b, 0); BitConverter.GetBytes(msg).CopyTo(b, 4); BitConverter.GetBytes(956).CopyTo(b, 8);
        BitConverter.GetBytes(owner.ToInt32()).CopyTo(b, 12); BitConverter.GetBytes(id).CopyTo(b, 16); BitConverter.GetBytes(1 | 4).CopyTo(b, 20); BitConverter.GetBytes(cb).CopyTo(b, 24);
        System.Text.Encoding.Unicode.GetBytes(tip).CopyTo(b, 32); BitConverter.GetBytes(version).CopyTo(b, 808);
        var p = Marshal.AllocHGlobal(b.Length); Marshal.Copy(b, 0, p, b.Length);
        var c = new CDS(); c.dwData = (IntPtr)1; c.cbData = b.Length; c.lpData = p;
        var r = SendMessage(FindWindow("NimbusTestTrayWnd", null), 0x4A, IntPtr.Zero, ref c); Marshal.FreeHGlobal(p); return r.ToInt64();
    }
}
'@
    $job = Start-Job -ScriptBlock {
        param($code, $probe)
        Add-Type -TypeDefinition $code
        Add-Type -TypeDefinition $probe -ReferencedAssemblies System.Windows.Forms
        $started = [NimbusTestTray]::Start()
        $owner = New-Object NimbusTestOwner
        $add = [NimbusTestSend]::Tray(0, $owner.Handle, 7, 0x8001, 'Cisco Secure Client', 0)
        $ver = [NimbusTestSend]::Tray(4, $owner.Handle, 7, 0x8001, 'Cisco Secure Client', 4)
        $icons = [NimbusTestTray]::Icons() -join ';'
        $clicked = [NimbusTestTray]::Click([int[]]@($PID), $false)
        $other = [NimbusTestTray]::Click([int[]]@(1), $false)
        for ($i = 0; $i -lt 20; $i++) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 25 }
        @{ started = $started; add = $add; ver = $ver; icons = $icons; clicked = $clicked; other = $other; got = ($owner.Got -join ','); pid = $PID }
    } -ArgumentList $code, $probe
    $r = Receive-Job $job -Wait -AutoRemoveJob
    $r.started -and $r.add -eq 1 -and $r.ver -eq 1 -and $r.icons -eq "process $($r.pid) icon 7 v4 'Cisco Secure Client'" -and $r.clicked -eq 1 -and $r.other -eq 0 -and $r.got -eq '201/7,202/7,400/7'
}
Check 'First sign-in: the watchdog notes when the screen stops responding and when it responds again, with what it was doing' {
    $code = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1')), "(?s)\`$script:cxWindowsCode = @'\r?\n(.*?)\r?\n'@").Groups[1].Value
    $notes = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-watch-{0}.log' -f [guid]::NewGuid().ToString('N').Substring(0, 8))
    $job = Start-Job -ScriptBlock {
        param($code, $notes)
        Add-Type -TypeDefinition $code
        Add-Type -AssemblyName System.Windows.Forms
        $f = New-Object Windows.Forms.Form; $f.Text = 'watch test'; $f.ShowInTaskbar = $false; $f.Opacity = 0; $f.Show()
        [NimbusConnectWatch]::Activity = 'testing a freeze'
        [NimbusConnectWatch]::Start($f.Handle, $notes)
        for ($i = 0; $i -lt 10; $i++) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 }
        Start-Sleep -Seconds 8   # the window handles nothing: Windows counts it as hung after 5 s
        for ($i = 0; $i -lt 40; $i++) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 }
        $f.Close()
    } -ArgumentList $code, $notes
    [void](Wait-Job $job -Timeout 60); Remove-Job $job -Force
    $text = @(Get-Content $notes -ErrorAction SilentlyContinue); Remove-Item $notes -Force -ErrorAction SilentlyContinue
    @($text | Where-Object { $_ -match '! The connect screen stopped responding \(doing: testing a freeze\)' }).Count -eq 1 -and
        @($text | Where-Object { $_ -match '! The connect screen responds again after \d+ s' }).Count -eq 1
}
Check 'First sign-in: what happens on the connect screen reaches first boot''s log and the job timeline (lines marked !)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $c = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1'))
    $fb -match "splash\.json\.connectlog" -and $fb -match "StartsWith\('! '\)\) \{ Send-FirstBootEvent" -and $c -match 'Add-Content -LiteralPath "\$StateFile\.connectlog"' -and
        $c -match "Write-ConnectNote ""! Cisco Secure Client closed right away" -and $c -match "Write-ConnectNote ""! Cisco Secure Client window open after" -and $c -match "Write-ConnectNote ""! Cisco Secure Client hid its window again"
}
Check 'First sign-in: the connect screen never writes the password anywhere (only { n, user } crosses to first boot)' {
    $c = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusConnect.ps1'))
    $c -match "@\{ n = \`$cx\.n; user = \`$Account \}" -and $c -notmatch '\.Password\b(?!\.Dispose)' -and $c -notmatch 'ConvertFrom-SecureString|SecureStringToBSTR|SecureStringToGlobalAlloc|SecureStringToCoTaskMem|GetNetworkCredential'
}
Check 'Hybrid join at first boot: the join file waits on the disk (not in the unattend), joins after the local admin and restarts, the package after that (never run here)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $odj = [regex]::Match($src, '(?s)function Invoke-StepOfflineDomainJoin.*?\n}').Value
    $none = Invoke-NimbusPendingJoin @{} -Root (Join-Path ([IO.Path]::GetTempPath()) ('no-odj-' + [guid]::NewGuid().ToString('N')))
    $none -eq $false -and $odj -match "Get-NimbusParam \`$Step 'joinAt' 'first-boot'\) -eq 'setup'" -and $odj -match "'odj\.pending'" -and
        $odj.IndexOf('$Context.OfflineJoin = $blob') -lt $odj.IndexOf("'odj.pending'") -and
        $src -match "djoin\.exe'\) /requestODJ /loadfile \`$tmp /windowspath \`$env:SystemRoot /localos" -and $src -match "'UTF-16 with an ending null' = \[Text\.Encoding\]::Unicode" -and
        $eng -match "\`$step\.type -eq 'local-admin' -and \(Test-Path \(Join-Path \`$env:ProgramData 'Nimbus\\odj\.pending'\)\)" -and $eng -match 'result\.RestartAfter = \$true' -and
        $eng -match 'if \(\$Context\.FirstBoot -and -not \$joinWaits\) \{\s*try \{ \$enrolled = Invoke-NimbusPendingEnrollment'
}
Check 'First boot restarts carry on before any sign-in (Windows setup hook), so the domain sign-in notice never shows before Ready; the hook always goes at the end' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $restart = $fb.IndexOf('Set-FirstBootPreLogon' + "`r`n" + '        Restart-Computer -Force'); if ($restart -lt 0) { $restart = $fb.IndexOf("Set-FirstBootPreLogon`n        Restart-Computer -Force") }
    $fb -match "ValidateSet\('Setup', 'Run', 'PreLogon'\)" -and $fb -match "-Name CmdLine -Value \`$cmd" -and $fb -match "-Name SetupType -Value 2" -and
        $restart -gt 0 -and $fb -match 'trap \{ if \(\$Mode -eq ''PreLogon''\) \{ Clear-FirstBootPreLogon' -and
        $fb -match "Remove-Item \(Join-Path \`$root 'restart-needed\.txt'\) -Force -ErrorAction SilentlyContinue\s+Clear-FirstBootPreLogon" -and
        $fb -match "Remove-Item \(Join-Path \`$root 'first-sign-in\.json'\) -Force -ErrorAction SilentlyContinue\s+Clear-FirstBootPreLogon" -and
        $fb -match "-and \`$Mode -ne 'PreLogon'\) \{ \`$restartWhy = 'the setup session was not found' \}"
}
Check 'First boot before sign-in arms the setup hook again as soon as it starts (Windows clears it), so a restart nobody planned brings it back (IMG0001159: Windows'' servicing restart 11 s into the run left the device on a stale splash)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $done = $fb.IndexOf('if ($job.firstbootDone) { Clear-FirstBootPreLogon; return }')
    $rearm = $fb.IndexOf('Set-FirstBootPreLogon -Rearm')
    $work = $fb.IndexOf('Write-FirstBootLog "First boot running, job')
    $fn = [regex]::Match($fb, '(?s)function Set-FirstBootPreLogon.*?\n}').Value
    $done -gt 0 -and $rearm -gt $done -and $rearm -lt $work -and $fb.IndexOf('Read-SplashState', $done) -gt $rearm -and
        $fn -match '\[switch\] \$Rearm' -and $fn -match '-Name SetupType -Value 2' -and
        $fb -match 'trap \{ if \(\$Mode -eq ''PreLogon''\) \{ Clear-FirstBootPreLogon'
}
Check 'State files survive a power cut: the newest whole copy is read (a file left as zeros falls back to the last good one, a newer copy that did not take its place yet wins); none readable gives nothing' {
    $d = Join-Path $env:TEMP ('nimbus-durable-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $f = Join-Path $d 'job.json'
        Save-NimbusJsonDurable $f '{"seq": 1, "doneSteps": ["s13"]}'
        Save-NimbusJsonDurable $f '{"seq": 2, "doneSteps": ["s13", "s14"]}'
        $two = Read-NimbusJsonDurable $f
        $bakIsOne = ([IO.File]::ReadAllText("$f.bak") | ConvertFrom-Json).seq -eq 1
        [IO.File]::WriteAllBytes($f, (New-Object byte[] 64))          # what a power cut left (IMG0001160)
        $fallback = Read-NimbusJsonDurable $f
        [IO.File]::WriteAllText("$f.new", '{"seq": 3}')
        $newer = Read-NimbusJsonDurable $f
        [IO.File]::WriteAllBytes("$f.new", (New-Object byte[] 8)); [IO.File]::WriteAllBytes("$f.bak", (New-Object byte[] 8))
        $none = Read-NimbusJsonDurable $f
        $two.seq -eq 2 -and @($two.doneSteps).Count -eq 2 -and $bakIsOne -and $fallback.seq -eq 1 -and $newer.seq -eq 3 -and $null -eq $none -and
            $null -eq (Read-NimbusJsonDurable (Join-Path $d 'missing.json'))
    } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'State files survive a power cut: the outbox is written the same way and read back whole; emptied, all its copies go' {
    $d = Join-Path $env:TEMP ('nimbus-outbox-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $f = Join-Path $d 'outbox.json'
        $o = New-Object System.Collections.Generic.List[object]; $o.Add(@{ seq = 7; status = 'info' }); $o.Add(@{ seq = 8; status = 'progress' })
        Save-NimbusOutbox $f $o; Save-NimbusOutbox $f $o
        $back = Read-NimbusOutbox $f
        Save-NimbusOutbox $f (New-Object System.Collections.Generic.List[object])
        $back.Count -eq 2 -and $back[1].seq -eq 8 -and -not (Test-Path $f) -and -not (Test-Path "$f.bak") -and -not (Test-Path "$f.new")
    } finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'State files survive a power cut: first boot and the ready watch write and read job.json that way, and remove every copy of it (it holds the job token)' {
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $save = [regex]::Match($fb, '(?s)function global:Save-Job.*?\n}').Value
    $send = [regex]::Match($rw, '(?s)function Send-WatchEvent.*?\n}').Value
    $save -match [regex]::Escape('Save-NimbusJsonDurable $jobFile') -and $save -notmatch 'Set-Content' -and
        $fb -match [regex]::Escape('$job = Read-NimbusJsonDurable $jobFile') -and $fb -notmatch [regex]::Escape('Get-Content $jobFile') -and
        $send -match [regex]::Escape('Save-NimbusJsonDurable $jobFile') -and $send -notmatch 'Set-Content' -and
        $rw.IndexOf("Import-Module (Join-Path `$PSScriptRoot 'NimbusSteps.psm1')") -lt $rw.IndexOf('$script:Job = Read-NimbusJsonDurable $jobFile') -and
        $fb -match [regex]::Escape('Remove-Item $jobFile, "$jobFile.new", "$jobFile.bak"') -and $rw -match [regex]::Escape('Remove-Item $jobFile, "$jobFile.new", "$jobFile.bak"')
}
Check 'Local admin: the domain''s password rules refusing the password stop the step at once with Windows'' reason (no silent retries)' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')); $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $src -match "GetType\(\)\.Name -ne 'InvalidPasswordException'" -and $src -match 'password rules refuse the \$account password from ServiceNow Settings' -and $eng -match "The \(domain's\|device's\) password rules"
}
Check 'Hybrid with the enrollment package: the ready check wants the Intune enrollment and first check-in, not the Entra join, and records dsregcmd' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $g = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $g -match '\$hybrid = \[bool\]\(\$odjStep -and \(Test-NimbusCondition \$odjStep\.when' -and $g -match 'if \(-not \$hybrid\) \{ \$checks\.joined = \[bool\]\$join\.entra \}' -and
        $g -match '\$checks\.intune = \[bool\]\$join\.intune' -and $g -match 'if \(\(\$join\.entra -or \$hybrid\) -and \$join\.intune\)' -and $g -match 'azureAdJoined = \[bool\]\$join\.entra; domainJoined'
}
Check 'Hybrid: a Windows that is not in a domain is not counted as joined' {
    $s = Get-NimbusDomainState
    if ((Get-CimInstance Win32_ComputerSystem).PartOfDomain) { return $true }
    -not $s.ok -and $s.why -eq 'Windows is not joined to a domain'
}
#endregion

#region Bootstrap and engine share one PowerShell session
function Get-DefinedFunctions([string] $Path) {
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($Path, [ref]$null, [ref]$null)
    @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $true) |
        ForEach-Object { $_.Name -replace '^global:', '' } | Sort-Object -Unique)
}
function Get-NameClashes([string] $Bootstrap) {
    # The engine runs inside the bootstrap's session and imports its module there: a function both
    # define is silently replaced by the engine's (an outbox sender did exactly that, 2026-10-02).
    $boot = Get-DefinedFunctions $Bootstrap
    $engine = @('engine\NimbusSteps.psm1', 'engine\Invoke-NimbusEngine.ps1') | ForEach-Object { Get-DefinedFunctions (Join-Path $repo $_) }
    @($boot | Where-Object { $_ -in $engine })
}
$bootPath = Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'
Check 'Bootstrap and engine define no function with the same name' { $c = Get-NameClashes $bootPath; if ($c.Count) { throw ($c -join ', ') }; $true }
$clash = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-clash-{0}.ps1' -f [guid]::NewGuid().ToString('N'))
Set-Content $clash -Value ((Get-Content $bootPath -Raw) + "`r`nfunction global:Send-NimbusOutbox { }`r`n") -Encoding UTF8
Check 'Name clash check catches a bootstrap function the engine also defines' { (Get-NameClashes $clash) -contains 'Send-NimbusOutbox' }
Remove-Item $clash -Force -ErrorAction SilentlyContinue
#endregion

#region Checks before the wipe
function S([string] $Id, [string] $Type) { [pscustomobject]@{ id = $Id; type = $Type } }
Check 'Preflight goes in front of the wipe: one step before it (the shape that broke in the VM)' {
    $r = @(Add-NimbusPreflightStep @((S 's1' 'facts'), (S 's2' 'partition'), (S 's3' 'windows-apply')))
    ($r.id -join ',') -eq 's1,preflight,s2,s3'
}
Check 'Preflight goes in front of the wipe: partition first, or later' {
    (@(Add-NimbusPreflightStep @((S 's1' 'partition'), (S 's2' 'windows-apply'))).id -join ',') -eq 'preflight,s1,s2' -and
    (@(Add-NimbusPreflightStep @((S 'a' 'facts'), (S 'b' 'wait'), (S 'c' 'bios-settings'), (S 'd' 'partition'))).id -join ',') -eq 'a,b,c,preflight,d'
}
Check 'Preflight: none added without a wipe, or when the sequence has its own' {
    (@(Add-NimbusPreflightStep @((S 's1' 'facts'), (S 's2' 'wait'))).id -join ',') -eq 's1,s2' -and
    (@(Add-NimbusPreflightStep @((S 'p' 'preflight'), (S 's1' 'partition'))).id -join ',') -eq 'p,s1' -and
    (@(Add-NimbusPreflightStep @((S 'f' 'facts'), (S 'u' 'user-capture'), (S 'p' 'partition'))).id -join ',') -eq 'f,preflight,u,p' -and
    (@(Add-NimbusPreflightStep @((S 'f' 'facts'), (S 'e' 'secure-erase'), (S 'o' 'power-off'))).id -join ',') -eq 'f,preflight,e,o'
}
$goodPlan = [pscustomobject]@{ steps = @([pscustomobject]@{ type = 'partition' }, [pscustomobject]@{ type = 'windows-apply' })
    windows = [pscustomobject]@{ url = 'http://dl.delivery.mp.microsoft.com/a.esd'; sha256 = 'ab' }; driverPack = [pscustomobject]@{ url = 'https://x/p.exe'; sha256 = 'cd' }
    device = [pscustomobject]@{ name = 'LAB-L123' } }
$goodVars = @{ OSDTimeZone = 'Eastern Standard Time'; OSDUILanguage = 'en-US'; OSDInputLocale = '0409:00000409' }
function With($o, [scriptblock] $Change) { $c = $o | ConvertTo-Json -Depth 6 | ConvertFrom-Json; & $Change $c; $c }
Check 'Preflight: a good plan on UEFI passes' { @(Test-NimbusPreflight $goodPlan $goodVars 'UEFI').Count -eq 0 }
Check 'Preflight: legacy BIOS mode stops before the wipe' { @(Test-NimbusPreflight $goodPlan $goodVars 'BIOS') -match 'legacy BIOS' }
Check 'Preflight: no hash for Windows stops it' { @(Test-NimbusPreflight (With $goodPlan { param($p) $p.windows.sha256 = $null }) $goodVars 'UEFI') -match 'no hash for the Windows' }
Check 'Preflight: no Windows download stops it' { @(Test-NimbusPreflight (With $goodPlan { param($p) $p.windows = $null }) $goodVars 'UEFI') -match 'no Windows download' }
Check 'Preflight: a driver pack without a hash stops it' { @(Test-NimbusPreflight (With $goodPlan { param($p) $p.driverPack.sha256 = $null }) $goodVars 'UEFI') -match 'driver pack' }
Check 'Preflight: a bad device name stops it' { @(Test-NimbusPreflight (With $goodPlan { param($p) $p.device.name = 'BAD NAME!' }) $goodVars 'UEFI') -match 'device name' }
Check 'Preflight: an unknown time zone stops it' { $v = $goodVars.Clone(); $v.OSDTimeZone = 'Eastern Time'; @(Test-NimbusPreflight $goodPlan $v 'UEFI') -match 'time zone' }
Check 'Preflight: a bad language or keyboard stops it' {
    $v = $goodVars.Clone(); $v.OSDUILanguage = 'English'; $v.OSDInputLocale = '409'
    $p = @(Test-NimbusPreflight $goodPlan $v 'UEFI'); ($p -match 'language').Count -and ($p -match 'keyboard').Count
}
$hw = $goodVars.Clone(); $hw.MemoryGB = 16; $hw.TpmPresent = $true; $hw.TpmVersion = '2.0'
Check 'Preflight: Windows 11 hardware (16 GB, TPM 2.0) passes' { @(Test-NimbusPreflight $goodPlan $hw 'UEFI').Count -eq 0 }
Check 'Preflight: under 4 GB, no TPM, or TPM 1.2 stops it' {
    $a = $hw.Clone(); $a.MemoryGB = 2; $b = $hw.Clone(); $b.TpmPresent = $false; $c = $hw.Clone(); $c.TpmVersion = '1.2'
    (@(Test-NimbusPreflight $goodPlan $a 'UEFI') -match '4 GB').Count -and (@(Test-NimbusPreflight $goodPlan $b 'UEFI') -match 'No TPM').Count -and
        (@(Test-NimbusPreflight $goodPlan $c 'UEFI') -match 'TPM 2.0').Count
}
Check 'Preflight: NimbusRequireWindows11Hardware=false lets older hardware through' {
    $d = $hw.Clone(); $d.MemoryGB = 2; $d.TpmVersion = '1.2'; $d.NimbusRequireWindows11Hardware = 'false'
    @(Test-NimbusPreflight $goodPlan $d 'UEFI').Count -eq 0
}
Check 'Preflight: a failing disk stops it; a healthy one passes' {
    $bad = [pscustomobject]@{ FriendlyName = 'SSD 512'; HealthStatus = 'Warning' }; $good = [pscustomobject]@{ FriendlyName = 'SSD 512'; HealthStatus = 'Healthy' }
    (@(Test-NimbusPreflight $goodPlan $goodVars 'UEFI' $bad) -match 'replace it').Count -and @(Test-NimbusPreflight $goodPlan $goodVars 'UEFI' $good).Count -eq 0
}
Check 'Preflight: Secure Boot off stops it only when the sequence requires it' {
    $off = $goodVars.Clone(); $off.SecureBoot = $false
    $req = $off.Clone(); $req.NimbusRequireSecureBoot = 'true'
    @(Test-NimbusPreflight $goodPlan $off 'UEFI').Count -eq 0 -and (@(Test-NimbusPreflight $goodPlan $req 'UEFI') -match 'Secure Boot').Count
}
Check 'Preflight: a sequence without a Windows step needs no Windows download' {
    @(Test-NimbusPreflight (With $goodPlan { param($p) $p.steps = @([pscustomobject]@{ type = 'partition' }); $p.windows = $null }) $goodVars 'UEFI').Count -eq 0
}
Check 'Preflight: a wipe-only sequence runs on hardware Windows 11 would refuse' {
    $old = $hw.Clone(); $old.MemoryGB = 2; $old.TpmPresent = $false
    $wipe = With $goodPlan { param($p) $p.steps = @([pscustomobject]@{ type = 'secure-erase' }, [pscustomobject]@{ type = 'power-off' }); $p.windows = $null }
    @(Test-NimbusPreflight $wipe $old 'UEFI').Count -eq 0 -and (@(Test-NimbusPreflight $goodPlan $old 'UEFI') -match 'No TPM').Count
}
#endregion

#region WinPE drivers: only what a device without a driver needs
$bootAst = [System.Management.Automation.Language.Parser]::ParseFile($bootPath, [ref]$null, [ref]$null)
$junkDef = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Test-NimbusJunkSerial' }, $true) | Select-Object -First 1
. ([scriptblock]::Create($junkDef.Extent.Text))
Check 'Serials: placeholders are junk (replaced boards, white-box PCs)' {
    $bad = @('To be filled by O.E.M.', 'Default string', 'System Serial Number', 'Not Specified', 'None', '0', '00000000', 'XXXXXXXX', '0123456789', 'N/A', '', '   ')
    $missed = @($bad | Where-Object { -not (Test-NimbusJunkSerial $_) }); if ($missed.Count) { throw "not caught: $($missed -join ' | ')" }; $true
}
Check 'Serials: real ones are not junk (Lenovo, Dell, HP, the lab)' {
    $good = @('PF4XK2ZL', 'MJ0ABCDE', '5CD1234XYZ', 'NIMTEST0001', 'R90ZK3L1', 'GH7Q2K3')
    $wrong = @($good | Where-Object { Test-NimbusJunkSerial $_ }); if ($wrong.Count) { throw "flagged: $($wrong -join ' | ')" }; $true
}
$selectDef = $bootAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Select-NimbusDriverInfs' }, $true) | Select-Object -First 1
. ([scriptblock]::Create($selectDef.Extent.Text))
$drv = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-drv-{0}' -f [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $drv | Out-Null
Set-Content "$drv\e1d.inf" -Value "[Intel.NTamd64.10.0]`r`n%E15FBNC.DeviceDesc% = E15FB.10.0.1, PCI\VEN_8086&DEV_15FB&SUBSYS_00008086" -Encoding ASCII
Set-Content "$drv\iaStorVD.inf" -Value "[INTEL_HDC.NTamd64]`r`n%PCI\VEN_8086&DEV_9A0B.DeviceDesc% = iaStorVD_Inst, PCI\VEN_8086&DEV_9A0B" -Encoding ASCII
Set-Content "$drv\rtux.inf" -Value "[Realtek.NTamd64]`r`n%RTL8153.DeviceDesc% = RTL8153.ndi, USB\VID_0BDA&PID_8153" -Encoding ASCII
# A generic driver that claims a whole class (any USB 3 controller): never loaded for a class ID alone.
Set-Content "$drv\generic-xhci.inf" -Value "[Generic.NTamd64]`r`n%XHCI.DeviceDesc% = Generic_Install, PCI\CC_0C0330" -Encoding ASCII
$all = @(Get-ChildItem $drv -Filter *.inf | ForEach-Object { $_.FullName })
Check 'WinPE drivers: an Intel I219 without a driver loads e1d.inf only' {
    $r = @(Select-NimbusDriverInfs @('PCI\VEN_8086&DEV_15FB&SUBSYS_0A1E1028&REV_20', 'PCI\VEN_8086&DEV_15FB&CC_020000', 'PCI\VEN_8086&DEV_15FB') $all)
    $r.Count -eq 1 -and $r[0] -like '*e1d.inf'
}
Check 'WinPE drivers: an Intel VMD controller loads iaStorVD.inf' { @(Select-NimbusDriverInfs @('PCI\VEN_8086&DEV_9A0B') $all) -like '*iaStorVD.inf' }
Check 'WinPE drivers: bare class IDs match nothing (no loading every driver)' { @(Select-NimbusDriverInfs @('PCI\CC_0C0330', 'PCI\CC_0200', 'PCI\VEN_8086&CC_020000') $all).Count -eq 0 }
Check 'WinPE drivers: a device no pack knows loads nothing' { @(Select-NimbusDriverInfs @('PCI\VEN_80EE&DEV_CAFE') $all).Count -eq 0 }
Remove-Item $drv -Recurse -Force -ErrorAction SilentlyContinue
#endregion

#region Event outbox (ServiceNow down mid-job)
function New-FakePost([int] $FailFirst, [int] $Status) {
    # A post that fails its first $FailFirst calls (with $Status, or a connection error), then works.
    $state = @{ calls = 0; quick = @(); posted = @() }
    $post = {
        param($ev, $quick)
        $state.calls++; $state.quick += [bool]$quick
        if ($state.calls -le $FailFirst) { $ex = New-Object System.Exception('down'); $ex.Data['Status'] = $(if ($Status) { $Status } else { $null }); throw $ex }
        $state.posted += [int]$ev.seq
    }.GetNewClosure()
    return @{ State = $state; Post = $post }
}
$box = New-Object System.Collections.Generic.List[object]
$f = New-FakePost 2 503
$box.Add(@{ seq = 1 })
Check 'Outbox: a failed event is kept; one quick try, never the retry ladder' { (Send-NimbusOutbox $box $f.Post) -eq 0 -and $box.Count -eq 1 -and $f.State.quick[0] -eq $true }
$box.Add(@{ seq = 2 })
Check 'Outbox: while events wait, one quick try and nothing sent' { (Send-NimbusOutbox $box $f.Post) -eq 0 -and $box.Count -eq 2 -and $f.State.quick[1] -eq $true -and $f.State.calls -eq 2 }
$box.Add(@{ seq = 3 })
Check 'Outbox: back up, everything goes out oldest first' { (Send-NimbusOutbox $box $f.Post) -eq 3 -and $box.Count -eq 0 -and (($f.State.posted -join ',') -eq '1,2,3') }
$g = New-FakePost 1 404
$box.Add(@{ seq = 7 }); $box.Add(@{ seq = 8 })
Check 'Outbox: an event the service refuses (4xx) is dropped, the rest go' { (Send-NimbusOutbox $box $g.Post) -eq 1 -and $box.Count -eq 0 -and (($g.State.posted -join ',') -eq '8') }
$t = New-FakePost 99 429
$box.Add(@{ seq = 6 })
Check 'Outbox: a throttled event (429) is kept, not dropped' { (Send-NimbusOutbox $box $t.Post) -eq 0 -and $box.Count -eq 1 }
$box.Clear()
$h = New-FakePost 99 $null
$box.Add(@{ seq = 9 })
Check 'Outbox: no answer at all (connection error) keeps the event' { (Send-NimbusOutbox $box $h.Post) -eq 0 -and $box.Count -eq 1 }
$ob = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-outbox-{0}.json' -f [guid]::NewGuid().ToString('N'))
$box.Add([ordered]@{ seq = 10; phase = 'engine'; data = @{ a = 1 } })
Save-NimbusOutbox $ob $box
$back = Read-NimbusOutbox $ob
Check 'Outbox: survives a restart (file round trip keeps order and content)' { $back.Count -eq 2 -and [int]$back[0].seq -eq 9 -and [int]$back[1].seq -eq 10 -and $back[1].data.a -eq 1 }
$one = New-Object System.Collections.Generic.List[object]; $one.Add(@{ seq = 11 })
Save-NimbusOutbox $ob $one
Check 'Outbox: a single waiting event reads back as one event' { $r1 = Read-NimbusOutbox $ob; $r1.Count -eq 1 -and [int]$r1[0].seq -eq 11 }
Save-NimbusOutbox $ob (New-Object System.Collections.Generic.List[object])
Check 'Outbox: an empty outbox leaves no file' { -not (Test-Path $ob) -and (Read-NimbusOutbox $ob).Count -eq 0 }
#endregion

#region Job secrets: once per job, again per retry, kept in memory for the run
function New-FakeSecretApi([int[]] $GoneFor) {
    # A ServiceNow that has already released the secret for the retry numbers in $GoneFor (410), and answers the rest.
    $calls = New-Object System.Collections.Generic.List[string]
    $api = {
        param($method, $path, $body)
        $calls.Add($path)
        $retry = $(if ($path -match '\?retry=(\d)') { [int]$Matches[1] } else { 0 })
        if ($GoneFor -contains $retry) { $ex = New-Object System.Exception("API GET $path failed: 410 Gone"); $ex.Data['Status'] = 410; throw $ex }
        [pscustomobject]@{ name = 'localadmin'; value = "value-$retry"; fingerprint = 'abc' }
    }.GetNewClosure()
    return @{ Calls = $calls; Api = $api }
}
$fake = New-FakeSecretApi @()
$ctx = @{ Api = $fake.Api }
$a1 = Get-NimbusJobSecret $ctx 'localadmin'; $a2 = Get-NimbusJobSecret $ctx 'localadmin'
Check 'Secrets: fetched once, then kept in memory for the rest of the run' { $a1.value -eq 'value-0' -and $a2.value -eq 'value-0' -and $fake.Calls.Count -eq 1 -and $fake.Calls[0] -eq 'secret/localadmin' }
$fake = New-FakeSecretApi @(0)
$ctx = @{ Api = $fake.Api }
Check 'Secrets: released before (410) asks again as retry 1' { (Get-NimbusJobSecret $ctx 'localadmin').value -eq 'value-1' -and ($fake.Calls -join ',') -eq 'secret/localadmin,secret/localadmin?retry=1' }
$fake = New-FakeSecretApi @(0, 1)
$ctx = @{ Api = $fake.Api }
Check 'Secrets: retry 1 used too asks as retry 2' { (Get-NimbusJobSecret $ctx 'localadmin').value -eq 'value-2' -and $fake.Calls.Count -eq 3 }
$fake = New-FakeSecretApi @(0, 1, 2)
$ctx = @{ Api = $fake.Api }
Check 'Secrets: every retry used, nothing earlier: a plain error naming the secret' { Throws { Get-NimbusJobSecret $ctx 'localadmin' } '*already sent the secret localadmin*both retries*' }
$ctx = @{ Api = $fake.Api; SecretEarlier = @{ localadmin = [pscustomobject]@{ value = 'earlier' } } }
Check 'Secrets: every retry used: the value sent earlier in this run is the last resort' { (Get-NimbusJobSecret $ctx 'localadmin').value -eq 'earlier' }
$fake = New-FakeSecretApi @()
$ctx = @{ Api = { param($m, $p, $b) $ex = New-Object System.Exception('API GET failed: 404 Not Found'); $ex.Data['Status'] = 404; throw $ex } }
Check 'Secrets: any other refusal (404) is not retried' { Throws { Get-NimbusJobSecret $ctx 'nope' } '*404*' }
Check 'Secrets: the fingerprint is ServiceNow''s (first 12 hex of SHA-256 over UTF-8 "job:value")' { (Get-NimbusSecretFingerprint 'IMG0001077' ('P' + [char]0xE4 + 'ssw0rd!')) -eq '555b02075e01' }
Check 'Secrets: the fingerprint changes with the job number' { (Get-NimbusSecretFingerprint 'IMG0001078' ('P' + [char]0xE4 + 'ssw0rd!')) -ne '555b02075e01' }
Check 'Local admin: "logon type not granted" (1385) means Windows accepted the password' { Test-NimbusLogonTypeDenied (New-Object ComponentModel.Win32Exception 1385) }
Check 'Local admin: 1385 wrapped as PowerShell reports it (IMG0001082) still counts' { Test-NimbusLogonTypeDenied (New-Object Exception('Exception calling "ValidateCredentials" with "2" argument(s)', (New-Object ComponentModel.Win32Exception 1385))) }
Check 'Local admin: a wrong password (1326) or another error is not taken as accepted' { -not (Test-NimbusLogonTypeDenied (New-Object ComponentModel.Win32Exception 1326)) -and -not (Test-NimbusLogonTypeDenied (New-Object Exception 'The RPC server is unavailable')) }
Check 'Local admin: no record, nothing to compare' { $null -eq (Get-NimbusLocalAdminChange (Join-Path ([IO.Path]::GetTempPath()) ('none-{0}.json' -f [guid]::NewGuid().ToString('N')))) }
$step = Get-Content (Join-Path $repo 'engine\NimbusSteps.psm1') -Raw
Check 'Secrets: no step asks ServiceNow for a secret directly (all through Get-NimbusJobSecret)' { -not ($step -match "Api 'GET' `"secret/\`$name`"") }
$script:reachCalls = 0
$sw = [Diagnostics.Stopwatch]::StartNew()
$how = Wait-NimbusRetry -Seconds 20 -ApiBase 'https://x.example' -PollSeconds 1 -Reachable { param($b) $script:reachCalls++; $script:reachCalls -ge 3 }
Check 'Retry: network down at the failure, back 2 s later: tries again then, not after the full pause' { $how -eq 'network' -and $sw.Elapsed.TotalSeconds -lt 5 }
$sw = [Diagnostics.Stopwatch]::StartNew()
$how = Wait-NimbusRetry -Seconds 2 -ApiBase 'https://x.example' -PollSeconds 1 -Reachable { param($b) $true }
Check 'Retry: network fine at the failure: the full pause (the step failed for another reason)' { $how -eq 'waited' -and $sw.Elapsed.TotalSeconds -ge 1.9 }
Check 'Retry: an unreachable address is not reachable' { -not (Test-NimbusServiceReachable 'https://127.0.0.1:1' 1000) }
$odt = '<Configuration><Add OfficeClientEdition="64" Channel="MonthlyEnterprise"><Product ID="O365ProPlusRetail"><Language ID="en-us" /></Product></Add><Display Level="Full" AcceptEULA="FALSE" /></Configuration>'
$oc = ConvertTo-NimbusOfficeConfig -Xml $odt -LogPath 'C:\ProgramData\Nimbus\Office\Logs'
Check 'Office: the configuration runs silently with the licence accepted, its log in the Nimbus folder' { $x = [xml]$oc.Xml; $x.Configuration.Display.Level -eq 'None' -and $x.Configuration.Display.AcceptEULA -eq 'TRUE' -and $x.Configuration.Logging.Path -eq 'C:\ProgramData\Nimbus\Office\Logs' }
Check 'Office: products, channel and bitness read from the configuration' { ($oc.Products -join ',') -eq 'O365ProPlusRetail' -and $oc.Channel -eq 'MonthlyEnterprise' -and $oc.Bitness -eq '64' }
Check 'Office: a network share source is refused (devices never use SMB)' { Throws { ConvertTo-NimbusOfficeConfig -Xml ($odt -replace '<Add ', '<Add SourcePath="\\fileserver01\office" ') } '*HTTPS only*' }
Check 'Office: a configuration that adds nothing is refused' { Throws { ConvertTo-NimbusOfficeConfig -Xml '<Configuration><Display Level="None" /></Configuration>' } '*adds no product*' }
Check 'Office: not an Office configuration is refused' { (Throws { ConvertTo-NimbusOfficeConfig -Xml '<html></html>' } '*Configuration*') -and (Throws { ConvertTo-NimbusOfficeConfig -Xml 'not xml' } '*not valid XML*') }
Check 'Office: setup.exe must be signed by Microsoft (curl.exe is; this unsigned script is not)' { (Test-NimbusMicrosoftSigned (Join-Path $repo 'engine\curl.bin')) -and -not (Test-NimbusMicrosoftSigned $PSCommandPath) }
Check 'Office: no install started, nothing for the ready check to wait for' { $null -eq (Wait-NimbusOffice -Dir (Join-Path ([IO.Path]::GetTempPath()) ('no-office-{0}' -f [guid]::NewGuid().ToString('N')))) }
Check 'Office: the step type is known to the engine' { [bool](Get-NimbusStepHandler 'office-install') }
Check 'Downloads: every Save-NimbusFile call in the engine passes a hash (it refuses one without; the Office step''s setup.exe had none, IMG lab run 2026-10-26)' {
    $calls = foreach ($f in Get-ChildItem (Join-Path $repo 'engine') -Include *.ps1, *.psm1 -Recurse) {
        $ast = [Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$null, [ref]$null)
        $ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Save-NimbusFile' }, $true)
    }
    $bare = @($calls | Where-Object { -not @($_.CommandElements | Where-Object { $_ -is [Management.Automation.Language.CommandParameterAst] -and $_.ParameterName -in 'Sha256', 'Sha1' }).Count })
    @($calls).Count -gt 3 -and $bare.Count -eq 0
}
Check 'Waits: the ready check tells ServiceNow it is still waiting, at most every 5 minutes, with what and how long (IMG0001142 went lost contact after 30 quiet minutes on Office)' {
    $sent = New-Object System.Collections.Generic.List[string]
    $ctx = @{ StepProgress = { param([double] $Fraction, [double] $CreepTo = -1, [string] $Detail) $sent.Add("$Fraction|$Detail") }.GetNewClosure(); Log = { param($m, $l) } }
    $since = (Get-Date).AddMinutes(-12.5)
    Send-NimbusWaitBeat $ctx 'Waiting for Microsoft 365 Apps to finish installing' $since
    Send-NimbusWaitBeat $ctx 'Waiting for Microsoft 365 Apps to finish installing' $since
    $ctx.LastWaitBeat = (Get-Date).AddMinutes(-6)
    Send-NimbusWaitBeat $ctx 'Waiting for the first Intune check-in' (Get-Date).AddSeconds(-70)
    $sent.Count -eq 2 -and $sent[0] -eq '0|Waiting for Microsoft 365 Apps to finish installing, 12 minutes so far' -and $sent[1] -eq '0|Waiting for the first Intune check-in, 1 minute so far'
}
Check 'Waits: every loop that sleeps in the ready check, the Office wait and the late drivers wait also sends the heartbeat' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\NimbusSteps.psm1'), [ref]$null, [ref]$null)
    $fns = @($ast.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -in 'Invoke-StepGate', 'Wait-NimbusOffice', 'Wait-NimbusLateDrivers' }, $true))
    $loops = @($fns | ForEach-Object { $_.FindAll({ param($n) $n -is [Management.Automation.Language.LoopStatementAst] -and $n.Body.Extent.Text -match 'Start-Sleep' }, $true) })
    $quiet = @($loops | Where-Object { $_.Body.Extent.Text -notmatch 'Send-NimbusWaitBeat' })
    $fns.Count -eq 3 -and $loops.Count -ge 5 -and $quiet.Count -eq 0
}
Check 'Office: Click-to-Run''s own logs (Windows temp folder, since the install started) are copied next to the job''s logs to go up with them; older and other logs are not' {
    $base = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-officelogs-' + [guid]::NewGuid().ToString('N'))
    $tmp = New-Item -ItemType Directory -Force (Join-Path $base 'Temp'); $off = New-Item -ItemType Directory -Force (Join-Path $base 'Office\Logs'); $logs = New-Item -ItemType Directory -Force (Join-Path $base 'NimbusLogs')
    Set-Content (Join-Path $tmp "$env:COMPUTERNAME-20261026-1708.log") 'setup'; Set-Content (Join-Path $tmp 'officeclicktorun.exe_c2ruidll(2026).log') 'ui'
    Set-Content (Join-Path $tmp 'other.log') 'no'; Set-Content (Join-Path $off 'odt.log') 'odt'
    $old = Join-Path $tmp "$env:COMPUTERNAME-20261025-0900.log"; Set-Content $old 'old'; (Get-Item $old).LastWriteTime = (Get-Date).AddDays(-1)
    $names = Save-NimbusOfficeLogs -Context @{ LogFile = (Join-Path $logs 'firstboot.log') } -Since (Get-Date).AddMinutes(-5) -Dir (Split-Path $off) -TempDir $tmp
    $got = @(Get-ChildItem $logs -Name | Sort-Object)
    Remove-Item $base -Recurse -Force -ErrorAction SilentlyContinue
    ($got -join ',') -eq (@("office-$env:COMPUTERNAME-20261026-1708.log", 'office-odt.log', 'office-officeclicktorun.exe_c2ruidll_2026_.log') | Sort-Object) -join ',' -and @($names).Count -eq 3 -and
        @(Save-NimbusOfficeLogs -Context $null -Since (Get-Date)).Count -eq 0
}
Check 'Office: an install that finished before a restart keeps its answer for the ready check (result.json); none started, nothing to wait for' {
    $od = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-officeresult-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force $od | Out-Null
    '{"ok":true,"minutes":21.5,"version":"16.0.19328.20190"}' | Set-Content (Join-Path $od 'result.json') -Encoding UTF8
    $r = Wait-NimbusOffice -Dir $od
    Remove-Item $od -Recurse -Force -ErrorAction SilentlyContinue
    $r.ok -eq $true -and $r.minutes -eq 21.5 -and $r.version -eq '16.0.19328.20190'
}
Check 'Office: every first boot restart waits for an install still running, and the step refuses at once in the run before sign-in (Click-to-Run waits there: IMG0001142)' {
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $block = [regex]::Match($eng, '(?s)\nif \(\$Context\.RestartNow\) \{.*?\n\}').Value
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\NimbusSteps.psm1'), [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-StepOfficeInstall' }, $true).Extent.Text
    $guard = $fn.IndexOf("`$Context.Mode -eq 'PreLogon'"); $download = $fn.IndexOf('Save-NimbusSignedDownload')
    $block.IndexOf('Wait-NimbusOffice') -gt 0 -and $block.IndexOf('Wait-NimbusOffice') -lt $block.IndexOf("'Restarting; setup carries on after the restart'") -and
        $guard -gt 0 -and $guard -lt $download -and $fn -notmatch 'restartLater'
}
$sdKey = [guid]::NewGuid().ToString('N')
$sdDir = Join-Path ([IO.Path]::GetTempPath()) "nimbus-signed-$sdKey"
Check 'Office: setup.exe comes through a signer-checked download: HTTPS, size capped, tried again when it cannot connect; HTTP and an oversized file refused' {
    $ok = Save-NimbusSignedDownload -Uri "$MockBase/lab/media/test/1048576?sig=lab&key=$sdKey-ok" -Path "$sdDir\ok.bin" -WaitSeconds 1
    $big = Throws { Save-NimbusSignedDownload -Uri "$MockBase/lab/media/test/2097152?sig=lab&key=$sdKey-big" -Path "$sdDir\big.bin" -MaxBytes 1MB -WaitSeconds 1 } 'Refusing big.bin: 2.0 MB, more than the 1 MB expected'
    $http = Throws { Save-NimbusSignedDownload -Uri 'http://officecdn.microsoft.com/pr/wsus/setup.exe' -Path "$sdDir\http.exe" } 'Refusing a non-HTTPS download*'
    $gone = Throws { Save-NimbusSignedDownload -Uri 'https://127.0.0.1:1/setup.exe' -Path "$sdDir\gone.exe" -Attempts 2 -WaitSeconds 1 } 'Could not download gone.exe from 127.0.0.1 (2 tries)*'
    $r = $ok.Bytes -eq 1048576 -and (Test-Path "$sdDir\ok.bin") -and $big -and -not (Test-Path "$sdDir\big.bin") -and $http -and $gone -and -not (Test-Path "$sdDir\gone.exe")
    Remove-Item $sdDir -Recurse -Force -ErrorAction SilentlyContinue
    $r
}
Check 'Network driver: nothing on the stick, the adapter keeps its driver (never a change outside WinPE)' { $n = Update-NimbusNicDriver -DriverRoot (Join-Path ([IO.Path]::GetTempPath()) 'no-drivers-here') -ApiBase 'https://127.0.0.1:1'; $null -eq $n -or [string]$n.result -like 'kept*' }
$fbText = Get-Content (Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1') -Raw
Check 'Secrets: Retry from IT asks again (first boot empties what it fetched, keeps it as the last resort)' { $fbText -match "command -eq 'retry' -and \`$context.SecretAnswers" -and $fbText -match 'SecretEarlier' }
#endregion

#region Imaging time: first boot steps that overlap (Nick, 2026-11-12: "These imaging times are horrible")
$ovDir = Join-Path $env:TEMP ('nim-overlap-' + [guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Force $ovDir | Out-Null
# The engine's own functions for steps started in the background, from its source, run here with a stand-in context.
$engAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'), [ref]$null, [ref]$null)
$engFns = @($engAst.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
            $n.Name -in 'Invoke-StepTries', 'Complete-PendingSteps', 'Get-AutoRetries', 'Get-VarValue', 'Write-EngineLog', 'Update-Splash', 'Add-SplashLine', 'Set-GateItem' }, $true) |
        ForEach-Object { $_.Extent.Text }) -join "`r`n"
function New-PendingHarness {
    $h = @{ Events = New-Object System.Collections.Generic.List[object]; Lines = New-Object System.Collections.Generic.List[string]; Done = New-Object System.Collections.Generic.List[string] }
    $h.Context = @{ FirstBoot = $true; ApiBase = 'https://127.0.0.1:1'; Variables = @{ NimbusAutoRetrySeconds = '0' }; Log = { param($m, $l) }
        Event = { param($phase, $step, $status, $percent, $message, $data) $h.Events.Add(@{ step = $step; status = $status; message = $message; data = $data; at = Get-Date }) }.GetNewClosure()
        SplashLine = { param($t) $h.Lines.Add($t) }.GetNewClosure()
        OnStepDone = { param($id) $h.Done.Add([string]$id) }.GetNewClosure() }
    return $h
}
function Start-TestScript([string] $Body, [int[]] $Codes = @(0)) {
    # A real script process, started as Invoke-StepRunScript starts one (Start-NimbusScriptRun).
    $psi = New-Object Diagnostics.ProcessStartInfo "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $psi.Arguments = '-NoProfile -NonInteractive -Command "' + $Body + '"'
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    return Start-NimbusScriptRun $psi 'Enable-CompanyBitLocker.ps1' 2 $Codes
}
function global:Invoke-TestBitLockerStep($Step, $Context) {
    # The step run again in the foreground (its try after a failed background run): exit 0, and what it saw.
    $Context.SeenForeground = $Context.Foreground; $Context.SeenAttempt = $Context.Attempt
    return (Complete-NimbusScriptRun (Start-TestScript 'exit 0') $Context)
}
function Invoke-PendingHarness($h, $Items, [scriptblock] $Between) {
    $Context = $h.Context; $vars = $h.Context.Variables; $eventPhase = 'firstboot'
    $pending = New-Object System.Collections.Generic.List[object]; foreach ($p in $Items) { $pending.Add($p) }
    . ([scriptblock]::Create($engFns))
    if ($Between) { & $Between }
    return (Complete-PendingSteps)
}
$blFriendly = @{ title = 'Running a setup script'; done = 'Ran the setup script' }
Check 'Background script: the BitLocker script starts in the background at first boot (by its name); params.background decides; NimbusBitLockerWait=true, the engine''s own retry and the boot image keep it in place' {
    $fb = @{ FirstBoot = $true; Variables = @{} }
    $sc = @{ url = 'https://x/Enable-CompanyBitLocker.ps1'; sha256 = 'a' }; $other = @{ url = 'https://x/Set-Clock.ps1'; sha256 = 'a' }
    $bl = @{ id = 's17b'; name = 'Turn on BitLocker'; params = @{ script = $sc } }
    (Test-NimbusScriptInBackground $bl $fb) -and (Test-NimbusScriptInBackground @{ id = 's17b'; name = 'Encrypt'; params = @{ script = $sc } } $fb) -and
        (Test-NimbusScriptInBackground @{ id = 's17x'; name = 'Turn on BitLocker'; params = @{ script = $other } } $fb) -and
        -not (Test-NimbusScriptInBackground @{ id = 's9'; name = 'Set the clock'; params = @{ script = $other } } $fb) -and
        (Test-NimbusScriptInBackground @{ id = 's9'; name = 'Set the clock'; params = @{ script = $other; background = $true } } $fb) -and
        -not (Test-NimbusScriptInBackground @{ id = 's17b'; name = 'Turn on BitLocker'; params = @{ script = $sc; background = 'false' } } $fb) -and
        -not (Test-NimbusScriptInBackground $bl @{ FirstBoot = $true; Variables = @{ NimbusBitLockerWait = 'true' } }) -and
        -not (Test-NimbusScriptInBackground $bl @{ FirstBoot = $true; Variables = @{}; Foreground = 's17b' }) -and
        -not (Test-NimbusScriptInBackground $bl @{ FirstBoot = $false; Variables = @{} })
}
Check 'Background script: the next steps run while it does; the ready check''s wait reports it on its own step (exit code, NIMBUS-SET variables) and marks it done' {
    $h = New-PendingHarness
    $s = @{ id = 's17b'; type = 'run-script'; name = 'Turn on BitLocker'; params = @{} }
    $t0 = Get-Date
    $h.Context.BackgroundRuns = @{ s17b = (Start-TestScript 'Start-Sleep -Seconds 3; Write-Output ''NIMBUS-SET BitLockerState=on''; exit 0') }
    $mark = @{}
    $ok = Invoke-PendingHarness $h @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly }) { $mark.next = Get-Date }
    $done = @($h.Events | Where-Object { $_.step -eq 's17b' -and $_.status -eq 'succeeded' })
    $ok -and ($mark.next - $t0).TotalSeconds -lt 2 -and $done.Count -eq 1 -and ($done[0].at - $t0).TotalSeconds -ge 2.5 -and $done[0].data.exitCode -eq 0 -and
        $done[0].message -like '*exited 0; set BitLockerState=on' -and $h.Context.Variables['BitLockerState'] -eq 'on' -and ($h.Done -join ',') -eq 's17b' -and
        -not $h.Context.BackgroundRuns.ContainsKey('s17b') -and -not @($h.Events | Where-Object { $_.status -eq 'failed' }).Count
}
Check 'Background script: a failed background run is try 1, the foreground try 2 decides; failing for good stops the job at that step (its exit code, not done, so Retry runs it again and Skip passes it)' {
    $h = New-PendingHarness
    $s = @{ id = 's17b'; type = 'run-script'; name = 'Turn on BitLocker'; params = @{ retries = 1 } }
    $h.Context.BackgroundRuns = @{ s17b = (Start-TestScript 'exit 5') }
    $healed = Invoke-PendingHarness $h @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly })
    $said = @($h.Events | ForEach-Object { "$($_.step) $($_.status)" }) -join ','
    $first = $healed -and $said -eq 's17b info,s17b started,s17b succeeded' -and $h.Context.SeenForeground -eq 's17b' -and $h.Context.SeenAttempt -eq 2 -and
        $null -eq $h.Context.Foreground -and ($h.Done -join ',') -eq 's17b' -and $h.Events[0].message -like 'Failed in the background, trying again by itself in 0 s (try 2 of 2): Enable-CompanyBitLocker.ps1 exited 5*'
    $h2 = New-PendingHarness
    $s2 = @{ id = 's17b'; type = 'run-script'; name = 'Turn on BitLocker'; params = @{ retries = 0 } }
    $h2.Context.BackgroundRuns = @{ s17b = (Start-TestScript 'exit 5') }
    $bad = Invoke-PendingHarness $h2 @(@{ step = $s2; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly })
    $f = @($h2.Events | Where-Object { $_.status -eq 'failed' })
    $first -and -not $bad -and $f.Count -eq 1 -and $f[0].step -eq 's17b' -and $f[0].message -like 'Step s17b failed: Enable-CompanyBitLocker.ps1 exited 5*' -and
        $h2.Context.FailedStepId -eq 's17b' -and $h2.Context.FailureReason -like 'Turn on BitLocker failed: *exited 5*' -and $h2.Done.Count -eq 0
}
Check 'Engine: a step started in the background is not done when it starts; the ready check (after its own waits), a restart and the end of the run wait for it' {
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $loop = $eng.Substring($eng.IndexOf('# By index, so a step IT asks to retry'))
    $branch = [regex]::Match($loop, '(?s)\$result -is \[hashtable\] -and \$result\.Pending\) \{.*?\n        \}').Value
    $iGate = $loop.IndexOf("`$step.type -eq 'gate' -and `$pending.Count -and -not (Complete-PendingSteps -AtReady)")
    $iTries = $loop.IndexOf('$result = Invoke-StepTries $step $handler 1 $friendly $percentBefore')
    $iSucceeded = $loop.IndexOf("'succeeded' `$percentAfter `$result.Message `$result.Data")
    $branch -match '\$pending\.Add\(' -and $branch -match 'continue' -and $branch -notmatch 'OnStepDone' -and $iTries -ge 0 -and $iTries -lt $iGate -and $iGate -lt $iSucceeded -and
        @([regex]::Matches($loop, [regex]::Escape('if ($pending.Count -and -not (Complete-PendingSteps))'))).Count -eq 2 -and
        $loop.IndexOf('if ($pending.Count) {') -gt 0 -and $loop.IndexOf('if ($pending.Count) {') -lt $loop.IndexOf('if ($failed) {')
}
Check 'ConfigMgr client: always in the background (install.cmd beside ccmsetup.exe too), waited on as ccmsetup; NimbusConfigMgrWait=true keeps it in the step; other apps as their step says' {
    $cm = Join-Path $ovDir 'client'; $plain = Join-Path $ovDir 'plain'; New-Item -ItemType Directory -Force $cm, $plain | Out-Null; Set-Content "$cm\ccmsetup.exe" 'x'
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $app = [regex]::Match($src, '(?s)function Invoke-StepIntuneApp.*?\n}').Value
    (Test-NimbusConfigMgrApp 'install.cmd' $cm) -and (Test-NimbusConfigMgrApp 'ccmsetup.exe /noservice /source:"%CD%" SMSSITECODE=THQ' $plain) -and
        -not (Test-NimbusConfigMgrApp 'install.cmd' $plain) -and -not (Test-NimbusConfigMgrApp 'powershell.exe -File Install.ps1' $plain) -and
        (Get-NimbusAppRunMode @{ params = @{} } @{} $true) -eq 'background' -and (Get-NimbusAppRunMode @{ params = @{} } @{ NimbusConfigMgrWait = 'true' } $true) -eq 'foreground' -and
        (Get-NimbusAppRunMode @{ params = @{} } @{} $false) -eq 'foreground' -and (Get-NimbusAppRunMode @{ params = @{ background = $true } } @{} $false) -eq 'background' -and
        (Get-NimbusAppRunMode @{ params = @{ background = 'false' } } @{} $false) -eq 'foreground' -and
        $app -match "process = \`$\(if \(\`$configMgr\) \{ 'ccmsetup' \}" -and $app -match 'codeFile = \$codeFile' -and $app -match 'configMgr = \$configMgr' -and
        # 0.14.33 (IMG0001425, 1427, 1432): queued for the ready watch, never started in first boot, whose last restart cut client.msi short.
        $app -match 'log = \$log; pending = \$true' -and $app -notmatch 'Start-NimbusAppCommand'
}
Check 'ConfigMgr client check-in: CcmExec set to Automatic and started when it is not, then machine policy 0021, 0022 and discovery 0003 in that order; a client WMI not ready yet is asked again; nothing ever throws' {
    $svc = [pscustomobject]@{ Status = 'Stopped'; StartType = 'Manual' }; $calls = New-Object System.Collections.Generic.List[string]; $n = @{ c = 0 }
    $r = Invoke-NimbusConfigMgrCheckIn -GetService { $svc }.GetNewClosure() -SetAutomatic { $calls.Add('auto'); $svc.StartType = 'Automatic' }.GetNewClosure() `
        -StartService { $calls.Add('start'); $svc.Status = 'Running' }.GetNewClosure() -Trigger { param($id) $n.c++; if ($n.c -le 2) { throw 'Invalid namespace' }; $calls.Add($id) }.GetNewClosure() -WmiWaitSeconds 5 -PollSeconds 0.1
    $order = ($calls -join ',') -eq 'auto,start,{00000000-0000-0000-0000-000000000021},{00000000-0000-0000-0000-000000000022},{00000000-0000-0000-0000-000000000003}'
    $up = [pscustomobject]@{ Status = 'Running'; StartType = 'Automatic' }; $c2 = New-Object System.Collections.Generic.List[string]
    $r2 = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { $c2.Add('auto') }.GetNewClosure() -StartService { $c2.Add('start') }.GetNewClosure() -Trigger { param($id) $c2.Add($id) }.GetNewClosure()
    $none = Invoke-NimbusConfigMgrCheckIn -GetService { throw 'Cannot find any service with service name CcmExec' } -Trigger { throw 'no' }
    $t = Get-Date
    $deaf = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -Trigger { param($id) throw 'Invalid namespace' } -WmiWaitSeconds 1 -PollSeconds 0.2
    $order -and $r.ok -and $r.madeAutomatic -and $r.started -and $n.c -eq 5 -and $r.text -like '*machine policy and discovery asked for' -and
        $r2.ok -and ($c2 -join ',') -notmatch 'auto|start' -and $c2.Count -eq 3 -and -not $none.ok -and $none.text -eq 'the CcmExec service is not installed' -and
        -not $deaf.ok -and $deaf.triggers.machinePolicy -like 'failed: *' -and $deaf.triggers.discovery -like 'failed: *' -and ((Get-Date) - $t).TotalSeconds -lt 10
}
Check 'ConfigMgr client after Ready (0.14.22, IMG0001376): while ccmsetup still runs the CcmExec service is waited for, then checked in; with ccmsetup done (or the wait over) it says so at once, with ccmsetup''s own return code and last error from its log (read while it is written); before Ready it never waits' {
    $d = Join-Path $env:TEMP ('ccm-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $log = Join-Path $d 'ccmsetup.log'
        [IO.File]::WriteAllLines($log, [string[]]@(
            '<![LOG[Running as user "SYSTEM"]LOG]!><time="13:45:20.001+360" date="11-19-2026" component="ccmsetup" context="" type="1" thread="1" file="ccmsetup.cpp:1">',
            '<![LOG[An older error that the last one replaces]LOG]!><time="13:45:30.001+360" date="11-19-2026" component="ccmsetup" context="" type="3" thread="1" file="ccmsetup.cpp:1">',
            '<![LOG[Failed to get client version for sending messages to FSP. Error 0x8004100e]LOG]!><time="13:46:01.001+360" date="11-19-2026" component="ccmsetup" context="" type="3" thread="1" file="ccmsetup.cpp:2">',
            '<![LOG[MSI: Action 13:47:00: InstallServices. Installing new services]LOG]!><time="13:47:00.001+360" date="11-19-2026" component="ccmsetup" context="" type="1" thread="1" file="msiutil.cpp:3">',
            '<![LOG[CcmSetup is exiting with return code 7]LOG]!><time="13:48:00.001+360" date="11-19-2026" component="ccmsetup" context="" type="1" thread="1" file="ccmsetup.cpp:4">'))
        $res = Get-NimbusCcmSetupResult $log
        # Still running (no return code yet): the whole log is read, and the newest error is the one given.
        $running = Join-Path $d 'running.log'
        [IO.File]::WriteAllLines($running, [string[]]@(Get-Content $log | Where-Object { $_ -notmatch 'exiting with return code' }))
        $mid = Get-NimbusCcmSetupResult $running
        # Read while another program holds it open for writing, as ccmsetup does.
        $hold = New-Object IO.FileStream ($log, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::ReadWrite)
        try { $held = Get-NimbusCcmSetupResult $log } finally { $hold.Dispose() }
        $none = Get-NimbusCcmSetupResult (Join-Path $d 'missing.log')
        # The service shows up on the third look while ccmsetup runs: waited for, then the check-in as always.
        $looks = @{ n = 0 }; $svc = [pscustomobject]@{ Status = 'Running'; StartType = 'Automatic' }
        $late = Invoke-NimbusConfigMgrCheckIn -GetService { $looks.n++; if ($looks.n -ge 3) { $svc } else { $null } }.GetNewClosure() -SetupRunning { $true } -Trigger { param($id) } `
            -ServiceWaitSeconds 10 -PollSeconds 0.1 -SetupLog $log
        # ccmsetup done and no service: said at once, with its reason.
        $t0 = Get-Date
        $gone = Invoke-NimbusConfigMgrCheckIn -GetService { $null } -SetupRunning { $false } -Trigger { param($id) } -ServiceWaitSeconds 30 -PollSeconds 0.1 -SetupLog $log
        $quick = ((Get-Date) - $t0).TotalSeconds
        # Still running when the wait is over.
        $still = Invoke-NimbusConfigMgrCheckIn -GetService { $null } -SetupRunning { $true } -Trigger { param($id) } -ServiceWaitSeconds 1 -PollSeconds 0.1 -SetupLog (Join-Path $d 'missing.log')
        # Before Ready (no ServiceWaitSeconds): one look only, even with ccmsetup running.
        $peek = @{ n = 0 }
        $pre = Invoke-NimbusConfigMgrCheckIn -GetService { $peek.n++; $null }.GetNewClosure() -SetupRunning { $true } -Trigger { param($id) } -PollSeconds 0.1 -SetupLog (Join-Path $d 'missing.log')
        $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
        $fu = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')), '(?s)function Invoke-NimbusConfigMgrFollowUp.*?\n}').Value
        # 0.14.33: the 0x8004100e line is one every first install writes (the client's WMI is not there yet), so the error before it is given.
        $res.exitCode -eq 7 -and $res.error -eq 'An older error that the last one replaces' -and
            $res.text -eq 'ccmsetup ended with 7 (a restart is needed); its last error: An older error that the last one replaces' -and
            $held.exitCode -eq 7 -and $null -eq $none.exitCode -and $none.text -eq '' -and
            $null -eq $mid.exitCode -and $mid.text -eq 'its last error: An older error that the last one replaces' -and
            $late.ok -and $looks.n -ge 3 -and $late.setup.exitCode -eq 7 -and
            -not $gone.ok -and $quick -lt 3 -and $gone.text -eq "the CcmExec service is not installed; $($res.text)" -and
            -not $still.ok -and $still.text -eq 'the CcmExec service is not installed; ccmsetup is still running' -and
            -not $pre.ok -and $peek.n -eq 1 -and
            $rw -match '\$cm = Invoke-NimbusConfigMgrCheckIn -ServiceWaitSeconds 1200' -and $rw -match 'configMgrSetup = \$why' -and $fu -notmatch 'ServiceWaitSeconds'
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Ready watch, ConfigMgr client (0.14.23, laptop (49b)): ccmsetup still running at the time limit gets up to 20 more minutes and no second run beside it; still running then is said so (stillRunning); ccmsetup''s return code goes up either way; one that ended without the client still gets its second run; (0.14.40, IMG0001492) its files without the CcmExec service count as not installed and get the second run' {
    # The ready watch's own loop, run with a stand-in clock, ccmsetup and API (its text from the file, so the test follows the code).
    $rwText = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $a = $rwText.IndexOf("    `$bgFile = Join-Path `$root 'background-apps.json'"); $b = $rwText.IndexOf('        Remove-Item $bgFile -Force -ErrorAction SilentlyContinue')
    $loop = [scriptblock]::Create($rwText.Substring($a, $b - $a) + "`n    }")
    $root = Join-Path $env:TEMP ('rw49b-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $root | Out-Null
    try {
        Set-Content (Join-Path $root 'background-apps.json') '[]'
        $logFile = Join-Path $root 'Logs\ready-watch.log'; $blTick = { }
        $clk = @{ t = [datetime]::SpecifyKind([datetime]'2026-11-20T03:00:00', 'Utc') }
        $seen = @{ events = (New-Object System.Collections.Generic.List[object]); runs = 0; lines = (New-Object System.Collections.Generic.List[string]) }
        function Get-Date { $clk.t }
        function Start-Sleep { param([int] $Seconds) $clk.t = $clk.t.AddSeconds($Seconds) }
        function Remove-Item { }
        function Write-WatchLog([string] $m) { $seen.lines.Add($m) }
        function Send-WatchEvent($status, $percent, $message, $step, $data) { $seen.events.Add(@{ status = $status; message = $message; step = $step; data = $data }) }
        function Read-NimbusBackgroundApps($f) { , @($script:rwApp) }
        function Invoke-NimbusAppCommand { $seen.runs++; @{ exitCode = 0 } }
        function Get-NimbusAppExitCode($x) { $null }
        function Invoke-NimbusConfigMgrCheckIn { @{ ok = $true; text = 'CcmExec running (Automatic); machine policy and discovery asked for' } }
        function Get-NimbusCcmSetupResult { $script:rwSetup }
        function Test-NimbusBackgroundApp($x) { & $script:rwState }
        # The real one, with a stand-in for the CcmExec service.
        function Test-NimbusConfigMgrHalfDone($Result, $App) { NimbusSteps\Test-NimbusConfigMgrHalfDone -Result $Result -App $App -GetService $script:rwSvc }
        $run = {
            param([double] $EndsAfterMinutes, [bool] $Installed, $Setup, [scriptblock] $Svc = { [pscustomobject]@{ Name = 'CcmExec' } })
            $seen.events.Clear(); $seen.runs = 0; $seen.lines.Clear(); $script:rwSvc = $Svc
            $clk.t = [datetime]::SpecifyKind([datetime]'2026-11-20T03:00:00', 'Utc')
            $script:rwApp = [pscustomobject]@{ step = 's17c'; label = 'ConfigMgr client'; root = $root; configMgr = $true; waitMinutes = 20; timeoutMinutes = 30; command = 'install.cmd'; dir = $root
                started = $clk.t.AddMinutes(-20).ToString('o') }
            $ends = $clk.t.AddMinutes($EndsAfterMinutes)
            $script:rwSetup = $Setup
            $c = $clk
            $script:rwState = { if ($c.t -lt $ends) { @{ done = $false; ok = $false; busy = $true; detail = 'ccmsetup is running' } } elseif ($Installed) { @{ done = $true; ok = $true; busy = $false; detail = 'C:\Windows\CCM\CcmExec.exe' } } else { @{ done = $true; ok = $false; busy = $false; detail = 'C:\Windows\CCM\CcmExec.exe' } } }.GetNewClosure()
            $readyAt = $clk.t
            & $loop
            @{ events = @($seen.events.ToArray()); runs = $seen.runs; lines = @($seen.lines.ToArray()); waited = ($clk.t - $readyAt).TotalMinutes }
        }
        $late = & $run 12 $true @{ exitCode = 0; text = 'ccmsetup ended with 0' }
        $never = & $run 90 $false @{ exitCode = $null; text = 'its last error: Failed to get client version' }
        $failed = & $run 0 $false @{ exitCode = 1603; text = 'ccmsetup ended with 1603 (failed)' }
        # IMG0001492: the files there at once, no service until the second run (or never).
        $sv = $seen
        $half = & $run 0 $true @{ exitCode = $null; text = 'its last run stopped without a return code, as when Windows restarts under it' } { if ($sv.runs -ge 1) { [pscustomobject]@{ Name = 'CcmExec' } } }.GetNewClosure()
        $halfNever = & $run 0 $true @{ exitCode = 1603; text = 'ccmsetup ended with 1603 (failed)' } { $null }
        # Only the ConfigMgr client, only with no ccmsetup running, only without the service.
        $okR = @{ done = $true; ok = $true; busy = $false; detail = 'x' }; $cmA = [pscustomobject]@{ configMgr = $true }; $none = { throw 'Cannot find any service with service name ''CcmExec''.' }
        $late.runs -eq 0 -and $late.events.Count -eq 1 -and $late.events[0].message -like 'ConfigMgr client installed in the background, 12 minutes after Ready; CcmExec running*' -and
            $late.events[0].data.backgroundApp -eq 'ok' -and $late.events[0].data.configMgrSetup.exitCode -eq 0 -and $late.waited -ge 12 -and $late.waited -lt 13 -and
            @($late.lines | Where-Object { $_ -like '*still running at the time limit; waiting up to 20 more minutes*' }).Count -eq 1 -and
            $never.runs -eq 0 -and $never.events.Count -eq 1 -and $never.events[0].data.backgroundApp -eq 'missing' -and $never.events[0].data.stillRunning -and
            $never.events[0].message -like 'ConfigMgr client is not installed yet: its setup was still running 20 minutes after Ready (its last error: Failed to get client version). IT: check this device.' -and
            $never.waited -ge 20 -and $never.waited -lt 21 -and
            $failed.runs -eq 1 -and $failed.events[0].data.backgroundApp -eq 'missing' -and -not $failed.events[0].data.stillRunning -and $failed.events[0].data.configMgrSetup.exitCode -eq 1603 -and
            $failed.events[0].message -like '*after two runs in the background (ccmsetup ended with 1603 (failed)). IT:*' -and
            $half.runs -eq 1 -and $half.events.Count -eq 1 -and $half.events[0].data.backgroundApp -eq 'ok' -and $half.events[0].data.retried -and
            $half.events[0].message -like 'ConfigMgr client installed in the background, * minutes after Ready, on its second run; CcmExec running*' -and
            @($half.lines | Where-Object { $_ -like '*: not installed * minutes after it started (its files are there (C:\Windows\CCM\CcmExec.exe) but not the CcmExec service, and no ccmsetup runs (a restart cut its setup short)); running it once more' }).Count -eq 1 -and
            $halfNever.runs -eq 1 -and $halfNever.events[0].data.backgroundApp -eq 'missing' -and
            $halfNever.events[0].message -like 'ConfigMgr client is not installed (its files are there*but not the CcmExec service*) after two runs in the background (ccmsetup ended with 1603 (failed)). IT: install it on this device.' -and
            -not (NimbusSteps\Test-NimbusConfigMgrHalfDone $okR $cmA -GetService $none).ok -and (NimbusSteps\Test-NimbusConfigMgrHalfDone $okR $cmA -GetService $none).halfDone -and
            (NimbusSteps\Test-NimbusConfigMgrHalfDone $okR ([pscustomobject]@{ configMgr = $false }) -GetService $none).ok -and
            (NimbusSteps\Test-NimbusConfigMgrHalfDone @{ done = $false; ok = $true; busy = $true; detail = 'x' } $cmA -GetService $none).ok -and
            (NimbusSteps\Test-NimbusConfigMgrHalfDone $okR $cmA -GetService { [pscustomobject]@{ Name = 'CcmExec' } }).ok -and
            -not (NimbusSteps\Test-NimbusConfigMgrHalfDone @{ done = $true; ok = $false; busy = $false; detail = 'x' } $cmA -GetService $none).halfDone
    }
    finally { Microsoft.PowerShell.Management\Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'ConfigMgr check-in after Ready (0.14.33, laptop (66d), IMG0001418, 1426): discovery answering "Not found" right after install is asked again for longer (the ready watch gives it 180 s); without that the schedules after the first keep their short wait' {
    $up = [pscustomobject]@{ Status = 'Running'; StartType = 'Automatic' }
    $mk = { $t0 = Get-Date; { param($id) if ($id -in '{00000000-0000-0000-0000-000000000003}', '{00000000-0000-0000-0000-000000000103}' -and ((Get-Date) - $t0).TotalSeconds -lt 2) { throw 'Not found ' } }.GetNewClosure() }
    $short = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -Trigger (& $mk) -WmiWaitSeconds 1 -PollSeconds 0.2
    $long = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -Trigger (& $mk) -WmiWaitSeconds 1 -PollSeconds 0.2 -LaterWaitSeconds 6
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    -not $short.ok -and $short.triggers.discovery -like 'failed: Not found*' -and $long.ok -and $long.triggers.discovery -eq 'asked' -and
        $rw -match 'Invoke-NimbusConfigMgrCheckIn -ServiceWaitSeconds 1200 -LaterWaitSeconds 180'
}
Check 'ConfigMgr check-in, the service''s state (0.14.35, IMG0001441): CcmExec read as stopped while it restarts itself after install is read again after the schedules and given as it is then; one still stopped then is started; one that cannot start says so' {
    $mkSvc = { param([string[]] $States) $st = @{ i = 0; list = $States }; { $s = $st.list[[math]::Min($st.i, $st.list.Count - 1)]; $st.i++; [pscustomobject]@{ Status = $s; StartType = 'Automatic' } }.GetNewClosure() }
    $ok = { param($id) }
    # As on IMG0001441: running at the first look, stopped a moment later (its own restart), running again by the schedules.
    $c1 = New-Object System.Collections.Generic.List[string]
    $back = Invoke-NimbusConfigMgrCheckIn -GetService (& $mkSvc @('Running', 'Stopped', 'Running')) -SetAutomatic { } -StartService { $c1.Add('start') }.GetNewClosure() -Trigger $ok -WmiWaitSeconds 1 -PollSeconds 0.1
    # Still stopped after the schedules: started then.
    $state = @{ s = 'Stopped' }; $c2 = New-Object System.Collections.Generic.List[string]
    $late = Invoke-NimbusConfigMgrCheckIn -GetService { [pscustomobject]@{ Status = $state.s; StartType = 'Automatic' } }.GetNewClosure() -SetAutomatic { } `
        -StartService { $c2.Add('start'); if ($c2.Count -ge 2) { $state.s = 'Running' } else { throw 'Cannot start service CcmExec: stop pending' } }.GetNewClosure() -Trigger $ok -WmiWaitSeconds 1 -PollSeconds 0.1
    # A start asked mid-restart fails, and the service comes back by itself: no "did not start".
    $self = Invoke-NimbusConfigMgrCheckIn -GetService (& $mkSvc @('Stopped', 'Stopped', 'Running')) -SetAutomatic { } -StartService { throw 'Cannot start service CcmExec: stop pending' } -Trigger $ok -WmiWaitSeconds 1 -PollSeconds 0.1
    # Never starts.
    $dead =Invoke-NimbusConfigMgrCheckIn -GetService { [pscustomobject]@{ Status = 'Stopped'; StartType = 'Automatic' } } -SetAutomatic { } -StartService { throw 'Service CcmExec failed to start' } -Trigger $ok -WmiWaitSeconds 1 -PollSeconds 0.1
    $back.ok -and $back.service -eq 'Running' -and -not $back.started -and $c1.Count -eq 0 -and $back.text -eq 'CcmExec running (Automatic); machine policy and discovery asked for' -and
        $late.ok -and $late.service -eq 'Running' -and $late.started -and $c2.Count -eq 2 -and $late.text -notmatch 'did not start' -and
        $self.ok -and $self.service -eq 'Running' -and -not $self.started -and $self.text -eq 'CcmExec running (Automatic); machine policy and discovery asked for' -and
        -not $dead.ok -and $dead.service -eq 'Stopped' -and $dead.text -like 'CcmExec did not start: Service CcmExec failed to start; CcmExec stopped (Automatic)*'
}
Check 'ConfigMgr discovery (0.14.34, IMG0001435): when the client has no {...0003} (Data Discovery Record) the Discovery Data Collection Cycle {...0103} is asked instead, and scheduleIds says which one it took; with neither, the first one''s answer is the reason' {
    $up = [pscustomobject]@{ Status = 'Running'; StartType = 'Automatic' }
    $calls = New-Object System.Collections.Generic.List[string]
    $only103 = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -WmiWaitSeconds 1 -PollSeconds 0.1 `
        -Trigger { param($id) $calls.Add($id); if ($id -eq '{00000000-0000-0000-0000-000000000003}') { throw 'Not found ' } }.GetNewClosure()
    $c2 = New-Object System.Collections.Generic.List[string]
    $has03 = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -WmiWaitSeconds 1 -PollSeconds 0.1 -Trigger { param($id) $c2.Add($id) }.GetNewClosure()
    $neither = Invoke-NimbusConfigMgrCheckIn -GetService { $up }.GetNewClosure() -SetAutomatic { } -StartService { } -WmiWaitSeconds 1 -PollSeconds 0.1 `
        -Trigger { param($id) if ($id -eq '{00000000-0000-0000-0000-000000000003}') { throw 'Not found ' }; if ($id -eq '{00000000-0000-0000-0000-000000000103}') { throw 'Generic failure ' } }
    $only103.ok -and $only103.triggers.discovery -eq 'asked' -and $only103.scheduleIds.discovery -eq '{00000000-0000-0000-0000-000000000103}' -and
        $only103.text -like '*machine policy and discovery asked for' -and ($calls -join ',') -like '*{00000000-0000-0000-0000-000000000003},{00000000-0000-0000-0000-000000000103}' -and
        $has03.ok -and $has03.scheduleIds.discovery -eq '{00000000-0000-0000-0000-000000000003}' -and $c2 -notcontains '{00000000-0000-0000-0000-000000000103}' -and
        $has03.scheduleIds.machinePolicy -eq '{00000000-0000-0000-0000-000000000021}' -and
        -not $neither.ok -and $neither.triggers.discovery -eq 'failed: Not found ' -and -not $neither.scheduleIds.Contains('discovery')
}
Check 'ccmsetup''s log, why it did not install (0.14.33, IMG0001425, 1427, 1432): entry by entry (a failure spans lines), a restart that cut client.msi short (0x8007045B, or 0x800706BE with a rollback warning after it), ConfigMgr''s own client push that took over (its 1602 is no restart), a run stopped without a return code; the WMI start-up lines never the last error; a finished install not blamed on an older failure' {
    $d = Join-Path $env:TEMP ('ccm33-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $e = { param([string] $m, [int] $t = 1, [int] $th = 1) "<![LOG[$m]LOG]!><time=`"10:00:00.000+360`" date=`"11-30-2026`" component=`"ccmsetup`" context=`"`" type=`"$t`" thread=`"$th`" file=`"x.cpp:1`">" }
        $write = { param([string] $name, [string[]] $entries) $p = Join-Path $d $name; [IO.File]::WriteAllText($p, ($entries -join "`r`n") + "`r`n"); $p }
        $start = & $e '==========[ ccmsetup started in process 100 ]=========='
        $wmi = & $e 'Failed to connect to machine policy namespace. 0x8004100e' 3
        # As on IMG0001427's first run: client.msi failed while Windows went down, the entry over several lines.
        $restart = & $write 'restart.log' @($start, $wmi, (& $e "File C:\Windows\ccmsetup\{X}\client.msi installation failed. Error text: ExitCode: 1603`r`nAction: CcmBootstrapSqlCEDatabasesInit.`r`nErrorMessages:`r`nSetup failed due to unexpected circumstances`r`nThe error code is 8007045B`r`n" 3), (& $e 'Next retry in 120 minute(s)...'))
        # As on IMG0001432's first run: a WMI call broke during the restart, then a rollback warning with a code of its own.
        $rpc = & $write 'rpc.log' @($start, (& $e "MSI: Setup was unable to create the WMI namespace CCM\X`r`nThe error code is 800706BE" 3), (& $e "MSI: Warning 25101. Setup was unable to delete WMI namespace ccm\dcm`r`nThe error code is 80040154" 2))
        # As on IMG0001432's second run: the client push (a ccmsetup service) stopped it; its client.msi says "shutdown" with no restart at all.
        $pushLines = @($start, (& $e '==========[ ccmsetup started in process 200 ]==========' 1 2), (& $e 'Waiting for existing instances of ccmsetup to exit.' 1 2),
            (& $e 'An instance of ccmsetup is running as a service. The current instance will be terminated.'), (& $e 'Installation will be cancelled due to shutdown. Windows Installer will return error code 1602.'),
            (& $e 'File C:\Windows\ccmsetup\{X}\client.msi installation was cancelled (1602)'), (& $e 'InstallFromManifest failed 0x80004004' 3), (& $e 'CcmSetup failed with error code 0x80004004' 3), $wmi)
        $push = & $write 'push.log' $pushLines
        $pushDone = & $write 'pushdone.log' ($pushLines + @((& $e 'CcmSetup is exiting with return code 0' 1 2)))
        # As on IMG0001425's first run: cut off without a word.
        $cut = & $write 'cut.log' @($start, $wmi, (& $e 'MSI: Action 9:32:47: Ngen. Calling NGEN.exe'))
        # A clean first install: its WMI start-up lines are no error.
        $clean = & $write 'clean.log' @($start, $wmi, (& $e 'Failed to revoke client upgrade local policy. Error 0x8004100e' 3), (& $e 'CcmSetup is exiting with return code 0'))
        # An old failure, then a run that finished: 0 is the answer.
        $healed = & $write 'healed.log' @(@(Get-Content $restart) + @($start, (& $e 'CcmSetup is exiting with return code 0')))
        $no = { $false }
        $r1 = Get-NimbusCcmSetupResult $restart -Running $no; $r2 = Get-NimbusCcmSetupResult $rpc -Running $no; $r3 = Get-NimbusCcmSetupResult $push -Running $no
        $r4 = Get-NimbusCcmSetupResult $pushDone -Running $no; $r5 = Get-NimbusCcmSetupResult $cut -Running $no; $r5b = Get-NimbusCcmSetupResult $cut -Running { $true }
        $r6 = Get-NimbusCcmSetupResult $clean -Running $no; $r7 = Get-NimbusCcmSetupResult $healed -Running $no
        $r1.cause -eq 'restart' -and $r1.text -eq 'a restart or shutdown cut client.msi short (client.msi 1603, 0x8007045B)' -and $r1.unfinished -and
            $r2.cause -eq 'restart' -and $r2.text -eq 'a call broke while client.msi ran (0x800706BE), as when Windows restarts' -and
            $r3.cause -eq 'push' -and $r3.takenOver -and $r3.failCode -eq '0x80004004' -and
            $r3.text -eq "ccmsetup failed with 0x80004004; ConfigMgr's own client push took over (a ccmsetup running as a service stops any other)" -and
            $r4.exitCode -eq 0 -and $r4.takenOver -and $r4.text -eq "ccmsetup ended with 0; ConfigMgr's own client push took over (a ccmsetup running as a service stops any other)" -and
            $r5.cause -eq 'stopped' -and $r5.unfinished -and $r5.text -eq 'its last run stopped without a return code, as when Windows restarts under it' -and
            $r5b.cause -eq '' -and $r5b.text -eq '' -and
            $r6.exitCode -eq 0 -and $r6.error -eq '' -and $r6.text -eq 'ccmsetup ended with 0' -and -not $r6.unfinished -and
            $r7.exitCode -eq 0 -and $r7.text -eq 'ccmsetup ended with 0' -and $r7.cause -eq ''
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Background apps queued by first boot (0.14.33, IMG0001425, 1427, 1432): the ready watch starts them before it waits for anything, once each; one whose setup already runs (ConfigMgr''s client push) or that is already there is not started; one that cannot start says so; the ready check leaves queued ones alone' {
    $d = Join-Path $env:TEMP ('nimbus-q-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $list = Join-Path $d 'background-apps.json'; $proof = Join-Path $d 'proof.txt'
        [IO.File]::WriteAllText((Join-Path $d 'setup.cmd'), "@echo off`r`necho installing`r`necho done > `"$proof`"`r`nexit /b 0`r`n")
        $old = (Get-Date).AddMinutes(-3).ToUniversalTime().ToString('o')
        Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's17c'; label = 'Real app'; dir = $d; root = $d; command = 'setup.cmd'; process = 'nimbus-no-such-setup'
                check = [pscustomobject]@{ file = $proof }; started = $old; codeFile = (Join-Path $d 'exitcode.txt'); log = (Join-Path $d 'out.log'); pending = $true })
        # This test's own PowerShell is a setup program already running, as the client push's ccmsetup is.
        $me = (Get-Process -Id $PID).ProcessName
        Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's17d'; label = 'Pushed client'; process = $me; configMgr = $true; check = [pscustomobject]@{ file = (Join-Path $d 'none.exe') }; started = $old; pending = $true })
        Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's17e'; label = 'There already'; process = 'nimbus-no-such-setup'; configMgr = $true; check = [pscustomobject]@{ file = (Join-Path $d 'setup.cmd') }; started = $old; pending = $true })
        Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's17f'; label = 'Started before'; process = 'nimbus-no-such-setup'; check = [pscustomobject]@{ file = (Join-Path $d 'none.exe') }; started = $old })
        # The ready check before Ready: a queued ConfigMgr client already there (s17e) is not followed up there.
        $ev = New-Object System.Collections.Generic.List[object]
        $ctx = @{ Log = { param($m, $l) }; Event = { param($phase, $step, $status, $percent, $message, $data) $ev.Add($step) }.GetNewClosure() }
        Invoke-NimbusConfigMgrFollowUp -Context $ctx -File $list -CheckIn { param($w) @{ ok = $true; text = 'x' } }
        $t0 = (Get-Date).ToUniversalTime()
        $lines = @(Start-NimbusPendingBackgroundApps $list)
        $until = (Get-Date).AddSeconds(30); while (-not (Test-Path $proof) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 200 }
        $again = @(Start-NimbusPendingBackgroundApps $list)
        Add-NimbusBackgroundApp -File $list -Entry ([ordered]@{ step = 's17g'; label = 'Broken'; process = 'nimbus-no-such-setup'; check = [pscustomobject]@{ file = (Join-Path $d 'none.exe') }; started = $old; pending = $true })
        $broken = @(Start-NimbusPendingBackgroundApps $list -Start { param($a) throw 'cannot start' })
        $by = @{}; foreach ($a in (Read-NimbusBackgroundApps $list)) { $by[[string]$a.step] = $a }
        $until = (Get-Date).AddSeconds(10); while (-not (Test-Path (Join-Path $d 'exitcode.txt')) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 200 }
        $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
        $iStart = $rw.IndexOf('foreach ($l in (Start-NimbusPendingBackgroundApps $queuedApps))'); $iWait = $rw.IndexOf("Write-WatchLog 'Waiting for Windows setup to finish'")
        $ev.Count -eq 0 -and $lines.Count -eq 3 -and $lines[0] -match '^Real app started \(process \d+\)$' -and
            $lines[1] -eq "Pushed client not started: its setup program ($me) is already running (ConfigMgr's own client push), so that one is waited for" -and
            $lines[2] -like 'There already not started: already installed (*' -and (Test-Path $proof) -and ([IO.File]::ReadAllText((Join-Path $d 'out.log'))) -match 'installing' -and
            (Get-NimbusAppExitCode $by['s17c']) -eq 0 -and $again.Count -eq 0 -and
            $broken.Count -eq 1 -and $broken[0] -eq 'Broken could not be started (cannot start); the ready watch runs it once more' -and
            @($by.Values | Where-Object { $_.pending }).Count -eq 0 -and ([datetime]$by['s17c'].started).ToUniversalTime() -ge $t0.AddSeconds(-1) -and ([datetime]$by['s17d'].started).ToUniversalTime() -ge $t0.AddSeconds(-1) -and
            ([datetime]$by['s17f'].started).ToUniversalTime() -eq ([datetime]$old).ToUniversalTime() -and $by['s17c'].startedHow -like 'started (process *)' -and
            $iStart -gt 0 -and $iWait -gt $iStart -and $iStart -lt $rw.IndexOf("    `$bgFile = Join-Path `$root 'background-apps.json'")
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Ready watch, ConfigMgr''s own client push (0.14.33, IMG0001432): when the push stops the second run, the push is waited for (up to 20 minutes) and the client judged by its proof; installed by the push says so (byPush); a push still going after 20 minutes is said to be running; a push that ends without the client is said plainly' {
    $rwText = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $a = $rwText.IndexOf("    `$bgFile = Join-Path `$root 'background-apps.json'"); $b = $rwText.IndexOf('        Remove-Item $bgFile -Force -ErrorAction SilentlyContinue')
    $loop = [scriptblock]::Create($rwText.Substring($a, $b - $a) + "`n    }")
    $root = Join-Path $env:TEMP ('rwpush-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $root | Out-Null
    try {
        Set-Content (Join-Path $root 'background-apps.json') '[]'
        $logFile = Join-Path $root 'Logs\ready-watch.log'; $blTick = { }
        $clk = @{ t = [datetime]::SpecifyKind([datetime]'2026-11-30T15:00:00', 'Utc') }
        $seen = @{ events = (New-Object System.Collections.Generic.List[object]); runs = 0; lines = (New-Object System.Collections.Generic.List[string]); pushEnds = $null; pushMinutes = 0; pushInstalls = $false }
        function Get-Date { $clk.t }
        function Start-Sleep { param([int] $Seconds) $clk.t = $clk.t.AddSeconds($Seconds) }
        function Remove-Item { }
        function Write-WatchLog([string] $m) { $seen.lines.Add($m) }
        function Send-WatchEvent($status, $percent, $message, $step, $data) { $seen.events.Add(@{ status = $status; message = $message; step = $step; data = $data }) }
        function Read-NimbusBackgroundApps($f) { , @($script:rwApp) }
        # The second run, stopped 75 s in by the push, which then runs on for pushMinutes.
        function Invoke-NimbusAppCommand { $seen.runs++; $clk.t = $clk.t.AddSeconds(75); $seen.pushEnds = $clk.t.AddMinutes($seen.pushMinutes); @{ exitCode = 1 } }
        function Get-NimbusAppExitCode($x) { $null }
        function Invoke-NimbusConfigMgrCheckIn { @{ ok = $true; text = 'CcmExec running (Automatic); machine policy and discovery asked for' } }
        function Get-NimbusCcmSetupResult { $script:rwSetup }
        function Test-NimbusBackgroundApp($x) {
            if ($seen.runs -eq 0) { return @{ done = $false; ok = $false; busy = $false; detail = 'C:\Windows\CCM\CcmExec.exe' } }
            if ($clk.t -lt $seen.pushEnds) { return @{ done = $false; ok = $false; busy = $true; detail = 'C:\Windows\CCM\CcmExec.exe' } }
            if ($seen.pushInstalls) { return @{ done = $true; ok = $true; busy = $false; detail = 'C:\Windows\CCM\CcmExec.exe' } }
            @{ done = $false; ok = $false; busy = $false; detail = 'C:\Windows\CCM\CcmExec.exe' }
        }
        # The real one (0.14.40), with the CcmExec service there whenever the proof is: this test is about the push, not a half install.
        function Test-NimbusConfigMgrHalfDone($Result, $App) { NimbusSteps\Test-NimbusConfigMgrHalfDone -Result $Result -App $App -GetService { [pscustomobject]@{ Name = 'CcmExec' } } }
        $run = {
            param([double] $PushMinutes, [bool] $PushInstalls, $Setup)
            $seen.events.Clear(); $seen.runs = 0; $seen.lines.Clear(); $seen.pushMinutes = $PushMinutes; $seen.pushInstalls = $PushInstalls; $seen.pushEnds = $null
            $clk.t = [datetime]::SpecifyKind([datetime]'2026-11-30T15:00:00', 'Utc')
            # Started 20 minutes ago with 20 minutes to finish: the time limit is now, and its first run left nothing.
            $script:rwApp = [pscustomobject]@{ step = 's17c'; label = 'ConfigMgr client'; root = $root; configMgr = $true; waitMinutes = 20; timeoutMinutes = 30; command = 'install.cmd'; dir = $root
                started = $clk.t.AddMinutes(-20).ToString('o') }
            $script:rwSetup = $Setup
            $readyAt = $clk.t
            & $loop
            @{ events = @($seen.events.ToArray()); runs = $seen.runs; lines = @($seen.lines.ToArray()); waited = ($clk.t - $readyAt).TotalMinutes }
        }
        $pushText = "ConfigMgr's own client push took over (a ccmsetup running as a service stops any other)"
        $ok = & $run 6 $true @{ exitCode = 0; takenOver = $true; cause = 'push'; text = "ccmsetup ended with 0; $pushText" }
        $long = & $run 30 $true @{ exitCode = $null; failCode = '0x80004004'; takenOver = $true; cause = 'push'; text = "ccmsetup failed with 0x80004004; $pushText" }
        $lost = & $run 4 $false @{ exitCode = 1603; takenOver = $true; cause = 'push'; text = "ccmsetup ended with 1603 (failed); $pushText" }
        $ok.runs -eq 1 -and $ok.events.Count -eq 1 -and $ok.events[0].data.backgroundApp -eq 'ok' -and $ok.events[0].data.byPush -and $ok.events[0].data.retried -and
            $ok.events[0].message -like "ConfigMgr client installed in the background, * minutes after Ready, finished by ConfigMgr's own client push; CcmExec running*" -and
            @($ok.lines | Where-Object { $_ -like "*a ccmsetup is still running after the second run (ConfigMgr's own client push); waiting up to 20 minutes*" }).Count -eq 1 -and
            $ok.waited -ge 7 -and $ok.waited -lt 8 -and
            $long.runs -eq 1 -and $long.events[0].data.backgroundApp -eq 'missing' -and $long.events[0].data.stillRunning -and
            $long.events[0].message -like "ConfigMgr client is not installed yet: its setup was still running * minutes after Ready (ccmsetup failed with 0x80004004; $pushText). IT: check this device." -and
            $long.waited -ge 21 -and $long.waited -lt 22 -and
            $lost.runs -eq 1 -and $lost.events[0].data.backgroundApp -eq 'missing' -and -not $lost.events[0].data.stillRunning -and
            $lost.events[0].message -like "ConfigMgr client is not installed (C:\Windows\CCM\CcmExec.exe) after two runs in the background (ccmsetup ended with 1603 (failed); $pushText). IT: install it on this device." -and
            $lost.waited -ge 5 -and $lost.waited -lt 6
    }
    finally { Microsoft.PowerShell.Management\Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'ConfigMgr client: the ready check asks for its check-in when ccmsetup is done (never waiting), on its own step, and the ready watch then does not ask twice; one still installing is left to the ready watch' {
    $file = Join-Path $ovDir 'background-apps.json'; $proof = Join-Path $ovDir 'CcmExec.exe'; Set-Content $proof 'x'; Set-Content "$ovDir\exitcode.txt" '0'
    $start = (Get-Date).AddMinutes(-2).ToUniversalTime().ToString('o')
    Add-NimbusBackgroundApp -File $file -Entry ([ordered]@{ step = 's17c'; label = 'ConfigMgr client'; root = $ovDir; check = @{ file = $proof }; process = 'nimbus-no-such-program'; started = $start; configMgr = $true; codeFile = "$ovDir\exitcode.txt" })
    Add-NimbusBackgroundApp -File $file -Entry ([ordered]@{ step = 's17d'; label = 'Other client'; root = $ovDir; check = @{ file = "$ovDir\missing.exe" }; process = 'nimbus-no-such-program'; started = $start; configMgr = $true })
    $ev = New-Object System.Collections.Generic.List[object]; $asked = @{ n = 0 }
    $ctx = @{ Log = { param($m, $l) }; Event = { param($phase, $step, $status, $percent, $message, $data) $ev.Add(@{ step = $step; status = $status; message = $message; data = $data }) }.GetNewClosure() }
    Invoke-NimbusConfigMgrFollowUp -Context $ctx -File $file -CheckIn { param($w) $asked.n++; @{ ok = $true; text = 'CcmExec running (Automatic); machine policy and discovery asked for' } }.GetNewClosure()
    Invoke-NimbusConfigMgrFollowUp -Context $ctx -File $file -CheckIn { param($w) $asked.n++; @{ ok = $true; text = 'again' } }.GetNewClosure()
    # Both apps stay listed, one entry each (Read-NimbusBackgroundApps: Windows PowerShell's ConvertFrom-Json hands the array on whole).
    $after = Read-NimbusBackgroundApps $file
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'))
    $gate = [regex]::Match([IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')), '(?s)function Invoke-StepGate.*?\n}').Value
    $ev.Count -eq 1 -and $ev[0].step -eq 's17c' -and $ev[0].status -eq 'info' -and $ev[0].message -like 'ConfigMgr client installed in the background before Ready (exit 0): CcmExec running*' -and
        $ev[0].data.beforeReady -and $asked.n -eq 1 -and $after.Count -eq 2 -and [bool](@($after | Where-Object { $_.step -eq 's17c' })[0].followedUp) -and -not (@($after | Where-Object { $_.step -eq 's17d' })[0].followedUp) -and
        $rw -match 'foreach \(\$app in \(Read-NimbusBackgroundApps \$bgFile\)\)' -and $rw -match 'if \(\$app\.followedUp -and -not \$retried\)' -and $rw -match '\$cm = Invoke-NimbusConfigMgrCheckIn' -and $gate -match 'Invoke-NimbusConfigMgrFollowUp -Context \$Context'
}
Check 'Background app: its command''s exit code lands in its file (install.cmd too), its output in its log' {
    $d = Join-Path $ovDir 'cmd'; New-Item -ItemType Directory -Force $d | Out-Null
    Set-Content "$d\install.cmd" "@echo off`r`necho installing`r`nexit /b 7" -Encoding ASCII
    $s = Start-NimbusAppCommand -Command 'install.cmd' -WorkingDir $d -LogFile "$d\out.log" -ExitCodeFile "$d\exitcode.txt"
    Wait-Process -Id $s.pid -Timeout 30 -ErrorAction SilentlyContinue
    (Get-NimbusAppExitCode @{ codeFile = "$d\exitcode.txt" }) -eq 7 -and ([IO.File]::ReadAllText("$d\out.log")) -match 'installing' -and $null -eq (Get-NimbusAppExitCode @{ codeFile = "$d\none.txt" })
}
#endregion

#region Driver diagnostics for the job page (laptop's contract, 2026-10-19: data.drivers, data.version, data.problemDevices)
Check 'Driver facts: Provider from [Strings] (or a localized one), DriverVer as date and version, comments and quotes handled, UTF-16 files read' {
    $d = Join-Path $ovDir 'inf'; New-Item -ItemType Directory -Force $d | Out-Null
    Set-Content "$d\e1d.inf" "[Version]`r`nSignature   = ""`$WINDOWS NT`$""`r`nClass       = Net`r`nProvider    = %Intel% ; the maker`r`nDriverVer   = 08/10/2021,12.19.1.37`r`n`r`n[Strings]`r`nIntel = ""Intel Corporation""" -Encoding Unicode
    Set-Content "$d\plain.inf" "[Version]`r`nProvider=Realtek`r`nDriverVer=1/5/2024,6.0.9600.1" -Encoding ASCII
    Set-Content "$d\local.inf" "[Version]`r`nProvider=%P%`r`n[Strings.0409]`r`nP=""Lenovo; ThinkPad""" -Encoding ASCII
    $a = Get-NimbusInfVersion "$d\e1d.inf"; $b = Get-NimbusInfVersion "$d\plain.inf"; $c = Get-NimbusInfVersion "$d\local.inf"; $none = Get-NimbusInfVersion "$d\missing.inf"
    $a.provider -eq 'Intel Corporation' -and $a.version -eq '12.19.1.37' -and $a.date -eq '2021-08-10' -and $b.provider -eq 'Realtek' -and $b.date -eq '2024-01-05' -and
        $b.version -eq '6.0.9600.1' -and $c.provider -eq 'Lenovo; ThinkPad' -and $none.provider -eq '' -and $none.version -eq ''
}
Check 'Driver rows: one per file added for a device (a device without a driver first), the ID that matched, pnputil''s words per file (added, already newer, failed with the run''s code), none for a file naming no present device' {
    $d = Join-Path $ovDir 'rows'; New-Item -ItemType Directory -Force $d | Out-Null
    Set-Content "$d\e1d.inf" "[Version]`r`nProvider=%I%`r`nDriverVer=08/10/2021,12.19.1.37`r`n[Models.NTamd64]`r`n%E% = E_Inst, PCI\VEN_8086&DEV_15BE`r`n[Strings]`r`nI=""Intel""" -Encoding ASCII
    Set-Content "$d\audio.inf" "[Version]`r`nProvider=Realtek`r`nDriverVer=01/02/2024,6.0.9600.1`r`n[Models.NTamd64]`r`n%A% = A_Inst, HDAUDIO\FUNC_01&VEN_10EC&DEV_0257" -Encoding ASCII
    Set-Content "$d\cam.inf" "[Version]`r`nProvider=Chicony`r`n[Models.NTamd64]`r`n%C% = C_Inst, USB\VID_04F2&PID_B6CB" -Encoding ASCII
    Set-Content "$d\bad.inf" "[Version]`r`nProvider=Synaptics`r`n[Models.NTamd64]`r`n%S% = S_Inst, ACPI\SYN3286" -Encoding ASCII
    $devs = @([pscustomobject]@{ name = 'Intel Ethernet (works)'; deviceId = 'PCI\A'; hardwareId = 'PCI\VEN_8086&DEV_15BE&SUBSYS_2286 17AA'; ids = @('PCI\VEN_8086&DEV_15BE&SUBSYS_2286 17AA', 'PCI\VEN_8086&DEV_15BE'); code = 0 },
        [pscustomobject]@{ name = 'Ethernet Controller'; deviceId = 'PCI\B'; hardwareId = 'PCI\VEN_8086&DEV_15BE&SUBSYS_2286 17AA'; ids = @('PCI\VEN_8086&DEV_15BE&SUBSYS_2286 17AA', 'PCI\VEN_8086&DEV_15BE'); code = 28 },
        [pscustomobject]@{ name = 'Realtek Audio'; deviceId = 'HDAUDIO\C'; hardwareId = 'HDAUDIO\FUNC_01&VEN_10EC&DEV_0257&SUBSYS_17AA2258'; ids = @('HDAUDIO\FUNC_01&VEN_10EC&DEV_0257&SUBSYS_17AA2258', 'HDAUDIO\FUNC_01&VEN_10EC&DEV_0257'); code = 0 },
        [pscustomobject]@{ name = 'Touchpad'; deviceId = 'ACPI\D'; hardwareId = 'ACPI\SYN3286'; ids = @('ACPI\SYN3286'); code = 0 })
    $lines = @('Microsoft PnP Utility', '', 'Adding driver package:  e1d.inf', 'Driver package added successfully.', 'Published Name:         oem5.inf', 'Driver package installed on device: PCI\VEN_8086&DEV_15BE', '',
        'Adding driver package:  audio.inf', 'Driver package added successfully. (Already exists in the system)', 'Published Name:         oem7.inf', 'Driver package is up-to-date on device: HDAUDIO\FUNC_01', '',
        'Adding driver package:  bad.inf', 'Failed to add driver package: The hash for the file is not present in the specified catalog file.', '', 'Total driver packages:  3', 'Added driver packages:  2')
    $said = ConvertFrom-NimbusPnputilOutput $lines 1
    $rows = New-NimbusDriverRows -Infs @("$d\e1d.inf", "$d\audio.inf", "$d\cam.inf", "$d\bad.inf") -Devices $devs -Results $said
    $dism = New-NimbusDriverRows -Infs @("$d\e1d.inf") -Devices $devs -Result 'failed' -Code '0x800F0247'
    $ok3010 = (ConvertFrom-NimbusPnputilOutput $lines 3010)['e1d.inf'].code -eq 3010
    $rows.Count -eq 3 -and $rows[0].device -eq 'Ethernet Controller' -and $rows[0].hardwareId -eq 'PCI\VEN_8086&DEV_15BE' -and $rows[0].inf -eq 'e1d.inf' -and $rows[0].provider -eq 'Intel' -and
        $rows[0].version -eq '12.19.1.37 (2021-08-10)' -and $rows[0].result -eq 'added' -and -not $rows[0].Contains('code') -and $rows[1].result -eq 'already newer' -and $rows[1].device -eq 'Realtek Audio' -and
        $rows[2].inf -eq 'bad.inf' -and $rows[2].result -eq 'failed' -and $rows[2].code -eq 1 -and @($rows | Where-Object { $_.inf -eq 'cam.inf' }).Count -eq 0 -and
        $dism[0].result -eq 'failed' -and $dism[0].code -eq '0x800F0247' -and $ok3010 -and $null -eq (ConvertFrom-NimbusPnputilOutput $lines 0)['bad.inf'].code
}
Check 'Driver rows: the step''s event stays under ServiceNow''s 8,000-character data limit with its other data and the problem devices (500 drivers on a pack): failures first, the rest counted' {
    $rows = @(1..500 | ForEach-Object { [ordered]@{ device = "Intel(R) Serial IO I2C Host Controller - $_"; hardwareId = ('PCI\VEN_8086&DEV_{0:X4}&SUBSYS_22861 7AA&REV_21' -f $_); inf = "iaLPSS2_I2C_$_.inf"
                provider = 'Intel Corporation'; version = '30.100.2031.2 (2024-08-01)'; result = $(if ($_ -eq 450) { 'failed' } else { 'added' }) } })
    $lim = Limit-NimbusRows $rows -MaxChars 4500
    $pd = Get-NimbusProblemDevices -Devices @(1..60 | ForEach-Object { [pscustomobject]@{ name = "Unknown device number $_ on the ACPI bus"; hardwareId = "ACPI\LEN00$_"; code = 28 } })
    $data = @{ name = 'tp_t14_gen5_mt21ml_w11_23h2_202405'; matched = 500; total = 700; unpackSeconds = 90; addSeconds = 120; bootDrivers = 2; offline = $true; unpackedWith = 'innoextract'
        copySeconds = 3.1; dismSeconds = 100.2; late = 0; version = '2024-05'; drivers = $lim.rows; driversOmitted = $lim.omitted; problemDevices = $pd }
    $json = ConvertTo-Json $data -Depth 6 -Compress
    $json.Length -lt 8000 -and $lim.rows.Count -ge 15 -and $lim.rows[0].result -eq 'failed' -and $lim.omitted -eq (500 - $lim.rows.Count) -and $pd.Count -ge 5 -and $pd.Count -lt 60
}
Check 'Driver pack version: the plan''s own, else the maker''s file name (Dell A06, a date, Lenovo''s release month); nothing when the name says nothing' {
    (Get-NimbusDriverPackVersion @{ url = 'https://download.lenovo.com/pccbbs/mobiles/tp_t14_gen5_mt21ml_w11_23h2_202405.exe'; name = 'ThinkPad T14 Gen 5' }) -eq '2024-05' -and
        (Get-NimbusDriverPackVersion @{ url = 'https://downloads.dell.com/FOLDER1/Latitude-5440-NXDJV_Win11_1.0_A06.exe'; name = 'x' }) -eq 'A06' -and
        (Get-NimbusDriverPackVersion @{ url = 'https://x.example/pack_20240510.cab'; name = 'x' }) -eq '2024-05-10' -and
        (Get-NimbusDriverPackVersion @{ url = 'https://x.example/pack.cab'; version = '1.2.3' }) -eq '1.2.3' -and
        $null -eq (Get-NimbusDriverPackVersion @{ url = 'https://x.example/drivers.cab'; name = 'Dell Pro 5 14' }) -and $null -eq (Get-NimbusDriverPackVersion $null)
}
Check 'Problem devices: a problem code (not 0; 45, not connected, left out) with its words, [] when there are none' {
    $p = Get-NimbusProblemDevices -Devices @([pscustomobject]@{ name = 'PCI Device'; hardwareId = 'PCI\VEN_8086&DEV_A0EF'; code = 28 }, [pscustomobject]@{ name = 'Ghost'; hardwareId = 'USB\VID_1'; code = 45 },
        [pscustomobject]@{ name = 'Fine'; hardwareId = 'X'; code = 0 }, [pscustomobject]@{ name = ''; deviceId = 'ACPI\ODD\0'; hardwareId = 'Y'; code = 99 })
    $none = Get-NimbusProblemDevices -Devices @([pscustomobject]@{ name = 'Fine'; code = 0 })
    $p.Count -eq 2 -and $p[0].name -eq 'PCI Device' -and $p[0].code -eq 28 -and $p[0].problem -eq 'no driver' -and $p[0].hardwareId -eq 'PCI\VEN_8086&DEV_A0EF' -and
        $p[1].name -eq 'ACPI\ODD\0' -and $p[1].problem -eq 'problem code 99' -and $none -is [array] -and $none.Count -eq 0 -and (ConvertTo-Json @{ problemDevices = $none } -Compress) -eq '{"problemDevices":[]}'
}
Check 'Learned driver problems (engine 0.14.31, HANDOFF (58e), (63c)): s13 says for each of the model''s driver rules whether that hardware ID is still missing a driver (its name and code), fixed (the device works now) or not on this device (a not-connected one counts as not here); any of a device''s IDs, case not minding; BIOS rules and plans without a model give []' {
    $plan = @{ model = @{ key = 'Dell Inc.|Dell Pro 5 14 P514260'; rules = @(
                @{ kind = 'driver'; key = 'HDAUDIO\FUNC_01&VEN_1FC9&DEV_4245'; value = ''; why = 'x'; from = 'IMG0001376' },
                @{ kind = 'driver'; key = 'pci\ven_8086&dev_a0ef'; value = ''; why = 'y'; from = 'IMG0001381' },
                @{ kind = 'driver'; key = 'USB\VID_1234&PID_5678'; value = ''; why = 'z'; from = 'IMG0001390' },
                @{ kind = 'driver'; key = 'USB\VID_0BDA&PID_8153'; value = ''; why = 'w'; from = 'IMG0001391' },
                @{ kind = 'bios-skip'; key = 'UefiBootPathSecurity'; value = 'x'; why = 'v'; from = 'IMG0001376' }) } }
    $devs = @([pscustomobject]@{ name = 'CS42L45 UAJ'; hardwareId = 'HDAUDIO\FUNC_01&VEN_1FC9&DEV_4245&SUBSYS_1028'; ids = @('HDAUDIO\FUNC_01&VEN_1FC9&DEV_4245&SUBSYS_1028', 'HDAUDIO\FUNC_01&VEN_1FC9&DEV_4245'); code = 28 },
        [pscustomobject]@{ name = 'Serial IO'; hardwareId = 'PCI\VEN_8086&DEV_A0EF&SUBSYS_0A'; ids = @('PCI\VEN_8086&DEV_A0EF&SUBSYS_0A', 'PCI\VEN_8086&DEV_A0EF'); code = 0 },
        [pscustomobject]@{ name = 'Dock LAN'; hardwareId = 'USB\VID_0BDA&PID_8153&REV_3100'; ids = @('USB\VID_0BDA&PID_8153&REV_3100', 'USB\VID_0BDA&PID_8153'); code = 45 })
    $s = Get-NimbusDriverRuleState $plan -Devices $devs
    $empty = Get-NimbusDriverRuleState @{ model = @{ key = 'x'; rules = @(@{ kind = 'bios-skip'; key = 'A' }) } } -Devices $devs
    $noModel = Get-NimbusDriverRuleState @{ jobId = 'j' } -Devices $devs
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $fn = [regex]::Match($src, '(?s)function Invoke-StepDrivers\(.*?\n}').Value
    $s.Count -eq 4 -and $s[0].state -eq 'missing' -and $s[0].name -eq 'CS42L45 UAJ' -and $s[0].code -eq 28 -and $s[0].from -eq 'IMG0001376' -and
        $s[1].state -eq 'fixed' -and $s[1].key -eq 'pci\ven_8086&dev_a0ef' -and -not $s[1].Contains('code') -and $s[2].state -eq 'absent' -and $s[3].state -eq 'absent' -and
        $empty -is [array] -and $empty.Count -eq 0 -and $noModel.Count -eq 0 -and (ConvertTo-Json @{ driverRules = $noModel } -Compress) -eq '{"driverRules":[]}' -and
        $fn -match '(?s)if \(\$Context\.FirstBoot -and .*?\$r\.Data\.driverRules = Get-NimbusDriverRuleState \$Context\.Plan'
}
Check 'Drivers step: rows on its event in every way it adds drivers (WinPE offline, first boot rounds, first boot catch-up), on the failed event too (Context.FailData), problem devices at first boot and at the ready check' {
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')); $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $run = [regex]::Match($src, '(?s)function Invoke-NimbusDriversRun.*?\n}').Value; $wrap = [regex]::Match($src, '(?s)function Invoke-StepDrivers.*?\n}').Value
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value; $cu = [regex]::Match($src, '(?s)function Invoke-NimbusDriverCatchUp.*?\n}').Value
    @([regex]::Matches($run, 'Get-NimbusDriverReport ')).Count -ge 6 -and @([regex]::Matches($run, '\$Context\.FailData = Add-NimbusData')).Count -eq 2 -and @([regex]::Matches($run, '\$drvRows\)')).Count -eq 4 -and
        $run.IndexOf('$drvRows = Get-NimbusDriverReport -Infs (@($match) + @($bootInfs))') -lt $run.IndexOf("Move-Item `$x (Join-Path `$stage 'expanded')") -and
        $wrap -match '\$Context\.FirstBoot' -and $wrap -match 'problemDevices = Get-NimbusProblemDevices' -and $gate -match '\$data\.problemDevices = Get-NimbusProblemDevices' -and
        $cu -match 'ConvertFrom-NimbusPnputilOutput \$text \$code' -and $eng -match "'failed' \`$percentBefore \`$msg \`$failData" -and $eng -match '\$Context\.Attempt = \$attempt; \$Context\.FailData = \$null'
}
#endregion

#region Cancel at the device (Nick, 2026-11-12: "how do i cancel an image if i selected wrong?")
Check 'Cancel at the device: the boot screen''s cancel file is heard once and removed; the message says whether the disk was erased' {
    $sf = Join-Path $ovDir 'splash.json'; Set-Content "$sf.cancel" 'cancel'
    $first = Test-NimbusDeviceCancel $sf; $second = Test-NimbusDeviceCancel $sf
    $first -and -not $second -and -not (Test-Path "$sf.cancel") -and -not (Test-NimbusDeviceCancel '') -and
        (Get-NimbusDeviceCancelMessage $false) -eq 'Cancelled at the device: before the wipe, nothing changed' -and
        (Get-NimbusDeviceCancelMessage $true) -eq 'Cancelled at the device: Windows was already erased, so start the device again from Nimbus'
}
Check 'Cancel at the device: the engine stops before the next step and runs nothing more, sends cancelled (phase engine) and shows it; after the wipe it says Windows was erased; the wait for IT hears it too' {
    $c = New-SplashContext @(@{ id = 's1'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } }, @{ id = 's2'; type = 'wait'; name = 'Pause 2'; params = @{ seconds = 0 } })
    $c.SplashFile = Join-Path $ovDir 'engine-splash.json'; Set-Content "$($c.SplashFile).cancel" 'cancel'
    $out = @(& $engineScript -Context $c)
    $cx = @($c.Events | Where-Object { $_.status -eq 'cancelled' })
    $first = $out[-1] -eq $false -and $cx.Count -eq 1 -and $cx[0].phase -eq 'engine' -and $null -eq $cx[0].step -and $cx[0].message -eq 'Cancelled at the device: before the wipe, nothing changed' -and
        $cx[0].data.cancelledAt -eq 'device' -and $cx[0].data.nextStep -eq 's1' -and -not @($c.Events | Where-Object { $_.step -and $_.status -in 'started', 'succeeded' }).Count -and
        $c.State.state -eq 'attention' -and $c.State.title -eq 'Cancelled' -and $c.Cancelled -eq 'device' -and -not (Test-Path "$($c.SplashFile).cancel")
    $w = New-SplashContext @(@{ id = 's7'; type = 'wait'; name = 'Pause'; params = @{ seconds = 0 } })
    $w.SplashFile = $c.SplashFile; $w.Wiped = $true; Set-Content "$($w.SplashFile).cancel" 'cancel'
    [void]@(& $engineScript -Context $w)
    $wx = @($w.Events | Where-Object { $_.status -eq 'cancelled' })
    # ServiceNow refuses (401), so a wait that does not hear the cancel file ends as cancelled after three tries instead of hanging.
    $it = @{ Event = { }; Api = { $x = New-Object System.Exception('refused'); $x.Data['Status'] = 401; throw $x }; Log = { }; SplashFile = $c.SplashFile; Variables = @{} }
    Set-Content "$($c.SplashFile).cancel" 'cancel'
    $answer = Wait-NimbusEngineIT -Context $it -StepId 's5' -Title 'Adding drivers' -Reason 'test' -PollSeconds 0
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $first -and $wx.Count -eq 1 -and $wx[0].message -eq 'Cancelled at the device: Windows was already erased, so start the device again from Nimbus' -and $wx[0].data.wiped -and
        $answer -eq 'device-cancel' -and $eng -match "if \(\`$answer -eq 'device-cancel'\) \{ \[void\]\(Stop-NimbusDeviceCancel"
}
Check 'Cancel at the device: an erased disk cannot start the unfinished Windows (Windows'' boot files go, the Nimbus loaders stay) and the job record is set aside; never the running Windows' {
    $sys = Join-Path $ovDir 'S'; $win = Join-Path $ovDir 'W'; $sys2 = Join-Path $ovDir 'S2'; $win2 = Join-Path $ovDir 'W2'
    New-Item -ItemType Directory -Force "$sys\EFI\Microsoft\Boot", "$sys\EFI\BOOT", "$sys\EFI\Nimbus", "$win\ProgramData\Nimbus", "$sys2\EFI\BOOT", "$win2\ProgramData\Nimbus" | Out-Null
    Set-Content "$sys\EFI\Microsoft\Boot\bootmgfw.efi" 'mgr'; Set-Content "$sys\EFI\BOOT\BOOTX64.EFI" 'mgr'; Set-Content "$win\ProgramData\Nimbus\job.json" '{}'
    Copy-Item (Join-Path $repo 'engine\ipxe\shimx64.efi') "$sys\EFI\Nimbus\shimx64.efi"; Copy-Item (Join-Path $repo 'engine\ipxe\shimx64.efi') "$sys2\EFI\BOOT\BOOTX64.EFI"
    $r = Disable-NimbusUnfinishedWindows -System $sys -Windows $win
    $r2 = Disable-NimbusUnfinishedWindows -System $sys2 -Windows $win2
    $r.windowsBootRemoved -and $r.fallbackRemoved -and $r.jobRecordSetAside -and -not (Test-Path "$sys\EFI\Microsoft") -and -not (Test-Path "$sys\EFI\BOOT\BOOTX64.EFI") -and
        (Test-Path "$sys\EFI\Nimbus\shimx64.efi") -and (Test-Path "$win\ProgramData\Nimbus\job.json.over") -and -not (Test-Path "$win\ProgramData\Nimbus\job.json") -and
        -not $r2.fallbackRemoved -and -not $r2.jobRecordSetAside -and (Test-Path "$sys2\EFI\BOOT\BOOTX64.EFI") -and (Throws { Disable-NimbusUnfinishedWindows -System $sys2 -Windows $env:SystemDrive } 'Refusing*')
}
# The cancel file appears this many seconds after a step started (a runspace of this process), as the boot screen leaves it.
function Start-TestCancelLater([string] $File, [double] $Seconds = 2) {
    $ps = [PowerShell]::Create(); [void]$ps.AddScript({ param($f, $s) Start-Sleep -Milliseconds ([int]($s * 1000)); [IO.File]::WriteAllText($f, 'esc') }).AddArgument($File).AddArgument($Seconds)
    return @{ PS = $ps; Handle = $ps.BeginInvoke() }
}
Check 'Cancel during a step (0.14.2 waited for Apply Windows to end): the engine ends within seconds, takes the cancel and never reports the step as failed or tries it again' {
    $c = New-SplashContext @(@{ id = 's1'; type = 'wait'; name = 'Long step'; params = @{ seconds = 40 } }, @{ id = 's2'; type = 'wait'; name = 'Next'; params = @{ seconds = 0 } })
    $c.SplashFile = Join-Path $ovDir 'during-splash.json'; Remove-Item "$($c.SplashFile).cancel" -Force -ErrorAction SilentlyContinue
    $later = Start-TestCancelLater "$($c.SplashFile).cancel" 2
    $sw = [Diagnostics.Stopwatch]::StartNew(); $out = @(& $engineScript -Context $c); $took = $sw.Elapsed.TotalSeconds
    $later.PS.Dispose()
    $cx = @($c.Events | Where-Object { $_.status -eq 'cancelled' })
    $out[-1] -eq $false -and $took -lt 12 -and $cx.Count -eq 1 -and $cx[0].data.nextStep -eq 's1' -and $cx[0].message -eq 'Cancelled at the device: before the wipe, nothing changed' -and
        -not @($c.Events | Where-Object { $_.status -eq 'failed' -or ($_.status -eq 'info' -and $_.step) -or $_.status -eq 'succeeded' -or ($_.step -eq 's2') }).Count -and
        $c.Cancelled -eq 'device' -and -not (Test-Path "$($c.SplashFile).cancel") -and $c.State.title -eq 'Cancelled'
}
Check 'Cancel while a failed step waits to try again: the pause ends at once and the engine takes the cancel, no further try' {
    $c = New-SplashContext @(@{ id = 's1'; type = 'secret-check'; name = 'Secret'; params = @{ name = 'localadmin' } })
    $c.Api = { param($m, $p, $b) throw 'ServiceNow could not be reached' }; $c.Variables = @{ NimbusAutoRetrySeconds = '30' }
    $c.SplashFile = Join-Path $ovDir 'retry-splash.json'; Remove-Item "$($c.SplashFile).cancel" -Force -ErrorAction SilentlyContinue
    $later = Start-TestCancelLater "$($c.SplashFile).cancel" 2
    $sw = [Diagnostics.Stopwatch]::StartNew(); $out = @(& $engineScript -Context $c); $took = $sw.Elapsed.TotalSeconds
    $later.PS.Dispose()
    $out[-1] -eq $false -and $took -lt 12 -and @($c.Events | Where-Object { $_.status -eq 'cancelled' }).Count -eq 1 -and
        @($c.Events | Where-Object { $_.step -eq 's1' -and $_.status -eq 'started' }).Count -eq 1 -and -not @($c.Events | Where-Object { $_.status -eq 'failed' }).Count
}
Check 'Cancel watch: within seconds it stops the step''s long work below the engine''s process (curl, a maker''s extractor in NimbusDrivers), spares the rest and leaves the cancel file for the engine' {
    $d = Join-Path $ovDir 'watch'; New-Item -ItemType Directory -Force "$d\NimbusDrivers" | Out-Null
    $sysCurl = Join-Path $env:SystemRoot 'System32\curl.exe'; Copy-Item $sysCurl "$d\NimbusDrivers\curl.exe"
    $cargs = '-s --retry 40 --retry-delay 1 --retry-connrefused --retry-max-time 60 http://127.0.0.1:9/'
    $root = Start-Process cmd.exe ('/c start /b "" "{0}" {2} & start /b "" powershell.exe -NoProfile -Command Start-Sleep 40 & "{1}" {2}' -f $sysCurl, "$d\NimbusDrivers\curl.exe", $cargs) -PassThru -WindowStyle Hidden
    $kids = { @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $($root.Id)" -ErrorAction SilentlyContinue) }
    $until = (Get-Date).AddSeconds(10); while (@(& $kids).Count -lt 3 -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 200 }
    $sf = Join-Path $d 'splash.json'; [IO.File]::WriteAllText("$sf.cancel", 'esc')
    try {
        # The maker's extractor only (an empty name list): the one in NimbusDrivers goes, Windows' own curl stays.
        $st1 = Start-NimbusCancelWatch -SplashFile $sf -ProcessId $root.Id -PollSeconds 0.5 -Kill @()
        $t = Get-Date; while (@(& $kids | Where-Object { [string]$_.ExecutablePath -like '*\NimbusDrivers\*' }).Count -and ((Get-Date) - $t).TotalSeconds -lt 8) { Start-Sleep -Milliseconds 200 }
        $first = ((Get-Date) - $t).TotalSeconds
        $after1 = @(& $kids); Stop-NimbusCancelWatch
        $st2 = Start-NimbusCancelWatch -SplashFile $sf -ProcessId $root.Id -PollSeconds 2
        $t = Get-Date; while (@(& $kids | Where-Object { $_.Name -eq 'curl.exe' }).Count -and ((Get-Date) - $t).TotalSeconds -lt 8) { Start-Sleep -Milliseconds 200 }
        $second = ((Get-Date) - $t).TotalSeconds
        $after2 = @(& $kids)
        $first -lt 5 -and @($after1 | Where-Object { [string]$_.ExecutablePath -eq $sysCurl }).Count -eq 1 -and $second -lt 6 -and
            -not @($after2 | Where-Object { $_.Name -eq 'curl.exe' }).Count -and @($after2 | Where-Object { $_.Name -eq 'powershell.exe' }).Count -eq 1 -and
            (Test-Path "$sf.cancel") -and $st2.Seen -and @($st1.Killed).Count -eq 1 -and @($st2.Killed).Count -eq 1
    }
    finally {
        Stop-NimbusCancelWatch
        foreach ($k in @(& $kids)) { Stop-Process -Id ([int]$k.ProcessId) -Force -ErrorAction SilentlyContinue }
        Stop-Process -Id $root.Id -Force -ErrorAction SilentlyContinue
        Remove-Item "$sf.cancel" -Force -ErrorAction SilentlyContinue
    }
}
Check 'Cancel at the device: the waits of the boot image''s steps end on the cancel file (pause, retry pause, download, apply, DISM, extractor, the pack and join waits); first boot never watches' {
    $sf = Join-Path $ovDir 'wait-splash.json'; Remove-Item "$sf.cancel" -Force -ErrorAction SilentlyContinue
    $st = Start-NimbusCancelWatch -SplashFile $sf -ProcessId $PID -Kill @()
    try {
        $before = Test-NimbusCancelRequested
        [IO.File]::WriteAllText("$sf.cancel", 'esc')
        $t = Get-Date; $pause = Throws { Wait-NimbusSeconds 30 } 'Cancelled at the device'; $pauseTook = ((Get-Date) - $t).TotalSeconds
        $t = Get-Date; $retry = Wait-NimbusRetry -Seconds 30 -ApiBase 'https://127.0.0.1:1' -Reachable { param($b) $false }; $retryTook = ((Get-Date) - $t).TotalSeconds
        $kept = Test-Path "$sf.cancel"
    }
    finally { Stop-NimbusCancelWatch; Remove-Item "$sf.cancel" -Force -ErrorAction SilentlyContinue; & (Get-Module NimbusSteps) { $script:NimbusCancelFile = $null } }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')); $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1'))
    $fn = { param($n) [regex]::Match($src, "(?s)function $n\b.*?\n}").Value }
    $hits = @('Save-NimbusFileCurl', 'Save-NimbusFileCurlParallel', 'Save-NimbusFileParallel', 'Save-NimbusFile', 'Invoke-NimbusApply', 'Invoke-NimbusCancellableCommand', 'Invoke-NimbusExtractor',
        'Wait-NimbusProcessTree', 'Receive-NimbusPrefetch', 'Copy-NimbusOfflineWindows', 'Wait-NimbusAppPrestage', 'Wait-NimbusDriverPack', 'Wait-NimbusDomainCheck', 'Get-NimbusDomainJoinSecret', 'Invoke-StepWait', 'Wait-NimbusRetry' |
        Where-Object { (& $fn $_) -notmatch 'Test-NimbusCancelRequested|Assert-NimbusNotCancelled|Wait-NimbusSeconds' })
    -not $before -and $pause -and $pauseTook -lt 3 -and $retry -eq 'cancelled' -and $retryTook -lt 3 -and $kept -and -not $hits.Count -and
        (& $fn 'Add-NimbusDriversOffline') -match "Invoke-NimbusCancellableCommand 'Add-WindowsDriver'" -and
        $eng -match 'if \(\$phase -eq ''winpe'' -and \$Context\.SplashFile\) \{(?:\s*#[^\n]*|\s*\$control[^\n]*|\s*if \(\$Context\.(?:ApiBase|Variables)[^\n]*)*\s*try \{ \[void\]\(Start-NimbusCancelWatch' -and
        $eng -match '# Cancelled at the device: never tried again[^\n]*\n\s*if \(\$phase -eq ''winpe'' -and \(Test-NimbusCancelRequested\)\) \{ throw \}'
}
Check 'Cancelled in ServiceNow (laptop (81c): Cancel One, Cancel Batch with stopRunning): while the boot image''s steps run, the cancel watch asks GET job/{id}/control with the job''s token every NimbusControlCheckSeconds; only ServiceNow''s own word (cancelled) stops the work and ends the job as cancelled in ServiceNow; none, a refusal and the wait for IT (which asks itself) never do' {
    $d = Join-Path $ovDir 'sncancel'; New-Item -ItemType Directory -Force $d | Out-Null
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port
    # The stand-in service, on its own thread: it answers every call with the reply set here.
    $served = [hashtable]::Synchronized(@{ reply = '{"result":{"command":"none"}}'; code = 200; n = 0; auth = ''; line = ''; stop = $false })
    $sps = [PowerShell]::Create()
    [void]$sps.AddScript({
        param($l, $served)
        while (-not $served.stop) {
            if (-not $l.Pending()) { Start-Sleep -Milliseconds 50; continue }
            $c = $l.AcceptTcpClient(); $s = $c.GetStream(); $s.ReadTimeout = 5000
            $buf = New-Object byte[] 8192; $text = ''
            do { $n = $s.Read($buf, 0, $buf.Length); $text += [Text.Encoding]::ASCII.GetString($buf, 0, $n) } while ($n -gt 0 -and $text.IndexOf("`r`n`r`n") -lt 0)
            $served.n = [int]$served.n + 1; $served.line = ($text -split "`r`n")[0]; $served.auth = [regex]::Match($text, '(?im)^Authorization:\s*(.+?)\r?$').Groups[1].Value
            $body = [string]$served.reply; $code = [int]$served.code
            $out = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $(if ($code -eq 200) { '200 OK' } else { "$code Refused" })`r`nContent-Type: application/json`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n$body")
            $s.Write($out, 0, $out.Length); $s.Flush(); $c.Close()
        }
    }).AddArgument($l).AddArgument($served)
    $sh = $sps.BeginInvoke()
    $sf = Join-Path $d 'splash.json'; Remove-Item "$sf.cancel" -Force -ErrorAction SilentlyContinue
    try {
        $st = Start-NimbusCancelWatch -SplashFile $sf -ProcessId $PID -PollSeconds 0.25 -Kill @() -ControlUri "http://127.0.0.1:$port/api/x/v1/job/JOB1/control" -Token 'tok-1' -ControlSeconds 1
        # Imaging goes on while ServiceNow says none, and while it refuses (a 404).
        Start-Sleep -Seconds 3; $noneFile = Test-Path "$sf.cancel"; $noneN = [int]$served.n
        $served.code = 404; $served.reply = '{}'; Start-Sleep -Seconds 3; $refusedFile = Test-Path "$sf.cancel"
        # While the engine waits for IT the watch does not ask (the wait asks itself, so IT's answer is never taken from it).
        $st.ControlOff = $true; Start-Sleep -Milliseconds 1500; $n0 = [int]$served.n; Start-Sleep -Seconds 3; $offN = [int]$served.n - $n0; $st.ControlOff = $false
        $served.code = 200; $served.reply = '{"result":{"command":"cancelled"}}'
        $t = Get-Date; while (-not (Test-Path "$sf.cancel") -and ((Get-Date) - $t).TotalSeconds -lt 8) { Start-Sleep -Milliseconds 100 }
        $took = ((Get-Date) - $t).TotalSeconds
        $text = $(if (Test-Path "$sf.cancel") { [IO.File]::ReadAllText("$sf.cancel") } else { '' })
        $snSeen = [bool]$st.ServiceNowCancel
        Stop-NimbusCancelWatch
        $heard = Test-NimbusDeviceCancel $sf
        $ev = New-Object System.Collections.Generic.List[object]; $lines = New-Object System.Collections.Generic.List[string]; $screens = New-Object System.Collections.Generic.List[object]
        $ctx = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $true; Log = { param($m, $lv) }
            Event = { param($p, $s, $stt, $pc, $m, $dt) $ev.Add(@{ status = $stt; message = $m; data = $dt }) }.GetNewClosure()
            SplashLine = { param($x) $lines.Add($x) }.GetNewClosure(); Splash = { param($x) $screens.Add($x) }.GetNewClosure() }
        $r = Stop-NimbusDeviceCancel -Context $ctx -NextStepId 's3'
        # The next cancel at the device is the device's again (Esc writes 'esc').
        Set-Content "$sf.cancel" 'esc'; [void](Test-NimbusDeviceCancel $sf)
        $ctx2 = @{ SplashFile = $sf; IsWinPE = $false; Wiped = $false; Log = { param($m, $lv) }; Event = { param($p, $s, $stt, $pc, $m, $dt) } }
        $r2 = Stop-NimbusDeviceCancel -Context $ctx2 -NextStepId 's3'
    }
    finally {
        Stop-NimbusCancelWatch; $served.stop = $true; try { [void]$sps.EndInvoke($sh) } catch { }; $sps.Dispose(); $l.Stop()
        Remove-Item "$sf.cancel" -Force -ErrorAction SilentlyContinue; & (Get-Module NimbusSteps) { $script:NimbusCancelFile = $null }
    }
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1')); $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $wait = [regex]::Match($src, '(?s)function Wait-NimbusEngineIT\b.*?\n}').Value
    -not $noneFile -and $noneN -ge 2 -and -not $refusedFile -and $offN -eq 0 -and $took -lt 4 -and $text -match '"servicenow"\s*:\s*true' -and $snSeen -and $heard -and
        $served.line -eq 'GET /api/x/v1/job/JOB1/control HTTP/1.1' -and $served.auth -eq 'Bearer tok-1' -and
        $r.message -eq 'Cancelled in ServiceNow: Windows was already erased, so start the device again from Nimbus' -and $ctx.Cancelled -eq 'servicenow' -and
        @($ev | Where-Object { $_.status -eq 'cancelled' -and $_.data.cancelledAt -eq 'servicenow' }).Count -eq 1 -and $lines -contains 'Cancelled in ServiceNow' -and
        $screens[-1].subtitle -eq 'Cancelled in ServiceNow' -and $screens[-1].detail -match '^This job was cancelled in ServiceNow\. Windows was already erased' -and
        $r2.message -eq 'Cancelled at the device: before the wipe, nothing changed' -and $ctx2.Cancelled -eq 'device' -and
        (Get-NimbusDeviceCancelMessage $false 'servicenow') -eq 'Cancelled in ServiceNow: before the wipe, nothing changed' -and
        $eng -match [regex]::Escape("-ControlUri `$controlUri -Token ([string]`$Context.JobToken) -ControlSeconds `$controlSeconds") -and
        $wait -match 'ControlOff = \$true' -and $wait -match 'finally \{[^\n]*ControlOff = \$false'
}
#endregion

Check 'Ready watch logs (IMG0001341): every upload also sends first boot''s logs whole (the upload step ran before the connect screen and the restart) and Windows'' record of the restarts, read from the real event logs here' {
    $rwAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) ($rwAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)).Extent.Text }
    $send = & $fn 'Send-WatchLog'; $save = & $fn 'Save-WatchRestartEvents'; $data = & $fn 'Get-WatchEventData'
    $out = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-restarts-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.log')
    . ([scriptblock]::Create($data)); . ([scriptblock]::Create($save))
    Save-WatchRestartEvents $out
    $lines = @(Get-Content -LiteralPath $out); Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    # Real lines from this machine's System log (it has restarted within a day or it says so), each time, log, id, source, words. A log
    # name can have spaces ("Microsoft-Windows-User Profile Service/Operational": this check failed on 2026-12-01, the first day TESTPC had
    # such events in its last 30 hours).
    $shaped = @($lines | Where-Object { $_ -match '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \S.*? \d+ \S' }).Count -eq $lines.Count -or ($lines.Count -eq 1 -and $lines[0] -like 'No restart*')
    # The sign-in timing logs too (IMG0001342: 5 minutes of Please wait and Welcome before the connect screen), and a real boot's
    # timing parts from this machine's own event data when it has one.
    $boot = Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = 100 } -MaxEvents 1 -ErrorAction SilentlyContinue
    $parts = $(if ($boot) { Get-WatchEventData $boot 'MainPathBootTime', 'NoSuchValue', 'BootPostBootTime' } else { 'MainPathBootTime=1; BootPostBootTime=1' })
    $lines.Count -ge 1 -and $shaped -and $save -match '7043' -and $save -match '1074' -and $save -match "'Microsoft-Windows-Winlogon/Operational'; Id = 811, 812" -and
        $save -match "'Microsoft-Windows-GroupPolicy/Operational'; Id = 4000, 4001, 5326" -and $save -match "'Microsoft-Windows-User Profile Service/Operational'; Id = 1, 2, 67" -and
        $save -match "'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = \(100\.\.110\)" -and $save -match '7009, 7038, 1129, 1053, 1054, 1055, 5719' -and
        $parts -match '^MainPathBootTime=\d+; BootPostBootTime=\d+$' -and
        $send -match "-Filter 'firstboot-\*\.log'" -and $send -match "name = 'device-restart-events\.log'" -and $send -match 'name = \$fb\.Name'
}
Check 'Connect screen notes (IMG0001342): only the screen''s errors reach the job''s timeline; its plain notes (screen size, a cancel) stay in first boot''s log' {
    $fbAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'), [ref]$null, [ref]$null)
    $connect = ($fbAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Wait-FirstBootConnect' }, $true)).Extent.Text
    # The two writers' own formats, from the screen itself.
    $splash = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))
    $errFmt = $splash -match [regex]::Escape("`$text = '{0} {1} (line {2})' -f (Get-Date).ToString('HH:mm:ss'), `$ErrorRecord.Exception.Message, `$ErrorRecord.InvocationInfo.ScriptLineNumber")
    $noteFmt = $splash -match [regex]::Escape("-Value ('{0} {1}' -f (Get-Date).ToString('HH:mm:ss'), `$Text)")
    $err = '12:45:08 Cannot index into a null array. (line 812)'
    $notes = '12:45:08 Screen 1024 x 768 pixels (scale 1.25); the window covers it', '12:50:00 Cancel asked at the device (cancel file written)', '12:51:00 Screen 1920 x 1080 pixels (scale 1); the window covers it, window moved onto it'
    $errFmt -and $noteFmt -and (Test-NimbusViewerErrorLine $err) -and (Test-NimbusViewerErrorLine "$err  ") -and
        -not @($notes | Where-Object { Test-NimbusViewerErrorLine $_ }).Count -and -not (Test-NimbusViewerErrorLine '') -and
        $connect -match "if \(-not \(Test-NimbusViewerErrorLine \`$line\)\) \{ Write-FirstBootLog `"Connect screen note: \`$line`"; continue \}" -and
        $connect.IndexOf('Test-NimbusViewerErrorLine') -lt $connect.IndexOf('Send-FirstBootEvent ''firstboot'' $Arm.stepId ''info'' $null "Connect screen error: $line"')
}
Check 'Off-network hybrid start (IMG0001343 and 1344: Windows held the setup session about 4 minutes on the domain, after 4 minutes of steps): before any sign-in, on a domain member no domain controller answers, the start-up network wait is cut to 1 s once per job (put back at Ready) and, when the connect screen will be needed and the setup session is there, the session starts at once beside the steps; on the company network, off the domain, without the connect screen or without the session, no hand-over' {
    $fbAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) ($fbAst.Find({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $name }, $true)).Extent.Text }
    $away = & $fn 'Invoke-FirstBootAwayStart'; $remove = & $fn 'Remove-Kiosk'
    $fbText = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $saved = $global:NimbusFirstBoot
    # Each case with stand-ins for Windows: the domain, whether a domain controller answers, the plan's first sign-in, the setup session.
    $case = {
        # $AskedEarly, never $Early: the function under test has its own $early, and PowerShell's names ignore case.
        param([bool] $Domain, [bool] $Answers, [string] $FirstSignIn, [bool] $Kiosk, [int] $Runs = 1, [bool] $AskedEarly = $true)
        $st = @{ reg = @(); saved = 0; logs = @(); calls = @(); handed = @() }
        $steps = @([pscustomobject]@{ id = 's13'; type = 'drivers' }, [pscustomobject]@{ id = 's17v'; type = 'secure-client'; firstSignIn = $FirstSignIn })
        $global:NimbusFirstBoot = @{ Job = [pscustomobject]@{ plan = [pscustomobject]@{ steps = $steps }; kiosk = $(if ($Kiosk) { [pscustomobject]@{ registry = @() } } else { $null }) } }
        $RunTask = 'Nimbus First Boot'
        $sb = [scriptblock]::Create($away + @'

function Get-CimInstance { [pscustomobject]@{ PartOfDomain = $Domain; Domain = 'corp.contoso.com' } }
function Test-NimbusDomainAnswers([string] $d) { $Answers }
function Get-NimbusFirstSignInMode($Step) { [string]$Step.firstSignIn }
function Set-RegValue([string] $Path, [string] $Name, $Value, [string] $Type = 'DWord') { $st.reg += "$Path|$Name|$Value|$Type" }
function Save-Job { $st.saved++ }
function Write-FirstBootLog([string] $m, [string] $l) { $st.logs += $m }
function Clear-FirstBootPreLogon { $st.calls += 'clear-hook' }
function Enable-ScheduledTask { param($TaskName, $ErrorAction) $st.calls += "enable $TaskName" }
function Start-ScheduledTask { param($TaskName) $st.calls += "start $TaskName" }
function Start-Process { $st.calls += 'process' }
function Get-JobVariable([string] $Name, $Default) { if ($Name -eq 'NimbusAwayStartEarly' -and $AskedEarly) { 'true' } else { $Default } }
for ($i = 0; $i -lt $Runs; $i++) { $st.handed += [bool](Invoke-FirstBootAwayStart) }
'@)
        & $sb
        return $st
    }
    try {
        $home2 = & $case $true $false 'connect' $true 2
        $noConnect = & $case $true $false 'off' $true 1
        $noKiosk = & $case $true $false 'connect' $false 1
        $office = & $case $true $true 'connect' $true 1
        $entra = & $case $false $false 'connect' $true 1
        # Until its lab proof the early hand-over is on only where the task sequence asks (NimbusAwayStartEarly); the 1 s wait is on anyway.
        $notAsked = & $case $true $false 'connect' $true 1 $false
    }
    finally { $global:NimbusFirstBoot = $saved }
    $reg = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\System|GpNetworkStartTimeoutPolicyValue|1|DWord'
    $prelogon = $fbText.Substring($fbText.IndexOf("if (`$Mode -eq 'PreLogon') {`r`n    if (`$job.firstbootDone)"))
    $home2.reg.Count -eq 1 -and $home2.reg[0] -eq $reg -and $home2.saved -eq 1 -and ($home2.handed -join ',') -eq 'True,True' -and
        ($home2.calls -join ',') -eq 'clear-hook,enable Nimbus First Boot,start Nimbus First Boot,clear-hook,enable Nimbus First Boot,start Nimbus First Boot' -and
        $home2.logs[0] -like 'No domain controller of corp.contoso.com answers from this network and the connect screen will be needed: the setup session starts now*' -and
        $noConnect.reg.Count -eq 1 -and ($noConnect.handed -join ',') -eq 'False' -and -not $noConnect.calls.Count -and
        -not $noKiosk.reg.Count -and ($noKiosk.handed -join ',') -eq 'False' -and -not $noKiosk.calls.Count -and
        -not $office.reg.Count -and -not $office.calls.Count -and ($office.handed -join ',') -eq 'False' -and -not $entra.reg.Count -and -not $entra.calls.Count -and
        $notAsked.reg.Count -eq 1 -and ($notAsked.handed -join ',') -eq 'False' -and -not $notAsked.calls.Count -and
        # Before any sign-in only, right after the hook is armed again and before the SYSTEM splash starts; the setup session's removal
        # at Ready puts every recorded value back.
        $prelogon -match "Set-FirstBootPreLogon -Rearm\r?\n\s+if \(Invoke-FirstBootAwayStart\) \{ return \}\r?\n\}" -and
        $prelogon.IndexOf('Invoke-FirstBootAwayStart') -lt $prelogon.IndexOf("if (`$Mode -eq 'PreLogon') { Start-FirstBootViewer }") -and
        $away -notmatch 'gpupdate' -and
        $remove -match 'foreach \(\$r in @\(\$k\.registry\)\)' -and $remove -match 'Remove-ItemProperty -Path \$r\.path -Name \$r\.name'
}
Check 'Before the wipe, a laptop on its charger never waits for one (laptop (36b)): on AC by Win32_Battery''s status (2, 3, 6 to 9) or by root\wmi''s PowerOnline, read here for real' {
    $mAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\NimbusSteps.psm1'), [ref]$null, [ref]$null)
    $pre = $mAst.Find({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq 'Invoke-StepPreflight' }, $true).Extent.Text
    $online = $mAst.Find({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq 'Test-NimbusPowerOnline' }, $true).Extent.Text
    . ([scriptblock]::Create($online))
    $here = Test-NimbusPowerOnline
    $pre -match '\$onAc = \{ param\(\$b\) \(\[int\]\$b\.BatteryStatus -in 2, 3, 6, 7, 8, 9\) -or \(Test-NimbusPowerOnline\) \}' -and $here -is [bool] -and
        $online -match "Get-CimInstance -Namespace root\\wmi -ClassName BatteryStatus"
}
Check 'Connect screen timing (IMG0001342: about 5 minutes of Please wait and Welcome off the company network): Winlogon''s own events say where the time went, in order and in words; the stretch''s events are saved for the ready watch''s upload, read from the real logs here' {
    # IMG0001342's Winlogon events from 12:40:16 to 12:44:51 (the hand-over to the setup session), as the device logged them.
    $seq = @(
        @('12:40:16', 811, 'GPClient', 0), @('12:42:46', 812, 'GPClient', 0), @('12:42:46', 811, 'TermSrv', 0), @('12:42:46', 812, 'TermSrv', 0),
        @('12:42:48', 811, 'Profiles', 2), @('12:43:48', 812, 'Profiles', 2), @('12:43:48', 811, 'GPClient', 2), @('12:43:48', 812, 'GPClient', 2),
        @('12:43:48', 811, 'TermSrv', 2), @('12:43:48', 812, 'TermSrv', 2), @('12:43:48', 811, 'Sens', 2), @('12:43:48', 812, 'Sens', 2),
        @('12:44:48', 811, 'GPClient', 12), @('12:44:48', 812, 'GPClient', 12), @('12:44:48', 811, 'Sens', 12), @('12:44:48', 812, 'Sens', 12),
        @('12:44:51', 811, 'TermSrv', 14), @('12:44:51', 812, 'TermSrv', 14))
    $n = 0
    $recs = @($seq | ForEach-Object { $n++; [pscustomobject]@{ TimeCreated = [datetime]('2026-11-15 ' + $_[0]); Id = $_[1]; RecordId = $n
                Message = 'The winlogon notification subscriber <{0}> {1} handling the notification event ({2}).' -f $_[2], $(if ($_[1] -eq 811) { 'began' } else { 'finished' }), $_[3] } })
    $w = @(Get-NimbusWinlogonWaits ($recs | Sort-Object { Get-Random }))
    $text = Format-NimbusWinlogonWaits $w
    # A quick stretch (the shell start on: 3 s at most between events) says nothing.
    $quiet = Format-NimbusWinlogonWaits @(Get-NimbusWinlogonWaits @($recs | Where-Object { $_.TimeCreated -ge [datetime]'2026-11-15 12:44:48' }))
    # The real logs here: the stretch around this machine's last session start.
    $last = Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Winlogon/Operational'; Id = 811 } -MaxEvents 1 -ErrorAction SilentlyContinue
    $out = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-signin-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.log')
    $since = $(if ($last) { $last.TimeCreated.AddMinutes(-3) } else { (Get-Date).AddMinutes(-3) })
    $real = @(Save-NimbusSignInEvents -Since $since -Until $since.AddMinutes(6) -Path $out)
    # The path that failed on IMG0001343 ("Cannot convert System.Object[] to System.Double"): the saved waits straight into words,
    # each one a wait of its own; and a list inside a list still reads right.
    $realOk = $true; try { [void](Format-NimbusWinlogonWaits $real -MinSeconds 0) } catch { $realOk = $false }
    $realOk = $realOk -and -not @($real | Where-Object { $_ -is [array] -or $null -eq $_.PSObject.Properties['seconds'] }).Count
    $nested = Format-NimbusWinlogonWaits @(, @($w))
    $lines = @(Get-Content -LiteralPath $out); Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    $shaped = @($lines | Where-Object { $_ -match '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} \S.* \d+: ' }).Count -eq $lines.Count -or ($lines.Count -eq 1 -and $lines[0] -like 'No events from *')
    $fbAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) ($fbAst.Find({ param($a) $a -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -eq $name }, $true)).Extent.Text }
    $connect = & $fn 'Wait-FirstBootConnect'; $up = & $fn 'Send-FirstBootScreenUp'
    $w.Count -ge 3 -and $w[0].subscriber -eq 'GPClient' -and $w[0].event -eq 0 -and $w[0].seconds -eq 150 -and $w[1].subscriber -eq 'Profiles' -and $w[1].seconds -eq 60 -and
        $w[2].subscriber -eq '' -and $w[2].before -eq 'GPClient' -and $w[2].event -eq 12 -and $w[2].seconds -eq 60 -and
        $text -eq 'Group Policy at the session start 150 s; the user profile at sign-in 60 s; a pause before Group Policy at the shell start 60 s' -and
        $quiet -eq '' -and $lines.Count -ge 1 -and $shaped -and $realOk -and $nested -eq $text -and
        $connect -match 'if \(-not \$screenUpTold -and \(\$notesSeen -gt 0 -or \$errsSeen -gt \$errsAtStart\)\) \{ \$screenUpTold = \$true; Send-FirstBootScreenUp \$Arm \$runStart \}' -and
        $connect -match '\$runStart = \(Get-Process -Id \$PID -ErrorAction Stop\)\.StartTime' -and
        $up -match "'firstboot-signin-events-\{0\}\.log'" -and $up -match 'Save-NimbusSignInEvents -Since \$since -Until \$now -Path \$path' -and $up -match 'connectScreenMinutes = \$minutes'
}

#region Waits for a person (Nick, 2026-11-12: a device can sit off or asleep for hours at the connect screen)
Check 'Person waits: a refused control call (a lapsed token) never ends the connect screen or the dashboard setup, only cancelled or abort does; the wait for IT still ends after three refusals' {
    $k = Resolve-NimbusControl $null 401 0 -KeepWaiting
    foreach ($s in 403, 404, 410, 401, 401) { $k = Resolve-NimbusControl $null $s $k.refused -KeepWaiting }
    $c = Resolve-NimbusControl ([pscustomobject]@{ command = 'none'; state = 'cancelled' }) $null $k.refused -KeepWaiting
    $ab = Resolve-NimbusControl ([pscustomobject]@{ command = 'abort' }) $null 9 -KeepWaiting
    $sk = Resolve-NimbusControl ([pscustomobject]@{ command = 'skip' }) $null 9 -KeepWaiting
    $old = Resolve-NimbusControl $null 401 2
    $fbAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) ($fbAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)).Extent.Text }
    $connect = & $fn 'Wait-FirstBootConnect'; $dash = & $fn 'Wait-FirstBootDashboard'
    $fbText = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $attention = $fbText.Substring($fbText.IndexOf('# Needs attention: the splash stays up and the device waits for IT in ServiceNow.'))
    $attention = $attention.Substring(0, $attention.IndexOf("Write-FirstBootLog `"IT sent: `$command`""))
    # The log stays quiet: the first refusal, every 20th, and when ServiceNow answers again.
    $logged = New-Object System.Collections.Generic.List[string]
    $quiet = [scriptblock]::Create((& $fn 'Write-FirstBootRefusal') + "`r`nfunction Write-FirstBootLog([string] `$m, [string] `$l) { `$logged.Add(`$m) }`r`n" +
        'for ($i = 0; $i -lt 25; $i++) { Write-FirstBootRefusal ''connect screen'' $i ($i + 1) 401 }; Write-FirstBootRefusal ''connect screen'' 25 0 $null')
    & $quiet
    $k.command -eq 'none' -and $k.refused -eq 6 -and $c.command -eq 'cancelled' -and $ab.command -eq 'abort' -and $sk.command -eq 'skip' -and $old.command -eq 'cancelled' -and
        $connect -match 'Resolve-NimbusControl \$resp \$status \$refused -KeepWaiting' -and $dash -match 'Resolve-NimbusControl \$resp \$status \$refused -KeepWaiting' -and
        $attention -match 'Resolve-NimbusControl \$resp \$status \$refused' -and $attention -notmatch 'KeepWaiting' -and
        $logged.Count -eq 3 -and $logged[0] -like '*refused the control call during the connect screen (401, 1 in a row*' -and $logged[1] -like '*20 in a row*' -and $logged[2] -like '*answers the control call again*after 25 refusals*'
}
Check 'Person waits last while the token works (laptop (26) ASK 2): no fixed end; refusals keep the wait up for a day (Keep Waiting can bring the token back), an answer starts the count again, and only a full day of refusals ends it as a skip; the task has no time limit' {
    $t0 = [datetime]'2026-11-13T12:00:00Z'
    $st = @{ refusedSince = $null }
    $a = Update-NimbusPersonWait -State $st -Refused 0 -Now $t0                         # answered: nothing
    $aNone = $null -eq $st.refusedSince
    $b = Update-NimbusPersonWait -State $st -Refused 1 -Now $t0.AddHours(1)             # first refusal: the run starts
    $c = Update-NimbusPersonWait -State $st -Refused 900 -Now $t0.AddHours(24.9)        # 23.9 h of refusals: still waiting
    $d = Update-NimbusPersonWait -State $st -Refused 0 -Now $t0.AddHours(24.95)         # Keep Waiting: answered again
    $e = Update-NimbusPersonWait -State $st -Refused 1 -Now $t0.AddHours(30)            # a new run starts at 30 h
    $f = Update-NimbusPersonWait -State $st -Refused 800 -Now $t0.AddHours(53.9)        # 23.9 h into the new run
    $g = Update-NimbusPersonWait -State $st -Refused 801 -Now $t0.AddHours(54)          # a full day: over
    $never = @{ refusedSince = $null }; [void](Update-NimbusPersonWait -State $never -Refused 1 -Now $t0 -GraceHours 0)
    $h = Update-NimbusPersonWait -State $never -Refused 9999 -Now $t0.AddDays(30) -GraceHours 0
    # Days at the connect screen while ServiceNow answers never end it: 10 days of answers.
    $long = @{ refusedSince = $null }; $ok = $true
    for ($i = 0; $i -lt 240; $i++) { if ((Update-NimbusPersonWait -State $long -Refused 0 -Now $t0.AddHours($i)).lapsed) { $ok = $false } }
    $fbAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) ($fbAst.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)).Extent.Text }
    $connect = & $fn 'Wait-FirstBootConnect'; $dash = & $fn 'Wait-FirstBootDashboard'
    $wired = { param($t, $kind) $t -match '\$lapse = Update-NimbusPersonWait -State \$waitState -Refused \$refused -GraceHours \$graceHours' -and
        $t -match "(?s)if \(\`$lapse\.lapsed\) \{.{0,700}?$kind = 'lapsed'.{0,200}?return \`$null" -and $t -match "Get-JobVariable 'NimbusPersonWaitGraceHours' 24" -and
        $t.IndexOf('Stop-FirstBootJob $answer.command') -lt $t.IndexOf('$lapse = Update-NimbusPersonWait') }
    -not $a.lapsed -and $aNone -and -not $b.lapsed -and -not $c.lapsed -and $c.hours -eq 23.9 -and -not $d.lapsed -and
        -not $e.lapsed -and -not $f.lapsed -and $g.lapsed -and $g.hours -eq 24 -and -not $h.lapsed -and $ok -and
        (& $wired $connect 'firstSignIn') -and (& $wired $dash 'dashboardSetup') -and
        (New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours ([math]::Max(0, 0)))).ExecutionTimeLimit -eq 'PT0S'
}
#endregion

#region 2026-11-12 evening: full driver lists (28b), nothing after a cancel (28a), the drivers restart, Ready while BitLocker encrypts, learned drivers (29a)
# A fake pack: -Count driver files, each naming one present device.
function New-TestDriverPack([string] $Root, [int] $Count) {
    $infs = @(); $devs = @()
    for ($i = 1; $i -le $Count; $i++) {
        $d = Join-Path $Root ("Chipset\Intel\Dev{0:000}" -f $i); [void][IO.Directory]::CreateDirectory($d)
        $f = Join-Path $d ("iaLPSS2_{0:000}.inf" -f $i); $id = 'PCI\VEN_8086&DEV_{0:X4}' -f (0x9000 + $i)
        [IO.File]::WriteAllText($f, "[Version]`r`nProvider=Intel Corporation`r`nDriverVer=08/01/2024,30.100.2031.$i`r`n[Models.NTamd64]`r`n%D% = D_Inst, $id")
        $infs += $f; $devs += [pscustomobject]@{ name = "Intel(R) Serial IO I2C Host Controller - $i"; deviceId = "PCI\X$i"; hardwareId = "$id&SUBSYS_22861 7AA&REV_21"; ids = @("$id&SUBSYS_22861 7AA&REV_21", $id); code = 0 }
    }
    return @{ Infs = $infs; Devices = $devs }
}
Check 'Full driver lists (28b): a drivers list keeps up to 90,000 characters at first boot (all 150 rows here; 0.14.3 kept about 30), stays under 30,000 in the boot image whose start screens drop data over 32,000, and comes as driversLate when asked' {
    $root = Join-Path $ovDir 'cap-pack'; $p = New-TestDriverPack $root 150
    $fb = Get-NimbusDriverReport -Infs $p.Infs -Devices $p.Devices -Context @{ FirstBoot = $true } -Root $root
    $pe = Get-NimbusDriverReport -Infs $p.Infs -Devices $p.Devices -Context @{ Phase = 'winpe' } -Root $root
    $said = New-Object System.Collections.Generic.List[string]
    $late = Get-NimbusDriverReport -Infs $p.Infs -Devices $p.Devices -Context @{ FirstBoot = $true; Log = { param($m, $l) $said.Add($m) }.GetNewClosure() } -Root $root -Key 'driversLate'
    $peLen = (ConvertTo-Json -InputObject @($pe.drivers) -Depth 4 -Compress).Length
    @($fb.drivers).Count -eq 150 -and -not $fb.ContainsKey('driversOmitted') -and (ConvertTo-Json -InputObject @($fb.drivers) -Depth 4 -Compress).Length -gt 20000 -and
        $peLen -lt 30000 -and $pe.driversOmitted -gt 0 -and (@($pe.drivers).Count + $pe.driversOmitted) -eq 150 -and
        @($late.driversLate).Count -eq 150 -and -not $late.ContainsKey('drivers') -and $said.Count -eq 150 -and
        (Get-NimbusDriverRowsMaxChars @{ FirstBoot = $true }) -eq 90000 -and (Get-NimbusDriverRowsMaxChars @{ Phase = 'winpe' }) -eq 30000 -and (Get-NimbusDriverRowsMaxChars @{ Phase = 'winpe'; EventDataLimit = 131072 }) -eq 90000
}
Check 'Full driver lists (28b): every first boot event body stays under ServiceNow''s 131,072 characters: the longest list loses rows from its end (counted), a long message is cut, data that still does not fit goes as truncated' {
    $rows = @(1..1500 | ForEach-Object { [ordered]@{ device = "Intel(R) Serial IO I2C Host Controller - $_"; hardwareId = ('PCI\VEN_8086&DEV_{0:X4}&SUBSYS_22861 7AA&REV_21' -f $_); inf = "iaLPSS2_I2C_$_.inf"
                provider = 'Intel Corporation'; version = '30.100.2031.2 (2024-08-01)'; result = 'added'; infPath = "Chipset/Intel/SerialIO/Dev$_/iaLPSS2_I2C_$_.inf" } })
    $ev = @{ seq = 7; step = 's13'; status = 'succeeded'; percent = 70; message = ('x' * 5000); data = @{ name = 'pack'; drivers = @($rows[0..699]); driversLate = @($rows[700..1499]); problemDevices = @() } }
    [void](Limit-NimbusEventBody $ev)
    $len = (ConvertTo-Json -InputObject $ev -Depth 10 -Compress).Length
    $kept = @($ev.data.drivers).Count + @($ev.data.driversLate).Count; $omitted = [int]$ev.data.driversOmitted + [int]$ev.data.driversLateOmitted
    $small = @{ seq = 8; step = 's9'; status = 'succeeded'; message = 'ok'; data = @{ drivers = @($rows[0..9]) } }; [void](Limit-NimbusEventBody $small)
    $logged = New-Object System.Collections.Generic.List[string]
    $huge = @{ seq = 9; step = 's5'; status = 'info'; message = 'm'; data = @{ blob = ('y' * 200000) } }; [void](Limit-NimbusEventBody $huge -Log { param($m, $l) $logged.Add($m) }.GetNewClosure())
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $send = [regex]::Match($fb, '(?s)function global:Send-FirstBootEvent.*?\n}').Value
    $len -lt 131072 -and $len -gt 100000 -and $kept + $omitted -eq 1500 -and $omitted -gt 0 -and $ev.message.Length -eq 2006 -and $ev.message.EndsWith(' (cut)') -and
        @($small.data.drivers).Count -eq 10 -and -not $small.data.ContainsKey('driversOmitted') -and $huge.data.truncated -and $huge.data.chars -gt 200000 -and $logged.Count -eq 1 -and
        $send.IndexOf('Limit-NimbusEventBody $body') -gt 0 -and $send.IndexOf('Limit-NimbusEventBody $body') -lt $send.IndexOf('Outbox.Add($body)')
}
Check 'Cancel at the device (28a): the logs go up before the cancelled event, which is the last thing the job sends (ServiceNow ends the token with it); with the service not answering it goes at once without them' {
    $listener = New-Object System.Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), 0; $listener.Start(); $port = $listener.LocalEndpoint.Port
    try {
        $calls = New-Object System.Collections.Generic.List[string]
        $log = Join-Path $ovDir 'cancel-logs\engine.log'; [void][IO.Directory]::CreateDirectory((Split-Path $log)); Set-Content $log 'engine log'
        $c = @{ IsWinPE = $false; Wiped = $false; LogFile = $log; ApiBase = "https://127.0.0.1:$port"; Log = { param($m, $l) }
            Api = { param($m, $p, $b) $calls.Add("api $m $p"); @{ uploadUrl = 'https://127.0.0.1:1/logs/job?sig=x' } }.GetNewClosure()
            Event = { param($phase, $step, $status, $percent, $message, $data) $calls.Add("event $status") }.GetNewClosure() }
        $r = Stop-NimbusDeviceCancel -Context $c -NextStepId 's3'
        $first = ($calls -join ',') -eq 'api POST logsas,event cancelled' -and $r.data.Contains('logsSent')
    }
    finally { $listener.Stop() }
    $calls2 = New-Object System.Collections.Generic.List[string]
    $c2 = @{ IsWinPE = $false; Wiped = $true; LogFile = $log; ApiBase = 'https://127.0.0.1:1'; Log = { param($m, $l) }
        Api = { param($m, $p, $b) $calls2.Add("api $m $p"); @{ uploadUrl = 'https://127.0.0.1:1/x?sig=x' } }.GetNewClosure()
        Event = { param($phase, $step, $status, $percent, $message, $data) $calls2.Add("event $status") }.GetNewClosure() }
    $t = Get-Date; $r2 = Stop-NimbusDeviceCancel -Context $c2 -NextStepId 's9'
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $whole = [regex]::Match($src, '(?s)function Stop-NimbusDeviceCancel.*?\n}').Value
    # Two ways out (0.14.28): the undo before the wipe returns early; each sends its logs first and nothing after its cancelled event.
    $undoPart = [regex]::Match($whole, '(?s)if \(\$script:NimbusCancelUndo -and -not \$Context\.Wiped\) \{.*?return @\{ undo = \$true[^\n]*').Value
    $fn = $whole.Replace($undoPart, '')
    $first -and ($calls2 -join ',') -eq 'event cancelled' -and -not $r2.data.logsSent -and ((Get-Date) - $t).TotalSeconds -lt 10 -and $undoPart -and
        $fn.IndexOf('Invoke-StepLogUpload') -gt 0 -and $fn.IndexOf('Invoke-StepLogUpload') -lt $fn.IndexOf("'cancelled'") -and
        @([regex]::Matches($fn.Substring($fn.IndexOf("'cancelled'")), '\$Context\.(Api|Event)\b')).Count -eq 0 -and
        $undoPart.IndexOf('Invoke-StepLogUpload') -gt 0 -and $undoPart.IndexOf('Invoke-StepLogUpload') -lt $undoPart.IndexOf("'cancelled'") -and
        @([regex]::Matches($undoPart.Substring($undoPart.IndexOf("'cancelled'")), '\$Context\.(Api|Event)\b')).Count -eq 0
}
$rsPlan = @{ steps = @(@{ id = 's13'; type = 'drivers'; phase = 'firstboot' }, @{ id = 's13z'; type = 'wait'; disabled = $true }, @{ id = 's14'; type = 'restart'; phase = 'firstboot'; params = @{} },
        @{ id = 's15'; type = 'local-admin'; phase = 'firstboot' }, @{ id = 's16'; type = 'restart'; phase = 'firstboot'; params = @{} }) }
Check 'Drivers restart (Nick approved, 2026-11-12): skipped ("No restart needed: no driver asked for one") unless a driver asked (pnputil 3010), Windows waits for one or a device needs one (code 14); a hybrid join restart right after covers it; params.always and other restart steps as before' {
    $s14 = $rsPlan.steps[2]; $s16 = $rsPlan.steps[4]
    $ctx = { param($more) $c = @{ FirstBoot = $true; Plan = $rsPlan; DoneSteps = @() }; if ($more) { foreach ($k in $more.Keys) { $c[$k] = $more[$k] } }; $c }
    $none = Get-NimbusRestartStepDecision $s14 (& $ctx) -Devices @() -Pending { $false } -JoinFile (Join-Path $ovDir 'no-odj')
    $win = Get-NimbusRestartStepDecision $s14 (& $ctx) -Devices @() -Pending { $true } -JoinFile (Join-Path $ovDir 'no-odj')
    $dev = Get-NimbusRestartStepDecision $s14 (& $ctx) -Devices @([pscustomobject]@{ name = 'Intel Smart Sound'; code = 14 }, [pscustomobject]@{ name = 'Fine'; code = 0 }) -Pending { $false } -JoinFile (Join-Path $ovDir 'no-odj')
    $drv = Get-NimbusRestartStepDecision $s14 (& $ctx @{ DriversRestart = 'a driver asked for a restart (pnputil 3010)' }) -Devices @() -Pending { $false } -JoinFile (Join-Path $ovDir 'no-odj')
    $odj = Join-Path $ovDir 'odj.pending'; Set-Content $odj 'blob'
    $join = Get-NimbusRestartStepDecision $s14 (& $ctx) -Devices @() -Pending { $true } -JoinFile $odj
    $joinDone = Get-NimbusRestartStepDecision $s14 (& $ctx @{ DoneSteps = @('s15') }) -Devices @() -Pending { $true } -JoinFile $odj
    $always = Get-NimbusRestartStepDecision @{ id = 's14'; type = 'restart'; params = @{ always = $true } } (& $ctx) -Devices @() -Pending { $false } -JoinFile $odj
    $otherNo = Get-NimbusRestartStepDecision $s16 (& $ctx) -Devices @([pscustomobject]@{ name = 'x'; code = 14 }) -Pending { $false } -JoinFile $odj
    $otherYes = Get-NimbusRestartStepDecision $s16 (& $ctx) -Devices @() -Pending { $true } -JoinFile $odj
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $rs = [regex]::Match($src, '(?s)function Invoke-StepRestart.*?\n}').Value; $dr = [regex]::Match($src, '(?s)function Invoke-StepDrivers.*?\n}').Value
    -not $none.restart -and $none.message -eq 'No restart needed: no driver asked for one' -and $none.data.driversRestart -eq 'not-needed' -and
        $win.restart -and $win.message -like 'Restarting to finish the drivers: Windows is waiting for a restart*' -and
        $dev.restart -and $dev.message -like '*1 device starts only after a restart (Intel Smart Sound)' -and $drv.restart -and $drv.message -like '*pnputil 3010*' -and
        -not $join.restart -and $join.data.driversRestart -eq 'with-join-restart' -and $join.message -like 'No restart needed now:*domain join*' -and $joinDone.restart -and $always.restart -and
        -not $otherNo.restart -and $otherNo.message -eq 'No restart needed; nothing is waiting for one' -and $otherYes.restart -and $otherYes.message -eq 'Restarting; setup carries on after the restart' -and
        (Test-NimbusDriversRestartStep $s14 $rsPlan) -and -not (Test-NimbusDriversRestartStep $s16 $rsPlan) -and
        $rs -match '\$d = Get-NimbusRestartStepDecision \$Step \$Context' -and $rs -match 'if \(-not \$d\.restart\)' -and $dr -match "if \(\`$r\.RestartAfter\) \{ \`$Context\.DriversRestart ="
}
function Start-TestScriptToFile([string] $Body, [string] $Dir, [int[]] $Codes = @(0), [int] $Minutes = 2) {
    # A real script run to files, as Invoke-StepRunScript starts a BitLocker script in the background (Start-NimbusScriptRunToFile).
    $psi = New-Object Diagnostics.ProcessStartInfo "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
    $psi.Arguments = '-NoProfile -NonInteractive -Command "' + $Body + '"'
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    return Start-NimbusScriptRunToFile $psi 'Enable-CompanyBitLocker.ps1' $Minutes $Codes -Dir $Dir
}
function Invoke-PendingHarnessAt($h, $Items, [switch] $AtReady) {
    $Context = $h.Context; $vars = $h.Context.Variables; $eventPhase = 'firstboot'
    $pending = New-Object System.Collections.Generic.List[object]; foreach ($p in $Items) { $pending.Add($p) }
    . ([scriptblock]::Create($engFns))
    return (Complete-PendingSteps -AtReady:$AtReady)
}
$encrypting = { @{ ok = $true; done = $false; percent = 12.5; status = 'EncryptionInProgress'; protection = 'Off'; tpm = $true; text = 'BitLocker is 12.5% encrypted (EncryptionInProgress, protection Off, TPM protector)' } }
Check 'BitLocker state: on and encrypting means a TPM protector and protection on, or encryption past 0% (in progress or done); 0%, no TPM protector or an unreadable drive is not' {
    $tpm = @([pscustomobject]@{ KeyProtectorType = 'RecoveryPassword' }, [pscustomobject]@{ KeyProtectorType = 'Tpm' }); $rp = @([pscustomobject]@{ KeyProtectorType = 'RecoveryPassword' })
    $a = Get-NimbusBitLockerProgress -Volume ([pscustomobject]@{ EncryptionPercentage = 12.4; VolumeStatus = 'EncryptionInProgress'; ProtectionStatus = 'Off'; KeyProtector = $tpm })
    $b = Get-NimbusBitLockerProgress -Volume ([pscustomobject]@{ EncryptionPercentage = 0; VolumeStatus = 'FullyDecrypted'; ProtectionStatus = 'Off'; KeyProtector = $tpm })
    $c = Get-NimbusBitLockerProgress -Volume ([pscustomobject]@{ EncryptionPercentage = 30; VolumeStatus = 'EncryptionInProgress'; ProtectionStatus = 'Off'; KeyProtector = $rp })
    $d = Get-NimbusBitLockerProgress -Volume ([pscustomobject]@{ EncryptionPercentage = 100; VolumeStatus = 'FullyEncrypted'; ProtectionStatus = 'On'; KeyProtector = $tpm })
    $e = Get-NimbusBitLockerProgress -Volume ([pscustomobject]@{ EncryptionPercentage = 0; VolumeStatus = 'EncryptionInProgress'; ProtectionStatus = 'On'; KeyProtector = $tpm })
    $f = Get-NimbusBitLockerProgress -MountPoint 'Q:\no-such-volume'
    $a.ok -and -not $a.done -and $a.percent -eq 12.4 -and $a.tpm -and -not $b.ok -and -not $c.ok -and $d.ok -and $d.done -and $e.ok -and -not $f.ok -and -not $f.done
}
Check 'BitLocker at the ready check (Nick, 2026-11-12: "As long as its encrypted yes"): Ready once the drive is on and encrypting; the script runs on, handed to the ready watch; 0.14.3 waited for the script to end' {
    $h = New-PendingHarness; $h.Context.BitLockerProbe = $encrypting; $h.Context.HandOverFile = Join-Path $ovDir 'handed.json'
    $s = @{ id = 's17b'; type = 'run-script'; name = 'Turn on BitLocker'; params = @{} }
    $run = Start-TestScriptToFile 'Start-Sleep -Seconds 40; exit 0' (Join-Path $ovDir 'bl-run')
    $h.Context.BackgroundRuns = @{ s17b = $run }
    try {
        $t = Get-Date; $ok = Invoke-PendingHarnessAt $h @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly }) -AtReady; $took = ((Get-Date) - $t).TotalSeconds
        $done = @($h.Events | Where-Object { $_.step -eq 's17b' -and $_.status -eq 'succeeded' })
        $handed = @(foreach ($x in (Read-NimbusBackgroundApps $h.Context.HandOverFile)) { $x })
        $ok -and $took -lt 15 -and $done.Count -eq 1 -and $done[0].data.encrypting -and $done[0].data.readyBeforeScript -and $done[0].data.percent -eq 12.5 -and
            $done[0].message -like 'BitLocker is on and encrypting (12.5%, TPM protector): Ready does not wait*' -and ($h.Done -join ',') -eq 's17b' -and -not $h.Context.BackgroundRuns.ContainsKey('s17b') -and
            $handed.Count -eq 1 -and $handed[0].step -eq 's17b' -and [int]$handed[0].pid -eq $run.Process.Id -and (Test-NimbusHandedScriptRunning $handed[0]) -and $handed[0].codeFile -like '*bl-run\exitcode.txt'
    }
    finally { & taskkill.exe /PID $run.Process.Id /T /F 2>&1 | Out-Null }
}
Check 'BitLocker at the ready check: a script that ends before the drive is encrypting decides exactly as before (exit code, NIMBUS-SET); a restart''s wait, the end of a run and NimbusBitLockerWaitScript=true still wait for the script' {
    $notYet = { @{ ok = $false; done = $false; percent = 0; text = 'not yet' } }
    $s = @{ id = 's17b'; type = 'run-script'; name = 'Turn on BitLocker'; params = @{ retries = 0 } }
    $h = New-PendingHarness; $h.Context.BitLockerProbe = $notYet; $h.Context.HandOverFile = Join-Path $ovDir 'handed2.json'
    $h.Context.BackgroundRuns = @{ s17b = (Start-TestScriptToFile 'Start-Sleep -Seconds 2; Write-Output ''NIMBUS-SET BitLockerState=on''; exit 0' (Join-Path $ovDir 'bl-a')) }
    $ok = Invoke-PendingHarnessAt $h @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly }) -AtReady
    $a = @($h.Events | Where-Object { $_.status -eq 'succeeded' })[0]
    $h2 = New-PendingHarness; $h2.Context.BitLockerProbe = $notYet; $h2.Context.HandOverFile = Join-Path $ovDir 'handed2.json'
    $h2.Context.BackgroundRuns = @{ s17b = (Start-TestScriptToFile 'exit 5' (Join-Path $ovDir 'bl-b')) }
    $bad = Invoke-PendingHarnessAt $h2 @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly }) -AtReady
    $f = @($h2.Events | Where-Object { $_.status -eq 'failed' })
    $h3 = New-PendingHarness; $h3.Context.BitLockerProbe = $encrypting; $h3.Context.HandOverFile = Join-Path $ovDir 'handed2.json'
    $h3.Context.BackgroundRuns = @{ s17b = (Start-TestScriptToFile 'Start-Sleep -Seconds 3; exit 0' (Join-Path $ovDir 'bl-c')) }
    $restartWait = Invoke-PendingHarnessAt $h3 @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly })
    $c = @($h3.Events | Where-Object { $_.status -eq 'succeeded' })[0]
    $h4 = New-PendingHarness; $h4.Context.BitLockerProbe = $encrypting; $h4.Context.HandOverFile = Join-Path $ovDir 'handed2.json'; $h4.Context.Variables.NimbusBitLockerWaitScript = 'true'
    $h4.Context.BackgroundRuns = @{ s17b = (Start-TestScriptToFile 'Start-Sleep -Seconds 3; exit 0' (Join-Path $ovDir 'bl-d')) }
    $optOut = Invoke-PendingHarnessAt $h4 @(@{ step = $s; handler = 'Invoke-TestBitLockerStep'; friendly = $blFriendly }) -AtReady
    $d = @($h4.Events | Where-Object { $_.status -eq 'succeeded' })[0]
    $eng = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusEngine.ps1')); $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $runFn = [regex]::Match($src, '(?s)function Invoke-StepRunScript.*?\n}').Value
    $ok -and $a.data.exitCode -eq 0 -and -not $a.data.encrypting -and $h.Context.Variables['BitLockerState'] -eq 'on' -and -not (Test-Path (Join-Path $ovDir 'bl-a')) -and
        -not $bad -and $f.Count -eq 1 -and $f[0].message -like 'Step s17b failed: Enable-CompanyBitLocker.ps1 exited 5*' -and
        $restartWait -and $c.data.exitCode -eq 0 -and -not $c.data.encrypting -and $optOut -and $d.data.exitCode -eq 0 -and -not $d.data.encrypting -and
        -not (Test-Path (Join-Path $ovDir 'handed2.json')) -and
        @([regex]::Matches($eng, [regex]::Escape('-not (Complete-PendingSteps -AtReady)'))).Count -eq 1 -and @([regex]::Matches($eng, [regex]::Escape('if ($pending.Count -and -not (Complete-PendingSteps))'))).Count -eq 2 -and
        $runFn -match "if \(\`$inBackground -and \(Test-NimbusBitLockerScriptStep \`$Step\)\) \{ \`$run = Start-NimbusScriptRunToFile"
}
Check 'BitLocker after Ready: the ready watch says how the script ended (a failure is a warning with its exit code, never silent), "BitLocker 100% encrypted" once the drive is, or the percent at the end; keys masked, its output removed once read; first boot waits for it before a restart' {
    $key = '123456-234567-345678-456789-567890-678901-789012-890123'
    $mk = { param($n, $code, $out) $d = Join-Path $ovDir "watch-$n"; [void][IO.Directory]::CreateDirectory($d)
        if ($null -ne $code) { Set-Content (Join-Path $d 'exitcode.txt') "$code" }; Set-Content (Join-Path $d 'out.txt') $out
        [pscustomobject]@{ step = 's17b'; name = 'Enable-CompanyBitLocker.ps1'; pid = 999999; processStart = $null; started = (Get-Date).ToUniversalTime().AddMinutes(-3).ToString('o'); timeoutMinutes = 15
            codes = @(0, 3010); outFile = (Join-Path $d 'out.txt'); codeFile = (Join-Path $d 'exitcode.txt'); dir = $d; mountPoint = 'C:' } }
    $ev = New-Object System.Collections.Generic.List[object]; $lines = New-Object System.Collections.Generic.List[string]
    $send = { param($s, $m, $st, $d) $ev.Add(@{ status = $s; message = $m; step = $st; data = $d }) }.GetNewClosure(); $log = { param($m) $lines.Add($m) }.GetNewClosure()
    $w1 = @{ entry = (& $mk 'ok' 0 "Recovery password: $key`r`nNIMBUS-SET BitLockerState=on"); scriptDone = $false; encDone = $false }
    $r1 = Update-NimbusBitLockerWatch -W $w1 -Send $send -Log $log -Probe { @{ done = $false; percent = 40 } }
    $r1b = Update-NimbusBitLockerWatch -W $w1 -Send $send -Log $log -Probe { @{ done = $true; percent = 100 } }
    $w2 = @{ entry = (& $mk 'bad' 5 'No ready TPM'); scriptDone = $false; encDone = $true }; [void](Update-NimbusBitLockerWatch -W $w2 -Send $send -Log $log)
    $w3 = @{ entry = (& $mk 'gone' $null ''); scriptDone = $false; encDone = $true }; [void](Update-NimbusBitLockerWatch -W $w3 -Send $send -Log $log)
    $run = Start-TestScriptToFile 'Start-Sleep -Seconds 4; exit 0' (Join-Path $ovDir 'watch-run')
    $live = [pscustomobject]@{ step = 's17b'; name = 'Enable-CompanyBitLocker.ps1'; pid = $run.Process.Id; processStart = $run.ProcessStart.ToUniversalTime().ToString('o'); started = (Get-Date).ToUniversalTime().ToString('o')
        timeoutMinutes = 2; codes = @(0); outFile = $run.OutFile; codeFile = $run.CodeFile; dir = $run.Dir; mountPoint = 'C:' }
    $w4 = @{ entry = $live; scriptDone = $false; encDone = $false }
    $r4 = Update-NimbusBitLockerWatch -W $w4 -Send $send -Log $log -Probe { @{ done = $false; percent = 60 } }
    $evBefore = $ev.Count
    [void](Update-NimbusBitLockerWatch -W $w4 -Send $send -Log $log -Probe { @{ done = $false; percent = 60 } } -Final)
    $file = Join-Path $ovDir 'handed-wait.json'; Add-NimbusBackgroundApp -File $file -Entry ([ordered]@{ step = 's17b'; name = 'x'; pid = $run.Process.Id; processStart = $live.processStart; started = $live.started; timeoutMinutes = 2; codeFile = $run.CodeFile })
    $onWait = @{ n = 0 }
    $t = Get-Date; $waited = Wait-NimbusHandedScripts -File $file -PollSeconds 0.5 -OnWait { $onWait.n++ }.GetNewClosure(); $tookWait = ((Get-Date) - $t).TotalSeconds
    $after = Wait-NimbusHandedScripts -File $file -PollSeconds 0.5 -OnWait { $onWait.n++ }.GetNewClosure()
    $rw = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusReadyWatch.ps1')); $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $m = @($ev | ForEach-Object { $_.message })
    -not $r1 -and $r1b -and $m[0] -eq 'Enable-CompanyBitLocker.ps1 finished after Ready: exited 0; set BitLockerState=on' -and $ev[0].data.bitlockerScript -eq 'ok' -and $ev[0].step -eq 's17b' -and
        $m[1] -eq 'BitLocker 100% encrypted' -and $ev[1].data.bitlocker -eq 'encrypted' -and -not (Test-Path $w1.entry.dir) -and
        $m[2] -like 'Warning: Enable-CompanyBitLocker.ps1 exited 5 after Ready: No ready TPM*' -and $ev[2].data.warning -and $ev[2].data.exitCode -eq 5 -and $ev[2].data.bitlockerScript -eq 'failed' -and
        $m[3] -like 'Warning: Enable-CompanyBitLocker.ps1 stopped after Ready without an exit code*' -and $ev[3].data.warning -and
        -not $r4 -and $evBefore -eq 4 -and $m[4] -like 'Warning: Enable-CompanyBitLocker.ps1 still runs at the end of the ready watch*' -and $m[5] -like 'BitLocker 60% encrypted at the end of the ready watch*' -and
        -not @($lines | Where-Object { $_ -match [regex]::Escape($key) }).Count -and @($lines | Where-Object { $_ -match 'BitLocker recovery key' }).Count -eq 1 -and
        $waited -eq 1 -and $tookWait -ge 1 -and $tookWait -lt 30 -and $after -eq 0 -and $onWait.n -eq 1 -and
        $rw -match [regex]::Escape('@(foreach ($blEntry in (Read-NimbusBackgroundApps $blFile)) { @{ entry = $blEntry;') -and $rw -match [regex]::Escape('-Probe { & $blTick | Out-Null; Get-NimbusIntuneSync }') -and $rw -match [regex]::Escape('Start-Sleep -Seconds 15; & $blTick;') -and
        $rw -match [regex]::Escape('& $blTick -Final') -and $rw -match [regex]::Escape('$readyAt.AddMinutes($blMinutes)') -and
        @([regex]::Matches($fb, '(?s)Wait-NimbusHandedScripts[^\n]*\n(?:[^\n]*\n){0,3}\s*(?:if \(\$restartWhy\) \{[^\n]*\n\s*Write-FirstBootLog[^\n]*\n\s*)?Restart-Computer')).Count -eq 2
}
Check 'Learned drivers (29a): each row says where its file is in the pack (infPath, forward slashes; none for the boot image''s own); drivers installed after Windows started go as driversLate on the drivers step and the ready check ([] when none)' {
    $root = Join-Path $ovDir 'learn-pack'; $d = Join-Path $root 'Audio\Realtek\x64'; [void][IO.Directory]::CreateDirectory($d)
    Set-Content "$d\HDXRT.inf" "[Version]`r`nProvider=Realtek`r`n[Models.NTamd64]`r`n%A% = A_Inst, HDAUDIO\FUNC_01&VEN_10EC&DEV_0257" -Encoding ASCII
    $bootDir = Join-Path $ovDir 'learn-boot'; [void][IO.Directory]::CreateDirectory($bootDir)
    Set-Content "$bootDir\e1d.inf" "[Version]`r`nProvider=Intel`r`n[Models.NTamd64]`r`n%E% = E_Inst, PCI\VEN_8086&DEV_15BE" -Encoding ASCII
    $devs = @([pscustomobject]@{ name = 'Realtek Audio'; deviceId = 'HDAUDIO\C'; hardwareId = 'HDAUDIO\FUNC_01&VEN_10EC&DEV_0257'; ids = @('HDAUDIO\FUNC_01&VEN_10EC&DEV_0257'); code = 28 },
        [pscustomobject]@{ name = 'Intel Ethernet'; deviceId = 'PCI\A'; hardwareId = 'PCI\VEN_8086&DEV_15BE'; ids = @('PCI\VEN_8086&DEV_15BE'); code = 0 })
    $rows = New-NimbusDriverRows -Infs @("$d\HDXRT.inf", "$bootDir\e1d.inf") -Devices $devs -Root $root
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1'))
    $run = [regex]::Match($src, '(?s)function Invoke-NimbusDriversRun.*?\n}').Value; $wrap = [regex]::Match($src, '(?s)function Invoke-StepDrivers.*?\n}').Value
    $gate = [regex]::Match($src, '(?s)function Invoke-StepGate.*?\n}').Value
    $rows.Count -eq 2 -and $rows[0].infPath -eq 'Audio/Realtek/x64/HDXRT.inf' -and -not $rows[1].Contains('infPath') -and
        $run -match [regex]::Escape("-Results `$cu.results -Root `$expanded -Key 'driversLate'") -and @([regex]::Matches($run, '-Root \$(x|expanded)\b')).Count -ge 6 -and
        $wrap -match [regex]::Escape("if (-not `$r.Data.Contains('driversLate')) { `$r.Data.driversLate = @() }") -and
        $gate -match [regex]::Escape("`$lateRows = @{ driversLate = @() }") -and $gate -match [regex]::Escape("-Root (Join-Path `$drivers 'expanded') -Key 'driversLate'") -and
        $gate -match [regex]::Escape('foreach ($k in $lateRows.Keys) { $data[$k] = $lateRows[$k] }') -and (ConvertTo-Json @{ driversLate = @() } -Compress) -eq '{"driversLate":[]}'
}
Check 'Learned drivers (29a): the plan''s driverPack.learned files go into Windows offline with the matched ones, once each; missing, outside the pack or not an .inf count as missing and are logged; absent or empty changes nothing' {
    $root = Join-Path $ovDir 'learn2'; foreach ($p in 'Chipset\a.inf', 'Audio\Intel\b.inf', 'Audio\Intel\c.inf', 'readme.txt') { $f = Join-Path $root $p; [void][IO.Directory]::CreateDirectory((Split-Path $f)); Set-Content $f 'x' }
    Set-Content (Join-Path $ovDir 'evil.inf') 'x'
    $match = @("$root\Chipset\a.inf")
    $l = Add-NimbusLearnedInfs -Match $match -Learned @('Audio/Intel/b.inf', 'chipset/A.INF', 'Audio/Intel/missing.inf', '../evil.inf', 'Audio/Intel/b.inf', 'C:/Windows/inf/x.inf', 'readme.txt', '') -Root $root
    $said = New-Object System.Collections.Generic.List[string]; $ctx = @{ Log = { param($m, $lv) $said.Add($m) }.GetNewClosure() }
    $none = Use-NimbusLearnedInfs $match ([pscustomobject]@{ name = 'p'; url = 'https://x/p.exe' }) $root $ctx
    $empty = Use-NimbusLearnedInfs $match ([pscustomobject]@{ name = 'p'; learned = @() }) $root $ctx
    $quiet = $said.Count
    $used = Use-NimbusLearnedInfs $match ([pscustomobject]@{ name = 'p'; learned = @('Audio/Intel/b.inf', 'Audio/Intel/c.inf', 'gone/x.inf') }) $root $ctx
    $src = [IO.File]::ReadAllText((Join-Path $repo 'engine\NimbusSteps.psm1')); $run = [regex]::Match($src, '(?s)function Invoke-NimbusDriversRun.*?\n}').Value
    $uses = @([regex]::Matches($run, 'Use-NimbusLearnedInfs \$match \$pack \$(x|expanded) \$Context; \$match = @\(\$learnedUse\.infs\)')).Count
    $iUse = $run.LastIndexOf('Use-NimbusLearnedInfs'); $iLate = $run.LastIndexOf("Variables['NimbusDriversLate']"); $iAdd = $run.LastIndexOf('Add-NimbusDriversOffline (@($match)')
    ($l.infs -join '|') -eq ("$root\Chipset\a.inf|" + [IO.Path]::GetFullPath("$root\Audio\Intel\b.inf")) -and $l.added -eq 1 -and $l.already -eq 2 -and $l.missing -eq 4 -and
        ($none.infs -join '|') -eq ($match -join '|') -and $none.data.Count -eq 0 -and ($empty.infs -join '|') -eq ($match -join '|') -and $quiet -eq 0 -and
        @($used.infs).Count -eq 3 -and $used.data.learned.added -eq 2 -and $used.data.learned.missing -eq 1 -and $said.Count -eq 1 -and $said[0] -like 'Learned drivers for this model and pack: 2 of 3 added from the learned list, 0 matched already, 1 missing from this pack' -and
        $uses -eq 2 -and $iUse -lt $iLate -and $iLate -lt $iAdd -and @([regex]::Matches($run, [regex]::Escape('$drvRows = Add-NimbusData $drvRows $learnedUse.data'))).Count -eq 2
}
function global:Invoke-TestBgStep($Step, $Context) {
    # A BitLocker-named step started in the background: it exits with Context.BgExit (a file run, as Invoke-StepRunScript starts one).
    if (-not ($Context.BackgroundRuns -is [hashtable])) { $Context.BackgroundRuns = @{} }
    $Context.BackgroundRuns[[string]$Step.id] = Start-TestScriptToFile "exit $([int]$Context.BgExit)" (Join-Path $Context.BgDir ([guid]::NewGuid().ToString('N')))
    return @{ Pending = $true; Message = 'started in the background'; Data = @{ background = $true } }
}
function global:Invoke-TestGateStep($Step, $Context) { return @{ Message = 'Every ready check passed'; Data = @{} } }
Check 'A background step failing for good at the ready check (IMG0001306): the job stops AT it (its own failed event, data.failedStep on the step-less failure), never a failed event for the ready check; Skip passes only it and Retry runs it again, and the ready check then runs in full' {
    # A copy of the engine (it imports its module afresh each run) with the test's handlers: a background step, and a ready check that
    # passes (the real one needs a device being imaged). First boot's start touches nothing here: no enrollment package, no Intune sync.
    $eng = Join-Path $ovDir 'eng-copy'; [void][IO.Directory]::CreateDirectory($eng)
    Copy-Item (Join-Path $repo 'engine\*.ps1'), (Join-Path $repo 'engine\*.psm1'), (Join-Path $repo 'engine\engine.json') $eng
    $msrc = [IO.File]::ReadAllText("$eng\NimbusSteps.psm1"); $esrc = [IO.File]::ReadAllText("$eng\Invoke-NimbusEngine.ps1")
    $hook = 'function Get-NimbusStepHandler([string] $Type)'; $enr = 'try { $enrolled = Invoke-NimbusPendingEnrollment $Context;'; $sync = 'if (-not (Get-NimbusIntuneSync).synced) { Start-NimbusIntuneSync }'
    if ($msrc.IndexOf($hook) -lt 0 -or $esrc.IndexOf($enr) -lt 0 -or $esrc.IndexOf($sync) -lt 0) { throw 'The engine copy could not be prepared' }
    [IO.File]::WriteAllText("$eng\NimbusSteps.psm1", $msrc.Replace($hook, "`$script:Handlers['test-bg'] = 'Invoke-TestBgStep'; `$script:Handlers['gate'] = 'Invoke-TestGateStep'`r`n$hook"), (New-Object Text.UTF8Encoding $true))
    [IO.File]::WriteAllText("$eng\Invoke-NimbusEngine.ps1", $esrc.Replace($enr, 'try { $enrolled = $null;').Replace($sync, 'if ($false) { }'), (New-Object Text.UTF8Encoding $true))
    $copyScript = Join-Path $eng 'Invoke-NimbusEngine.ps1'
    try {
        $run = {
            param([string[]] $Done, [int] $Exit)
            $c = New-SplashContext @(@{ id = 's17b'; type = 'test-bg'; name = 'Turn on BitLocker'; phase = 'firstboot'; params = @{ retries = 0 } },
                @{ id = 's18'; type = 'gate'; name = 'Ready check'; phase = 'firstboot'; params = @{ retries = 0 } })
            $c.Phase = 'firstboot'; $c.FirstBoot = $true; $c.DeferFinish = $true; $c.DoneSteps = @($Done); $c.ApiBase = 'https://127.0.0.1:1'
            $c.Variables = @{ NimbusAutoRetrySeconds = '0' }; $c.BgExit = $Exit; $c.BgDir = Join-Path $ovDir 'bg-runs'
            $c.BitLockerProbe = { @{ ok = $false; percent = 0; text = 'not encrypting' } }; $c.HandOverFile = Join-Path $ovDir 'bg-handed.json'
            $c.Ok = @(& $copyScript -Context $c)[-1]
            $c
        }
        $f = & $run @() 1
        # The steps' own events (heartbeats left out), then the step-less failure that puts the job in Needs attention.
        $steps = { param($c) (@($c.Events | Where-Object { $_.step -and $_.status -ne 'progress' } | ForEach-Object { "$($_.step) $($_.status)" }) -join ',') }
        $said = & $steps $f
        $stop = @($f.Events | Where-Object { $_.status -eq 'failed' -and -not $_.step })
        $first = $f.Ok -eq $false -and $said -eq 's17b started,s17b info,s18 started,s17b failed,s18 info' -and $f.FailedStepId -eq 's17b' -and
            $stop.Count -eq 1 -and $stop[0].data.failedStep -eq 's17b' -and -not @($f.Events | Where-Object { $_.step -eq 's18' -and $_.status -eq 'failed' }).Count -and
            @($f.Events | Where-Object { $_.step -eq 's18' -and $_.status -eq 'info' })[0].data.waitedFor -eq 's17b'
        # Skip (first boot marks the failed step done): BitLocker is passed, the ready check runs in full.
        $s = & $run @('s17b') 1
        $skip = $s.Ok -and (& $steps $s) -eq 's18 started,s18 succeeded'
        # Retry: BitLocker runs again (it works this time), then the ready check in full.
        $r = & $run @() 0
        $retry = $r.Ok -and (& $steps $r) -eq 's17b started,s17b info,s18 started,s17b succeeded,s18 succeeded'
        $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
        $first -and $skip -and $retry -and $fb -match [regex]::Escape("if (`$command -eq 'skip' -and `$context.FailedStepId) { & `$context.OnStepDone `$context.FailedStepId }")
    }
    finally { Import-Module (Join-Path $repo 'engine\NimbusSteps.psm1') -Force -Global }
}
#endregion
Remove-Item $ovDir -Recurse -Force -ErrorAction SilentlyContinue

#region 2026-11-13: state files swap in first time, the boot image's event data, the setup session's shell without VBScript
function Get-ScriptFunction([string] $File, [string] $Name) {
    # A function from a script (not a module) as text, defined here rather than globally.
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo $File), [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and ($n.Name -replace '^global:', '') -eq $Name }, $true)
    if (-not $fn) { throw "$Name is not in $File" }
    return ($fn.Extent.Text -replace '^function global:', 'function ')
}
Check 'State file swap (Save-NimbusStateFile in the boot image, Save-FirstBootStateFile at first boot): a save over the old file swaps in first time, with no retry wait and no last-resort move ([IO.File]::Replace with a $null backup path always threw in PowerShell 5.1, which passes it as an empty path); a first save (no file yet) too; nothing in the repo passes $null as the backup' {
    $dir = Join-Path $env:TEMP ('nimbus-swap-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path $dir | Out-Null
    # Stand-ins that count the retry wait and the last-resort move.
    function Start-Sleep { $script:swapWaits++ }
    function Move-Item { $script:swapMoves++ }
    $seen = @()
    try {
        foreach ($src in @(@('boot\bootstrap\Start-Nimbus.ps1', 'Save-NimbusStateFile'), @('engine\Invoke-NimbusFirstBoot.ps1', 'Save-FirstBootStateFile'))) {
            . ([scriptblock]::Create((Get-ScriptFunction $src[0] $src[1])))
            $f = Join-Path $dir "$($src[1]).json"
            $script:swapWaits = 0; $script:swapMoves = 0
            & $src[1] '{"n":1}' $f
            $first = '{0},{1},{2}' -f $script:swapWaits, $script:swapMoves, [IO.File]::ReadAllText($f).Trim()
            & $src[1] '{"n":2}' $f
            $seen += '{0}|{1},{2},{3},{4}' -f $first, $script:swapWaits, $script:swapMoves, [IO.File]::ReadAllText($f).Trim(), (Test-Path "$f.tmp")
        }
    }
    finally { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }
    $nullBackup = @(Get-ChildItem $repo -Recurse -File -Include *.ps1, *.psm1 | Where-Object { $_.FullName -notlike (Join-Path $repo 'servicenow\*') } |
            Where-Object { [IO.File]::ReadAllText($_.FullName) -match '::Replace\([^)\r\n]*,\s*\$null\s*\)' } | ForEach-Object { $_.FullName.Substring($repo.Length + 1) })
    if ($nullBackup.Count) { throw "Replace with a `$null backup in: $($nullBackup -join ', ')" }
    ($seen -join ' / ') -eq '0,0,{"n":1}|0,0,{"n":2},False / 0,0,{"n":1}|0,0,{"n":2},False'
}
Check 'Event data in the boot image (ServiceNow takes a body up to 131,072 characters, a drivers list up to 100,000): the bootstrap keeps data up to 120,000 characters (it dropped all over 32,000) and drops it over that; it passes that limit to the engine (EventDataLimit), so a drivers list keeps up to 90,000 there as at first boot; with a cut message the whole body stays under 131,072; a bootstrap that passes no limit still gets lists under 30,000' {
    $bootPath = Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'
    $ast = [Management.Automation.Language.Parser]::ParseFile($bootPath, [ref]$null, [ref]$null)
    $init = $ast.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$global:Nimbus' }, $true)
    $pair = @($init.Right.Expression.KeyValuePairs | Where-Object { $_.Item1.Extent.Text -eq 'EventDataLimit' })
    $limit = $(if ($pair.Count) { [int]$pair[0].Item2.Extent.Text } else { $null })
    $engineRun = Get-ScriptFunction 'boot\bootstrap\Start-Nimbus.ps1' 'Invoke-Engine'
    . ([scriptblock]::Create((Get-ScriptFunction 'boot\bootstrap\Start-Nimbus.ps1' 'Send-NimbusEvent')))
    function Confirm-NimbusSplash { }
    function Send-NimbusBootOutbox { }
    $saved = $global:Nimbus
    try {
        $global:Nimbus = @{ Seq = 0; Outbox = New-Object System.Collections.Generic.List[object]; EventDataLimit = $limit }
        # The engine's context as the bootstrap's Invoke-Engine builds it in the boot image.
        $ctx = @{ Phase = 'winpe'; IsWinPE = $true; EventDataLimit = $global:Nimbus.EventDataLimit }
        # A drivers list as Get-NimbusDriverReport keeps it: 200 rows (ServiceNow lists at most 200), long enough (about 680 characters
        # each) that the characters bind.
        $rows = @(1..200 | ForEach-Object { [ordered]@{ device = "Intel(R) Serial IO I2C Host Controller - $_"; hardwareId = ('PCI\VEN_8086&DEV_{0:X4}&SUBSYS_22861 7AA&REV_21' -f $_)
                    inf = "iaLPSS2_I2C_$_.inf"; provider = 'Intel Corporation'; version = '30.100.2031.2 (2024-08-01)'; result = 'added'; infPath = ('Chipset/Intel/SerialIO/' + ('Long folder name/' * 25) + "iaLPSS2_I2C_$_.inf") } })
        $rep = Limit-NimbusRows $rows -MaxChars (Get-NimbusDriverRowsMaxChars $ctx)
        $listLen = (ConvertTo-Json -InputObject @($rep.rows) -Depth 4 -Compress).Length
        Send-NimbusEvent 'winpe' 's9' 'succeeded' 70 ('x' * 5000) @{ name = 'Lenovo pack'; drivers = @($rep.rows); driversOmitted = $rep.omitted; problemDevices = @() }
        Send-NimbusEvent 'winpe' 's9' 'info' $null ('m' * 3000) @{ blob = ('y' * 119900) }
        Send-NimbusEvent 'winpe' 's9' 'info' $null 'too big' @{ blob = ('y' * 120100) }
        # Not @() over the list: PowerShell throws "Argument types do not match" for that here.
        $ev = $global:Nimbus.Outbox.ToArray()
        $lens = @($ev | ForEach-Object { (ConvertTo-Json -InputObject $_ -Depth 10 -Compress).Length })
    }
    finally { $global:Nimbus = $saved }
    if ($ev[0].data.dropped) { throw "The drivers event ($listLen characters of drivers) lost its data in the bootstrap" }
    $limit -eq 120000 -and $engineRun -match 'EventDataLimit\s*=\s*\$global:Nimbus\.EventDataLimit' -and
        $listLen -gt 80000 -and $listLen -le 90000 -and $rep.omitted -gt 0 -and @($ev[0].data.drivers).Count -eq @($rep.rows).Count -and
        $ev[0].message.Length -eq 2006 -and $lens[0] -lt 131072 -and $ev[1].data.blob.Length -eq 119900 -and $lens[1] -lt 131072 -and $ev[2].data.dropped -eq 'too large' -and
        (Get-NimbusDriverRowsMaxChars $ctx) -eq 90000 -and (Get-NimbusDriverRowsMaxChars @{ FirstBoot = $true }) -eq 90000 -and (Get-NimbusDriverRowsMaxChars @{ Phase = 'winpe' }) -eq 30000
}
Check 'Setup session shell (Winlogon Shell): where Windows has wscript.exe, today''s wscript and Start-NimbusSplash.vbs; with no wscript.exe (VBScript removed), powershell.exe hidden with Start-NimbusSplash.ps1, never conhost --headless (EDR rules); first boot takes its shell from there and, only without wscript.exe, makes the console host the default terminal in the default user''s hive before the setup account''s first sign-in (noted in the session, taken out again before the connect screen''s sign-in and when the session goes); stage first boot writes both shells' {
    $dir = 'C:\ProgramData\NimbusSplash'
    $with = Get-NimbusSplashShellCommand -SplashDir $dir
    $noVbs = Join-Path $env:TEMP ('nimbus-splash-novbs-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path (Join-Path $noVbs 'System32') | Out-Null
    try { $without = Get-NimbusSplashShellCommand -SplashDir $dir -WindowsDir $noVbs } finally { Remove-Item $noVbs -Recurse -Force -ErrorAction SilentlyContinue }
    $g = '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}'
    $script:ccCalls = New-Object System.Collections.Generic.List[string]
    Clear-NimbusDefaultConsole -Hive 'C:\Users\Default\NTUSER.DAT' -Reg { param([string[]] $A) $script:ccCalls.Add($A -join ' '); 0 }
    $cleared = @($script:ccCalls) -join ' | '
    $script:ccCalls.Clear()
    # A value that is not there (reg.exe 1) is no failure; a hive that does not load is, and is never unloaded.
    Clear-NimbusDefaultConsole -Hive 'x' -Reg { param([string[]] $A) $script:ccCalls.Add($A[0]); if ($A[0] -eq 'delete') { 1 } else { 0 } }
    $missing = @($script:ccCalls) -join ','
    $script:ccCalls.Clear()
    $noLoad = Throws { Clear-NimbusDefaultConsole -Hive 'x' -Reg { param([string[]] $A) $script:ccCalls.Add($A[0]); if ($A[0] -eq 'load') { 1 } else { 0 } } } '*could not be loaded*'
    $noLoadCalls = @($script:ccCalls) -join ','
    # First boot: the kiosk's default terminal goes back once, only when the session set it.
    . ([scriptblock]::Create((Get-ScriptFunction 'engine\Invoke-NimbusFirstBoot.ps1' 'Restore-KioskDefaultConsole')))
    $script:restored = 0
    function Clear-NimbusDefaultConsole { $script:restored++ }
    function Save-Job { }
    function Write-FirstBootLog { }
    $saved = $global:NimbusFirstBoot
    try {
        $global:NimbusFirstBoot = @{ Job = [pscustomobject]@{ kiosk = [pscustomobject]@{ user = 'NimbusSetup'; registry = @(); defaultConsole = $true } } }
        Restore-KioskDefaultConsole; Restore-KioskDefaultConsole
        $once = $script:restored -eq 1 -and $global:NimbusFirstBoot.Job.kiosk.defaultConsole -eq $false
        $global:NimbusFirstBoot = @{ Job = [pscustomobject]@{ kiosk = [pscustomobject]@{ user = 'NimbusSetup'; registry = @() } } }
        Restore-KioskDefaultConsole
        $oldJob = $script:restored -eq 1
    }
    finally { $global:NimbusFirstBoot = $saved }
    $fb = [IO.File]::ReadAllText((Join-Path $repo 'engine\Invoke-NimbusFirstBoot.ps1'))
    $removeKiosk = Get-ScriptFunction 'engine\Invoke-NimbusFirstBoot.ps1' 'Remove-Kiosk'
    $connect = [regex]::Match($fb, "(?s)Restore-KioskDefaultConsole\s+Set-FirstBootSplash @\{ state = 'connect'").Success
    $stage = (Get-Command Invoke-StepStageFirstBoot).ScriptBlock.ToString()
    $with -eq 'wscript.exe //B //NoLogo "C:\ProgramData\NimbusSplash\Start-NimbusSplash.vbs"' -and
        $without -eq ('"' + $noVbs + '\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "C:\ProgramData\NimbusSplash\Start-NimbusSplash.ps1"') -and
        "$with $without" -notmatch 'conhost|--headless' -and (New-NimbusSplashShellScript) -notmatch 'conhost|--headless|wscript' -and
        $cleared -eq "load HKU\NimbusDefaultUser C:\Users\Default\NTUSER.DAT | delete HKU\NimbusDefaultUser\Console\%%Startup /v DelegationConsole /f | delete HKU\NimbusDefaultUser\Console\%%Startup /v DelegationTerminal /f | unload HKU\NimbusDefaultUser" -and
        $missing -eq 'load,delete,delete,unload' -and $noLoad -and $noLoadCalls -eq 'load' -and $once -and $oldJob -and
        $fb -match '\$shell = Get-NimbusSplashShellCommand -SplashDir \$splashDir' -and $fb -notmatch 'wscript\.exe //B' -and
        $fb -match "if \(-not \(Test-Path -LiteralPath \(Join-Path \`$env:SystemRoot 'System32\\wscript\.exe'\)\)\) \{\s+\`$job\.kiosk\.defaultConsole = \`$true\s+try \{ Set-NimbusDashboardDefaultConsole" -and
        $fb -match "\`$job\.kiosk = \[pscustomobject\]@\{ user = \`$KioskUser; registry = @\(\); defaultConsole = \`$false \}" -and
        $removeKiosk -match 'Restore-KioskDefaultConsole' -and $connect -and
        $stage -match "Set-Content -Path \(Join-Path \`$splash 'Start-NimbusSplash\.vbs'\) -Value \(New-NimbusSplashShell\)" -and
        $stage -match "Set-Content -Path \(Join-Path \`$splash 'Start-NimbusSplash\.ps1'\) -Value \(New-NimbusSplashShellScript\)"
}
Check 'Setup session shell without VBScript, run as Winlogon starts it: Start-NimbusSplash.ps1 starts the viewer (-STA, hidden, the splash state beside it) in its own hidden console (no console of its own), again when it closes, stops at the closed marker, and makes the console host its account''s default terminal' {
    $root = Join-Path $env:TEMP ('nimbus-splash-shell-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path (Join-Path $root 'Viewer') | Out-Null
    $noVbs = Join-Path $env:TEMP ('nimbus-splash-novbs-' + [guid]::NewGuid().ToString('N').Substring(0, 8)); New-Item -ItemType Directory -Force -Path (Join-Path $noVbs 'System32') | Out-Null
    $base = 'HKCU:\Software\NimbusTest-' + [guid]::NewGuid().ToString('N').Substring(0, 8); $key = "$base\Console\%%Startup"
    $mark = Join-Path $root 'ran.txt'
    try {
        # As stage first boot writes it; a stand-in viewer notes its apartment, its state file, its parent and whether it shares the
        # shell's console, and leaves the closed marker on its second run.
        Set-Content -Path (Join-Path $root 'Start-NimbusSplash.ps1') -Value (New-NimbusSplashShellScript) -Encoding ASCII
        Set-Content -Path (Join-Path $root 'Viewer\Show-NimbusSplash.ps1') -Encoding ASCII -Value @'
param([string] $StateFile)
Add-Type -Namespace NimbusShellTest -Name Con -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList(uint[] list, uint count);'
$list = New-Object uint32[] 32; $n = [NimbusShellTest.Con]::GetConsoleProcessList($list, 32)
$me = Get-CimInstance Win32_Process -Filter "ProcessId = $PID"
$dir = Split-Path $PSScriptRoot; $mark = Join-Path $dir 'ran.txt'
$before = @(Get-Content -LiteralPath $mark -ErrorAction SilentlyContinue).Count
Add-Content -LiteralPath $mark -Value ('{0}|{1}|{2}|{3}' -f [Threading.Thread]::CurrentThread.ApartmentState, $StateFile, $me.ParentProcessId, (@($list[0..([int]$n - 1)]) -contains [uint32]$me.ParentProcessId))
if ($before -ge 1) { Set-Content -LiteralPath (Join-Path $dir 'closed') -Value 'done' }
'@
        $cmd = Get-NimbusSplashShellCommand -SplashDir $root -WindowsDir $noVbs
        if ($cmd -notmatch '^"([^"]+)"\s+(.*)$' -or $Matches[1] -ne (Join-Path $noVbs 'System32\WindowsPowerShell\v1.0\powershell.exe')) { throw "Not the PowerShell shell: $cmd" }
        # This Windows' own powershell.exe with the shell's arguments, with no window here; the test's key in place of HKCU's.
        $psi = New-Object Diagnostics.ProcessStartInfo ("$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe", ($Matches[2] + " -ConsoleKey `"$key`""))
        $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
        $p = [Diagnostics.Process]::Start($psi)
        $ended = $p.WaitForExit(90000); if (-not $ended) { $p.Kill() }
        $ran = @(Get-Content -LiteralPath $mark -ErrorAction SilentlyContinue)
        $set = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
        $closed = Test-Path (Join-Path $root 'closed')
    }
    finally { Remove-Item $root, $noVbs -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item $base -Recurse -Force -ErrorAction SilentlyContinue }
    $g = '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}'
    $line = 'STA|{0}|{1}|True' -f (Join-Path $root 'splash.json'), $p.Id
    if (($ran -join ' / ') -ne "$line / $line") { throw "The viewer ran: $($ran -join ' / ')" }
    $ended -and $p.ExitCode -eq 0 -and $closed -and $set.DelegationConsole -eq $g -and $set.DelegationTerminal -eq $g
}
#endregion

#region Real image data (optional)
if ($WindowsIso) {
    $mount = Mount-DiskImage -ImagePath $WindowsIso -PassThru
    try {
        $letter = ($mount | Get-Volume).DriveLetter
        $wim = Get-ChildItem "$($letter):\sources" -Include install.wim, install.esd -Recurse | Select-Object -First 1
        $real = @(Get-WindowsImage -ImagePath $wim.FullName)
        Check "Image: 'Windows 11 Enterprise' found in $(Split-Path $WindowsIso -Leaf)" {
            $i = Select-NimbusImageIndex -Images $real -ImageName 'Windows 11 Enterprise'
            ($real | Where-Object ImageIndex -eq $i).ImageName -eq 'Windows 11 Enterprise'
        }
    }
    finally { Dismount-DiskImage -ImagePath $WindowsIso | Out-Null }
}
#endregion

$results | Format-Table Passed, Check, Detail -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if ($failed) { exit 1 }
