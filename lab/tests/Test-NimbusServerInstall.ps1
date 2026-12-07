#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Installs Nimbus Server on this machine from the built setup program (quietly, Local System,
    SAS links to Azurite), then checks it end to end with real builds, this script playing
    ServiceNow (it signs requests with a lab key and leaves them in the requests container):
    Apps and features, the service (delayed start, restarted by Windows after it is killed),
    encrypted sign-ins, a signed build request built by the running service (both Secure Boot
    sticks, their boot managers' signers, the ISO hashes in Azure), a forged request refused, and
    a quiet uninstall that leaves the workspace. Exit code 0 only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusServerInstall.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -ToolsDir C:\Users\you\Documents\Nimbus\Build\tools\azurite -Setup C:\Users\you\Documents\Nimbus\Build\server\NimbusServerSetup-0.1.0.exe
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $ToolsDir,
    [Parameter(Mandatory)] [string] $Setup,
    # Leaves Nimbus Server installed to look at the console afterwards.
    [switch] $KeepInstalled
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'lab\testloop\NimbusLab.psm1') -Force
Import-Module (Join-Path $repo 'connector\NimbusPublish.psm1') -Force
Import-Module (Join-Path $repo 'boot\build\NimbusEfi.psm1') -Force
$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
    Write-Host ('{0} {1}{2}' -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $Name, $(if ($detail) { ": $detail" } else { '' }))
}
function Step([string] $t) { Write-Host "[$((Get-Date).ToString('HH:mm:ss'))] $t" }

#region Lab: Azurite, SAS links, ServiceNow's signing key
$certs = Join-Path $LabDir 'certs'
$certFile = Join-Path $certs 'nimbus-lab.cer'
Initialize-NimLabTrust -CertFile $certFile
$env:NODE_EXTRA_CA_CERTS = Join-Path $certs 'nimbus-lab.pem'
if (-not (Get-NetTCPConnection -LocalPort 10000 -State Listen -ErrorAction SilentlyContinue)) { throw 'Start Azurite on 10000 first (Test-NimbusServer.ps1 does)' }
$storage = Join-Path $repo 'lab\azurite\lab-storage.js'
$t = Get-Date -Format 'HHmmss'
$sasMedia = (& node $storage $ToolsDir "inst-media-$t" 'racwl' 43200)
$sasReq = (& node $storage $ToolsDir "inst-req-$t" 'racwl' 43200)
$readMedia = (& node $storage $ToolsDir "inst-media-$t" 'rl' 43200)

$run = Join-Path $LabDir "server-install-$t"
New-Item -ItemType Directory -Force -Path $run | Out-Null
function New-LabKey([string] $Name) {
    $rsa = [Security.Cryptography.RSA]::Create(2048)
    $req = New-Object Security.Cryptography.X509Certificates.CertificateRequest("CN=$Name", $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [pscustomobject]@{ Rsa = $rsa; Cert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddDays(-1), [DateTimeOffset]::UtcNow.AddYears(2)) }
}
$snKey = New-LabKey 'Nimbus lab ServiceNow request signing'
$evilKey = New-LabKey 'Someone else'
$signingCer = Join-Path $run 'servicenow-signing.cer'
[IO.File]::WriteAllBytes($signingCer, $snKey.Cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert))
function Send-Request($Request, $Key = $snKey) {
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($Request | ConvertTo-Json -Depth 10 -Compress)))
    $sig = [Convert]::ToBase64String($Key.Rsa.SignData([Text.Encoding]::ASCII.GetBytes($payload), [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1))
    Send-NimbusBlob -ContainerSasUrl $sasReq -BlobPath "requests/$($Request.id).json" -Bytes ([Text.Encoding]::UTF8.GetBytes((@{ payload = $payload; signature = $sig } | ConvertTo-Json -Compress))) -ContentType 'application/json' | Out-Null
}
function New-Request([string] $Version) {
    [ordered]@{ id = [guid]::NewGuid().ToString('N'); number = 'NBR' + (Get-Random -Minimum 2000 -Maximum 9999); kind = 'build-boot-media'; title = 'Build boot media'
        requestedBy = 'Sam Ortiz'; requestedAt = [datetime]::UtcNow.ToString('o'); expiresAt = [datetime]::UtcNow.AddDays(1).ToString('o')
        params = [ordered]@{ version = $Version; boot = ([IO.File]::ReadAllText((Join-Path $repo 'boot\config\lab.json')) | ConvertFrom-Json) } }
}
function Get-Result([string] $Id) { $x = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "results/$Id.json"; if ($x) { $x | ConvertFrom-Json } }
function Wait-Result([string] $Id, [int] $Minutes) {
    for ($i = 0; $i -lt $Minutes * 6; $i++) { $r = Get-Result $Id; if ($r -and $r.state -in 'done', 'failed') { return $r }; Start-Sleep 10 }
    return (Get-Result $Id)
}
#endregion

