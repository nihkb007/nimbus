<#
.SYNOPSIS
    Company BitLocker for Nimbus (a run-script step at first boot, as SYSTEM, after the joins), matching the SCCM image's Enable BitLocker
    step: a TPM protector, used space only, XTS-AES 128, and a recovery password backed up to Active Directory (domain joined) or to
    Microsoft Entra ID (Entra joined). Upload it in the Content Library (Scripts and files) and use it as params.script of a run-script step.
.DESCRIPTION
    Nobody is ever locked out without a stored key: when the recovery password cannot be stored yet (a laptop imaged at home has no domain
    controller in reach), the drive still encrypts but its protection stays suspended, and a SYSTEM task tries again at every start and every
    hour, then turns protection on and removes itself. Output lines "NIMBUS-SET BitLockerState=..." tell later steps and the job what happened.
.PARAMETER Escrow
    auto (domain joined: AD; Entra joined only: Entra ID), ad, entra.
.PARAMETER Retry
    Set by the retry task.
#>
param([ValidateSet('auto', 'ad', 'entra')] [string] $Escrow = 'auto', [string] $Method = 'XtsAes128', [switch] $Retry)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:ProgramData 'Nimbus\BitLocker'
$taskName = 'Nimbus BitLocker key backup'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$logFile = Join-Path $dir 'bitlocker.log'
function Write-Log([string] $Text) { $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Text; Add-Content -Path $logFile -Value $line; Write-Output $line }

$drive = $env:SystemDrive
$cs = Get-CimInstance Win32_ComputerSystem
$dsreg = @(& "$env:SystemRoot\System32\dsregcmd.exe" /status 2>$null)
$entraJoined = [bool]($dsreg | Select-String -Pattern '^\s*AzureAdJoined\s*:\s*YES' -Quiet)
$targets = switch ($Escrow) { 'ad' { @('ad') } 'entra' { @('entra') } default { if ($cs.PartOfDomain) { @('ad') } elseif ($entraJoined) { @('entra') } else { @() } } }
if (-not $targets.Count) { Write-Log 'Neither domain nor Entra joined: no place to store a recovery password, BitLocker not turned on'; Write-Output 'NIMBUS-SET BitLockerState=no-escrow'; exit 1 }

$tpm = Get-Tpm
if (-not $tpm.TpmPresent -or -not $tpm.TpmReady) { Write-Log "No ready TPM (present $($tpm.TpmPresent), ready $($tpm.TpmReady)): BitLocker not turned on"; Write-Output 'NIMBUS-SET BitLockerState=no-tpm'; exit 2 }

# The BitLocker cmdlets print a new recovery password in a warning ("ACTIONS REQUIRED ... Save this numerical recovery password"), and
# this script's output goes into the job's logs: warnings and information are never written (IMG0001195, 2026-11-05).
$WarningPreference = 'SilentlyContinue'; $InformationPreference = 'SilentlyContinue'
$quiet = @{ WarningAction = 'SilentlyContinue' }

$v = Get-BitLockerVolume -MountPoint $drive
# The recovery password first: the company's Group Policy refuses to encrypt before one exists ("Group Policy settings require that a
# recovery password be specified before encrypting the drive", 0x8031002C, IMG0001195).
$rp = @($v.KeyProtector | Where-Object { $_.KeyProtectorType -eq 'RecoveryPassword' }) | Select-Object -First 1
if (-not $rp) {
    Add-BitLockerKeyProtector -MountPoint $drive -RecoveryPasswordProtector @quiet 3>$null 6>$null | Out-Null
    $v = Get-BitLockerVolume -MountPoint $drive
    $rp = @($v.KeyProtector | Where-Object { $_.KeyProtectorType -eq 'RecoveryPassword' }) | Select-Object -First 1
    Write-Log "Recovery password protector added ($($rp.KeyProtectorId))"
}
$tpmProtectors = @($v.KeyProtector | Where-Object { $_.KeyProtectorType -eq 'Tpm' })
if ($v.VolumeStatus -eq 'FullyDecrypted') {
    # Encryption starts with the TPM protector. A TPM protector left by an earlier try that did not start encryption is taken off first,
    # so Enable-BitLocker can add it (the drive is not encrypted, so nothing depends on it).
    foreach ($t in $tpmProtectors) { Remove-BitLockerKeyProtector -MountPoint $drive -KeyProtectorId $t.KeyProtectorId @quiet 3>$null 6>$null | Out-Null }
    Enable-BitLocker -MountPoint $drive -EncryptionMethod $Method -UsedSpaceOnly -TpmProtector -SkipHardwareTest @quiet 3>$null 6>$null | Out-Null
    Write-Log "Encryption started on $drive ($Method, used space only, TPM protector)"
    $v = Get-BitLockerVolume -MountPoint $drive
}
elseif (-not $tpmProtectors.Count) {
    Add-BitLockerKeyProtector -MountPoint $drive -TpmProtector @quiet 3>$null 6>$null | Out-Null
    Write-Log "TPM protector added on $drive (it was already $($v.VolumeStatus))"
    $v = Get-BitLockerVolume -MountPoint $drive
}

$stored = @()
foreach ($t in $targets) {
    try {
        if ($t -eq 'ad') { Backup-BitLockerKeyProtector -MountPoint $drive -KeyProtectorId $rp.KeyProtectorId @quiet 3>$null 6>$null | Out-Null }
        else { BackupToAAD-BitLockerKeyProtector -MountPoint $drive -KeyProtectorId $rp.KeyProtectorId @quiet 3>$null 6>$null | Out-Null }
        $stored += $t; Write-Log "Recovery password stored in $(if ($t -eq 'ad') { 'Active Directory' } else { 'Microsoft Entra ID' })"
    }
    catch { Write-Log "Recovery password not stored in $t yet: $($_.Exception.Message)" }
}

if ($stored.Count -eq $targets.Count) {
    if ((Get-BitLockerVolume -MountPoint $drive).ProtectionStatus -ne 'On') { Resume-BitLocker -MountPoint $drive @quiet 3>$null 6>$null | Out-Null }
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Log "BitLocker protection on for $drive; recovery password in $($stored -join ' and ')"
    Write-Output "NIMBUS-SET BitLockerState=on"
    exit 0
}

# Not stored yet: encrypt on, protection suspended (no lockout without a stored key), and try again at every start and every hour.
Suspend-BitLocker -MountPoint $drive -RebootCount 0 @quiet 3>$null 6>$null | Out-Null
$self = Join-Path $dir 'Enable-CompanyBitLocker.ps1'
if ($PSCommandPath -ne $self) { Copy-Item $PSCommandPath $self -Force }
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$self`" -Escrow $Escrow -Method $Method -Retry"
$triggers = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 1)))
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Write-Log "Protection suspended until the recovery password is stored in $($targets -join ' and '); the task '$taskName' tries again at every start and every hour"
Write-Output 'NIMBUS-SET BitLockerState=waiting-for-key-backup'
exit 0
