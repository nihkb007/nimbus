<#
.SYNOPSIS
    The one-time task "Nimbus first sign-in cleanup" (SYSTEM, at every sign-in), registered by Install-SblFirstLogon.ps1.
.DESCRIPTION
    Once a domain user has signed in on this device with a domain controller reached (through Start Before Logon's VPN or at the
    office), Windows keeps that sign-in cached, so Start Before Logon is no longer needed: the profile line goes back to false,
    the SBL module is uninstalled, and this task removes itself. A local account's sign-in, or one with no domain controller
    reachable, changes nothing (the task waits for the next sign-in). Log: <StateDir>\cleanup.log.
#>
param(
    [string] $ProfilePath = 'C:\ProgramData\Cisco\Cisco Secure Client\VPN\Profile\SecureClient-Full.xml',
    [string] $StateDir = (Join-Path $env:ProgramData 'Nimbus\SblFirstLogon'),
    [string] $ProofFile = (Join-Path $env:ProgramData 'Nimbus\sbl-first-logon.installed'),
    [int] $WaitSeconds = 120
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SblFirstLogon.Common.ps1')
[void][IO.Directory]::CreateDirectory($StateDir)
$script:SblLog = Join-Path $StateDir 'cleanup.log'

$cs = Get-CimInstance Win32_ComputerSystem
if (-not $cs.PartOfDomain) { Write-SblLog 'This Windows is not in a domain; nothing to do'; exit 0 }
$domain = $env:USERDOMAIN
# The signed-in user can take a moment to show; the VPN may still be connecting.
$until = (Get-Date).AddSeconds($WaitSeconds)
do {
    $user = [string](Get-CimInstance Win32_ComputerSystem).UserName
    $isDomainUser = $user -and $domain -and $user -like "$domain\*"
    $dc = $false; if ($isDomainUser) { try { $dc = [bool](Test-ComputerSecureChannel -ErrorAction Stop) } catch { } }
    if ($isDomainUser -and $dc) { break }
    Start-Sleep -Seconds 10
} while ((Get-Date) -lt $until)
if (-not $isDomainUser) { Write-SblLog "The sign-in was not a domain user ($(if ($user) { $user } else { 'nobody yet' })); waiting for the next"; exit 0 }
if (-not $dc) { Write-SblLog "$user signed in, but no domain controller answered; Start Before Logon stays for the next sign-in"; exit 0 }

Write-SblLog "$user signed in with a domain controller reached; Windows has the sign-in cached, so Start Before Logon goes"
if (Test-Path -LiteralPath $ProfilePath) {
    try { $changed = Set-SblProfileFlag -Path $ProfilePath -On $false; Write-SblLog "Start Before Logon turned off in the profile$(if (-not $changed) { ' (it already was, likely the headend profile)' })" }
    catch { Write-SblLog "The profile could not be changed: $($_.Exception.Message)" }
}
$m = Get-SblModule
if ($m) {
    $log = Join-Path $StateDir 'sbl-module-uninstall.log'
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\msiexec.exe') -ArgumentList "/x $($m.ProductCode) /qn /norestart /l*v `"$log`"" -Wait -PassThru -WindowStyle Hidden
    Write-SblLog "Uninstalled $($m.Name) $($m.Version): msiexec exited $($p.ExitCode) (log: $log)"
    if ($p.ExitCode -notin 0, 3010, 1641, 1605) { Write-SblLog 'The module is still there; the task stays and tries at the next sign-in'; exit 1 }
}
else { Write-SblLog 'The Start Before Logon module was not installed (already removed)' }
Remove-Item -LiteralPath $ProofFile -Force -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $script:SblTaskName -Confirm:$false -ErrorAction SilentlyContinue
Write-SblLog 'Done: the task removed itself'
exit 0
