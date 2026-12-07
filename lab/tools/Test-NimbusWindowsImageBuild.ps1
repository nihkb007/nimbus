#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Lab only. The monthly image build of Nimbus Server (build-windows-image) for real, without Azure: Microsoft's ESD (the
    cached one by default), this month's cumulative update with its checkpoint and the .NET cumulative from the Microsoft Update
    Catalog, added offline with the same functions the server runs. Prints each step's minutes, the builds and the size. The
    finished WIM is kept in -WorkDir for a VM install when -Keep is given; everything else is removed.
.EXAMPLE
    powershell -File lab\tools\Test-NimbusWindowsImageBuild.ps1 -Release 24H2 -Keep
#>
param([string] $Esd = 'C:\Users\you\Documents\Nimbus\Build\lab\cache\26100.4349.250607-1500.ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd',
      [string] $Family = 'W11', [string] $Release = '24H2', [string] $ImageName = 'Windows 11 Enterprise',
      [string] $WorkDir = 'C:\Users\you\Documents\Nimbus\Build\lab\winimage', [switch] $Keep)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'server\NimbusServer.psm1') -Force -DisableNameChecking
$say = { param($m) Write-Host ("{0:HH:mm:ss}  {1}" -f (Get-Date), $m) }
$all = [Diagnostics.Stopwatch]::StartNew()
Clear-NimbusImageWork $WorkDir
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
$index = (Get-WindowsImage -ImagePath $Esd | Where-Object ImageName -eq $ImageName).ImageIndex
$base = Get-NimbusWimBuild $Esd $index
& $say "Base $ImageName $base; looking up updates for $Release"
$found = Find-NimbusWindowsUpdates -Family $Family -Release $Release -BaseBuild $base
& $say "Cumulative: $($found.lcu.title)"
foreach ($n in @($found.dotnet)) { & $say ".NET: $($n.title)" }
$t = [Diagnostics.Stopwatch]::StartNew()
$lcu = $null; if ($found.lcu) { $lcu = Save-NimbusCatalogFiles -Update $found.lcu -Dir (Join-Path $WorkDir 'lcu') }
$nets = @(); $i = 0; foreach ($n in @($found.dotnet)) { $i++; $nets += Save-NimbusCatalogFiles -Update $n -Dir (Join-Path $WorkDir "net$i") }
$dlMin = [math]::Round($t.Elapsed.TotalMinutes, 1)
& $say ("Updates downloaded in {0} min: {1}" -f $dlMin, ((Get-ChildItem $WorkDir -Recurse -File | ForEach-Object { '{0} ({1:N0} MB)' -f $_.Name, ($_.Length / 1MB) }) -join ', '))
$wim = Build-NimbusWindowsImage -Esd $Esd -ImageName $ImageName -WorkDir $WorkDir -Lcu $lcu -DotNet $nets -Say $say
$size = (Get-Item $wim.Path).Length
& $say ("Done in {0:N0} min: {1} to {2}, {3:N2} GB WIM (ESD {4:N2} GB); downloads {5} min, then {6}" -f $all.Elapsed.TotalMinutes, $wim.BaseBuild, $wim.Build, ($size / 1GB),
    ((Get-Item $Esd).Length / 1GB), $dlMin, (($wim.Minutes.GetEnumerator() | ForEach-Object { "$($_.Key) $($_.Value) min" }) -join ', '))
& $say ("Applied: " + (($wim.Applied | ForEach-Object { Split-Path $_ -Leaf }) -join ', '))
if ($Keep) {
    Get-ChildItem $WorkDir | Where-Object { $_.FullName -ne $wim.Path } | Remove-Item -Recurse -Force
    & $say "Kept $($wim.Path)"
} else { Clear-NimbusImageWork $WorkDir }
