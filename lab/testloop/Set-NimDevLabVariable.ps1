#Requires -Version 5.1
<#
.SYNOPSIS
    Sets a task sequence variable on the test machine's lab sequences on dev (lab sequences only; a new version,
    approved here). Used for LabVirtual: a lab VM that reports a real model (Set-NimLabVMHardware.ps1) must still skip
    the BIOS step, which needs the maker's BIOS interface.
.EXAMPLE
    powershell -File lab\testloop\Set-NimDevLabVariable.ps1 -Variable LabVirtual -Value true
#>
param(
    [Parameter(Mandatory)] [string] $Variable,
    [Parameter(Mandatory)] [string] $Value,
    [string[]] $Names = @('Lab Windows 11 25H2 (VM)', 'Lab Windows 10 22H2 (VM)')
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force
foreach ($n in $Names) {
    $s = Get-NimDevSequence $n
    if (-not $s) { Write-Host "$n : not on dev"; continue }
    if (-not $s.sequence.lab) { throw "Refused: '$n' is not a lab sequence" }
    $vars = @{}; foreach ($p in $s.version.variables.PSObject.Properties) { $vars[$p.Name] = $p.Value }
    if ([string]$vars[$Variable] -eq $Value) { Write-Host "$n : $Variable is already $Value"; continue }
    $vars[$Variable] = $Value
    $r = Set-NimDevSequence -Name $n -Steps @($s.version.steps) -Variables $vars -Description ([string]$s.sequence.description) -Finish ([string]$s.sequence.finish) `
        -WindowsRelease ([string]$s.version.windowsRelease) -Lab -Notes "$Variable set to $Value for lab VMs."
    Write-Host ("{0} : v{1} {2}, {3} = {4}" -f $n, $r.Version, $r.State, $Variable, $Value)
}
