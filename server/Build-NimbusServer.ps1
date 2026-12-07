#Requires -Version 5.1
<#
.SYNOPSIS
    Builds NimbusServerSetup-<version>.exe: the PowerShell payload (server, boot bootstrap and
    splash, the boot image builder, the engine, the publisher, source.json) zipped into one .NET
    Framework 4.8 program that is the setup, the console, the uninstaller and the service. Also
    builds the signing kit, NimbusServer-<version>\ and .zip: the program with the same scripts as
    files beside it, so the domain computer signs everything (Sign-NimbusServerKit.ps1) without
    rebuilding. Setup uses the files beside it when they are there.
.DESCRIPTION
    Needs the .NET SDK (8 or later) to compile; the result needs nothing but Windows. Unsigned for
    now; the Sign cert signs it later. Windows PowerShell 5.1 (draws the icon with WPF).
.EXAMPLE
    powershell -File server\Build-NimbusServer.ps1
#>
# -LabVersion: lab only, a build labelled with another version (an older one, to test updating it).
param([string] $OutDir, [string] $ReleaseCertDir, [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $LabVersion)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path (Split-Path $repo) 'Build\server' }

# The Nimbus release certificate (server\New-NimbusReleaseCert.ps1): every file of a release is signed
# with it, and servers install only updates it signed. Without it the build is unsigned and no
# server takes it as an update.
if (-not $ReleaseCertDir) { $ReleaseCertDir = Join-Path (Split-Path $repo) 'Sign\nimbus-release' }
$signCert = $null
if (Test-Path (Join-Path $ReleaseCertDir 'nimbus-release.pfx')) {
    Add-Type -AssemblyName System.Security
    $pw = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path $ReleaseCertDir 'nimbus-release.pass.dpapi')),
        [Text.Encoding]::UTF8.GetBytes('Nimbus release key'), 'CurrentUser'))
    $signCert = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $ReleaseCertDir 'nimbus-release.pfx'), $pw, ([Security.Cryptography.X509Certificates.X509KeyStorageFlags]::DefaultKeySet)
    $pw = $null
    $pinned = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $PSScriptRoot 'release\nimbus-release.cer')
    if ($signCert.Thumbprint -ne $pinned.Thumbprint) { throw 'The release key does not match server\release\nimbus-release.cer, the certificate servers pin' }
} else { Write-Warning "No Nimbus release certificate in ${ReleaseCertDir}: building unsigned; no server takes it as an update" }
function Set-ReleaseSignature([string[]] $Files) {
    if (-not $signCert) { return }
    foreach ($f in $Files) {
        $r = Set-AuthenticodeSignature -FilePath $f -Certificate $signCert -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
        if (-not $r.SignerCertificate -or $r.SignerCertificate.Thumbprint -ne $signCert.Thumbprint -or $r.Status -notin 'Valid', 'UnknownError', 'NotTrusted') {
            throw "Signing $f failed: $($r.Status) $($r.StatusMessage)"
        }
    }
}
$version = ([xml](Get-Content (Join-Path $PSScriptRoot 'app\NimbusServer.csproj') -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
if ($LabVersion) { $version = $LabVersion }
$started = Get-Date
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# The payload, laid out as <install dir>\app.
$stage = Join-Path $OutDir 'stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
$app = Join-Path $stage 'app'
$copy = [ordered]@{
    'server\NimbusServer.psm1' = 'server'; 'server\Invoke-NimbusServerTask.ps1' = 'server'; 'server\Invoke-NimbusServerWorker.ps1' = 'server'
    'server\Apply-NimbusServerUpdate.ps1' = 'server'; 'server\release-notes.json' = 'server'; 'server\release\nimbus-release.cer' = 'server\release'
    'boot\bootstrap\*' = 'boot\bootstrap'; 'boot\splash\*' = 'boot\splash'; 'boot\build\Build-NimbusBootImage.ps1' = 'boot\build'; 'boot\build\NimbusEfi.psm1' = 'boot\build'
    'boot\config\winpe-drivers.json' = 'boot\config'; 'engine\*' = 'engine'; 'engine\ipxe\*' = 'engine\ipxe'; 'connector\NimbusPublish.psm1' = 'connector'
    # The engine's Sbl/ files (engine.json sources): the Secure Client step's first sign-in cleanup.
    'packages\sbl-first-logon\SblFirstLogon.Common.ps1' = 'packages\sbl-first-logon'; 'packages\sbl-first-logon\Invoke-SblFirstLogonCleanup.ps1' = 'packages\sbl-first-logon'
}
foreach ($k in $copy.Keys) {
    $to = Join-Path $app $copy[$k]
    New-Item -ItemType Directory -Force -Path $to | Out-Null
    Copy-Item (Join-Path $repo $k) $to -Force
}
if ($LabVersion) {
    $mod = Join-Path $app 'server\NimbusServer.psm1'
    [IO.File]::WriteAllText($mod, ([IO.File]::ReadAllText($mod) -replace "\`$script:ServerVersion = '[^']+'", "`$script:ServerVersion = '$LabVersion'"))
}
# Scripts as UTF-8 with a byte order mark: Windows PowerShell 5.1 then reads every character as
# written, and Authenticode signatures verify the same way on every machine.
foreach ($f in @(Get-ChildItem $app -Recurse -Include *.ps1, *.psm1)) {
    $b = [IO.File]::ReadAllBytes($f.FullName)
    if (-not ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)) {
        [IO.File]::WriteAllText($f.FullName, [Text.Encoding]::UTF8.GetString($b), (New-Object Text.UTF8Encoding($true)))
    }
}
Set-ReleaseSignature @(Get-ChildItem $app -Recurse -Include *.ps1, *.psm1 | ForEach-Object FullName)
$commit = (git -C $repo rev-parse --short HEAD 2>$null)
$dirty = [bool](git -C $repo status --porcelain 2>$null)
@{ commit = $commit; dirty = $dirty; built = (Get-Date).ToUniversalTime().ToString('o'); serverVersion = $version } | ConvertTo-Json |
    Set-Content (Join-Path $app 'source.json') -Encoding UTF8
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = Join-Path $OutDir 'payload.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
[IO.Compression.ZipFile]::CreateFromDirectory($app, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)

# The icon: the Nimbus cloud on the night sky, drawn with WPF at four sizes, PNG frames in one .ico.
$ico = Join-Path $PSScriptRoot 'app\nimbus.ico'
if (-not (Test-Path $ico)) {
    Add-Type -AssemblyName PresentationCore, PresentationFramework, WindowsBase
    $frames = foreach ($px in 16, 32, 48, 256) {
        $dv = New-Object Windows.Media.DrawingVisual
        $dc = $dv.RenderOpen()
        $sky = New-Object Windows.Media.LinearGradientBrush ([Windows.Media.ColorConverter]::ConvertFromString('#050B1D')), ([Windows.Media.ColorConverter]::ConvertFromString('#12295A')), 70
        $r = $px * 0.22
        $dc.DrawRoundedRectangle($sky, $null, (New-Object Windows.Rect 0, 0, $px, $px), $r, $r)
        $g = [Windows.Media.Geometry]::Parse('M14,34 h21 a8,8 0 0 0 0.9,-15.95 A11,11 0 0 0 14.6,20.5 A7,7 0 0 0 14,34 Z').Clone()
        $s = $px / 48 * 1.18
        $tg = New-Object Windows.Media.TransformGroup
        $tg.Children.Add((New-Object Windows.Media.TranslateTransform (-24.5), (-26)))
        $tg.Children.Add((New-Object Windows.Media.ScaleTransform $s, $s))
        $tg.Children.Add((New-Object Windows.Media.TranslateTransform ($px / 2), ($px / 2 + $px * 0.02)))
        $g.Transform = $tg
        $pen = New-Object Windows.Media.Pen ((New-Object Windows.Media.LinearGradientBrush ([Windows.Media.ColorConverter]::ConvertFromString('#86CBFF')), ([Windows.Media.ColorConverter]::ConvertFromString('#B7A8FF')), 45)), ([math]::Max(1.3, $px / 48 * 2.6))
        $dc.DrawGeometry($null, $pen, $g)
        $dc.Close()
        $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap $px, $px, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
        $bmp.Render($dv)
        $enc = New-Object Windows.Media.Imaging.PngBitmapEncoder
        $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
        $ms = New-Object IO.MemoryStream; $enc.Save($ms)
        , @($px, $ms.ToArray())
    }
    $out = New-Object IO.MemoryStream
    $w = New-Object IO.BinaryWriter $out
    $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$frames.Count)
    $offset = 6 + 16 * $frames.Count
    foreach ($f in $frames) {
        $d = $(if ($f[0] -ge 256) { 0 } else { $f[0] })
        $w.Write([byte]$d); $w.Write([byte]$d); $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32)
        $w.Write([uint32]$f[1].Length); $w.Write([uint32]$offset); $offset += $f[1].Length
    }
    foreach ($f in $frames) { $w.Write([byte[]]$f[1]) }
    [IO.File]::WriteAllBytes($ico, $out.ToArray())
}

