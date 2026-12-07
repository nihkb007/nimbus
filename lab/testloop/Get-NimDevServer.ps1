#Requires -Version 5.1
<#
.SYNOPSIS
    Reads what ServiceNow dev knows about the live Nimbus Servers (GET /v1/media): each server's
    heartbeat, the boot images and engines. Read only. -Diagnostics also asks one server for its
    read-only report (POST /v1/media/diagnostics) and waits up to 3 minutes for it.
.EXAMPLE
    powershell -File lab\testloop\Get-NimDevServer.ps1 -Diagnostics
#>
param([switch] $Diagnostics, [string] $Server, [string] $OutDir = 'C:\Users\you\Documents\Nimbus\Build\lab\dev-server')
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'NimbusDev.psm1') -Force
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$media = Invoke-NimDev GET 'media'
$media | ConvertTo-Json -Depth 12 | Set-Content (Join-Path $OutDir "media-$stamp.json") -Encoding UTF8
Write-Host "Saved media-$stamp.json"
if ($Diagnostics) {
    if (-not $Server) { $Server = @($media.server.servers)[0].name }
    if (-not $Server) { throw 'No Nimbus Server is known on dev yet' }
    $before = (Invoke-NimDev GET "media/diagnostics?server=$Server").report
    $r = Invoke-NimDev POST 'media/diagnostics' @{ server = $Server }
    Write-Host "Asked $Server for diagnostics: $($r | ConvertTo-Json -Compress -Depth 4)"
    $report = $null
    for ($i = 0; $i -lt 18; $i++) {
        Start-Sleep -Seconds 10
        $now = (Invoke-NimDev GET "media/diagnostics?server=$Server").report
        if ($now -and (-not $before -or $now.generated -ne $before.generated)) { $report = $now; break }
    }
    if (-not $report) { throw "$Server did not answer within 3 minutes" }
    $report | ConvertTo-Json -Depth 12 | Set-Content (Join-Path $OutDir "diagnostics-$stamp.json") -Encoding UTF8
    Write-Host "Saved diagnostics-$stamp.json (generated $($report.generated))"
}
