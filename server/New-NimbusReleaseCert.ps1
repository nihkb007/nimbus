#Requires -Version 5.1
<#
.SYNOPSIS
    Makes the Nimbus release certificate, once: the code-signing certificate every Nimbus Server
    release is signed with, so servers install only updates that came from us (Nick, 2026-10-08:
    "any cert would work", and nothing should expire). Self-signed, valid 30 years.
.DESCRIPTION
    The private key stays in -Dir (default <root>\Sign\nimbus-release): a .pfx whose random password
    is kept encrypted for this Windows user only (DPAPI), never printed and never in the repo. The
    public certificate goes to server\release\nimbus-release.cer in the repo, where Nimbus Server
    pins it. Refuses to replace an existing certificate: servers trust only the one they pinned.
.EXAMPLE
    powershell -File server\New-NimbusReleaseCert.ps1
#>
param([string] $Dir)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot
if (-not $Dir) { $Dir = Join-Path (Split-Path $repo) 'Sign\nimbus-release' }
if (Test-Path (Join-Path $Dir 'nimbus-release.pfx')) { throw "A Nimbus release certificate already exists in $Dir. Servers pin it; it is never replaced here." }
New-Item -ItemType Directory -Force -Path $Dir | Out-Null
Add-Type -AssemblyName System.Security

$rsa = [Security.Cryptography.RSA]::Create(3072)
$req = New-Object Security.Cryptography.X509Certificates.CertificateRequest('CN=Nimbus Release Signing, O=Nimbus', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
$eku = New-Object Security.Cryptography.OidCollection
[void]$eku.Add((New-Object Security.Cryptography.Oid '1.3.6.1.5.5.7.3.3'))
$req.CertificateExtensions.Add((New-Object Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension $eku, $true))
$req.CertificateExtensions.Add((New-Object Security.Cryptography.X509Certificates.X509KeyUsageExtension ([Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature), $true))
$req.CertificateExtensions.Add((New-Object Security.Cryptography.X509Certificates.X509BasicConstraintsExtension $false, $false, 0, $true))
$cert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddYears(30))

$pwBytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($pwBytes)
$pw = [Convert]::ToBase64String($pwBytes)
[IO.File]::WriteAllBytes((Join-Path $Dir 'nimbus-release.pfx'), $cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $pw))
$protected = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($pw), [Text.Encoding]::UTF8.GetBytes('Nimbus release key'), 'CurrentUser')
[IO.File]::WriteAllBytes((Join-Path $Dir 'nimbus-release.pass.dpapi'), $protected)
$pw = $null; [Array]::Clear($pwBytes, 0, $pwBytes.Length)

$public = $cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert)
[IO.File]::WriteAllBytes((Join-Path $Dir 'nimbus-release.cer'), $public)
New-Item -ItemType Directory -Force -Path (Join-Path $repo 'server\release') | Out-Null
[IO.File]::WriteAllBytes((Join-Path $repo 'server\release\nimbus-release.cer'), $public)
Write-Host "Nimbus release certificate: $($cert.Subject)"
Write-Host "  thumbprint $($cert.Thumbprint), valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))"
Write-Host "  private key: $Dir (encrypted for $env:USERNAME on $env:COMPUTERNAME)"
[pscustomobject]@{ Thumbprint = $cert.Thumbprint; NotAfter = $cert.NotAfter; Dir = $Dir }
