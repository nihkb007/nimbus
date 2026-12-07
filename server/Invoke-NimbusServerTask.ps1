#Requires -Version 5.1
<#
.SYNOPSIS
    One task for NimbusServer.exe (setup, console, uninstall). Input is JSON on standard input, so
    sign-ins never appear on a command line. Output: plain log lines, progress lines
    "##nimbus {task, state, detail}", and at the end "##result {...}" or "##error {message}".
.EXAMPLE
    '{"workspace":"D:\\NimbusData"}' | powershell -NoProfile -File Invoke-NimbusServerTask.ps1 -Task requirements
#>
param(
    [Parameter(Mandatory)]
    [ValidateSet('requirements', 'test-azure', 'install', 'uninstall', 'pins', 'update-check', 'update-now', 'set-update', 'stored')]
    [string] $Task
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false) } catch { }
Import-Module (Join-Path $PSScriptRoot 'NimbusServer.psm1') -Force

function Out-Line([string] $Prefix, $Object) {
    [Console]::Out.WriteLine($Prefix + ' ' + ($Object | ConvertTo-Json -Depth 8 -Compress))
    [Console]::Out.Flush()
}
$report = { param($t, $s, $d) Out-Line '##nimbus' ([ordered]@{ task = $t; state = $s; detail = $d }) }

# Read as UTF-8 bytes, whatever the console code page.
$raw = ''
if ([Console]::IsInputRedirected) { $ms = New-Object IO.MemoryStream; [Console]::OpenStandardInput().CopyTo($ms); $raw = [Text.Encoding]::UTF8.GetString($ms.ToArray()) }
$in = if ($raw.Trim()) { $raw | ConvertFrom-Json } else { [pscustomobject]@{} }
# Sign-ins typed in Setup, over the ones already stored (an empty field keeps the stored one).
function Get-Secrets($o) {
    $h = @{}
    try { $h = Read-NimbusServerSecrets } catch { $h = @{} }
    if ($o) { foreach ($p in $o.PSObject.Properties) { if ([string]$p.Value) { $h[$p.Name] = [string]$p.Value } } }
    return $h
}

try {
    $result = switch ($Task) {
        'pins' { Get-NimbusServerPins }
        'stored' {
            # What an installed server already has, for Setup to show as saved: never a value, only
            # whether each sign-in is stored and, for a SAS link, its container and expiry.
            $h = @{}; $readError = $null
            try { $h = Read-NimbusServerSecrets } catch { $readError = $_.Exception.Message }
            $out = [ordered]@{ readable = -not $readError; error = $readError }
            foreach ($k in 'mediaSas', 'requestsSas', 'webSas', 'azureClientSecret', 'githubToken') {
                $row = [ordered]@{ stored = [bool]$h[$k] }
                if ($h[$k] -and $k -like '*Sas') {
                    try { $i = Get-NimbusSasInfo -Url $h[$k]; $row.container = $i.Container; $row.expires = $(if ($i.Expires) { $i.Expires.ToString('o') } else { $null }) } catch { }
                }
                $out[$k] = $row
            }
            $out
        }
        'requirements' { @{ rows = @(Test-NimbusServerRequirements -Workspace ([string]$in.workspace) -SkipNetwork:([bool]$in.skipNetwork)) } }
        'test-azure' {
            $config = Merge-NimbusServerConfig $in.config
            # The certificate Setup was given, or the one already trusted when Setup runs again.
            if ($in.signingCertFile) { $config.requests.signingCert = [string]$in.signingCertFile; $config.requests.thumbprint = '' }
            Initialize-NimbusServerTrust $config
            Test-NimbusAzureConnection $config (Get-Secrets $in.secrets)
        }
        'install' {
            $config = Merge-NimbusServerConfig $in.config
            Initialize-NimbusServerTrust $config
            Install-NimbusServer -Answers $in -Report $report
        }
        'update-check' {
            $config = Read-NimbusServerConfig
            Initialize-NimbusServerTrust $config
            $state = [ordered]@{}
            $text = Invoke-NimbusServerUpdateCheck -Config $config -Secrets (Read-NimbusServerSecrets) -State $state
            @{ text = $text; available = $state.update.available; tokenExpires = $state.update.tokenExpires }
        }
        'update-now' {
            $config = Read-NimbusServerConfig
            Initialize-NimbusServerTrust $config
            $state = [ordered]@{}
            @{ text = (Invoke-NimbusServerUpdateCheck -Config $config -Secrets (Read-NimbusServerSecrets) -State $state -Now) }
        }
        'set-update' {
            $mode = [string]$in.mode
            if ($mode -notin 'automatic', 'notify', 'off') { throw "Unknown update mode '$mode'" }
            $config = Read-NimbusServerConfig
            $config.update.mode = $mode
            Save-NimbusServerConfig $config
            @{ text = @{ automatic = 'Updates install automatically at night'; notify = 'Updates are shown, not installed'; off = 'Updates are off' }[$mode] }
        }
        'uninstall' { Uninstall-NimbusServer -RemoveWorkspace:([bool]$in.removeWorkspace) -RemoveAdk:([bool]$in.removeAdk) -Report $report }
    }
    Out-Line '##result' $result
    exit 0
} catch {
    $failure = $_.Exception.Message
    if ($Task -eq 'install') {
        # Read only, best effort: the same report a signed diagnostics request gets.
        try {
            $path = Send-NimbusServerDiagnostics -Config (Merge-NimbusServerConfig $in.config) -Secrets (Get-Secrets $in.secrets) -Reason "Setup stopped: $failure"
            [Console]::Out.WriteLine("Diagnostics for IT written to $path in the requests container")
        } catch { [Console]::Out.WriteLine("Diagnostics could not be written: $($_.Exception.Message)") }
    }
    Out-Line '##error' ([ordered]@{ message = $failure; at = [string]$_.InvocationInfo.PositionMessage })
    exit 1
}
