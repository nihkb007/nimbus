#Requires -Version 5.1
<#
.SYNOPSIS
    Lab check, run by the run-script step at first boot (as SYSTEM, hidden): proves that what the
    lab task sequence set through variables and steps really landed in the new Windows. Prints one
    line per check and exits 1 when any check failed, which fails the step and the job.
    Lab only; served by the mock with its SHA-256 pinned in the plan.
#>
param(
    [Parameter(Mandatory)] [string] $Marker,
    [string] $TimeZone,
    [string] $DriverInf,
    [string] $RemovedApps
)
$ErrorActionPreference = 'Stop'
$failed = 0
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test) } catch { $ok = $false; $Name += " ($($_.Exception.Message))" }
    if ($ok) { "LAB CHECK PASS: $Name" } else { "LAB CHECK FAIL: $Name"; $script:failed++ }
}

Check 'Offline registry, HKLM\SOFTWARE' { (Get-ItemProperty 'HKLM:\SOFTWARE\Nimbus\Lab' -ErrorAction Stop).Marker -eq $Marker }
Check 'Offline registry, HKLM\SYSTEM (CurrentControlSet)' { (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\NimbusLab' -ErrorAction Stop).Marker -eq $Marker }
Check 'Offline registry, a policy (consumer features off)' { (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\CloudContent' -ErrorAction Stop).DisableWindowsConsumerFeatures -eq 1 }
Check 'Offline registry, the default user (every new account)' {
    & reg.exe load 'HKLM\NimbusLabCheck' "$env:SystemDrive\Users\Default\NTUSER.DAT" | Out-Null
    try { (Get-ItemProperty 'HKLM:\NimbusLabCheck\Software\Nimbus\Lab' -ErrorAction Stop).Marker -eq $Marker }
    finally { [gc]::Collect(); [gc]::WaitForPendingFinalizers(); & reg.exe unload 'HKLM\NimbusLabCheck' | Out-Null }
}
Check 'Task sequence variables reach scripts (NIMBUS_JobNumber, NIMBUS_Vendor)' { $env:NIMBUS_JobNumber -like 'IMG*' -and $env:NIMBUS_Vendor }
Check 'Awake during setup: the Nimbus setup power plan, no sleep, lid does nothing' {
    $active = (& powercfg.exe /getactivescheme) -join ' '
    if ($active -notmatch '6f8a2c34-9b1e-4d7a-8a52-3e1c0b4d9a10') { throw "active plan: $active" }
    # From the plan's own values in the registry: powercfg /q hides settings a device has no use
    # for (no lid on a desktop or a VM), and the check must read them anyway.
    $plan = 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes\6f8a2c34-9b1e-4d7a-8a52-3e1c0b4d9a10'
    $want = [ordered]@{
        'sleep after'  = '238c9fa8-0aad-41ed-83f4-97be242c8f20\29f6c1db-86da-48c5-9fdb-f2b67b1f44da'
        'lid closed'   = '4f971e89-eebd-4455-a8de-9e59040e7347\5ca83367-6e45-459f-a27b-476b1d01c936'
    }
    $wrong = @(foreach ($k in $want.Keys) {
        $v = Get-ItemProperty "$plan\$($want[$k])" -ErrorAction SilentlyContinue
        if (-not $v -or $v.ACSettingIndex -ne 0 -or $v.DCSettingIndex -ne 0) { "$k AC $($v.ACSettingIndex) DC $($v.DCSettingIndex)" }
    })
    if ($wrong.Count) { throw ($wrong -join '; ') }
    $true
}
if ($env:NIMBUS_WindowsBuild) {
    # The release the task sequence chose (OSDWindowsRelease) is the Windows that is running.
    Check "Windows $env:NIMBUS_WindowsRelease (build $env:NIMBUS_WindowsBuild) installed" {
        $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop
        if ($cv.CurrentBuildNumber -ne $env:NIMBUS_WindowsBuild -or ($env:NIMBUS_WindowsRelease -and $cv.DisplayVersion -ne $env:NIMBUS_WindowsRelease)) {
            throw "running build $($cv.CurrentBuildNumber), version $($cv.DisplayVersion)"
        }
        $true
    }
}
if ($TimeZone) { Check "Time zone from a variable ($TimeZone)" { (& tzutil.exe /g).Trim() -eq $TimeZone } }
if ($RemovedApps) {
    Check 'Removed built-in apps are gone' {
        $left = @(Get-AppxProvisionedPackage -Online | Where-Object { $n = $_.DisplayName; @($RemovedApps -split ';' | Where-Object { $n -like $_ }).Count })
        if ($left.Count) { throw "still there: $($left.DisplayName -join ', ')" }
        $true
    }
}
if ($DriverInf) { Check "Driver pack added ($DriverInf)" { @(Get-WindowsDriver -Online | Where-Object { $_.OriginalFileName -like "*\$DriverInf" }).Count -gt 0 } }

"NIMBUS-SET LabCheck=$(if ($failed) { 'failed' } else { 'passed' })"
exit $(if ($failed) { 1 } else { 0 })
