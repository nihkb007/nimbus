#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus Enroll: checks why a company Windows device is not (or no longer) enrolled in Intune and repairs it (docs/15-enrollment-repair.md).
    Runs in Windows, as an admin, in a remote PowerShell or Remote Help session. No boot, no wipe.
.DESCRIPTION
    Most devices to repair are hybrid, on the domain, with a broken enrollment and what a bad unenrollment left behind (Nick, 2026-11-18,
    HANDOFF (37)); the enrollment package is the only way they enroll (Nick, 2026-11-19: "It would just need to join with the PPKG again
    because we have no method to enroll via domain controller to intune.. we dont use gpo"). So every repair, on the domain or not:
    leaves the old Entra join, clears the old Intune enrollment (registry keys, tasks, MDM certificate, half-removed enrollments) and what
    blocks enrollment, applies the package ServiceNow releases to the job, confirms the Entra join and the first Intune check-in, and backs
    up BitLocker and LAPS. The domain join is never touched (imaging applies the same package after its own domain join).
    Check mode (-CheckOnly): looks at everything that stands in the way and changes nothing. It prints one line per check (ok, fix,
    stop, info) and a verdict, and can write the report as JSON (-OutFile).
    With a one-time code from ServiceNow (-Code, -Api): claims it, checks, reports to the enroll job (e1) and, for a repair, runs e2 to e9,
    each told to the job. The repair runs as SYSTEM in a one-time task, so a dropped session does not stop it; running the same line again
    shows where it is. -PackagePath does the same with a local package and no ServiceNow (lab proofs only). Microsoft's own tools only;
    no encoded commands, no Invoke-Expression.
.EXAMPLE
    & .\NimbusEnroll.ps1 -CheckOnly
.EXAMPLE
    & .\NimbusEnroll.ps1 -Code K7Q-42M -Api https://example.service-now.com/api/x_nim/v1
#>
[CmdletBinding()]
param(
    [switch] $CheckOnly,
    [string] $Code,
    [string] $Api,
    # Lab proofs only: the repair with a local package and no ServiceNow.
    [string] $PackagePath,
    [string] $OutFile,
    [int] $StaleDays = 14,
    [switch] $Resume,
    [string] $StateDir = (Join-Path $env:ProgramData 'Nimbus\Enroll'),
    [int] $MaxMinutes = 30
)
$script:EnrollVersion = '0.4.0'

#region Pure helpers (tested in lab\tests\Test-NimbusEnroll.ps1)
function ConvertFrom-EnrollDsreg([string[]] $Lines) {
    # dsregcmd /status as name = value pairs (its own spelling, e.g. AzureAdJoined, DeviceAuthStatus).
    $out = @{}
    foreach ($l in $Lines) { if ($l -match '^\s*([A-Za-z][A-Za-z0-9 ]*?)\s*:\s*(.*?)\s*$') { $out[$Matches[1] -replace '\s', ''] = $Matches[2] } }
    return $out
}

function ConvertFrom-EnrollDmTime([string] $Value) {
    # The MDM client's times: 20261113T143005Z (or with dashes and colons). Returns UTC or $null.
    $v = ([string]$Value).Trim()
    foreach ($f in 'yyyyMMddTHHmmssZ', 'yyyy-MM-ddTHH:mm:ssZ', 'yyyy-MM-ddTHH:mm:ss.fffZ') {
        $t = [datetime]::MinValue
        if ([datetime]::TryParseExact($v, $f, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AssumeUniversal,AdjustToUniversal', [ref]$t)) { return $t }
    }
    return $null
}

function New-EnrollCheck([string] $Id, [string] $Area, [ValidateSet('ok', 'fix', 'stop', 'info')] [string] $Result, [string] $Text, [string] $Fix = '', $Data = $null) {
    return [pscustomobject]@{ id = $Id; area = $Area; result = $Result; text = $Text; fix = $Fix; data = $Data }
}

function Get-EnrollPath($Dsreg) {
    # Which device this is, for the report: hybrid (on the domain, the main case; the domain stays) or entra. Both get the package.
    if ([string]$Dsreg['DomainJoined'] -eq 'YES') { return 'hybrid' }
    return 'entra'
}

function Get-EnrollJoinCheck($Dsreg) {
    # The Entra join as Windows sees it, and whether Entra still has the device (DeviceAuthStatus); on the domain or not, the package
    # joins it again.
    $joined = [string]$Dsreg['AzureAdJoined'] -eq 'YES'; $domain = [string]$Dsreg['DomainJoined'] -eq 'YES'
    $data = @{ azureAdJoined = $joined; domainJoined = $domain; domainName = [string]$Dsreg['DomainName']; deviceId = [string]$Dsreg['DeviceId']; tenantId = [string]$Dsreg['TenantId']; tenantName = [string]$Dsreg['TenantName']; deviceAuthStatus = [string]$Dsreg['DeviceAuthStatus'] }
    $checks = @()
    # On the domain the repair is the same (Nick, 2026-11-19: "It would just need to join with the PPKG again because we have no method
    # to enroll via domain controller to intune"): the package joins Entra and enrolls in Intune again, and the domain join stays as it is
    # (imaging applies the same package after its own domain join). A line says so; it is never a stop.
    if ($domain) { $checks += New-EnrollCheck 'domain' 'Join' 'info' ("On the domain $([string]$data.domainName)".TrimEnd()) 'The domain join stays; the package joins Entra and enrolls in Intune again' $data }
    if (-not $joined) { $checks += New-EnrollCheck 'entraJoin' 'Join' 'ok' 'Not joined to Microsoft Entra: the package joins it' '' $data }
    elseif ($data.deviceAuthStatus -match 'SUCCESS') { $checks += New-EnrollCheck 'entraJoin' 'Join' 'fix' "Joined to Microsoft Entra ($($data.tenantName)), record healthy" 'Left and joined again with the package' $data }
    else { $checks += New-EnrollCheck 'entraJoin' 'Join' 'fix' "Joined to Microsoft Entra, but Entra no longer accepts this device ($(if ($data.deviceAuthStatus) { $data.deviceAuthStatus } else { 'no status' })): its record was deleted or disabled" 'Left, then joined again with the package' $data }
    if ([string]$Dsreg['WorkplaceJoined'] -eq 'YES') { $checks += New-EnrollCheck 'entraRegistered' 'Join' 'fix' 'A work account was added in Settings (Entra registered)' 'Removed before the join' }
    else { $checks += New-EnrollCheck 'entraRegistered' 'Join' 'ok' 'No work account added in Settings' }
    return $checks
}

function Get-EnrollMdmCheck($Enrollments, [datetime] $Now, [int] $StaleDays = 14) {
    # Intune enrollments on the device (ProviderID MS DM Server): none is fine; one that stopped checking in, or whose certificate ran
    # out, is cleared before the package enrolls the device again.
    $mine = @($Enrollments | Where-Object { $_ -and [string]$_.provider -eq 'MS DM Server' })
    # Half removed by a bad unenrollment: no ProviderID left, Intune's discovery address still there.
    $half = @($Enrollments | Where-Object { $_ -and -not [string]$_.provider -and [string]$_.discovery -match '(?i)\.manage\.microsoft\.com' })
    if (-not $mine.Count -and -not $half.Count) { return New-EnrollCheck 'mdmEnrollment' 'Intune' 'ok' 'Not enrolled in Intune: the repair enrolls it' }
    if (-not $mine.Count) { return New-EnrollCheck 'mdmEnrollment' 'Intune' 'fix' "Not enrolled in Intune, but $($half.Count) half-removed Intune enrollment$(if ($half.Count -ne 1) { 's are' } else { ' is' }) left in the registry" 'Cleared before enrolling again' @{ count = 0; halfRemoved = $half.Count } }
    $e = $mine | Sort-Object { if ($_.lastSync) { $_.lastSync } else { [datetime]::MinValue } } -Descending | Select-Object -First 1
    $data = @{ count = $mine.Count; halfRemoved = $half.Count; upn = [string]$e.upn; lastSync = $(if ($e.lastSync) { $e.lastSync.ToString('o') } else { $null }); certExpires = $(if ($e.certExpires) { $e.certExpires.ToString('o') } else { $null }) }
    $days = $(if ($e.lastSync) { [int][math]::Floor(($Now.ToUniversalTime() - $e.lastSync).TotalDays) } else { $null })
    $certGone = $e.certExpires -and $e.certExpires -lt $Now.ToUniversalTime()
    if ($null -ne $days -and $days -lt $StaleDays -and -not $certGone -and $mine.Count -eq 1 -and -not $half.Count) {
        return New-EnrollCheck 'mdmEnrollment' 'Intune' 'info' "Enrolled in Intune and checking in (last $days day$(if ($days -ne 1) { 's' }) ago): Intune may not be what is broken" 'Cleared and enrolled again only if you repair' $data
    }
    $why = @()
    if ($null -eq $days) { $why += 'no check-in recorded' } else { $why += "last check-in $days days ago" }
    if ($certGone) { $why += "its Intune certificate ran out on $($e.certExpires.ToString('yyyy-MM-dd'))" }
    if ($mine.Count -gt 1) { $why += "$($mine.Count) enrollments on the device" }
    if ($half.Count) { $why += "$($half.Count) half-removed" }
    return New-EnrollCheck 'mdmEnrollment' 'Intune' 'fix' ("An old Intune enrollment: " + ($why -join ', ')) 'Cleared (registry, tasks, certificate, policy cache) before enrolling again' $data
}

function Get-EnrollVerdict($Checks) {
    # verdict: stop (with stopId: the first stop's check id; network and endpoints are the network ones, laptop's needs_network),
    # healthy (joined, Entra accepts it and Intune hears from it: nothing to repair, the laptop's not_needed), repairable or clear.
    $stops = @($Checks | Where-Object { $_.result -eq 'stop' }); $fixes = @($Checks | Where-Object { $_.result -eq 'fix' })
    if ($stops.Count) { return @{ verdict = 'stop'; stopId = [string]$stops[0].id; text = "A repair would stop before changing anything: $($stops[0].text). $($stops[0].fix)" } }
    $mdm = @($Checks | Where-Object { $_.id -eq 'mdmEnrollment' })[0]; $join = @($Checks | Where-Object { $_.id -eq 'entraJoin' })[0]
    $others = @($fixes | Where-Object { $_.id -ne 'entraJoin' })
    if ($mdm -and $mdm.result -eq 'info' -and $join -and $join.data -and [string]$join.data.deviceAuthStatus -match 'SUCCESS' -and -not $others.Count) {
        return @{ verdict = 'healthy'; text = 'This device is joined, Entra accepts it and Intune hears from it: nothing to repair' }
    }
    if ($fixes.Count) { return @{ verdict = 'repairable'; text = "A repair can fix this device: $($fixes.Count) thing$(if ($fixes.Count -ne 1) { 's' }) to clear, then the package enrolls it" } }
    return @{ verdict = 'clear'; text = 'Nothing in the way: the package can enroll this device as it is' }
}

function ConvertFrom-EnrollMdmErrors($Events) {
    <# Windows' own word when an enrollment fails (DeviceManagement-Enterprise-Diagnostics-Provider/Admin errors, e.g. "MDM Enroll: Failed
       (Unknown Win32 Error code: 0x80180014)"): the newest error that carries a code. @{ code; text }, or $null when there is none. #>
    foreach ($e in @($Events | Where-Object { $_ -and ([int]$_.Level -eq 2 -or [string]$_.LevelDisplayName -eq 'Error') } | Sort-Object TimeCreated -Descending)) {
        $msg = (([string]$e.Message) -replace '\s+', ' ').Trim()
        $m = [regex]::Matches($msg, '0x8[0-9A-Fa-f]{7}')
        if ($m.Count) { return @{ code = $m[$m.Count - 1].Value.ToLowerInvariant(); text = $msg } }
    }
    return $null
}

function Get-EnrollErrorText([string] $Code) {
    # What an enrollment error code means, in the words a tech can act on (Microsoft's MDM enrollment errors); '' for one not listed.
    switch (([string]$Code).ToLowerInvariant()) {
        '0x8018002b' { return "Intune's enrollment does not cover it: the MDM user scope (Intune admin center, Windows automatic enrollment), or the account's UPN" }
        '0x80180014' { return 'An Intune enrollment restriction blocks it: Windows (MDM) or personally owned Windows blocked for this device' }
        '0x80180026' { return "ConfigMgr's flag blocks it (MmpcEnrollmentFlag): clear it and run again" }
        '0x80180018' { return 'No Intune license for the account it enrolls with' }
        '0x80180003' { return 'Intune does not allow this enrollment (an enrollment restriction or the account is not allowed to enroll)' }
        '0x80180002' { return "Intune could not authenticate the device (its Entra join or token)" }
        '0x80180013' { return 'The device limit for the account it enrolls with is reached' }
        '0x8018000a' { return 'The device is already enrolled (another enrollment is still recorded)' }
        '0x80192ee7' { return 'Intune could not be reached (its name did not resolve: DNS or network)' }
        default { return '' }
    }
}
#endregion

#region Reading the device (read only)
function Get-EnrollEnrollments {
    $out = @()
    foreach ($k in @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match '^[0-9A-Fa-f-]{36}$' })) {
        $p = Get-ItemProperty $k.PSPath -ErrorAction SilentlyContinue
        $id = $k.PSChildName
        $conn = Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Accounts\$id\Protected\ConnInfo" -ErrorAction SilentlyContinue
        $out += [pscustomobject]@{ id = $id; provider = [string]$p.ProviderID; upn = [string]$p.UPN; state = $p.EnrollmentState; type = $p.EnrollmentType
            lastSync = $(if ($conn) { ConvertFrom-EnrollDmTime ([string]$conn.ServerLastSuccessTime) } else { $null }); certExpires = $null
            discovery = [string]$p.DiscoveryServiceFullURL }
    }
    $cert = @(Get-ChildItem Cert:\LocalMachine\My -ErrorAction SilentlyContinue | Where-Object { $_.Issuer -match 'Microsoft Intune MDM Device CA' } | Sort-Object NotAfter -Descending)
    if ($cert.Count) { foreach ($o in $out) { if ($o.provider -eq 'MS DM Server') { $o.certExpires = $cert[0].NotAfter.ToUniversalTime() } } }
    return $out
}

function Get-EnrollChecks([int] $StaleDays = 14) {
    $checks = New-Object System.Collections.Generic.List[object]
    $add = { param($c) foreach ($x in @($c)) { if ($x) { $checks.Add($x) } } }
    $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    $isHome = @(98, 99, 100, 101) -contains [int]$os.OperatingSystemSKU
    & $add (New-EnrollCheck 'windowsEdition' 'Windows' $(if ($isHome) { 'stop' } else { 'ok' }) "$($os.Caption)" $(if ($isHome) { 'Windows Home cannot join Microsoft Entra: reimage with Nimbus' } else { '' }))
    $build = [int]$os.BuildNumber
    & $add (New-EnrollCheck 'windowsVersion' 'Windows' $(if ($build -lt 19045) { 'stop' } else { 'ok' }) "Build $($os.Version)" $(if ($build -lt 19045) { 'Intune needs Windows 10 22H2 or Windows 11: reimage with Nimbus' } else { '' }))
    $ds = ConvertFrom-EnrollDsreg @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
    & $add (Get-EnrollJoinCheck $ds)
    & $add (Get-EnrollMdmCheck (Get-EnrollEnrollments) (Get-Date) $StaleDays)
    # What blocks enrollment by policy: MDM registration turned off, and ConfigMgr's flag behind 0x80180026.
    $blk = @()
    $mdmPol = Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\MDM' -ErrorAction SilentlyContinue
    if ([int]$mdmPol.DisableRegistration -eq 1) { $blk += 'MDM registration is turned off by policy (DisableRegistration)' }
    $flag = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue).MmpcEnrollmentFlag
    if ($flag -and [int]$flag -ne 0) { $blk += "ConfigMgr's enrollment flag is set (MmpcEnrollmentFlag $flag, the cause of error 0x80180026)" }
    & $add (New-EnrollCheck 'mdmBlockers' 'Intune' $(if ($blk.Count) { 'fix' } else { 'ok' }) $(if ($blk.Count) { $blk -join '; ' } else { 'Nothing blocks enrollment by policy' }) $(if ($blk.Count) { 'Cleared before enrolling' } else { '' }))
    $ccm = Get-Service CcmExec -ErrorAction SilentlyContinue
    if ($ccm) {
        $cm = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\CCM' -ErrorAction SilentlyContinue).CoManagementFlags
        & $add (New-EnrollCheck 'configMgr' 'Intune' 'info' "ConfigMgr client installed ($($ccm.Status))$(if ($cm) { ", co-management flags $cm" })" 'The client stays; its enrollment flag is cleared if it blocks enrollment')
    }
    else { & $add (New-EnrollCheck 'configMgr' 'Intune' 'ok' 'No ConfigMgr client') }
    $pk = @(); try { $pk = @(Get-ProvisioningPackage -AllInstalledPackages -ErrorAction Stop) } catch { }
    & $add (New-EnrollCheck 'provisioningPackages' 'Intune' $(if ($pk.Count) { 'info' } else { 'ok' }) $(if ($pk.Count) { "Provisioning packages recorded: $((@($pk | ForEach-Object { $_.PackageName })) -join ', ')" } else { 'No provisioning package recorded' }) $(if ($pk.Count) { 'A lab proof decides whether an older one blocks a new one' } else { '' }) @{ packages = @($pk | ForEach-Object { @{ name = [string]$_.PackageName; id = [string]$_.PackageId; version = [string]$_.Version } }) })
    $tpm = $null; try { $tpm = Get-Tpm -ErrorAction Stop } catch { }
    $tpmOk = $tpm -and $tpm.TpmPresent -and $tpm.TpmReady
    & $add (New-EnrollCheck 'tpm' 'Device' $(if ($tpmOk) { 'ok' } elseif ($tpm) { 'stop' } else { 'info' }) $(if ($tpmOk) { 'TPM present and ready' } elseif ($tpm) { "TPM not ready (present $($tpm.TpmPresent), ready $($tpm.TpmReady))" } else { 'TPM not read (run as an admin)' }) $(if ($tpm -and -not $tpmOk) { 'The join keys live in the TPM: a tech fixes it at the desk, or reimage' } else { '' }))
    # The clock against Microsoft's sign-in service (certificates fail when it is far off), and every host enrollment needs.
    $skew = $null; $hosts = @()
    foreach ($h in 'login.microsoftonline.com', 'enterpriseregistration.windows.net', 'enrollment.manage.microsoft.com') {
        try {
            $r = Invoke-WebRequest -Uri "https://$h/" -Method Head -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
            $hosts += @{ host = $h; ok = $true }; if ($null -eq $skew -and $r.Headers.Date) { $skew = ((Get-Date).ToUniversalTime() - ([datetime]$r.Headers.Date).ToUniversalTime()).TotalMinutes }
        }
        catch {
            $resp = $_.Exception.Response
            if ($resp) { $hosts += @{ host = $h; ok = $true }; if ($null -eq $skew -and $resp.Headers['Date']) { $skew = ((Get-Date).ToUniversalTime() - ([datetime]$resp.Headers['Date']).ToUniversalTime()).TotalMinutes } }
            else { $hosts += @{ host = $h; ok = $false; why = $_.Exception.Message } }
        }
    }
    $bad = @($hosts | Where-Object { -not $_.ok })
    & $add (New-EnrollCheck 'endpoints' 'Network' $(if ($bad.Count) { 'stop' } else { 'ok' }) $(if ($bad.Count) { "Cannot reach $((@($bad | ForEach-Object { $_.host })) -join ', ')" } else { 'Microsoft Entra and Intune reachable' }) $(if ($bad.Count) { 'Check the proxy, firewall or network, then run again' } else { '' }) @{ hosts = $hosts })
    if ($null -ne $skew) {
        $off = [math]::Abs($skew)
        & $add (New-EnrollCheck 'clock' 'Device' $(if ($off -gt 5) { 'fix' } else { 'ok' }) $(if ($off -gt 5) { "The clock is $([math]::Round($off)) minutes off" } else { 'Clock right' }) $(if ($off -gt 5) { 'Set from the network time before enrolling' } else { '' }))
    }
    # Network: an Enterprise Wi-Fi is almost always company Wi-Fi from Intune, which a repair removes with the old enrollment.
    $up = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { [string]$_.Status -eq 'Up' })
    $wired = @($up | Where-Object { [string]$_.PhysicalMediaType -notmatch '802\.11|Wireless' })
    $ssid = $null; $auth = $null
    $wl = @(& "$env:SystemRoot\System32\netsh.exe" wlan show interfaces 2>$null)
    foreach ($l in $wl) { if ($l -match '^\s*SSID\s*:\s*(.+)$') { $ssid = $Matches[1].Trim() }; if ($l -match '^\s*Authentication\s*:\s*(.+)$') { $auth = $Matches[1].Trim() } }
    $vpn = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { [string]$_.Status -eq 'Up' -and [string]$_.InterfaceDescription -match 'AnyConnect|Secure Client|VPN' })
    if ($wired.Count) { & $add (New-EnrollCheck 'network' 'Network' 'ok' "On a cable ($($wired[0].InterfaceDescription))") }
    elseif ($ssid -and $auth -match 'Enterprise') { & $add (New-EnrollCheck 'network' 'Network' 'stop' "Only on the Wi-Fi '$ssid' ($auth), which Intune most likely set up: the repair would cut it halfway" 'Connect a cable, or a network Intune did not set up, then run again') }
    elseif ($ssid) { & $add (New-EnrollCheck 'network' 'Network' 'ok' "On the Wi-Fi '$ssid' ($auth)") }
    else { & $add (New-EnrollCheck 'network' 'Network' 'info' 'Network type not read') }
    if ($vpn.Count) { & $add (New-EnrollCheck 'vpn' 'Network' 'info' "Connected through the VPN ($($vpn[0].InterfaceDescription))" 'If its certificate came from Intune, the session may drop during a repair; the repair carries on by itself') }
    $pending = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
    & $add (New-EnrollCheck 'pendingRestart' 'Device' $(if ($pending) { 'stop' } else { 'ok' }) $(if ($pending) { 'Windows is waiting for a restart' } else { 'No restart waiting' }) $(if ($pending) { 'Restart the device, then run again' } else { '' }))
    $free = $null; try { $free = [math]::Round((Get-PSDrive ($env:SystemDrive.TrimEnd(':')) -ErrorAction Stop).Free / 1GB, 1) } catch { }
    if ($null -ne $free) { & $add (New-EnrollCheck 'diskFree' 'Device' $(if ($free -lt 2) { 'stop' } else { 'ok' }) "$free GB free on $env:SystemDrive" $(if ($free -lt 2) { 'Free some space, then run again' } else { '' })) }
    $bl = $null; try { $bl = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction Stop } catch { }
    if ($bl) {
        $rp = @($bl.KeyProtector | Where-Object { [string]$_.KeyProtectorType -eq 'RecoveryPassword' })
        & $add (New-EnrollCheck 'bitlocker' 'Device' $(if ([string]$bl.ProtectionStatus -eq 'On' -and -not $rp.Count) { 'fix' } else { 'info' }) "BitLocker $($bl.ProtectionStatus), $($bl.VolumeStatus)$(if ($rp.Count) { ', recovery password present' } else { ', no recovery password' })" 'Its recovery key is backed up to the new Entra device after the repair')
    }
    $laps = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Policies\LAPS' -ErrorAction SilentlyContinue
    & $add (New-EnrollCheck 'laps' 'Device' 'info' $(if ($laps -and [int]$laps.BackupDirectory -eq 1) { 'Windows LAPS backs up to Microsoft Entra' } elseif ($laps) { "Windows LAPS set (backup directory $($laps.BackupDirectory))" } else { 'No Windows LAPS policy found' }) 'Backed up to the new device record after a repair')
    $rh = Test-Path (Join-Path ${env:ProgramFiles} 'Remote Help\RemoteHelp.exe')
    & $add (New-EnrollCheck 'remoteHelp' 'Device' 'info' $(if ($rh) { 'Remote Help installed' } else { 'Remote Help not installed' }))
    return , $checks.ToArray()
}
#endregion

