#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Checks server\NimbusServer.psm1 (Nimbus Server, nimbus-srv01) against Azurite, with this script
    standing in for ServiceNow: it signs requests with a lab key and drops them in the requests
    container, as ServiceNow will. Covers settings and encrypted sign-ins, the ADK pair rules, the
    pinned downloads and OSD module, the three Azure sign-ins, SAS links, request signatures
    (forged, copied, expired, for another server), and the worker loop (builds, results, status,
    engine publishing, interruptions, tidying, stopping). Builds use a quick stand-in here;
    Test-NimbusServerInstall.ps1 runs real ones through the installed service.
    Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusServer.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -ToolsDir C:\Users\you\Documents\Nimbus\Build\tools\azurite
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $ToolsDir,
    [int] $MockPort = 8796
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'lab\testloop\NimbusLab.psm1') -Force

$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
    Write-Host ('{0} {1}{2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $Name, $(if ($detail) { ": $detail" } else { '' }))
}
function Throws([scriptblock] $Block, [string] $Like = '*') {
    try { & $Block | Out-Null; return $false } catch { if ($_.Exception.Message -like $Like) { return $true }; throw "Threw, but not '$Like': $($_.Exception.Message)" }
}

#region Lab: Azurite with SAS and with OAuth, the Entra and managed identity stand-ins, signing keys
$certs = Join-Path $LabDir 'certs'
$certFile = Join-Path $certs 'nimbus-lab.cer'
Initialize-NimLabTrust -CertFile $certFile
$pem = Join-Path $certs 'nimbus-lab.pem'
$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($certFile)) -replace '(.{64})', "`$1`n"
Set-Content $pem ("-----BEGIN CERTIFICATE-----`n$($b64.Trim())`n-----END CERTIFICATE-----`n") -Encoding ascii
$env:NODE_EXTRA_CA_CERTS = $pem

$run = Join-Path $LabDir ('server-test-' + (Get-Date -Format 'HHmmss'))
New-Item -ItemType Directory -Force -Path $run | Out-Null
$env:NIMBUS_SERVER_CONFIG_DIR = Join-Path $run 'config'
Import-Module (Join-Path $repo 'server\NimbusServer.psm1') -Force
Import-Module (Join-Path $repo 'connector\NimbusPublish.psm1') -Force

