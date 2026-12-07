#Requires -Version 5.1
<#
.SYNOPSIS
    Run once per server, before Setup: makes Windows trust the Nimbus release certificate, so Setup,
    the console and every automatic update show "Nimbus" as a verified publisher instead of an
    unknown one. Start it with Trust-Nimbus.cmd (Run as administrator).
.DESCRIPTION
    Only the public certificate is added (app\server\release\nimbus-release.cer in this kit); its
    private key never leaves the machine that builds Nimbus releases. Before adding it, this checks
    that it is exactly the pinned Nimbus certificate and that it can do nothing but sign code: it
    cannot act as a website certificate or create other certificates. It goes into this computer's
    Trusted Root Certification Authorities and Trusted Publishers. Then the kit's files are unblocked
    (downloaded files carry a "from the internet" mark) and Setup's signature is checked.
    To undo: certlm.msc, remove "Nimbus Release Signing" from both stores.
#>
# -CheckOnly: every check, nothing changed (tests).
param([switch] $CheckOnly)
$ErrorActionPreference = 'Stop'
$Pinned = '0000000000000000000000000000000000000000'
$kit = $PSScriptRoot

function Say([string] $Text, [string] $Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }

try {
    $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if (-not $admin) { throw 'Run this as an administrator: right-click Trust-Nimbus.cmd, Run as administrator.' }

    $file = Join-Path $kit 'app\server\release\nimbus-release.cer'
    if (-not (Test-Path $file)) { throw "The certificate is missing from this kit ($file). Download the kit again." }
    $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $file
    if ($cert.Thumbprint -ne $Pinned) { throw "This is not the Nimbus release certificate (thumbprint $($cert.Thumbprint), expected $Pinned). Nothing was changed." }
    if ($cert.HasPrivateKey) { throw 'The certificate file holds a private key, which a release never does. Nothing was changed.' }
    $eku = @($cert.Extensions | Where-Object { $_ -is [Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension] } | ForEach-Object { $_.EnhancedKeyUsages } | ForEach-Object { $_.Value })
    $basic = $cert.Extensions | Where-Object { $_ -is [Security.Cryptography.X509Certificates.X509BasicConstraintsExtension] } | Select-Object -First 1
    if ($eku.Count -ne 1 -or $eku[0] -ne '1.3.6.1.5.5.7.3.3' -or ($basic -and $basic.CertificateAuthority)) {
        throw 'The certificate can do more than sign code. Nothing was changed.'
    }
    Say "Nimbus release certificate checked: $($cert.Subject), code signing only, valid until $($cert.NotAfter.ToString('MMM d, yyyy'))." 'Green'
    if ($CheckOnly) { Say 'Check only: nothing changed.'; exit 0 }
    if ($CheckOnly) { Say 'Check only: nothing changed.'; exit 0 }

    foreach ($store in 'Root', 'TrustedPublisher') {
        $s = New-Object Security.Cryptography.X509Certificates.X509Store $store, 'LocalMachine'
        $s.Open('ReadWrite')
        try {
            if ($s.Certificates.Find('FindByThumbprint', $Pinned, $false).Count) { Say "Already trusted in $store." }
            else { $s.Add($cert); Say "Added to $store." 'Green' }
        }
        finally { $s.Close() }
    }

    Get-ChildItem $kit -Recurse -File | Unblock-File
    Say 'Unblocked the kit''s files.' 'Green'

    $setup = Get-ChildItem $kit -Filter 'NimbusServerSetup-*.exe' | Select-Object -First 1
    if ($setup) {
        $sig = Get-AuthenticodeSignature $setup.FullName
        if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate.Thumbprint -eq $Pinned) { Say "$($setup.Name) is signed by Nimbus and trusted. Run it now." 'Green' }
        else { Say "$($setup.Name): $($sig.Status). $($sig.StatusMessage)" 'Yellow' }
    }
    exit 0
}
catch {
    Say $_.Exception.Message 'Red'
    exit 1
}
