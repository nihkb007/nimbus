#Requires -Version 5.1
<#
.SYNOPSIS
    Checks connector\NimbusPublish.psm1 against Azurite (local Azure Storage emulator) over HTTPS:
    engine and boot media publish, devices can verify them with a read-only SAS exactly as the
    bootstrap does, and tampering is caught. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusPublish.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -ToolsDir C:\Users\you\Documents\Nimbus\Build\tools\azurite
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $ToolsDir
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'connector\NimbusPublish.psm1') -Force
Import-Module (Join-Path $repo 'engine\NimbusSteps.psm1') -Force
Import-Module (Join-Path $repo 'lab\testloop\NimbusLab.psm1') -Force

$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
}
function Throws([scriptblock] $Block, [string] $Like = '*') {
    try { & $Block | Out-Null; return $false } catch { return ($_.Exception.Message -like $Like) }
}

#region Azurite over HTTPS with the lab certificate
$certs = Join-Path $LabDir 'certs'
$pem = Join-Path $certs 'nimbus-lab.pem'
$der = [IO.File]::ReadAllBytes((Join-Path $certs 'nimbus-lab.cer'))
$b64 = [Convert]::ToBase64String($der) -replace '(.{64})', "`$1`n"
Set-Content $pem ("-----BEGIN CERTIFICATE-----`n$($b64.Trim())`n-----END CERTIFICATE-----`n") -Encoding ascii
$env:NODE_EXTRA_CA_CERTS = $pem
Initialize-NimLabTrust -CertFile (Join-Path $certs 'nimbus-lab.cer')