$mockBase = "https://127.0.0.1:$MockPort"
$mockState = Join-Path $LabDir 'server-mock'
New-Item -ItemType Directory -Force -Path $mockState | Out-Null
$secret = -join ((1..32) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
Set-Content (Join-Path $mockState 'server-secret.txt') $secret -Encoding ascii -NoNewline
foreach ($c in @(Get-NetTCPConnection -LocalPort $MockPort -State Listen -ErrorAction SilentlyContinue)) { Stop-Process -Id $c.OwningProcess -Force; Start-Sleep 1 }
Start-NimLabMock -LabDir $LabDir -MockBase $mockBase -StateName 'server-mock' | Out-Null

function Start-LabAzurite([int] $Port, [string] $Location, [string] $Extra) {
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { return }
    New-Item -ItemType Directory -Force -Path $Location | Out-Null
    $pass = (Get-Content (Join-Path $certs 'nimbus-lab.pass') -Raw).Trim()
    $cmd = 'cmd.exe /c ""{0}" --blobHost 127.0.0.1 --blobPort {4} --cert "{1}" --pwd "{2}" --location "{3}" --skipApiVersionCheck {5} > "{3}\azurite.log" 2>&1"' -f `
        (Join-Path $ToolsDir 'node_modules\.bin\azurite-blob.cmd'), (Join-Path $certs 'nimbus-lab.pfx'), $pass, $Location, $Port, $Extra
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd }
    if ($r.ReturnValue -ne 0) { throw "Could not start Azurite on $Port" }
    for ($i = 0; $i -lt 40 -and -not (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
}
Start-LabAzurite 10000 (Join-Path $LabDir 'azurite-data') ''
Start-LabAzurite 10010 (Join-Path $LabDir 'azurite-oauth-data') '--oauth basic'
$storage = Join-Path $repo 'lab\azurite\lab-storage.js'
$t = Get-Date -Format 'HHmmss'
$days30 = 43200
$sasMedia = (& node $storage $ToolsDir "srv-media-$t" 'racwl' $days30)
$sasReq = (& node $storage $ToolsDir "srv-req-$t" 'racwl' $days30)
$readMedia = (& node $storage $ToolsDir "srv-media-$t" 'rl' $days30)
foreach ($c in 'nimbus-media', 'nimbus-requests') { & node $storage $ToolsDir $c 'rl' 5 'https://127.0.0.1:10010' | Out-Null }
if (-not $sasMedia -or -not $sasReq -or -not $readMedia) { throw 'Could not get SAS URLs from Azurite' }

# ServiceNow's signing key (the private half stays here, as it stays in ServiceNow), and a
# second key an attacker might use.
function New-LabKey([string] $Name) {
    $rsa = [Security.Cryptography.RSA]::Create(2048)
    $req = New-Object Security.Cryptography.X509Certificates.CertificateRequest("CN=$Name", $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [pscustomobject]@{ Rsa = $rsa; Cert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddYears(2)) }
}
$snKey = New-LabKey 'Nimbus lab ServiceNow request signing'
$evilKey = New-LabKey 'Someone else'
$signingCer = Join-Path $run 'servicenow-signing.cer'
[IO.File]::WriteAllBytes($signingCer, $snKey.Cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert))

function New-Envelope($Object, $Key = $snKey) {
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($Object | ConvertTo-Json -Depth 10 -Compress)))
    $sig = [Convert]::ToBase64String($Key.Rsa.SignData([Text.Encoding]::ASCII.GetBytes($payload), [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1))
    (@{ payload = $payload; signature = $sig } | ConvertTo-Json -Compress)
}
function Send-Text([string] $Sas, [string] $Path, [string] $Text) { Send-NimbusBlob -ContainerSasUrl $Sas -BlobPath $Path -Bytes ([Text.Encoding]::UTF8.GetBytes($Text)) -ContentType 'application/json' | Out-Null }
$script:seq = 1000
$labBoot = [IO.File]::ReadAllText((Join-Path $repo 'boot\config\lab.json')) | ConvertFrom-Json
function New-Request([string] $Kind = 'build-boot-media', [string] $Version, [hashtable] $Extra = @{}) {
    $script:seq++
    $r = [ordered]@{ id = [guid]::NewGuid().ToString('N'); number = "NBR$script:seq"; kind = $Kind; title = $(if ($Kind -eq 'publish-engine') { 'Publish the engine' } else { 'Build boot media' })
        requestedBy = 'Sam Ortiz'; requestedAt = [datetime]::UtcNow.ToString('o'); expiresAt = [datetime]::UtcNow.AddDays(1).ToString('o')
        params = [ordered]@{ version = $Version; boot = $labBoot } }
    foreach ($k in $Extra.Keys) { $r[$k] = $Extra[$k] }
    return $r
}
function Send-Request($Request, $Key = $snKey, [string] $Name) { Send-Text $sasReq "requests/$(if ($Name) { $Name } else { $Request.id }).json" (New-Envelope $Request $Key) }
function Get-Result([string] $Id) { $x = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "results/$Id.json"; if ($x) { $x | ConvertFrom-Json } }
function Save-LabBlob([string] $Blob) {
    $f = Join-Path $run 'dl\blob.bin'; New-Item -ItemType Directory -Force -Path (Split-Path $f) | Out-Null
    Invoke-WebRequest -Uri (Get-NimbusBlobUrl -ContainerSasUrl $readMedia -BlobPath $Blob) -OutFile $f -UseBasicParsing
    (Get-FileHash $f).Hash.ToLower()
}

function New-TestConfig {
    $c = New-NimbusServerConfig
    $c.workspace = Join-Path $run 'ws'
    $c.azure.auth = 'sas'; $c.azure.account = 'devstoreaccount1'
    $c.requests.signingCert = $signingCer; $c.requests.thumbprint = $snKey.Cert.Thumbprint
    $c.lab.trustCertFile = $certFile
    return $c
}
$secrets = @{ mediaSas = $sasMedia; requestsSas = $sasReq; azureClientSecret = $secret }
#endregion

#region Settings, sign-ins and this server
Check 'ADK pair: nothing installed means Setup installs the pair' { (Test-NimbusAdkPair -Adk '' -WinPE '').State -eq 'install' }
Check 'ADK pair: matching versions are ready' { (Test-NimbusAdkPair -Adk '10.1.26100.2454' -WinPE '10.1.26100.2454').State -eq 'ok' }
Check 'ADK pair: newer Deployment Tools than WinPE work, with a note' { $r = Test-NimbusAdkPair -Adk '10.1.28000.1' -WinPE '10.1.26100.2454'; $r.State -eq 'warn' -and $r.Text -like '*matching versions only*' }
Check 'ADK pair: an older ADK under a newer WinPE, or half a pair, is refused' {
    (Test-NimbusAdkPair -Adk '10.1.22621.1' -WinPE '10.1.26100.2454').State -eq 'fail' -and (Test-NimbusAdkPair -Adk '10.1.26100.2454' -WinPE '').State -eq 'fail' -and
    (Test-NimbusAdkPair -Adk '' -WinPE '10.1.26100.2454').State -eq 'fail' -and (Test-NimbusAdkPair -Adk '10.1.26100.2454' -WinPE '10.1.26100.2454' -DeploymentTools $false).State -eq 'fail'
}
Check 'Package renewal heartbeat (54h): never ready yet; names Configuration Designer missing or its version' {
    $kit = Join-Path $env:TEMP "nimbus-kit-$PID"
    try {
        New-Item -ItemType Directory -Force -Path $kit | Out-Null
        $none = Get-NimbusPackageBuild -KitRoot $kit
        $dir = Join-Path $kit 'Imaging and Configuration Designer\x86'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
        Copy-Item (Join-Path $env:windir 'System32\where.exe') (Join-Path $dir 'ICD.exe')
        $here = Get-NimbusPackageBuild -KitRoot $kit
        $want = [string](Get-Item (Join-Path $dir 'ICD.exe')).VersionInfo.ProductVersion
        $src = (Get-Command Invoke-NimbusServerCycle).Definition
        $none.ready -eq $false -and $null -eq $none.icd -and $none.problem -like '*Configuration Designer is not installed*' -and @($none.methods).Count -eq 0 -and
        $here.ready -eq $false -and $want -and $here.icd -eq $want -and $here.problem -like "*Configuration Designer $want is installed*" -and
        $src -match '\$facts\.packageBuild = Get-NimbusPackageBuild'
    }
    finally { Remove-Item $kit -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Settings: a saved file keeps its values and gains settings added later' {
    $c = New-TestConfig; $c.boot.Remove('keepImages'); $c.service.pollSeconds = 30
    Save-NimbusServerConfig $c
    $back = Read-NimbusServerConfig
    $back.boot.keepImages -eq 3 -and $back.service.pollSeconds -eq 30 -and $back.requests.thumbprint -eq $snKey.Cert.Thumbprint
}
Check 'Sign-ins: stored encrypted, read back intact, only SYSTEM and Administrators can open the file' {
    Save-NimbusServerSecrets -Secrets $secrets
    $f = Join-Path $env:NIMBUS_SERVER_CONFIG_DIR 'secrets.dat'
    $bytes = [IO.File]::ReadAllBytes($f)
    $sig = ([Uri]$sasMedia).Query
    $plainHit = ([Text.Encoding]::UTF8.GetString($bytes).Contains($secret)) -or ([Text.Encoding]::Unicode.GetString($bytes).Contains($secret)) -or [Text.Encoding]::UTF8.GetString($bytes).Contains($sig)
    $back = Read-NimbusServerSecrets
    $acl = Get-Acl $f
    $who = @($acl.Access | ForEach-Object { $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } | Sort-Object -Unique)
    (-not $plainHit) -and $back.azureClientSecret -eq $secret -and $back.mediaSas -eq $sasMedia -and $acl.AreAccessRulesProtected -and (($who -join ',') -eq 'S-1-5-18,S-1-5-32-544')
}
Check 'Sign-ins: saving an empty value keeps the stored one' {
    Save-NimbusServerSecrets -Secrets @{ mediaSas = ''; requestsSas = $sasReq }
    (Read-NimbusServerSecrets).mediaSas -eq $sasMedia
}
Check 'Requirements: every row has a state, and the ADK row matches this machine' {
    $rows = @(Test-NimbusServerRequirements -Workspace (Join-Path $run 'ws') -SkipNetwork)
    $i = Get-NimbusAdkInstalled
    $want = @{ install = 'will'; ok = 'ok'; warn = 'warn'; fail = 'fail' }[(Test-NimbusAdkPair -Adk $i.Adk -WinPE $i.WinPE -DeploymentTools $i.DeploymentTools).State]
    $adkRow = $rows | Where-Object name -eq 'Windows ADK and WinPE add-on'
    ($rows.Count -ge 6) -and -not @($rows | Where-Object { $_.state -notin 'ok', 'will', 'warn', 'fail' }).Count -and
        ($rows | Where-Object name -eq 'Running as an administrator').state -eq 'ok' -and $adkRow.state -eq $want
}
Check 'Requirements: the network check passes here, and a blocked host is seen as blocked' {
    $rows = @(Test-NimbusServerRequirements -Workspace (Join-Path $run 'ws'))
    ($rows | Where-Object name -like 'Internet access*').state -eq 'ok' -and -not (Test-NimbusHostReachable 'https://nimbus-blocked.invalid')
}
Check 'Secure Boot sticks: this machine can make both' { $b = Get-NimbusBootManagers; [bool]$b.'2023' -and [bool]$b.'2011' }
# Pretends to be a server with other boot files (nimbus-srv01's 10.1.25398 pair), then puts the real check back.
$realBootManagers = (Get-Command Get-NimbusBootManagers).ScriptBlock
function Set-LabBootManagers($Sb) { & (Get-Module NimbusServer) { param($x) Set-Item function:script:Get-NimbusBootManagers $x } $Sb }
Check 'ADK: a pair that cannot make the 2023 stick (nimbus-srv01, 10.1.25398) is offered for replacement, and Setup asks first' {
    Set-LabBootManagers { [pscustomobject]@{ '2023' = $null; '2011' = 'C:\Windows\Boot\EFI\bootmgfw.efi' } }
    try {
        $row = @(Test-NimbusServerRequirements -Workspace (Join-Path $run 'ws') -SkipNetwork) | Where-Object name -eq 'Windows ADK and WinPE add-on'
        $plan = Get-NimbusAdkPlan
        $row.state -eq 'will' -and $row.confirm -eq 'replaceAdk' -and $row.chip -like 'Will replace with 10.1.26100*' -and $row.detail -like '*cannot make the 2023 Secure Boot stick*' -and $plan.Action -eq 'replace'
    } finally { Set-LabBootManagers $realBootManagers }
}
Check 'ADK: without the admin''s yes, Setup stops before removing anything' {
    Set-LabBootManagers { [pscustomobject]@{ '2023' = $null; '2011' = 'C:\Windows\Boot\EFI\bootmgfw.efi' } }
    $before = Get-NimbusAdkInstalled
    try {
        $answers = [pscustomobject]@{ installDir = (Join-Path $run 'never-installed'); config = (New-TestConfig); secrets = [pscustomobject]@{}; signingCertFile = $signingCer }
        (Throws { Install-NimbusServer -Answers $answers } '*Allow it on the Requirements page*') -and (Get-NimbusAdkInstalled).Adk -eq $before.Adk -and -not (Test-Path (Join-Path $run 'never-installed'))
    } finally { Set-LabBootManagers $realBootManagers }
}
Check 'Secure Boot sticks: a server that can make neither is refused before anything is built' {
    Set-LabBootManagers { [pscustomobject]@{ '2023' = $null; '2011' = $null } }
    try {
        $real = Join-Path $repo 'boot\build\Build-NimbusBootImage.ps1'
        (Throws { Invoke-NimbusServerBuild -Config (New-TestConfig) -Boot $labBoot -Version '9.9.1' -Workspace (Join-Path $run 'ws') -BuildScript $real } '*cannot make any Secure Boot stick*') -and
            -not (Test-Path (Join-Path $run 'ws\Builds\9.9.1'))
    } finally { Set-LabBootManagers $realBootManagers }
}
#endregion

#region Pinned downloads and the OSD module
$pins = Get-NimbusServerPins
Check 'Pinned downloads: the ADK setup programs match their pins and are signed by Microsoft' {
    $a = Get-NimbusPinnedFile -Url $pins.AdkUrl -Path "$run\dl\adksetup.exe" -Sha256 $pins.AdkSha256 -MicrosoftSigned
    $b = Get-NimbusPinnedFile -Url $pins.WinPEUrl -Path "$run\dl\adkwinpesetup.exe" -Sha256 $pins.WinPESha256 -MicrosoftSigned
    (Test-Path $a) -and (Test-Path $b)
}
Check 'Pinned downloads: a file that does not match its pin is refused' {
    Throws { Get-NimbusPinnedFile -Url $pins.AdkUrl -Path "$run\dl\wrong.exe" -Sha256 ('0' * 64) } '*does not match its pinned SHA-256*'
}
Check 'Pinned downloads: the right hash without Microsoft''s signature is still refused' {
    $f = "$run\dl\unsigned.exe"; [IO.File]::WriteAllBytes($f, [byte[]](77, 90, 0, 1, 2, 3))
    Throws { Get-NimbusPinnedFile -Url 'https://nimbus.invalid/x.exe' -Path $f -Sha256 (Get-FileHash $f).Hash -MicrosoftSigned } '*not signed by Microsoft*'
}
Check 'OSD module: installed from the pinned package, file for file the same as the Gallery''s install' {
    $dest = Install-NimbusOsdModule -DownloadDir "$run\dl" -ModulesRoot "$run\modules"
    $ref = "$env:ProgramFiles\WindowsPowerShell\Modules\OSD\$($pins.OsdVersion)"
    $list = { param($d) Get-ChildItem $d -Recurse -File | Where-Object Name -ne 'PSGetModuleInfo.xml' | ForEach-Object { $_.FullName.Substring($d.Length).ToLower() + '=' + (Get-FileHash $_.FullName).Hash } | Sort-Object }
    $mine = @(& $list $dest); $theirs = @(& $list $ref)
    $mine.Count -gt 100 -and -not (Compare-Object $mine $theirs)
}
Check 'OSD module: a folder in the way (a copy one level too deep, as on nimbus-srv01) is moved aside, and the module lands where Windows PowerShell looks' {
    $root2 = "$run\modules2"
    $inWay = New-Item -ItemType Directory -Force -Path "$root2\OSD\$($pins.OsdVersion)\$($pins.OsdVersion).partial"
    Set-Content "$inWay\OSD.psd1" '# the copy that went one level too deep'
    $dest = Install-NimbusOsdModule -DownloadDir "$run\dl" -ModulesRoot $root2
    $aside = @(Get-ChildItem "$root2\OSD" -Directory -Filter "$($pins.OsdVersion).aside-*")
    (Test-Path "$dest\OSD.psd1") -and (Test-ModuleManifest "$dest\OSD.psd1").Version.ToString() -eq $pins.OsdVersion -and
        $aside.Count -eq 1 -and (Test-Path "$($aside[0].FullName)\$($pins.OsdVersion).partial\OSD.psd1")
}
Check 'OSD module: the exact starting point on nimbus-srv01 (the version folder there without the module) no longer nests the copy' {
    $root3 = "$run\modules3"
    $left = New-Item -ItemType Directory -Force -Path "$root3\OSD\$($pins.OsdVersion)"
    Set-Content "$left\leftover.txt" 'an earlier attempt'
    $dest = Install-NimbusOsdModule -DownloadDir "$run\dl" -ModulesRoot $root3
    (Test-Path "$dest\OSD.psd1") -and -not (Test-Path "$dest\$($pins.OsdVersion).partial") -and @(Get-ChildItem "$root3\OSD" -Directory -Filter "*.aside-*" | Where-Object { Test-Path (Join-Path $_.FullName 'leftover.txt') }).Count -eq 1
}
#endregion

#region ServiceNow's signatures
Check 'Signing: a request signed with ServiceNow''s key reads back intact' {
    $r = New-Request -Version '9.9.9'
    (Read-NimbusSignedJson (New-Envelope $r) $snKey.Cert).id -eq $r.id
}
Check 'Signing: a changed payload, another key''s signature, or no signature is refused' {
    $r = New-Request -Version '9.9.9'
    $e = New-Envelope $r | ConvertFrom-Json
    $other = New-Request -Version '9.9.8'
    $e2 = @{ payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($other | ConvertTo-Json -Compress))); signature = $e.signature } | ConvertTo-Json -Compress
    (Throws { Read-NimbusSignedJson $e2 $snKey.Cert } '*does not match*') -and (Throws { Read-NimbusSignedJson (New-Envelope $r $evilKey) $snKey.Cert } '*does not match*') -and
        (Throws { Read-NimbusSignedJson ($r | ConvertTo-Json -Compress) $snKey.Cert } '*not signed*')
}
Check 'Signing: a certificate file holding a private key, or a different certificate than Setup trusted, is refused' {
    $pfx = Join-Path $run 'with-key.pfx'
    [IO.File]::WriteAllBytes($pfx, $snKey.Cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx))
    (Throws { Get-NimbusSigningCert $pfx } '*holds a private key*') -and (Throws { Get-NimbusSigningCert $signingCer 'ABCDEF' } '*certificate changed*') -and
        (Get-NimbusSigningCert $signingCer $snKey.Cert.Thumbprint).Thumbprint -eq $snKey.Cert.Thumbprint
}
#endregion

#region SAS links and the Azure sign-ins
$cfg = New-TestConfig
Initialize-NimbusServerTrust $cfg
function Set-SasParam([string] $Url, [string] $Name, [string] $Value) { [regex]::Replace($Url, "([?&]$Name=)[^&]*", { param($m) $m.Groups[1].Value + [Uri]::EscapeDataString($Value) }) }
Check 'SAS: the Azurite link reads as a container link with read, write and list, and when it expires' {
    $i = Get-NimbusSasInfo $sasReq
    $i.Kind -eq 'c' -and $i.Permissions -match 'r' -and $i.Permissions -match 'w' -and $i.Permissions -match 'l' -and $i.Container -eq "srv-req-$t" -and
        [math]::Abs(($i.Expires - [datetime]::UtcNow.AddMinutes($days30)).TotalMinutes) -lt 10 -and (Test-NimbusSasUrl $sasReq -Need 'rwl').State -eq 'ok'
}
Check 'SAS: a link without read permission is refused before any upload, saying why' {
    $noRead = Set-SasParam $sasMedia 'sp' 'acwl'
    (Test-NimbusSasUrl $noRead).Text -like '*no read permission (r)*' -and
        (Throws { Test-NimbusAzureConnection $cfg @{ mediaSas = $noRead; requestsSas = $sasReq } } '*no read permission*')
}
Check 'SAS: a media link without write, or a requests link without list, is refused' {
    (Test-NimbusSasUrl (Set-SasParam $sasMedia 'sp' 'rl')).Text -like '*no write permission (w)*' -and
        (Test-NimbusSasUrl (Set-SasParam $sasReq 'sp' 'rw') -Label 'requests' -Need 'rwl').Text -like '*requests*no list permission (l)*'
}
Check 'SAS: an expired link is refused; one that expires within two weeks warns with the days left' {
    $old = Test-NimbusSasUrl (Set-SasParam $sasMedia 'se' '2026-09-01T00:00:00Z')
    $soon = Test-NimbusSasUrl (Set-SasParam $sasMedia 'se' ([datetime]::UtcNow.AddDays(5).AddHours(2).ToString('yyyy-MM-ddTHH:mm:ssZ')))
    $old.State -eq 'fail' -and $old.Text -like '*expired on 2026-09-01*' -and $soon.State -eq 'warn' -and $soon.DaysLeft -eq 5 -and $soon.Text -like '*expires in 5 days*'
}
Check 'Azure Boot site: each signing''s prod ISO goes to one fixed name, so a link in a device''s firmware never changes; a dev or test boot image gets boot/<environment>/ unless it is to take them (-Main: before Prod owns the site, or Nick''s rollback), and each folder has its owner record (2026-12-05)' {
    $p = @(Get-NimbusBootSitePlan -Version '1.5.0' -Environment 'prod' -Signings @('2023', '2011'))
    $q = @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'prod' -Signings @('2023'))
    $d = @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'dev' -Signings @('2023', '2011'))
    $u = @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'test' -Signings @('2023'))
    $p.Count -eq 2 -and $p[0].source -eq 'boot/1.5.0/prod-2023/Nimbus-Boot-1.5.0-prod-2023.iso' -and $p[0].target -eq 'boot/2023/nimbus-boot.iso' -and
        $p[1].target -eq 'boot/2011/nimbus-boot.iso' -and $q[0].target -eq $p[0].target -and
        $p[0].folder -eq 'boot/2023' -and $p[1].folder -eq 'boot/2011' -and $p[0].manifest -eq 'boot/1.5.0/prod-2023/Nimbus-Boot-1.5.0-prod-2023.json' -and
        $d[0].target -eq 'boot/dev/2023/nimbus-boot.iso' -and $d[1].target -eq 'boot/dev/2011/nimbus-boot.iso' -and $d[0].folder -eq 'boot/dev/2023' -and
        $d[0].source -eq 'boot/1.6.0/dev-2023/Nimbus-Boot-1.6.0-dev-2023.iso' -and $u[0].folder -eq 'boot/test/2023' -and
        $p[0].owner -eq 'boot/2023/nimbus-boot.json' -and $d[0].owner -eq 'boot/dev/2023/nimbus-boot.json' -and
        @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'dev' -Signings @('2023') -Main)[0].target -eq 'boot/2023/nimbus-boot.iso' -and
        (Throws { Get-NimbusBootSitePlan -Version '1.6.0' -Environment '../x' -Signings @('2023') } '*not a name the Azure Boot site can use*') -and
        @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'PROD' -Signings @('2023'))[0].target -eq 'boot/2023/nimbus-boot.iso' -and
        @(Get-NimbusBootSitePlan -Version '1.6.0' -Environment 'Dev' -Signings @('2023'))[0].folder -eq 'boot/dev/2023' -and
        (Throws { Get-NimbusBootSitePlan -Version '1.6.0' -Environment '' -Signings @('2023') } '*not a name*')
}
Check 'Azure Boot site: wimboot is pinned (a changed or missing file is refused) and ships in the server kit with the loader' {
    $tmp = Join-Path $run 'wimboot-pin'; New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    $b = [IO.File]::ReadAllBytes((Join-Path $repo 'engine\ipxe\wimboot')); $b[300] = $b[300] -bxor 1; [IO.File]::WriteAllBytes((Join-Path $tmp 'wimboot'), $b)
    $kit = [IO.File]::ReadAllText((Join-Path $repo 'server\Build-NimbusServer.ps1'))
    (Get-NimbusWimboot) -eq (Join-Path $repo 'engine\ipxe\wimboot') -and (Throws { Get-NimbusWimboot (Join-Path $tmp 'wimboot') } '*does not match its pinned SHA-256*') -and
        (Throws { Get-NimbusWimboot (Join-Path $tmp 'none') } '*wimboot is missing*') -and $kit -match "'engine\\ipxe\\\*' = 'engine\\ipxe'"
}
Check 'Azure Boot site: publishing puts wimboot, the ISO''s BCD, boot.sdi and boot.wim and each signing''s own boot manager (2011: the ISO''s; 2023: from its boot.wim) next to the ISO; a wrong signer or an ISO that differs from its manifest publishes nothing' {
    $oscdimg = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe'
    if (-not (Test-Path $oscdimg)) { throw 'oscdimg.exe (Windows ADK Deployment Tools) is needed to make the test ISO' }
    # Real fixtures, nothing stubbed but Azurite's copy: Microsoft's own boot managers from this machine, and small WIMs captured here
    # that hold Windows\Boot\EFI_EX\bootmgfw_EX.efi (the 2023 one; in the "wrong" WIM the 2011 one under that name).
    $bm = Get-NimbusBootManagers
    if (-not $bm.'2023' -or -not $bm.'2011') { throw 'This machine has no 2023 or no 2011 boot manager to test with' }
    $mgrHash = @{ '2023' = (Get-FileHash $bm.'2023').Hash.ToLower(); '2011' = (Get-FileHash $bm.'2011').Hash.ToLower() }
    $sasWeb = (& node $storage $ToolsDir "srv-web-$t" 'racwl' $days30)
    $dir = Join-Path $run 'site'; $ws = Join-Path $dir 'ws'
    New-Item -ItemType Directory -Force -Path $ws | Out-Null
    $newWim = { param([string] $Name, [string] $Manager)
        $tree = Join-Path $dir "wim-$Name"; New-Item -ItemType Directory -Force -Path (Join-Path $tree 'Windows\Boot\EFI_EX') | Out-Null
        Copy-Item $Manager (Join-Path $tree 'Windows\Boot\EFI_EX\bootmgfw_EX.efi')
        $w = Join-Path $dir "$Name.wim"; New-WindowsImage -ImagePath $w -CapturePath $tree -Name $Name | Out-Null; $w }
    $goodWim = & $newWim 'good' $bm.'2023'; $wrongWim = & $newWim 'wrong' $bm.'2011'
    $wimHash = (Get-FileHash $goodWim).Hash.ToLower()
    $make = { param([string] $Version, [string] $Mark, [string] $Sha, [string] $Wim = $goodWim, [string] $EnvName = 'prod')
        # Both signings' ISOs, uploaded with their manifests as a build would. As in a real 2023 ISO, the file system's bootx64.efi is the
        # 2011 boot manager in both, so a publish that took it for 2023 is caught.
        foreach ($sg in '2023', '2011') {
            $src = Join-Path $dir "src-$Version-$sg"
            foreach ($f in 'EFI\Boot', 'EFI\Microsoft\Boot', 'boot', 'sources') { New-Item -ItemType Directory -Force -Path (Join-Path $src $f) | Out-Null }
            Copy-Item $bm.'2011' (Join-Path $src 'EFI\Boot\bootx64.efi'); Copy-Item $Wim (Join-Path $src 'sources\boot.wim')
            [IO.File]::WriteAllText((Join-Path $src 'EFI\Microsoft\Boot\BCD'), "$Mark $sg BCD"); [IO.File]::WriteAllText((Join-Path $src 'boot\boot.sdi'), "$Mark $sg boot.sdi")
            $name = "Nimbus-Boot-$Version-$EnvName-$sg"; $iso = Join-Path $dir "$name.iso"
            $o = Start-Process -FilePath $oscdimg -ArgumentList '-u2', '-udfver102', "`"$src`"", "`"$iso`"" -Wait -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $dir 'oscdimg.out') -RedirectStandardError (Join-Path $dir 'oscdimg.err')
            if ($o.ExitCode -ne 0) { throw "oscdimg failed ($($o.ExitCode))" }
            Send-NimbusBlob -ContainerSasUrl $sasMedia -BlobPath "boot/$Version/$EnvName-$sg/$name.iso" -File $iso | Out-Null
            $isoHash = if ($Sha) { $Sha } else { (Get-FileHash $iso).Hash.ToLower() }
            Send-Text $sasMedia "boot/$Version/$EnvName-$sg/$name.json" (@{ version = $Version; iso = @{ sha256 = $isoHash } } | ConvertTo-Json)
        } }
    $cfg = New-TestConfig; $cfg.boot.signings = @('2023', '2011')
    $c = [pscustomobject]@{ Config = $cfg; Secrets = @{ mediaSas = $sasMedia; requestsSas = $sasReq; webSas = $sasWeb }; Workspace = $ws }
    $siteHash = { param([string] $Path) $f = Join-Path $dir 'site.dl'; Invoke-WebRequest -Uri (Get-NimbusBlobUrl -ContainerSasUrl $sasWeb -BlobPath $Path) -OutFile $f -UseBasicParsing; (Get-FileHash $f).Hash.ToLower() }
    $siteIs = { param([string] $Mark, [string] $Root = 'boot')
        # Every signing's folder: the marked BCD and boot.sdi, the WIM, the pinned wimboot, the ISO, and that signing's boot manager.
        @('2023', '2011' | Where-Object {
            (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath "$Root/$_/BCD") -ne "$Mark $_ BCD" -or (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath "$Root/$_/boot.sdi") -ne "$Mark $_ boot.sdi" -or
            (& $siteHash "$Root/$_/boot.wim") -ne $wimHash -or (& $siteHash "$Root/$_/wimboot") -ne '5f067ccdc4d084d5bf77b6c853bd0f8402dfc2b4cd1b103d358993ae97fae8e3' -or
            (& $siteHash "$Root/$_/bootx64.efi") -ne $mgrHash[$_] -or -not (Test-NimbusBlobExists -ContainerSasUrl $sasWeb -BlobPath "$Root/$_/nimbus-boot.iso") }).Count -eq 0 }
    $ask = { param([string] $Version, [string] $EnvName = 'prod') Publish-NimbusBootSite $c ([pscustomobject]@{ version = $Version; environment = $EnvName }) }
    # Azurite refuses a copy from a signed source (500, see Test-NimbusPublish.ps1), so here the copy's source goes unsigned; all else is real.
    $realCopy = Get-Command Copy-NimbusBlobInAzure
    & (Get-Module NimbusServer) { param($real) $script:LabRealCopy = $real
        function script:Copy-NimbusBlobInAzure { param([string] $SourceUrl, [string] $TargetUrl, [string] $ContentType) & $script:LabRealCopy -SourceUrl $SourceUrl.Split('?')[0] -TargetUrl $TargetUrl -ContentType $ContentType } } $realCopy
    try {
        # 9.9.0, dev, before Prod owns the site (the Prod move is a hot swap, 2026-12-05): the files devices boot, as before 0.1.163.
        & $make '9.9.0' 'zero' '' $goodWim 'dev'
        $r0 = & $ask '9.9.0' 'dev'
        $before = (& $siteIs 'zero') -and $r0.main -and $r0.files[0].blob -eq 'boot/2023/nimbus-boot.iso' -and
            (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath 'boot/2023/nimbus-boot.json' | ConvertFrom-Json).environment -eq 'dev'
        # 9.9.1: this server holds no copy, so the ISOs come from the boot media container.
        & $make '9.9.1' 'one'
        $r1 = & $ask '9.9.1'
        $first = (& $siteIs 'one') -and $mgrHash.'2023' -ne $mgrHash.'2011' -and $r1.files.Count -eq 2 -and $r1.files[0].blob -eq 'boot/2023/nimbus-boot.iso' -and $r1.text -like '*wimboot*'
        # 9.9.2: the copies in Builds are used.
        & $make '9.9.2' 'two'
        New-Item -ItemType Directory -Force -Path (Join-Path $ws 'Builds\9.9.2') | Out-Null; Copy-Item (Join-Path $dir 'Nimbus-Boot-9.9.2-prod-*.iso') (Join-Path $ws 'Builds\9.9.2')
        $null = & $ask '9.9.2'
        $second = & $siteIs 'two'
        # Refused, the site still 9.9.2: a manifest naming another hash, a version never uploaded, and a 2023 image whose boot.wim holds
        # a boot manager the 2023 firmware would refuse.
        & $make '9.9.3' 'three' ('ab' * 32)
        & $make '9.9.5' 'five' '' $wrongWim
        $bad = (Throws { & $ask '9.9.3' } '*does not match its manifest*') -and (Throws { & $ask '9.9.4' } '*is not in the boot media container*') -and
            (Throws { & $ask '9.9.5' } '*Secure Boot 2023*is not signed by Windows UEFI CA 2023 (signed by: Microsoft Windows Production PCA 2011)*')
        $wimBefore = $wimHash; $wimHash = (Get-FileHash $wrongWim).Hash.ToLower(); $notFive = -not (& $siteIs 'five'); $wimHash = $wimBefore
        $bad = $bad -and $notFive -and (& $siteIs 'two')
        # Prod owns the site now: a dev boot image made Current goes to its own folder, boot/dev/, and the prod files stay.
        $owner = (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath 'boot/2011/nimbus-boot.json' | ConvertFrom-Json)
        & $make '9.9.6' 'six' '' $goodWim 'dev'
        $r6 = & $ask '9.9.6' 'dev'
        $dev = $owner.environment -eq 'prod' -and $owner.version -eq '9.9.2' -and (& $siteIs 'six' 'boot/dev') -and (& $siteIs 'two') -and
            $r6.files[0].blob -eq 'boot/dev/2023/nimbus-boot.iso' -and -not $r6.main -and $r6.text -like "*(dev) in its own folder (Prod's boot image 9.9.2 stays*"
        # Nick's rollback at the cutover: Restore-NimbusBootSite puts dev's 9.9.6 back on them and makes dev their owner.
        $cfgDir = Join-Path $run 'restore-cfg'; New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
        $oldDir = $env:NIMBUS_SERVER_CONFIG_DIR; $env:NIMBUS_SERVER_CONFIG_DIR = $cfgDir
        try {
            Save-NimbusServerConfig $cfg; Save-NimbusServerSecrets -Secrets @{ mediaSas = $sasMedia; requestsSas = $sasReq; webSas = $sasWeb }
            $rr = Restore-NimbusBootSite -Version '9.9.6' -Environment 'dev'
        } finally { $env:NIMBUS_SERVER_CONFIG_DIR = $oldDir }
        $restored = $rr.main -and (& $siteIs 'six') -and (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath 'boot/2023/nimbus-boot.json' | ConvertFrom-Json).takeover
        # Dev owns them again (as before the cutover): a dev publish goes there, unless the server is role dev.
        & $make '9.9.7' 'seven' '' $goodWim 'dev'
        $cfg.instance.role = 'dev'
        try { $r7a = & $ask '9.9.7' 'dev' } finally { $cfg.instance.role = '' }
        $roleDev = -not $r7a.main -and (& $siteIs 'seven' 'boot/dev') -and (& $siteIs 'six')
        $r7 = & $ask '9.9.7' 'dev'
        $backToDev = $r7.main -and (& $siteIs 'seven')
        # And the next prod boot image made Current takes them back.
        $r8 = & $ask '9.9.2'
        $prodAgain = $r8.main -and (& $siteIs 'two') -and (Get-NimbusBlobText -ContainerSasUrl $sasWeb -BlobPath 'boot/2023/nimbus-boot.json' | ConvertFrom-Json).environment -eq 'prod'
        if (-not ($before -and $dev -and $restored -and $roleDev -and $backToDev -and $prodAgain)) { throw "before $before dev $dev restored $restored roleDev $roleDev backToDev $backToDev prodAgain $prodAgain" }
    } finally { & (Get-Module NimbusServer) { Remove-Item function:script:Copy-NimbusBlobInAzure } }
    $iso2 = Join-Path $dir 'Nimbus-Boot-9.9.2-prod-2011.iso'
    $missing = (Throws { Export-NimbusIsoFiles -Iso $iso2 -To (Join-Path $dir 'x') -Files @{ 'a' = 'sources\none.wim' } } '*has no sources\none.wim*') -and
        (Throws { Export-NimbusWimFile -Wim $goodWim -File 'Windows\none.efi' -To (Join-Path $dir 'none.efi') -MountDir (Join-Path $dir 'm') } '*has no Windows\none.efi*')
    $first -and $second -and $bad -and $dev -and $missing -and -not @(Get-ChildItem $ws -Directory -Filter 'Site-*').Count -and -not @(Get-DiskImage -ImagePath $iso2).Attached -and
        -not @(Get-WindowsImage -Mounted | Where-Object { $_.Path -like "$run\*" }).Count
}
Check 'SAS: links mixed up (both for one container, or swapped) block boot media uploads, never the requests channel' {
    # nimbus-srv01, 2026-10-09: the boot media link was for nimbus-requests.
    $c = [pscustomobject]@{ azure = [pscustomobject]@{ auth = 'sas'; mediaContainer = 'nimbus-media'; requestsContainer = 'nimbus-requests' } }
    $req = 'https://acct.blob.core.windows.net/nimbus-requests?sv=2021-08-06&sr=c&sp=racwl&se=2030-01-01T00%3A00%3A00Z&sig=x'
    $med = 'https://acct.blob.core.windows.net/nimbus-media?sv=2021-08-06&sr=c&sp=racw&se=2030-01-01T00%3A00%3A00Z&sig=x'
    $both = Get-NimbusSasLinks $c @{ mediaSas = $req; requestsSas = $req }
    $swap = Get-NimbusSasLinks $c @{ mediaSas = $req; requestsSas = $med }
    $good = Get-NimbusSasLinks $c @{ mediaSas = $med; requestsSas = $req }
    $both.problem -like 'Both SAS links are for the container nimbus-requests*' -and $swap.problem -like 'The boot media link is for nimbus-requests*' -and
        -not $good.problem -and $good.media -eq 'nimbus-media' -and $good.requests -eq 'nimbus-requests' -and
        (Throws { Get-NimbusStorageAccess $c @{ mediaSas = $req; requestsSas = $req } 'media' } 'Both SAS links*') -and
        (Get-NimbusStorageAccess $c @{ mediaSas = $req; requestsSas = $req } 'requests').Url -eq $req
}
Check 'SAS: a single-blob link or a plain address is refused' {
    (Test-NimbusSasUrl (Set-SasParam $sasMedia 'sr' 'b')).Text -like '*single blob*' -and (Test-NimbusSasUrl 'https://127.0.0.1:10000/devstoreaccount1/x').Text -like '*no signature*'
}
Check 'Connection test (SAS): test file, this server''s status in the requests container, the expiry named' {
    $r = Test-NimbusAzureConnection $cfg $secrets
    $status = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json" | ConvertFrom-Json
    $r.text -like "*srv-media-$t and this server's status in srv-req-$t. 0 requests waiting.*valid until*" -and $status.setup -and $status.signingThumbprint -eq $snKey.Cert.Thumbprint
}
Check 'Connection test: a waiting request signed with another key is caught before installing' {
    $other = (& node $storage $ToolsDir "srv-req2-$t" 'racwl' 60)
    Send-Text $other 'requests/forged.json' (New-Envelope (New-Request -Version '1.0.0') $evilKey)
    $c2 = New-TestConfig
    Throws { Test-NimbusAzureConnection $c2 @{ mediaSas = $sasMedia; requestsSas = $other } } '*A request is waiting (requests/forged.json), but its signature does not match*'
}
Check 'Connection test (2026-12-05): a requests container another Nimbus Server uses for a different ServiceNow is refused before installing; one it uses for the same ServiceNow is fine' {
    $shared = (& node $storage $ToolsDir "srv-req3-$t" 'racwl' 60)
    Send-Text $shared 'servers/nimbus-srv01-diagnostics.json' (@{ server = 'nimbus-srv01' } | ConvertTo-Json)
    Send-Text $shared 'servers/nimbus-srv01.json' (@{ name = 'nimbus-srv01'; signingThumbprint = $snKey.Cert.Thumbprint } | ConvertTo-Json)
    $c3 = New-TestConfig
    $sameOk = (Test-NimbusAzureConnection $c3 @{ mediaSas = $sasMedia; requestsSas = $shared }).text -like '*0 requests waiting*'
    Send-Text $shared 'servers/nimbus-srv01.json' (@{ name = 'nimbus-srv01'; signingThumbprint = $evilKey.Cert.Thumbprint } | ConvertTo-Json)
    $refused = Throws { Test-NimbusAzureConnection $c3 @{ mediaSas = $sasMedia; requestsSas = $shared } } '*nimbus-srv01 already uses the requests container*trusts a different ServiceNow certificate*its own requests container*'
    $sameOk -and $refused
}
$app = New-TestConfig
$app.azure.auth = 'app'; $app.azure.tenantId = 'lab-tenant'; $app.azure.clientId = 'lab-storage-app'; $app.azure.authorityHost = "$mockBase/lab/entra"
$app.azure.endpoint = 'https://127.0.0.1:10010/devstoreaccount1'
Check 'Azure (app registration): Entra''s token is accepted by storage for both containers' { (Test-NimbusAzureConnection $app $secrets).text -like '*nimbus-media and this server*s status in nimbus-requests*' }
Check 'Azure (app registration): a wrong secret is refused in plain words' {
    Throws { Test-NimbusAzureConnection $app @{ azureClientSecret = 'wrong' } } '*refused the app registration*'
}
$mi = New-TestConfig
$mi.azure.auth = 'managed-identity'; $mi.azure.identityEndpoint = "$mockBase/lab/imds"; $mi.azure.endpoint = 'https://127.0.0.1:10010/devstoreaccount1'
Check 'Azure (managed identity): the identity''s token is accepted by storage' { (Test-NimbusAzureConnection $mi @{}).text -like '*nimbus-requests*' }
Check 'Azure (OAuth storage): a made-up token is refused, so the passes above mean something' {
    Throws { Send-NimbusBlob -ContainerSasUrl 'https://127.0.0.1:10010/devstoreaccount1/nimbus-media' -BearerToken 'eyJhbGciOiJub25lIn0.e30.x' -BlobPath 'x.txt' -Bytes ([byte[]](1)) } '*Blob PUT failed*'
}
#endregion

