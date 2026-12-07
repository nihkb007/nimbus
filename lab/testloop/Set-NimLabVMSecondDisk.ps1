#Requires -Version 5.1
<#
.SYNOPSIS
    Gives a lab VM a second internal disk on an NVMe controller (faster than its SATA disk), or takes it away again,
    for the partition test: Windows must land on the fastest drive and every other internal drive must be cleaned
    (laptop's 19:30 list, C1). The disk file stays in the VM's folder when it is taken away. Run with the VM off.
.EXAMPLE
    powershell -File lab\testloop\Set-NimLabVMSecondDisk.ps1 -Name NIMTEST-02
    powershell -File lab\testloop\Set-NimLabVMSecondDisk.ps1 -Name NIMTEST-02 -Remove
#>
param(
    [Parameter(Mandatory)] [string] $Name,
    [int] $SizeGB = 80,
    [string] $LabDir = 'C:\Users\you\Documents\Nimbus\Build\lab',
    [switch] $Remove
)
$ErrorActionPreference = 'Stop'
if ($Name -notmatch '^NIMTEST-') { throw 'Lab VMs only (NIMTEST-*)' }
$vb = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
$info = & $vb showvminfo $Name --machinereadable
if (($info | Where-Object { $_ -match '^VMState=' }) -notmatch '"poweroff"|"aborted"') { throw "$Name must be off" }
$hasNvme = [bool]($info | Where-Object { $_ -match '^storagecontrollername\d+="NVMe"' })
$file = Join-Path $LabDir "vms\$Name\$Name-nvme.vdi"
if ($Remove) {
    if ($hasNvme) {
        & $vb storageattach $Name --storagectl NVMe --port 0 --device 0 --medium none
        & $vb storagectl $Name --name NVMe --remove
    }
    Write-Host "$Name has its SATA disk only (the NVMe disk file stays at $file)"
    return
}
if (-not $hasNvme) { & $vb storagectl $Name --name NVMe --add pcie --controller NVMe --portcount 1 --bootable on }
if (-not (Test-Path $file)) { & $vb createmedium disk --filename $file --size ($SizeGB * 1024) --format VDI | Out-Null }
& $vb storageattach $Name --storagectl NVMe --port 0 --device 0 --type hdd --medium $file --nonrotational on
& $vb showvminfo $Name --machinereadable | Where-Object { $_ -match '^"?(SATA|NVMe)' }
