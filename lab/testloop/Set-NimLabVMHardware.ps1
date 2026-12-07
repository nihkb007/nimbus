#Requires -Version 5.1
<#
.SYNOPSIS
    Makes a lab VM report itself as a real model to Windows (VirtualBox DMI), so ServiceNow picks that model's real
    driver pack and the engine downloads and installs it: the driver pipeline tested without the hardware (Nick,
    2026-10-09: "The drivers automatically downloading and installing is a huge thing"). The serial stays the lab one.
    -Reset puts the VM back to "Nimbus Lab NIMTEST". Run with the VM off.
.EXAMPLE
    powershell -File lab\testloop\Set-NimLabVMHardware.ps1 -Name NIMTEST-02 -Model ThinkPadT14Gen5
#>
param(
    [Parameter(Mandatory)] [string] $Name,
    [ValidateSet('ThinkPadT14Gen5', 'Latitude5450', 'Latitude7450')] [string] $Model,
    [switch] $Reset
)
$ErrorActionPreference = 'Stop'
$vb = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
$models = @{
    # Lenovo: Win32_ComputerSystem.Model is the machine type model (the first 4 characters match Lenovo's catalog);
    # the friendly name is in Win32_ComputerSystemProduct.Version.
    ThinkPadT14Gen5 = @{ DmiSystemVendor = 'LENOVO'; DmiSystemProduct = '21MLS0XY00'; DmiSystemVersion = 'ThinkPad T14 Gen 5'; DmiSystemFamily = 'ThinkPad T14 Gen 5'; DmiBoardVendor = 'LENOVO'; DmiBoardProduct = '21MLS0XY00' }
    Latitude5450    = @{ DmiSystemVendor = 'Dell Inc.'; DmiSystemProduct = 'Latitude 5450'; DmiSystemVersion = ''; DmiSystemFamily = 'Latitude'; DmiBoardVendor = 'Dell Inc.'; DmiBoardProduct = '0X1Y2Z'; DmiSystemSKU = '0CB2' }
    # A Dell with no driver pack row on dev: ServiceNow asks Nimbus Server for it (driver-pack, the pending path).
    Latitude7450    = @{ DmiSystemVendor = 'Dell Inc.'; DmiSystemProduct = 'Latitude 7450'; DmiSystemVersion = ''; DmiSystemFamily = 'Latitude'; DmiBoardVendor = 'Dell Inc.'; DmiBoardProduct = '0V7450'; DmiSystemSKU = '0CC1' }
}
$keys = 'DmiSystemVendor', 'DmiSystemProduct', 'DmiSystemVersion', 'DmiSystemFamily', 'DmiBoardVendor', 'DmiBoardProduct', 'DmiSystemSKU'
$values = if ($Reset) { @{ DmiSystemVendor = 'Nimbus Lab'; DmiSystemProduct = 'NIMTEST' } } else { $models[$Model] }
if (-not $values) { throw 'Name a -Model, or -Reset' }
foreach ($k in $keys) {
    $v = [string]$values[$k]
    $path = "VBoxInternal/Devices/efi/0/Config/$k"
    # An empty value removes the setting (VirtualBox then reports its own default).
    if ($v) { & $vb setextradata $Name $path $v } else { & $vb setextradata $Name $path }
}
& $vb getextradata $Name enumerate | Where-Object { $_ -match 'Dmi' }