#region The worker loop (stand-in builds), ServiceNow played by this script
$fake = Join-Path $run 'fake-build.ps1'
Set-Content $fake -Encoding UTF8 -Value @'
param([string] $Version, [string] $ConfigFile, [string] $OutDir, [string] $BootSigning = '2023', [string] $TrustCertFile,
      [string] $WinPEDriversFile, [string] $DriverCacheDir, [switch] $TemplateOnly, [switch] $RebuildTemplate)
if ($env:NIMBUS_FAKE_BUILD_FAIL) { throw 'Fake build failure: oscdimg ended with code 5' }
$cfg = [IO.File]::ReadAllText($ConfigFile) | ConvertFrom-Json
if (-not $cfg.apiBases -or ($cfg.trustCert -and -not (Test-Path $TrustCertFile))) { throw 'Fake build: bad boot settings' }
$name = "Nimbus-Boot-$Version-$($cfg.environment)-$BootSigning"
# Different bytes for every version and signing, so an overwrite in Azure would show.
$rand = New-Object Random ([int]$BootSigning + [int]($Version -replace '\D', ''))
$m = [ordered]@{ name = $name; version = $Version; environment = $cfg.environment; bootSigning = $BootSigning; built = (Get-Date).ToUniversalTime().ToString('o')
    commit = 'test'; dirty = $false; winpeBuild = '10.0.26100.1'; adk = 'x'; winpeAddon = 'y'; osdModule = '26.2.27.1' }
foreach ($x in @(@('iso', (3MB + 11)), @('wim', (1MB + 77)))) {
    $b = New-Object byte[] $x[1]; $rand.NextBytes($b); $f = Join-Path $OutDir "$name.$($x[0])"; [IO.File]::WriteAllBytes($f, $b)
    $m[$x[0]] = [ordered]@{ file = "$name.$($x[0])"; sizeBytes = $x[1]; sha256 = (Get-FileHash $f).Hash.ToLower() }
}
$m | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $OutDir "$name.json") -Encoding UTF8
[pscustomobject]$m
'@
Save-NimbusServerConfig (New-TestConfig)
Save-NimbusServerSecrets -Secrets $secrets
$ctx = New-NimbusServerContext
$ctx.BuildScript = $fake
$first = New-Request -Version '0.6.1'

