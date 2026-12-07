#Requires -Version 5.1
<#
.SYNOPSIS
    Signs the Nimbus Server kit (NimbusServer-<version>\: NimbusServerSetup-<version>.exe and every
    PowerShell script in app\) with the company code-signing certificate, timestamps the
    signatures, checks every one, and zips the signed kit. Run it on the domain computer that
    holds the certificate. Windows PowerShell 5.1; nothing else to install.
.DESCRIPTION
    The certificate comes from your Windows certificate store (-Thumbprint) or from a .pfx file
    (-PfxFile, with -PfxPasswordFile when it has a password). The password is read from its file
    and never printed. Without either, the script lists the code-signing certificates it can see.
    Timestamping (default: DigiCert's public timestamp server, plain HTTP as every timestamp
    server is) keeps the signatures valid after the certificate expires; -NoTimestamp skips it
    when a proxy blocks the server, and then the kit must be signed again after the certificate
    is renewed.
.EXAMPLE
    .\Sign-NimbusServerKit.ps1 -KitDir E:\NimbusServer-Install\NimbusServer-0.1.0
    Lists the code-signing certificates in your stores.
.EXAMPLE
    .\Sign-NimbusServerKit.ps1 -KitDir E:\NimbusServer-Install\NimbusServer-0.1.0 -Thumbprint 0A1B...
.EXAMPLE
    .\Sign-NimbusServerKit.ps1 -KitDir E:\NimbusServer-Install\NimbusServer-0.1.0 -PfxFile E:\Sign\codesign.pfx
    A .pfx without a password (add -PfxPasswordFile for one with a password).
#>
param(
    [Parameter(Mandatory)] [string] $KitDir,
    [string] $Thumbprint,
    [string] $PfxFile,
    [string] $PfxPasswordFile,
    [string] $TimestampServer = 'http://timestamp.digicert.com',
    [switch] $NoTimestamp,
    # Lab only: a test certificate no machine trusts.
    [switch] $AllowUntrusted
)
$ErrorActionPreference = 'Stop'
$KitDir = (Resolve-Path $KitDir).Path.TrimEnd('\')
if (-not (Get-ChildItem $KitDir -Filter 'NimbusServerSetup-*.exe')) { throw "$KitDir is not a Nimbus Server kit (no NimbusServerSetup-*.exe)" }

#region The certificate
$codeSigning = '1.3.6.1.5.5.7.3.3'
$stores = 'Cert:\CurrentUser\My', 'Cert:\LocalMachine\My'
if ($Thumbprint) {
    $t = ($Thumbprint -replace '[^0-9A-Fa-f]', '').ToUpperInvariant()
    $cert = @(Get-ChildItem $stores -ErrorAction SilentlyContinue | Where-Object { $_.Thumbprint -eq $t }) | Select-Object -First 1
    if (-not $cert) { throw "No certificate with thumbprint $t in your certificate stores" }
} elseif ($PfxFile) {
    $pw = ''
    if ($PfxPasswordFile) { $pw = ([IO.File]::ReadAllText((Resolve-Path $PfxPasswordFile).Path)).Trim() }
    try { $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2 ((Resolve-Path $PfxFile).Path), $pw, ([Security.Cryptography.X509Certificates.X509KeyStorageFlags]::DefaultKeySet) }
    catch { throw "Could not open $(Split-Path $PfxFile -Leaf): wrong password, or not a .pfx with a private key" }
    finally { $pw = $null }
} else {
    $found = @(Get-ChildItem $stores -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.NotAfter -gt (Get-Date) })
    if ($found.Count) {
        $found | Select-Object Subject, Thumbprint, @{ n = 'Expires'; e = { $_.NotAfter.ToString('yyyy-MM-dd') } }, PSParentPath | Format-Table -AutoSize | Out-String -Width 200 | Write-Host
        throw 'Pick the certificate with -Thumbprint, or give -PfxFile'
    }
    throw 'No code-signing certificate with a private key in your certificate stores. Give -PfxFile (and -PfxPasswordFile).'
}
if (-not $cert.HasPrivateKey) { throw "The certificate $($cert.Subject) has no private key here, so it cannot sign" }
$ekus = @($cert.Extensions | Where-Object { $_ -is [Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension] } | ForEach-Object { $_.EnhancedKeyUsages } | ForEach-Object { $_.Value })
if ($ekus.Count -and $ekus -notcontains $codeSigning) { throw "The certificate $($cert.Subject) is not for code signing" }
if ($cert.NotAfter -lt (Get-Date)) { throw "The certificate $($cert.Subject) expired on $($cert.NotAfter.ToString('yyyy-MM-dd'))" }
Write-Host "Signing with $($cert.Subject)"
Write-Host "  thumbprint $($cert.Thumbprint), issued by $($cert.Issuer), valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))"
#endregion

#region Sign and check
$files = @(Get-ChildItem $KitDir -Recurse -File -Include *.ps1, *.psm1, *.exe | Sort-Object FullName)
$ok = { param($s) $s.SignerCertificate -and $s.SignerCertificate.Thumbprint -eq $cert.Thumbprint -and
    ($s.Status -eq 'Valid' -or ($AllowUntrusted -and $s.Status -in 'UnknownError', 'NotTrusted')) }
$n = 0
foreach ($f in $files) {
    $p = @{ FilePath = $f.FullName; Certificate = $cert; HashAlgorithm = 'SHA256' }
    if (-not $NoTimestamp) { $p.TimestampServer = $TimestampServer }
    $r = Set-AuthenticodeSignature @p
    if (-not (& $ok $r)) { throw "Could not sign $($f.FullName.Substring($KitDir.Length + 1)): $($r.Status) $($r.StatusMessage)" }
    $n++
}
# Read back from disk: every file signed by this certificate, unchanged since, and timestamped.
$bad = @(foreach ($f in $files) {
    $s = Get-AuthenticodeSignature $f.FullName
    if (-not (& $ok $s)) { "$($f.FullName.Substring($KitDir.Length + 1)): $($s.Status) $($s.StatusMessage)" }
    elseif (-not $NoTimestamp -and -not $s.TimeStamperCertificate) { "$($f.FullName.Substring($KitDir.Length + 1)): not timestamped" }
})
if ($bad.Count) { throw ("Signatures did not check out:`n  " + ($bad -join "`n  ")) }
#endregion

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = "$KitDir-signed.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
[IO.Compression.ZipFile]::CreateFromDirectory($KitDir, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
$exe = Get-ChildItem $KitDir -Filter 'NimbusServerSetup-*.exe' | Select-Object -First 1
Write-Host "Signed and checked $n files$(if (-not $NoTimestamp) { ', all timestamped' })."
Write-Host "  $($exe.Name) SHA-256 $((Get-FileHash $exe.FullName).Hash.ToLower())"
Write-Host "Signed kit: $zip"
[pscustomobject]@{ Files = $n; Signer = $cert.Subject; Thumbprint = $cert.Thumbprint; Timestamped = -not $NoTimestamp; Zip = $zip }
