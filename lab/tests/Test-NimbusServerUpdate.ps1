#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Checks Nimbus Server's updates: the release kit check (signed manifest, every file unchanged,
    nothing extra, every program and script signed by the pinned Nimbus release certificate, a
    newer version), choosing the release from GitHub's list, and the swap with its rollback.
    Uses the signed kit Build-NimbusServer.ps1 made (-KitDir) and the release key on this machine
    for the cases that need a validly signed manifest. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusServerUpdate.ps1 -KitDir C:\Users\you\Documents\Nimbus\Build\server\NimbusServer-0.1.1
#>
param(
    [Parameter(Mandatory)] [string] $KitDir,
    [string] $ReleaseCertDir = 'C:\Users\you\Documents\Nimbus\Sign\nimbus-release',
    [string] $WorkDir = 'C:\Users\you\Documents\Nimbus\Build\lab\update-test'
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'server\NimbusServer.psm1') -Force
$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
    Write-Host ('{0} {1}{2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $Name, $(if ($detail) { ": $detail" } else { '' }))
}
function Throws([scriptblock] $Block, [string] $Like = '*') {
    try { & $Block | Out-Null; return $false } catch { if ($_.Exception.Message -like $Like) { return $true }; throw "Threw, but not '$Like': $($_.Exception.Message)" }
}
if (Test-Path $WorkDir) { Remove-Item $WorkDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
$kitName = Split-Path $KitDir -Leaf
function Copy-Kit([string] $Name) { $d = Join-Path $WorkDir $Name; Copy-Item $KitDir $d -Recurse; return $d }

# The release key, for manifests a test re-signs after changing a file on purpose.
Add-Type -AssemblyName System.Security
$pw = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes("$ReleaseCertDir\nimbus-release.pass.dpapi"), [Text.Encoding]::UTF8.GetBytes('Nimbus release key'), 'CurrentUser'))
$releaseKey = New-Object Security.Cryptography.X509Certificates.X509Certificate2 "$ReleaseCertDir\nimbus-release.pfx", $pw, ([Security.Cryptography.X509Certificates.X509KeyStorageFlags]::DefaultKeySet)
$pw = $null
function Update-Manifest([string] $Dir) {
    # Lists the kit's files again and signs the manifest with the real release key.
    $m = [IO.File]::ReadAllText("$Dir\release.json") | ConvertFrom-Json
    $m.files = @(Get-ChildItem $Dir -Recurse -File | Where-Object { $_.Name -notin 'release.json', 'release.sig' -or $_.DirectoryName -ne $Dir } | Sort-Object FullName | ForEach-Object {
        [ordered]@{ path = $_.FullName.Substring($Dir.Length + 1).Replace('\', '/'); size = $_.Length; sha256 = (Get-FileHash $_.FullName).Hash.ToLowerInvariant() } })
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes(($m | ConvertTo-Json -Depth 5))
    [IO.File]::WriteAllBytes("$Dir\release.json", $bytes)
    $sig = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($releaseKey).SignData($bytes, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [IO.File]::WriteAllText("$Dir\release.sig", [Convert]::ToBase64String($sig))
}

#region The kit check
Check 'Kit: the signed release is accepted as an update from an older version' { (Test-NimbusReleaseKit -KitDir $KitDir -CurrentVersion '0.0.9').files.Count -ge 20 }
Check 'Kit: a release that is not newer is refused' { Throws { Test-NimbusReleaseKit -KitDir $KitDir -CurrentVersion '9.0.0' } '*is not newer than*' }
Check 'Kit: a script changed after signing is refused' {
    $d = Copy-Kit 'tampered'; Add-Content "$d\app\server\NimbusServer.psm1" '# changed'
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*changed after it was signed*'
}
Check 'Kit: a file the manifest does not list is refused' {
    $d = Copy-Kit 'extra'; Set-Content "$d\app\server\extra.ps1" 'Write-Host hi'
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*not in its signed manifest*'
}
Check 'Kit: an edited manifest (its signature no longer matches) is refused' {
    $d = Copy-Kit 'manifest'; $t = [IO.File]::ReadAllText("$d\release.json") -replace '"version":\s*"[^"]+"', '"version": "9.9.9"'; [IO.File]::WriteAllText("$d\release.json", $t)
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*not signed by the Nimbus release certificate*'
}
Check 'Kit: a missing signature file is refused' {
    $d = Copy-Kit 'nosig'; Remove-Item "$d\release.sig"
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*no signed release manifest*'
}
Check 'Kit: a script signed by another certificate is refused, even in a properly signed manifest' {
    $d = Copy-Kit 'othercert'
    $rsa = [Security.Cryptography.RSA]::Create(2048)
    $req = New-Object Security.Cryptography.X509Certificates.CertificateRequest('CN=Someone Else', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $eku = New-Object Security.Cryptography.OidCollection; [void]$eku.Add((New-Object Security.Cryptography.Oid '1.3.6.1.5.5.7.3.3'))
    $req.CertificateExtensions.Add((New-Object Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension $eku, $false))
    $other = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddDays(30))
    $pfx = "$WorkDir\other.pfx"; [IO.File]::WriteAllBytes($pfx, $other.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx, 'x'))
    $other = New-Object Security.Cryptography.X509Certificates.X509Certificate2 $pfx, 'x'
    Set-AuthenticodeSignature -FilePath "$d\app\server\Invoke-NimbusServerWorker.ps1" -Certificate $other -HashAlgorithm SHA256 | Out-Null
    Update-Manifest $d
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*Invoke-NimbusServerWorker.ps1 is not signed by the Nimbus release certificate*'
}
Check 'Kit: an unsigned program is refused, even in a properly signed manifest' {
    $d = Copy-Kit 'unsigned'
    $exe = Get-ChildItem $d -Filter 'NimbusServerSetup-*.exe' | Select-Object -First 1
    Copy-Item (Join-Path (Split-Path (Split-Path $KitDir)) 'server\bin\NimbusServer.exe') $exe.FullName -Force -ErrorAction SilentlyContinue
    if ((Get-AuthenticodeSignature $exe.FullName).Status -ne 'NotSigned') { [IO.File]::WriteAllBytes($exe.FullName, [byte[]](77, 90, 1, 2, 3)) }
    Update-Manifest $d
    Throws { Test-NimbusReleaseKit -KitDir $d -CurrentVersion '0.0.9' } '*is not signed by the Nimbus release certificate*'
}
Check 'Kit: the pinned certificate cannot be swapped by the update itself' {
    # The thumbprint lives in the signed module; a different .cer beside it is refused.
    $m = Get-Module NimbusServer
    $pinned = & $m { $script:ReleaseThumbprint }
    $pinned -eq (Get-NimbusReleaseCert).Thumbprint -and $pinned -eq $releaseKey.Thumbprint
}
#endregion

#region Choosing the release
$asset = { param($v) @{ name = "NimbusServer-$v.zip"; url = "https://api.github.com/repos/x/y/releases/assets/$v"; size = 1 } }
$list = @(
    [pscustomobject]@{ tag_name = 'server-v0.1.2'; draft = $false; prerelease = $false; assets = @(& $asset '0.1.2'); published_at = 'a'; body = '' }
    [pscustomobject]@{ tag_name = 'server-v0.2.0'; draft = $true; prerelease = $false; assets = @(& $asset '0.2.0') }
    [pscustomobject]@{ tag_name = 'server-v0.1.9'; draft = $false; prerelease = $true; assets = @(& $asset '0.1.9') }
    [pscustomobject]@{ tag_name = 'server-v0.1.5'; draft = $false; prerelease = $false; assets = @() }
    [pscustomobject]@{ tag_name = 'server-lab-v0.3.0'; draft = $false; prerelease = $false; assets = @(& $asset '0.3.0') }
    [pscustomobject]@{ tag_name = 'server-v0.1.3'; draft = $false; prerelease = $false; assets = @(& $asset '0.1.3') }
    [pscustomobject]@{ tag_name = 'v0.9.0'; draft = $false; prerelease = $false; assets = @(& $asset '0.9.0') }
)
Check 'Releases: the newest published server release with its kit is chosen; drafts, prereleases, other tags and kitless ones are skipped' {
    (Select-NimbusServerRelease -Releases $list -CurrentVersion '0.1.1').version -eq '0.1.3'
}
Check 'Releases: nothing newer means no update' { -not (Select-NimbusServerRelease -Releases $list -CurrentVersion '0.1.3') }
Check 'Releases: the lab tag prefix sees only lab releases' { (Select-NimbusServerRelease -Releases $list -CurrentVersion '0.1.1' -TagPrefix 'server-lab-v').version -eq '0.3.0' }
Check 'Releases (2026-12-05): the Prod server (prod-server-v) sees only promoted releases, and the dev server (server-v) never takes a Prod tag for its own' {
    $withProd = @($list) + @([pscustomobject]@{ tag_name = 'prod-server-v0.1.2'; draft = $false; prerelease = $false; assets = @(& $asset '0.1.2') }
        [pscustomobject]@{ tag_name = 'prod-server-v0.1.8'; draft = $false; prerelease = $false; assets = @(& $asset '0.1.8') })
    $prod = Select-NimbusServerRelease -Releases $withProd -CurrentVersion '0.1.1' -TagPrefix 'prod-server-v'
    $dev = Select-NimbusServerRelease -Releases $withProd -CurrentVersion '0.1.1' -TagPrefix 'server-v'
    $prod.version -eq '0.1.8' -and $prod.tag -eq 'prod-server-v0.1.8' -and $dev.version -eq '0.1.3' -and $dev.tag -eq 'server-v0.1.3' -and
        -not (Select-NimbusServerRelease -Releases $withProd -CurrentVersion '0.1.8' -TagPrefix 'prod-server-v')
}
#endregion

#region The swap and the rollback (no Windows service: a stand-in reports in)
function New-FakeInstall([string] $Name) {
    $inst = Join-Path $WorkDir "$Name\install"; $ws = Join-Path $WorkDir "$Name\ws"
    New-Item -ItemType Directory -Force -Path "$inst\app\server", $ws | Out-Null
    Set-Content "$inst\app\server\marker.txt" 'old version'
    Set-Content "$inst\NimbusServer.exe" 'old program'
    @{ service = @{ version = '0.1.0'; started = (Get-Date).AddHours(-1).ToUniversalTime().ToString('o') } } | ConvertTo-Json | Set-Content "$ws\state.json"
    [pscustomobject]@{ Install = $inst; Workspace = $ws }
}
$apply = Join-Path $repo 'server\Apply-NimbusServerUpdate.ps1'
Check 'Swap: the new version goes in, the old one is kept, and the result says done' {
    $f = New-FakeInstall 'swap-ok'
    $report = Join-Path $WorkDir 'report-ok.ps1'
    Set-Content $report ('Start-Job {{ Start-Sleep 3; @{{ service = @{{ version = ''{0}''; started = (Get-Date).ToUniversalTime().ToString(''o'') }} }} | ConvertTo-Json | Set-Content ''{1}\state.json'' }} | Out-Null' -f '0.1.1', $f.Workspace)
    & powershell -NoProfile -ExecutionPolicy Bypass -File $apply -KitDir $KitDir -InstallDir $f.Install -Workspace $f.Workspace -FromVersion 0.1.0 -ToVersion 0.1.1 -NoService -WaitSeconds 30 -TestReportScript $report | Out-Null
    $st = [IO.File]::ReadAllText("$($f.Workspace)\Updates\update-status.json") | ConvertFrom-Json
    $st.state -eq 'done' -and (Test-Path "$($f.Install)\app\server\NimbusServer.psm1") -and (Test-Path "$($f.Install)\app.previous\server\marker.txt") -and
        (Get-AuthenticodeSignature "$($f.Install)\NimbusServer.exe").SignerCertificate.Thumbprint -eq $releaseKey.Thumbprint
}
Check 'Rollback: a new version that never reports in is taken out and the old one put back' {
    $f = New-FakeInstall 'swap-fail'
    & powershell -NoProfile -ExecutionPolicy Bypass -File $apply -KitDir $KitDir -InstallDir $f.Install -Workspace $f.Workspace -FromVersion 0.1.0 -ToVersion 0.1.1 -NoService -WaitSeconds 10 | Out-Null
    $code = $LASTEXITCODE
    $st = [IO.File]::ReadAllText("$($f.Workspace)\Updates\update-status.json") | ConvertFrom-Json
    $code -eq 1 -and $st.state -eq 'rolled-back' -and $st.message -like '*did not report in*' -and (Get-Content "$($f.Install)\app\server\marker.txt") -eq 'old version' -and
        (Get-Content "$($f.Install)\NimbusServer.exe") -eq 'old program' -and -not (Test-Path "$($f.Install)\app.previous")
}
Check 'Swap: an incomplete kit changes nothing' {
    $f = New-FakeInstall 'swap-bad'
    $bad = Join-Path $WorkDir 'badkit'; New-Item -ItemType Directory -Force -Path $bad | Out-Null
    & powershell -NoProfile -ExecutionPolicy Bypass -File $apply -KitDir $bad -InstallDir $f.Install -Workspace $f.Workspace -FromVersion 0.1.0 -ToVersion 0.1.1 -NoService -WaitSeconds 10 | Out-Null
    $st = [IO.File]::ReadAllText("$($f.Workspace)\Updates\update-status.json") | ConvertFrom-Json
    $st.state -eq 'failed' -and (Get-Content "$($f.Install)\app\server\marker.txt") -eq 'old version'
}
#endregion

$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if ($failed) { exit 1 }
