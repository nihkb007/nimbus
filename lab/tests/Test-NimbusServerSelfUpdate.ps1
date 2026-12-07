#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Nimbus Server updating itself through GitHub, end to end on this machine: installs a lab build
    labelled with an older version (Build-NimbusServer.ps1 -LabVersion), makes sure a lab release
    (tag server-lab-v<version>, which real servers ignore) carries the newer signed kit, presses
    Update Now as the console does, and checks the new version is downloaded, verified, swapped in,
    running and reporting, with the old one kept. Then uninstalls. Uses the GitHub CLI's own sign-in
    as the read-only token for this lab install only. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusServerSelfUpdate.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -ToolsDir C:\Users\you\Documents\Nimbus\Build\tools\azurite -OldKit C:\Users\you\Documents\Nimbus\Build\server-lab\NimbusServer-0.1.0 -NewZip C:\Users\you\Documents\Nimbus\Build\server\NimbusServer-0.1.1.zip
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $ToolsDir,
    [Parameter(Mandatory)] [string] $OldKit,
    [Parameter(Mandatory)] [string] $NewZip,
    [string] $Repo = 'your-account/nimbus'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $root 'lab\testloop\NimbusLab.psm1') -Force
Import-Module (Join-Path $root 'connector\NimbusPublish.psm1') -Force
$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
    Write-Host ('{0} {1}{2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $Name, $(if ($detail) { ": $detail" } else { '' }))
}
function Step([string] $t) { Write-Host "[$((Get-Date).ToString('HH:mm:ss'))] $t" }
$newVersion = [regex]::Match((Split-Path $NewZip -Leaf), '(\d+\.\d+\.\d+)').Value
$oldVersion = [regex]::Match((Split-Path $OldKit -Leaf), '(\d+\.\d+\.\d+)').Value
$tag = "server-lab-v$newVersion"

#region Lab: Azurite links, a ServiceNow signing key, the lab release on GitHub
$certs = Join-Path $LabDir 'certs'
Initialize-NimLabTrust -CertFile (Join-Path $certs 'nimbus-lab.cer')
$env:NODE_EXTRA_CA_CERTS = Join-Path $certs 'nimbus-lab.pem'
if (-not (Get-NetTCPConnection -LocalPort 10000 -State Listen -ErrorAction SilentlyContinue)) { throw 'Start Azurite on 10000 first (Test-NimbusServer.ps1 does)' }
$storage = Join-Path $root 'lab\azurite\lab-storage.js'
$t = Get-Date -Format 'HHmmss'
$sasMedia = (& node $storage $ToolsDir "upd-media-$t" 'racwl' 43200)
$sasReq = (& node $storage $ToolsDir "upd-req-$t" 'racwl' 43200)
$run = Join-Path $LabDir "server-selfupdate-$t"
New-Item -ItemType Directory -Force -Path $run | Out-Null
$rsa = [Security.Cryptography.RSA]::Create(2048)
$req = New-Object Security.Cryptography.X509Certificates.CertificateRequest('CN=Nimbus lab ServiceNow request signing', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
$snCert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddYears(1))
$signingCer = Join-Path $run 'servicenow-signing.cer'
[IO.File]::WriteAllBytes($signingCer, $snCert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert))
$token = (& gh auth token 2>$null | Select-Object -First 1)
if (-not $token) { throw 'The GitHub CLI is not signed in' }
# Through cmd: Windows PowerShell 5.1 stops on a native program's error output under Stop.
& cmd.exe /c "gh release view $tag -R $Repo >nul 2>&1"
if ($LASTEXITCODE -ne 0) {
    Step "Publishing the lab release $tag"
    & cmd.exe /c "gh release create $tag `"$NewZip`" -R $Repo --title `"Nimbus Server $newVersion (lab test of updates)`" --notes `"Lab test of the update channel from the test machine. Real servers look only at server-v tags and ignore this one.`" >nul 2>&1"
    if ($LASTEXITCODE -ne 0) { throw 'Could not publish the lab release' }
}
#endregion

