#Requires -Version 5.1
<#
.SYNOPSIS
    Creates the lab-only TLS certificate for the mock ServiceNow API.
.DESCRIPTION
    Writes nimbus-lab.pfx (server key, for the mock), nimbus-lab.pass (its random passphrase) and
    nimbus-lab.cer (public part, baked into lab boot images only) to -OutDir, outside the repo.
    The certificate is never added to this machine's trust stores. Valid for 10.0.2.2 (VirtualBox
    NAT), 192.168.56.1 (host-only), 127.0.0.1 and localhost.
#>
param(
    [Parameter(Mandatory)] [string] $OutDir,
    [int] $ValidDays = 365,
    [switch] $Force
)
$ErrorActionPreference = 'Stop'

$pfxPath = Join-Path $OutDir 'nimbus-lab.pfx'
if ((Test-Path $pfxPath) -and -not $Force) {
    Write-Host "Lab certificate already exists at $pfxPath (use -Force to replace)."
    return
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$san = '2.5.29.17={text}DNS=localhost&DNS=nimbus-lab.local&IPAddress=10.0.2.2&IPAddress=192.168.56.1&IPAddress=127.0.0.1'
$cert = New-SelfSignedCertificate -Subject 'CN=Nimbus Lab (lab only)' -TextExtension @($san) `
    -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable `
    -NotAfter (Get-Date).AddDays($ValidDays) -CertStoreLocation 'Cert:\CurrentUser\My'
try {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $pass = [Convert]::ToBase64String($bytes)
    Set-Content -Path (Join-Path $OutDir 'nimbus-lab.pass') -Value $pass -NoNewline -Encoding ascii
    $secure = ConvertTo-SecureString $pass -AsPlainText -Force
    # AES256 so Node (OpenSSL 3) can read it; the Windows default uses legacy ciphers.
    Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $secure -CryptoAlgorithmOption AES256_SHA256 | Out-Null
    Export-Certificate -Cert $cert -FilePath (Join-Path $OutDir 'nimbus-lab.cer') -Type CERT | Out-Null
}
finally {
    # Keep only the files; leave nothing in the user's certificate store.
    Remove-Item -Path "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey -ErrorAction SilentlyContinue
}
Write-Host "Lab certificate $($cert.Thumbprint) written to $OutDir"
