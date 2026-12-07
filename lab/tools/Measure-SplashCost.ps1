#Requires -Version 5.1
<#
.SYNOPSIS
    Measures how much CPU the splash takes while it shows a job in progress, drawn in software as
    in WinPE, in a maximized window on this machine's screen. Lab only: compare before and after a
    change to the animations. Prints the share of one CPU core over -Seconds.
.EXAMPLE
    powershell -File lab\tools\Measure-SplashCost.ps1 -OutDir C:\Users\you\Documents\Nimbus\Build\lab\splash-cost
#>
param(
    [Parameter(Mandatory)] [string] $OutDir,
    [int] $Seconds = 30,
    [switch] $Hardware,
    # Another copy of the viewer to measure (a baseline before a change).
    [string] $Viewer
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
$viewer = if ($Viewer) { $Viewer } else { Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$state = Join-Path $OutDir 'splash.json'
# A job in progress, creeping, with the clouds drifting: the steady state during the Windows apply.
@{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Installing Windows'; detail = 'Installing Windows 11 Enterprise. The download matched its checksum.'
   notice = 'Leave this device on and plugged in.'; percent = 30; eta = ''; phase = 1; started = (Get-Date).ToUniversalTime().AddMinutes(-5).ToString('o')
   creep = @{ key = 'measure'; to = 55; seconds = 600; eta = 480 }; network = 'Ethernet'; power = 'On AC power'; version = 'measure'; company = 'Contoso Lab'
   device = @{ name = 'LAB-L1'; serial = 'S1'; model = 'M'; windows = 'Windows 11 Enterprise 24H2'; sequence = 'Lab'; job = 'IMG0001' }
   gateTitle = 'Ready check'; gate = @(@{ key = 'windows'; icon = 'run'; text = 'Windows installed' }, @{ key = 'drivers'; icon = 'wait'; text = 'Drivers' })
   gateNote = ''; log = @('09:00:00  Prepared the disk'); restarts = @() } | ConvertTo-Json -Depth 6 | Set-Content $state -Encoding UTF8
$render = if ($Hardware) { '' } else { '-SoftwareRender' }
$a = '-NoProfile -STA -ExecutionPolicy Bypass -File "{0}" -StateFile "{1}" {2}' -f $viewer, $state, $render
$p = Start-Process "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList $a -PassThru
Start-Sleep -Seconds 12   # let WPF start and settle (the startup is not what we measure)
$p.Refresh(); $cpu0 = $p.TotalProcessorTime; $t0 = Get-Date
Start-Sleep -Seconds $Seconds
$p.Refresh(); $cpu = ($p.TotalProcessorTime - $cpu0).TotalSeconds; $wall = ((Get-Date) - $t0).TotalSeconds
Stop-Process -Id $p.Id -Force
Add-Type -AssemblyName System.Windows.Forms
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
'{0} rendering, {1}x{2} logical screen: {3:P0} of one CPU core over {4:N0} s' -f $(if ($Hardware) { 'Hardware' } else { 'Software' }), $screen.Width, $screen.Height, ($cpu / $wall), $wall