$installDir = Join-Path $env:ProgramFiles 'Nimbus Server'
# The version under test, from the Setup program's name (NimbusServerSetup-<version>.exe).
$version = [regex]::Match((Split-Path $Setup -Leaf), '\d+\.\d+\.\d+').Value
$ws = Join-Path $run 'ws'
if (Get-Service NimbusServer -ErrorAction SilentlyContinue) { throw 'Nimbus Server is already installed here; uninstall it first' }
# The answers hold lab-only values (Azurite SAS links) and are deleted right after Setup.
$answers = Join-Path $run 'answers.json'
@{
    installDir = $installDir; signingCertFile = $signingCer
    config = @{ workspace = $ws; azure = @{ auth = 'sas'; account = 'devstoreaccount1'; mediaContainer = "inst-media-$t"; requestsContainer = "inst-req-$t" }
                service = @{ account = 'LocalSystem'; pollSeconds = 15; logDays = 30 }; boot = @{ signings = @('2023', '2011'); wiredDrivers = $true; keepImages = 3 }
                lab = @{ trustCertFile = $certFile } }
    secrets = @{ mediaSas = $sasMedia; requestsSas = $sasReq }
} | ConvertTo-Json -Depth 6 | Set-Content $answers -Encoding UTF8
$log = Join-Path $run 'setup.log'

