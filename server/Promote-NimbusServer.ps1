#Requires -Version 5.1
<#
.SYNOPSIS
    Promotes a Nimbus Server release to Prod (2026-12-05): the very kit released as server-v<version>, which the dev server
    (role dev) installed and the lab proved, released again as prod-server-v<version>. Only a server with role prod follows
    those tags (Set-NimbusServerRole), so Prod's server takes a version only after this runs. Run it on Nick's go, never on its
    own. The kit is downloaded from the dev release and checked (signed by the Nimbus release certificate, every file
    unchanged, the version it names) before it goes out; nothing is rebuilt.
.EXAMPLE
    $env:GH_TOKEN = (gh auth token -u your-account); powershell -File server\Promote-NimbusServer.ps1 -Version 0.1.163
#>
param(
    [Parameter(Mandatory)] [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version,
    [string] $Repo = 'your-account/nimbus'
)
$ErrorActionPreference = 'Stop'
function Step([string] $t) { Write-Host "[$((Get-Date).ToString('HH:mm:ss'))] $t" }
if (-not $env:GH_TOKEN) { throw 'Set GH_TOKEN first: $env:GH_TOKEN = (gh auth token -u your-account)' }

$prodTag = "prod-server-v$Version"; $devTag = "server-v$Version"
$null = & gh release view $prodTag -R $Repo --json tagName 2>$null
if ($LASTEXITCODE -eq 0) { throw "Nimbus Server $Version is already promoted ($prodTag)" }
$body = & gh release view $devTag -R $Repo --json body -q .body
if ($LASTEXITCODE -ne 0) { throw "There is no dev release $devTag" }
$sha = & gh api "repos/$Repo/commits/$devTag" -q .sha
if ($LASTEXITCODE -ne 0 -or -not $sha) { throw "Could not read the commit of $devTag" }

$work = Join-Path $env:TEMP ("nimbus-promote-$Version-" + [guid]::NewGuid().ToString('N').Substring(0, 6))
New-Item -ItemType Directory -Force -Path $work | Out-Null
try {
    $zipName = "NimbusServer-$Version.zip"
    & gh release download $devTag -R $Repo -p $zipName -D $work
    if ($LASTEXITCODE -ne 0) { throw "$devTag has no $zipName" }
    $zip = Join-Path $work $zipName
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $work 'kit'))
    $kit = @(Get-ChildItem (Join-Path $work 'kit') -Directory)[0]
    if (-not $kit) { throw "$zipName is empty" }
    Import-Module (Join-Path $PSScriptRoot 'NimbusServer.psm1') -Force
    $m = Test-NimbusReleaseKit -KitDir $kit.FullName -CurrentVersion '0.0.0'
    if ([string]$m.version -ne $Version) { throw "The kit says version $($m.version), not $Version" }
    Step "Kit $Version checked: signed by the Nimbus release certificate, every file unchanged"
    $notes = Join-Path $work 'notes.md'
    [IO.File]::WriteAllText($notes, ("Promoted to Prod on $((Get-Date).ToString('yyyy-MM-dd')): the same kit as $devTag, proven on the dev server first.`n`n" + $body), (New-Object Text.UTF8Encoding($false)))
    & gh release create $prodTag $zip -R $Repo --target $sha --title "Nimbus Server $Version (Prod)" --notes-file $notes --latest=false
    if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
    $null = & gh release view $prodTag -R $Repo --json tagName
    if ($LASTEXITCODE -ne 0) { throw "The release $prodTag is not on GitHub" }
    Step "PROMOTED $Version (https://github.com/$Repo/releases/tag/$prodTag); the Prod server installs it in its night window, or at once with Update Server in Prod"
} finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
