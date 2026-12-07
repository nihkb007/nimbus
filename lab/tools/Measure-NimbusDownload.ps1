#Requires -Version 5.1
<#
.SYNOPSIS
    How many pieces at once download fastest from our Azure storage: the boot image ISO (about 600 MB, the same container the
    monthly Windows image will use) is fetched with each stream count in turn, hash checked, timed, and deleted. Lab only.
.EXAMPLE
    powershell -File lab\tools\Measure-NimbusDownload.ps1 -Version 1.5.0 -Streams 1,3,4,8,16
#>
param([string] $Version = '1.5.0', [int[]] $Streams = @(1, 3, 4, 8, 16), [string] $WorkDir = 'C:\Users\you\Documents\Nimbus\Build\lab\dl-measure')
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'lab\testloop\NimbusDev.psm1') -Force
Import-Module (Join-Path $repo 'engine\NimbusSteps.psm1') -Force
$row = @((Invoke-NimDev GET 'media').rows) | Where-Object { $_.type -eq 'boot_image' -and $_.version -eq $Version } | Select-Object -First 1
$sha = (@($row.media) | Where-Object { $_.signing -eq '2023' } | Select-Object -First 1).sha256
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
$out = foreach ($n in $Streams) {
    $link = Invoke-NimDev POST "media/$($row.id)/download" @{ signing = '2023' }
    $url = @($link.url, $link.link, $link.downloadUrl) | Where-Object { $_ } | Select-Object -First 1
    $file = Join-Path $WorkDir "boot-$n.iso"
    $t = [Diagnostics.Stopwatch]::StartNew()
    $r = Save-NimbusFile -Uri $url -Path $file -Sha256 $sha -Parallel $n -ParallelMinBytes 0
    $t.Stop()
    Remove-Item $file -Force
    [pscustomobject]@{ Streams = $n; Seconds = [math]::Round($t.Elapsed.TotalSeconds, 1); MBps = [math]::Round($r.Bytes / 1MB / $t.Elapsed.TotalSeconds, 1); UsedStreams = $(if ($r.Streams) { $r.Streams } else { 1 }) }
}
$out | Format-Table -AutoSize | Out-String | Write-Host
