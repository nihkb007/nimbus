<#
.SYNOPSIS
    Uninstall for the "Start Before Logon for the first sign-in" package (Intune's uninstall command): Start Before Logon off in
    the profile, the SBL module removed, the cleanup task and the proof file gone. Exit 0, or msiexec's code when the module
    could not be removed.
.EXAMPLE
    powershell.exe -ExecutionPolicy Bypass -NoProfile -File Uninstall-SblFirstLogon.ps1
#>
param(
    [string] $ProfilePath = 'C:\ProgramData\Cisco\Cisco Secure Client\VPN\Profile\SecureClient-Full.xml',
    [string] $StateDir = (Join-Path $env:ProgramData 'Nimbus\SblFirstLogon'),
    [string] $ProofFile = (Join-Path $env:ProgramData 'Nimbus\sbl-first-logon.installed')
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'SblFirstLogon.Common.ps1')
[void][IO.Directory]::CreateDirectory($StateDir)
$script:SblLog = Join-Path $StateDir 'uninstall.log'
if (Test-Path -LiteralPath $ProfilePath) {
    try { [void](Set-SblProfileFlag -Path $ProfilePath -On $false); Write-SblLog 'Start Before Logon turned off in the profile' } catch { Write-SblLog "The profile could not be changed: $($_.Exception.Message)" }
}
$code = 0
$m = Get-SblModule
if ($m) {
    $log = Join-Path $StateDir 'sbl-module-uninstall.log'
    $p = Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\msiexec.exe') -ArgumentList "/x $($m.ProductCode) /qn /norestart /l*v `"$log`"" -Wait -PassThru -WindowStyle Hidden
    Write-SblLog "Uninstalled $($m.Name) $($m.Version): msiexec exited $($p.ExitCode)"
    if ($p.ExitCode -notin 0, 3010, 1641, 1605) { $code = $p.ExitCode }
}
Unregister-ScheduledTask -TaskName $script:SblTaskName -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $ProofFile -Force -ErrorAction SilentlyContinue
Write-SblLog "Done (exit $code)"
exit $code