$bin = Join-Path $OutDir 'bin'
& dotnet build (Join-Path $PSScriptRoot 'app\NimbusServer.csproj') -c Release -nologo -v quiet "-p:PayloadZip=$zip" "-p:Version=$version" -o $bin
if ($LASTEXITCODE -ne 0) { throw "dotnet build failed ($LASTEXITCODE)" }
$setup = Join-Path $OutDir "NimbusServerSetup-$version.exe"
Set-ReleaseSignature (Join-Path $bin 'NimbusServer.exe')
Copy-Item (Join-Path $bin 'NimbusServer.exe') $setup -Force
# The signing kit: program, scripts beside it, the signing script and the instructions.
$kit = Join-Path $OutDir "NimbusServer-$version"
if (Test-Path $kit) { Remove-Item $kit -Recurse -Force }
New-Item -ItemType Directory -Force -Path $kit | Out-Null
Copy-Item $setup $kit
Copy-Item $app (Join-Path $kit 'app') -Recurse
Copy-Item (Join-Path $PSScriptRoot 'Sign-NimbusServerKit.ps1'), (Join-Path $PSScriptRoot 'README.md') $kit
# Run once per server before Setup, so Windows shows Nimbus as a verified publisher (Nick, 2026-10-09).
Copy-Item (Join-Path $PSScriptRoot 'Trust-Nimbus.cmd'), (Join-Path $PSScriptRoot 'Trust-NimbusRelease.ps1') $kit
Set-ReleaseSignature (Join-Path $kit 'Sign-NimbusServerKit.ps1')
Set-ReleaseSignature (Join-Path $kit 'Trust-NimbusRelease.ps1')
# The release manifest: every file and its SHA-256, signed with the release key. A server checks it
# with the certificate it pinned before it installs anything from the kit.
if ($signCert) {
    $files = @(Get-ChildItem $kit -Recurse -File | Sort-Object FullName | ForEach-Object {
        [ordered]@{ path = $_.FullName.Substring($kit.Length + 1).Replace('\', '/'); size = $_.Length; sha256 = (Get-FileHash $_.FullName).Hash.ToLowerInvariant() } })
    $manifest = [ordered]@{ product = 'Nimbus Server'; version = $version; built = (Get-Date).ToUniversalTime().ToString('o'); commit = $commit; signer = $signCert.Thumbprint; files = $files }
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes(($manifest | ConvertTo-Json -Depth 5))
    [IO.File]::WriteAllBytes((Join-Path $kit 'release.json'), $bytes)
    $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($signCert)
    $sig = $rsa.SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [IO.File]::WriteAllText((Join-Path $kit 'release.sig'), [Convert]::ToBase64String($sig))
}
$kitZip = "$kit.zip"
if (Test-Path $kitZip) { Remove-Item $kitZip -Force }
[IO.Compression.ZipFile]::CreateFromDirectory($kit, $kitZip, [IO.Compression.CompressionLevel]::Optimal, $true)
Remove-Item $stage -Recurse -Force
$f = Get-Item $setup
Write-Host ("Built {0} ({1:N1} MB, SHA-256 {2}) in {3:mm\:ss}" -f $f.FullName, ($f.Length / 1MB), (Get-FileHash $setup).Hash.ToLower(), ((Get-Date) - $started))
Write-Host ("Signing kit: {0} ({1:N1} MB)" -f $kitZip, ((Get-Item $kitZip).Length / 1MB))
$f.FullName
