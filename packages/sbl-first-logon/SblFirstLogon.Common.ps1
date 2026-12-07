# Shared by Install-SblFirstLogon.ps1, Invoke-SblFirstLogonCleanup.ps1 and Uninstall-SblFirstLogon.ps1 (dot-sourced).
# Cisco Secure Client Start Before Logon (SBL) for the first sign-in of a remote hybrid device (Nick, 2026-10-24).

$script:SblTaskName = 'Nimbus first sign-in cleanup'
$script:SblDefaultProfile = 'C:\ProgramData\Cisco\Cisco Secure Client\VPN\Profile\SecureClient-Full.xml'

function Write-SblLog([string] $Message) {
    $line = '{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Message
    if ($script:SblLog) { try { Add-Content -LiteralPath $script:SblLog -Value $line -Encoding UTF8 } catch { } }
    Write-Output $line
}

function Get-SblUninstallEntries {
    # Installed programs (64 and 32 bit uninstall keys) with their product code (the key name).
    foreach ($root in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall') {
        foreach ($k in @(Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue)) {
            $p = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
            if ($p.DisplayName) { [pscustomobject]@{ Name = [string]$p.DisplayName; Version = [string]$p.DisplayVersion; ProductCode = $k.PSChildName } }
        }
    }
}

function Get-SecureClientCore {
    # The Secure Client (AnyConnect) VPN itself, or $null.
    @(Get-SblUninstallEntries | Where-Object { $_.Name -match '^Cisco (Secure Client|AnyConnect).*VPN' -and $_.Name -notmatch 'Start Before' }) | Select-Object -First 1
}

function Get-SblModule {
    # The Start Before Login module, or $null.
    @(Get-SblUninstallEntries | Where-Object { $_.Name -match 'Start Before Log' }) | Select-Object -First 1
}

function Get-SblMsiVersion([string] $Path) {
    # The module's version: from Cisco's file name (cisco-secure-client-win-5.1.18.314-sbl-predeploy-k9.msi), else the msi's ProductVersion.
    $m = [regex]::Match([IO.Path]::GetFileName($Path), '(\d+\.\d+\.\d+\.\d+)')
    if ($m.Success) { return $m.Groups[1].Value }
    try {
        $wi = New-Object -ComObject WindowsInstaller.Installer
        $db = $wi.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $wi, @($Path, 0))
        $view = $db.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $db, @("SELECT Value FROM Property WHERE Property = 'ProductVersion'"))
        [void]$view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null)
        $rec = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)
        if ($rec) { return [string]$rec.GetType().InvokeMember('StringData', 'GetProperty', $null, $rec, 1) }
    } catch { }
    return $null
}

function Set-SblProfileFlag([string] $Path, [bool] $On) {
    <# Sets UseStartBeforeLogon in a Secure Client profile to true or false. Only that value changes; every other byte of the file
       stays as it was (encoding and BOM included). A profile without the element gets it in ClientInitialization, with
       UserControllable="false". The result must still be valid XML, or nothing is written. #>
    $bytes = [IO.File]::ReadAllBytes($Path)
    $enc = New-Object Text.UTF8Encoding($false); $skip = 0
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $enc = New-Object Text.UTF8Encoding($true); $skip = 3 }
    elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { $enc = New-Object Text.UnicodeEncoding($false, $true); $skip = 2 }
    $text = $enc.GetString($bytes, $skip, $bytes.Length - $skip)
    $want = $(if ($On) { 'true' } else { 'false' })
    $rx = New-Object Text.RegularExpressions.Regex '(<UseStartBeforeLogon\b[^>]*>)\s*(true|false)\s*(</UseStartBeforeLogon>)', 'IgnoreCase'
    if ($rx.IsMatch($text)) { $new = $rx.Replace($text, ('${1}' + $want + '${3}'), 1) }
    else {
        $ci = New-Object Text.RegularExpressions.Regex '<ClientInitialization>'
        if (-not $ci.IsMatch($text)) { throw "The profile has no ClientInitialization section: $Path" }
        $new = $ci.Replace($text, ('<ClientInitialization>' + "`r`n`t`t" + '<UseStartBeforeLogon UserControllable="false">' + $want + '</UseStartBeforeLogon>'), 1)
    }
    $null = [xml]$new
    if ($new -ceq $text) { return $false }
    $out = $enc.GetPreamble() + $enc.GetBytes($new)
    [IO.File]::WriteAllBytes($Path, [byte[]]$out)
    return $true
}