#region Repair (docs/15-enrollment-repair.md, e2 to e9)
$script:EnrollTaskName = 'Nimbus Enroll Repair'
$script:EnrollMdmIssuer = 'Microsoft Intune MDM Device CA'

function Get-EnrollOutcome($Verdict) {
    # The job's outcome for a verdict (laptop (32a): repaired, not_needed, failed, needs_network; needs_reimage proposed in (34)).
    switch ([string]$Verdict.verdict) {
        'healthy' { return 'not_needed' }
        'stop' {
            if ([string]$Verdict.stopId -in 'network', 'endpoints') { return 'needs_network' }
            if ([string]$Verdict.stopId -in 'pendingRestart', 'diskFree') { return 'failed' }
            return 'needs_reimage'
        }
        default { return $null }
    }
}

function Get-EnrollMdmClearPlan($Enrollments, $Certs) {
    <# What clearing the old Intune enrollment touches, without touching anything: per Intune enrollment (ProviderID MS DM Server)
       its registry keys and its EnterpriseMgmt task folder, and the Intune MDM device certificates. Other providers are left. #>
    $keys = New-Object System.Collections.Generic.List[string]; $tasks = New-Object System.Collections.Generic.List[string]
    # Intune's (ProviderID MS DM Server), and what a bad unenrollment half removed: an enrollment with no ProviderID left whose discovery
    # address is still Intune's (HANDOFF (37): "left over stuff in registry from not being unenrolled correctly").
    $intune = { param($e) [string]$e.provider -eq 'MS DM Server' -or (-not [string]$e.provider -and [string]$e.discovery -match '(?i)\.manage\.microsoft\.com') }
    foreach ($e in @($Enrollments | Where-Object { $_ -and (& $intune $_) -and [string]$_.id -match '^[0-9A-Fa-f-]{36}$' })) {
        $id = [string]$e.id
        foreach ($k in "HKLM:\SOFTWARE\Microsoft\Enrollments\$id", "HKLM:\SOFTWARE\Microsoft\Enrollments\Status\$id", "HKLM:\SOFTWARE\Microsoft\EnterpriseResourceManager\Tracked\$id",
            "HKLM:\SOFTWARE\Microsoft\PolicyManager\AdmxInstalled\$id", "HKLM:\SOFTWARE\Microsoft\PolicyManager\Providers\$id", "HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Accounts\$id",
            "HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Logger\$id", "HKLM:\SOFTWARE\Microsoft\Provisioning\OMADM\Sessions\$id") { $keys.Add($k) }
        $tasks.Add("\Microsoft\Windows\EnterpriseMgmt\$id\")
    }
    $thumbs = @($Certs | Where-Object { $_ -and [string]$_.Issuer -match [regex]::Escape($script:EnrollMdmIssuer) } | ForEach-Object { [string]$_.Thumbprint })
    return @{ keys = $keys.ToArray(); tasks = $tasks.ToArray(); certs = $thumbs }
}

function Get-EnrollBlockerPlan($MdmPolicy, $MmpcFlag) {
    # The values that block enrollment, and what clears each: DisableRegistration goes, ConfigMgr's MmpcEnrollmentFlag becomes 0.
    $out = @()
    if ($MdmPolicy -and [int]$MdmPolicy.DisableRegistration -eq 1) { $out += @{ path = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\MDM'; name = 'DisableRegistration'; action = 'remove' } }
    if ($MmpcFlag -and [int]$MmpcFlag -ne 0) { $out += @{ path = 'HKLM:\SOFTWARE\Microsoft\Enrollments'; name = 'MmpcEnrollmentFlag'; action = 'zero' } }
    return , $out
}

function Read-EnrollState([string] $Dir) {
    $f = Join-Path $Dir 'state.json'
    if (-not [IO.File]::Exists($f)) { return $null }
    try { return [IO.File]::ReadAllText($f).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { return $null }
}

function Save-EnrollState($State, [string] $Dir) {
    [IO.File]::WriteAllText((Join-Path $Dir 'state.json'), ($State | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding($false)))
}

function Write-EnrollProgress($State, [string] $Text) {
    $line = '{0} {1}' -f (Get-Date -Format 'HH:mm:ss'), $Text
    try { Add-Content -LiteralPath (Join-Path $State.dir 'progress.log') -Value $line -Encoding UTF8 } catch { }
    Write-Host $line
}

function Send-EnrollEvent($State, $Step, [string] $Status, [string] $Message, $Data) {
    # To the enroll job, as imaging's events (POST job/{id}/event, the job token). No job (a lab run with -PackagePath): the log only.
    if (-not $State.jobId -or -not $State.token) { return }
    $State.seq = [int]$State.seq + 1
    $body = @{ seq = $State.seq; time = (Get-Date).ToUniversalTime().ToString('o'); phase = 'enroll'; step = $Step; status = $Status; percent = $null; message = $Message; data = $(if ($Data) { $Data } else { @{} }) }
    try {
        Invoke-RestMethod -Method POST -Uri ("$($State.apiBase.TrimEnd('/'))/job/$($State.jobId)/event") -UseBasicParsing -TimeoutSec 30 -ContentType 'application/json; charset=utf-8' `
            -Headers @{ Accept = 'application/json'; Authorization = "Bearer $($State.token)" } -Body ([Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 8 -Compress))) | Out-Null
    }
    catch { try { Add-Content -LiteralPath (Join-Path $State.dir 'progress.log') -Value "(event $Step $Status not sent: $($_.Exception.Message))" } catch { } }
}

function Wait-EnrollJoin([int] $Minutes = 10) {
    $until = (Get-Date).AddMinutes($Minutes)
    do {
        $d = ConvertFrom-EnrollDsreg @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
        if ([string]$d['AzureAdJoined'] -eq 'YES' -and $d['DeviceId']) { return $d }
        Start-Sleep -Seconds 10
    } while ((Get-Date) -lt $until)
    return $null
}

function Wait-EnrollIntune([datetime] $Since, [int] $Minutes = 20) {
    # A new Intune enrollment that has checked in since the package went in; its own check-in schedule is started to hurry it.
    $until = (Get-Date).AddMinutes($Minutes)
    do {
        $e = @(Get-EnrollEnrollments | Where-Object { $_.provider -eq 'MS DM Server' -and $_.lastSync -and $_.lastSync -gt $Since.ToUniversalTime() })
        if ($e.Count) {
            $dm = Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Enrollments\$($e[0].id)\DMClient\MS DM Server" -ErrorAction SilentlyContinue
            return @{ enrollmentId = [string]$e[0].id; intuneDeviceId = [string]$dm.EntDMID; checkIn = $e[0].lastSync.ToString('o') }
        }
        foreach ($en in @(Get-EnrollEnrollments | Where-Object { $_.provider -eq 'MS DM Server' })) {
            foreach ($t in @(Get-ScheduledTask -TaskPath "\Microsoft\Windows\EnterpriseMgmt\$($en.id)\" -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like 'Schedule #3*' })) { try { Start-ScheduledTask -InputObject $t } catch { } }
        }
        Start-Sleep -Seconds 20
    } while ((Get-Date) -lt $until)
    return $null
}

function Invoke-EnrollRepairSteps($State) {
    <# As SYSTEM, in the one-time task: e2 to e9, each told to the job; the first failure ends the repair and says where. The same for a
       device on the domain (the main case) and one off it: the package is the only way they enroll (Nick, 2026-11-19), and the domain
       join is never touched. #>
    $run = {
        param([string] $Id, [string] $Title, [scriptblock] $Do)
        Write-EnrollProgress $State "$Title ..."
        Send-EnrollEvent $State $Id 'started' $Title @{}
        try { $r = & $Do }
        catch {
            Write-EnrollProgress $State "FAILED: $Title ($($_.Exception.Message))"
            Send-EnrollEvent $State $Id 'failed' "$($Title) failed: $($_.Exception.Message)" @{}
            throw "$($Title): $($_.Exception.Message)"
        }
        Write-EnrollProgress $State "$($Title): $($r.text)"
        Send-EnrollEvent $State $Id 'succeeded' "$($Title): $($r.text)" $(if ($r.data) { $r.data } else { @{} })
        return $r
    }
    # The old Intune enrollment cleared, what blocks enrollment cleared, BitLocker and LAPS backed up.
    $clearMdm = {
        $plan = Get-EnrollMdmClearPlan (Get-EnrollEnrollments) @(Get-ChildItem Cert:\LocalMachine\My -ErrorAction SilentlyContinue)
        foreach ($t in $plan.tasks) {
            foreach ($task in @(Get-ScheduledTask -TaskPath $t -ErrorAction SilentlyContinue)) { Unregister-ScheduledTask -InputObject $task -Confirm:$false -ErrorAction SilentlyContinue }
            try { $svc = New-Object -ComObject Schedule.Service; $svc.Connect(); $svc.GetFolder('\Microsoft\Windows\EnterpriseMgmt').DeleteFolder((($t.TrimEnd('\')) -split '\\')[-1], 0) } catch { }
        }
        foreach ($k in $plan.keys) { if (Test-Path -LiteralPath $k) { Remove-Item -LiteralPath $k -Recurse -Force } }
        foreach ($th in $plan.certs) { Remove-Item -LiteralPath "Cert:\LocalMachine\My\$th" -Force -ErrorAction SilentlyContinue }
        return @{ text = "$($plan.tasks.Count) enrollment(s), $($plan.keys.Count) registry keys, $($plan.certs.Count) certificate(s)"; data = @{ enrollments = $plan.tasks.Count; certificates = $plan.certs.Count } }
    }
    $clearBlockers = {
        $done = @()
        foreach ($b in (Get-EnrollBlockerPlan (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\MDM' -ErrorAction SilentlyContinue) ((Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Enrollments' -ErrorAction SilentlyContinue).MmpcEnrollmentFlag))) {
            if ($b.action -eq 'remove') { Remove-ItemProperty -LiteralPath $b.path -Name $b.name -Force } else { Set-ItemProperty -LiteralPath $b.path -Name $b.name -Value 0 -Type DWord }
            $done += $b.name
        }
        $clock = @(& "$env:SystemRoot\System32\w32tm.exe" /resync /force 2>&1 | ForEach-Object { "$_" }) -join ' '
        return @{ text = $(if ($done.Count) { "cleared $($done -join ', ')" } else { 'nothing blocked it' }) + '; clock synced'; data = @{ cleared = $done; clock = $clock } }
    }
    $backup = {
        $r = @{}
        try {
            $bl = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction Stop
            $rp = @($bl.KeyProtector | Where-Object { [string]$_.KeyProtectorType -eq 'RecoveryPassword' })
            if ($rp.Count) { BackupToAAD-BitLockerKeyProtector -MountPoint $env:SystemDrive -KeyProtectorId $rp[0].KeyProtectorId -ErrorAction Stop | Out-Null; $r.bitlocker = 'recovery key backed up to the device in Entra' }
            else { $r.bitlocker = 'no recovery password to back up' }
        }
        catch { $r.bitlocker = "not backed up: $($_.Exception.Message)" }
        try { if (Get-Command Invoke-LapsPolicyProcessing -ErrorAction SilentlyContinue) { Invoke-LapsPolicyProcessing -ErrorAction Stop; $r.laps = 'LAPS policy processed' } else { $r.laps = 'no Windows LAPS on this device' } }
        catch { $r.laps = "LAPS not processed: $($_.Exception.Message)" }
        return @{ text = "$($r.bitlocker); $($r.laps)"; data = $r }
    }
    $since = (Get-Date)
    try {
        [void](& $run 'e2' 'Leave the old Entra join' {
                $d = ConvertFrom-EnrollDsreg @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
                if ([string]$d['AzureAdJoined'] -ne 'YES') { return @{ text = 'not joined' } }
                $out = @(& "$env:SystemRoot\System32\dsregcmd.exe" /leave 2>&1 | ForEach-Object { "$_" })
                Start-Sleep -Seconds 5
                $after = ConvertFrom-EnrollDsreg @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
                if ([string]$after['AzureAdJoined'] -eq 'YES') { throw "still joined after dsregcmd /leave: $($out -join ' ')" }
                return @{ text = "left (was device $($d['DeviceId']))$(if ([string]$after['DomainJoined'] -eq 'YES') { '; still on the domain' })"; data = @{ oldDeviceId = [string]$d['DeviceId'] } } })
        [void](& $run 'e3' 'Clear the old Intune enrollment' $clearMdm)
        [void](& $run 'e4' 'Clear what blocks enrollment' $clearBlockers)
        [void](& $run 'e5' 'Apply the enrollment package' {
                $r = Install-ProvisioningPackage -PackagePath $State.package -ForceInstall -QuietInstall -ErrorAction Stop
                return @{ text = "applied ($([string]$r.PackageName))" } })
        $join = & $run 'e6' 'Confirm the Entra join' {
            $d = Wait-EnrollJoin 10
            if (-not $d) { throw 'not joined 10 minutes after the package' }
            return @{ text = "joined as device $($d['DeviceId'])"; data = @{ entraDeviceId = [string]$d['DeviceId']; tenantId = [string]$d['TenantId'] } } }
        $mdm = & $run 'e7' 'Confirm Intune and the first check-in' {
            $m = Wait-EnrollIntune $since 20
            if (-not $m) {
                # Windows' own word on why Intune did not take it (an enrollment restriction, the MDM user scope, a license), in words.
                $ev = @(Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider/Admin'; StartTime = $since.AddSeconds(-5) } -MaxEvents 200 -ErrorAction SilentlyContinue)
                $err = ConvertFrom-EnrollMdmErrors $ev
                if ($err) { $words = Get-EnrollErrorText $err.code; throw "no Intune check-in 20 minutes after the join: Intune refused it ($($err.code)$(if ($words) { ": $words" })). Windows: $($err.text)" }
                throw 'no Intune check-in 20 minutes after the join'
            }
            return @{ text = "enrolled, checked in at $($m.checkIn)"; data = $m } }
        [void](& $run 'e8' 'Put back BitLocker and LAPS' $backup)
        [void](& $run 'e9' 'Clean up' {
                if ($State.package) { Remove-Item -LiteralPath $State.package -Force -ErrorAction SilentlyContinue }
                return @{ text = 'package removed' } })
        $State.done = @{ outcome = 'repaired'; enrolled = @{ entraDeviceId = $join.data.entraDeviceId; intuneDeviceId = $mdm.data.intuneDeviceId; checkIn = $mdm.data.checkIn } }
        Send-EnrollEvent $State $null 'succeeded' "Enrollment repaired: joined to Entra and enrolled in Intune with the package$(if ([string]$State.path -eq 'hybrid') { '; still on the domain' })" @{ outcome = 'repaired'; enrolled = $State.done.enrolled }
    }
    catch {
        $State.done = @{ outcome = 'failed'; why = $_.Exception.Message }
        Send-EnrollEvent $State $null 'failed' "Enrollment repair failed: $($_.Exception.Message)" @{ outcome = 'failed' }
    }
    finally {
        if ($State.package) { Remove-Item -LiteralPath $State.package -Force -ErrorAction SilentlyContinue }
        $State.token = $null
        Save-EnrollState $State $State.dir
        Write-EnrollProgress $State "DONE: $($State.done.outcome)"
        try { Unregister-ScheduledTask -TaskName $script:EnrollTaskName -Confirm:$false -ErrorAction SilentlyContinue } catch { }
    }
}
function Start-EnrollRepairTask($State) {
    # The repair as SYSTEM in a one-time task (a dropped session or Remote Help leaving does not stop it); this session shows progress.
    $me = Join-Path $State.dir 'NimbusEnroll.ps1'
    Copy-Item -LiteralPath $PSCommandPath -Destination $me -Force
    Save-EnrollState $State $State.dir
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$me`" -Resume -StateDir `"$($State.dir)`""
    $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
    Register-ScheduledTask -TaskName $script:EnrollTaskName -Action $action -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName $script:EnrollTaskName
    try { & "$env:SystemRoot\System32\msg.exe" '*' '/TIME:900' 'IT is repairing this computer''s work enrollment. Keep it on and connected and do not restart it. It takes about 10 minutes.' 2>$null } catch { }
}

function Watch-EnrollRepair([string] $Dir, [int] $Minutes) {
    # Shows the task's progress until it ends (or this session's own limit; the repair carries on either way).
    $log = Join-Path $Dir 'progress.log'; $seen = 0; $until = (Get-Date).AddMinutes($Minutes)
    while ((Get-Date) -lt $until) {
        $lines = @(Get-Content -LiteralPath $log -ErrorAction SilentlyContinue)
        foreach ($l in @($lines | Select-Object -Skip $seen)) { Write-Host $l }
        $seen = $lines.Count
        $s = Read-EnrollState $Dir
        if ($s -and $s.done) { return $s.done }
        Start-Sleep -Seconds 5
    }
    Write-Host 'Still running: the repair carries on by itself. Run the same line again to see where it is.'
    return $null
}
#endregion

#region Main
function Write-EnrollReport($Checks, $Verdict) {
    $color = @{ ok = 'Green'; fix = 'Yellow'; stop = 'Red'; info = 'Gray' }
    Write-Host ''
    Write-Host "Nimbus Enroll $script:EnrollVersion, check only (nothing changes): $env:COMPUTERNAME"
    foreach ($c in $Checks) {
        Write-Host ('  {0,-14}{1,-6}' -f $c.area, $c.result) -ForegroundColor $color[$c.result] -NoNewline
        Write-Host (' ' + $c.text + $(if ($c.fix -and $c.result -ne 'ok') { "  ->  $($c.fix)" }))
    }
    Write-Host ''
    Write-Host $Verdict.text -ForegroundColor $(switch ($Verdict.verdict) { 'stop' { 'Red' } 'repairable' { 'Yellow' } default { 'Green' } })
}

function New-EnrollStateDir([string] $Dir) {
    # The repair's folder holds the job token and, for a while, the package: SYSTEM and Administrators only.
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    $out = @(& "$env:SystemRoot\System32\icacls.exe" $Dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' 2>&1)
    if ($LASTEXITCODE -ne 0) { throw "The repair folder could not be locked down: $($out -join ' ')" }
}

if ($MyInvocation.InvocationName -ne '.') {
    if ($Resume) {
        # The one-time SYSTEM task.
        $state = Read-EnrollState $StateDir
        if (-not $state -or $state.done) { exit 0 }
        Invoke-EnrollRepairSteps $state
        exit 0
    }
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    $repairing = [bool]$Code -or [bool]$PackagePath
    if ($repairing -and -not $admin) { Write-Host 'Run this in an admin PowerShell (LAPS): the check and the repair need it.' -ForegroundColor Red; exit 1 }
    if (-not $admin) { Write-Host 'Run this as an admin: some checks (TPM, BitLocker) need it.' -ForegroundColor Yellow }
    # A repair already under way (or just finished) on this device: show where it is instead of starting another.
    $prior = Read-EnrollState $StateDir
    if ($repairing -and $prior -and -not $prior.done) { Write-Host 'A repair is already running on this device:'; [void](Watch-EnrollRepair $StateDir $MaxMinutes); exit 0 }
    $state = [pscustomobject]@{ dir = $StateDir; jobId = $null; token = $null; apiBase = $null; mode = $(if ($CheckOnly) { 'check' } else { 'repair' }); seq = 0; package = $null; done = $null; started = (Get-Date).ToUniversalTime().ToString('o'); settings = $null; path = $null }
    if ($Code) {
        if ($Api -notmatch '^https://[^\s?#]+$') { Write-Host 'The line from ServiceNow also gives -Api (the Nimbus service address). Copy the whole line.' -ForegroundColor Red; exit 1 }
        $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue; $bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue
        try {
            $claim = Invoke-RestMethod -Method POST -Uri ("$($Api.TrimEnd('/'))/enroll/claim") -UseBasicParsing -TimeoutSec 30 -ContentType 'application/json; charset=utf-8' -Headers @{ Accept = 'application/json' } `
                -Body ([Text.Encoding]::UTF8.GetBytes((@{ code = $Code; serial = [string]$bios.SerialNumber; manufacturer = [string]$cs.Manufacturer; model = [string]$cs.Model; scriptVersion = $script:EnrollVersion } | ConvertTo-Json -Compress)))
        }
        catch {
            $st = $null; try { $st = [int]$_.Exception.Response.StatusCode } catch { }
            $why = switch ($st) { 404 { 'ServiceNow does not know this code. Check it, or get a new one.' } 410 { 'This code was used already or ran out. Get a new one in ServiceNow.' } 409 { 'This code is for another device (the serial does not match).' } 429 { 'Too many tries: wait a minute.' } default { "ServiceNow did not answer: $($_.Exception.Message)" } }
            Write-Host $why -ForegroundColor Red; exit 1
        }
        $state.jobId = [string]$claim.jobId; $state.token = [string]$claim.token; $state.apiBase = $(if ($claim.apiBase) { [string]$claim.apiBase } else { $Api })
        $state.mode = $(if ([string]$claim.mode -eq 'check') { 'check' } else { 'repair' }); $state.settings = $claim.settings
        Write-Host "Claimed: job $($claim.jobNumber) ($($state.mode))" -ForegroundColor Green
    }
    $checks = Get-EnrollChecks -StaleDays $StaleDays
    $verdict = Get-EnrollVerdict $checks
    # For the report and the job: hybrid when the device is on the domain (the domain stays), else entra. Both repairs are the same.
    $state.path = $(if (@($checks | Where-Object { $_.id -eq 'domain' }).Count) { 'hybrid' } else { 'entra' })
    Write-EnrollReport $checks $verdict
    $outcome = Get-EnrollOutcome $verdict
    if ($OutFile) {
        $report = [ordered]@{ version = $script:EnrollVersion; computer = $env:COMPUTERNAME; when = (Get-Date).ToUniversalTime().ToString('o'); admin = $admin; path = $state.path; verdict = $verdict.verdict; verdictText = $verdict.text; stopId = $verdict.stopId; outcome = $outcome; checks = $checks }
        [IO.File]::WriteAllText($OutFile, ($report | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
        Write-Host "Report saved to $OutFile"
    }
    if (-not $repairing) { exit 0 }
    Send-EnrollEvent $state 'e1' 'succeeded' "Checked the device: $($verdict.text)" @{ checks = $checks; verdict = $verdict.verdict; stopId = $verdict.stopId; path = $state.path; scriptVersion = $script:EnrollVersion }
    # Check only, a stop, or nothing to repair: the job ends here and nothing on the device changed.
    if ($state.mode -eq 'check' -or $verdict.verdict -in 'stop', 'healthy') {
        $o = $(if ($outcome) { $outcome } else { 'not_needed' })
        if ($state.mode -eq 'check' -and $verdict.verdict -in 'repairable', 'clear') { $o = 'checked' }
        Send-EnrollEvent $state $null $(if ($verdict.verdict -eq 'stop') { 'failed' } else { 'succeeded' }) "Nothing changed on the device: $($verdict.text)" @{ outcome = $o; verdict = $verdict.verdict; stopId = $verdict.stopId }
        exit $(if ($verdict.verdict -eq 'stop') { 1 } else { 0 })
    }
    # The repair, on the domain or not: the package (ServiceNow releases it to this job only, after the check above), then the SYSTEM task.
    New-EnrollStateDir $StateDir
    Remove-Item -LiteralPath (Join-Path $StateDir 'progress.log') -Force -ErrorAction SilentlyContinue
    $pkg = Join-Path $StateDir 'enroll.ppkg'
    try {
        if ($Code) {
            $sec = Invoke-RestMethod -Method GET -Uri ("$($state.apiBase.TrimEnd('/'))/job/$($state.jobId)/secret/enrollmentPackage") -UseBasicParsing -TimeoutSec 120 -Headers @{ Accept = 'application/json'; Authorization = "Bearer $($state.token)" }
            if ($sec.url) { Invoke-WebRequest -Uri ([string]$sec.url) -OutFile $pkg -UseBasicParsing -TimeoutSec 300 }
            elseif ($sec.base64) { [IO.File]::WriteAllBytes($pkg, [Convert]::FromBase64String([string]$sec.base64)) }
            else { throw 'ServiceNow sent no package' }
            if ($sec.sha256 -and (Get-FileHash -LiteralPath $pkg -Algorithm SHA256).Hash -ne ([string]$sec.sha256).ToUpper()) { throw 'The package does not match its SHA-256' }
        }
        else { Copy-Item -LiteralPath $PackagePath -Destination $pkg -Force }
    }
    catch {
        Remove-Item -LiteralPath $pkg -Force -ErrorAction SilentlyContinue
        Send-EnrollEvent $state $null 'failed' "The enrollment package was not received: $($_.Exception.Message). Nothing changed on the device." @{ outcome = 'failed' }
        Write-Host "The enrollment package was not received: $($_.Exception.Message). Nothing changed." -ForegroundColor Red; exit 1
    }
    $state.package = $pkg
    Start-EnrollRepairTask $state
    $end = Watch-EnrollRepair $StateDir $MaxMinutes
    if ($end) { Write-Host "Result: $($end.outcome)" -ForegroundColor $(if ($end.outcome -eq 'repaired') { 'Green' } else { 'Red' }) }
}
#endregion
