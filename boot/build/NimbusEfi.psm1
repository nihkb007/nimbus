#Requires -Version 5.1
<#
    Which Secure Boot CA signed an EFI boot manager. Firmware checks the signature inside the file,
    so that is the one read here. Get-AuthenticodeSignature is not enough on its own: for Windows'
    own files it reports the catalog signature instead (bootmgfw_EX.efi carries the Windows UEFI CA
    2023 inside, its catalog says Production PCA 2011), which hid every 2023 boot manager on
    nimbus-srv01 (2026-10-08). Used by Build-NimbusBootImage.ps1 and Nimbus Server.
#>
Add-Type -AssemblyName System.Security

function Get-NimbusEfiSigner {
    <# The issuer CN of the signature embedded in an EFI file (its first one), or $null when it has none. #>
    param([Parameter(Mandatory)] [string] $Path)
    $b = [IO.File]::ReadAllBytes($Path)
    if ($b.Length -lt 0x40 -or $b[0] -ne 0x4D -or $b[1] -ne 0x5A) { return $null }
    $pe = [BitConverter]::ToInt32($b, 0x3C)
    if ($pe -le 0 -or $pe + 24 + 2 -gt $b.Length) { return $null }
    $magic = [BitConverter]::ToUInt16($b, $pe + 24)
    # The security directory is data directory 4: after the optional header's fixed part.
    $dir = $pe + 24 + $(if ($magic -eq 0x20b) { 112 } else { 96 }) + 4 * 8
    if ($dir + 8 -gt $b.Length) { return $null }
    $off = [BitConverter]::ToInt32($b, $dir); $len = [BitConverter]::ToInt32($b, $dir + 4)
    if ($off -le 0 -or $len -le 8 -or $off + $len -gt $b.Length) { return $null }
    $certLen = [BitConverter]::ToInt32($b, $off); $type = [BitConverter]::ToUInt16($b, $off + 6)
    if ($type -ne 2 -or $certLen -le 8 -or $off + $certLen -gt $b.Length) { return $null }   # WIN_CERT_TYPE_PKCS_SIGNED_DATA
    $pkcs7 = New-Object byte[] ($certLen - 8)
    [Array]::Copy($b, $off + 8, $pkcs7, 0, $pkcs7.Length)
    $cms = New-Object Security.Cryptography.Pkcs.SignedCms
    $cms.Decode($pkcs7)
    $signer = @($cms.SignerInfos)[0]
    if (-not $signer -or -not $signer.Certificate) { return $null }
    return ($signer.Certificate.Issuer -replace '^CN=([^,]+).*$', '$1')
}

function Test-NimbusEfiSigning {
    <#
        True when the file is intact Microsoft code (Get-AuthenticodeSignature: Valid, from the file or
        a Windows catalog) and the signature inside it is from the CA for this Secure Boot signing.
    #>
    param([Parameter(Mandatory)] [string] $Path, [Parameter(Mandatory)] [ValidateSet('2023', '2011')] [string] $Signing)
    if (-not (Test-Path -LiteralPath $Path)) { return $false }
    if ((Get-AuthenticodeSignature -LiteralPath $Path).Status -ne 'Valid') { return $false }
    $want = @{ '2023' = 'Windows UEFI CA 2023'; '2011' = 'Microsoft Windows Production PCA 2011' }[$Signing]
    try { return ((Get-NimbusEfiSigner $Path) -eq $want) } catch { return $false }
}

Export-ModuleMember -Function Get-NimbusEfiSigner, Test-NimbusEfiSigning
