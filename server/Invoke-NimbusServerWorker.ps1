#Requires -Version 5.1
<#
.SYNOPSIS
    The Nimbus Server service's worker: hello to ServiceNow, take build requests, build, upload,
    keep the workspace tidy. NimbusServer.exe /service starts it hidden and restarts it if it
    ever ends; it stops when <workspace>\stop.request appears.
#>
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Import-Module (Join-Path $PSScriptRoot 'NimbusServer.psm1') -Force
Start-NimbusServerWorker
