#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Every way a tech starts a job that dev supports today, on both lab VMs at once, against ServiceNow dev, from a boot
    image as technicians get it (downloaded through ServiceNow, hash checked). One command after each release:
      - NIMTEST-01: "Lab Windows 11 25H2 (VM)", assigned by serial
      - NIMTEST-02: "Lab Windows 10 22H2 (VM)", claimed with the code scanned off its screen
    Writes summary.md (result, job, minutes to Ready, the slowest steps) in <LabDir>\dev-suite-<time>.
.EXAMPLE
    powershell -File lab\Invoke-NimbusDevSuite.ps1 -BootVersion 1.3.0
#>
param(
    [Parameter(Mandatory)] [string] $BootVersion,
    [string] $LabDir = 'C:\Users\you\Documents\Nimbus\Build\lab'
)
$ErrorActionPreference = 'Stop'
$runner = Join-Path $PSScriptRoot 'Invoke-NimbusDevRun.ps1'
$dir = Join-Path $LabDir ('dev-suite-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$iso = @(& (Join-Path $PSScriptRoot 'Get-NimDevBootImage.ps1') -Version $BootVersion -Signing 2023) | Select-Object -Last 1
$cases = @(
    @{ Name = 'Windows 11 25H2, assigned'; Args = @('-VMName', 'NIMTEST-01', '-Serial', 'NIMTEST0001', '-Sequence', 'Lab Windows 11 25H2 (VM)') },
    @{ Name = 'Windows 10 22H2, claimed'; Args = @('-VMName', 'NIMTEST-02', '-Serial', 'NIMTEST0002', '-Sequence', 'Lab Windows 10 22H2 (VM)', '-Claim') }
)
$started = Get-Date
$procs = foreach ($c in $cases) {
    $log = Join-Path $dir (($c.Name -replace '[^A-Za-z0-9]+', '-').Trim('-') + '.log')
    $argLine = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -IsoPath "{1}" -LabDir "{2}" {3}' -f $runner, $iso, $LabDir, (($c.Args | ForEach-Object { if ($_ -match '\s') { "`"$_`"" } else { $_ } }) -join ' ')
    $p = Start-Process powershell.exe -ArgumentList $argLine -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
    Write-Host "Started: $($c.Name)"
    [pscustomobject]@{ Case = $c.Name; Process = $p; Log = $log }
    Start-Sleep -Seconds 20   # the two VMs do not hit ServiceNow in the same second
}
$procs | ForEach-Object { $_.Process.WaitForExit() }

$md = New-Object System.Collections.Generic.List[string]
$md.Add("# Dev suite, Boot $BootVersion, $(Get-Date -Format 'yyyy-MM-dd HH:mm')"); $md.Add('')
$md.Add('| Path | Result | Job | Minutes to Ready |'); $md.Add('|---|---|---|---|')
foreach ($p in $procs) {
    $text = Get-Content $p.Log -Raw
    $runDir = [regex]::Match($text, 'Report: (\S+)').Groups[1].Value
    $rep = if ($runDir -and (Test-Path "$runDir\report.json")) { Get-Content "$runDir\report.json" -Raw | ConvertFrom-Json } else { $null }
    $mins = if ($rep -and $rep.started -and $rep.finished) { [math]::Round((([datetime]$rep.finished) - ([datetime]$rep.started)).TotalMinutes, 1) } else { '' }
    $md.Add("| $($p.Case) | $(if ($rep) { $rep.result } else { 'no report' }) | $($rep.jobNumber) | $mins |")
}
$md.Add(''); $md.Add("Wall clock for both: $([math]::Round(((Get-Date) - $started).TotalMinutes, 1)) min. Logs and screenshots beside this file and in each run folder.")
$md | Set-Content (Join-Path $dir 'summary.md') -Encoding UTF8
$md | ForEach-Object { Write-Host $_ }