$installDir = Join-Path $env:ProgramFiles 'Nimbus Server'
$ws = Join-Path $run 'ws'
if (Get-Service NimbusServer -ErrorAction SilentlyContinue) { throw 'Nimbus Server is already installed here; uninstall it first' }
$answers = Join-Path $run 'answers.json'
@{
    installDir = $installDir; signingCertFile = $signingCer
    config = @{ workspace = $ws; azure = @{ auth = 'sas'; account = 'devstoreaccount1'; mediaContainer = "upd-media-$t"; requestsContainer = "upd-req-$t" }
                service = @{ account = 'LocalSystem'; pollSeconds = 15; logDays = 30 }; update = @{ mode = 'notify'; tagPrefix = 'server-lab-v'; repo = $Repo }
                lab = @{ trustCertFile = (Join-Path $certs 'nimbus-lab.cer') } }
    secrets = @{ mediaSas = $sasMedia; requestsSas = $sasReq; githubToken = $token }
} | ConvertTo-Json -Depth 6 | Set-Content $answers -Encoding UTF8
$token = $null
try {
    Step "Installing the lab build labelled $oldVersion"
    $setup = (Get-ChildItem $OldKit -Filter 'NimbusServerSetup-*.exe' | Select-Object -First 1).FullName
    $p = Start-Process $setup -ArgumentList '/quiet', '/answers', "`"$answers`"", '/log', "`"$run\setup.log`"" -Wait -PassThru
    Remove-Item $answers -Force
    Check "Setup installs $oldVersion" { $p.ExitCode -eq 0 -and (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer').DisplayVersion -eq $oldVersion }
    $up = $false
    for ($i = 0; $i -lt 24 -and -not $up; $i++) { Start-Sleep 5; try { $up = ([IO.File]::ReadAllText("$ws\state.json") | ConvertFrom-Json).service.version -eq $oldVersion } catch { } }
    Check "The service runs $oldVersion" { $up }

    Step 'Check Now and Update Now, as the console runs them'
    $task = Join-Path $installDir 'app\server\Invoke-NimbusServerTask.ps1'
    $check = @('{}' | & powershell -NoProfile -ExecutionPolicy Bypass -File $task -Task update-check)
    Check "Check Now finds $newVersion on GitHub" { ($check | Where-Object { $_ -like '##result*' }) -match "Update $newVersion is available" }
    $now = @('{}' | & powershell -NoProfile -ExecutionPolicy Bypass -File $task -Task update-now)
    Check 'Update Now downloads, verifies and hands over to the updater' { ($now | Where-Object { $_ -like '##result*' }) -match "Updating to $newVersion now" }
    $status = $null
    for ($i = 0; $i -lt 60; $i++) { Start-Sleep 5; try { $status = [IO.File]::ReadAllText("$ws\Updates\update-status.json") | ConvertFrom-Json; if ($status.state -in 'done', 'rolled-back', 'failed') { break } } catch { } }
    Check "The updater swaps in $newVersion and sees it report in" { $status.state -eq 'done' -and $status.to -eq $newVersion }
    Check "Apps and features, the program and the service all say $newVersion; the previous version is kept" {
        $exe = Get-Item (Join-Path $installDir 'NimbusServer.exe')
        $sig = Get-AuthenticodeSignature $exe.FullName
        (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer').DisplayVersion -eq $newVersion -and $exe.VersionInfo.ProductVersion -like "$newVersion*" -and
            $sig.SignerCertificate.Subject -like 'CN=Nimbus Release Signing*' -and (Test-Path (Join-Path $installDir 'app.previous\server\NimbusServer.psm1')) -and
            (Get-Service NimbusServer).Status -eq 'Running' -and ([IO.File]::ReadAllText("$ws\state.json") | ConvertFrom-Json).service.version -eq $newVersion
    }
    Check 'ServiceNow sees the new version and the update result in the heartbeat' {
        $hb = $null
        for ($i = 0; $i -lt 12; $i++) { Start-Sleep 5; $x = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json"; if ($x) { $hb = $x | ConvertFrom-Json; if ($hb.version -eq $newVersion -and $hb.update.last.state -eq 'done') { break } } }
        $hb.version -eq $newVersion -and $hb.update.last.state -eq 'done'
    }
}
finally {
    Remove-Item $answers -Force -ErrorAction SilentlyContinue
    $exe = Join-Path $installDir 'NimbusServer.exe'
    if (Test-Path $exe) {
        Step 'Uninstalling (quiet)'
        $u = Start-Process $exe -ArgumentList '/uninstall', '/quiet' -Wait -PassThru
        Start-Sleep 5
        Check 'Quiet uninstall removes everything, the kept previous version too' {
            $u.ExitCode -eq 0 -and -not (Get-Service NimbusServer -ErrorAction SilentlyContinue) -and -not (Test-Path $installDir) -and -not (Test-Path (Join-Path $env:ProgramData 'Nimbus Server'))
        }
    }
}
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed"
if ($failed) { exit 1 }