Check 'Worker: a signed build request is built, uploaded and answered done, with the boot image for ServiceNow' {
    Send-Request $first
    Invoke-NimbusServerCycle $ctx
    $r = Get-Result $first.id
    $iso = @($r.result.bootImage.media) | Where-Object bootSigning -eq '2023'
    $man = [IO.File]::ReadAllText((Join-Path $ctx.Workspace 'Builds\0.6.1\Nimbus-Boot-0.6.1-lab-2023.json')) | ConvertFrom-Json
    $r.state -eq 'done' -and $r.server -eq $env:COMPUTERNAME -and (@($r.result.bootImage.media.bootSigning) -join ',') -eq '2023,2011' -and
        $iso.iso.sha256 -eq $man.iso.sha256 -and (Save-LabBlob $iso.iso.blob) -eq $man.iso.sha256 -and @($ctx.State.requests)[0].state -eq 'done'
}
Check 'Worker: without the 2023 boot files the 2011 stick is still built, and the result says which stick is missing and why' {
    # The stand-in build under the real build's file name, so the boot file check applies to it.
    $named = New-Item -ItemType Directory -Force -Path "$run\named"
    Copy-Item $fake "$named\Build-NimbusBootImage.ps1" -Force
    $ctx.BuildScript = "$named\Build-NimbusBootImage.ps1"
    Set-LabBootManagers { [pscustomobject]@{ '2023' = $null; '2011' = 'C:\Windows\Boot\EFI\bootmgfw.efi' } }
    try {
        $q = New-Request -Version '0.6.4'
        Send-Request $q
        Invoke-NimbusServerCycle $ctx
        $r = Get-Result $q.id
        $r.state -eq 'done' -and (@($r.result.bootImage.media.bootSigning) -join ',') -eq '2011' -and @($r.result.bootImage.skipped)[0].bootSigning -eq '2023' -and
            @($r.result.bootImage.skipped)[0].reason -like '*cannot make the 2023 Secure Boot stick*' -and $r.message -like '*with the 2011 stick only*'
    } finally { Set-LabBootManagers $realBootManagers; $ctx.BuildScript = $fake }
}
Check 'Build lane (0.1.156, "Builds never delay imaging"): with the lane on, a boot image build runs beside the request loop: the turn returns at once, a request sent after it is answered while the build still runs, the heartbeat names the build as current, and the build is answered done and joins the console list when it ends; lane.json left by a stop mid-build is answered interrupted at the next start; the update check and update-server wait for the lane' {
    # The stand-in build, 12 s slower per Secure Boot signing.
    $slow = Join-Path $run 'slowbuild\Build-Slow.ps1'
    New-Item -ItemType Directory -Force -Path (Split-Path $slow) | Out-Null
    [IO.File]::WriteAllText($slow, "param(`$Version, `$ConfigFile, `$OutDir, `$BootSigning, `$DriverCacheDir, `$WinPEDriversFile, `$TrustCertFile)`r`nStart-Sleep -Seconds 12`r`n& '$fake' @PSBoundParameters`r`n")
    $lc = New-NimbusServerContext; $lc.BuildScript = $slow; $lc.LaneOn = $true
    $b = New-Request -Version '0.6.77'; Send-Request $b
    $t0 = Get-Date
    Invoke-NimbusServerCycle $lc
    $fast = ((Get-Date) - $t0).TotalSeconds -lt 12
    $running = (Test-NimbusLaneBusy $lc) -and (Get-Result $b.id).state -eq 'running' -and (Test-Path (Join-Path $lc.Workspace 'lane.json'))
    # A live job's request meanwhile: answered in this turn, while the build still runs.
    $q = New-Request -Kind 'diagnostics'; Send-Request $q
    Invoke-NimbusServerCycle $lc
    $quick = (Get-Result $q.id).state -eq 'done' -and (Test-NimbusLaneBusy $lc)
    $hb = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json" | ConvertFrom-Json
    $named = $hb.current.id -eq $b.id -and $hb.lane.id -eq $b.id
    $until = (Get-Date).AddSeconds(180); while ((Test-NimbusLaneBusy $lc) -and (Get-Date) -lt $until) { Start-Sleep -Seconds 2 }
    Invoke-NimbusServerCycle $lc
    $r = Get-Result $b.id
    $done = $r.state -eq 'done' -and @($r.result.bootImage.media).Count -ge 1 -and -not $lc.Lane -and -not (Test-Path (Join-Path $lc.Workspace 'lane.json')) -and
        @(@($lc.State.requests) | ForEach-Object { $_.id }) -contains $b.id -and @(@($lc.State.requests) | Where-Object { $_.id -eq $b.id })[0].state -eq 'done'
    # A stop mid-build leaves lane.json: the next start answers that build as interrupted.
    $stub = [ordered]@{ id = [guid]::NewGuid().ToString('N'); number = 'NBR-lane'; kind = 'build-boot-media'; title = 'Build boot media'; requestedBy = 'Sam Ortiz' }
    [IO.File]::WriteAllText((Join-Path $lc.Workspace 'lane.json'), ($stub | ConvertTo-Json))
    $next = New-NimbusServerContext
    $picked = $next.Interrupted.id -eq $stub.id -and -not (Test-Path (Join-Path $lc.Workspace 'lane.json'))
    Invoke-NimbusServerCycle $next
    $ir = Get-Result $stub.id
    $interrupted = $ir.state -eq 'failed' -and $ir.message -like 'Interrupted*'
    $src = [IO.File]::ReadAllText((Join-Path $repo 'server\NimbusServer.psm1'))
    $waits = $src -match "if \(\[string\]\`$r\.kind -eq 'update-server' -and \(Test-NimbusLaneBusy \`$Ctx\)\) \{ continue \}" -and $src -match '-not \(Test-NimbusLaneBusy \$Ctx\) -and \(-not \$Ctx\.LastUpdateCheck' -and
        $src -match '\$ctx\.LaneOn = \$true'
    if (-not ($fast -and $running -and $quick -and $named -and $done -and $picked -and $interrupted -and $waits)) { throw "fast $fast running $running quick $quick named $named done $done picked $picked interrupted $interrupted waits $waits" }
    $true
}
Check 'Worker: its status file tells ServiceNow about this server' {
    $s = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json" | ConvertFrom-Json
    $s.version -eq (& (Get-Module NimbusServer) { $script:ServerVersion }) -and $s.adk -and ([datetime]$s.lastSeen) -gt (Get-Date).AddMinutes(-2) -and -not $s.setup -and
        ([datetime]$s.sasExpires).ToUniversalTime() -eq (Get-NimbusSasInfo $sasMedia).Expires
}
Check 'Worker: a forged request (another key) is never run, and ServiceNow is told why' {
    $q = New-Request -Version '0.6.9'
    Send-Request $q $evilKey
    Invoke-NimbusServerCycle $ctx
    $r = Get-Result $q.id
    $r.state -eq 'failed' -and $r.message -like '*signature does not match*' -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.9'))
}
Check 'Worker (2026-12-05, a dev server beside Prod): a request another ServiceNow signed is left alone, not answered failed (that would cancel it for the server it is for), while a server in this container trusts that ServiceNow; its own requests still run; with no such server it is refused as before' {
    $nb = 'servers/nimbus-srv02.json'
    Send-Text $sasReq $nb (@{ name = 'nimbus-srv02'; signingThumbprint = $evilKey.Cert.Thumbprint } | ConvertTo-Json)
    try {
        $q = New-Request -Version '0.6.91'; Send-Request $q $evilKey
        $ok = New-Request -Kind 'diagnostics'; Send-Request $ok
        Invoke-NimbusServerCycle $ctx
        $left = -not (Get-Result $q.id) -and $ctx.Ignored.Contains($q.id) -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.91'))
        $ours = (Get-Result $ok.id).state -eq 'done'
        $logged = @(& (Get-Module NimbusServer) { @($script:Activity) } | Where-Object { $_ -like "*Left requests/$($q.id).json alone*nimbus-srv02*its own requests container*" }).Count -eq 1
        # New links for this server meanwhile (set-links): the neighbour and its waiting request do not block them; Setup refuses.
        $links = (Test-NimbusAzureConnection (New-TestConfig) $secrets -Running).text -like '*srv-req-*'
        $setup = Throws { Test-NimbusAzureConnection (New-TestConfig) $secrets } '*nimbus-srv02 already uses the requests container*'
    } finally {
        # nimbus-srv02 answers its request, as it would, and then trusts this server's ServiceNow.
        Send-Text $sasReq "results/$($q.id).json" (@{ id = $q.id; state = 'done'; server = 'nimbus-srv02' } | ConvertTo-Json)
        Send-Text $sasReq $nb (@{ name = 'nimbus-srv02'; signingThumbprint = $snKey.Cert.Thumbprint } | ConvertTo-Json)
    }
    # The same server trusting this server's ServiceNow (two servers for one instance): a forged request is refused as before.
    $f = New-Request -Version '0.6.92'; Send-Request $f $evilKey
    Invoke-NimbusServerCycle $ctx
    $refused = (Get-Result $f.id).message -like '*signature does not match*'
    if (-not ($left -and $ours -and $logged -and $links -and $setup -and $refused)) { throw "left $left ours $ours logged $logged links $links setup $setup refused $refused" }
    $true
}
Check 'Role and instance (2026-12-05, "i dont ever want ipxe to point to dev"): Set-NimbusServerRole sets the role, the instance and the update channel; a dev server builds and publishes no prod boot image and a Prod one nothing else, whatever ServiceNow asks; a pinned server runs requests from its own ServiceNow instance only; the status file names the role' {
    $saved = Read-NimbusServerConfig
    try {
        $p = Set-NimbusServerRole -Role prod -ServiceNow ' AcmeProd ' -NoRestart
        $c1 = Read-NimbusServerConfig
        $null = Set-NimbusServerRole -Role dev -NoRestart
        $c2 = Read-NimbusServerConfig
        $set = $c1.instance.role -eq 'prod' -and $c1.instance.serviceNow -eq 'acmeprod' -and $c1.update.tagPrefix -eq 'prod-server-v' -and $p.updates -eq 'prod-server-v<version>' -and
            $c2.instance.role -eq 'dev' -and $c2.instance.serviceNow -eq '' -and $c2.update.tagPrefix -eq 'server-v' -and
            (Throws { Set-NimbusServerRole -Role prod -ServiceNow 'acme.service-now.com' -NoRestart } '*not a ServiceNow instance name*')
    } finally { Save-NimbusServerConfig $saved }
    $role0 = $ctx.Config.instance.role; $pin0 = $ctx.Config.instance.serviceNow
    $prodBoot = $labBoot | ConvertTo-Json -Depth 6 | ConvertFrom-Json; $prodBoot.environment = 'prod'
    $ask = { param([string] $Kind, $Params) $q = New-Request $Kind -Extra @{ params = $Params }; Send-Request $q; Invoke-NimbusServerCycle $ctx; Get-Result $q.id }
    try {
        $ctx.Config.instance.role = 'dev'
        $devBuild = & $ask 'build-boot-media' ([ordered]@{ version = '0.6.31'; boot = $prodBoot })
        $devSite = & $ask 'publish-boot-site' ([ordered]@{ version = '0.6.1'; environment = 'prod' })
        $devOwn = & $ask 'publish-boot-site' ([ordered]@{ version = '0.6.1'; environment = 'dev' })
        $dev = $devBuild.state -eq 'failed' -and $devBuild.message -like '*dev Nimbus Server: it never builds a prod boot image*' -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.31')) -and
            $devSite.message -like '*dev Nimbus Server: it never publishes a prod boot image*' -and $devOwn.message -notlike '*Nimbus Server: it*'
        $ctx.Config.instance.role = 'prod'
        $prodBuild = & $ask 'build-boot-media' ([ordered]@{ version = '0.6.32'; boot = $labBoot })
        $prodSite = & $ask 'publish-boot-site' ([ordered]@{ version = '0.6.1'; environment = 'dev' })
        $hb = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json" | ConvertFrom-Json
        $prod = $prodBuild.message -like "*Prod Nimbus Server: it builds prod boot images only, and this request is for 'lab'*" -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.32')) -and
            $prodSite.message -like "*Prod Nimbus Server: it publishes prod boot images only*" -and $hb.role -eq 'prod'
        $ctx.Config.instance.role = ''; $ctx.Config.instance.serviceNow = 'acmeprod'
        $q1 = New-Request 'diagnostics' -Extra @{ instance = 'acmedev' }; $q2 = New-Request 'diagnostics'; $q3 = New-Request 'diagnostics' -Extra @{ instance = 'AcmeProd' }
        Send-Request $q1; Send-Request $q2; Send-Request $q3; Invoke-NimbusServerCycle $ctx
        $r1 = Get-Result $q1.id; $r2 = Get-Result $q2.id; $r3 = Get-Result $q3.id
        $pin = $r1.state -eq 'failed' -and $r1.message -like '*came from the ServiceNow instance acmedev, and this server runs requests from acmeprod only*' -and
            $r2.state -eq 'failed' -and $r2.message -like '*does not name its instance*' -and $r3.state -eq 'done'
    } finally { $ctx.Config.instance.role = $role0; $ctx.Config.instance.serviceNow = $pin0 }
    if (-not ($set -and $dev -and $prod -and $pin)) { throw "set $set dev $dev prod $prod pin $pin" }
    $true
}
Check 'Worker: a signed request copied under a new name is not run again' {
    $copy = [guid]::NewGuid().ToString('N')
    Send-Request $first -Name $copy
    $before = (Get-Item (Join-Path $ctx.Workspace 'Builds\0.6.1')).LastWriteTime
    Invoke-NimbusServerCycle $ctx
    $r = Get-Result $copy
    $r.state -eq 'failed' -and $r.message -like "*holds request $($first.id)*" -and (Get-Item (Join-Path $ctx.Workspace 'Builds\0.6.1')).LastWriteTime -eq $before
}
Check 'Worker: an expired request is not run; one for another server is left alone' {
    $old = New-Request -Version '0.6.7' -Extra @{ expiresAt = [datetime]::UtcNow.AddHours(-1).ToString('o') }
    $theirs = New-Request -Version '0.6.8' -Extra @{ server = 'nimbus-srv99' }
    Send-Request $old; Send-Request $theirs
    Invoke-NimbusServerCycle $ctx
    (Get-Result $old.id).message -like '*expired*' -and -not (Get-Result $theirs.id) -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.8'))
}
Check 'Worker: a request it does not know fails, saying why' {
    $q = New-Request 'make-coffee'
    Send-Request $q
    Invoke-NimbusServerCycle $ctx
    (Get-Result $q.id).message -like '*does not know requests*'
}
# New SAS links sent by ServiceNow, encrypted to this server's link key (set-links, 2026-10-09).
$linkInfo = Get-NimbusLinkKeyInfo
function Protect-Link([string] $Text, [string] $Padding = 'oaep-sha256') {
    $c = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList (, [Convert]::FromBase64String($linkInfo.cert))
    $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($c)
    $pad = $(if ($Padding -eq 'oaep-sha1') { [Security.Cryptography.RSAEncryptionPadding]::OaepSHA1 } else { [Security.Cryptography.RSAEncryptionPadding]::OaepSHA256 })
    [Convert]::ToBase64String($rsa.Encrypt([Text.Encoding]::UTF8.GetBytes($Text), $pad))
}
Check 'Links from ServiceNow: a new link encrypted to this server''s key is tested, stored and used; the heartbeat carries the key' {
    $fresh = (& node $storage $ToolsDir "srv-media-$t" 'racwl' 20000)
    $q = New-Request 'set-links' -Extra @{ params = [ordered]@{ keyThumbprint = $linkInfo.thumbprint; padding = 'oaep-sha1'; media = (Protect-Link $fresh 'oaep-sha1') } }
    Send-Request $q
    Invoke-NimbusServerCycle $ctx
    $r = Get-Result $q.id
    $hb = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json" | ConvertFrom-Json
    $raw = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "results/$($q.id).json"
    $r.state -eq 'done' -and $r.message -like "New links in use: boot media srv-media-$t, requests srv-req-$t.*" -and (Read-NimbusServerSecrets).mediaSas -eq $fresh -and
        $ctx.Secrets.mediaSas -eq $fresh -and $hb.linkKey.thumbprint -eq $linkInfo.thumbprint -and $hb.links.media -eq "srv-media-$t" -and -not $raw.Contains(([Uri]$fresh).Query)
}
Check 'Links from ServiceNow: a mixed-up link, or links for another key, are refused and the old links stay' {
    $before = (Read-NimbusServerSecrets).mediaSas
    $mixed = New-Request 'set-links' -Extra @{ params = [ordered]@{ keyThumbprint = $linkInfo.thumbprint; media = (Protect-Link $sasReq) } }
    $other = New-Request 'set-links' -Extra @{ params = [ordered]@{ keyThumbprint = ('AB' * 20); media = (Protect-Link $sasMedia) } }
    Send-Request $mixed; Invoke-NimbusServerCycle $ctx
    Send-Request $other; Invoke-NimbusServerCycle $ctx
    (Get-Result $mixed.id).message -like 'The new links were not used, the old ones stay: Both SAS links are for the container srv-req-*' -and
        (Get-Result $other.id).message -like '*encrypted for another key*Nothing changed.' -and (Read-NimbusServerSecrets).mediaSas -eq $before -and $ctx.Secrets.mediaSas -eq $before
}
# Domain join files: a stand-in djoin.exe (this machine is not in a domain) that records its arguments and writes a
# UTF-16 join file like the real one, or fails when NIMBUS_FAKE_DJOIN_FAIL is set.
$fakeDjoin = Join-Path $run 'djoin-fake.exe'
Add-Type -OutputType ConsoleApplication -OutputAssembly $fakeDjoin -TypeDefinition @'
using System; using System.IO; using System.Text;
public static class FakeDjoin {
    public static int Main() {
        string[] a = Environment.GetCommandLineArgs();
        File.WriteAllText(Environment.GetEnvironmentVariable("NIMBUS_FAKE_DJOIN_ARGS"), string.Join("|", a, 1, a.Length - 1));
        if (Environment.GetEnvironmentVariable("NIMBUS_FAKE_DJOIN_FAIL") == "1") { Console.WriteLine("Failed to provision [LAB-X] in the domain [lab.test]: 0x8007052e"); return 1; }
        if (Environment.GetEnvironmentVariable("NIMBUS_FAKE_DJOIN_FAIL") == "2224") { Console.WriteLine("Failed to provision [LAB-X] in the domain [lab.test]: 0x8b0"); Console.WriteLine("The account already exists."); return 2224; }
        for (int i = 0; i < a.Length - 1; i++) if (a[i] == "/savefile") File.WriteAllText(a[i + 1], "QUJDREVGR0g=\r\n", Encoding.Unicode);
        return 0;
    }
}
'@
Check 'Domain join: djoin runs with the domain, name and OU; the join file comes back for ServiceNow, off the disk and out of the log' {
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin; $env:NIMBUS_FAKE_DJOIN_ARGS = Join-Path $run 'djoin-args.txt'
    try {
        $q = New-Request 'domain-join' -Extra @{ params = [ordered]@{ jobId = 'j1'; computerName = 'LAB-LIMTEST0001'; domain = 'lab.test'; ou = 'OU=Imaging Test,OU=Computers,DC=lab,DC=test' } }
        Send-Request $q; Invoke-NimbusServerCycle $ctx
        $r = Get-Result $q.id
        $argsSeen = [IO.File]::ReadAllText($env:NIMBUS_FAKE_DJOIN_ARGS)
        $logs = (Get-ChildItem (Join-Path $ctx.Workspace 'Logs') -Filter *.log | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join ' '
        $r.state -eq 'done' -and $r.result.join.blob -eq 'QUJDREVGR0g=' -and $r.result.join.computerName -eq 'LAB-LIMTEST0001' -and
            $argsSeen -eq '/provision|/domain|lab.test|/machine|LAB-LIMTEST0001|/machineou|OU=Imaging Test,OU=Computers,DC=lab,DC=test|/savefile|' + ($argsSeen -split '\|')[-1] -and
            -not (Get-ChildItem (Join-Path $ctx.Workspace 'Join') -File) -and $logs -notmatch 'QUJDREVGR0g' -and $logs -match 'Domain join file made for LAB-LIMTEST0001'
    } finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS -ErrorAction SilentlyContinue }
}
Check 'Domain join: a bad name, domain or OU never reaches djoin; a djoin failure is answered with its message' {
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin; $env:NIMBUS_FAKE_DJOIN_ARGS = Join-Path $run 'djoin-args2.txt'
    try {
        $bad = New-Request 'domain-join' -Extra @{ params = [ordered]@{ computerName = 'LAB X "&calc'; domain = 'lab.test'; ou = 'OU=Imaging,DC=lab,DC=test' } }
        Send-Request $bad; Invoke-NimbusServerCycle $ctx
        $env:NIMBUS_FAKE_DJOIN_FAIL = '1'
        $fail = New-Request 'domain-join' -Extra @{ params = [ordered]@{ computerName = 'LAB-X'; domain = 'lab.test'; ou = 'OU=Imaging,DC=lab,DC=test' } }
        Send-Request $fail; Invoke-NimbusServerCycle $ctx
        (Get-Result $bad.id).message -like 'Not a computer name*' -and (Get-Result $fail.id).state -eq 'failed' -and (Get-Result $fail.id).message -like '*0x8007052e*' -and
            -not ((Get-Result $fail.id) | ConvertTo-Json -Depth 6).Contains('QUJD')
    } finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS, Env:\NIMBUS_FAKE_DJOIN_FAIL -ErrorAction SilentlyContinue }
}
# Active Directory checks (read only, the hybrid join contract 2026-10-20): rights read from an ACL, and the two requests with the
# directory stood in for (no domain here).
Add-Type -AssemblyName System.DirectoryServices
$adSid = 'S-1-5-21-1000-2000-3000-1105'
$resetGuid = [guid]'00299570-246d-11d0-a768-00aa006e0529'; $computerGuid = [guid]'bf967a86-0de6-11d0-a285-00aa003049e2'; $userGuid = [guid]'bf967aba-0de6-11d0-a285-00aa003049e2'
function New-AdRule([string] $Sid, [string] $Rights, [string] $Type = 'Allow', [guid] $ObjectType = [guid]::Empty, [string] $Inherit = 'None', [guid] $InheritedType = [guid]::Empty) {
    New-Object DirectoryServices.ActiveDirectoryAccessRule((New-Object Security.Principal.SecurityIdentifier $Sid), [DirectoryServices.ActiveDirectoryRights]$Rights,
        [Security.AccessControl.AccessControlType]$Type, $ObjectType, [DirectoryServices.ActiveDirectorySecurityInheritance]$Inherit, $InheritedType)
}
function New-AdSecurity([object[]] $Rules) { $s = New-Object DirectoryServices.ActiveDirectorySecurity; foreach ($r in $Rules) { $s.AddAccessRule($r) }; $s }
Check 'Active Directory rights: Reset Password, creating computers in an OU and resetting computers in it are read from the ACL; a deny wins; other accounts do not count' {
    $obj = New-AdSecurity @((New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid))
    $denied = New-AdSecurity @((New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid), (New-AdRule $adSid 'ExtendedRight' 'Deny' -ObjectType $resetGuid))
    $ou = New-AdSecurity @((New-AdRule $adSid 'CreateChild' -ObjectType $computerGuid), (New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid -Inherit 'Descendents' -InheritedType $computerGuid))
    $ouUsers = New-AdSecurity @((New-AdRule $adSid 'CreateChild' -ObjectType $userGuid), (New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid -Inherit 'Descendents' -InheritedType $userGuid))
    $full = New-AdSecurity @((New-AdRule $adSid 'GenericAll' -Inherit 'All'))
    (Test-NimbusAdRight -Security $obj -Kind Reset -Sids $adSid) -and -not (Test-NimbusAdRight -Security $obj -Kind Reset -Sids 'S-1-5-21-1000-2000-3000-9999') -and
    -not (Test-NimbusAdRight -Security $denied -Kind Reset -Sids $adSid) -and
    (Test-NimbusAdRight -Security $ou -Kind CreateComputer -Sids $adSid) -and (Test-NimbusAdRight -Security $ou -Kind ResetChildComputers -Sids $adSid) -and
    -not (Test-NimbusAdRight -Security $ouUsers -Kind CreateComputer -Sids $adSid) -and -not (Test-NimbusAdRight -Security $ouUsers -Kind ResetChildComputers -Sids $adSid) -and
    (Test-NimbusAdRight -Security $full -Kind CreateComputer -Sids $adSid) -and (Test-NimbusAdRight -Security $full -Kind ResetChildComputers -Sids $adSid)
}
Check 'Active Directory reads: the ACL comes back from the security descriptor bytes LDAP returns; no DirectoryEntry .NET member is used through PowerShell''s AD adapter; the account is found by its name alone, any object class (IMG0001140)' {
    $orig = New-AdSecurity @((New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid), (New-AdRule $adSid 'CreateChild' -ObjectType $computerGuid))
    $back = ConvertTo-NimbusAdSecurity $orig.GetSecurityDescriptorBinaryForm()
    $src = [IO.File]::ReadAllText((Join-Path $repo 'server\NimbusServer.psm1'))
    $ad = [regex]::Match($src, '(?s)#region Active Directory checks.*?#endregion').Value
    (Test-NimbusAdRight -Security $back -Kind Reset -Sids $adSid) -and (Test-NimbusAdRight -Security $back -Kind CreateComputer -Sids $adSid) -and
        ($null -eq (ConvertTo-NimbusAdSecurity $null)) -and $ad -notmatch '\.Options\.|\.ObjectSecurity|\.RefreshCache\(|GetDirectoryEntry\(' -and $ad -match '\$ds\.SecurityMasks = ' -and
        $ad -match '-Filter "\(sAMAccountName=\$Name`\$\)"' -and $ad -notmatch 'objectCategory=computer'
}
# A stand-in directory for the checks and the reuse below: LAB-OLD1 in the job's OU (turned off), LAB-ELSE1 in another OU, LAB-LOCK1
# in another OU without the Reset Password right for this account (and an old description), LAB-HIDE1 where this account cannot read
# (a name lookup finds it). For a reuse's tidy (2026-11-11): LAB-TBD1 to LAB-TBD3 in ToBeDeleted with an old owner's description,
# LAB-DENY1 the same where the join account may not move it or write its description, LAB-NEAT1 already in the job's OU with none.
# Moves and clears change this directory and are listed in writes; nothing here reaches a real domain controller.
$tidyJobOu = 'OU=Newly_Imaged,OU=SCCM,OU=SharedOU,DC=lab,DC=test'; $tbdOu = 'OU=12-December,OU=ToBeDeleted,DC=lab,DC=test'
function Use-FakeAd {
    $m = Get-Module NimbusServer
    $sec = New-AdSecurity @((New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid))
    $locked = New-AdSecurity @((New-AdRule 'S-1-5-21-1000-2000-3000-9999' 'ExtendedRight' -ObjectType $resetGuid))
    & $m { param($s, $l, $sid, $jobOu, $tbd)
        $objs = @{
            'LAB-OLD1' = @{ dn = 'CN=LAB-OLD1,OU=Imaging,DC=lab,DC=test'; uac = 4098; class = 'computer'; whenCreated = ([datetime]'2026-10-01T12:00:00Z').ToUniversalTime()
                lastLogon = ([datetime]'2026-10-12T08:00:00Z').ToUniversalTime(); security = $s }
            'LAB-ELSE1' = @{ dn = 'CN=LAB-ELSE1,OU=Physical,OU=Computers,OU=Region-A,DC=lab,DC=test'; uac = 4096; class = 'computer'; whenCreated = $null; lastLogon = $null; security = $s }
            'LAB-LOCK1' = @{ dn = 'CN=LAB-LOCK1,OU=Smith\, Jones,OU=Labs,DC=lab,DC=test'; uac = 4096; class = 'computer'; description = 'Old owner'; whenCreated = $null; lastLogon = $null; security = $l }
            'LAB-DENY1' = @{ dn = "CN=LAB-DENY1,$tbd"; uac = 4096; class = 'computer'; os = 'Windows 11 Enterprise'; description = 'Old owner'; security = $s }
            'LAB-NEAT1' = @{ dn = "CN=LAB-NEAT1,$jobOu"; uac = 4096; class = 'computer'; os = 'Windows 11 Enterprise'; security = $s }
        }
        # Reset right and an old description, so only the kind rule stops them: a server, a DC by its account flags, by primary group 516
        # or 521 (read-only), and a user named like a computer.
        $objs['LAB-SRV9'] = @{ dn = "CN=LAB-SRV9,$tbd"; uac = 4096; class = 'computer'; os = 'Windows Server 2022 Standard'; primaryGroup = 515; description = 'File server'; security = $s }
        $objs['LAB-DC9'] = @{ dn = 'CN=LAB-DC9,OU=Domain Controllers,DC=lab,DC=test'; uac = 532480; class = 'computer'; os = 'Windows 11 Enterprise'; primaryGroup = 516; description = 'DC'; security = $s }
        $objs['LAB-DC8'] = @{ dn = "CN=LAB-DC8,$tbd"; uac = 4096; class = 'computer'; primaryGroup = 516; description = 'DC'; security = $s }
        $objs['LAB-RODC9'] = @{ dn = "CN=LAB-RODC9,$tbd"; uac = 4096; class = 'computer'; primaryGroup = 521; description = 'RODC'; security = $s }
        $objs['LAB-USR9'] = @{ dn = "CN=LAB-USR9,$tbd"; uac = 512; class = 'user'; description = 'A person'; security = $s }
        foreach ($n in 'LAB-TBD1', 'LAB-TBD2', 'LAB-TBD3') { $objs[$n] = @{ dn = "CN=$n,$tbd"; uac = 4096; class = 'computer'; os = 'Windows 11 Enterprise'; description = 'Doe, Pat (warehouse shared PC)'; security = $s } }
        $script:TestAd = @{ sec = $s; locked = $l; sid = $sid; asked = New-Object System.Collections.Generic.List[string]; objs = $objs
            writes = New-Object System.Collections.Generic.List[string]; lastWrite = $null; noDc = $false }
        $script:origAd = @{}
        foreach ($f in 'Find-NimbusAdComputer', 'Get-NimbusAdIdentitySids', 'Find-NimbusAdHiddenAccount', 'Get-NimbusAdWritableDc', 'Move-NimbusAdComputerObject', 'Clear-NimbusAdComputerDescription') {
            $script:origAd[$f] = $(if (Test-Path "function:$f") { (Get-Item "function:$f").ScriptBlock })
        }
        function script:Find-NimbusAdHiddenAccount([string] $Domain, [string] $Name) { if ($Name -eq 'LAB-HIDE1') { 'S-1-5-21-1000-2000-3000-7777' } }
        function script:Find-NimbusAdComputer([string] $Domain, [string] $Name) {
            $script:TestAd.asked.Add($Name)
            $o = $script:TestAd.objs[$Name]
            if ($o) { [pscustomobject]$o } else { $null }
        }
        function script:Get-NimbusAdIdentitySids { @($script:TestAd.sid) }
        function script:Get-NimbusAdWritableDc([string] $Domain) { if ($script:TestAd.noDc) { throw 'The specified domain either does not exist or could not be contacted.' }; 'dc1.lab.test' }
        function script:Move-NimbusAdComputerObject([string] $Server, [string] $Dn, [string] $Ou) {
            $n = ($Dn -split ',')[0] -replace '^CN=', ''
            $script:TestAd.writes.Add("move $n $Server $Ou"); $script:TestAd.lastWrite = [datetime]::UtcNow
            if ($n -eq 'LAB-DENY1') { throw (New-Object Runtime.InteropServices.COMException('Access is denied.', -2147024891)) }
            $script:TestAd.objs[$n].dn = "CN=$n,$Ou"
            "CN=$n,$Ou"
        }
        function script:Clear-NimbusAdComputerDescription([string] $Server, [string] $Dn) {
            $n = ($Dn -split ',')[0] -replace '^CN=', ''
            $script:TestAd.writes.Add("clear $n $Server $Dn"); $script:TestAd.lastWrite = [datetime]::UtcNow
            if ($n -eq 'LAB-DENY1') { throw (New-Object Runtime.InteropServices.COMException('The user has insufficient access rights.', -2147016552)) }
            $o = $script:TestAd.objs[$n]; $was = $o.description; $o.description = $null
            $was
        }
    } $sec $locked $adSid $tidyJobOu $tbdOu
}
function Stop-FakeAd {
    & (Get-Module NimbusServer) {
        foreach ($f in @($script:origAd.Keys)) { if ($script:origAd[$f]) { Set-Item "function:script:$f" $script:origAd[$f] } else { Remove-Item "function:script:$f" -ErrorAction SilentlyContinue } }
    }
}
function Get-FakeAdWrites { @(& (Get-Module NimbusServer) { @($script:TestAd.writes) }) }
Check 'Active Directory paths: the container of a DN (escaped commas kept) and the OU path as people read it, top down' {
    & (Get-Module NimbusServer) {
        (Get-NimbusAdParentDn 'CN=CHI-1,OU=Physical,OU=Computers,OU=Region-A,OU=BusinessUnits,DC=lab,DC=test') -eq 'OU=Physical,OU=Computers,OU=Region-A,OU=BusinessUnits,DC=lab,DC=test' -and
        (Get-NimbusAdParentDn 'CN=A\, B,OU=X,DC=lab,DC=test') -eq 'OU=X,DC=lab,DC=test' -and (Get-NimbusAdParentDn 'nonsense') -eq '' -and
        (Format-NimbusAdPath 'OU=Physical,OU=Computers,OU=Region-A,OU=BusinessUnits,DC=lab,DC=test') -eq 'BusinessUnits / Region-A / Computers / Physical' -and
        (Format-NimbusAdPath 'OU=Smith\, Jones,OU=Labs,DC=lab,DC=test') -eq 'Labs / Smith, Jones' -and (Format-NimbusAdPath 'CN=Computers,DC=lab,DC=test') -eq 'Computers'
    }
}
Check 'Domain computer check (read only): not in AD; in the OU, turned off and resettable; in another OU and resettable (reused in place); not resettable with a plain reason; out of sight but found by name; a bad name never reaches LDAP' {
    $m = Get-Module NimbusServer
    Use-FakeAd
    try {
        $r = @(foreach ($n in 'LAB-NEW1', 'LAB-OLD1', 'LAB-ELSE1', 'LAB X)(cn=*', 'LAB-LOCK1', 'LAB-HIDE1') {
            $q = New-Request 'domain-computer-check' -Extra @{ params = [ordered]@{ jobId = 'IMG1'; name = $n; domain = 'lab.test'; ou = 'OU=Imaging,DC=lab,DC=test' } }
            Send-Request $q; Invoke-NimbusServerCycle $ctx; Get-Result $q.id })
        $new = $r[0].result.computer; $old = $r[1].result.computer; $else = $r[2].result.computer; $lock = $r[4].result.computer; $hide = $r[5].result.computer
        $r[0].state -eq 'done' -and $new.exists -eq $false -and
            $old.exists -and $old.enabled -eq $false -and $old.canReset -and $old.underOu -and $old.dn -eq 'CN=LAB-OLD1,OU=Imaging,DC=lab,DC=test' -and $old.lastLogon -like '2026-10-12T08:00:00*' -and
            $r[1].message -like 'LAB-OLD1 is in Active Directory*turned off*may reset it, so a reimage reuses it there*' -and
            $else.exists -and $else.canReset -and -not $else.underOu -and $else.enabled -and $else.where -eq 'Region-A / Computers / Physical' -and -not $else.reason -and $else.class -eq 'computer' -and $else.visible -and
            $hide.exists -and $hide.visible -eq $false -and $hide.canReset -eq $false -and $hide.sid -eq 'S-1-5-21-1000-2000-3000-7777' -and
            $hide.reason -like 'LAB-HIDE1 is already in Active Directory, in a place the join account (*) cannot see. Remove it from Active Directory, or give the join account read and Reset Password where it is, then press Retry.' -and $r[5].message -eq $hide.reason -and
            $lock.exists -and $lock.canReset -eq $false -and $lock.where -eq 'Labs / Smith, Jones' -and
            $lock.reason -like 'LAB-LOCK1 is already in Active Directory and the join account (*) may not reset it (Labs / Smith, Jones). Remove it from Active Directory or give the join account Reset Password there, then press Retry.' -and
            $r[4].state -eq 'done' -and $r[4].message -eq $lock.reason -and
            $r[3].state -eq 'failed' -and $r[3].message -like 'Not a computer name*' -and (& $m { @($script:TestAd.asked) }) -notcontains 'LAB X)(cn=*'
    }
    finally { Stop-FakeAd }
}
Check 'Domain computer retire: deletes only a computer whose SID matches the device''s old Entra record, made before the job, not since signed in, not a server or DC, under the OU; report mode changes nothing; every refusal says why' {
    $m = Get-Module NimbusServer
    & $m {
        $script:RetireAd = @{ deleted = New-Object System.Collections.Generic.List[string]; removed = New-Object System.Collections.Generic.List[string] }
        $script:origFindR = ${function:Find-NimbusAdComputer}; $script:origRemove = ${function:Remove-NimbusAdComputerObject}
        function script:Find-NimbusAdComputer([string] $Domain, [string] $Name) {
            if ($script:RetireAd.deleted.Contains($Name)) { return $null }
            $old = ([datetime]'2026-01-05T12:00:00Z').ToUniversalTime(); $seen = ([datetime]'2026-10-30T08:00:00Z').ToUniversalTime()
            switch ($Name) {
                'LAB-RET1' { [pscustomobject]@{ dn = 'CN=LAB-RET1,OU=Physical,OU=Computers,DC=lab,DC=test'; uac = 4096; class = 'computer'; sid = 'S-1-5-21-1000-2000-3000-1101'; os = 'Windows 11 Enterprise'; whenCreated = $old; lastLogon = $seen } }
                'LAB-SRV1' { [pscustomobject]@{ dn = 'CN=LAB-SRV1,OU=Servers,DC=lab,DC=test'; uac = 4096; class = 'computer'; sid = 'S-1-5-21-1000-2000-3000-1102'; os = 'Windows Server 2022 Standard'; whenCreated = $old; lastLogon = $seen } }
                'LAB-DC1' { [pscustomobject]@{ dn = 'CN=LAB-DC1,OU=Domain Controllers,DC=lab,DC=test'; uac = 532480; class = 'computer'; sid = 'S-1-5-21-1000-2000-3000-1103'; os = 'Windows Server 2022'; whenCreated = $old; lastLogon = $seen } }
                'LAB-NEWR' { [pscustomobject]@{ dn = 'CN=LAB-NEWR,OU=Physical,OU=Computers,DC=lab,DC=test'; uac = 4096; class = 'computer'; sid = 'S-1-5-21-1000-2000-3000-1104'; os = 'Windows 11 Enterprise'; whenCreated = ([datetime]'2026-11-06T20:00:00Z').ToUniversalTime(); lastLogon = $null } }
                'LAB-USER1' { [pscustomobject]@{ dn = 'CN=LAB-USER1,OU=People,DC=lab,DC=test'; uac = 512; class = 'user'; sid = 'S-1-5-21-1000-2000-3000-1105'; os = $null; whenCreated = $old; lastLogon = $seen } }
                default { $null }
            }
        }
        function script:Remove-NimbusAdComputerObject([string] $Domain, [string] $Dn) { $script:RetireAd.removed.Add($Dn); $script:RetireAd.deleted.Add((($Dn -split ',')[0] -replace '^CN=', '')) }
    }
    try {
        $start = '2026-11-06T18:00:00Z'; $right = 'S-1-5-21-1000-2000-3000-1101'
        $cases = @(
            @{ name = 'LAB-RET1'; sid = $right; mode = 'report' }, @{ name = 'LAB-RET1'; sid = 'S-1-5-21-1000-2000-3000-9999'; mode = 'delete' },
            @{ name = 'LAB-RET1'; sid = ''; mode = 'delete' }, @{ name = 'LAB-SRV1'; sid = 'S-1-5-21-1000-2000-3000-1102'; mode = 'delete' },
            @{ name = 'LAB-DC1'; sid = 'S-1-5-21-1000-2000-3000-1103'; mode = 'delete' }, @{ name = 'LAB-NEWR'; sid = 'S-1-5-21-1000-2000-3000-1104'; mode = 'delete' },
            @{ name = 'LAB-USER1'; sid = 'S-1-5-21-1000-2000-3000-1105'; mode = 'delete' }, @{ name = 'LAB-RET1'; sid = $right; mode = 'delete'; ou = 'OU=Other,DC=lab,DC=test' },
            @{ name = 'LAB-RET1'; sid = $right; mode = 'delete'; ou = 'OU=Computers,DC=lab,DC=test' }, @{ name = 'LAB-GONE1'; sid = $right; mode = 'delete' },
            @{ name = 'LAB-RET1'; sid = 'S-1-1-0'; mode = 'delete' })
        $r = @(foreach ($c in $cases) {
            $p = [ordered]@{ jobId = 'IMG9'; name = $c.name; domain = 'lab.test'; sid = $c.sid; jobStarted = $start; mode = $c.mode }
            if ($c.ou) { $p.ou = $c.ou }
            $q = New-Request 'domain-computer-retire' -Extra @{ params = $p }
            Send-Request $q; Invoke-NimbusServerCycle $ctx; Get-Result $q.id })
        $removed = @(& $m { @($script:RetireAd.removed) })
        $rt = @($r | ForEach-Object { $_.result.retire })
        $rt[0].wouldDelete -and -not $rt[0].deleted -and $r[0].message -like 'LAB-RET1 would be removed from Active Directory (Computers / Physical); report only, nothing changed' -and
            $rt[1].refused -like '*its SID (S-1-5-21-1000-2000-3000-1101) is not the one in this device''s old Entra record (S-1-5-21-1000-2000-3000-9999), so it is not the same device*' -and
            $rt[2].refused -like '*nothing proves it is the same device*' -and $rt[3].refused -like '*it runs Windows Server 2022 Standard*' -and
            $rt[4].refused -like '*it is a domain controller*' -and $rt[5].refused -like '*it was not there before this job started*' -and $rt[6].refused -like '*it is a user, not a computer*' -and
            $rt[7].refused -like '*it is not under Other*' -and
            $rt[8].deleted -and $r[8].message -like 'LAB-RET1 removed from Active Directory (Computers / Physical): the same device as its old Entra record (SID S-1-5-21-1000-2000-3000-1101)' -and
            -not $rt[9].found -and $r[9].message -eq 'LAB-GONE1 is not in Active Directory; nothing to remove' -and
            $r[10].state -eq 'failed' -and $r[10].message -like 'Not a computer SID*' -and
            $removed.Count -eq 1 -and $removed[0] -eq 'CN=LAB-RET1,OU=Physical,OU=Computers,DC=lab,DC=test' -and
            @($r[0..9] | Where-Object { $_.state -ne 'done' }).Count -eq 0
    }
    finally { & $m { Set-Item function:script:Find-NimbusAdComputer $script:origFindR; Set-Item function:script:Remove-NimbusAdComputerObject $script:origRemove } }
}
Check 'Content inspect: an msi''s version, name and signature, a Secure Client profile''s root, read through an Azure Blob link with its SHA-256 checked; any other host, a wrong hash or another file type is refused; nothing is kept' {
    $msi = @(Get-ChildItem "$env:SystemRoot\Installer" -Filter *.msi -ErrorAction SilentlyContinue | Sort-Object Length | Select-Object -First 1)
    if (-not $msi.Count) { return $true }
    $d = Join-Path $env:TEMP ('inspect-t-' + [guid]::NewGuid().ToString('N').Substring(0, 6)); New-Item -ItemType Directory -Force $d | Out-Null
    try {
        $xml = Join-Path $d 'SecureClient-Full.xml'; [IO.File]::WriteAllText($xml, '<?xml version="1.0"?><AnyConnectProfile xmlns="http://schemas.xmlsoap.org/encoding/"><ServerList/></AnyConnectProfile>')
        $files = @{ 'core.msi' = $msi[0].FullName; 'profile.xml' = $xml }
        & (Get-Module NimbusServer) { param($files, $msiPath, $xmlPath)
            $fetch = { param($u, $p) $n = [IO.Path]::GetFileName(([Uri]$u).AbsolutePath); Copy-Item -LiteralPath $files[$n] -Destination $p }.GetNewClosure()
            $h = { param($p) (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() }
            $a = Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'https://examplenimbus.blob.core.windows.net/content/core.msi?sv=x&sig=y'; sha256 = (& $h $msiPath); name = 'cisco-core.msi' }) -Fetch $fetch
            $b = Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'https://examplenimbus.blob.core.windows.net/content/profile.xml?sig=y'; sha256 = (& $h $xmlPath); name = 'SecureClient-Full.xml' }) -Fetch $fetch
            $bad = @(
                { Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'https://evil.example.com/core.msi'; sha256 = ('0' * 64); name = 'x.msi' }) -Fetch $fetch },
                { Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'http://examplenimbus.blob.core.windows.net/content/core.msi'; sha256 = ('0' * 64) }) -Fetch $fetch },
                { Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'https://examplenimbus.blob.core.windows.net/content/core.msi?sig=y'; sha256 = ('0' * 64); name = 'core.msi' }) -Fetch $fetch },
                { Invoke-NimbusContentInspect $null ([pscustomobject]@{ url = 'https://examplenimbus.blob.core.windows.net/content/core.msi?sig=y'; sha256 = ('0' * 64); name = 'run.bat' }) -Fetch $fetch }) |
                ForEach-Object { try { & $_; 'no error' } catch { $_.Exception.Message } }
            $real = Get-NimbusMsiPropertyValue $msiPath 'ProductVersion'
            $a.kind -eq 'msi' -and $a.productVersion -and $a.productVersion -eq $real -and $a.productName -and $a.signature.status -and $a.sha256 -eq (& $h $msiPath) -and
                $b.kind -eq 'xml' -and $b.root -eq 'AnyConnectProfile' -and -not $b.signature -and
                $bad[0] -like 'content-inspect reads Azure Blob links only*' -and $bad[1] -eq 'content-inspect needs an HTTPS read link' -and
                $bad[2] -like "The file's SHA-256 is * not the one ServiceNow holds*" -and $bad[3] -eq 'content-inspect does not read .bat files' -and
                @(Get-ChildItem $env:TEMP -Directory -Filter 'inspect-*' | Where-Object { $_.Name -notlike 'inspect-t-*' -and $_.LastWriteTime -gt (Get-Date).AddMinutes(-2) }).Count -eq 0
        } $files $msi[0].FullName $xml
    }
    finally { Remove-Item $d -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'Domain join reuse: an existing account is reset (djoin /reuse, given the OU it is in after its tidy and the domain controller that moved it); a new name is made in the job''s OU with no tidy; no reset right stops before djoin' {
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    try {
        $jobOu = 'OU=Newly_Imaged,DC=lab,DC=test'
        $res = @{}
        foreach ($n in 'LAB-ELSE1', 'LAB-NEW1', 'LAB-LOCK1', 'LAB-HIDE1') {
            $env:NIMBUS_FAKE_DJOIN_ARGS = Join-Path $run "djoin-reuse-$n.txt"
            $q = New-Request 'domain-join' -Extra @{ params = [ordered]@{ jobId = 'j2'; computerName = $n; domain = 'lab.test'; ou = $jobOu; reuse = $true } }
            Send-Request $q; Invoke-NimbusServerCycle $ctx
            $res[$n] = @{ r = (Get-Result $q.id); args = $(if (Test-Path $env:NIMBUS_FAKE_DJOIN_ARGS) { [IO.File]::ReadAllText($env:NIMBUS_FAKE_DJOIN_ARGS) }) }
        }
        $e = $res['LAB-ELSE1']; $n = $res['LAB-NEW1']; $l = $res['LAB-LOCK1']; $h = $res['LAB-HIDE1']
        $e.r.state -eq 'done' -and $e.r.result.join.reused -eq $true -and $e.r.result.join.ou -eq $jobOu -and
            $e.r.result.join.dn -eq "CN=LAB-ELSE1,$jobOu" -and $e.r.result.join.where -eq 'Newly_Imaged' -and
            $e.args -like "/provision|/domain|lab.test|/machine|LAB-ELSE1|/machineou|$jobOu|/savefile|*|/reuse|/dcname|dc1.lab.test" -and $e.args -notmatch 'Region-A' -and
            $e.r.result.tidy.moved -eq $true -and $e.r.result.tidy.from -eq 'OU=Physical,OU=Computers,OU=Region-A,DC=lab,DC=test' -and $e.r.result.tidy.descriptionCleared -eq $false -and
            $e.r.message -like '*LAB-ELSE1 (lab.test), reusing its existing account in Newly_Imaged (password reset, groups kept; moved here from Region-A / Computers / Physical)' -and
            $n.r.state -eq 'done' -and $n.r.result.join.reused -eq $false -and $n.r.result.join.ou -eq $jobOu -and $n.args -like "*|/machineou|$jobOu|/savefile|*" -and $n.args -notmatch '/reuse|/dcname' -and
            $null -eq $n.r.result.tidy -and
            $l.r.state -eq 'failed' -and $l.r.message -like 'LAB-LOCK1 is already in Active Directory and the join account*may not reset it (Labs / Smith, Jones)*press Retry.' -and $null -eq $l.args -and
            $l.r.result.exists -and $l.r.result.computer.canReset -eq $false -and $l.r.result.computer.where -eq 'Labs / Smith, Jones' -and
            $h.r.state -eq 'failed' -and $h.r.message -like 'LAB-HIDE1 is already in Active Directory, in a place the join account*cannot see*' -and $null -eq $h.args -and $h.r.result.computer.visible -eq $false
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS -ErrorAction SilentlyContinue; Stop-FakeAd }
}
# A reuse's tidy (Nick, 2026-11-11: NYC-DMJ0LQM82 was reused in ToBeDeleted with an old owner's description).
function Send-TidyJoin([string] $Name, [string] $Tag) {
    $env:NIMBUS_FAKE_DJOIN_ARGS = Join-Path $run "djoin-tidy-$Tag.txt"
    $q = New-Request 'domain-join' -Extra @{ params = [ordered]@{ jobId = "j-$Tag"; computerName = $Name; domain = 'lab.test'; ou = $tidyJobOu; reuse = $true } }
    Send-Request $q; Invoke-NimbusServerCycle $ctx
    @{ r = (Get-Result $q.id); args = $(if (Test-Path $env:NIMBUS_FAKE_DJOIN_ARGS) { [IO.File]::ReadAllText($env:NIMBUS_FAKE_DJOIN_ARGS) }); argsAt = $(if (Test-Path $env:NIMBUS_FAKE_DJOIN_ARGS) { (Get-Item $env:NIMBUS_FAKE_DJOIN_ARGS).LastWriteTimeUtc }) }
}
function Get-ServerLogText { (Get-ChildItem (Join-Path $ctx.Workspace 'Logs') -Filter *.log | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join ' ' }
Check 'Domain join reuse tidy: an account reused from another OU is moved into the job''s OU and its description cleared, on one domain controller, before djoin (given that OU and that DC); result.tidy and the log say so' {
    $m = Get-Module NimbusServer
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    try {
        $x = Send-TidyJoin 'LAB-TBD1' 'moved'
        $r = $x.r; $t = $r.result.tidy; $writes = Get-FakeAdWrites
        $now = & $m { $script:TestAd.objs['LAB-TBD1'] }; $last = & $m { $script:TestAd.lastWrite }
        $logs = Get-ServerLogText
        $r.state -eq 'done' -and $r.result.join.blob -eq 'QUJDREVGR0g=' -and $r.result.join.reused -eq $true -and
            $t.moved -eq $true -and $t.from -eq $tbdOu -and $t.to -eq $tidyJobOu -and $t.descriptionCleared -eq $true -and @($t.errors).Count -eq 0 -and
            $r.result.join.ou -eq $tidyJobOu -and $r.result.join.dn -eq "CN=LAB-TBD1,$tidyJobOu" -and $r.result.join.where -eq 'SharedOU / SCCM / Newly_Imaged' -and
            $x.args -like "/provision|/domain|lab.test|/machine|LAB-TBD1|/machineou|$tidyJobOu|/savefile|*|/reuse|/dcname|dc1.lab.test" -and
            $writes.Count -eq 2 -and $writes[0] -eq "move LAB-TBD1 dc1.lab.test $tidyJobOu" -and $writes[1] -eq "clear LAB-TBD1 dc1.lab.test CN=LAB-TBD1,$tidyJobOu" -and
            $last -and $x.argsAt -ge $last -and $now.dn -eq "CN=LAB-TBD1,$tidyJobOu" -and -not $now.description -and
            $r.message -eq 'Domain join file made for LAB-TBD1 (lab.test), reusing its existing account in SharedOU / SCCM / Newly_Imaged (password reset, groups kept; moved here from ToBeDeleted / 12-December); its old description cleared' -and
            $logs.Contains('Reused account LAB-TBD1 moved in Active Directory from ToBeDeleted / 12-December to SharedOU / SCCM / Newly_Imaged (on dc1.lab.test)') -and
            $logs.Contains("Reused account LAB-TBD1: its description cleared (it said 'Doe, Pat (warehouse shared PC)')") -and $logs -notmatch 'QUJDREVGR0g'
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS -ErrorAction SilentlyContinue; Stop-FakeAd }
}
Check 'Domain join reuse tidy: a move or clear the join account may not do, or no domain controller for it, is reported in tidy.errors and the log and the join still goes on where the account is; a djoin failure after a tidy still reports it' {
    $m = Get-Module NimbusServer
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    try {
        $d = Send-TidyJoin 'LAB-DENY1' 'denied'
        & $m { $script:TestAd.noDc = $true }; $n = Send-TidyJoin 'LAB-TBD3' 'nodc'; & $m { $script:TestAd.noDc = $false }
        $env:NIMBUS_FAKE_DJOIN_FAIL = '1'; $f = Send-TidyJoin 'LAB-TBD2' 'djoinfail'; Remove-Item Env:\NIMBUS_FAKE_DJOIN_FAIL
        $dt = $d.r.result.tidy; $nt = $n.r.result.tidy; $ft = $f.r.result.tidy
        $writes = Get-FakeAdWrites; $logs = Get-ServerLogText
        $deny = & $m { $script:TestAd.objs['LAB-DENY1'] }
        $d.r.state -eq 'done' -and $d.r.result.join.blob -eq 'QUJDREVGR0g=' -and $d.r.result.join.ou -eq $tbdOu -and $d.r.result.join.dn -eq "CN=LAB-DENY1,$tbdOu" -and
            $d.args -like "/provision|/domain|lab.test|/machine|LAB-DENY1|/machineou|$tbdOu|/savefile|*|/reuse" -and $d.args -notmatch '/dcname' -and
            $dt.moved -eq $false -and $dt.from -eq $tbdOu -and $dt.to -eq $tidyJobOu -and $dt.descriptionCleared -eq $false -and @($dt.errors).Count -eq 2 -and
            $dt.errors[0] -eq 'LAB-DENY1 could not be moved from ToBeDeleted / 12-December to SharedOU / SCCM / Newly_Imaged: Access is denied. The join account needs Delete Computer objects on the old OU and Create Computer objects on the job''s OU (some domains also ask for write name on the computer). It stays where it is.' -and
            $dt.errors[1] -eq 'The description of LAB-DENY1 could not be cleared: The user has insufficient access rights. The join account needs write description on the computer. It keeps its old description.' -and
            $d.r.message -like "Domain join file made for LAB-DENY1 (lab.test), reusing its existing account in ToBeDeleted / 12-December (password reset, OU and groups kept); $($dt.errors[0]); $($dt.errors[1])" -and
            $deny.dn -eq "CN=LAB-DENY1,$tbdOu" -and $deny.description -eq 'Old owner' -and
            $logs -match 'WARN\s+Reused account LAB-DENY1: LAB-DENY1 could not be moved' -and $logs -match 'WARN\s+Reused account LAB-DENY1: The description of LAB-DENY1 could not be cleared' -and
            $n.r.state -eq 'done' -and $n.r.result.join.ou -eq $tbdOu -and $n.args -like "*|/machineou|$tbdOu|/savefile|*|/reuse" -and $nt.moved -eq $false -and $nt.descriptionCleared -eq $false -and
            @($nt.errors).Count -eq 1 -and $nt.errors[0] -like 'LAB-TBD3 was not tidied: no writable domain controller of lab.test answered (The specified domain either does not exist or could not be contacted.)' -and
            @($writes | Where-Object { $_ -match 'LAB-TBD3' }).Count -eq 0 -and
            $f.r.state -eq 'failed' -and $f.r.message -like '*0x8007052e*' -and $ft.moved -eq $true -and $ft.descriptionCleared -eq $true -and $ft.to -eq $tidyJobOu -and
            -not (($f.r | ConvertTo-Json -Depth 8).Contains('QUJD'))
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS, Env:\NIMBUS_FAKE_DJOIN_FAIL -ErrorAction SilentlyContinue; Stop-FakeAd }
}
Check 'Domain join reuse tidy: an account already in the job''s OU with no description is left alone (no write, no /dcname); no reset right or out of sight still stops before any change; a domain controller, a read-only one, a server or a non-computer is never tidied' {
    $m = Get-Module NimbusServer
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    try {
        $a = Send-TidyJoin 'LAB-NEAT1' 'neat'; $l = Send-TidyJoin 'LAB-LOCK1' 'lock'; $h = Send-TidyJoin 'LAB-HIDE1' 'hide'
        $at = $a.r.result.tidy; $writes = Get-FakeAdWrites
        $lock = & $m { $script:TestAd.objs['LAB-LOCK1'] }
        $plans = & $m { param($jobOu)
            $base = @{ dn = 'CN=X,OU=Old,DC=lab,DC=test'; uac = 4096; class = 'computer'; os = 'Windows 11 Enterprise'; description = 'Old owner' }
            $plan = { param($over) $o = $base.Clone(); foreach ($k in $over.Keys) { $o[$k] = $over[$k] }; Get-NimbusAdTidyPlan -Computer ([pscustomobject]$o) -Ou $jobOu }
            @{ plain = (& $plan @{}); dc = (& $plan @{ uac = 532480 }); rodc = (& $plan @{ uac = 0x4001000 }); server = (& $plan @{ os = 'Windows Server 2022 Standard' })
               user = (& $plan @{ class = 'user' }); noClass = (& $plan @{ class = $null }); below = (& $plan @{ dn = "CN=X,OU=Bench,$jobOu"; description = '' }) }
        } $tidyJobOu
        $a.r.state -eq 'done' -and $a.r.result.join.ou -eq $tidyJobOu -and $a.args -like "/provision|/domain|lab.test|/machine|LAB-NEAT1|/machineou|$tidyJobOu|/savefile|*|/reuse" -and $a.args -notmatch '/dcname' -and
            $at.moved -eq $false -and $null -eq $at.from -and $null -eq $at.to -and $at.descriptionCleared -eq $false -and @($at.errors).Count -eq 0 -and
            $a.r.message -eq 'Domain join file made for LAB-NEAT1 (lab.test), reusing its existing account in SharedOU / SCCM / Newly_Imaged (password reset, OU and groups kept)' -and
            $l.r.state -eq 'failed' -and $null -eq $l.args -and $l.r.result.computer.canReset -eq $false -and $null -eq $l.r.result.computer.wouldTidy -and $null -eq $l.r.result.tidy -and
            $h.r.state -eq 'failed' -and $null -eq $h.args -and $null -eq $h.r.result.tidy -and
            $writes.Count -eq 0 -and $lock.description -eq 'Old owner' -and $lock.dn -eq 'CN=LAB-LOCK1,OU=Smith\, Jones,OU=Labs,DC=lab,DC=test' -and
            $plans.plain.moveFrom -eq 'OU=Old,DC=lab,DC=test' -and $plans.plain.moveTo -eq $tidyJobOu -and $plans.plain.clearDescription -eq $true -and
            $null -eq $plans.dc -and $null -eq $plans.rodc -and $null -eq $plans.server -and $null -eq $plans.user -and $null -eq $plans.noClass -and
            $null -eq $plans.below.moveTo -and $null -eq $plans.below.moveFrom -and $plans.below.clearDescription -eq $false
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS -ErrorAction SilentlyContinue; Stop-FakeAd }
}
Check 'Domain computer check: wouldTidy previews a reuse''s move and description clear (moveFrom, moveTo, clearDescription) and says it in words; empty for an account in place, none for one that cannot be reused; read only' {
    $m = Get-Module NimbusServer
    Use-FakeAd
    try {
        $r = @(foreach ($n in 'LAB-TBD1', 'LAB-NEAT1', 'LAB-LOCK1', 'LAB-NEW1') {
            $q = New-Request 'domain-computer-check' -Extra @{ params = [ordered]@{ jobId = 'IMG2'; name = $n; domain = 'lab.test'; ou = $tidyJobOu } }
            Send-Request $q; Invoke-NimbusServerCycle $ctx; Get-Result $q.id })
        $tw = $r[0].result.computer.wouldTidy; $nw = $r[1].result.computer.wouldTidy
        $tbd = & $m { $script:TestAd.objs['LAB-TBD1'] }
        $tw.moveFrom -eq $tbdOu -and $tw.moveTo -eq $tidyJobOu -and $tw.clearDescription -eq $true -and
            $r[0].message -eq "LAB-TBD1 is in Active Directory (CN=LAB-TBD1,$tbdOu; this account may reset it, so a reimage reuses it, moving it to SharedOU / SCCM / Newly_Imaged and clearing its description)" -and
            $nw -and $null -eq $nw.moveFrom -and $null -eq $nw.moveTo -and $nw.clearDescription -eq $false -and $r[1].message -like '*this account may reset it, so a reimage reuses it there)' -and
            $r[2].state -eq 'done' -and $r[2].result.computer.canReset -eq $false -and $null -eq $r[2].result.computer.wouldTidy -and
            $r[3].result.computer.exists -eq $false -and $null -eq $r[3].result.computer.wouldTidy -and
            (Get-FakeAdWrites).Count -eq 0 -and $tbd.dn -eq "CN=LAB-TBD1,$tbdOu" -and $tbd.description -eq 'Doe, Pat (warehouse shared PC)'
    }
    finally { Stop-FakeAd }
}
Check 'Domain join reuse: a server, a domain controller (account flags, primary group 516 or 521) or a non-computer is never reused, whatever the rights: the join fails before djoin and any write, and the check says canReset false with the same reason' {
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    try {
        $names = 'LAB-SRV9', 'LAB-DC9', 'LAB-DC8', 'LAB-RODC9', 'LAB-USR9'
        $j = @{}; foreach ($n in $names) { $j[$n] = Send-TidyJoin $n "kind-$n" }
        $c = @{}; foreach ($n in $names) {
            $q = New-Request 'domain-computer-check' -Extra @{ params = [ordered]@{ jobId = 'IMG3'; name = $n; domain = 'lab.test'; ou = $tidyJobOu } }
            Send-Request $q; Invoke-NimbusServerCycle $ctx; $c[$n] = Get-Result $q.id }
        $said = { param($n) "$n is a domain controller or server in Active Directory; Nimbus never resets those. Pick another name or remove the conflict in AD." }
        $ok = $true
        foreach ($n in $names) {
            $want = $(if ($n -eq 'LAB-USR9') { 'LAB-USR9 is a user in Active Directory, not a computer account; Nimbus never resets those. Pick another name or remove the conflict in AD.' } else { & $said $n })
            $ok = $ok -and $j[$n].r.state -eq 'failed' -and $j[$n].r.message -eq $want -and $null -eq $j[$n].args -and $null -eq $j[$n].r.result.tidy -and
                $j[$n].r.result.computer.canReset -eq $false -and $c[$n].state -eq 'done' -and $c[$n].result.computer.canReset -eq $false -and
                $c[$n].result.computer.reason -eq $want -and $c[$n].message -eq $want -and $null -eq $c[$n].result.computer.wouldTidy
        }
        $ok -and (Get-FakeAdWrites).Count -eq 0
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS -ErrorAction SilentlyContinue; Stop-FakeAd }
}
Check 'Domain join, name already taken (djoin 2224, 0x8b0; IMG0001140): the answer carries the account as the check sees it, so ServiceNow can ask again with reuse' {
    Use-FakeAd
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin; $env:NIMBUS_FAKE_DJOIN_FAIL = '2224'
    try {
        $res = @{}
        foreach ($n in 'LAB-ELSE1', 'LAB-LOCK1', 'LAB-GHOST1') {
            $env:NIMBUS_FAKE_DJOIN_ARGS = Join-Path $run "djoin-taken-$n.txt"
            $q = New-Request 'domain-join' -Extra @{ params = [ordered]@{ jobId = 'j3'; computerName = $n; domain = 'lab.test'; ou = 'OU=Newly_Imaged,DC=lab,DC=test' } }
            Send-Request $q; Invoke-NimbusServerCycle $ctx
            $res[$n] = Get-Result $q.id
        }
        $e = $res['LAB-ELSE1']; $l = $res['LAB-LOCK1']; $g = $res['LAB-GHOST1']
        $e.state -eq 'failed' -and $e.result.exists -and $e.result.computer.canReset -and $e.result.computer.where -eq 'Region-A / Computers / Physical' -and
            $e.message -eq 'LAB-ELSE1 is already in Active Directory (Region-A / Computers / Physical), so djoin made no new account. The join account may reset it: ask again with reuse to reset it there.' -and
            $l.state -eq 'failed' -and $l.result.computer.canReset -eq $false -and $l.message -like 'LAB-LOCK1 is already in Active Directory and the join account*may not reset it*' -and
            $g.state -eq 'failed' -and $g.result.exists -and $g.result.computer.visible -eq $false -and
            $g.message -like 'djoin says LAB-GHOST1 is already in Active Directory (0x8b0), but neither a directory search nor a name lookup*Remove it from Active Directory, then press Retry. djoin: *0x8b0*' -and
            -not (($res.Values | ConvertTo-Json -Depth 8) -match 'QUJD')
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE, Env:\NIMBUS_FAKE_DJOIN_ARGS, Env:\NIMBUS_FAKE_DJOIN_FAIL -ErrorAction SilentlyContinue; Stop-FakeAd }
}
Check 'Domain join test (read only): the account, a domain controller, the OU, the rights to create and reset computers there and djoin; problems in words' {
    $m = Get-Module NimbusServer
    $good = New-AdSecurity @((New-AdRule $adSid 'CreateChild' -ObjectType $computerGuid), (New-AdRule $adSid 'ExtendedRight' -ObjectType $resetGuid -Inherit 'Descendents' -InheritedType $computerGuid))
    $env:NIMBUS_DJOIN_EXE = $fakeDjoin
    & $m { param($s, $sid)
        $script:TestAdOu = @{ sec = $s; sid = $sid }; $script:origOu = ${function:Get-NimbusAdOu}; $script:origSids = ${function:Get-NimbusAdIdentitySids}
        function script:Get-NimbusAdOu([string] $Domain, [string] $Ou) {
            if ($Ou -like '*Missing*') { [pscustomobject]@{ dc = 'dc1.lab.test'; found = $false; security = $null; problem = 'The OU was not found: no such object' } }
            else { [pscustomobject]@{ dc = 'dc1.lab.test'; found = $true; security = $script:TestAdOu.sec; problem = $null } }
        }
        function script:Get-NimbusAdIdentitySids { @($script:TestAdOu.sid) }
    } $good $adSid
    try {
        $a = New-Request 'domain-join-test' -Extra @{ params = [ordered]@{ domain = 'lab.test'; ou = 'OU=Imaging,DC=lab,DC=test' } }
        Send-Request $a; Invoke-NimbusServerCycle $ctx
        $b = New-Request 'domain-join-test' -Extra @{ params = [ordered]@{ domain = 'lab.test'; ou = 'OU=Missing,DC=lab,DC=test' } }
        Send-Request $b; Invoke-NimbusServerCycle $ctx
        $ra = (Get-Result $a.id); $rb = (Get-Result $b.id); $ta = $ra.result.domainTest; $tb = $rb.result.domainTest
        $ta.ok -and $ta.dc -eq 'dc1.lab.test' -and $ta.ouFound -and $ta.canCreateComputers -and $ta.canResetExisting -and $ta.djoin -and $ta.account -and $ra.message -like '*may create computers in the OU' -and
            $rb.state -eq 'done' -and -not $tb.ok -and -not $tb.ouFound -and @($tb.problems) -contains 'The OU was not found: no such object' -and $rb.message -like 'Domain join is not ready*'
    }
    finally { Remove-Item Env:\NIMBUS_DJOIN_EXE -ErrorAction SilentlyContinue; & $m { Set-Item function:script:Get-NimbusAdOu $script:origOu; Set-Item function:script:Get-NimbusAdIdentitySids $script:origSids } }
}
Check 'Driver packs: the OSD catalog finds Dell by SKU, then by model name, the newest for the Windows family; an unknown model finds none' {
    $cat = @(
        [pscustomobject]@{ Manufacturer = 'Dell'; Model = 'Latitude 5450'; Product = @('0CB2', '0CB4'); OS = 'Windows 11 x64'; ReleaseDate = '25.06.01'; Name = 'old'; Url = 'http://downloads.dell.com/a.exe'; HashMD5 = ('a' * 32); FileName = 'a.exe' },
        [pscustomobject]@{ Manufacturer = 'Dell'; Model = 'Latitude 5450'; Product = @('0CB2', '0CB4'); OS = 'Windows 11 x64'; ReleaseDate = '25.12.07'; Name = 'new'; Url = 'http://downloads.dell.com/b.exe'; HashMD5 = ('b' * 32); FileName = 'b.exe' },
        [pscustomobject]@{ Manufacturer = 'Dell'; Model = 'Latitude 5450'; Product = @('0CB2', '0CB4'); OS = 'Windows 10 x64'; ReleaseDate = '26.01.01'; Name = 'win10'; Url = 'http://downloads.dell.com/c.exe'; HashMD5 = ('c' * 32); FileName = 'c.exe' })
    (Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Sku '0cb2' -Catalog $cat).Name -eq 'new' -and
        (Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Model 'Latitude 5450' -Os 'Windows 10' -Catalog $cat).Name -eq 'win10' -and
        $null -eq (Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Model 'Latitude 9999' -Sku '0XXX' -Catalog $cat) -and
        (Throws { Find-NimbusDriverPack -Manufacturer 'Acme' -Model 'X' -Catalog $cat } '*No driver pack catalog*')
}
Check 'Driver packs: Dell''s own catalog reads as the same rows (system IDs, model names, Windows 11 and 10 x64, an https link, the MD5), and finds a model the OSD catalog lacks' {
    $xml = [xml]@'
<DriverPackManifest baseLocation="downloads.dell.com" dateTime="2026-10-22T14:24:04">
  <DriverPackage format="exe" hashMD5="72DA879458A0C74EE00A5507DE5820CD" size="1353943376" dateTime="2026-07-02T04:51:22" path="FOLDER14620281M/1/P514260-1CG01_Win11_1.0_A02.exe" releaseID="1CG01">
    <Name><Display lang="en"><![CDATA[P514260-1CG01_Win11_1.0_A02.exe]]></Display></Name>
    <SupportedOperatingSystems><OperatingSystem osCode="Windows11" osArch="x64" /></SupportedOperatingSystems>
    <SupportedSystems><Brand key="58"><Model systemID="0E1C" name="Dell Pro 5 14 P514260" /><Model systemID="0e33" name="Dell Pro 5 14 P514260" /></Brand></SupportedSystems>
  </DriverPackage>
  <DriverPackage format="exe" hashMD5="00" dateTime="2025-01-02T00:00:00" path="F/old.exe" releaseID="OLD">
    <Name><Display lang="en"><![CDATA[old.exe]]></Display></Name>
    <SupportedOperatingSystems><OperatingSystem osCode="Windows10" osArch="x64" /><OperatingSystem osCode="Windows10" osArch="x86" /></SupportedOperatingSystems>
    <SupportedSystems><Brand key="1"><Model systemID="0AAA" name="Latitude 1" /></Brand></SupportedSystems>
  </DriverPackage>
</DriverPackManifest>
'@
    $rows = @(ConvertFrom-NimbusDellCatalog $xml)
    $byName = Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Model 'Dell Pro 5 14 P514260' -Catalog $rows
    $bySku = Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Sku '0e33' -Catalog $rows
    $rows.Count -eq 2 -and $byName.Url -eq 'https://downloads.dell.com/FOLDER14620281M/1/P514260-1CG01_Win11_1.0_A02.exe' -and $byName.HashMD5 -eq '72DA879458A0C74EE00A5507DE5820CD' -and
        $byName.ReleaseDate -eq '26.07.02' -and $byName.FileName -eq 'P514260-1CG01_Win11_1.0_A02.exe' -and $bySku.PackageID -eq '1CG01' -and
        (@($rows[0].Product) -join ',') -eq '0E1C,0E33' -and $rows[1].OS -eq 'Windows 10 x64' -and
        $null -eq (Find-NimbusDriverPack -Manufacturer 'Dell Inc.' -Model 'Dell Pro 5 14 P514260' -Os 'Windows 10' -Catalog $rows)
}
Check 'Driver packs: a pack is hashed over HTTPS and refused when the publisher''s MD5 does not match; nothing is kept' {
    $bytes = [Text.Encoding]::UTF8.GetBytes(('driver pack ' * 50000))
    Send-NimbusBlob -ContainerSasUrl $sasMedia -BlobPath 'lab/driverpack.exe' -Bytes $bytes | Out-Null
    $url = Get-NimbusBlobUrl -ContainerSasUrl $sasMedia -BlobPath 'lab/driverpack.exe'
    $md5 = ([BitConverter]::ToString([Security.Cryptography.MD5]::Create().ComputeHash($bytes)) -replace '-', '').ToLowerInvariant()
    $sha = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)) -replace '-', '').ToLowerInvariant()
    $cat = @([pscustomobject]@{ Manufacturer = 'Dell'; Model = 'Latitude 5450'; Product = @('0CB2'); OS = 'Windows 11 x64'; ReleaseDate = '25.12.07'; Name = 'Dell Latitude 5450 Win11 A08'
        PackageID = '457RP'; Url = $url; HashMD5 = $md5.ToUpperInvariant(); FileName = 'Latitude-5450-457RP_Win11_1.0_A08.exe' })
    $ok = Invoke-NimbusDriverPack $ctx @{ manufacturer = 'Dell Inc.'; model = 'Latitude 5450'; sku = '0CB2'; os = 'Windows 11' } $cat
    $cat[0].HashMD5 = ('0' * 32)
    $bad = Throws { Invoke-NimbusDriverPack $ctx @{ manufacturer = 'Dell Inc.'; sku = '0CB2' } $cat } "*does not match the publisher's MD5*"
    $ok.found -and $ok.sha256 -eq $sha -and $ok.size -eq $bytes.Length -and $ok.format -eq 'exe' -and $ok.packageId -eq '457RP' -and $bad -and
        (Throws { Get-NimbusDownloadHashes -Url 'http://downloads.dell.com/x.exe' } '*Only HTTPS*') -and -not (Get-ChildItem $ctx.Workspace -Recurse -Filter '*.exe' -ErrorAction SilentlyContinue)
}
Check "What's New: the notes ship in the kit, every release newer than the one it updated from, or this release's own" {
    $notes = @([pscustomobject]@{ version = '0.1.13'; title = 'c'; changes = @('x') }, [pscustomobject]@{ version = '0.1.12'; title = 'b'; changes = @('y') },
        [pscustomobject]@{ version = '0.1.10'; title = 'a'; changes = @('z') }, [pscustomobject]@{ version = '0.1.9'; title = 'old'; changes = @() })
    $since = @(Get-NimbusWhatsNew -From '0.1.10' -To '0.1.13' -Notes $notes); $own = @(Get-NimbusWhatsNew -From '' -To '0.1.13' -Notes $notes)
    $real = @(Get-NimbusReleaseNotes)
    (@($since | ForEach-Object { $_.version }) -join ',') -eq '0.1.13,0.1.12' -and $own.Count -eq 1 -and $own[0].title -eq 'c' -and
        $real.Count -ge 1 -and [version]$real[0].version -ge [version](& (Get-Module NimbusServer) { $script:ServerVersion }) -and
        @($real | Where-Object { -not $_.title -or -not @($_.changes).Count }).Count -eq 0 -and -not ([IO.File]::ReadAllText((Join-Path $repo 'server\release-notes.json')).Contains([string][char]0x2014))
}
Check 'Health: each check reads ok when fine and warn or bad when not, so ServiceNow can alert' {
    $now = [datetime]'2026-10-10T00:00:00Z'
    $good = @(Get-NimbusServerHealth -Now $now -FreeGB 80 -Adk @{ state = 'ok'; adk = '10.1.26100' } -Osd @('26.2.27.1') -OsdPin '26.2.27.1' -Links @{ problem = $null } `
        -SasExpires '2028-10-08T00:00:00Z' -CertExpires '2056-01-01T00:00:00Z' -TokenExpires '2027-06-01T00:00:00Z' -Channel @{ ok = $true })
    $bad = @(Get-NimbusServerHealth -Now $now -FreeGB 3 -Adk @{ state = 'fail'; text = 'pair mismatch' } -Osd @() -OsdPin '26.2.27.1' -Links @{ problem = 'media link points at the wrong container' } `
        -SasExpires '2026-10-15T00:00:00Z' -CertExpires '2026-10-01T00:00:00Z' -TokenExpires '2026-11-01T00:00:00Z' -HasToken $true -LastUpdate @{ state = 'failed'; message = 'x' } -Channel @{ ok = $false; text = 'down' })
    $lv = { param($list, $k) ($list | Where-Object { $_.key -eq $k } | Select-Object -First 1).level }
    @($good | Where-Object { $_.level -ne 'ok' }).Count -eq 0 -and $good.Count -ge 7 -and
        (& $lv $bad 'disk') -eq 'bad' -and (& $lv $bad 'adk') -eq 'bad' -and (& $lv $bad 'osd') -eq 'warn' -and (& $lv $bad 'links') -eq 'bad' -and
        (& $lv $bad 'sas') -eq 'bad' -and (& $lv $bad 'cert') -eq 'bad' -and (& $lv $bad 'token') -eq 'warn' -and (& $lv $bad 'updates') -eq 'warn' -and (& $lv $bad 'requests') -eq 'bad' -and
        (& $lv @(Get-NimbusServerHealth -Now $now -FreeGB 10) 'disk') -eq 'warn' -and (& $lv @(Get-NimbusServerHealth -Now $now -HasToken $false) 'updates') -eq 'warn'
}
Check 'Hash download: a maker download is hashed over HTTPS and answered; a wrong publisher hash or plain HTTP is refused; nothing kept' {
    $bytes = [Text.Encoding]::UTF8.GetBytes(('update tool ' * 40000))
    Send-NimbusBlob -ContainerSasUrl $sasMedia -BlobPath 'lab/tool-setup.exe' -Bytes $bytes | Out-Null
    $url = Get-NimbusBlobUrl -ContainerSasUrl $sasMedia -BlobPath 'lab/tool-setup.exe'
    $sha = ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)) -replace '-', '').ToLowerInvariant()
    $q = New-Request 'hash-download' -Extra @{ params = [ordered]@{ url = $url } }
    $w = New-Request 'hash-download' -Extra @{ params = [ordered]@{ url = $url; sha256 = ('0' * 64) } }
    $n = New-Request 'hash-download' -Extra @{ params = [ordered]@{ url = 'ftp://example.com/tool.exe' } }
    foreach ($r in $q, $w, $n) { Send-Request $r; Invoke-NimbusServerCycle $ctx }
    $ok = Get-Result $q.id
    $ok.state -eq 'done' -and $ok.result.download.sha256 -eq $sha -and $ok.result.download.size -eq $bytes.Length -and $ok.result.download.fileName -eq 'tool-setup.exe' -and
        (Get-Result $w.id).state -eq 'failed' -and (Get-Result $w.id).message -like "*publisher's SHA-256*" -and (Get-Result $n.id).state -eq 'failed' -and
        -not (Get-ChildItem $ctx.Workspace -Recurse -Filter 'tool-setup.exe' -ErrorAction SilentlyContinue)
}
Check 'Windows catalog: only the Enterprise volume x64 ESDs in the language asked, once each, with build and release' {
    $xml = @'
<MCT><Catalogs><Catalog><PublishedMedia><Files>
<File><FileName>26200.6584.250915-1905.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd</FileName><LanguageCode>en-us</LanguageCode><Edition>Enterprise</Edition><Architecture>x64</Architecture><Size>5135472836</Size><Sha1>ABCDEF0123456789ABCDEF0123456789ABCDEF01</Sha1><FilePath>http://dl.delivery.mp.microsoft.com/filestreamingservice/files/x/26200.esd</FilePath></File>
<File><FileName>26200.6584.250915-1905.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd</FileName><LanguageCode>en-us</LanguageCode><Edition>Education</Edition><Architecture>x64</Architecture><Size>5135472836</Size><Sha1>ABCDEF0123456789ABCDEF0123456789ABCDEF01</Sha1><FilePath>http://dl.delivery.mp.microsoft.com/filestreamingservice/files/x/26200.esd</FilePath></File>
<File><FileName>26200.6584.250915-1905.25h2_ge_release_svc_refresh_CLIENTCONSUMER_RET_x64FRE_en-us.esd</FileName><LanguageCode>en-us</LanguageCode><Edition>Professional</Edition><Architecture>x64</Architecture><Size>1</Size><Sha1>11</Sha1><FilePath>http://x/consumer.esd</FilePath></File>
<File><FileName>26200.6584.250915-1905.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_de-de.esd</FileName><LanguageCode>de-de</LanguageCode><Edition>Enterprise</Edition><Architecture>x64</Architecture><Size>1</Size><Sha1>22</Sha1><FilePath>http://x/de.esd</FilePath></File>
<File><FileName>28000.1.260101-0000.br_release_CLIENTBUSINESS_VOL_x64FRE_en-us.esd</FileName><LanguageCode>en-us</LanguageCode><Edition>Enterprise</Edition><Architecture>x64</Architecture><Size>2</Size><Sha1>33</Sha1><FilePath>http://x/new.esd</FilePath></File>
</Files></PublishedMedia></Catalog></Catalogs></MCT>
'@
    $f = @(ConvertFrom-NimbusProductsXml -Xml $xml -Language 'en-us' -Family 'W11')
    $f.Count -eq 2 -and $f[0].build -eq '26200.6584' -and $f[0].release -eq '25H2' -and $f[0].sha1 -eq 'abcdef0123456789abcdef0123456789abcdef01' -and $f[0].size -eq 5135472836 -and
        $f[1].build -eq '28000.1' -and $null -eq $f[1].release -and $f[1].family -eq 'W11'
}
Check 'Windows releases are named from Microsoft''s ESD file name (a new 27H2 the day it is in the catalog); the known builds keep their names; no name when neither says' {
    $name = { param($f) & (Get-Module NimbusServer) { param($x) Get-NimbusWindowsRelease -FileName $x -Build ([regex]::Match($x, '^(\d+)\.(\d+)').Value) } $f }
    # The Enterprise en-us file names in OSD 26.10.16.1 (core/operatingsystems), one per build, as Microsoft names them.
    $real = [ordered]@{
        '19045.3803.231204-0204.22h2_release_svc_refresh' = 'W10 22H2'; '22621.1702.230505-1222.ni_release_svc_refresh' = '22H2'
        '22631.2861.231204-0538.23H2_NI_RELEASE_SVC_REFRESH' = '23H2'; '26100.4349.250607-1500.ge_release_svc_refresh' = '24H2'
        '26200.9457.260913-0221.25h2_ge_release_svc_refresh' = '25H2'; '26300.9711.261011-1601.26h2_ge_release_svc_refresh' = '26H2' }
    $same = @($real.Keys | Where-Object { (& $name "$($_)_CLIENTBUSINESS_VOL_x64FRE_en-us.esd") -ne $real[$_] }).Count -eq 0
    $same -and (& $name '28000.100.270915-1200.27h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd') -eq '27H2' -and
        (& $name '28100.5.280301-0900.28H1_BR_RELEASE_CLIENTBUSINESS_VOL_x64FRE_en-us.esd') -eq '28H1' -and
        $null -eq (& $name '22000.318.211104-1236.co_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd') -and
        $null -eq (& $name '28000.1.260101-0000.br_release_CLIENTBUSINESS_VOL_x64FRE_en-us.esd')
}
# OSDCloud's catalog first, Microsoft's as the backup (Nick, 2026-10-27): a stand-in OSD package (a zip with a nuspec and
# core/operatingsystems/*.xml in the products.xml format) and a stand-in Microsoft cab (makecab), handed over by -Fetch.
$catDir = Join-Path $run 'wincat'; New-Item -ItemType Directory -Force $catDir | Out-Null
function New-CatFile([string] $Name, [string] $Lang = 'en-us', [string] $Url, [string] $Sha256, [string] $Sha1 = '') {
    "<File><FileName>$Name</FileName><LanguageCode>$Lang</LanguageCode><Edition>Enterprise</Edition><Architecture>x64</Architecture><Size>5</Size><Sha1>$Sha1</Sha1><Sha256>$Sha256</Sha256><FilePath>$Url</FilePath></File>"
}
function New-CatXml([string[]] $Files) { '<MCT><Catalogs><Catalog><PublishedMedia><Files>' + ($Files -join '') + '</Files></PublishedMedia></Catalog></Catalogs></MCT>' }
function New-FakeOsdPackage([string] $Path, [hashtable] $Xmls, [string] $Version = '26.10.16.1') {
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    if (Test-Path $Path) { Remove-Item $Path -Force }
    $z = [IO.Compression.ZipFile]::Open($Path, 'Create')
    try {
        $add = { param($n, $t) $w = New-Object IO.StreamWriter($z.CreateEntry($n).Open()); $w.Write($t); $w.Dispose() }
        & $add 'OSD.nuspec' "<?xml version=`"1.0`"?><package><metadata><id>OSD</id><version>$Version</version></metadata></package>"
        foreach ($k in $Xmls.Keys) { & $add $k $Xmls[$k] }
    } finally { $z.Dispose() }
}
$sha = { param($c) ([string]$c) * 64 }
$w11a = New-CatFile '26200.9457.260913-0221.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/filestreamingservice/files/a/26200.9457.esd' -Sha256 (& $sha 'a')
$w11b = New-CatFile '26300.9711.261011-1601.br_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/filestreamingservice/files/b/26300.9711.esd' -Sha256 (& $sha 'b')
$evil = New-CatFile '26200.9999.261001-0000.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://downloads.example.com/26200.9999.esd' -Sha256 (& $sha 'c')
$noSha = New-CatFile '26200.9000.260801-0000.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/x/9000.esd' -Sha256 '' -Sha1 'abc'
$w10 = New-CatFile '19045.6999.261001-0000.22h2_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/x/19045.6999.esd' -Sha256 (& $sha 'd')
Check 'OSDCloud catalog: the newest build of each release in an OSD package, oldest release first; Microsoft links with a SHA-256 only, family from the build; other files in the package ignored' {
    $pkg = Join-Path $catDir 'osd-read.nupkg'
    $w11old = New-CatFile '26200.8653.260606-0206.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/filestreamingservice/files/o/26200.8653.esd' -Sha256 (& $sha '9')
    New-FakeOsdPackage $pkg @{ 'core/operatingsystems/26300.9711.xml' = (New-CatXml @($w11b, $w11a)); 'core/operatingsystems/26200.9457.xml' = (New-CatXml @($w11a, $evil, $noSha)); 'core/operatingsystems/26200.8653.xml' = (New-CatXml @($w11old))
        'core/operatingsystems/19045.6999.xml' = (New-CatXml @($w10)); 'cache/other/26200.1.xml' = (New-CatXml @((New-CatFile '26200.1.x_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/o.esd' -Sha256 (& $sha 'e')))) }
    $o = & (Get-Module NimbusServer) { param($p) Read-NimbusOsdCatalog -Package $p -Language 'en-us' } $pkg
    $b = @($o.files | ForEach-Object { $_.build })
    $o.version -eq '26.10.16.1' -and ($b -join ',') -eq '19045.6999,26200.9457,26300.9711' -and
        (@($o.files | Where-Object { $_.build -eq '19045.6999' }))[0].family -eq 'W10' -and (@($o.files | Where-Object { $_.build -eq '26300.9711' }))[0].release -eq '26H2' -and
        @($o.files | Where-Object { $_.source -ne 'OSDCloud (OSD 26.10.16.1)' }).Count -eq 0
}
Check 'Windows catalog sources: OSDCloud first, Microsoft for each family it cannot answer, Microsoft for both when OSDCloud cannot be read' {
    $xmlPath = Join-Path $catDir 'products.xml'
    [IO.File]::WriteAllText($xmlPath, (New-CatXml @((New-CatFile '19045.3803.231204-0204.22h2_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/w10/19045.3803.esd' -Sha256 '' -Sha1 ('f' * 40)),
        (New-CatFile '26200.6584.250915-1905.25h2_ge_release_svc_refresh_CLIENTBUSINESS_VOL_x64FRE_en-us.esd' -Url 'http://dl.delivery.mp.microsoft.com/w11/26200.6584.esd' -Sha256 '' -Sha1 ('e' * 40)))))
    $cab = Join-Path $catDir 'products.cab'
    $null = & "$env:SystemRoot\System32\makecab.exe" $xmlPath $cab 2>&1
    $w11Only = Join-Path $catDir 'osd-w11.nupkg'; New-FakeOsdPackage $w11Only @{ 'core/operatingsystems/26200.9457.xml' = (New-CatXml @($w11a)) }
    $both = Join-Path $catDir 'osd-both.nupkg'; New-FakeOsdPackage $both @{ 'core/operatingsystems/26200.9457.xml' = (New-CatXml @($w11a, $w10)) }
    $asked = New-Object System.Collections.Generic.List[string]
    $fetch = { param($u, $p) $asked.Add($u); switch -Wildcard ($u) { 'https://osd/w11only' { Copy-Item $w11Only $p } 'https://osd/both' { Copy-Item $both $p } 'https://osd/down' { throw 'The remote name could not be resolved' } 'https://ms/*' { Copy-Item $cab $p } } }.GetNewClosure()
    $ms = [ordered]@{ W11 = 'https://ms/w11'; W10 = 'https://ms/w10' }
    $run1 = & (Get-Module NimbusServer) { param($u, $m, $f, $d) Get-NimbusWindowsCatalog -WorkDir $d -OsdPackageUrl $u -Microsoft $m -Fetch $f } 'https://osd/w11only' $ms $fetch $catDir
    $asked1 = @($asked); $asked.Clear()
    $run2 = & (Get-Module NimbusServer) { param($u, $m, $f, $d) Get-NimbusWindowsCatalog -WorkDir $d -OsdPackageUrl $u -Microsoft $m -Fetch $f } 'https://osd/down' $ms $fetch $catDir
    $asked.Clear()
    $run3 = & (Get-Module NimbusServer) { param($u, $m, $f, $d) Get-NimbusWindowsCatalog -WorkDir $d -OsdPackageUrl $u -Microsoft $m -Fetch $f } 'https://osd/both' $ms $fetch $catDir
    $asked3 = @($asked)
    $w11From1 = @($run1.files | Where-Object { $_.family -eq 'W11' }); $w10From1 = @($run1.files | Where-Object { $_.family -eq 'W10' })
    $run1.sources.W11 -eq 'OSDCloud (OSD 26.10.16.1)' -and $run1.sources.W10 -eq 'Microsoft (Media Creation Tool catalog)' -and $run1.osdVersion -eq '26.10.16.1' -and
        ($w11From1 | ForEach-Object { $_.build }) -join ',' -eq '26200.9457' -and @($w10From1 | Where-Object { $_.build -eq '19045.3803' -and $_.source -like 'Microsoft*' }).Count -ge 1 -and
        $asked1 -notcontains 'https://ms/w11' -and $asked1 -contains 'https://ms/w10' -and -not $run1.errors.Count -and
        $run2.sources.W11 -like 'Microsoft*' -and $run2.sources.W10 -like 'Microsoft*' -and @($run2.errors | Where-Object { $_ -like 'OSDCloud catalog: *could not be resolved*' }).Count -eq 1 -and $null -eq $run2.osdVersion -and
        $run3.sources.W11 -like 'OSDCloud*' -and $run3.sources.W10 -like 'OSDCloud*' -and @($asked3 | Where-Object { $_ -like 'https://ms/*' }).Count -eq 0 -and
        -not (Get-ChildItem $catDir -Directory -Filter 'osdcat-*') -and -not (Get-ChildItem $catDir -Directory -Filter 'wincat-*')
}
Check 'Worker: a failing build is answered failed, and the next request still runs' {
    $q1 = New-Request -Version '0.6.2'; $q2 = New-Request -Version '0.6.3'
    $env:NIMBUS_FAKE_BUILD_FAIL = '1'
    try { Send-Request $q1; Invoke-NimbusServerCycle $ctx } finally { Remove-Item Env:\NIMBUS_FAKE_BUILD_FAIL }
    Send-Request $q2; Invoke-NimbusServerCycle $ctx
    (Get-Result $q1.id).message -like '*oscdimg ended with code 5*' -and (Get-Result $q2.id).state -eq 'done' -and -not (Test-Path (Join-Path $ctx.Workspace 'Builds\0.6.2'))
}
Check 'Worker: a version already in Azure is refused before building, nothing overwritten' {
    $before = (@((Get-Result $first.id).result.bootImage.media) | Where-Object bootSigning -eq '2023').iso
    $q = New-Request -Version '0.6.1'
    Send-Request $q
    Invoke-NimbusServerCycle $ctx
    $r = Get-Result $q.id
    $r.state -eq 'failed' -and $r.message -like '*already published*' -and (Save-LabBlob $before.blob) -eq $before.sha256
}
Check 'Worker: an answered request is never run twice' {
    $count = @(Get-ChildItem (Join-Path $ctx.Workspace 'Builds') -Directory).Count
    $stamp = (Get-Result $first.id).updated
    Invoke-NimbusServerCycle $ctx
    @(Get-ChildItem (Join-Path $ctx.Workspace 'Builds') -Directory).Count -eq $count -and (Get-Result $first.id).updated -eq $stamp
}
Check 'Worker: ServiceNow''s signed boot image states reach the console; a forged state file is ignored' {
    Send-Text $sasReq 'state/boot-images.json' (New-Envelope @{ bootImages = @(@{ version = '0.6.1'; state = 'active' }, @{ version = '0.6.3'; state = 'waiting-approval' }) })
    Invoke-NimbusServerCycle $ctx
    $good = @(([IO.File]::ReadAllText((Join-Path $ctx.Workspace 'state.json')) | ConvertFrom-Json).bootImages)
    Send-Text $sasReq 'state/boot-images.json' (New-Envelope @{ bootImages = @(@{ version = '0.6.1'; state = 'retired' }) } $evilKey)
    Invoke-NimbusServerCycle $ctx
    $after = @(([IO.File]::ReadAllText((Join-Path $ctx.Workspace 'state.json')) | ConvertFrom-Json).bootImages)
    ($good | Where-Object version -eq '0.6.1').state -eq 'active' -and ($after | Where-Object version -eq '0.6.1').state -eq 'active' -and
        @(Get-Content (Get-ChildItem (Join-Path $ctx.Workspace 'Logs') -Filter 'worker-*.log' | Select-Object -First 1).FullName | Where-Object { $_ -like '*Ignored state/boot-images.json*does not match*' }).Count -ge 1
}
Check 'Worker: a publish-engine request uploads the engine; the result carries its manifest hash' {
    $q = New-Request 'publish-engine'
    Send-Request $q
    Invoke-NimbusServerCycle $ctx
    $e = (Get-Result $q.id).result.engine
    $engineVersion = ([IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json).version
    $e.version -eq $engineVersion -and (Save-LabBlob $e.manifestBlob) -eq $e.manifestSha256
}
Check 'Diagnostics: a signed request writes the report for ServiceNow, with no secrets in it' {
    Write-NimbusServerLog 'Test line with https://example.blob.core.windows.net/c/x?sv=2021-08-06&sig=SECRETSIG123 and Bearer abc.def.ghi'
    $q = New-Request 'diagnostics'
    Send-Request $q
    Invoke-NimbusServerCycle $ctx
    $text = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME-diagnostics.json"
    $d = $text | ConvertFrom-Json
    $sig = [regex]::Match($sasReq, 'sig=([^&]+)').Groups[1].Value
    (Get-Result $q.id).state -eq 'done' -and $d.osd.pinned -eq $pins.OsdVersion -and $d.adk.state -and @($d.checks).Count -ge 5 -and @($d.logs).Count -ge 1 -and
        $text -match 'SAS removed' -and $text -notmatch 'SECRETSIG123' -and $text -notmatch 'abc\.def\.ghi' -and -not $text.Contains($sig) -and -not $text.Contains([Uri]::UnescapeDataString($sig))
}
Check 'Diagnostics: Setup that stops leaves the report for IT' {
    $before = (Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME-diagnostics.json" | ConvertFrom-Json).generated
    $answers = @{ installDir = ''; config = (New-TestConfig); secrets = $secrets } | ConvertTo-Json -Depth 8
    # As NimbusServer.exe runs it: the answers on standard input, hidden.
    [IO.File]::WriteAllText("$run\answers-fail.json", $answers)
    $p2 = Start-Process "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList ('-NoProfile -ExecutionPolicy Bypass -File "{0}" -Task install' -f (Join-Path $repo 'server\Invoke-NimbusServerTask.ps1')) `
        -RedirectStandardInput "$run\answers-fail.json" -RedirectStandardOutput "$run\task-out.txt" -RedirectStandardError "$run\task-err.txt" -Wait -PassThru -WindowStyle Hidden
    $code = $p2.ExitCode
    $out = @(Get-Content "$run\task-out.txt") + @(Get-Content "$run\task-err.txt")
    $d = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME-diagnostics.json" | ConvertFrom-Json
    $ok = $code -eq 1 -and [bool]($out -match '^##error') -and [bool]($out -match 'Diagnostics for IT written') -and $d.reason -like 'Setup stopped: installDir and workspace are required*' -and $d.generated -ne $before
    if (-not $ok) { throw ('code {0}; output: {1}; reason: {2}; generated {3} (before {4})' -f $code, (($out | Select-Object -Last 3) -join ' / '), $d.reason, $d.generated, $before) }
    $ok
}
Check 'Worker: a request cut off by a stopped service is answered failed when it starts again' {
    $q = New-Request -Version '0.6.5'
    $ctx.State.current = [ordered]@{ id = $q.id; number = $q.number; kind = $q.kind; title = $q.title; requestedBy = $q.requestedBy; requestedAt = $q.requestedAt; started = [datetime]::UtcNow.ToString('o') }
    Save-NimbusServerState $ctx
    $ctx2 = New-NimbusServerContext; $ctx2.BuildScript = $fake
    Invoke-NimbusServerCycle $ctx2
    $script:ctx = $ctx2
    (Get-Result $q.id).message -like 'Interrupted*'
}
Check 'Worker: without list permission on the requests link, the console says so and nothing crashes' {
    $noList = (& node $storage $ToolsDir "srv-req-$t" 'rw' 60)
    $keep = $ctx.Secrets.requestsSas
    $ctx.Secrets.requestsSas = $noList
    try {
        Invoke-NimbusServerCycle $ctx
        $s = [IO.File]::ReadAllText((Join-Path $ctx.Workspace 'state.json')) | ConvertFrom-Json
        (-not $s.channel.ok) -and (@($s.azure.links) | Where-Object container -eq 'requests').text -like '*no list permission*'
    } finally { $ctx.Secrets.requestsSas = $keep }
}
Check 'Worker: back to a good link, it reads requests again on the next turn' {
    Invoke-NimbusServerCycle $ctx
    ([IO.File]::ReadAllText((Join-Path $ctx.Workspace 'state.json')) | ConvertFrom-Json).channel.ok
}
Check 'Worker: a link about to expire is logged as a warning once a day, and shown amber' {
    $ctx.Secrets.mediaSas = Set-SasParam $sasMedia 'se' ([datetime]::UtcNow.AddDays(3).AddHours(2).ToString('yyyy-MM-ddTHH:mm:ssZ'))
    try {
        Invoke-NimbusServerCycle $ctx; Invoke-NimbusServerCycle $ctx
        $s = [IO.File]::ReadAllText((Join-Path $ctx.Workspace 'state.json')) | ConvertFrom-Json
        $warned = @(Get-Content (Get-ChildItem (Join-Path $ctx.Workspace 'Logs') -Filter 'worker-*.log' | Select-Object -First 1).FullName | Where-Object { $_ -like '*WARN*boot media expires in 3 days*' })
        (@($s.azure.links | Where-Object container -eq 'media')[0].state -eq 'warn') -and $warned.Count -eq 1
    } finally { $ctx.Secrets.mediaSas = $sasMedia }
}
Check 'Windows image: the newest cumulative by build (never a preview, dynamic or ARM64), the newest month of .NET, none when the base is current' {
    $row = { param($t, $d) [pscustomobject]@{ Title = $t; LastUpdated = [datetime]$d; Guid = [guid]::NewGuid().ToString(); SizeInBytes = 100MB } }
    $w11 = 'Windows 11, version 25H2'
    $rows = @(
        (& $row '2026-09 Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5124008) (26200.9445)' '2026-09-08'),
        (& $row '2026-09 Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5129195) (26200.9457)' '2026-09-14'),
        (& $row '2026-09 Cumulative Update Preview for Windows 11, version 25H2 for x64-based Systems (KB5130000) (26200.9500)' '2026-09-23'),
        (& $row '2026-09 Dynamic Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5130001) (26200.9501)' '2026-09-23'),
        (& $row '2026-09 Cumulative Update for Windows 11, version 25H2 for arm64-based Systems (KB5129195) (26200.9457)' '2026-09-14'),
        (& $row '2026-09 Cumulative Update for Windows 11, version 24H2 for x64-based Systems (KB5129195) (26100.9457)' '2026-09-14'),
        (& $row '2026-09 Cumulative Update for .NET Framework 3.5 and 4.8.1 for Windows 11, version 25H2 for x64 (KB5126052)' '2026-09-08'),
        (& $row '2026-08 Cumulative Update for .NET Framework 3.5 and 4.8.1 for Windows 11, version 25H2 for x64 (KB5120708)' '2026-08-11'))
    $a = Select-NimbusCatalogUpdates -OsName $w11 -Rows $rows -BaseBuild '26200.6584'
    $b = Select-NimbusCatalogUpdates -OsName $w11 -Rows $rows -BaseBuild '26200.9457'
    $w10 = 'Windows 10 Version 22H2'
    $r10 = @(
        (& $row '2026-09 Cumulative Update for Windows 10 Version 22H2 for x64-based Systems (KB5122878)' '2026-09-08'),
        (& $row '2026-09 Cumulative Update for Windows 10 Version 22H2 for x64-based Systems (KB5129236)' '2026-09-14'),
        (& $row '2026-09 Cumulative Update for .NET Framework 3.5 and 4.8 for Windows 10 Version 22H2 for x64 (KB5126046)' '2026-09-08'),
        (& $row '2026-09 Cumulative Update for .NET Framework 3.5, 4.8 and 4.8.1 for Windows 10 Version 22H2 for x64 (KB5126146)' '2026-09-08'))
    $c = Select-NimbusCatalogUpdates -OsName $w10 -Rows $r10 -BaseBuild '19045.3803'
    $a.lcu.kb -eq 'KB5129195' -and $a.lcu.build -eq '26200.9457' -and (@($a.dotnet.kb) -join ',') -eq 'KB5126052' -and
        $null -eq $b.lcu -and $c.lcu.kb -eq 'KB5129236' -and @($c.dotnet).Count -eq 2 -and
        (Get-NimbusCatalogOsName 'W10' 'W10 22H2') -eq $w10 -and (Get-NimbusCatalogOsName 'W11' '25H2') -eq $w11
}
Check 'Windows image: DISM is waited on; a package that does not apply is allowed where asked, any other failure throws with what DISM said' {
    $fake = Join-Path $run 'fake-dism.cmd'
    Set-Content $fake "@echo Error: %1`r`n@echo The operation did not complete.`r`n@exit /b %1" -Encoding ASCII
    $na = Invoke-NimbusDism @('-2146498530') -Dism $fake -OkCodes @(0, -2146498530)
    $ok = Invoke-NimbusDism @('0') -Dism $fake
    $na -eq -2146498530 -and $ok -eq 0 -and (Throws { Invoke-NimbusDism @('5') -Dism $fake } '*0x00000005*did not complete*')
}
# A stand-in for Microsoft's ESD, the Update Catalog's files and DISM: blobs in Azurite, named and hashed like the real ones.
$esdBytes = [Text.Encoding]::UTF8.GetBytes(('windows esd ' * 50000))
Send-NimbusBlob -ContainerSasUrl $sasMedia -BlobPath 'lab/ms/26200.6584.esd' -Bytes $esdBytes | Out-Null
$hashOf = { param($b, $a = 'SHA256') ([BitConverter]::ToString(([Security.Cryptography.HashAlgorithm]::Create($a)).ComputeHash($b)) -replace '-', '').ToLowerInvariant() }
$msu = @{}
foreach ($kb in 'kb5043080', 'kb5129195', 'kb5126052') {
    $bytes = [Text.Encoding]::UTF8.GetBytes(("$kb " * 20000)); $name = "windows11.0-$kb-x64_$(& $hashOf $bytes 'SHA1').msu"
    Send-NimbusBlob -ContainerSasUrl $sasMedia -BlobPath "lab/catalog/$name" -Bytes $bytes | Out-Null
    $msu[$kb] = Get-NimbusBlobUrl -ContainerSasUrl $sasMedia -BlobPath "lab/catalog/$name"
}
$labRows = @(
    [pscustomobject]@{ Title = '2026-09 Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5129195) (26200.9457)'; LastUpdated = [datetime]'2026-09-14'; Guid = 'lcu'; SizeInBytes = 5GB },
    [pscustomobject]@{ Title = '2026-09 Cumulative Update for .NET Framework 3.5 and 4.8.1 for Windows 11, version 25H2 for x64 (KB5126052)'; LastUpdated = [datetime]'2026-09-08'; Guid = 'net'; SizeInBytes = 92MB })
$script:built = New-Object System.Collections.Generic.List[object]
$script:labRowsNow = $labRows
$ctx.ImageHooks = @{
    Search = { param($q) $script:labRowsNow }
    Links = { param($g) if ($g -eq 'lcu') { $msu.kb5043080; $msu.kb5129195 } else { $msu.kb5126052 } }
    Builder = { param($b)
        $script:built.Add(@{ Lcu = $b.Lcu; DotNet = @($b.DotNet); EsdThere = (Test-Path $b.Esd); Checkpoint = @(Get-ChildItem (Split-Path $b.Lcu) -Filter '*kb5043080*').Count })
        $f = Join-Path $b.WorkDir 'final.wim'; [IO.File]::WriteAllText($f, 'a pre-patched windows image')
        [pscustomobject]@{ Path = $f; BaseBuild = '26200.6584'; Build = '26200.9457'; Applied = @($b.Lcu) + @($b.DotNet); Minutes = [ordered]@{ lcu = 30 } } }
}
$imgParams = [ordered]@{ family = 'W11'; release = '25H2'; imageName = 'Windows 11 Enterprise'; language = 'en-us'; baseBuild = '26200.6584'; currentBuild = ''
    sourceUrl = (Get-NimbusBlobUrl -ContainerSasUrl $sasMedia -BlobPath 'lab/ms/26200.6584.esd'); sourceSha256 = (& $hashOf $esdBytes) }
Check 'Windows image: a request downloads and checks the ESD and updates (checkpoint beside the update), builds, uploads the WIM and its manifest, and answers the image' {
    $q = New-Request 'build-windows-image' -Extra @{ params = $imgParams }
    Send-Request $q; Invoke-NimbusServerCycle $ctx
    $r = Get-Result $q.id; $i = $r.result.image; $b = $script:built[0]
    $wimSha = & $hashOf ([Text.Encoding]::UTF8.GetBytes('a pre-patched windows image'))
    if ($r.state -ne 'done') { throw "$($r.state): $($r.message)" }
    Write-Host ("  image: {0} {1} {2} sha {3} lab {4} updates {5}; built: lcu {6} checkpoint {7} dotnet {8} esd {9}" -f $i.build, $i.baseBuild, $i.blobPath, ($i.sha256 -eq $wimSha), ((Save-LabBlob $i.blobPath) -eq $wimSha), (@($i.updates.kb) -join ','), $b.Lcu, $b.Checkpoint, @($b.DotNet).Count, $b.EsdThere)
    $r.state -eq 'done' -and $i.build -eq '26200.9457' -and $i.baseBuild -eq '26200.6584' -and $i.blobPath -eq "windows/25H2/26200.9457/Nimbus-Windows-25H2-26200.9457-Enterprise-en-us-$((Get-Date).ToUniversalTime().ToString('yyyyMMdd')).wim" -and
        $i.sha256 -eq $wimSha -and (Save-LabBlob $i.blobPath) -eq $wimSha -and (@($i.updates.kb) -join ',') -eq 'KB5129195,KB5126052' -and
        $b.EsdThere -and $b.Lcu -like '*kb5129195*' -and $b.Checkpoint -eq 1 -and @($b.DotNet).Count -eq 1 -and
        (Test-NimbusBlobExists -ContainerSasUrl $sasMedia -BlobPath "$($i.blobPath).json") -and -not (Test-Path (Join-Path $ctx.Workspace 'WindowsImage'))
}
Check 'Windows image: nothing is built when this month''s update is already in the newest image (currentBuild, or a manifest in Azure); never a blob replaced' {
    $copy = { $c = [ordered]@{}; foreach ($k in $imgParams.Keys) { $c[$k] = $imgParams[$k] }; $c }
    $p1 = & $copy; $p1.currentBuild = '26200.9457'
    $known = New-Request 'build-windows-image' -Extra @{ params = $p1 }
    $viaManifest = New-Request 'build-windows-image' -Extra @{ params = (& $copy) }
    foreach ($r in $known, $viaManifest) { Send-Request $r; Invoke-NimbusServerCycle $ctx }
    $a = Get-Result $known.id; $m = Get-Result $viaManifest.id
    # A newer update the same day: a second WIM under a new name beside the first, which stays as it was.
    $script:labRowsNow = @([pscustomobject]@{ Title = '2026-10 Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5131000) (26200.9600)'; LastUpdated = [datetime]'2026-10-13'; Guid = 'lcu'; SizeInBytes = 5GB })
    $p2 = & $copy; $p2.currentBuild = '26200.9457'
    $newer = New-Request 'build-windows-image' -Extra @{ params = $p2 }
    # (The stand-in build always says 26200.9457, so the new WIM lands beside the first: it must get its own name.)
    $first = @(Get-NimbusBlobNames -ContainerSasUrl $sasMedia -Prefix 'windows/25H2/26200.9457/' | Where-Object { $_ -like '*.wim' })
    Send-Request $newer; Invoke-NimbusServerCycle $ctx
    $n = Get-Result $newer.id
    $after = @(Get-NimbusBlobNames -ContainerSasUrl $sasMedia -Prefix 'windows/25H2/26200.9457/' | Where-Object { $_ -like '*.wim' })
    $a.state -eq 'done' -and $a.result.unchanged.build -eq '26200.9457' -and $a.message -like 'No new updates since 26200.9457*' -and
        $m.state -eq 'done' -and $m.result.unchanged.build -eq '26200.9457' -and $m.result.unchanged.kb -eq 'KB5129195' -and
        $n.state -eq 'done' -and $first.Count -eq 1 -and $after.Count -eq 2 -and $n.result.image.blobPath -notin $first -and $n.result.image.blobPath -in $after -and $script:built.Count -eq 2
}
Check 'Windows image: a wrong ESD hash fails and leaves nothing behind; a request without a hash is refused' {
    $script:labRowsNow = @([pscustomobject]@{ Title = '2026-11 Cumulative Update for Windows 11, version 25H2 for x64-based Systems (KB5132000) (26200.9800)'; LastUpdated = [datetime]'2026-11-10'; Guid = 'lcu'; SizeInBytes = 5GB })
    $badParams = [ordered]@{}; foreach ($k in $imgParams.Keys) { $badParams[$k] = $imgParams[$k] }; $badParams.sourceSha256 = ('0' * 64)
    $bad = New-Request 'build-windows-image' -Extra @{ params = $badParams }
    $none = New-Request 'build-windows-image' -Extra @{ params = [ordered]@{ release = '25H2'; imageName = 'Windows 11 Enterprise'; sourceUrl = $imgParams.sourceUrl } }
    foreach ($r in $bad, $none) { Send-Request $r; Invoke-NimbusServerCycle $ctx }
    (Get-Result $bad.id).state -eq 'failed' -and (Get-Result $bad.id).message -like '*does not match*' -and $script:built.Count -eq 2 -and
        (Get-Result $none.id).state -eq 'failed' -and (Get-Result $none.id).message -like '*no hash*' -and -not (Test-Path (Join-Path $ctx.Workspace 'WindowsImage'))
}
$ctx.ImageHooks = $null
Check 'Workspace: only the newest local builds are kept (Azure keeps all); a day-old unfinished build goes too' {
    $stale = New-Item -ItemType Directory -Force -Path (Join-Path $ctx.Workspace 'Builds\0.0.1')
    $stale.LastWriteTime = (Get-Date).AddDays(-2)
    $ctx.Config.boot.keepImages = 1
    Invoke-NimbusServerCleanup $ctx
    $left = @(Get-ChildItem (Join-Path $ctx.Workspace 'Builds') -Directory)
    $left.Count -eq 1 -and $left[0].Name -eq @(Get-NimbusLocalBuilds $ctx.Workspace)[0].version -and
        (Test-NimbusBlobExists -ContainerSasUrl $sasMedia -BlobPath 'boot/0.6.1/lab-2023/Nimbus-Boot-0.6.1-lab-2023.json')
}
Check 'Worker process: starts, reports itself, and stops cleanly on a stop request' {
    $ws = $ctx.Workspace
    $p = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -WindowStyle Hidden -PassThru `
        -ArgumentList ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}"' -f (Join-Path $repo 'server\Invoke-NimbusServerWorker.ps1'))
    $up = $false
    for ($i = 0; $i -lt 60 -and -not $up; $i++) { Start-Sleep 1; try { $up = ([IO.File]::ReadAllText("$ws\state.json") | ConvertFrom-Json).service.pid -eq $p.Id } catch { } }
    Set-Content "$ws\stop.request" 'stop'
    $gone = $p.WaitForExit(30000)
    $s = [IO.File]::ReadAllText("$ws\state.json") | ConvertFrom-Json
    $up -and $gone -and $s.service.stopped -and -not (Test-Path "$ws\stop.request")
}
#endregion

#region The HTTP boot answer (UEFI HTTP boot clients only, never PXE)
# A DHCP request as firmware sends it: edk2's HTTP boot Discover (vendor class HTTPClient, architecture 16, NII, UUID), or SCCM's
# PXE clients (PXEClient, architecture 7).
function New-TestDhcp([string] $VendorClass = 'HTTPClient:Arch:00016:UNDI:003016', [int] $Arch = 16, [int] $Type = 1, [string] $Relay = '0.0.0.0', [int] $Op = 1) {
    $b = New-Object byte[] 240
    $b[0] = $Op; $b[1] = 1; $b[2] = 6
    $b[4] = 0xDE; $b[5] = 0xAD; $b[6] = 0xBE; $b[7] = 0xEF; $b[10] = 0x80
    [Array]::Copy(([Net.IPAddress]::Parse($Relay)).GetAddressBytes(), 0, $b, 24, 4)
    [Array]::Copy([byte[]](0x52, 0x54, 0x00, 0x12, 0x34, 0x56), 0, $b, 28, 6)
    $b[236] = 99; $b[237] = 130; $b[238] = 83; $b[239] = 99
    $o = New-Object 'System.Collections.Generic.List[byte]'
    $o.AddRange([byte[]](53, 1, $Type))
    $vc = [Text.Encoding]::ASCII.GetBytes($VendorClass); $o.Add(60); $o.Add([byte]$vc.Count); $o.AddRange($vc)
    if ($Arch -ge 0) { $o.AddRange([byte[]](93, 2, [byte]($Arch -shr 8), [byte]($Arch -band 255))) }
    $o.AddRange([byte[]](94, 3, 1, 3, 16))
    $o.AddRange([byte[]](97, 17, 0)); $o.AddRange([byte[]](1..16))
    $o.AddRange([byte[]](55, 4, 1, 3, 6, 67)); $o.Add(255)
    return [byte[]]($b + $o.ToArray())
}
$hbLink = 'https://examplenimbusboot.blob.core.windows.net/nimbus-boot/2023/BOOTX64.EFI'
$hbIp = [Net.IPAddress]::Parse('10.20.30.40')

Check 'HTTP boot answer: a UEFI HTTP boot Discover is read (type, vendor class, architecture, relay, hardware address); a cut or foreign packet is not a packet' {
    $p = ConvertFrom-NimbusDhcpPacket (New-TestDhcp -Relay '10.1.2.1')
    $short = New-TestDhcp; $short = [byte[]]$short[0..120]
    $cut = New-TestDhcp; $cut = [byte[]]$cut[0..245]
    $p.op -eq 1 -and $p.messageType -eq 1 -and $p.vendorClass -eq 'HTTPClient:Arch:00016:UNDI:003016' -and $p.arch -eq 16 -and $p.giaddr.ToString() -eq '10.1.2.1' -and
        $p.chaddr[0] -eq 0x52 -and $p.chaddr[5] -eq 0x56 -and $p.options[97].Count -eq 17 -and
        $null -eq (ConvertFrom-NimbusDhcpPacket $short) -and $null -eq (ConvertFrom-NimbusDhcpPacket $cut) -and $null -eq (ConvertFrom-NimbusDhcpPacket ([byte[]](1..240)))
}
Check 'HTTP boot answer: only an x64 UEFI HTTP boot Discover is answered; PXE (SCCM''s), another architecture, a Request or a reply never are' {
    (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp))) -and
        (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -Arch -1))) -and
        -not (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -VendorClass 'PXEClient:Arch:00007:UNDI:003016' -Arch 7))) -and
        -not (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -VendorClass 'PXEClient:Arch:00016:UNDI:003016' -Arch 16))) -and
        -not (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -VendorClass 'HTTPClient:Arch:00019:UNDI:003016' -Arch 19))) -and
        -not (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -Type 3))) -and
        -not (Test-NimbusHttpBootDiscover (ConvertFrom-NimbusDhcpPacket (New-TestDhcp -Op 2))) -and -not (Test-NimbusHttpBootDiscover $null)
}
Check 'HTTP boot answer: the offer is a proxy offer (no address) with the request''s transaction, relay and hardware address, HTTPClient and the link; it reads back as one' {
    $req = ConvertFrom-NimbusDhcpPacket (New-TestDhcp -Relay '10.1.2.1')
    $o = New-NimbusHttpBootOffer $req $hbLink $hbIp
    $back = ConvertFrom-NimbusDhcpPacket $o
    $file = [Text.Encoding]::ASCII.GetString($o, 108, 128).TrimEnd([char]0)
    $back.op -eq 2 -and $back.messageType -eq 2 -and (-join ($back.xid | ForEach-Object { $_.ToString('x2') })) -eq 'deadbeef' -and $back.flags[0] -eq 0x80 -and
        (-join ($o[16..19])) -eq '0000' -and (New-Object Net.IPAddress (, [byte[]]$o[20..23])).ToString() -eq '10.20.30.40' -and $back.giaddr.ToString() -eq '10.1.2.1' -and
        $back.chaddr[5] -eq 0x56 -and $back.vendorClass -eq 'HTTPClient' -and [Text.Encoding]::ASCII.GetString($back.options[67]) -eq $hbLink -and $file -eq $hbLink -and
        (New-Object Net.IPAddress (, [byte[]]$back.options[54])).ToString() -eq '10.20.30.40' -and $back.options[97].Count -eq 17 -and
        (Throws { New-NimbusHttpBootOffer $req ('https://x.test/' + ('a' * 260)) $hbIp } '*255 characters*') -and (Throws { New-NimbusHttpBootOffer $req 'tftp://x/boot.efi' $hbIp } '*http or https URL*')
}
Check 'HTTP boot answer: a relayed request is answered through its relay (giaddr, server port); one on this subnet by broadcast to the client port' {
    $r = Get-NimbusHttpBootAnswer (New-TestDhcp -Relay '10.1.2.1') $hbLink $hbIp
    $d = Get-NimbusHttpBootAnswer (New-TestDhcp) $hbLink $hbIp
    $x = Get-NimbusHttpBootAnswer (New-TestDhcp -VendorClass 'PXEClient:Arch:00007:UNDI:003016' -Arch 7 -Relay '10.1.2.1') $hbLink $hbIp
    $r.Address.ToString() -eq '10.1.2.1' -and $r.Port -eq 67 -and $r.Relay -eq '10.1.2.1' -and $r.Client -eq '52:54:00:12:34:56' -and
        $d.Address.Equals([Net.IPAddress]::Broadcast) -and $d.Port -eq 68 -and $null -eq $x
}
Check 'HTTP boot answer: over real UDP (loopback) an HTTP boot Discover gets the offer back through its relay, a PXE Discover gets nothing; a port already in use is refused, not taken' {
    $listen = 16767; $relay = 16768
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript({ param($m, $l, $p, $r) Import-Module $m; Invoke-NimbusHttpBootLoop -Link $l -ServerIp '127.0.0.1' -Port $p -RelayPort $r -MaxSeconds 25 }).AddArgument((Join-Path $repo 'server\NimbusServer.psm1')).AddArgument($hbLink).AddArgument($listen).AddArgument($relay)
    $h = $ps.BeginInvoke()
    $c = New-Object Net.Sockets.UdpClient (New-Object Net.IPEndPoint ([Net.IPAddress]::Loopback), $relay)
    $c.Client.ReceiveTimeout = 3000
    try {
        Start-Sleep -Seconds 3
        $to = New-Object Net.IPEndPoint ([Net.IPAddress]::Loopback), $listen
        $req = New-TestDhcp -Relay '127.0.0.1'; [void]$c.Send($req, $req.Count, $to)
        $from = New-Object Net.IPEndPoint ([Net.IPAddress]::Any), 0
        $got = $null; try { $got = ConvertFrom-NimbusDhcpPacket ($c.Receive([ref]$from)) } catch { }
        $pxe = New-TestDhcp -VendorClass 'PXEClient:Arch:00007:UNDI:003016' -Arch 7 -Relay '127.0.0.1'; [void]$c.Send($pxe, $pxe.Count, $to)
        $none = $false; try { [void]$c.Receive([ref]$from) } catch [Net.Sockets.SocketException] { $none = $true }
        $busy = New-Object Net.Sockets.UdpClient; $busy.Client.ExclusiveAddressUse = $true; $busy.Client.Bind((New-Object Net.IPEndPoint ([Net.IPAddress]::Any), 16769))
        $refused = Throws { Invoke-NimbusHttpBootLoop -Link $hbLink -ServerIp '127.0.0.1' -Port 16769 -MaxSeconds 2 } '*16769 is in use*'
        $busy.Close()
        $got -and $got.messageType -eq 2 -and [Text.Encoding]::ASCII.GetString($got.options[67]) -eq $hbLink -and $none -and $refused
    }
    finally { $c.Close(); $ps.Stop(); $ps.Dispose() }
}
Check 'HTTP boot answer: off by default; the worker starts it beside its loop only when the settings turn it on with a valid link' {
    $cfg = New-NimbusServerConfig
    $src = [IO.File]::ReadAllText((Join-Path $repo 'server\NimbusServer.psm1'))
    $w = [regex]::Match($src, '(?s)function Start-NimbusServerWorker.*?\n}').Value
    $off = Start-NimbusHttpBootAnswer @{ Config = $cfg; Workspace = $env:TEMP }
    $cfg.httpBoot.enabled = $true; $cfg.httpBoot.link = 'tftp://x/boot.efi'
    $badLink = Start-NimbusHttpBootAnswer @{ Config = $cfg; Workspace = $env:TEMP }
    -not (New-NimbusServerConfig).httpBoot.enabled -and $null -eq $off -and $null -eq $badLink -and
        $w.IndexOf('Start-NimbusHttpBootAnswer $ctx') -gt 0 -and $w.IndexOf('Start-NimbusHttpBootAnswer $ctx') -lt $w.IndexOf('while (-not (Test-Path $stop))')
}
#endregion

Remove-Item Env:\NIMBUS_SERVER_CONFIG_DIR
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if (-not $failed) { Remove-Item -LiteralPath $run -Recurse -Force -ErrorAction SilentlyContinue }
if ($failed) { exit 1 }
