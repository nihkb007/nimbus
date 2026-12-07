<#
.SYNOPSIS
    Nimbus package (Intune app step): Cisco Secure Client Start Before Logon (SBL) for the first sign-in of a remote hybrid device.
.DESCRIPTION
    A domain-joined laptop imaged away from the office needs a domain controller for its first user sign-in. CONTOSO's Secure Client
    5.1.18.314 connects only after sign-in, so this turns on Start Before Logon for that one sign-in (Nick, 2026-10-24):
      0. on a freshly imaged device Secure Client itself is not there yet (Intune deploys it after enrollment): when the package
         carries the core VPN msi (*core-vpn-predeploy*.msi, same version) and the CONTOSO profile, they are installed first;
      1. installs the SBL module (the *sbl-predeploy*.msi in this package, same version as the installed Secure Client);
      2. sets <UseStartBeforeLogon UserControllable="false">true</UseStartBeforeLogon> in the CONTOSO profile (a backup is kept);
      3. registers the one-time task "Nimbus first sign-in cleanup" (SYSTEM, at every sign-in): once a domain user has signed in
         with a domain controller reached, it sets the line back to false, uninstalls the module and removes itself;
      4. writes the proof file the Nimbus step checks.
    SBL appears on the sign-in screen after a restart, so success is exit 3010 (Nimbus restarts at the end of first boot).
    Exit codes: 3010 done (restart to show SBL); 10 Cisco Secure Client (AnyConnect VPN) is not installed and the package
    carries no core VPN msi; 11 its version (or the package's core msi version) differs from the module's; 12 no *sbl-predeploy*.msi beside this script; 13 the CONTOSO profile is missing; 14 the profile
    could not be changed; anything else: msiexec's own code (its log is in the state folder).
.EXAMPLE
    powershell.exe -ExecutionPolicy Bypass -NoProfile -File Install-SblFirstLogon.ps1
#>
param(
    [string] $MsiPath = $(@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*sbl-predeploy*.msi' -ErrorAction SilentlyContinue) | Select-Object -First 1 -ExpandProperty FullName),
    [string] $CoreMsiPath = $(@(Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*core-vpn-predeploy*.msi' -ErrorAction SilentlyContinue) | Select-Object -First 1 -ExpandProperty FullName),
    [string] $ProfilePath = 'C:\ProgramData\Cisco\Cisco Secure Client\VPN\Profile\SecureClient-Full.xml',
    [string] $StateDir = (Join-Path $env:ProgramData 'Nimbus\SblFirstLogon'),
    [string] $ProofFile = (Join-Path $env:ProgramData 'Nimbus\sbl-first-logon.installed')
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SblFirstLogon.Common.ps1')
[void][IO.Directory]::CreateDirectory($StateDir)
$script:SblLog = Join-Path $StateDir 'install.log'

if (-not $MsiPath -or -not (Test-Path -LiteralPath $MsiPath)) { Write-SblLog 'No Start Before Logon module (*sbl-predeploy*.msi) beside this script; nothing was changed'; exit 12 }
$msiVersion = Get-SblMsiVersion $MsiPath
$core = Get-SecureClientCore
if (-not $core -and $CoreMsiPath -and (Test-Path -LiteralPath $CoreMsiPath)) {
    # A freshly imaged device: Secure Client itself first, from this package (Intune would install the same version later).
    $coreVersion = Get-SblMsiVersion $CoreMsiPath
    if ($msiVersion -and $coreVersion -and $coreVersion -ne $msiVersion) { Write-SblLog "The package's Secure Client is $coreVersion but its Start Before Logon module is $msiVersion; they must match. Nothing was changed"; exit 11 }
    $coreLog = Join-Path $StateDir 'core-vpn-install.log'
    Write-SblLog "Secure Client is not installed; installing $([IO.Path]::GetFileName($CoreMsiPath)) from the package first"
    $cp = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\msiexec.exe') -ArgumentList "/i `"$CoreMsiPath`" /qn /norestart /l*v `"$coreLog`"" -Wait -PassThru -WindowStyle Hidden
    if ($cp.ExitCode -notin 0, 3010, 1641) { Write-SblLog "Secure Client did not install: msiexec exited $($cp.ExitCode) (log: $coreLog)"; exit $cp.ExitCode }
    $core = Get-SecureClientCore
}
if (-not $core) { Write-SblLog 'Cisco Secure Client (AnyConnect VPN) is not installed and this package carries no core VPN msi; the Start Before Logon module needs it. Nothing was changed'; exit 10 }
if ($msiVersion -and $core.Version -ne $msiVersion) { Write-SblLog "Cisco Secure Client is $($core.Version) but the Start Before Logon module is $msiVersion; they must match. Nothing was changed"; exit 11 }
if (-not (Test-Path -LiteralPath $ProfilePath)) {
    # The CONTOSO profile from the package when the device has none yet (a fresh Secure Client).
    $packaged = Join-Path $PSScriptRoot ([IO.Path]::GetFileName($ProfilePath))
    if (Test-Path -LiteralPath $packaged) {
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($ProfilePath))
        Copy-Item -LiteralPath $packaged -Destination $ProfilePath -Force
        Write-SblLog "Placed the CONTOSO profile from the package: $ProfilePath"
    }
}
if (-not (Test-Path -LiteralPath $ProfilePath)) { Write-SblLog "The Secure Client profile is missing: $ProfilePath (and the package has none). Nothing was changed"; exit 13 }

$msiLog = Join-Path $StateDir 'sbl-module-install.log'
Write-SblLog "Installing $([IO.Path]::GetFileName($MsiPath)) (Secure Client $($core.Version))"
$p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\msiexec.exe') -ArgumentList "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`"" -Wait -PassThru -WindowStyle Hidden
if ($p.ExitCode -notin 0, 3010, 1641) { Write-SblLog "The module did not install: msiexec exited $($p.ExitCode) (log: $msiLog)"; exit $p.ExitCode }

$backup = Join-Path $StateDir ([IO.Path]::GetFileName($ProfilePath) + '.bak')
Copy-Item -LiteralPath $ProfilePath -Destination $backup -Force
try { $changed = Set-SblProfileFlag -Path $ProfilePath -On $true }
catch { Write-SblLog "The profile could not be changed: $($_.Exception.Message)"; exit 14 }
Write-SblLog "Start Before Logon turned on in $ProfilePath$(if (-not $changed) { ' (it already was)' }); backup $backup"

# The one-time cleanup: its scripts are copied out of the package folder (Nimbus removes that after the install).
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Invoke-SblFirstLogonCleanup.ps1'), (Join-Path $PSScriptRoot 'SblFirstLogon.Common.ps1') -Destination $StateDir -Force
$args0 = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$StateDir\Invoke-SblFirstLogonCleanup.ps1`" -ProfilePath `"$ProfilePath`" -StateDir `"$StateDir`" -ProofFile `"$ProofFile`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $args0
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
Register-ScheduledTask -TaskName $script:SblTaskName -Action $action -Principal $principal -Settings $settings -Trigger (New-ScheduledTaskTrigger -AtLogOn) -Force | Out-Null
Write-SblLog "Registered '$($script:SblTaskName)': after the first domain sign-in it turns Start Before Logon off and removes the module"

Set-Content -LiteralPath $ProofFile -Value ("Start Before Logon for the first sign-in: module $msiVersion installed $(Get-Date -Format o); profile $ProfilePath") -Encoding UTF8
Write-SblLog 'Done; Start Before Logon shows on the sign-in screen after a restart (exit 3010)'
exit 3010
