#Requires -Version 5.1
<#
.SYNOPSIS
    Lab only. How many parallel pieces download fastest for offices far from our one Azure storage region (Nick, 2026-10-10:
    Swindon, England, France, Belgium, Australia). Distance is mimicked the other way round: from here (US) the same
    engine code (Save-NimbusFileParallel) downloads public 100 MB speed test files from London, Paris, Amsterdam and
    Sydney, which crosses the same distance as those offices reaching US storage. Our own Azure storage is the US
    baseline. Each file is timed per stream count and deleted (never opened); results go to a CSV beside the work folder.
.EXAMPLE
    powershell -File lab\tools\Measure-NimbusDistance.ps1 -Streams 1,3,4,8,16
#>
param([int[]] $Streams = @(1, 3, 4, 8, 16), [string] $WorkDir = 'C:\Users\you\Documents\Nimbus\Build\lab\dl-distance',
      [switch] $SkipAzure, [string[]] $Only)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'engine\NimbusSteps.psm1') -Force
Import-Module (Join-Path $repo 'lab\testloop\NimbusDev.psm1') -Force
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
$targets = [ordered]@{}
if (-not $SkipAzure) {
    # Our storage: the newest boot image, through the same read link a technician gets (a fresh link per run).
    $row = @((Invoke-NimDev GET 'media').rows) | Where-Object { $_.type -eq 'boot_image' -and $_.state -ne 'building' } | Select-Object -First 1
    $targets['Our Azure storage (US)'] = { $l = Invoke-NimDev POST "media/$($row.id)/download" @{ signing = '2023' }; @($l.url, $l.link, $l.downloadUrl) | Where-Object { $_ } | Select-Object -First 1 }
}
$targets['London (Swindon, England)'] = { 'https://lon-gb-ping.vultr.com/vultr.com.100MB.bin' }
$targets['Paris (France)']            = { 'https://par-fr-ping.vultr.com/vultr.com.100MB.bin' }
$targets['Amsterdam (Belgium)']       = { 'https://ams-nl-ping.vultr.com/vultr.com.100MB.bin' }
$targets['Sydney (Australia)']        = { 'https://syd-au-ping.vultr.com/vultr.com.100MB.bin' }
$csv = Join-Path (Split-Path $WorkDir) 'dl-distance.csv'
$rows = foreach ($name in @($targets.Keys)) {
    if ($Only -and -not ($Only | Where-Object { $name -like "*$_*" })) { continue }
    $url = & $targets[$name]
    $h = ([Uri]$url).Host
    $rtt = $null; try { $rtt = [int](Test-Connection -ComputerName $h -Count 3 -ErrorAction Stop | Measure-Object ResponseTime -Average).Average } catch { }
    # The storage cluster behind the name hints at its region (Azure: blob.<cluster>.store.core.windows.net).
    $via = $null; try { $via = (Resolve-DnsName $h -ErrorAction Stop | Where-Object { $_.QueryType -eq 'CNAME' } | Select-Object -Last 1).NameHost } catch { }
    Write-Host "$name  host $h  ping $rtt ms  via $via"
    foreach ($n in $Streams) {
        $url = & $targets[$name]
        $file = Join-Path $WorkDir 'x.bin'
        $probe = [Net.HttpWebRequest]::Create($url); $probe.Method = 'HEAD'; $probe.Timeout = 60000
        $p = $probe.GetResponse(); $size = [long]$p.ContentLength; $p.Dispose()
        $t = [Diagnostics.Stopwatch]::StartNew(); $err = $null; $r = $null; $ok = $false
        # A made-up hash: the download runs in full, the check then fails and deletes the file; the time is what counts.
        try { $r = Save-NimbusFileParallel -Uri $url -Path $file -Expected ('0' * 64) -Algorithm SHA256 -Streams $n -MinBytes 0 }
        catch { if ($_.Exception.Message -like 'Hash mismatch*') { $ok = $true } else { $err = $_.Exception.Message } }
        $t.Stop()
        Remove-Item $file -Force -ErrorAction SilentlyContinue
        if (-not $ok -and -not $err) { $err = 'The host serves no ranges' }
        $o = [pscustomobject]@{ Place = $name; PingMs = $rtt; Streams = $n; MB = [math]::Round($size / 1MB); Seconds = [math]::Round($t.Elapsed.TotalSeconds, 1)
            MBps = $(if ($ok) { [math]::Round($size / 1MB / $t.Elapsed.TotalSeconds, 1) }); Mbit = $(if ($ok) { [math]::Round($size * 8 / 1e6 / $t.Elapsed.TotalSeconds) }); Error = $err }
        Write-Host ("  {0,2} streams: {1,6} MB/s ({2} Mbit/s) {3}" -f $n, $o.MBps, $o.Mbit, $err)
        $o
    }
}
$rows | Export-Csv $csv -NoTypeInformation
$rows | Select-Object Place, PingMs, Streams, MB, Seconds, MBps, Mbit, Error | Format-Table -AutoSize | Out-String -Width 160 | Write-Host