if (-not (Get-NetTCPConnection -LocalPort 10000 -State Listen -ErrorAction SilentlyContinue)) {
    $data = Join-Path $LabDir 'azurite-data'
    New-Item -ItemType Directory -Force -Path $data | Out-Null
    $pass = (Get-Content (Join-Path $certs 'nimbus-lab.pass') -Raw).Trim()
    $cmd = 'cmd.exe /c ""{0}" --blobHost 127.0.0.1 --blobPort 10000 --cert "{1}" --pwd "{2}" --location "{3}" --skipApiVersionCheck > "{3}\azurite.log" 2>&1"' -f `
        (Join-Path $ToolsDir 'node_modules\.bin\azurite-blob.cmd'), (Join-Path $certs 'nimbus-lab.pfx'), $pass, $data
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
    if ($r.ReturnValue -ne 0) { throw 'Could not start Azurite' }
    for ($i = 0; $i -lt 30 -and -not (Get-NetTCPConnection -LocalPort 10000 -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
}
$container = 'nimbus-media-' + (Get-Date -Format 'HHmmss')
$storage = Join-Path $repo 'lab\azurite\lab-storage.js'
$writeSas = (& node $storage $ToolsDir $container 'racwl' 60)
$readSas = (& node $storage $ToolsDir $container 'rl' 60)
if (-not $writeSas -or -not $readSas) { throw 'Could not get SAS URLs from Azurite' }
#endregion

$work = Join-Path $LabDir ('publish-test-' + (Get-Date -Format 'HHmmss'))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$engineDir = Join-Path $repo 'engine'

#region Engine
$pub = $null
Check 'Engine publishes' { $script:pub = Publish-NimbusEngine -EngineDir $engineDir -ContainerSasUrl $writeSas; $script:pub.files -ge 3 }
$pub = $script:pub
function Test-DeviceFetch {
    # Exactly the bootstrap's rule: manifest checked against the pinned hash, then each file next
    # to it with the manifest URL's query string.
    $manifestUrl = Get-NimbusBlobUrl -ContainerSasUrl $readSas -BlobPath $pub.manifestBlob
    Save-NimbusFile -Uri $manifestUrl -Path "$work\dl\manifest.json" -Sha256 $pub.manifestSha256 | Out-Null
    $m = [IO.File]::ReadAllText("$work\dl\manifest.json") | ConvertFrom-Json
    $u = [Uri]$manifestUrl
    $base = $u.GetLeftPart([UriPartial]::Path); $base = $base.Substring(0, $base.LastIndexOf('/') + 1)
    $spec = [IO.File]::ReadAllText((Join-Path $engineDir 'engine.json')) | ConvertFrom-Json
    foreach ($f in $m.files) {
        $local = "$work\dl\$($f.path -replace '/', '\')"
        Save-NimbusFile -Uri ($base + $f.path + $u.Query) -Path $local -Sha256 $f.sha256 | Out-Null
        if ((Get-FileHash $local).Hash -ne (Get-FileHash (Get-NimbusEngineSource -EngineDir $engineDir -Spec $spec -Path $f.path)).Hash) { throw "$($f.path) differs from the repo" }
    }
    # The splash goes with the engine (engine 0.8.0), every file of boot\splash (the menu screens since 0.11.0).
    return @($m.files | Where-Object { $_.path -like 'Splash/*' }).Count -eq @(Get-ChildItem (Join-Path (Split-Path $engineDir) 'boot\splash') -File).Count
}
Check 'Device fetch with a read-only SAS matches the repo, the splash included' { Test-DeviceFetch }
Check 'A published engine version is never uploaded over: with exactly these files it is registered as it is (the dev and Prod servers share the media container, 2026-12-05), with one file changed it is refused' {
    $mini = Join-Path $work 'mini-engine'; New-Item -ItemType Directory -Force -Path $mini | Out-Null
    [IO.File]::WriteAllText((Join-Path $mini 'engine.json'), (@{ version = '9.9.9'; entry = 'a.ps1'; bootstrap = '1.0.0'; files = @('a.ps1', 'b.txt'); features = @('x') } | ConvertTo-Json))
    [IO.File]::WriteAllText((Join-Path $mini 'a.ps1'), 'one'); [IO.File]::WriteAllText((Join-Path $mini 'b.txt'), 'two')
    $tag = { param([string] $Blob) $h = [Net.HttpWebRequest]::Create((Get-NimbusBlobUrl -ContainerSasUrl $writeSas -BlobPath $Blob)); $h.Method = 'HEAD'; $h.Headers.Add('x-ms-version', '2021-08-06')
        $r = $h.GetResponse(); try { [string]$r.Headers['ETag'] } finally { $r.Dispose() } }
    $p1 = Publish-NimbusEngine -EngineDir $mini -ContainerSasUrl $writeSas
    $e1 = & $tag 'engine/9.9.9/manifest.json'; $b1 = & $tag 'engine/9.9.9/b.txt'
    $p2 = Publish-NimbusEngine -EngineDir $mini -ContainerSasUrl $writeSas
    $same = -not $p1.adopted -and $p2.adopted -and $p2.manifestSha256 -eq $p1.manifestSha256 -and $p2.manifestBlob -eq $p1.manifestBlob -and $p2.files -eq 2 -and
        ((@($p2.features)) -join ',') -eq 'x' -and (& $tag 'engine/9.9.9/manifest.json') -eq $e1 -and (& $tag 'engine/9.9.9/b.txt') -eq $b1
    [IO.File]::WriteAllText((Join-Path $mini 'b.txt'), 'TWO')
    $changed = Throws { Publish-NimbusEngine -EngineDir $mini -ContainerSasUrl $writeSas } '*already published with different files*'
    $kept = (& $tag 'engine/9.9.9/b.txt') -eq $b1
    # The real engine published above: registered as it is, with the manifest hash devices check.
    $m0 = & $tag $pub.manifestBlob
    $real = Publish-NimbusEngine -EngineDir $engineDir -ContainerSasUrl $writeSas
    if (-not ($same -and $changed -and $kept -and $real.adopted -and $real.manifestSha256 -eq $pub.manifestSha256 -and (& $tag $pub.manifestBlob) -eq $m0)) {
        throw "same $same changed $changed kept $kept real $($real.adopted) $($real.manifestSha256 -eq $pub.manifestSha256)"
    }
    $true
}
Check 'A read-only SAS cannot upload' { Throws { Send-NimbusBlob -ContainerSasUrl $readSas -BlobPath 'engine/x.txt' -Bytes ([byte[]](1, 2, 3)) } '*Blob PUT failed*' }
Check 'Uploads ride out a cut connection and a busy service; a refusal is final at once' {
    # A stand-in for Blob storage: the first PUT has its connection cut, the second gets 503, the third
    # 201. Then a PUT that gets 403. (nimbus-srv01, 2026-10-09: a boot image upload died
    # on one dropped connection.)
    $port = Get-Random -Minimum 20000 -Maximum 40000
    $job = Start-Job -ArgumentList $port -ScriptBlock {
        param($port)
        $l = New-Object Net.HttpListener; $l.Prefixes.Add("http://127.0.0.1:$port/"); $l.Start()
        $n = 0; $log = @()
        while ($n -lt 4) {
            $ctx = $l.GetContext(); $n++
            $null = (New-Object IO.StreamReader($ctx.Request.InputStream)).ReadToEnd()
            $log += $ctx.Request.Url.PathAndQuery
            if ($ctx.Request.Url.AbsolutePath -like '/refuse/*') { $ctx.Response.StatusCode = 403; $ctx.Response.Close(); continue }
            if ($n -eq 1) { $ctx.Response.Abort(); continue }
            $ctx.Response.StatusCode = $(if ($n -eq 2) { 503 } else { 201 }); $ctx.Response.Close()
        }
        $l.Stop(); $log
    }
    Start-Sleep -Seconds 2
    # The PUT itself, inside the module (Send-NimbusBlob only takes HTTPS links, the stand-in is plain HTTP).
    $mod = Get-Module NimbusPublish
    $put = { param($u) Invoke-NimbusBlobPut -Url $u -Body ([byte[]](1, 2, 3)) -Count 3 -Headers @{} }
    & $mod $put "http://127.0.0.1:$port/flaky/x.bin?comp=block&blockid=MA%3D%3D"
    $ok = $true
    $started = Get-Date
    $refused = Throws { & $mod $put "http://127.0.0.1:$port/refuse/y.bin?comp=block&blockid=MA%3D%3D" } '*Blob PUT failed*(403)*'
    $quick = ((Get-Date) - $started).TotalSeconds -lt 5
    $seen = @(Receive-Job $job -Wait -AutoRemoveJob)
    # cut, 503, then 201 = 3 tries for the flaky block; 1 for the refused one.
    $ok -and $refused -and $quick -and @($seen | Where-Object { $_ -like '/flaky/*' }).Count -eq 3 -and @($seen | Where-Object { $_ -like '/refuse/*' }).Count -eq 1
}
Check 'Tampering with a published file is caught by the device' {
    Send-NimbusBlob -ContainerSasUrl $writeSas -BlobPath "engine/$($pub.version)/NimbusSteps.psm1" -Bytes ([Text.Encoding]::UTF8.GetBytes('# tampered')) | Out-Null
    Throws { Test-DeviceFetch } 'Hash mismatch*'
}
#endregion

#region Boot media (several 8 MB blocks)
$iso = Join-Path $work 'Nimbus-Boot-9.9.9-lab-2023.iso'
$wim = Join-Path $work 'Nimbus-Boot-9.9.9-lab-2023.wim'
$rand = New-Object Random 42
# Parentheses matter: the comma binds tighter than +, so ($wim, 9MB + 123) would be three items.
foreach ($f in @(@($iso, 20MB), @($wim, (9MB + 123)))) { $b = New-Object byte[] $f[1]; $rand.NextBytes($b); [IO.File]::WriteAllBytes($f[0], $b) }
$bootManifest = Join-Path $work 'Nimbus-Boot-9.9.9-lab-2023.json'
@{ version = '9.9.9'; environment = 'lab'; bootSigning = '2023'
   iso = @{ file = (Split-Path $iso -Leaf); sha256 = (Get-FileHash $iso).Hash.ToLower() }
   wim = @{ file = (Split-Path $wim -Leaf); sha256 = (Get-FileHash $wim).Hash.ToLower() } } | ConvertTo-Json | Set-Content $bootManifest -Encoding UTF8
Check 'Boot media publishes in blocks and downloads intact' {
    $r = Publish-NimbusBootMedia -ManifestFile $bootManifest -ContainerSasUrl $writeSas
    $dl = Save-NimbusFile -Uri (Get-NimbusBlobUrl -ContainerSasUrl $readSas -BlobPath $r.iso.blob) -Path "$work\dl\boot.iso" -Sha256 $r.iso.sha256
    ($dl.Bytes -eq 20MB) -and ($r.wim.size -eq (9MB + 123))
}
Check 'A boot image already published is never uploaded over' {
    Throws { Publish-NimbusBootMedia -ManifestFile $bootManifest -ContainerSasUrl $writeSas } '*already in Azure*'
}
Check 'An ISO changed after its build is refused' {
    # A new version whose manifest still holds the hash from before the change.
    $b = [IO.File]::ReadAllBytes($iso); $b[100] = $b[100] -bxor 0xFF; [IO.File]::WriteAllBytes($iso, $b)
    $m = [IO.File]::ReadAllText($bootManifest) | ConvertFrom-Json; $m.version = '9.9.8'
    $m | ConvertTo-Json | Set-Content $bootManifest -Encoding UTF8
    Throws { Publish-NimbusBootMedia -ManifestFile $bootManifest -ContainerSasUrl $writeSas } '*changed since it was built*'
}
#endregion

Check 'Azure Boot site: Azure copies the blob itself, whole, with the ISO content type; a new image replaces the old one at the same name' {
    $url = { param($p) Get-NimbusBlobUrl -ContainerSasUrl $writeSas -BlobPath $p }
    # Azurite checks a signed source by calling itself over HTTPS, which fails before any copy starts (500, no HEAD in its log), and
    # skips that check for an unsigned source in the same account. Azure takes the signed one; only the real site proves that part.
    $src = { param($p) (& $url $p).Split('?')[0] }
    $f = Join-Path $work 'site.iso'
    [IO.File]::WriteAllBytes($f, [byte[]](1..200)); Send-NimbusBlob -ContainerSasUrl $writeSas -BlobPath 'site/one.iso' -File $f | Out-Null
    [IO.File]::WriteAllBytes($f, [byte[]](1..100)); Send-NimbusBlob -ContainerSasUrl $writeSas -BlobPath 'site/two.iso' -File $f | Out-Null
    $first = Copy-NimbusBlobInAzure -SourceUrl (& $src 'site/one.iso') -TargetUrl (& $url 'boot/2023/nimbus-boot.iso') -ContentType 'application/vnd.efi-iso'
    $second = Copy-NimbusBlobInAzure -SourceUrl (& $src 'site/two.iso') -TargetUrl (& $url 'boot/2023/nimbus-boot.iso') -ContentType 'application/vnd.efi-iso'
    $h = [Net.HttpWebRequest]::Create((& $url 'boot/2023/nimbus-boot.iso')); $h.Method = 'HEAD'
    $a = $h.GetResponse(); $type = $a.ContentType; $len = $a.ContentLength; $a.Close()
    $first -eq 200 -and $second -eq 100 -and $len -eq 100 -and $type -eq 'application/vnd.efi-iso'
}

Remove-Item -LiteralPath $work -Recurse -Force
$results | Format-Table Passed, Check, Detail -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if ($failed) { exit 1 }
