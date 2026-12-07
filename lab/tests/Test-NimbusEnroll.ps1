#Requires -Version 5.1
<#
.SYNOPSIS
    Checks Nimbus Enroll (enroll\NimbusEnroll.ps1, docs/15-enrollment-repair.md) without touching the device: its parsers and verdicts
    on sample data, and that check mode only reads. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusEnroll.ps1
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
$script = Join-Path $repo 'enroll\NimbusEnroll.ps1'
. $script
$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
}

Check 'dsregcmd /status read as name and value (spaces in names dropped), and DM times as UTC' {
    $d = ConvertFrom-EnrollDsreg @('+------+', '| Device State |', '             AzureAdJoined : YES', '          EnterpriseJoined : NO', '              DomainJoined : NO', '                  DeviceId : 71c4e015-0000-4a94-9a59-e6536376f591', '          DeviceAuthStatus : FAILED. Device is either disabled or deleted', '               TenantName : Contoso')
    $t = ConvertFrom-EnrollDmTime '20261113T143005Z'
    $d['AzureAdJoined'] -eq 'YES' -and $d['DomainJoined'] -eq 'NO' -and $d['DeviceAuthStatus'] -like 'FAILED*' -and $d['TenantName'] -eq 'Contoso' -and
        $t -eq [datetime]::new(2026, 11, 13, 14, 30, 5, [DateTimeKind]::Utc) -and $null -eq (ConvertFrom-EnrollDmTime 'soon')
}
Check 'The join (HANDOFF (37), Nick 2026-11-19: hybrid is the main case and the package is the only way it enrolls): on the domain is never a stop and adds a line that the domain stays; the Entra join is checked the same on the domain or off it (not joined is fine, joined is left and joined again, a deleted or disabled record says so); a Settings work account is removed' {
    $none = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'NO'; DomainJoined = 'NO'; WorkplaceJoined = 'NO' })
    $dom = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'NO'; DomainJoined = 'YES'; DomainName = 'CORP' })
    $hyb = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'YES'; DomainName = 'CORP'; DeviceAuthStatus = 'SUCCESS'; TenantName = 'Contoso' })
    $hybGone = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'YES'; DomainName = 'CORP'; DeviceAuthStatus = 'FAILED. Device is either disabled or deleted'; WorkplaceJoined = 'YES' })
    $gone = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'NO'; DeviceAuthStatus = 'FAILED. Device is either disabled or deleted' })
    $ok = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'NO'; DeviceAuthStatus = 'SUCCESS'; TenantName = 'Contoso' })
    $wpj = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'NO'; DomainJoined = 'NO'; WorkplaceJoined = 'YES' })
    $r = { param($set, $id) @($set | Where-Object { $_.id -eq $id })[0] }
    $noStop = -not @(@($dom) + @($hyb) + @($hybGone) | Where-Object { $_.result -eq 'stop' -or $_.id -in 'domainJoined', 'hybridJoin', 'needsHybridJoin' }).Count
    $noStop -and (& $r $none 'entraJoin').result -eq 'ok' -and -not (& $r $none 'domain') -and
        (& $r $dom 'domain').result -eq 'info' -and (& $r $dom 'domain').text -eq 'On the domain CORP' -and (& $r $dom 'domain').fix -like '*domain join stays*' -and
        (& $r $dom 'entraJoin').result -eq 'ok' -and (& $r $hyb 'entraJoin').result -eq 'fix' -and (& $r $hybGone 'entraJoin').result -eq 'fix' -and (& $r $hybGone 'entraJoin').text -like '*deleted or disabled*' -and
        (& $r $hybGone 'entraRegistered').result -eq 'fix' -and
        (& $r $gone 'entraJoin').result -eq 'fix' -and (& $r $gone 'entraJoin').text -like '*deleted or disabled*' -and (& $r $ok 'entraJoin').result -eq 'fix' -and
        (& $r $wpj 'entraRegistered').result -eq 'fix' -and (& $r $none 'entraRegistered').result -eq 'ok' -and
        (Get-EnrollPath @{ DomainJoined = 'YES' }) -eq 'hybrid' -and (Get-EnrollPath @{ DomainJoined = 'NO'; AzureAdJoined = 'YES' }) -eq 'entra'
}
Check 'Intune: none is fine; one checking in is only info; one quiet past the days, with a lapsed certificate, or never seen is fixed; other providers are not Intune' {
    $now = [datetime]::new(2026, 11, 13, 20, 0, 0, [DateTimeKind]::Utc)
    $mk = { param($sync, $cert) [pscustomobject]@{ provider = 'MS DM Server'; upn = 'pat@contoso.test'; lastSync = $sync; certExpires = $cert } }
    $a = Get-EnrollMdmCheck @() $now
    $b = Get-EnrollMdmCheck @(& $mk $now.AddDays(-2) $now.AddDays(300)) $now
    $c = Get-EnrollMdmCheck @(& $mk $now.AddDays(-41) $now.AddDays(300)) $now
    $d = Get-EnrollMdmCheck @(& $mk $now.AddDays(-1) $now.AddDays(-3)) $now
    $e = Get-EnrollMdmCheck @(& $mk $null $null) $now
    $f = Get-EnrollMdmCheck @([pscustomobject]@{ provider = 'SCCM'; lastSync = $null }) $now
    # What a bad unenrollment half removes (HANDOFF (37)): no ProviderID left, Intune's discovery address still there. Alone, or beside a
    # healthy enrollment (a second, stale one), it is cleared; another service's leftover is not Intune's.
    $half = [pscustomobject]@{ provider = ''; discovery = 'https://enrollment.manage.microsoft.com/enrollmentserver/discovery.svc'; lastSync = $null }
    $g = Get-EnrollMdmCheck @($half) $now
    $h = Get-EnrollMdmCheck @((& $mk $now.AddDays(-2) $now.AddDays(300)), $half) $now
    $i = Get-EnrollMdmCheck @([pscustomobject]@{ provider = ''; discovery = 'https://mdm.example.test/discovery'; lastSync = $null }) $now
    $a.result -eq 'ok' -and $b.result -eq 'info' -and $b.text -like '*2 days ago*' -and $c.result -eq 'fix' -and $c.text -like '*41 days ago*' -and
        $d.result -eq 'fix' -and $d.text -like '*certificate ran out*' -and $e.result -eq 'fix' -and $e.text -like '*no check-in recorded*' -and $f.result -eq 'ok' -and
        $g.result -eq 'fix' -and $g.text -like '*1 half-removed Intune enrollment is left*' -and $h.result -eq 'fix' -and $h.text -like '*1 half-removed*' -and $i.result -eq 'ok'
}
Check 'On the domain the verdicts are the package''s: joined, accepted by Entra and checking in is healthy; a stale enrollment is repairable and the package enrolls it; Windows'' own enrollment error is read (the newest error carrying a code) and the codes Intune refuses with are put in words' {
    $now = [datetime]::UtcNow
    $hyb = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'YES'; DeviceAuthStatus = 'SUCCESS' })
    $healthy = Get-EnrollVerdict (@($hyb) + @(Get-EnrollMdmCheck @([pscustomobject]@{ provider = 'MS DM Server'; lastSync = $now.AddDays(-1); certExpires = $now.AddDays(200) }) $now))
    $stale = Get-EnrollVerdict (@($hyb) + @(Get-EnrollMdmCheck @([pscustomobject]@{ provider = 'MS DM Server'; lastSync = $now.AddDays(-60); certExpires = $now.AddDays(200) }) $now))
    $t0 = [datetime]'2026-11-19T15:00:00Z'
    $err = ConvertFrom-EnrollMdmErrors @([pscustomobject]@{ Id = 52; Level = 2; TimeCreated = $t0; Message = 'MDM Enroll: Failed (Unknown Win32 Error code: 0x80180018)' },
        [pscustomobject]@{ Id = 72; Level = 2; TimeCreated = $t0.AddMinutes(1); Message = 'MDM Enroll: Server Returned Fault/Code/Subcode/Value/Reason (s:Receiver/s:InternalServiceFault/(null)/(null)/(null)). Failed (Unknown Win32 Error code: 0x80180014)' },
        [pscustomobject]@{ Id = 75; Level = 4; TimeCreated = $t0.AddMinutes(2); Message = 'Something else 0x80180026' })
    $none = ConvertFrom-EnrollMdmErrors @([pscustomobject]@{ Id = 75; Level = 4; TimeCreated = $t0; Message = 'MDM Enroll: Succeeded' })
    $healthy.verdict -eq 'healthy' -and $stale.verdict -eq 'repairable' -and $stale.text -like '*the package enrolls it*' -and
        $err.code -eq '0x80180014' -and $null -eq $none -and
        (Get-EnrollErrorText '0x8018002B') -like '*MDM user scope*' -and (Get-EnrollErrorText '0x80180014') -like '*enrollment restriction*' -and (Get-EnrollErrorText '0x12345678') -eq ''
}
Check 'Verdict: any stop says what to do and changes nothing; fixes only say how many; none says the package can enroll as it is' {
    $s = Get-EnrollVerdict @((New-EnrollCheck 'a' 'X' 'fix' 'one'), (New-EnrollCheck 'b' 'X' 'stop' 'Windows Home' 'reimage'))
    $f = Get-EnrollVerdict @((New-EnrollCheck 'a' 'X' 'fix' 'one'), (New-EnrollCheck 'b' 'X' 'fix' 'two'), (New-EnrollCheck 'c' 'X' 'info' 'three'))
    $n = Get-EnrollVerdict @((New-EnrollCheck 'a' 'X' 'ok' 'one'), (New-EnrollCheck 'c' 'X' 'info' 'three'))
    # Joined, Entra accepts it, Intune hears from it: healthy (nothing to repair), even though a repair would leave and join again.
    $joinOk = @(Get-EnrollJoinCheck @{ AzureAdJoined = 'YES'; DomainJoined = 'NO'; DeviceAuthStatus = 'SUCCESS' })
    $now = [datetime]::UtcNow
    $h = Get-EnrollVerdict (@($joinOk) + @(Get-EnrollMdmCheck @([pscustomobject]@{ provider = 'MS DM Server'; lastSync = $now.AddDays(-1); certExpires = $now.AddDays(200) }) $now))
    $h2 = Get-EnrollVerdict (@($joinOk) + @(Get-EnrollMdmCheck @([pscustomobject]@{ provider = 'MS DM Server'; lastSync = $now.AddDays(-30); certExpires = $now.AddDays(200) }) $now))
    $net = Get-EnrollVerdict @((New-EnrollCheck 'network' 'Network' 'stop' 'Only on the Intune Wi-Fi'))
    $s.verdict -eq 'stop' -and $s.stopId -eq 'b' -and $s.text -like '*Windows Home*reimage*' -and $f.verdict -eq 'repairable' -and $f.text -like '*2 things*' -and $n.verdict -eq 'clear' -and
        $h.verdict -eq 'healthy' -and $h2.verdict -eq 'repairable' -and $net.stopId -eq 'network'
}
Check 'Check mode only reads: no check function writes anything, and the main flow changes nothing before a repair is asked for and the check found no stop and nothing healthy; no encoded commands or Invoke-Expression anywhere' {
    $text = [IO.File]::ReadAllText($script)
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($script, [ref]$null, [ref]$null)
    $isWrite = { param($n) $n -match '^(Set|New|Remove|Clear|Rename|Move|Copy|Register|Unregister|Install|Uninstall|Add|Enable|Disable|Start|Stop|Restart|Invoke-Expression|iex|BackupToAAD)(-|$)' -and $n -notin 'New-EnrollCheck', 'New-Object' }
    $fnWrites = @(foreach ($name in 'ConvertFrom-EnrollDsreg', 'ConvertFrom-EnrollDmTime', 'Get-EnrollJoinCheck', 'Get-EnrollMdmCheck', 'Get-EnrollVerdict', 'Get-EnrollEnrollments', 'Get-EnrollChecks', 'Get-EnrollOutcome', 'Get-EnrollMdmClearPlan', 'Get-EnrollBlockerPlan',
            'Get-EnrollPath', 'ConvertFrom-EnrollMdmErrors', 'Get-EnrollErrorText') {
            $fn = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
            if (-not $fn) { "missing $name" } else { @($fn.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.GetCommandName() } | Where-Object { $_ -and (& $isWrite $_) }) } })
    # In the main flow, the first change (the repair folder) comes after the exits for a check, a stop and a healthy device.
    $main = $text.Substring($text.IndexOf("if (`$MyInvocation.InvocationName -ne '.')"))
    $firstChange = $main.IndexOf('New-EnrollStateDir $StateDir')
    $gates = @("if (-not `$repairing) { exit 0 }", "if (`$state.mode -eq 'check' -or `$verdict.verdict -in 'stop', 'healthy')") | ForEach-Object { $main.IndexOf($_) }
    # Commands actually used (the help text may say "no Invoke-Expression").
    $all = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.GetCommandName() } | Where-Object { $_ })
    $fnWrites.Count -eq 0 -and $firstChange -gt 0 -and -not ($gates -contains -1) -and @($gates | Where-Object { $_ -gt $firstChange }).Count -eq 0 -and
        @($all | Where-Object { $_ -in 'Invoke-Expression', 'iex' }).Count -eq 0 -and $text -notmatch '(?i)-EncodedCommand|\s-enc\s' -and $text -match 'WriteAllText\(\$OutFile'
}
Check 'Repair plans touch only Intune: per Intune enrollment its eight registry keys and its EnterpriseMgmt tasks, only Intune MDM certificates, never another provider; blockers: DisableRegistration removed, the ConfigMgr flag set to 0; outcomes map stops to needs_network or needs_reimage' {
    $id = '0F7A1B2C-1111-2222-3333-444455556666'
    $p = Get-EnrollMdmClearPlan @([pscustomobject]@{ id = $id; provider = 'MS DM Server' }, [pscustomobject]@{ id = 'AAAAAAAA-1111-2222-3333-444455556666'; provider = 'SCCM' }) @(
        [pscustomobject]@{ Issuer = 'CN=Microsoft Intune MDM Device CA'; Thumbprint = 'AB12' }, [pscustomobject]@{ Issuer = 'CN=Contoso Issuing CA'; Thumbprint = 'CD34' })
    $none = Get-EnrollMdmClearPlan @() @()
    # A half-removed Intune enrollment (no ProviderID, Intune's discovery address) is cleared too; another service's is left.
    $halfId = 'BBBBBBBB-1111-2222-3333-444455556666'; $otherId = 'CCCCCCCC-1111-2222-3333-444455556666'
    $ph = Get-EnrollMdmClearPlan @([pscustomobject]@{ id = $halfId; provider = ''; discovery = 'https://enrollment.manage.microsoft.com/enrollmentserver/discovery.svc' },
        [pscustomobject]@{ id = $otherId; provider = ''; discovery = 'https://mdm.example.test/discovery' }) @()
    $b = Get-EnrollBlockerPlan ([pscustomobject]@{ DisableRegistration = 1 }) 1
    $b0 = Get-EnrollBlockerPlan ([pscustomobject]@{ DisableRegistration = 0 }) 0
    $p.keys.Count -eq 8 -and @($p.keys | Where-Object { $_ -notlike "*\$id" }).Count -eq 0 -and $p.tasks.Count -eq 1 -and $p.tasks[0] -eq "\Microsoft\Windows\EnterpriseMgmt\$id\" -and
        $p.certs.Count -eq 1 -and $p.certs[0] -eq 'AB12' -and $none.keys.Count -eq 0 -and $none.certs.Count -eq 0 -and
        $ph.keys.Count -eq 8 -and @($ph.keys | Where-Object { $_ -notlike "*\$halfId" }).Count -eq 0 -and $ph.tasks.Count -eq 1 -and
        $b.Count -eq 2 -and $b[0].name -eq 'DisableRegistration' -and $b[0].action -eq 'remove' -and $b[1].name -eq 'MmpcEnrollmentFlag' -and $b[1].action -eq 'zero' -and $b0.Count -eq 0 -and
        (Get-EnrollOutcome @{ verdict = 'healthy' }) -eq 'not_needed' -and (Get-EnrollOutcome @{ verdict = 'stop'; stopId = 'network' }) -eq 'needs_network' -and
        (Get-EnrollOutcome @{ verdict = 'stop'; stopId = 'endpoints' }) -eq 'needs_network' -and (Get-EnrollOutcome @{ verdict = 'stop'; stopId = 'windowsEdition' }) -eq 'needs_reimage' -and
        (Get-EnrollOutcome @{ verdict = 'stop'; stopId = 'pendingRestart' }) -eq 'failed' -and $null -eq (Get-EnrollOutcome @{ verdict = 'repairable' })
}
Check 'Repair runs as SYSTEM in a one-time task with the package in a folder only SYSTEM and Administrators can read; the package is removed at the end whatever happens, and the token with it' {
    $text = [IO.File]::ReadAllText($script)
    $text -match "New-ScheduledTaskPrincipal -UserId 'SYSTEM'" -and $text -match "icacls\.exe`" \`$Dir /inheritance:r /grant:r '\*S-1-5-18:\(OI\)\(CI\)F' '\*S-1-5-32-544:\(OI\)\(CI\)F'" -and
        $text -match '(?s)finally \{\s*if \(\$State\.package\) \{ Remove-Item -LiteralPath \$State\.package -Force -ErrorAction SilentlyContinue \}\s*\$State\.token = \$null' -and
        $text.IndexOf('New-EnrollStateDir $StateDir') -lt $text.IndexOf("`$pkg = Join-Path `$StateDir 'enroll.ppkg'")
}
Check 'Every repair, on the domain or not (Nick, 2026-11-19), gets the package: e2 to e9 in order, the package fetched for every device, never an enrollment with the device''s own credential, and the domain join never touched; when Intune does not take it, Windows'' own code is added in words' {
    $text = [IO.File]::ReadAllText($script)
    $ast = [System.Management.Automation.Language.Parser]::ParseFile($script, [ref]$null, [ref]$null)
    $steps = $ast.Find({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-EnrollRepairSteps' }, $true).Extent.Text
    $order = @("'e2' 'Leave the old Entra join'", "'e3' 'Clear the old Intune enrollment'", "'e4' 'Clear what blocks enrollment'", "'e5' 'Apply the enrollment package'", "'e6' 'Confirm the Entra join'",
        "'e7' 'Confirm Intune and the first check-in'", "'e8' 'Put back BitLocker and LAPS'", "'e9' 'Clean up'") | ForEach-Object { $steps.IndexOf($_) }
    $inOrder = -not ($order -contains -1) -and (($order | Sort-Object) -join ',') -eq ($order -join ',')
    $main = $text.Substring($text.IndexOf("if (`$MyInvocation.InvocationName -ne '.')"))
    # Commands the script runs: none leaves or joins the domain, none enrolls with the device credential.
    $cmds = @($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.CommandAst] }, $true) | ForEach-Object { $_.Extent.Text })
    # (Tool names whole: "djoin" alone would match inside AzureAdJoined.)
    $domainTouch = @($cmds | Where-Object { $_ -match '(?i)\bRemove-Computer\b|\bAdd-Computer\b|\bdjoin\.exe\b|\bnetdom\b|/unjoin\b|\bdeviceenroller\b|AutoEnrollMDM' })
    $inOrder -and -not $domainTouch.Count -and -not ($text -match "path -eq 'hybrid'\) \{\s*Start-EnrollRepairTask") -and
        $main.IndexOf('/secret/enrollmentPackage') -gt $main.IndexOf('New-EnrollStateDir $StateDir') -and $steps -match 'ConvertFrom-EnrollMdmErrors \$ev' -and $steps -match 'Get-EnrollErrorText \$err\.code' -and
        $steps -notmatch 'needs_hybrid_join'
}

$results | Format-Table Passed, Check, Detail -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if ($failed) { exit 1 }
