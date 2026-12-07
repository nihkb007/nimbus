#Requires -Version 5.1
<#
.SYNOPSIS
    Lists the Windows releases a lab task sequence can pick (OSDWindowsRelease), from Microsoft's own
    media catalogs (products.xml, as the Media Creation Tool reads them): the Enterprise volume ESD
    URL on Microsoft's ESD host and Microsoft's hash for it. Writes <LabDir>\windows-releases.json for
    the mock, which resolves plan.windows from the sequence's choice as ServiceNow will. A release
    already cached for the lab (windows.json) keeps its cache; others download from Microsoft, as on
    a real device. Only the small catalogs are downloaded here.
.NOTES
    Microsoft's 24H2 catalog gives SHA-1; the 25H2 catalog gives SHA-256 and no SHA-1 (the OSD
    module reads SHA-1 only, so its 25H2 entries have no hash). The connector must read both.
    A release with no hash in the catalog is refused: devices never download Windows unchecked.
.EXAMPLE
    powershell -File lab\New-NimbusLabWindowsReleases.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    # Release to Microsoft's catalog for it (Download Center "products" files and the Media Creation Tool link).
    [Collections.IDictionary] $Catalogs = [ordered]@{
        '24H2' = 'https://go.microsoft.com/fwlink/?LinkId=2156292'
        '25H2' = 'https://download.microsoft.com/download/eb1cc454-1c9a-4c94-adf8-b30c7f3d03d1/products.xml'
    },
    [string] $Language = 'en-us'
)
$ErrorActionPreference = 'Stop'
$cached = $null
$wj = Join-Path $LabDir 'windows.json'
if (Test-Path $wj) { $cached = Get-Content $wj -Raw | ConvertFrom-Json }

function Get-ProductsXml([string] $Uri) {
    $tmp = Join-Path ([IO.Path]::GetTempPath()) ('nimbus-products-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try {
        $file = Join-Path $tmp 'products.download'
        Invoke-WebRequest -Uri $Uri -OutFile $file -UseBasicParsing
        $head = [IO.File]::ReadAllBytes($file)[0..3]
        if ([Text.Encoding]::ASCII.GetString($head) -eq 'MSCF') {
            # A cabinet holding products.xml.
            $out = Join-Path $tmp 'x'; New-Item -ItemType Directory -Path $out | Out-Null
            & (Join-Path $env:SystemRoot 'System32\expand.exe') $file -F:* $out | Out-Null
            $file = (Get-ChildItem $out -File | Select-Object -First 1).FullName
            if (-not $file) { throw "Nothing in the catalog cabinet from $Uri" }
        }
        [xml] (Get-Content $file -Raw)
    }
    finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}

$out = [ordered]@{}
foreach ($r in $Catalogs.Keys) {
    $xml = Get-ProductsXml $Catalogs[$r]
    $f = $xml.SelectNodes('//File') | Where-Object {
        $_.FileName -like '*CLIENTBUSINESS_VOL_x64FRE_*' -and $_.LanguageCode -eq $Language -and $_.Architecture -eq 'x64' } |
        Select-Object -First 1
    if (-not $f) { throw "No Windows 11 $r volume ESD ($Language, x64) in Microsoft's catalog" }
    $build = ([string]$f.FileName).Split('.')[0]
    $entry = [ordered]@{
        name = 'Windows 11 {0} x64 {1} Volume {2}' -f $r, $Language, (([string]$f.FileName).Split('.')[0..1] -join '.')
        release = $r; build = $build; url = [string]$f.FilePath; size = [long]$f.Size; imageName = 'Windows 11 Enterprise'
    }
    if ($f.Sha256) { $entry.sha256 = ([string]$f.Sha256).ToLowerInvariant() }
    elseif ($f.Sha1) { $entry.sha1 = ([string]$f.Sha1).ToLowerInvariant() }
    else { throw "Microsoft's catalog has no hash for $($f.FileName); refusing to list it" }
    if ($cached -and $cached.url -eq $entry.url -and $cached.cacheFile -and (Test-Path $cached.cacheFile)) { $entry.cacheFile = $cached.cacheFile }
    $out[$r] = $entry
}
$out | ConvertTo-Json -Depth 4 | Set-Content (Join-Path $LabDir 'windows-releases.json') -Encoding UTF8
$out.Values | ForEach-Object {
    '{0}: {1} ({2}, {3})' -f $_.release, $_.name, $(if ($_.sha256) { 'SHA-256' } else { 'SHA-1' }), $(if ($_.cacheFile) { 'lab cache' } else { 'from Microsoft' })
}