try {
    Step 'Installing (quiet): ADK and OSD checks, files, ServiceNow''s certificate, template, service'
    $p = Start-Process $Setup -ArgumentList '/quiet', '/answers', "`"$answers`"", '/log', "`"$log`"" -Wait -PassThru
    Remove-Item $answers -Force
    Check 'Setup finishes quietly with exit code 0' { $p.ExitCode -eq 0 }
    Check 'Apps and features lists Nimbus Server with an uninstaller' {
        $a = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer'
        $a.DisplayName -eq 'Nimbus Server' -and $a.DisplayVersion -eq $version -and $a.UninstallString -like '*NimbusServer.exe" /uninstall' -and (Test-Path (Join-Path $installDir 'NimbusServer.exe'))
    }
    Check 'The service runs as Local System, starts automatically (delayed) and restarts on failure' {
        $s = Get-CimInstance Win32_Service -Filter "Name='NimbusServer'"
        $delayed = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\NimbusServer').DelayedAutostart -eq 1
        $s.State -eq 'Running' -and $s.StartMode -eq 'Auto' -and $s.StartName -eq 'LocalSystem' -and $delayed -and ((& sc.exe qfailure NimbusServer) -join ' ') -match 'RESTART -- Delay = 60000'
    }
    Check 'SAS links are stored encrypted; only ServiceNow''s public certificate is kept' {
        $cfgDir = Join-Path $env:ProgramData 'Nimbus Server'
        $sig = ([Uri]$sasMedia).Query
        $c = [IO.File]::ReadAllText("$cfgDir\config.json") | ConvertFrom-Json
        $kept = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList "$cfgDir\servicenow-signing.cer"
        -not ([IO.File]::ReadAllText("$cfgDir\config.json")).Contains($sig) -and -not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes("$cfgDir\secrets.dat")).Contains($sig) -and
            $c.requests.thumbprint -eq $snKey.Cert.Thumbprint -and -not $kept.HasPrivateKey
    }
    Check 'Setup run again sees the stored links as saved, with their expiry, and never prints them' {
        # Nick, 2026-10-08: an update looked like it forgot the connections. Setup now asks this first.
        $task = Join-Path $installDir 'app\server\Invoke-NimbusServerTask.ps1'
        # Input through a file: Windows PowerShell 5.1 mangles text piped into a native program.
        [IO.File]::WriteAllText("$run\stored.in", '{}')
        Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$task`" -Task stored" -Wait -NoNewWindow `
            -RedirectStandardInput "$run\stored.in" -RedirectStandardOutput "$run\stored.out" -RedirectStandardError "$run\stored.err"
        $out = @(Get-Content "$run\stored.out")
        $text = $out -join "`n"
        $r = (($out | Where-Object { $_ -like '##result*' } | Select-Object -First 1) -replace '^##result\s*', '') | ConvertFrom-Json
        $r.readable -and $r.mediaSas.stored -and $r.requestsSas.stored -and $r.mediaSas.container -eq "inst-media-$t" -and $r.mediaSas.expires -and
            -not $r.githubToken.stored -and -not $text.Contains(([Uri]$sasMedia).Query) -and -not $text.Contains(([Uri]$sasReq).Query)
    }
    Check 'The service reports itself in the requests container' {
        $s = $null
        for ($i = 0; $i -lt 12 -and -not $s; $i++) { Start-Sleep 5; $x = Get-NimbusBlobText -ContainerSasUrl $sasReq -BlobPath "servers/$env:COMPUTERNAME.json"; if ($x) { $s = $x | ConvertFrom-Json; if ($s.setup) { $s = $null } } }
        $s.version -eq $version -and $s.signingThumbprint -eq $snKey.Cert.Thumbprint -and $s.sasExpires
    }
    $forged = New-Request '0.6.9'
    Send-Request $forged $evilKey
    $q = New-Request '0.6.1'
    Send-Request $q
    Step "Waiting for the service to build $($q.number) (real build, both sticks)"
    $r = Wait-Result $q.id 20
    Check 'A signed build request is built by the running service, uploaded, and answered done' { $r.state -eq 'done' -and (@($r.result.bootImage.media.bootSigning) -join ',') -eq '2023,2011' }
    Check 'A forged request is refused and never built' { (Get-Result $forged.id).message -like '*signature does not match*' -and -not (Test-Path "$ws\Builds\0.6.9") }
    Check 'Each ISO in Azure is the one built, and its boot manager is signed by the right CA' {
        foreach ($m in @($r.result.bootImage.media)) {
            $f = Join-Path $run "dl-$($m.bootSigning).iso"
            Invoke-WebRequest -Uri (Get-NimbusBlobUrl -ContainerSasUrl $readMedia -BlobPath $m.iso.blob) -OutFile $f -UseBasicParsing
            if ((Get-FileHash $f).Hash.ToLower() -ne $m.iso.sha256) { throw "$($m.bootSigning) ISO hash differs" }
            $img = Mount-DiskImage -ImagePath $f -Access ReadOnly -PassThru
            try {
                $drive = ($img | Get-Volume).DriveLetter
                $issuer = 'CN=' + (Get-NimbusEfiSigner "${drive}:\EFI\Boot\bootx64.efi")
                $want = @{ '2023' = 'CN=Windows UEFI CA 2023*'; '2011' = 'CN=Microsoft Windows Production PCA 2011*' }[$m.bootSigning]
                if ($issuer -notlike $want) { throw "$($m.bootSigning) stick boot manager issued by $issuer" }
            } finally { Dismount-DiskImage -ImagePath $f | Out-Null }
            Remove-Item $f -Force
        }
        $nimbus = [IO.File]::ReadAllText("$ws\Builds\0.6.1\nimbus.json") | ConvertFrom-Json
        $nimbus.environment -eq 'lab' -and @($nimbus.apiBases).Count -eq 2
    }
    Check 'The console''s state file shows the request, the build and the requests container' {
        $s = [IO.File]::ReadAllText("$ws\state.json") | ConvertFrom-Json
        $s.channel.ok -and @($s.requests | Where-Object id -eq $q.id)[0].state -eq 'done' -and @($s.builds).Count -ge 1 -and $s.service.account -like '*SYSTEM*'
    }
    Check 'Killed, the service is restarted by Windows within about a minute' {
        $svcPid = (Get-CimInstance Win32_Service -Filter "Name='NimbusServer'").ProcessId
        Stop-Process -Id $svcPid -Force
        $back = $false
        for ($i = 0; $i -lt 18 -and -not $back; $i++) { Start-Sleep 5; $s = Get-CimInstance Win32_Service -Filter "Name='NimbusServer'"; $back = $s.State -eq 'Running' -and $s.ProcessId -ne $svcPid }
        $back
    }
}
finally {
    Remove-Item $answers -Force -ErrorAction SilentlyContinue
    $exe = Join-Path $installDir 'NimbusServer.exe'
    if ($KeepInstalled) { Step "Left installed: $exe (Apps and features removes it)" }
    elseif (Test-Path $exe) {
        Step 'Uninstalling (quiet)'
        $u = Start-Process $exe -ArgumentList '/uninstall', '/quiet' -Wait -PassThru
        Start-Sleep 5
        Check 'Quiet uninstall removes the service, the program, its settings and its Apps and features entry' {
            $u.ExitCode -eq 0 -and -not (Get-Service NimbusServer -ErrorAction SilentlyContinue) -and -not (Test-Path $installDir) -and
                -not (Test-Path (Join-Path $env:ProgramData 'Nimbus Server')) -and -not (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer') -and
                -not (Test-Path (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Nimbus Server.lnk'))
        }
        Check 'The workspace is kept, and Azure keeps the boot image' {
            (Test-Path "$ws\Builds\0.6.1") -and (Test-NimbusBlobExists -ContainerSasUrl $sasMedia -BlobPath 'boot/0.6.1/lab-2023/Nimbus-Boot-0.6.1-lab-2023.json')
        }
    }
}
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed. Setup log: $log"
if ($failed) { exit 1 }
