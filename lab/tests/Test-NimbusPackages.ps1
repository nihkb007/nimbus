#Requires -Version 5.1
<#
.SYNOPSIS
    Checks the Nimbus app packages in packages\ without installing anything: the Start Before Logon first sign-in package's
    profile edit (only the one value changes, byte for byte otherwise), its version check, and that its scripts stop cleanly
    with their exit codes when the module or Secure Client is missing (nothing changed). Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusPackages.ps1
#>
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
$pkg = Join-Path $repo 'packages\sbl-first-logon'
. (Join-Path $pkg 'SblFirstLogon.Common.ps1')
$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
}
$tmp = Join-Path $env:TEMP ('nimbus-pkg-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); [void][IO.Directory]::CreateDirectory($tmp)
$profileText = "<?xml version=`"1.0`" encoding=`"UTF-8`"?>`r`n<AnyConnectProfile xmlns=`"http://schemas.xmlsoap.org/encoding/`" xmlns:xsi=`"http://www.w3.org/2001/XMLSchema-instance`">`r`n`t<ClientInitialization>`r`n`t`t<UseStartBeforeLogon UserControllable=`"false`">false</UseStartBeforeLogon>`r`n`t`t<AutomaticVPNPolicy>true`r`n`t`t`t<TrustedNetworkPolicy>Disconnect</TrustedNetworkPolicy>`r`n`t`t</AutomaticVPNPolicy>`r`n`t</ClientInitialization>`r`n</AnyConnectProfile>`r`n"

Check 'SBL profile: only UseStartBeforeLogon changes (encoding, BOM, attributes and every other byte kept); turning it back gives the original file' {
    $f = Join-Path $tmp 'p1.xml'; $orig = [byte[]](0xEF, 0xBB, 0xBF) + [Text.Encoding]::UTF8.GetBytes($profileText); [IO.File]::WriteAllBytes($f, $orig)
    $on = Set-SblProfileFlag -Path $f -On $true
    $after = [IO.File]::ReadAllBytes($f); $afterText = [Text.Encoding]::UTF8.GetString($after, 3, $after.Length - 3)
    $again = Set-SblProfileFlag -Path $f -On $true
    $off = Set-SblProfileFlag -Path $f -On $false
    $back = [IO.File]::ReadAllBytes($f)
    $on -and -not $again -and $off -and $after[0] -eq 0xEF -and $afterText -eq $profileText.Replace('"false">false<', '"false">true<') -and
        [Convert]::ToBase64String($back) -eq [Convert]::ToBase64String($orig)
}
Check 'SBL profile: a profile without the setting gets it in ClientInitialization; UTF-16 stays UTF-16; a profile without ClientInitialization is refused untouched' {
    $f = Join-Path $tmp 'p2.xml'; $noEl = $profileText -replace "`t`t<UseStartBeforeLogon[^\n]*\n", ''
    [IO.File]::WriteAllText($f, $noEl, (New-Object Text.UnicodeEncoding($false, $true)))
    $r = Set-SblProfileFlag -Path $f -On $true
    $b = [IO.File]::ReadAllBytes($f); $t = [IO.File]::ReadAllText($f)
    $g = Join-Path $tmp 'p3.xml'; [IO.File]::WriteAllText($g, '<AnyConnectProfile><ServerList/></AnyConnectProfile>'); $before = [IO.File]::ReadAllText($g)
    $refused = $false; try { Set-SblProfileFlag -Path $g -On $true | Out-Null } catch { $refused = $_.Exception.Message -like '*no ClientInitialization*' }
    $r -and $b[0] -eq 0xFF -and $b[1] -eq 0xFE -and $t -match '<ClientInitialization>\s*<UseStartBeforeLogon UserControllable="false">true</UseStartBeforeLogon>' -and
        $refused -and [IO.File]::ReadAllText($g) -eq $before
}
Check 'SBL module version: read from Cisco''s file name' {
    (Get-SblMsiVersion 'C:\x\cisco-secure-client-win-5.1.18.314-sbl-predeploy-k9.msi') -eq '5.1.18.314'
}
Check 'SBL install: without the module msi it stops with exit 12, and without Secure Client with exit 10, changing nothing (no proof, no task)' {
    $state = Join-Path $tmp 'state'; $proof = Join-Path $tmp 'proof.installed'
    $noMsi = Join-Path $tmp 'nomsi'; [void][IO.Directory]::CreateDirectory($noMsi)
    Copy-Item (Join-Path $pkg '*.ps1') $noMsi
    $p1 = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$noMsi\Install-SblFirstLogon.ps1`" -StateDir `"$state`" -ProofFile `"$proof`" -ProfilePath `"$tmp\p1.xml`"" -Wait -PassThru -WindowStyle Hidden
    $withMsi = Join-Path $tmp 'withmsi'; [void][IO.Directory]::CreateDirectory($withMsi)
    Copy-Item (Join-Path $pkg '*.ps1') $withMsi; [IO.File]::WriteAllText((Join-Path $withMsi 'cisco-secure-client-win-5.1.18.314-sbl-predeploy-k9.msi'), 'not a real msi')
    $p2 = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$withMsi\Install-SblFirstLogon.ps1`" -StateDir `"$state`" -ProofFile `"$proof`" -ProfilePath `"$tmp\p1.xml`"" -Wait -PassThru -WindowStyle Hidden
    $log = [IO.File]::ReadAllText((Join-Path $state 'install.log'))
    $coreHere = Get-SecureClientCore
    $p1.ExitCode -eq 12 -and $log -match 'No Start Before Logon module' -and -not (Test-Path $proof) -and
        ($coreHere -or ($p2.ExitCode -eq 10 -and $log -match 'Cisco Secure Client \(AnyConnect VPN\) is not installed')) -and
        -not (Get-ScheduledTask -TaskName $script:SblTaskName -ErrorAction SilentlyContinue)
}
Check 'SBL install on a fresh device: a packaged core VPN of another version than the module stops it with exit 11 before anything is installed' {
    $state = Join-Path $tmp 'state2'; $proof = Join-Path $tmp 'proof2.installed'
    $dir = Join-Path $tmp 'mismatch'; [void][IO.Directory]::CreateDirectory($dir)
    Copy-Item (Join-Path $pkg '*.ps1') $dir
    [IO.File]::WriteAllText((Join-Path $dir 'cisco-secure-client-win-5.1.18.314-sbl-predeploy-k9.msi'), 'not a real msi')
    [IO.File]::WriteAllText((Join-Path $dir 'cisco-secure-client-win-5.1.14.145-core-vpn-predeploy-k9.msi'), 'not a real msi')
    if (Get-SecureClientCore) { return $true }
    $p = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$dir\Install-SblFirstLogon.ps1`" -StateDir `"$state`" -ProofFile `"$proof`" -ProfilePath `"$tmp\nope\p.xml`"" -Wait -PassThru -WindowStyle Hidden
    $log = [IO.File]::ReadAllText((Join-Path $state 'install.log'))
    $p.ExitCode -eq 11 -and $log -match "package's Secure Client is 5\.1\.14\.145 but its Start Before Logon module is 5\.1\.18\.314" -and -not (Test-Path $proof) -and -not (Test-Path (Join-Path $state 'core-vpn-install.log'))
}
Check 'SBL cleanup: on a Windows that is not in a domain it changes nothing; it only acts after a domain user signed in with a domain controller reached' {
    $src = [IO.File]::ReadAllText((Join-Path $pkg 'Invoke-SblFirstLogonCleanup.ps1'))
    $inDomain = (Get-CimInstance Win32_ComputerSystem).PartOfDomain
    $state = Join-Path $tmp 'cstate'
    if (-not $inDomain) {
        $p = Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$pkg\Invoke-SblFirstLogonCleanup.ps1`" -StateDir `"$state`" -ProfilePath `"$tmp\p1.xml`" -ProofFile `"$tmp\none`"" -Wait -PassThru -WindowStyle Hidden
        if ($p.ExitCode -ne 0 -or [IO.File]::ReadAllText((Join-Path $state 'cleanup.log')) -notmatch 'not in a domain') { return $false }
    }
    $src -match 'if \(\$isDomainUser -and \$dc\) \{ break \}' -and $src.IndexOf('Set-SblProfileFlag -Path $ProfilePath -On $false') -gt $src.IndexOf('if (-not $dc)') -and
        $src -match 'Unregister-ScheduledTask -TaskName \$script:SblTaskName'
}
Check 'SBL install: success is exit 3010 (a restart shows SBL at the sign-in screen); the proof file is the one the Nimbus step checks' {
    $src = [IO.File]::ReadAllText((Join-Path $pkg 'Install-SblFirstLogon.ps1'))
    $src -match "(?m)^exit 3010\s*$" -and $src -match [regex]::Escape("Nimbus\sbl-first-logon.installed") -and $src -match 'Register-ScheduledTask -TaskName \$script:SblTaskName'
}

[IO.Directory]::Delete($tmp, $true)
$results | Format-Table -AutoSize -Wrap
$failed = @($results | Where-Object { -not $_.Passed }).Count
"$($results.Count - $failed) of $($results.Count) checks passed"
exit $(if ($failed) { 1 } else { 0 })
