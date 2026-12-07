#Requires -Version 5.1
<#
.SYNOPSIS
    Signs the Enrollment Repair script (enroll\NimbusEnroll.ps1) with the company code-signing certificate into
    enroll\NimbusEnroll.signed.ps1, timestamps the signature, checks it and prints the signer thumbprint. Run it on the domain
    computer that holds the certificate. Windows PowerShell 5.1; nothing else to install.
.DESCRIPTION
    The source script is never changed: it is copied byte for byte to NimbusEnroll.signed.ps1 and that copy is signed. The
    certificate comes from your Windows certificate store (-Thumbprint) or from a .pfx file (-PfxFile, with -PfxPasswordFile when
    it has a password). The password is read from its file and never printed. Without either, the script lists the code-signing
    certificates it can see.
    Timestamping (default: DigiCert's public timestamp server, plain HTTP as every timestamp server is) keeps the signature valid
    after the certificate expires; -NoTimestamp skips it when a proxy blocks the server, and then the script must be signed again
    after the certificate is renewed.
    After signing: commit enroll\NimbusEnroll.signed.ps1 as it is (.gitattributes keeps git from changing its line endings, which
    would break the signature), put the printed thumbprint in Nimbus Settings (nimbus.enroll.signer_thumbprint), and have the
    signed file published on the Nimbus site for nimbus.enroll.script_url.
.EXAMPLE
    .\enroll\Sign-NimbusEnroll.ps1
    Lists the code-signing certificates in your stores.
.EXAMPLE
    .\enroll\Sign-NimbusEnroll.ps1 -Thumbprint 0A1B...
.EXAMPLE
    .\enroll\Sign-NimbusEnroll.ps1 -PfxFile <path to the .pfx> -PfxPasswordFile <path to its password file>
#>
param(
    [string] $Thumbprint,
    [string] $PfxFile,
    [string] $PfxPasswordFile,
    [string] $Source = (Join-Path $PSScriptRoot 'NimbusEnroll.ps1'),
    [string] $Destination = (Join-Path $PSScriptRoot 'NimbusEnroll.signed.ps1'),
    [string] $TimestampServer = 'http://timestamp.digicert.com',
    [switch] $NoTimestamp,
    # Lab only: a test certificate no machine trusts.
    [switch] $AllowUntrusted
)
$ErrorActionPreference = 'Stop'
$Source = (Resolve-Path $Source).Path
$text = [IO.File]::ReadAllText($Source)
if ($text -notmatch "\`$script:EnrollVersion = '([0-9.]+)'") { throw "$Source is not NimbusEnroll.ps1 (no `$script:EnrollVersion)" }
$version = $Matches[1]
if ($text -match '# SIG # Begin signature block') { throw "$Source already carries a signature block. Sign the unsigned script from the repo." }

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
Write-Host "Signing NimbusEnroll.ps1 $version with $($cert.Subject)"
Write-Host "  issued by $($cert.Issuer), valid until $($cert.NotAfter.ToString('yyyy-MM-dd'))"
#endregion

#region Sign and check
Copy-Item -LiteralPath $Source -Destination $Destination -Force
$ok = { param($s) $s.SignerCertificate -and $s.SignerCertificate.Thumbprint -eq $cert.Thumbprint -and
    ($s.Status -eq 'Valid' -or ($AllowUntrusted -and $s.Status -in 'UnknownError', 'NotTrusted')) }
$p = @{ FilePath = $Destination; Certificate = $cert; HashAlgorithm = 'SHA256' }
if (-not $NoTimestamp) { $p.TimestampServer = $TimestampServer }
$r = Set-AuthenticodeSignature @p
if (-not (& $ok $r)) { Remove-Item -LiteralPath $Destination -Force; throw "Could not sign: $($r.Status) $($r.StatusMessage)" }
# Read back from disk, as the repair line does: signed by this certificate, unchanged since, and timestamped.
$s = Get-AuthenticodeSignature -LiteralPath $Destination
if (-not (& $ok $s)) { throw "The signature did not check out: $($s.Status) $($s.StatusMessage)" }
if (-not $NoTimestamp -and -not $s.TimeStamperCertificate) { throw 'The signature is not timestamped' }
#endregion

Write-Host "Signed and checked $(Split-Path $Destination -Leaf) (NimbusEnroll.ps1 $version)$(if (-not $NoTimestamp) { ', timestamped' })."
Write-Host "  SHA-256 $((Get-FileHash -LiteralPath $Destination).Hash.ToLower())"
Write-Host "  Signer thumbprint (for nimbus.enroll.signer_thumbprint): $($s.SignerCertificate.Thumbprint)" -ForegroundColor Green
[pscustomobject]@{ Version = $version; File = $Destination; Signer = $cert.Subject; Thumbprint = $s.SignerCertificate.Thumbprint; Timestamped = -not $NoTimestamp }
