#Requires -Version 5.1
<#
    The work behind Nimbus Server (nimbus-srv01): settings and sign-ins, the server checks, the
    matching Windows ADK pair and the pinned OSD module, ServiceNow's signed requests (read from a
    Blob container: this server never connects to ServiceNow), boot image builds, uploads to Azure,
    results, and the worker loop the Nimbus Server service runs.
    NimbusServer.exe (setup, console, service) calls these through Invoke-NimbusServerTask.ps1 and
    Invoke-NimbusServerWorker.ps1; nothing here shows a window. Windows PowerShell 5.1.
    Layout: <app>\server (this module), <app>\boot, <app>\engine, <app>\connector. In the repo
    <app> is the repo root; installed it is <install dir>\app.
#>
$ErrorActionPreference = 'Stop'
$script:ServerVersion = '0.1.163'
$script:AppRoot = Split-Path $PSScriptRoot
$script:ServiceName = 'NimbusServer'
$script:ArpKey = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\NimbusServer'
$script:Entropy = [Text.Encoding]::UTF8.GetBytes('Nimbus Server secrets v1')
$script:Activity = New-Object System.Collections.Generic.List[string]
$script:LogFile = $null
$script:StorageToken = $null
Import-Module (Join-Path $script:AppRoot 'connector\NimbusPublish.psm1')
Import-Module (Join-Path $script:AppRoot 'boot\build\NimbusEfi.psm1')
Add-Type -AssemblyName System.Security
Add-Type -AssemblyName System.IO.Compression.FileSystem

# What Setup installs, pinned: Microsoft's own setup programs for the ADK pair (the links on
# Microsoft's ADK page lead here; checked 2026-10-03) and the OSD module from the PowerShell Gallery.
$script:Pins = [ordered]@{
    AdkRelease  = '10.1.26100'
    AdkUrl      = 'https://download.microsoft.com/download/8e0c0f5a-abb5-4358-a51b-168eb40b1590/adk/adksetup.exe'
    AdkSha256   = 'ac6a930fdb5c2980ba5fefe606d47edaafcf5f647b4337411500d158ea77300f'
    WinPEUrl    = 'https://download.microsoft.com/download/a4a79e7a-f085-41c4-aebf-2538fd000790/adkwinpeaddons/adkwinpesetup.exe'
    WinPESha256 = 'd4de67acc83de253ccc941dd0590808d83726bdd8ea768a374a7beaff7949d6a'
    OsdVersion  = '26.2.27.1'
    OsdUrl      = 'https://www.powershellgallery.com/api/v2/package/OSD/26.2.27.1'
    OsdSha256   = '3940b6ead13a36aeb14638daafe4d5bfa7c639962a7135db4b010e5574a72f67'
}
function Get-NimbusServerPins { [pscustomobject]$script:Pins }

#region Settings and sign-ins
function Get-NimbusServerConfigDir {
    if ($env:NIMBUS_SERVER_CONFIG_DIR) { return $env:NIMBUS_SERVER_CONFIG_DIR }
    return (Join-Path $env:ProgramData 'Nimbus Server')
}

function New-NimbusServerConfig {
    # Every setting, with Setup's defaults. Secrets never go here (see Save-NimbusServerSecrets).
    [ordered]@{
        version    = $script:ServerVersion
        installDir = ''
        workspace  = ''
        # auth: managed-identity (this server's identity on Azure or Azure Arc), app (an app
        # registration's client secret) or sas (container SAS URLs). endpoint, authorityHost and
        # identityEndpoint stay empty except in the lab.
        azure      = [ordered]@{ account = ''; mediaContainer = 'nimbus-media'; requestsContainer = 'nimbus-requests'; auth = 'managed-identity'
                                 tenantId = ''; clientId = ''; endpoint = ''; authorityHost = ''; identityEndpoint = '' }
        # ServiceNow's public signing certificate (Setup copies it into the settings folder) and
        # its thumbprint: a request is acted on only when its signature checks out against it.
        requests   = [ordered]@{ signingCert = ''; thumbprint = '' }
        # Which ServiceNow this server works for (Set-NimbusServerRole, 2026-12-05). role: prod (builds and publishes prod boot
        # images only, the Azure Boot site's device files included; updates from promoted releases), dev (never a prod boot image,
        # never those files; updates from every release) or empty (as before 0.1.163). serviceNow: the one ServiceNow instance
        # whose requests it runs (the instance field of each request); empty takes any request its certificate verifies.
        instance   = [ordered]@{ role = ''; serviceNow = '' }
        boot       = [ordered]@{ signings = @('2023', '2011'); wiredDrivers = $true; keepImages = 3 }
        service    = [ordered]@{ account = 'LocalSystem'; pollSeconds = 60; logDays = 30 }
        # Updates: signed Nimbus Server releases from GitHub (tags <tagPrefix><x.y.z>). mode:
        # automatic (installs inside the night window, never during a build), notify or off.
        update     = [ordered]@{ mode = 'automatic'; repo = 'your-account/nimbus'; api = 'https://api.github.com'; tagPrefix = 'server-v'
                                 windowStart = 1; windowEnd = 5; checkMinutes = 60 }
        lab        = [ordered]@{ trustCertFile = '' }
        installed  = [ordered]@{ adkPair = $false; osdModule = $false }
        # The HTTP boot answer (docs/13-onsite-https-boot.md): off until the network has this server as an IP helper and nothing
        # else here uses UDP 67. link: the boot link UEFI HTTP boot clients get; serverIp: empty = this server's address.
        httpBoot   = [ordered]@{ enabled = $false; link = ''; serverIp = ''; port = 67 }
    }
}

function ConvertTo-NimbusHashtable($Object) {
    # ConvertFrom-Json gives PSCustomObjects; settings are handled as ordered hashtables.
    if ($null -eq $Object) { return $null }
    if ($Object -is [Collections.IDictionary]) { $h = [ordered]@{}; foreach ($k in $Object.Keys) { $h[$k] = ConvertTo-NimbusHashtable $Object[$k] }; return $h }
    if ($Object -is [Management.Automation.PSCustomObject]) { $h = [ordered]@{}; foreach ($p in $Object.PSObject.Properties) { $h[$p.Name] = ConvertTo-NimbusHashtable $p.Value }; return $h }
    if ($Object -is [Array]) { return , @($Object | ForEach-Object { ConvertTo-NimbusHashtable $_ }) }
    return $Object
}

function Merge-NimbusServerConfig($Config) {
    # Fills settings a newer version added, keeping every value already set.
    $out = New-NimbusServerConfig
    $in = ConvertTo-NimbusHashtable $Config
    foreach ($k in @($in.Keys)) {
        if ($out[$k] -is [Collections.IDictionary] -and $in[$k] -is [Collections.IDictionary]) {
            foreach ($k2 in @($in[$k].Keys)) { $out[$k][$k2] = $in[$k][$k2] }
        } else { $out[$k] = $in[$k] }
    }
    $out.version = $script:ServerVersion
    return $out
}

function Write-NimbusTextFile([string] $Path, [string] $Text) {
    # UTF-8 without a byte order mark, written beside the target and swapped in, so a reader never
    # sees half a file.
    $tmp = "$Path.$PID.tmp"
    [IO.File]::WriteAllText($tmp, $Text, (New-Object Text.UTF8Encoding($false)))
    for ($i = 1; ; $i++) {
        try {
            if (Test-Path -LiteralPath $Path) { [IO.File]::Replace($tmp, $Path, [NullString]::Value) } else { [IO.File]::Move($tmp, $Path) }
            return
        } catch { if ($i -ge 20) { throw }; Start-Sleep -Milliseconds 100 }
    }
}

function Read-NimbusServerConfig {
    $f = Join-Path (Get-NimbusServerConfigDir) 'config.json'
    if (-not (Test-Path $f)) { throw "Nimbus Server is not set up on this server ($f is missing)" }
    return (Merge-NimbusServerConfig ([IO.File]::ReadAllText($f).TrimStart([char]0xFEFF) | ConvertFrom-Json))
}

function Save-NimbusServerConfig($Config) {
    $dir = Get-NimbusServerConfigDir
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    Write-NimbusTextFile (Join-Path $dir 'config.json') ((Merge-NimbusServerConfig $Config) | ConvertTo-Json -Depth 6)
}

function Save-NimbusServerSecrets {
    # Sign-ins, encrypted for this server (DPAPI, machine scope) and readable only by SYSTEM,
    # the Administrators and the service's account. Empty values keep what is stored.
    param([hashtable] $Secrets, [string] $ServiceAccount = 'LocalSystem')
    $all = @{}
    try { $all = Read-NimbusServerSecrets } catch { $all = @{} }
    foreach ($k in $Secrets.Keys) { if ([string]$Secrets[$k]) { $all[$k] = [string]$Secrets[$k] } }
    $plain = [Text.Encoding]::UTF8.GetBytes(($all | ConvertTo-Json -Compress))
    $blob = [Security.Cryptography.ProtectedData]::Protect($plain, $script:Entropy, 'LocalMachine')
    [Array]::Clear($plain, 0, $plain.Length)
    $dir = Get-NimbusServerConfigDir
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $f = Join-Path $dir 'secrets.dat'
    [IO.File]::WriteAllBytes($f, $blob)
    Set-NimbusSecretAcl -Path $f -ServiceAccount $ServiceAccount
}

function Read-NimbusServerSecrets {
    $f = Join-Path (Get-NimbusServerConfigDir) 'secrets.dat'
    if (-not (Test-Path $f)) { return @{} }
    $plain = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($f), $script:Entropy, 'LocalMachine')
    $h = @{}
    $o = [Text.Encoding]::UTF8.GetString($plain) | ConvertFrom-Json
    foreach ($p in $o.PSObject.Properties) { $h[$p.Name] = [string]$p.Value }
    [Array]::Clear($plain, 0, $plain.Length)
    return $h
}

function Set-NimbusSecretAcl([string] $Path, [string] $ServiceAccount) {
    # SYSTEM and Administrators full control, the service account read, nobody else; nothing inherited.
    $acl = New-Object Security.AccessControl.FileSecurity
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in 'S-1-5-18', 'S-1-5-32-544') {
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier $sid), 'FullControl', 'Allow')))
    }
    if ($ServiceAccount -and $ServiceAccount -notin 'LocalSystem', 'NT AUTHORITY\SYSTEM') {
        $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($ServiceAccount, 'Read', 'Allow')))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

function Initialize-NimbusServerTrust($Config) {
    # Lab only: pins the lab certificate for this process. Nothing is added to any trust store,
    # and a production server never trusts an extra certificate.
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $file = [string]$Config.lab.trustCertFile
    if (-not $file) { return }
    $cert = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $file
    if (-not ('NimbusServerTrust' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
public static class NimbusServerTrust {
    static string pinned;
    public static void Install(string thumbprint) { pinned = thumbprint; ServicePointManager.ServerCertificateValidationCallback = Validate; }
    static bool Validate(object s, X509Certificate cert, X509Chain chain, SslPolicyErrors errors) {
        if (errors == SslPolicyErrors.None) return true;
        if (cert == null) return false;
        return string.Equals(new X509Certificate2(cert).Thumbprint, pinned, StringComparison.OrdinalIgnoreCase);
    }
}
'@
    }
    [NimbusServerTrust]::Install($cert.Thumbprint)
}
#endregion

#region Log and activity
function Write-NimbusServerLog([string] $Text, [string] $Level = 'INFO') {
    $line = '{0}  {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text
    $script:Activity.Add($line)
    while ($script:Activity.Count -gt 200) { $script:Activity.RemoveAt(0) }
    Write-Host $line
    if ($script:LogFile) {
        try { [IO.File]::AppendAllText($script:LogFile, ('{0} {1,-5} {2}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $Level, $Text) + "`r`n") } catch { }
    }
}
#endregion

#region This server: ADK pair, OSD module, requirements
function Get-NimbusAdkInstalled {
    $rows = @(Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -match '^Windows Assessment and Deployment Kit' })
    $tools = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg\oscdimg.exe'
    [pscustomobject]@{
        Adk             = [string](@($rows | Where-Object { $_.DisplayName -notmatch 'Preinstallation' } | ForEach-Object { $_.DisplayVersion }) | Select-Object -First 1)
        WinPE           = [string](@($rows | Where-Object { $_.DisplayName -match 'Preinstallation' } | ForEach-Object { $_.DisplayVersion }) | Select-Object -First 1)
        DeploymentTools = (Test-Path $tools)
    }
}

function Get-NimbusPackageBuild {
    # Enrollment package renewal (docs/16, HANDOFF (54h), (82f) 5): servers/<name>.json says whether this server can renew the package, and
    # ServiceNow keeps Renew Package off until one says ready. Renewals (renew-package) are not built yet, so ready stays false; icd is
    # Windows Configuration Designer's version when the ADK has it (its "Imaging And Configuration Designer" feature), so the page can
    # say what is missing on which server before the first renewal.
    param([string] $KitRoot = (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit'))
    $exe = @('x86', 'amd64') | ForEach-Object { Join-Path $KitRoot "Imaging and Configuration Designer\$_\ICD.exe" } | Where-Object { Test-Path $_ } | Select-Object -First 1
    $ver = $null
    if ($exe) { try { $ver = [string](Get-Item $exe).VersionInfo.ProductVersion } catch { $ver = '' } }
    $problem = $(if (-not $exe) { 'Windows Configuration Designer is not installed on this server (Windows ADK feature "Imaging And Configuration Designer"), and package renewals are not built into Nimbus Server yet.' }
        else { "Package renewals are not built into Nimbus Server yet (Windows Configuration Designer $ver is installed)." })
    [ordered]@{ ready = $false; icd = $ver; methods = @(); problem = $problem }
}

function Test-NimbusAdkPair {
    # The ADK and its WinPE add-on must come as a pair: an older ADK servicing a newer WinPE
    # breaks boot images. State: install (nothing there), ok, warn (works, not supported) or fail.
    param([string] $Adk, [string] $WinPE, [bool] $DeploymentTools = $true)
    $r = { param($s, $t) [pscustomobject]@{ State = $s; Text = $t } }
    if (-not $Adk -and -not $WinPE) { return (& $r 'install' 'Not installed: Setup installs the matching pair') }
    if (-not $WinPE) { return (& $r 'fail' "The Windows ADK $Adk is installed without its WinPE add-on. Remove it in Apps and features, or install Nimbus Server on its own server.") }
    if (-not $Adk) { return (& $r 'fail' "The WinPE add-on $WinPE is installed without the Windows ADK. Remove it in Apps and features, or install Nimbus Server on its own server.") }
    if (-not $DeploymentTools) { return (& $r 'fail' "The Windows ADK $Adk has no Deployment Tools. Add them (Apps and features, Windows ADK, Change).") }
    $a = $Adk -as [version]; $p = $WinPE -as [version]
    if (-not $a -or -not $p) { return (& $r 'fail' "Unreadable ADK versions ($Adk, $WinPE)") }
    if ($a -eq $p) { return (& $r 'ok' "Windows ADK and WinPE add-on $Adk match") }
    if ($a -gt $p) { return (& $r 'warn' "Deployment Tools $Adk are newer than the WinPE add-on $WinPE. Builds work (tested), but Microsoft supports matching versions only.") }
    return (& $r 'fail' "The WinPE add-on $WinPE is newer than the Windows ADK $Adk. Install the matching ADK, or remove both and run Setup again.")
}

function Get-NimbusBootManagerPlaces {
    # Where a boot manager for each Secure Boot signing can come from, in the order the build tries them.
    $media = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit\Windows Preinstallation Environment\amd64\Media'
    $tpl = Join-Path (Get-NimbusTemplateDir) 'Media'
    return @{
        '2023' = @("$tpl\EFI\Boot\bootx64.efi", "$env:SystemRoot\Boot\EFI_EX\bootmgfw_EX.efi", "$media\EFI\Boot\bootx64.efi")
        '2011' = @("$env:SystemRoot\Boot\EFI\bootmgfw.efi", "$tpl\EFI\Microsoft\Boot\bootmgfw.efi", "$media\EFI\Microsoft\Boot\bootmgfw.efi")
    }
}

function Get-NimbusBootManagerFiles {
    # Diagnostics: every place looked at, and who signed what is there (inside the file, and what
    # Get-AuthenticodeSignature says, which for Windows' own files is the catalog).
    $places = Get-NimbusBootManagerPlaces
    foreach ($k in '2023', '2011') {
        foreach ($f in $places[$k]) {
            $row = [ordered]@{ signing = $k; path = $f; exists = (Test-Path -LiteralPath $f); embedded = $null; authenticode = $null; status = $null; version = $null }
            if ($row.exists) {
                try { $row.embedded = Get-NimbusEfiSigner $f } catch { $row.embedded = "unreadable: $($_.Exception.Message)" }
                $s = Get-AuthenticodeSignature -LiteralPath $f
                $row.status = [string]$s.Status
                if ($s.SignerCertificate) { $row.authenticode = $s.SignerCertificate.Issuer -replace '^CN=([^,]+).*$', '$1' }
                $row.version = (Get-Item -LiteralPath $f).VersionInfo.FileVersion
            }
            [pscustomobject]$row
        }
    }
}

function Get-NimbusBootManagers {
    # Which Secure Boot sticks this server can make: a boot manager signed by the Windows UEFI CA
    # 2023 and one signed by the Microsoft Windows Production PCA 2011, judged by the signature
    # inside the file as firmware reads it (NimbusEfi.psm1). The same places the build looks, so a
    # stick that cannot be made is known before a build starts. Windows itself ships the 2023 one
    # (Boot\EFI_EX\bootmgfw_EX.efi); some WinPE add-ons do too, 10.1.26100.9457 does not.
    $places = Get-NimbusBootManagerPlaces
    $oscdimg = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\Oscdimg'
    $efisys = @{ '2023' = 'efisys_noprompt_EX.bin'; '2011' = 'efisys_noprompt.bin' }
    $out = [ordered]@{}
    foreach ($k in '2023', '2011') {
        $found = $null
        # The ISO's EFI boot image for that signing comes with the ADK's Deployment Tools.
        if (-not (Test-Path (Join-Path $oscdimg $efisys[$k]))) { $out[$k] = $null; continue }
        foreach ($f in $places[$k]) {
            if (Test-NimbusEfiSigning -Path $f -Signing $k) { $found = $f; break }
        }
        $out[$k] = $found
    }
    return [pscustomobject]$out
}

function Get-NimbusAdkPlan {
    # What Setup does about the ADK pair: keep it, install the pinned pair, or replace what is there
    # with the pinned pair. Replacing needs the admin's yes (other tools on the server may use it).
    param([string[]] $Signings = @('2023', '2011'))
    $i = Get-NimbusAdkInstalled
    $pair = Test-NimbusAdkPair -Adk $i.Adk -WinPE $i.WinPE -DeploymentTools $i.DeploymentTools
    $pin = $script:Pins.AdkRelease
    if ($pair.State -eq 'install') { return [pscustomobject]@{ Action = 'install'; State = 'will'; Text = $pair.Text; Installed = $i } }
    if ($pair.State -eq 'fail') { return [pscustomobject]@{ Action = 'replace'; State = 'will'; Installed = $i; Text = "$($pair.Text) Setup can replace them with the pinned pair $pin." } }
    $bm = Get-NimbusBootManagers
    $missing = @($Signings | Where-Object { -not $bm.$_ })
    if ($missing.Count) {
        return [pscustomobject]@{ Action = 'replace'; State = 'will'; Installed = $i
            Text = ("The Windows ADK and WinPE add-on {0} cannot make the {1} Secure Boot stick. Setup can replace them with the pinned pair {2}; any other tool on this server that uses the ADK then uses {2}." -f $i.WinPE, ($missing -join ' and '), $pin) }
    }
    return [pscustomobject]@{ Action = 'keep'; State = $pair.State; Text = $pair.Text; Installed = $i }
}

function Remove-NimbusAdkPair {
    # The ADK's own uninstallers, quietly: the WinPE add-on first, then the ADK.
    param([Parameter(Mandatory)] [string] $LogDir)
    $rows = @(Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -match '^Windows Assessment and Deployment Kit' -and $_.BundleCachePath } | Sort-Object { $_.DisplayName -notmatch 'Preinstallation' })
    if (-not $rows.Count) { throw 'The Windows ADK has no uninstaller registered here. Remove it in Apps and features, then run Setup again.' }
    foreach ($r in $rows) {
        $log = Join-Path $LogDir ('remove-{0}.log' -f $(if ($r.DisplayName -match 'Preinstallation') { 'winpe' } else { 'adk' }))
        $p = Start-Process -FilePath $r.BundleCachePath -ArgumentList ('/uninstall /quiet /norestart /log "{0}"' -f $log) -Wait -PassThru -WindowStyle Hidden
        if ($p.ExitCode -notin 0, 3010) { throw "Removing $($r.DisplayName) $($r.DisplayVersion) ended with code $($p.ExitCode). Its log: $log" }
        Write-NimbusServerLog "Removed $($r.DisplayName) $($r.DisplayVersion)"
    }
    $i = Get-NimbusAdkInstalled
    if ($i.Adk -or $i.WinPE) { throw "The Windows ADK is still listed after removing it ($($i.Adk), $($i.WinPE))" }
}

function Get-NimbusOsdVersions {
    @(Get-Module -ListAvailable OSD -ErrorAction SilentlyContinue | ForEach-Object { $_.Version.ToString() } | Sort-Object -Unique)
}

function Test-NimbusHostReachable([string] $Url, [int] $TimeoutMs = 10000) {
    # Any HTTP answer counts (a redirect or 404 still proves the network path).
    try {
        $req = [Net.HttpWebRequest]::Create($Url)
        $req.Method = 'HEAD'; $req.AllowAutoRedirect = $false; $req.Timeout = $TimeoutMs
        $req.GetResponse().Dispose(); return $true
    } catch [Net.WebException] { return [bool]$_.Exception.Response }
    catch { return $false }
}

function Test-NimbusServerRequirements {
    # The Requirements page: one row per check, nothing changed. State: ok, will (Setup does it),
    # warn (works, read the note) or fail (Setup cannot go on).
    param([string] $Workspace, [switch] $SkipNetwork)
    $rows = New-Object System.Collections.Generic.List[object]
    $add = { param($n, $d, $s, $c, $confirm) $rows.Add([pscustomobject]@{ name = $n; detail = $d; state = $s; chip = $c; confirm = $confirm }) }

    $os = Get-CimInstance Win32_OperatingSystem
    $server = $os.ProductType -ne 1
    $desktop = Test-Path (Join-Path $env:windir 'explorer.exe')
    & $add ([string]$os.Caption).Trim() ("Version {0}, build {1}" -f $os.Version, $os.BuildNumber) $(if (-not $desktop) { 'fail' } elseif ($server) { 'ok' } else { 'warn' }) $(if (-not $desktop) { 'Needs Desktop Experience' } elseif ($server) { 'Ready' } else { 'Test only' })

    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $admin = (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    & $add 'Running as an administrator' $id.Name $(if ($admin) { 'ok' } else { 'fail' }) $(if ($admin) { 'Ready' } else { 'Run Setup as administrator' })

    if ($Workspace) {
        $root = [IO.Path]::GetPathRoot($Workspace)
        $drive = Get-CimInstance Win32_LogicalDisk -Filter ("DeviceID='{0}'" -f $root.TrimEnd('\'))
        if (-not $drive) { & $add "Workspace on $root" 'That drive does not exist on this server' 'fail' 'Pick another drive' }
        else {
            $free = [math]::Floor($drive.FreeSpace / 1GB)
            & $add "Free space on $($root.TrimEnd('\'))" "$free GB free, 25 GB needed" $(if ($free -ge 25) { 'ok' } else { 'fail' }) $(if ($free -ge 25) { 'Ready' } else { 'Not enough' })
        }
    }

    if (-not $SkipNetwork) {
        $hosts = 'https://go.microsoft.com', 'https://download.microsoft.com', 'https://www.powershellgallery.com', 'https://downloads.dell.com', 'https://downloadmirror.intel.com'
        $blocked = @($hosts | Where-Object { -not (Test-NimbusHostReachable $_) } | ForEach-Object { ([Uri]$_).Host })
        & $add 'Internet access to Microsoft and the driver makers' $(if ($blocked.Count) { 'Blocked: ' + ($blocked -join ', ') } else { 'go.microsoft.com, download.microsoft.com, the PowerShell Gallery, Dell and Intel downloads' }) $(if ($blocked.Count) { 'fail' } else { 'ok' }) $(if ($blocked.Count) { 'Blocked' } else { 'Ready' })
    }

    $policy = @(Get-ExecutionPolicy -List | Where-Object { $_.Scope -in 'MachinePolicy', 'UserPolicy' -and $_.ExecutionPolicy -eq 'AllSigned' })
    if ($policy.Count) { & $add 'PowerShell script policy' 'A group policy allows signed scripts only, and this test build is not signed yet' 'fail' 'AllSigned' }

    $plan = Get-NimbusAdkPlan
    switch ($plan.Action) {
        'install' { & $add 'Windows ADK and WinPE add-on' $plan.Text 'will' 'Will install' }
        'replace' { & $add 'Windows ADK and WinPE add-on' $plan.Text 'will' "Will replace with $($script:Pins.AdkRelease)" 'replaceAdk' }
        default { & $add 'Windows ADK and WinPE add-on' $plan.Text $plan.State $(if ($plan.State -eq 'ok') { 'Ready' } else { 'Works, not matched' }) }
    }

    $osd = @(Get-NimbusOsdVersions)
    $pin = $script:Pins.OsdVersion
    if ($osd -contains $pin) { & $add 'OSD PowerShell module' "Version $pin, the version Nimbus is tested with" 'ok' 'Ready' }
    elseif ($osd.Count) { & $add 'OSD PowerShell module' ("Version {0} found" -f ($osd -join ', ')) 'will' "Will add $pin" }
    else { & $add 'OSD PowerShell module' 'Not installed' 'will' "Will install $pin" }

    if ($plan.Action -eq 'keep') { & $add 'Secure Boot sticks' '2023 and 2011 boot managers found' 'ok' 'Ready' }
    $tpl = Join-Path $env:ProgramData 'OSDCloud\Templates\Nimbus\Media\sources\boot.wim'
    & $add 'Boot image template' $(if (Test-Path $tpl) { 'Found (OSDCloud template Nimbus)' } else { 'Not built yet' }) $(if (Test-Path $tpl) { 'ok' } else { 'will' }) $(if (Test-Path $tpl) { 'Ready' } else { 'Will build' })
    return $rows.ToArray()
}

function Get-NimbusPinnedFile {
    # Downloads a pinned file (3 attempts), checks its SHA-256 and, for programs, Microsoft's
    # signature. A file already there with the right hash is used as it is.
    param([string] $Url, [string] $Path, [string] $Sha256, [switch] $MicrosoftSigned)
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $ok = { (Test-Path $Path) -and (Get-FileHash $Path -Algorithm SHA256).Hash -eq $Sha256 }
    for ($i = 1; -not (& $ok); $i++) {
        if ($i -gt 3) { throw "$(Split-Path $Path -Leaf) from $(([Uri]$Url).Host) does not match its pinned SHA-256 after 3 tries" }
        try { Invoke-WebRequest -Uri $Url -OutFile $Path -UseBasicParsing -TimeoutSec 600 }
        catch { if ($i -ge 3) { throw "Could not download $(Split-Path $Path -Leaf) from $(([Uri]$Url).Host): $($_.Exception.Message)" }; Start-Sleep -Seconds (5 * $i) }
    }
    if ($MicrosoftSigned) {
        $sig = Get-AuthenticodeSignature $Path
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*') { throw "$(Split-Path $Path -Leaf) is not signed by Microsoft ($($sig.Status))" }
    }
    return $Path
}

function Install-NimbusAdkPair {
    # Microsoft's ADK Deployment Tools and the WinPE add-on from the pinned setup programs, quietly,
    # then checks that the pair matches.
    param([Parameter(Mandatory)] [string] $DownloadDir, [Parameter(Mandatory)] [string] $LogDir, [scriptblock] $Report = { })
    New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
    & $Report 'download' 'now' 'Downloading the setup programs from Microsoft'
    $adk = Get-NimbusPinnedFile -Url $script:Pins.AdkUrl -Path (Join-Path $DownloadDir 'adksetup.exe') -Sha256 $script:Pins.AdkSha256 -MicrosoftSigned
    $pe = Get-NimbusPinnedFile -Url $script:Pins.WinPEUrl -Path (Join-Path $DownloadDir 'adkwinpesetup.exe') -Sha256 $script:Pins.WinPESha256 -MicrosoftSigned
    & $Report 'download' 'done' 'Downloaded and checked (Microsoft signature, pinned SHA-256)'
    foreach ($s in @(@('adk', $adk, 'OptionId.DeploymentTools', 'adk-install.log', 'Windows ADK'), @('winpe', $pe, 'OptionId.WindowsPreinstallationEnvironment', 'winpe-install.log', 'WinPE add-on'))) {
        & $Report $s[0] 'now' "Installing the $($s[4]) (Microsoft downloads the rest)"
        $log = Join-Path $LogDir $s[3]
        $p = Start-Process -FilePath $s[1] -ArgumentList ('/quiet /norestart /ceip off /features {0} /log "{1}"' -f $s[2], $log) -Wait -PassThru -WindowStyle Hidden
        if ($p.ExitCode -notin 0, 3010) { throw "The $($s[4]) setup ended with code $($p.ExitCode). Its log: $log" }
        & $Report $s[0] 'done' "$($s[4]) installed"
    }
    $i = Get-NimbusAdkInstalled
    $pair = Test-NimbusAdkPair -Adk $i.Adk -WinPE $i.WinPE -DeploymentTools $i.DeploymentTools
    if ($pair.State -ne 'ok') { throw "After installing: $($pair.Text)" }
    return $i
}

function Install-NimbusOsdModule {
    # The pinned OSD module from the PowerShell Gallery package itself (no PowerShellGet or NuGet
    # provider needed), beside any other version already there.
    param([Parameter(Mandatory)] [string] $DownloadDir, [string] $ModulesRoot = (Join-Path $env:ProgramFiles 'WindowsPowerShell\Modules'))
    $ver = $script:Pins.OsdVersion
    $dest = Join-Path $ModulesRoot "OSD\$ver"
    if (Test-Path (Join-Path $dest 'OSD.psd1')) { return $dest }
    # A folder for this version without the module in it (an attempt that stopped, or a copy one
    # level too deep) would swallow the new copy: it is moved aside, never deleted.
    if (Test-Path $dest) {
        $aside = '{0}.aside-{1}' -f $dest, (Get-Date -Format 'yyyyMMddHHmmss')
        Move-Item $dest $aside
        Write-NimbusServerLog "Moved an OSD $ver folder without the module aside: $aside" 'WARN'
    }
    New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
    $pkg = Get-NimbusPinnedFile -Url $script:Pins.OsdUrl -Path (Join-Path $DownloadDir "OSD.$ver.nupkg") -Sha256 $script:Pins.OsdSha256
    $tmp = "$dest.partial"
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
    $zip = [IO.Compression.ZipFile]::OpenRead($pkg)
    try {
        foreach ($e in $zip.Entries) {
            $name = [Uri]::UnescapeDataString($e.FullName)
            # The package's own wrapping, not part of the module.
            if ($name -match '^(\[Content_Types\]\.xml|_rels/|package/)' -or $name -match '^[^/]+\.nuspec$' -or $name.EndsWith('/')) { continue }
            $to = Join-Path $tmp ($name -replace '/', '\')
            if (-not ([IO.Path]::GetFullPath($to)).StartsWith([IO.Path]::GetFullPath($tmp))) { throw "Unsafe path in the OSD package: $name" }
            New-Item -ItemType Directory -Force -Path (Split-Path $to) | Out-Null
            [IO.Compression.ZipFileExtensions]::ExtractToFile($e, $to, $true)
        }
    } finally { $zip.Dispose() }
    $m = Test-ModuleManifest (Join-Path $tmp 'OSD.psd1') -ErrorAction Stop
    if ($m.Version.ToString() -ne $ver) { throw "The OSD package holds version $($m.Version), not $ver" }
    Move-Item $tmp $dest
    # Proven where it matters: the manifest at OSD\<version>\OSD.psd1, and Windows PowerShell listing
    # it (when this folder is one it searches).
    if (-not (Test-Path (Join-Path $dest 'OSD.psd1'))) { throw "The OSD module did not land in $dest" }
    if ((Test-ModuleManifest (Join-Path $dest 'OSD.psd1') -ErrorAction Stop).Version.ToString() -ne $ver) { throw "$dest does not hold OSD $ver" }
    $searched = @($env:PSModulePath -split ';' | Where-Object { $_ } | ForEach-Object { $_.TrimEnd('\') })
    if ($searched -contains $ModulesRoot.TrimEnd('\')) {
        $listed = @(Get-Module -ListAvailable OSD -Refresh -ErrorAction SilentlyContinue | Where-Object { $_.Version.ToString() -eq $ver })
        if (-not $listed.Count) { throw "OSD $ver is in $dest, but Windows PowerShell does not list it" }
    }
    return $dest
}
#endregion

#region ServiceNow's requests: signed by ServiceNow, read from the requests container
# This server never connects to ServiceNow. ServiceNow writes requests/<id>.json (and, if it keeps
# them there, state/boot-images.json) into the requests container, each signed with a private key
# that stays in ServiceNow. Every one is checked against ServiceNow's public certificate before
# anything happens; this server answers with results/<id>.json and keeps servers/<name>.json
# current (docs/03-api-contract.md, "Nimbus Server requests").
function Get-NimbusSigningCert([string] $File, [string] $Thumbprint) {
    if (-not $File -or -not (Test-Path $File)) { throw "ServiceNow's signing certificate is missing ($File)" }
    try { $c = New-Object Security.Cryptography.X509Certificates.X509Certificate2 -ArgumentList $File }
    catch { throw "$(Split-Path $File -Leaf) is not a certificate Nimbus Server can read (a .cer file, DER or Base-64)" }
    if ($c.HasPrivateKey) { throw 'This certificate file holds a private key. Give Nimbus Server only the public certificate (.cer); the private key stays in ServiceNow.' }
    if (-not [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($c)) { throw 'The signing certificate has no RSA key' }
    if ($Thumbprint -and $c.Thumbprint -ne $Thumbprint) { throw "ServiceNow's signing certificate changed (thumbprint $($c.Thumbprint), Setup trusted $Thumbprint). Run Setup again to trust a new one." }
    return $c
}

function Read-NimbusSignedJson {
    # A ServiceNow envelope, {"payload": "<base64 of the JSON>", "signature": "<base64 RSA-SHA256
    # (PKCS#1 v1.5) over the payload text>"}. Returns the JSON inside, or throws why not.
    param([string] $Text, [Parameter(Mandatory)] $Cert)
    if (-not $Text) { throw 'it is empty' }
    try { $e = $Text.TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { throw 'it is not JSON' }
    if (-not $e.payload -or -not $e.signature) { throw 'it is not signed' }
    $ok = $false
    try {
        $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($Cert)
        $ok = $rsa.VerifyData([Text.Encoding]::ASCII.GetBytes([string]$e.payload), [Convert]::FromBase64String([string]$e.signature),
            [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    } catch { $ok = $false }
    if (-not $ok) { throw "its signature does not match ServiceNow's certificate" }
    return ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([string]$e.payload)) | ConvertFrom-Json)
}

function Get-NimbusRequestId([string] $Name) { [IO.Path]::GetFileNameWithoutExtension(($Name -split '/')[-1]) }

function Write-NimbusChannelJson($Channel, [string] $Path, $Object) {
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes(($Object | ConvertTo-Json -Depth 10))
    Send-NimbusBlob -ContainerSasUrl $Channel.Url -BearerToken $Channel.Token -BlobPath $Path -Bytes $bytes -ContentType 'application/json' | Out-Null
}

function Get-NimbusServerFacts($Config, [hashtable] $Secrets = @{}) {
    # servers/<name>.json: what ServiceNow knows about this server.
    $i = Get-NimbusAdkInstalled
    $engine = $null
    try { $engine = ([IO.File]::ReadAllText((Join-Path $script:AppRoot 'engine\engine.json')).TrimStart([char]0xFEFF) | ConvertFrom-Json).version } catch { }
    # With SAS sign-in, ServiceNow learns when the first link expires and can remind the admins.
    $sasExpires = @(Get-NimbusSasStatus $Config $Secrets | Where-Object { $_.expires } | ForEach-Object { $_.expires } | Sort-Object) | Select-Object -First 1
    [ordered]@{
        name = $env:COMPUTERNAME; version = $script:ServerVersion; adk = $i.Adk; winpeAddon = $i.WinPE
        osdModule = (@(Get-NimbusOsdVersions) -join ', '); signings = @($Config.boot.signings); account = [string]$Config.service.account
        engineVersion = $engine; storageAuth = [string]$Config.azure.auth; sasExpires = $sasExpires; signingThumbprint = [string]$Config.requests.thumbprint
        role = [string]$Config.instance.role; serviceNow = [string]$Config.instance.serviceNow; updateChannel = [string]$Config.update.tagPrefix
        # The containers the links really point at, and a mix-up in words (ServiceNow shows it on the card).
        links = (Get-NimbusSasLinks $Config $Secrets)
        # What ServiceNow encrypts new links to (set-links).
        linkKey = (Get-NimbusLinkKeyInfo)
        canSign = @(@('2023', '2011') | Where-Object { (Get-NimbusBootManagers).$_ })
    }
}
#endregion

#region Azure storage
function Get-NimbusStorageEndpoint($Config) {
    if ($Config.azure.endpoint) { return ([string]$Config.azure.endpoint).TrimEnd('/') }
    return "https://$($Config.azure.account).blob.core.windows.net"
}

function Get-NimbusStorageToken {
    # A bearer token for Azure Storage: this server's managed identity (Azure VM, or Azure Arc for a
    # server on site) or an app registration's client secret.
    param($Config, [hashtable] $Secrets)
    if ($script:StorageToken -and $script:StorageToken.expires -gt (Get-Date).AddMinutes(5)) { return $script:StorageToken.value }
    $a = $Config.azure
    $resource = 'https://storage.azure.com/'
    if ($a.auth -eq 'app') {
        $authority = if ($a.authorityHost) { ([string]$a.authorityHost).TrimEnd('/') } else { 'https://login.microsoftonline.com' }
        $body = @{ grant_type = 'client_credentials'; client_id = [string]$a.clientId; client_secret = [string]$Secrets.azureClientSecret; scope = 'https://storage.azure.com/.default' }
        try { $r = Invoke-RestMethod -Method Post -Uri "$authority/$($a.tenantId)/oauth2/v2.0/token" -Body $body -ContentType 'application/x-www-form-urlencoded' -UseBasicParsing -TimeoutSec 30 }
        catch {
            $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
            if ($status -in 400, 401) { throw 'Microsoft Entra refused the app registration. Check the tenant ID, client ID and secret.' }
            throw "Could not reach Microsoft Entra: $($_.Exception.Message)"
        }
    } else {
        $ep = if ($a.identityEndpoint) { [string]$a.identityEndpoint } elseif ($env:IDENTITY_ENDPOINT) { $env:IDENTITY_ENDPOINT } else { 'http://169.254.169.254/metadata/identity/oauth2/token' }
        $arc = $ep -match ':40342/' -or [bool]$env:IMDS_ENDPOINT
        $uri = '{0}?api-version={1}&resource={2}' -f $ep, $(if ($arc) { '2020-06-01' } else { '2018-02-01' }), [Uri]::EscapeDataString($resource)
        try { $r = Invoke-RestMethod -Uri $uri -Headers @{ Metadata = 'true' } -UseBasicParsing -TimeoutSec 15 }
        catch {
            # Azure Arc first answers 401 with the path of a key file only an administrator can read.
            $challenge = if ($_.Exception.Response) { [string]$_.Exception.Response.Headers['WWW-Authenticate'] } else { '' }
            if ($challenge -match 'realm=(.+)$') {
                $key = [IO.File]::ReadAllText($Matches[1].Trim().Trim('"'))
                $r = Invoke-RestMethod -Uri $uri -Headers @{ Metadata = 'true'; Authorization = "Basic $key" } -UseBasicParsing -TimeoutSec 15
            } else { throw "This server has no managed identity for Azure (no Azure VM or Azure Arc identity answered). Use an app registration or SAS URLs. ($($_.Exception.Message))" }
        }
    }
    $seconds = if ($r.expires_in) { [int]$r.expires_in } else { 3600 }
    $script:StorageToken = @{ value = [string]$r.access_token; expires = (Get-Date).AddSeconds($seconds) }
    return $script:StorageToken.value
}

function Get-NimbusSasInfo {
    # What a SAS URL allows and until when, read from its own query string; nothing is sent anywhere.
    param([Parameter(Mandatory)] [string] $Url)
    $u = [Uri]$Url
    $q = @{}
    foreach ($pair in $u.Query.TrimStart('?').Split('&')) {
        if (-not $pair) { continue }
        $kv = $pair.Split('=', 2)
        $q[[Uri]::UnescapeDataString($kv[0])] = $(if ($kv.Count -gt 1) { [Uri]::UnescapeDataString($kv[1]) } else { '' })
    }
    $when = { param($v) if ($v) { [datetime]::Parse($v, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal -bor [Globalization.DateTimeStyles]::AssumeUniversal) } else { $null } }
    [pscustomobject]@{
        Scheme = $u.Scheme; Signed = [bool]$q['sig']; Permissions = [string]$q['sp']
        Kind = $(if ($q['sr']) { [string]$q['sr'] } elseif ($q['ss']) { 'account' } else { '' })
        Services = [string]$q['ss']; ResourceTypes = [string]$q['srt']
        Container = @($u.AbsolutePath.Trim('/').Split('/') | Where-Object { $_ })[-1]
        Starts = (& $when $q['st']); Expires = (& $when $q['se'])
    }
}

function Test-NimbusSasUrl {
    # A container SAS URL checked before anything is uploaded: what is wrong, in words, and a
    # warning when it expires within -WarnDays. State: ok, warn or fail.
    param([string] $Url, [string] $Label = 'boot media', [string] $Need = 'rw', [int] $WarnDays = 14, [datetime] $Now = [datetime]::UtcNow)
    $out = { param($s, $t, $e, $d) [pscustomobject]@{ State = $s; Text = $t; Expires = $(if ($e) { $e.ToString('o') } else { $null }); DaysLeft = $d } }
    if (-not $Url) { return (& $out 'fail' "There is no SAS URL for $Label." $null $null) }
    try { $i = Get-NimbusSasInfo $Url } catch { return (& $out 'fail' "The SAS URL for $Label is not a web address." $null $null) }
    $p = New-Object System.Collections.Generic.List[string]
    if ($i.Scheme -ne 'https') { $p.Add('it must start with https://') }
    if (-not $i.Signed) { $p.Add('it has no signature, so it is not a SAS URL') }
    if ($i.Kind -in 'b', 'bs', 'bv', 'd') { $p.Add('it is for a single blob or folder; Nimbus Server needs a container SAS') }
    elseif ($i.Kind -eq 'account' -and ($i.Services -notmatch 'b' -or $i.ResourceTypes -notmatch 'o')) { $p.Add('it is an account SAS without Blob objects') }
    elseif ($i.Kind -notin 'c', 'account') { $p.Add('it is not a container SAS') }
    if (-not $i.Container) { $p.Add('it names no container') }
    if ($i.Permissions -notmatch 'r') { $p.Add('it has no read permission (r), which Nimbus Server uses to make sure it never uploads over a published boot image') }
    if ($i.Permissions -notmatch 'w') { $p.Add('it has no write permission (w), which uploads need') }
    if ($Need -match 'l' -and $i.Permissions -notmatch 'l') { $p.Add('it has no list permission (l), which finding new requests needs') }
    if ($i.Starts -and $i.Starts -gt $Now.AddMinutes(5)) { $p.Add("it is not valid until $($i.Starts.ToString('yyyy-MM-dd HH:mm')) UTC") }
    if (-not $i.Expires) { $p.Add('it has no expiry (se)') }
    elseif ($i.Expires -le $Now) { $p.Add("it expired on $($i.Expires.ToString('yyyy-MM-dd')) ") }
    if ($p.Count) { return (& $out 'fail' ("The SAS URL for $Label cannot be used: " + ($p -join '; ').Trim() + '.') $i.Expires $null) }
    $days = [int][math]::Floor(($i.Expires - $Now).TotalDays)
    $date = $i.Expires.ToLocalTime().ToString('MMM d, yyyy')
    if ($days -lt $WarnDays) { return (& $out 'warn' "The SAS URL for $Label expires in $days day$(if ($days -ne 1) { 's' }) ($date). Run Setup and paste a new one before then." $i.Expires $days) }
    return (& $out 'ok' "The SAS URL for $Label is valid until $date." $i.Expires $days)
}

function Get-NimbusSasStatus($Config, [hashtable] $Secrets) {
    # Both SAS links, for the console, the daily warning and ServiceNow. Empty without SAS sign-in.
    if ($Config.azure.auth -ne 'sas') { return @() }
    $links = @(@('media', 'boot media', $Secrets.mediaSas, 'rw'), @('requests', 'requests', $Secrets.requestsSas, 'rwl'))
    if ($Secrets.webSas) { $links += , @('web', 'Azure Boot site', $Secrets.webSas, 'rw') }
    return @($links | ForEach-Object {
        $r = Test-NimbusSasUrl -Url ([string]$_[2]) -Label $_[1] -Need $_[3]
        [ordered]@{ container = $_[0]; state = $r.State; text = $r.Text; expires = $r.Expires; daysLeft = $r.DaysLeft }
    })
}

function Get-NimbusSasLinks($Config, [hashtable] $Secrets) {
    # The container each SAS link really points at (read from the link itself, not the settings), and
    # a mix-up in words: both links for one container, or a link for the other's container. Found on
    # nimbus-srv01 (2026-10-09): its boot media link was for nimbus-requests, so engine 0.8.0 went there.
    # $null without SAS sign-in.
    if ($Config.azure.auth -ne 'sas') { return $null }
    $c = { param($u) if (-not $u) { return $null }; try { (Get-NimbusSasInfo -Url ([string]$u)).Container } catch { $null } }
    $m = & $c $Secrets.mediaSas; $r = & $c $Secrets.requestsSas
    $fix = 'Make the links again in ServiceNow (Imaging, Settings, Storage and Server) and paste each into its own field in Setup (console, Settings, Change Settings).'
    $problem = $null
    if ($m -and $r -and $m -eq $r) { $problem = "Both SAS links are for the container $m, so boot media would be put beside the requests. $fix" }
    elseif ($m -and $m -eq [string]$Config.azure.requestsContainer) { $problem = "The boot media link is for $m, the requests container. $fix" }
    elseif ($r -and $r -eq [string]$Config.azure.mediaContainer) { $problem = "The requests link is for $r, the boot media container. $fix" }
    return [ordered]@{ media = $m; requests = $r; web = (& $c $Secrets.webSas); problem = $problem }
}

#region Windows catalog (windows-catalog)
# ServiceNow's daily Windows check asks this server (laptop, 2026-10-09: "so this stuff self maintains"). First OSDCloud's
# catalog (Nick, 2026-10-27: "Lets utilize osdcloud with microsoft as backup"): the newest OSD module on the PowerShell Gallery
# carries Microsoft's catalog for each build it knows (core/operatingsystems/<build>.xml, the products.xml format), far newer than
# the Media Creation Tool catalogs (25H2 there was still 26200.6584 of September 2025 in October 2026, a year of missing updates
# that a vulnerability scanner flagged; OSD 26.10.16.1 has 26200.9457). Only those XML files are read from the package,
# nothing in it runs, and only links to Microsoft's download hosts with a SHA-256 are kept. Microsoft's Media Creation Tool
# catalogs (products.cab, which ServiceNow cannot open) are the backup, for each family OSDCloud's catalog cannot answer.
$script:OsdCatalogPackage = 'https://www.powershellgallery.com/api/v2/package/OSD'
$script:WindowsCatalogs = [ordered]@{ W11 = 'https://go.microsoft.com/fwlink/?LinkId=2156292'; W10 = 'https://go.microsoft.com/fwlink/?LinkId=841361' }
# Build to release, only for the builds whose ESD file name does not say it (Get-NimbusWindowsRelease reads the name first).
$script:WindowsReleases = @{ '19045' = 'W10 22H2'; '22621' = '22H2'; '22631' = '23H2'; '26100' = '24H2'; '26200' = '25H2'; '26300' = '26H2' }

function Get-NimbusWindowsRelease([string] $FileName, [string] $Build) {
    <# A build's release name. First Microsoft's own ESD file name, whose branch says it for most releases
       (19045.3803.231204-0204.22h2_release_svc_refresh..., 22631.2861.231204-0538.23H2_NI_RELEASE..., 26300.9711.261011-1601.26h2_ge_release...),
       so a new feature release is named the day it is in the catalog (Nick, 2026-11-06: "new versions of windows auto detect").
       Then the builds whose branch has no release in it (22621 ni_release is 22H2, 26100 ge_release is 24H2). Windows 10 names
       start with W10, as ServiceNow has them. $null when neither says. #>
    $major = ($Build -split '\.')[0]
    $m = [regex]::Match([string]$FileName, '^\d+\.\d+\.[\d-]+\.(\d\d)h([12])_', 'IgnoreCase')
    if ($m.Success) {
        $release = "$($m.Groups[1].Value)H$($m.Groups[2].Value)"
        $w10 = 0; if ([int]::TryParse($major, [ref]$w10) -and $w10 -lt 22000) { return "W10 $release" }
        return $release
    }
    return $script:WindowsReleases[$major]
}

function ConvertFrom-NimbusProductsXml {
    <# The Enterprise volume x64 ESDs (CLIENTBUSINESS_VOL) in one language from a products.xml, one entry per file. #>
    param([Parameter(Mandatory)] [string] $Xml, [string] $Language = 'en-us', [string] $Family)
    [xml]$doc = $Xml
    $seen = @{}
    foreach ($f in @($doc.SelectNodes("//*[local-name()='File']"))) {
        $get = { param($n) $x = $f.SelectSingleNode("*[local-name()='$n']"); if ($x) { $x.InnerText.Trim() } else { '' } }
        $name = & $get 'FileName'; $url = & $get 'FilePath'
        if ($name -notmatch 'CLIENTBUSINESS_VOL' -or (& $get 'Architecture') -ne 'x64' -or (& $get 'LanguageCode') -ne $Language -or -not $url -or $seen[$url]) { continue }
        $seen[$url] = $true
        $build = [regex]::Match($name, '^(\d+)\.(\d+)').Value
        $major = ($build -split '\.')[0]
        [ordered]@{ fileName = $name; url = $url; sha1 = (& $get 'Sha1').ToLowerInvariant(); sha256 = (& $get 'Sha256').ToLowerInvariant(); size = [long](& $get 'Size')
            build = $build; release = (Get-NimbusWindowsRelease -FileName $name -Build $build); family = $Family }
    }
}

function Test-NimbusMicrosoftDownload([string] $Url) {
    # A link on Microsoft's own download hosts (the ESDs come from dl.delivery.mp.microsoft.com).
    try { $h = ([Uri]$Url).Host.ToLowerInvariant() } catch { return $false }
    return ($h -eq 'microsoft.com' -or $h.EndsWith('.microsoft.com') -or $h.EndsWith('.windowsupdate.com'))
}

function Read-NimbusOsdCatalog {
    <# The Windows files in an OSD module package (a .nupkg is a zip): every core/operatingsystems/*.xml, read with the products.xml
       reader. Kept: Microsoft download links with a SHA-256, once each; the family from the build (Windows 10 below 22000).
       Returns the package version and the files. #>
    param([Parameter(Mandatory)] [string] $Package, [string] $Language = 'en-us')
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($Package)
    try {
        $read = { param($e) $r = New-Object IO.StreamReader($e.Open()); try { $r.ReadToEnd() } finally { $r.Dispose() } }
        $spec = @($zip.Entries | Where-Object { $_.FullName -like '*.nuspec' -and $_.FullName -notlike '*/*' }) | Select-Object -First 1
        $version = $(if ($spec) { [regex]::Match((& $read $spec), '<version>([^<]+)</version>').Groups[1].Value } else { '' })
        $seen = @{}
        $files = foreach ($e in @($zip.Entries | Where-Object { $_.FullName -match '^core/operatingsystems/[^/]+\.xml$' -and $_.Length -lt 50MB })) {
            foreach ($f in @(ConvertFrom-NimbusProductsXml -Xml (& $read $e) -Language $Language)) {
                if (-not $f.sha256 -or -not (Test-NimbusMicrosoftDownload $f.url) -or $seen[$f.url]) { continue }
                $seen[$f.url] = $true
                $f.family = $(if ([int](($f.build -split '\.')[0]) -lt 22000) { 'W10' } else { 'W11' })
                $f.source = "OSDCloud (OSD $version)"
                $f
            }
        }
    }
    finally { $zip.Dispose() }
    # The newest build of each release only, oldest release first: ServiceNow adds a build when it is newer than every build of its
    # family it has (IntuneImagingContent.addCatalogFile), so 26H2 before 25H2 would keep the newer 25H2 out.
    $buildKey = { param($f) [version](($f.build -split '\.')[0..1] -join '.') }
    $newest = @($files | Group-Object { "$($_.family)|$(if ($_.release) { $_.release } else { ($_.build -split '\.')[0] })" } |
        ForEach-Object { $_.Group | Sort-Object { & $buildKey $_ } -Descending | Select-Object -First 1 } | Sort-Object { & $buildKey $_ })
    return [ordered]@{ version = $version; files = $newest }
}

function Get-NimbusWindowsCatalog {
    <# OSDCloud's catalog first, then Microsoft's Media Creation Tool catalog for each family it did not answer, fetched over HTTPS and
       opened here. Returns the files (each with its source), which source answered each family, and a catalog that could not be read
       in errors. -Fetch (url, path) stands in for the download in the lab. #>
    param([string] $Language = 'en-us', [string] $WorkDir = $env:TEMP, [string] $OsdPackageUrl = $script:OsdCatalogPackage,
          $Microsoft = $script:WindowsCatalogs, [scriptblock] $Fetch = { param($u, $p) Invoke-WebRequest -Uri $u -OutFile $p -UseBasicParsing -TimeoutSec 300 -MaximumRedirection 5 })
    $files = New-Object System.Collections.Generic.List[object]; $errors = @(); $sources = [ordered]@{}
    $osd = $null
    $dir = Join-Path $WorkDir ('osdcat-' + [guid]::NewGuid().ToString('N'))
    try {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $pkg = Join-Path $dir 'OSD.nupkg'
        & $Fetch $OsdPackageUrl $pkg
        $osd = Read-NimbusOsdCatalog -Package $pkg -Language $Language
        if (-not $osd.files.Count) { throw "it has no Windows files in $Language" }
    }
    catch { $errors += "OSDCloud catalog: $($_.Exception.Message)"; $osd = $null }
    finally { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }
    foreach ($fam in $Microsoft.Keys) {
        $mine = @($(if ($osd) { $osd.files | Where-Object { $_.family -eq $fam } }))
        if ($mine.Count) { foreach ($f in $mine) { $files.Add($f) }; $sources[$fam] = "OSDCloud (OSD $($osd.version))"; continue }
        # The backup: Microsoft's Media Creation Tool catalog for this family.
        $dir = Join-Path $WorkDir ('wincat-' + [guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        try {
            # The cab in its own folder: expand refuses to unpack into the folder the cab is in.
            $cab = Join-Path (New-Item -ItemType Directory -Force -Path (Join-Path $dir 'in')).FullName 'products.cab'
            & $Fetch $Microsoft[$fam] $cab
            # A single-file cab: expand takes the output file's name (-F with a folder only copies the cab).
            $xmlFile = Join-Path $dir 'products.xml'
            $null = & "$env:SystemRoot\System32\expand.exe" $cab $xmlFile 2>&1
            if (-not (Test-Path $xmlFile)) { throw 'products.xml was not in the cab' }
            foreach ($e in @(ConvertFrom-NimbusProductsXml -Xml ([IO.File]::ReadAllText($xmlFile)) -Language $Language -Family $fam)) {
                $e.source = "Microsoft (Media Creation Tool catalog)"; $files.Add($e)
            }
            $sources[$fam] = 'Microsoft (Media Creation Tool catalog)'
        }
        catch { $errors += "$fam catalog: $($_.Exception.Message)" }
        finally { Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue }
    }
    return [ordered]@{ files = $files.ToArray(); errors = $errors; language = $Language; checked = (Get-Date).ToUniversalTime().ToString('o'); sources = $sources
        osdVersion = $(if ($osd) { $osd.version } else { $null }) }
}
#endregion

#region Driver packs (driver-pack)
function Find-NimbusDriverPack {
    <#
        The newest driver pack for a maker and model and the Windows family, from the OSD module's driver pack catalog
        (the version Setup pinned; it reads Dell's, HP's, Lenovo's and Microsoft's catalogs). Dell matches by SKU
        (Win32_ComputerSystem.SystemSKUNumber) first, then by model name. $null when there is none.
    #>
    param([Parameter(Mandatory)] [string] $Manufacturer, [string] $Model, [string] $Sku, [ValidateSet('Windows 11', 'Windows 10')] [string] $Os = 'Windows 11', $Catalog)
    $maker = switch -Regex ($Manufacturer) { 'dell' { 'Dell' } 'hewlett|^hp' { 'HP' } 'lenovo' { 'Lenovo' } 'microsoft' { 'Microsoft' } default { $null } }
    if (-not $maker) { throw "No driver pack catalog for the maker '$Manufacturer'" }
    if ($null -eq $Catalog) { Import-Module OSD -ErrorAction Stop; $Catalog = @(Get-OSDCloudDriverPacks) }
    $mine = @($Catalog | Where-Object { $_.Manufacturer -eq $maker -and (@($_.OS) -contains "$Os x64") })
    $hits = @()
    if ($Sku) { $hits = @($mine | Where-Object { @($_.Product) -contains $Sku.Trim().ToUpperInvariant() }) }
    if (-not $hits.Count -and $Model) { $hits = @($mine | Where-Object { @($_.Model) -contains $Model.Trim() }) }
    if (-not $hits.Count) { return $null }
    # ReleaseDate is yy.MM.dd in the catalog.
    $date = { param($p) $d = [datetime]::MinValue; [void][datetime]::TryParseExact([string]$p.ReleaseDate, 'yy.MM.dd', [Globalization.CultureInfo]::InvariantCulture, 'None', [ref]$d); $d }
    return ($hits | Sort-Object { & $date $_ } -Descending | Select-Object -First 1)
}

function Get-NimbusDownloadHashes {
    <#
        Downloads a file over HTTPS once without keeping it and returns its size, SHA-256 and MD5, refusing it when the
        publisher's hash (-Md5 or -Sha256) does not match. Nothing is written to disk.
    #>
    param([Parameter(Mandatory)] [string] $Url, [string] $Md5, [string] $Sha256)
    if (([Uri]$Url).Scheme -ne 'https') { throw "Only HTTPS downloads: $Url" }
    $sha = [Security.Cryptography.SHA256]::Create(); $md5h = [Security.Cryptography.MD5]::Create()
    $buf = New-Object byte[] (4MB); $size = [long]0
    # A stalled or cut download goes on from where it stopped (a range request), up to 6 tries; the hashes run on.
    for ($try = 1; ; $try++) {
        try {
            $req = [Net.HttpWebRequest]::Create($Url); $req.Timeout = 60000; $req.ReadWriteTimeout = 120000
            if ($size -gt 0) { $req.AddRange([long]$size) }
            $resp = $req.GetResponse()
            try {
                if ($size -gt 0 -and [int]$resp.StatusCode -ne 206) { throw [InvalidOperationException]"The server cannot go on from byte $size (HTTP $([int]$resp.StatusCode))" }
                $s = $resp.GetResponseStream()
                while (($n = $s.Read($buf, 0, $buf.Length)) -gt 0) { [void]$sha.TransformBlock($buf, 0, $n, $null, 0); [void]$md5h.TransformBlock($buf, 0, $n, $null, 0); $size += $n }
            } finally { $resp.Dispose() }
            break
        }
        catch {
            $inner = $_.Exception; while ($inner.InnerException) { $inner = $inner.InnerException }
            if ($inner -is [InvalidOperationException] -or $try -ge 6) { throw }
            Start-Sleep -Seconds (5 * $try)
        }
    }
    [void]$sha.TransformFinalBlock($buf, 0, 0); [void]$md5h.TransformFinalBlock($buf, 0, 0)
    $out = [ordered]@{ size = $size; sha256 = ([BitConverter]::ToString($sha.Hash) -replace '-', '').ToLowerInvariant(); md5 = ([BitConverter]::ToString($md5h.Hash) -replace '-', '').ToLowerInvariant() }
    if ($Md5 -and $out.md5 -ne $Md5.ToLowerInvariant()) { throw "The download does not match the publisher's MD5 ($Md5); refused" }
    if ($Sha256 -and $out.sha256 -ne $Sha256.ToLowerInvariant()) { throw "The download does not match the publisher's SHA-256; refused" }
    return $out
}

function ConvertFrom-NimbusDellCatalog([xml] $Xml) {
    <# Dell's own DriverPackCatalog.xml as catalog rows shaped like the OSD module's (Manufacturer, Model, Product, OS, ReleaseDate yy.MM.dd,
       Name, Url, HashMD5, FileName, PackageID), so Find-NimbusDriverPack matches both the same way. #>
    $base = 'https://' + [string]$Xml.DriverPackManifest.baseLocation + '/'
    foreach ($p in @($Xml.DriverPackManifest.DriverPackage)) {
        $models = @($p.SupportedSystems.Brand | ForEach-Object { $_.Model })
        $date = [datetime]::MinValue; [void][datetime]::TryParse([string]$p.dateTime, [Globalization.CultureInfo]::InvariantCulture, 'None', [ref]$date)
        foreach ($os in @($p.SupportedOperatingSystems.OperatingSystem | Where-Object { $_.osArch -eq 'x64' -and $_.osCode -match '^Windows1[01]$' })) {
            [pscustomobject]@{ Manufacturer = 'Dell'; Model = @($models | ForEach-Object { [string]$_.name } | Select-Object -Unique)
                Product = @($models | ForEach-Object { ([string]$_.systemID).ToUpperInvariant() } | Select-Object -Unique)
                OS = ([string]$os.osCode -replace '^Windows(\d+)$', 'Windows $1') + ' x64'; ReleaseDate = $date.ToString('yy.MM.dd')
                Name = [string]$p.Name.Display.InnerText; Url = $base + [string]$p.path; HashMD5 = [string]$p.hashMD5
                FileName = [IO.Path]::GetFileName([string]$p.path); PackageID = [string]$p.releaseID }
        }
    }
}

function Get-NimbusDellCatalog {
    # Dell's current driver pack catalog (Dell publishes it monthly), kept for a day in the workspace. New models reach it months before the OSD
    # module's catalog does (IMG0001180: a Dell Pro 5 14 P514260 had a pack from Dell, none in OSD 26.2.27).
    param([Parameter(Mandatory)] [string] $Workspace, [string] $Url = 'https://downloads.dell.com/catalog/DriverPackCatalog.cab')
    $dir = Join-Path $Workspace 'catalogs\dell'
    $xmlFile = Join-Path $dir 'DriverPackCatalog.xml'
    if (-not (Test-Path $xmlFile) -or (Get-Item $xmlFile).LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddDays(-1)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $cab = Join-Path $dir 'DriverPackCatalog.cab'
        Invoke-WebRequest -Uri $Url -OutFile $cab -UseBasicParsing -TimeoutSec 300
        if ((Get-AuthenticodeSignature $cab).Status -ne 'Valid') { throw "Dell's driver pack catalog is not validly signed" }
        Remove-Item $xmlFile -Force -ErrorAction SilentlyContinue
        & (Join-Path $env:SystemRoot 'System32\tar.exe') -xf $cab -C $dir 2>&1 | Out-Null
        if (-not (Test-Path $xmlFile)) { throw "Dell's driver pack catalog could not be unpacked" }
    }
    return @(ConvertFrom-NimbusDellCatalog ([xml](Get-Content $xmlFile -Raw)))
}

function Invoke-NimbusDriverPack {
    <#
        A driver-pack request: the pack for one model, made safe for devices. Dell's catalog gives http links and MD5 only,
        and devices take HTTPS with a SHA-256 only: the pack is fetched once over HTTPS, checked against the publisher's
        hash, and its SHA-256 answered. Nothing is kept: drivers stay with their maker.
    #>
    param($Ctx, $Params, $Catalog)
    $os = $(if ([string]$Params.os -match '10') { 'Windows 10' } else { 'Windows 11' })
    $p = Find-NimbusDriverPack -Manufacturer ([string]$Params.manufacturer) -Model ([string]$Params.model) -Sku ([string]$Params.sku) -Os $os -Catalog $Catalog
    $osd = $(try { 'OSD ' + (Get-Module OSD).Version.ToString() } catch { 'OSD' })
    # Not in the OSD module's catalog: Dell's own current one (new models are there first).
    if (-not $p -and [string]$Params.manufacturer -match 'dell' -and $null -eq $Catalog -and $Ctx.Workspace) {
        try {
            $p = Find-NimbusDriverPack -Manufacturer 'Dell' -Model ([string]$Params.model) -Sku ([string]$Params.sku) -Os $os -Catalog @(Get-NimbusDellCatalog -Workspace $Ctx.Workspace)
            if ($p) { $osd = "Dell's catalog" }
        }
        catch { Write-NimbusServerLog "Dell's own driver pack catalog could not be read: $($_.Exception.Message)" 'WARN' }
    }
    if (-not $p) { return [ordered]@{ found = $false; manufacturer = [string]$Params.manufacturer; model = [string]$Params.model; sku = [string]$Params.sku; os = $os } }
    $url = [string]$p.Url -replace '^http://', 'https://'
    $hash = [string]$p.HashMD5
    $h = Get-NimbusDownloadHashes -Url $url -Md5 $(if ($hash.Length -eq 32) { $hash }) -Sha256 $(if ($hash.Length -eq 64) { $hash })
    Write-NimbusServerLog "Driver pack $($p.Name): $([math]::Round($h.size / 1MB)) MB checked, SHA-256 $($h.sha256)"
    return [ordered]@{ found = $true; manufacturer = [string]$p.Manufacturer; model = (@($p.Model) -join ', '); products = @($p.Product); os = $os
        name = [string]$p.Name; packageId = [string]$p.PackageID; releaseDate = [string]$p.ReleaseDate; url = $url; sha256 = $h.sha256; size = $h.size
        format = ([IO.Path]::GetExtension([string]$p.FileName).TrimStart('.').ToLowerInvariant()); catalog = $osd }
}
#endregion

#region Monthly Windows image (build-windows-image)
# Nick (2026-10-10): "The image should download and apply should already be fully updated." Microsoft's public ESDs are a
# year behind, so once a month ServiceNow asks for each release in use: the ESD's one edition exported to a WIM, the newest
# cumulative update (with the checkpoint update it builds on) and the .NET cumulative from the Microsoft Update Catalog added
# offline, cleaned up, and uploaded to the media container, our one Azure storage. Devices download it in parallel pieces.
# The catalog's file hosts and Microsoft's ESD hosts may answer over HTTP only; every file is then checked by its hash.
$script:MicrosoftFileHosts = @('dl.delivery.mp.microsoft.com', '*.dl.delivery.mp.microsoft.com', 'catalog.s.download.windowsupdate.com',
    '*.download.windowsupdate.com', 'download.windowsupdate.com')
$script:DismNotApplicable = -2146498530   # 0x800F081E: the package does not apply to this image

function Test-NimbusHttpHostAllowed([string] $HostName, [string[]] $Allowed) {
    $h = $HostName.ToLowerInvariant()
    foreach ($a in @($Allowed)) {
        $a = $a.ToLowerInvariant()
        if ($a.StartsWith('*.')) { if ($h.EndsWith($a.Substring(1)) -and $h.Length -gt $a.Length - 1) { return $true } }
        elseif ($h -eq $a) { return $true }
    }
    return $false
}

function Save-NimbusServerDownload {
    <#
        Downloads a file to -Path and checks it against -Sha1 or -Sha256 (one is required; a mismatch deletes it). HTTPS, or HTTP
        to a host on -AllowHttpHosts. A cut connection goes on from where it stopped (a range request), up to 6 tries. -Beat runs
        about once a minute, so the service watchdog sees a long download moving.
    #>
    param([Parameter(Mandatory)] [string] $Url, [Parameter(Mandatory)] [string] $Path, [string] $Sha1, [string] $Sha256,
          [string[]] $AllowHttpHosts, [scriptblock] $Beat)
    $u = [Uri]$Url
    if ($u.Scheme -ne 'https' -and -not ($u.Scheme -eq 'http' -and (Test-NimbusHttpHostAllowed $u.Host $AllowHttpHosts))) { throw "Only HTTPS downloads: $Url" }
    if (-not $Sha1 -and -not $Sha256) { throw "No hash to check $(Split-Path $u.AbsolutePath -Leaf) against; refused" }
    $buf = New-Object byte[] (4MB); $size = [long]0
    $tick = [Diagnostics.Stopwatch]::StartNew()
    $out = [IO.File]::Create($Path)
    try {
        for ($try = 1; ; $try++) {
            try {
                $req = [Net.HttpWebRequest]::Create($Url); $req.Timeout = 60000; $req.ReadWriteTimeout = 120000
                if ($size -gt 0) { $req.AddRange([long]$size) }
                $resp = $req.GetResponse()
                try {
                    if ($size -gt 0 -and [int]$resp.StatusCode -ne 206) { throw [InvalidOperationException]"The server cannot go on from byte $size (HTTP $([int]$resp.StatusCode))" }
                    $s = $resp.GetResponseStream()
                    while (($n = $s.Read($buf, 0, $buf.Length)) -gt 0) {
                        $out.Write($buf, 0, $n); $size += $n
                        if ($Beat -and $tick.Elapsed.TotalSeconds -ge 60) { & $Beat; $tick.Restart() }
                    }
                } finally { $resp.Dispose() }
                break
            }
            catch {
                $inner = $_.Exception; while ($inner.InnerException) { $inner = $inner.InnerException }
                if ($inner -is [InvalidOperationException] -or $try -ge 6) { throw }
                Start-Sleep -Seconds (5 * $try)
            }
        }
    }
    finally { $out.Dispose() }
    $algo = $(if ($Sha256) { [Security.Cryptography.SHA256]::Create() } else { [Security.Cryptography.SHA1]::Create() })
    $fs = [IO.File]::OpenRead($Path)
    try { $hash = ([BitConverter]::ToString($algo.ComputeHash($fs)) -replace '-', '').ToLowerInvariant() } finally { $fs.Dispose(); $algo.Dispose() }
    $want = $(if ($Sha256) { $Sha256 } else { $Sha1 }).ToLowerInvariant()
    if ($hash -ne $want) { Remove-Item $Path -Force; throw "$(Split-Path $Path -Leaf) does not match its published hash; refused" }
    return [ordered]@{ path = $Path; size = $size; hash = $hash }
}

function Get-NimbusDismPath {
    # The ADK's DISM services images newer than the server's own Windows (Microsoft: use the ADK for 24H2 and later images).
    $adk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit\Deployment Tools\amd64\DISM\dism.exe'
    if (Test-Path $adk) { return $adk }
    return (Join-Path $env:SystemRoot 'System32\dism.exe')
}

function Invoke-NimbusDism {
    <#
        Runs DISM and waits, running -Beat every minute (an update can take most of an hour, and the watchdog ends a worker
        that shows no progress for 90). Returns the exit code when it is in -OkCodes; otherwise throws with DISM's last words.
    #>
    param([Parameter(Mandatory)] [string[]] $Arguments, [scriptblock] $Beat, [int] $TimeoutMinutes = 240, [int[]] $OkCodes = @(0, 3010), [string] $Dism = (Get-NimbusDismPath))
    $outFile = [IO.Path]::GetTempFileName()
    try {
        $p = Start-Process -FilePath $Dism -ArgumentList ($Arguments -join ' ') -NoNewWindow -PassThru -RedirectStandardOutput $outFile
        $null = $p.Handle   # keeps the exit code readable after the process ends
        $t = [Diagnostics.Stopwatch]::StartNew()
        while (-not $p.WaitForExit(60000)) {
            if ($Beat) { & $Beat }
            if ($t.Elapsed.TotalMinutes -ge $TimeoutMinutes) { try { $p.Kill() } catch { }; throw "DISM $($Arguments[0]) did not finish within $TimeoutMinutes minutes" }
        }
        $p.WaitForExit()
        $code = [int]$p.ExitCode
        if ($OkCodes -contains $code) { return $code }
        $said = @(Get-Content $outFile -ErrorAction SilentlyContinue | Where-Object { $_ -match '\S' -and $_ -notmatch '^\s*\[[=\s\d.%]*\]\s*$' } | Select-Object -Last 4) -join ' '
        throw ("DISM {0} failed (0x{1:X8}): {2}" -f $Arguments[0], $code, $said.Trim())
    }
    finally { Remove-Item $outFile -Force -ErrorAction SilentlyContinue }
}

function Get-NimbusWimBuild([string] $Path, [int] $Index = 1) {
    $v = [version](Get-WindowsImage -ImagePath $Path -Index $Index).Version
    return "$($v.Build).$($v.Revision)"
}

function Get-NimbusCatalogOsName([string] $Family, [string] $Release) {
    # The product name the Update Catalog uses in its titles.
    if ($Family -eq 'W10' -or $Release -match '^W10') { return 'Windows 10 Version 22H2' }
    return "Windows 11, version $(($Release -replace '^W11\s*', '').Trim())"
}

function Select-NimbusCatalogUpdates {
    <#
        From Update Catalog rows (Title, LastUpdated, Guid, SizeInBytes): the newest cumulative update for -OsName (by the build
        in its title, else by date; none when it is not newer than -BaseBuild), and every .NET cumulative of the newest month
        (they come in variants per .NET version; the one that fits the image applies and the others are skipped). Never a
        preview, a dynamic update or ARM64.
    #>
    param([Parameter(Mandatory)] [string] $OsName, [object[]] $Rows, [string] $BaseBuild)
    $os = [regex]::Escape($OsName)
    # The two searches can return the same entry; each counts once.
    $seen = @{}
    $plain = @($Rows | Where-Object { $_ -and $_.Title -and $_.Title -notmatch 'Preview|Dynamic|arm64|Server' } | Where-Object { $k = "$($_.Guid)|$($_.Title)"; if ($seen[$k]) { $false } else { $seen[$k] = $true; $true } })
    $lcus = foreach ($r in $plain) {
        $m = [regex]::Match($r.Title, "Cumulative Update for $os for x64-based Systems \((KB\d+)\)(?:\s*\((\d+\.\d+)\))?")
        if (-not $m.Success) { continue }
        [pscustomobject]@{ kb = $m.Groups[1].Value; build = $m.Groups[2].Value; title = $r.Title; guid = [string]$r.Guid; size = [long]$r.SizeInBytes; date = [datetime]$r.LastUpdated }
    }
    $lcu = @($lcus | Sort-Object @{ e = { if ($_.build) { [version]"0.0.$($_.build)" } else { [version]'0.0.0.0' } } }, date -Descending) | Select-Object -First 1
    if ($lcu -and $lcu.build -and $BaseBuild -and ([version]"0.0.$($lcu.build)" -le [version]"0.0.$BaseBuild")) { $lcu = $null }
    $nets = foreach ($r in $plain) {
        $m = [regex]::Match($r.Title, "^(\d{4}-\d{2}) Cumulative Update for \.NET Framework .* for $os for x64 \((KB\d+)\)")
        if (-not $m.Success) { continue }
        [pscustomobject]@{ kb = $m.Groups[2].Value; month = $m.Groups[1].Value; title = $r.Title; guid = [string]$r.Guid; size = [long]$r.SizeInBytes; date = [datetime]$r.LastUpdated }
    }
    $month = @($nets | Sort-Object month -Descending | Select-Object -First 1).month
    return [pscustomobject]@{ lcu = $lcu; dotnet = @($nets | Where-Object { $_.month -eq $month } | Sort-Object size) }
}

function Find-NimbusWindowsUpdates {
    <# The updates for one release, from the Update Catalog through the pinned OSD module's search (-Search replaces it in tests). #>
    param([Parameter(Mandatory)] [string] $Family, [Parameter(Mandatory)] [string] $Release, [string] $BaseBuild, [scriptblock] $Search)
    if (-not $Search) { $Search = { param($q) Import-Module OSD -ErrorAction Stop 3>$null; @(Get-MsUpCat -Search $q -Descending -SortBy Date) } }
    $os = Get-NimbusCatalogOsName $Family $Release
    $rows = @(& $Search "Cumulative Update for $os for x64-based Systems") + @(& $Search "Cumulative Update for .NET Framework $os x64")
    return (Select-NimbusCatalogUpdates -OsName $os -Rows $rows -BaseBuild $BaseBuild)
}

function Get-NimbusCatalogLinks {
    <# The file links behind one Update Catalog entry (a 24H2 or later cumulative update has two: the checkpoint and the update). #>
    param([Parameter(Mandatory)] [string] $Guid)
    $post = @{ size = 0; updateID = $Guid; uidInfo = $Guid } | ConvertTo-Json -Compress
    $r = Invoke-WebRequest -Uri 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx' -Method Post -Body @{ updateIDs = "[$post]" } `
        -ContentType 'application/x-www-form-urlencoded' -UseBasicParsing -TimeoutSec 120
    $text = $r.Content.Replace('www.download.windowsupdate', 'download.windowsupdate')
    $re = "https?://(?:catalog\.s\.download\.windowsupdate\.com|download\.windowsupdate\.com|[a-z0-9.]*dl\.delivery\.mp\.microsoft\.com)/[^'`"\s]+"
    return @([regex]::Matches($text, $re) | ForEach-Object { $_.Value } | Select-Object -Unique)
}

function Save-NimbusCatalogFiles {
    <# Downloads an entry's files into -Dir; the SHA-1 the catalog puts in each file name (name_<sha1>.msu) is checked. #>
    param([Parameter(Mandatory)] $Update, [Parameter(Mandatory)] [string] $Dir, [scriptblock] $Beat, [scriptblock] $Links = { param($g) Get-NimbusCatalogLinks -Guid $g })
    $urls = @(& $Links $Update.guid)
    if (-not $urls.Count) { throw "The Update Catalog gave no files for $($Update.kb)" }
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
    foreach ($url in $urls) {
        $name = [IO.Path]::GetFileName(([Uri]$url).AbsolutePath)
        $sha1 = [regex]::Match($name, '_([0-9a-fA-F]{40})\.(msu|cab)$').Groups[1].Value
        if (-not $sha1) { throw "No hash in the name of $name ($($Update.kb)); refused" }
        $https = $url -replace '^http://', 'https://'
        try { $null = Save-NimbusServerDownload -Url $https -Path (Join-Path $Dir $name) -Sha1 $sha1 -Beat $Beat }
        catch { $null = Save-NimbusServerDownload -Url ($url -replace '^https://', 'http://') -Path (Join-Path $Dir $name) -Sha1 $sha1 -AllowHttpHosts $script:MicrosoftFileHosts -Beat $Beat }
    }
    # The package to add: the file named for this KB (DISM finds the checkpoint beside it in the same folder).
    $main = Get-ChildItem $Dir -File | Where-Object { $_.Name -match [regex]::Escape($Update.kb) } | Select-Object -First 1
    if (-not $main) { $main = Get-ChildItem $Dir -File | Sort-Object Length -Descending | Select-Object -First 1 }
    return $main.FullName
}

function Clear-NimbusImageWork([string] $WorkDir) {
    # What a cut-off build left (the worker ended, the server restarted): its mount discarded, its files removed.
    if (-not (Test-Path $WorkDir)) { return }
    Clear-NimbusStaleMounts $WorkDir
    Remove-Item $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
}

function Build-NimbusWindowsImage {
    <#
        Exports -ImageName from -Esd to a one-edition WIM, adds -Lcu and the first of -DotNet that applies, cleans up the
        component store (the updates cannot be removed again; this is an image to install from) and exports it once more so it
        is as small as it can be. Returns the WIM and its builds. A failure discards the mount.
    #>
    param([Parameter(Mandatory)] [string] $Esd, [Parameter(Mandatory)] [string] $ImageName, [Parameter(Mandatory)] [string] $WorkDir,
          [string] $Lcu, [string[]] $DotNet, [scriptblock] $Beat = { }, [scriptblock] $Say = { })
    $images = @(Get-WindowsImage -ImagePath $Esd)
    $index = ($images | Where-Object { $_.ImageName -eq $ImageName } | Select-Object -First 1).ImageIndex
    if (-not $index) { throw "$ImageName is not in $(Split-Path $Esd -Leaf); it has $(($images | ForEach-Object { $_.ImageName }) -join ', ')" }
    $base = Join-Path $WorkDir 'base.wim'; $final = Join-Path $WorkDir 'final.wim'
    $mount = Join-Path $WorkDir 'mount'; $scratch = Join-Path $WorkDir 'scratch'
    New-Item -ItemType Directory -Force -Path $mount, $scratch | Out-Null
    $times = [ordered]@{}; $t = [Diagnostics.Stopwatch]::StartNew()
    & $Say "Taking $ImageName out of Microsoft's download"
    Invoke-NimbusDism @('/Export-Image', "/SourceImageFile:`"$Esd`"", "/SourceIndex:$index", "/DestinationImageFile:`"$base`"", '/Compress:max', '/CheckIntegrity') -Beat $Beat | Out-Null
    $baseBuild = Get-NimbusWimBuild $base
    $times.export = [int]$t.Elapsed.TotalMinutes; $t.Restart()
    $applied = New-Object System.Collections.Generic.List[string]
    Invoke-NimbusDism @('/Mount-Image', "/ImageFile:`"$base`"", '/Index:1', "/MountDir:`"$mount`"") -Beat $Beat | Out-Null
    try {
        if ($Lcu) {
            & $Say "Adding the cumulative update $(Split-Path $Lcu -Leaf) (the longest part)"
            Invoke-NimbusDism @("/Image:`"$mount`"", '/Add-Package', "/PackagePath:`"$Lcu`"", "/ScratchDir:`"$scratch`"") -Beat $Beat | Out-Null
            $applied.Add($Lcu); $times.lcu = [int]$t.Elapsed.TotalMinutes; $t.Restart()
        }
        foreach ($net in @($DotNet | Where-Object { $_ })) {
            & $Say "Adding the .NET cumulative $(Split-Path $net -Leaf)"
            $code = Invoke-NimbusDism @("/Image:`"$mount`"", '/Add-Package', "/PackagePath:`"$net`"", "/ScratchDir:`"$scratch`"") -Beat $Beat -OkCodes @(0, 3010, $script:DismNotApplicable)
            if ($code -ne $script:DismNotApplicable) { $applied.Add($net); break }
        }
        $times.dotnet = [int]$t.Elapsed.TotalMinutes; $t.Restart()
        & $Say 'Cleaning up the component store'
        Invoke-NimbusDism @("/Image:`"$mount`"", '/Cleanup-Image', '/StartComponentCleanup', '/ResetBase', "/ScratchDir:`"$scratch`"") -Beat $Beat | Out-Null
        $times.cleanup = [int]$t.Elapsed.TotalMinutes; $t.Restart()
        Invoke-NimbusDism @('/Unmount-Image', "/MountDir:`"$mount`"", '/Commit') -Beat $Beat | Out-Null
    }
    catch {
        try { Invoke-NimbusDism @('/Unmount-Image', "/MountDir:`"$mount`"", '/Discard') | Out-Null } catch { }
        throw
    }
    & $Say 'Compressing the finished image'
    Invoke-NimbusDism @('/Export-Image', "/SourceImageFile:`"$base`"", '/SourceIndex:1', "/DestinationImageFile:`"$final`"", '/Compress:max', '/CheckIntegrity') -Beat $Beat | Out-Null
    Remove-Item $base -Force
    $times.compress = [int]$t.Elapsed.TotalMinutes
    return [pscustomobject]@{ Path = $final; BaseBuild = $baseBuild; Build = (Get-NimbusWimBuild $final); Applied = $applied.ToArray(); Minutes = $times }
}

function Invoke-NimbusWindowsImage {
    <#
        A build-windows-image request: params { family, release, baseBuild, sourceUrl, sourceSha1 | sourceSha256, imageName,
        language, currentBuild }. Answers image { family, release, baseBuild, build, imageName, language, fileName, blobPath,
        sha256, size, updates, built }, or unchanged { build } and builds nothing when this month's cumulative is already in the
        newest image (currentBuild, from ServiceNow; or a manifest in Azure naming the same update). Each build gets a new
        file name with its date: a blob a device may be downloading is never replaced (laptop, 2026-10-10).
    #>
    param($Ctx, $Params, [scriptblock] $Say = { }, [scriptblock] $Beat = { }, [scriptblock] $Search, [scriptblock] $Links, [scriptblock] $Builder)
    $family = [string]$Params.family; $release = [string]$Params.release; $imageName = [string]$Params.imageName
    $lang = $(if ([string]$Params.language -match '^[a-z]{2}-[a-z]{2}$') { [string]$Params.language } else { 'en-us' })
    if (-not $release -or -not $imageName -or -not $Params.sourceUrl) { throw 'The request needs release, imageName and sourceUrl (the ESD row ServiceNow hands devices)' }
    if (-not $Params.sourceSha1 -and -not $Params.sourceSha256) { throw 'The request has no hash for the ESD (sourceSha1 or sourceSha256)' }
    $work = Join-Path $Ctx.Workspace 'WindowsImage'
    Clear-NimbusImageWork $work
    $drive = [IO.Path]::GetPathRoot((Join-Path $Ctx.Workspace '.'))
    $free = (Get-PSDrive ($drive.Substring(0, 1)) -ErrorAction SilentlyContinue).Free
    if ($free -and $free -lt 40GB) { throw ("The image build needs about 40 GB free on {0}, and it has {1:N0} GB" -f $drive, ($free / 1GB)) }
    New-Item -ItemType Directory -Force -Path $work | Out-Null
    $media = Get-NimbusStorageAccess $Ctx.Config $Ctx.Secrets 'media'
    $relPath = ($release -replace '[^A-Za-z0-9.]+', '-').Trim('-')
    $edition = ($imageName -replace '^Windows \d+\s*', '').Trim() -replace '\s+', '-'
    try {
        & $Say "Looking up this month's updates for $release in the Microsoft Update Catalog"
        $base = $(if ($Params.baseBuild) { [string]$Params.baseBuild } else { [string]$Params.build })
        $current = [string]$Params.currentBuild
        $found = Find-NimbusWindowsUpdates -Family $family -Release $release -BaseBuild $base -Search $Search
        # Nothing newer than Microsoft's own download, or this month's cumulative already in the newest image: nothing to build.
        if (-not $found.lcu) { return [ordered]@{ unchanged = [ordered]@{ build = $(if ($current) { $current } else { $base }); reason = 'No cumulative update is newer than the base' } } }
        if ($current -and $found.lcu.build -and ([version]"0.0.$($found.lcu.build)" -le [version]"0.0.$current")) {
            return [ordered]@{ unchanged = [ordered]@{ build = $current; kb = $found.lcu.kb; reason = "$($found.lcu.kb) ($($found.lcu.build)) is already in $current" } }
        }
        # Windows 10's titles carry no build: the manifests beside the images say which update each one has.
        try {
            foreach ($m in @(Get-NimbusBlobNames -ContainerSasUrl $media.Url -Prefix "windows/$relPath/" -BearerToken $media.Token | Where-Object { $_ -like '*.wim.json' })) {
                $j = Get-NimbusBlobText -ContainerSasUrl $media.Url -BlobPath $m -BearerToken $media.Token | ConvertFrom-Json
                if (@($j.updates | Where-Object { $_.kb -eq $found.lcu.kb }).Count) {
                    return [ordered]@{ unchanged = [ordered]@{ build = [string]$j.build; kb = $found.lcu.kb; reason = "$($found.lcu.kb) is already in $($j.fileName)" } }
                }
            }
        } catch { Write-NimbusServerLog "Could not read the earlier images' manifests: $($_.Exception.Message)" 'WARN' }
        $stamp = (Get-Date).ToUniversalTime()
        $name = { param($b) "Nimbus-Windows-$relPath-$b-$edition-$lang-$($stamp.ToString('yyyyMMdd')).wim" }
        $esdName = [IO.Path]::GetFileName(([Uri][string]$Params.sourceUrl).AbsolutePath)
        & $Say "Downloading $esdName from Microsoft"
        $esd = Join-Path $work $esdName
        $null = Save-NimbusServerDownload -Url ([string]$Params.sourceUrl) -Path $esd -Sha1 ([string]$Params.sourceSha1) -Sha256 ([string]$Params.sourceSha256) -AllowHttpHosts $script:MicrosoftFileHosts -Beat $Beat
        $lcuFile = $null; $netFiles = @()
        $linkArg = @{}; if ($Links) { $linkArg.Links = $Links }
        if ($found.lcu) {
            & $Say "Downloading $($found.lcu.kb) ($([math]::Round($found.lcu.size / 1GB, 1)) GB) from the Microsoft Update Catalog"
            $lcuFile = Save-NimbusCatalogFiles -Update $found.lcu -Dir (Join-Path $work 'lcu') -Beat $Beat @linkArg
        }
        $i = 0
        foreach ($n in @($found.dotnet)) { $i++; $netFiles += Save-NimbusCatalogFiles -Update $n -Dir (Join-Path $work "net$i") -Beat $Beat @linkArg }
        $build = @{ Esd = $esd; ImageName = $imageName; WorkDir = $work; Lcu = $lcuFile; DotNet = $netFiles; Beat = $Beat; Say = $Say }
        $wim = $(if ($Builder) { & $Builder $build } else { Build-NimbusWindowsImage @build })
        Remove-Item $esd -Force -ErrorAction SilentlyContinue
        $fileName = & $name $wim.Build
        $blobPath = "windows/$relPath/$($wim.Build)/$fileName"
        # Built twice on one day: the second one gets the time as well, never the first one's name.
        if (Test-NimbusBlobExists -ContainerSasUrl $media.Url -BlobPath $blobPath -BearerToken $media.Token) {
            $fileName = $fileName -replace '\.wim$', "-$($stamp.ToString('HHmmss')).wim"; $blobPath = "windows/$relPath/$($wim.Build)/$fileName"
        }
        & $Say "Uploading $fileName to Azure"
        $up = Send-NimbusBlob -ContainerSasUrl $media.Url -BlobPath $blobPath -File $wim.Path -BearerToken $media.Token -OnProgress $Beat
        $updates = @(@($found.lcu) + @($found.dotnet) | Where-Object { $_ } | Where-Object { $u = $_; @($wim.Applied | Where-Object { $_ -match [regex]::Escape($u.kb) }).Count } |
            ForEach-Object { [ordered]@{ kb = $_.kb; title = $_.title } })
        $image = [ordered]@{ family = $family; release = $release; baseBuild = $wim.BaseBuild; build = $wim.Build; imageName = $imageName; language = $lang
            fileName = $fileName; blobPath = $blobPath; sha256 = $up.Sha256; size = $up.Size; updates = $updates; minutes = $wim.Minutes
            source = [string]$Params.sourceUrl; built = (Get-Date).ToUniversalTime().ToString('o'); server = $env:COMPUTERNAME }
        $json = [Text.Encoding]::UTF8.GetBytes(($image | ConvertTo-Json -Depth 5))
        $null = Send-NimbusBlob -ContainerSasUrl $media.Url -BlobPath "$blobPath.json" -Bytes $json -ContentType 'application/json' -BearerToken $media.Token
        Write-NimbusServerLog ("Windows image {0}: {1} from {2}, {3:N1} GB, SHA-256 {4}" -f $fileName, $wim.Build, $wim.BaseBuild, ($up.Size / 1GB), $up.Sha256)
        return $image
    }
    finally { Clear-NimbusImageWork $work }
}
#endregion

#region Domain join files (domain-join)
function Read-NimbusJoinFile([string] $Path) {
    # djoin writes its file as UTF-16 text; the base64 blob inside is what Windows setup takes.
    $bytes = [IO.File]::ReadAllBytes($Path)
    $text = if ($bytes.Length -ge 2 -and (($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) -or $bytes[1] -eq 0)) { [Text.Encoding]::Unicode.GetString($bytes) } else { [Text.Encoding]::UTF8.GetString($bytes) }
    return ($text -replace "[\s\x00\uFEFF]", '')
}

function Get-NimbusAdsPath([string] $Server, [string] $Dn) { "LDAP://$Server/$($Dn -replace '/', '\/')" }

function Get-NimbusAdWritableDc([string] $Domain) {
    # A writable domain controller of the domain (its DNS name), so a reuse's tidy and djoin work on the same copy of the directory.
    Add-Type -AssemblyName System.DirectoryServices
    $d = [DirectoryServices.ActiveDirectory.Domain]::GetDomain((New-Object DirectoryServices.ActiveDirectory.DirectoryContext('Domain', $Domain)))
    try { $dc = $d.FindDomainController([DirectoryServices.ActiveDirectory.LocatorOptions]::WriteableRequired); try { return [string]$dc.Name } finally { $dc.Dispose() } }
    finally { $d.Dispose() }
}

function Move-NimbusAdComputerObject([string] $Server, [string] $Dn, [string] $Ou) {
    <# Moves a computer object into another OU on that domain controller, as this service's account (Delete Computer objects on its
       old OU, Create Computer objects on the new one; some domains also ask for write name on it). Its distinguished name in the new OU. #>
    Add-Type -AssemblyName System.DirectoryServices
    $from = Get-NimbusAdsPath $Server $Dn; $into = Get-NimbusAdsPath $Server $Ou
    $e = New-Object DirectoryServices.DirectoryEntry($from); $to = New-Object DirectoryServices.DirectoryEntry($into)
    try { $e.psbase.MoveTo($to) } finally { $e.psbase.Dispose(); $to.psbase.Dispose() }
    return "$([regex]::Match($Dn, '^(?:[^,\\]|\\.)*').Value),$Ou"
}

function Clear-NimbusAdComputerDescription([string] $Server, [string] $Dn) {
    # Clears a computer object's description on that domain controller, as this service's account (write description on it). The
    # description it had, for the log.
    Add-Type -AssemblyName System.DirectoryServices
    $path = Get-NimbusAdsPath $Server $Dn
    $e = New-Object DirectoryServices.DirectoryEntry($path)
    try { $p = $e.psbase.Properties['description']; $was = [string]$p.Value; $p.Clear(); $e.psbase.CommitChanges(); return $was }
    finally { $e.psbase.Dispose() }
}

function Invoke-NimbusAdComputerTidy([string] $Domain, [string] $Name, [string] $Dn, $Plan) {
    <# A reused account tidied before its join file is made (Nick, 2026-11-11: "can it put it in the default OU we had when it reuses
       same ad object and can it clear the description?"): moved into the job's OU and its description cleared, as the plan says
       (Get-NimbusAdTidyPlan, the check's wouldTidy). Each step on its own: one the join account may not do is reported in errors and
       in the log, never thrown, so the join goes on. Returns tidy (for the result), dn (where the account is now) and dc (the domain
       controller that moved it, for djoin, so djoin finds it where it now is). #>
    $t = [ordered]@{ moved = $false; from = $null; to = $null; descriptionCleared = $false; errors = @() }
    $out = @{ tidy = $t; dn = $Dn; dc = $null }
    if (-not $Plan) {
        $t.errors += "$Name was left where it is with its description: it is not a plain computer account (a domain controller, a server or another kind of object)"
        Write-NimbusServerLog "Reused account ${Name}: $($t.errors[-1])" 'WARN'
        return $out
    }
    $t.from = $Plan.moveFrom; $t.to = $Plan.moveTo
    if (-not $Plan.moveTo -and -not $Plan.clearDescription) { Write-NimbusServerLog "Reused account $Name is already in the job's OU with no description; left as it is"; return $out }
    $dc = $null
    try { $dc = [string](Get-NimbusAdWritableDc -Domain $Domain); if ($dc -notmatch '^[A-Za-z0-9][A-Za-z0-9.-]*$') { throw "it answered '$dc'" } }
    catch {
        $t.errors += "$Name was not tidied: no writable domain controller of $Domain answered ($($_.Exception.GetBaseException().Message))"
        Write-NimbusServerLog "Reused account ${Name}: $($t.errors[-1])" 'WARN'
        return $out
    }
    if ($Plan.moveTo) {
        $fromText = Format-NimbusAdPath $Plan.moveFrom; $toText = Format-NimbusAdPath $Plan.moveTo
        try {
            $out.dn = Move-NimbusAdComputerObject -Server $dc -Dn $Dn -Ou $Plan.moveTo
            $t.moved = $true; $out.dc = $dc
            Write-NimbusServerLog "Reused account $Name moved in Active Directory from $fromText to $toText (on $dc)"
        }
        catch {
            $t.errors += "$Name could not be moved from $fromText to ${toText}: $($_.Exception.GetBaseException().Message.Trim()) The join account needs Delete Computer objects on the old OU and Create Computer objects on the job's OU (some domains also ask for write name on the computer). It stays where it is."
            Write-NimbusServerLog "Reused account ${Name}: $($t.errors[-1])" 'WARN'
        }
    }
    if ($Plan.clearDescription) {
        try {
            $was = Clear-NimbusAdComputerDescription -Server $dc -Dn $out.dn
            $t.descriptionCleared = $true
            Write-NimbusServerLog "Reused account ${Name}: its description cleared (it said '$was')"
        }
        catch {
            $t.errors += "The description of $Name could not be cleared: $($_.Exception.GetBaseException().Message.Trim()) The join account needs write description on the computer. It keeps its old description."
            Write-NimbusServerLog "Reused account ${Name}: $($t.errors[-1])" 'WARN'
        }
    }
    return $out
}

function Invoke-NimbusDomainJoin {
    <#
        A domain-join request: djoin makes the computer account and its join file, run as this service's account, which
        must be allowed to create computers in that OU (Nick, 2026-10-09: SCCM's join account). The join file is the
        machine's secret: only in the result for ServiceNow (which moves it into the job's secrets), never in a log.
        With reuse (a reimage, Nick 2026-10-26: "Lets do it", like SCCM): an account of that name already in Active Directory
        is reused, its password reset and its groups kept. Since 2026-11-11 (Nick) a reuse first tidies the account: moved into
        the job's OU and its old description cleared, where the join account may (Invoke-NimbusAdComputerTidy); the result's
        tidy says what was done and what was not, and nothing it may not do fails the join.
    #>
    param($Ctx, $Params)
    $name = [string]$Params.computerName; $domain = [string]$Params.domain; $ou = [string]$Params.ou
    if ($name -notmatch '^[A-Za-z0-9][A-Za-z0-9-]{0,14}$' -or $name -match '^\d+$') { throw "Not a computer name: '$name'" }
    if ($domain -notmatch '^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { throw "Not a domain name: '$domain'" }
    if ($ou -notmatch '^(OU|CN)=[^"]+,DC=[^"]+$') { throw "Not an OU path (OU=...,DC=...): '$ou'" }
    $existing = $null; $tidy = $null; $dc = $null
    if ($Params.reuse -eq $true) {
        try { $st = Get-NimbusAdComputerState -Domain $domain -Name $name -Ou $ou }
        catch { throw "Could not look up $name in Active Directory: $($_.Exception.GetBaseException().Message)" }
        if ($st.exists) {
            if (-not $st.canReset) { throw (New-NimbusAdExistsError $st.reason $st) }
            if ((Get-NimbusAdParentDn $st.dn) -notmatch '^(OU|CN)=[^"]+,DC=[^"]+$') { throw "$name is in Active Directory at a path djoin cannot be given: '$($st.dn)'" }
            # Only an account the rules above let this join reset is tidied. djoin is then given the OU the account is in after the
            # tidy (the job's OU when it was moved, else where it was), and the domain controller that moved it.
            $existing = $st
            $done = Invoke-NimbusAdComputerTidy -Domain $domain -Name $name -Dn $st.dn -Plan $st.wouldTidy
            $tidy = $done.tidy; $dc = $done.dc; $existing.dn = $done.dn
            $ou = Get-NimbusAdParentDn $done.dn
        }
    }
    $exe = $(if ($env:NIMBUS_DJOIN_EXE) { $env:NIMBUS_DJOIN_EXE } else { Join-Path $env:SystemRoot 'System32\djoin.exe' })
    $dir = Join-Path $Ctx.Workspace 'Join'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $file = Join-Path $dir ([guid]::NewGuid().ToString('N') + '.txt')
    $argList = @('/provision', '/domain', $domain, '/machine', $name, '/machineou', "`"$ou`"", '/savefile', "`"$file`"")
    if ($existing) { $argList += '/reuse'; if ($dc) { $argList += '/dcname', $dc } }
    try {
        $psi = New-Object Diagnostics.ProcessStartInfo $exe
        $psi.Arguments = $argList -join ' '; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
        $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
        $p = [Diagnostics.Process]::Start($psi)
        $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
        if (-not $p.WaitForExit(120000)) { try { $p.Kill() } catch { }; throw 'djoin did not finish within 2 minutes' }
        $p.WaitForExit()
        $said = (($out.Result + ' ' + $err.Result) -replace '\s+', ' ').Trim()
        if ($p.ExitCode -eq 2224 -or $said -match '\b0x8b0\b') {
            # The name is taken (IMG0001140): answer with the account as the check sees it, so ServiceNow can ask again with reuse.
            $st = $null; try { $st = Get-NimbusAdComputerState -Domain $domain -Name $name -Ou $ou } catch { }
            if ($st -and $st.exists -and $st.canReset) { throw (New-NimbusAdExistsError "$name is already in Active Directory ($($st.where)), so djoin made no new account. The join account may reset it: ask again with reuse to reset it there." $st) }
            if ($st -and $st.exists) { throw (New-NimbusAdExistsError $st.reason $st) }
            throw (New-NimbusAdExistsError "djoin says $name is already in Active Directory (0x8b0), but neither a directory search nor a name lookup as the join account finds it. Remove it from Active Directory, then press Retry. djoin: $said" `
                ([ordered]@{ exists = $true; name = $name; domain = $domain; visible = $false; canReset = $false }))
        }
        if ($p.ExitCode -ne 0 -or -not (Test-Path $file)) { throw "djoin could not make the computer account (exit $($p.ExitCode)): $said" }
        $blob = Read-NimbusJoinFile $file
        if (-not $blob) { throw 'djoin wrote an empty join file' }
        Write-NimbusServerLog "Domain join file made for $name in $ou ($domain)$(if ($existing) { ", its existing account reused (password reset, $(if ($tidy.moved) { 'moved here, groups kept' } else { 'OU and groups kept' }))" }), as $([Security.Principal.WindowsIdentity]::GetCurrent().Name)"
        $join = [ordered]@{ computerName = $name; domain = $domain; ou = $ou; reused = [bool]$existing; dn = $(if ($existing) { $existing.dn } else { "CN=$name,$ou" })
            where = (Format-NimbusAdPath $ou); blob = $blob }
        # The tidy goes beside join in the request's result (the domain-join handler takes it out); a new account has none.
        if ($existing) { $join.tidy = $tidy }
        return $join
    }
    catch {
        # djoin failed after a tidy: the result still says what the tidy changed in Active Directory.
        if ($tidy) { $r = $_.Exception.Data['Result']; if ($r -is [Collections.IDictionary]) { $r['tidy'] = $tidy } else { $_.Exception.Data['Result'] = [ordered]@{ tidy = $tidy } } }
        throw
    }
    finally {
        # Overwritten, then removed: the join file never stays on this server's disk.
        if (Test-Path $file) { try { [IO.File]::WriteAllBytes($file, (New-Object byte[] ((Get-Item $file).Length))) } catch { }; Remove-Item $file -Force -ErrorAction SilentlyContinue }
    }
}
#endregion

#region Active Directory checks (domain-computer-check, domain-join-test): read only, nothing changes in Active Directory
$script:AdResetPassword = [guid]'00299570-246d-11d0-a768-00aa006e0529'
$script:AdComputerClass = [guid]'bf967a86-0de6-11d0-a285-00aa003049e2'
$script:AdOuClass = [guid]'bf967aa5-0de6-11d0-a285-00aa003049e2'

function Get-NimbusAdDomainDn([string] $Domain) { 'DC=' + (($Domain.TrimEnd('.') -split '\.') -join ',DC=') }

function Get-NimbusAdIdentitySids {
    # This service's account and its groups (with Everyone and Authenticated Users), as SID strings.
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    @(@($id.User.Value) + @($id.Groups | ForEach-Object { $_.Value }) + @('S-1-1-0', 'S-1-5-11') | Sort-Object -Unique)
}

function Test-NimbusAdRight {
    <# Whether an Active Directory ACL lets these SIDs do something: an allow rule that matches and no deny rule that does.
       -Kind Reset: reset the password of the object itself (the Reset Password right, all extended rights, or full control).
       -Kind CreateComputer: create computer objects in the object itself (an OU). -Kind ResetChildComputers: reset the
       password of computer objects inside it (rules the OU passes down to computers). Approximate (no owner rights or
       claims), which is what a plain-words check before imaging needs. #>
    param([Parameter(Mandatory)] [DirectoryServices.ActiveDirectorySecurity] $Security, [Parameter(Mandatory)] [ValidateSet('Reset', 'CreateComputer', 'ResetChildComputers')] [string] $Kind,
          [Parameter(Mandatory)] [string[]] $Sids)
    $R = [DirectoryServices.ActiveDirectoryRights]
    $self = 'None', 'All', 'SelfAndChildren'; $down = 'All', 'Descendents', 'Children', 'SelfAndChildren'
    $allow = $false; $deny = $false
    foreach ($rule in $Security.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
        if ($Sids -notcontains $rule.IdentityReference.Value) { continue }
        $rights = $rule.ActiveDirectoryRights; $ot = $rule.ObjectType; $iot = $rule.InheritedObjectType; $it = [string]$rule.InheritanceType
        $full = ($rights -band $R::GenericAll) -eq $R::GenericAll
        $match = switch ($Kind) {
            'Reset' { ($it -in $self -or $rule.IsInherited) -and ($iot -eq [guid]::Empty -or $iot -eq $script:AdComputerClass) -and
                      ($full -or (($rights -band $R::ExtendedRight) -and ($ot -eq [guid]::Empty -or $ot -eq $script:AdResetPassword))) }
            'CreateComputer' { $it -in $self -and ($iot -eq [guid]::Empty -or $iot -eq $script:AdOuClass) -and
                      ($full -or (($rights -band $R::CreateChild) -and ($ot -eq [guid]::Empty -or $ot -eq $script:AdComputerClass))) }
            'ResetChildComputers' { $it -in $down -and ($iot -eq [guid]::Empty -or $iot -eq $script:AdComputerClass) -and
                      ($full -or (($rights -band $R::ExtendedRight) -and ($ot -eq [guid]::Empty -or $ot -eq $script:AdResetPassword))) }
        }
        if (-not $match) { continue }
        if ($rule.AccessControlType -eq 'Deny') { $deny = $true } else { $allow = $true }
    }
    return ($allow -and -not $deny)
}

function ConvertTo-NimbusAdSecurity($Bytes) {
    # An object's security descriptor as LDAP returns it (nTSecurityDescriptor bytes), as an ACL to read; $null without one.
    if (-not $Bytes) { return $null }
    $s = New-Object DirectoryServices.ActiveDirectorySecurity
    $s.SetSecurityDescriptorBinaryForm([byte[]]$Bytes)
    return $s
}

function Find-NimbusAdObject([string] $Root, [string] $Filter, [string[]] $Properties, [string] $Scope = 'Subtree') {
    <# One LDAP search as this service's account, with the object's ACL (DACL only, which any account may read) among its
       properties. Plain DirectorySearcher: PowerShell shows a DirectoryEntry's AD attributes in place of its .NET members
       (Nimbus Server 0.1.55: "The property 'SecurityMasks' cannot be found on this object"). The result's properties, or $null. #>
    Add-Type -AssemblyName System.DirectoryServices
    $entry = New-Object DirectoryServices.DirectoryEntry($Root)
    $ds = New-Object DirectoryServices.DirectorySearcher($entry, $Filter, [string[]](@($Properties) + 'nTSecurityDescriptor'))
    $ds.SearchScope = $Scope; $ds.SizeLimit = 2; $ds.SecurityMasks = [DirectoryServices.SecurityMasks]::Dacl
    try { $hit = $ds.FindOne(); if ($hit) { return , $hit.Properties } else { return $null } }
    finally { $ds.Dispose(); $entry.psbase.Dispose() }
}

function Find-NimbusAdComputer([string] $Domain, [string] $Name) {
    # The account named NAME$ anywhere in the domain (LDAP, as this service's account), or $null. Any object class: djoin refuses
    # a name any account holds, computer or not (IMG0001140).
    $p = Find-NimbusAdObject -Root "LDAP://$Domain/$(Get-NimbusAdDomainDn $Domain)" -Filter "(sAMAccountName=$Name`$)" `
        -Properties 'distinguishedName', 'userAccountControl', 'whenCreated', 'lastLogonTimestamp', 'objectClass', 'objectSid', 'operatingSystem', 'description', 'primaryGroupID'
    if (-not $p) { return $null }
    return [pscustomobject]@{ dn = [string]$p['distinguishedname'][0]; uac = [int]$p['useraccountcontrol'][0]
        primaryGroup = $(if ($p['primarygroupid'].Count) { [int]$p['primarygroupid'][0] } else { $null })
        description = $(if ($p['description'].Count) { [string]$p['description'][0] } else { $null })
        class = $(if ($p['objectclass'].Count) { [string]$p['objectclass'][$p['objectclass'].Count - 1] } else { $null })
        sid = $(if ($p['objectsid'].Count) { (New-Object Security.Principal.SecurityIdentifier([byte[]]$p['objectsid'][0], 0)).Value } else { $null })
        os = $(if ($p['operatingsystem'].Count) { [string]$p['operatingsystem'][0] } else { $null })
        whenCreated = $(if ($p['whencreated'].Count) { ([datetime]$p['whencreated'][0]).ToUniversalTime() } else { $null })
        lastLogon = $(if ($p['lastlogontimestamp'].Count -and [long]$p['lastlogontimestamp'][0] -gt 0) { [datetime]::FromFileTimeUtc([long]$p['lastlogontimestamp'][0]) } else { $null })
        security = $(if ($p['ntsecuritydescriptor'].Count) { ConvertTo-NimbusAdSecurity $p['ntsecuritydescriptor'][0] } else { $null }) }
}

function Get-NimbusAdOu([string] $Domain, [string] $Ou) {
    # The OU (found, its ACL) and a domain controller of the domain, as this service's account; problem says what went wrong.
    Add-Type -AssemblyName System.DirectoryServices
    $out = [ordered]@{ dc = $null; found = $false; security = $null; problem = $null }
    try { $out.dc = [DirectoryServices.ActiveDirectory.Domain]::GetDomain((New-Object DirectoryServices.ActiveDirectory.DirectoryContext('Domain', $Domain))).FindDomainController().Name }
    catch { $out.problem = "No domain controller of $Domain answered: $($_.Exception.GetBaseException().Message)"; return [pscustomobject]$out }
    try {
        $p = Find-NimbusAdObject -Root "LDAP://$($out.dc)/$Ou" -Filter '(objectClass=*)' -Properties 'distinguishedName' -Scope Base
        $out.found = [bool]$p
        if ($p -and $p['ntsecuritydescriptor'].Count) { $out.security = ConvertTo-NimbusAdSecurity $p['ntsecuritydescriptor'][0] }
        if (-not $p) { $out.problem = "The OU $Ou was not found" }
    }
    catch { $out.problem = "The OU $Ou was not found: $($_.Exception.GetBaseException().Message)" }
    return [pscustomobject]$out
}

function Get-NimbusAdParentDn([string] $Dn) {
    # The container a distinguished name sits in: everything after its first unescaped comma.
    $m = [regex]::Match($Dn, '^(?:[^,\\]|\\.)*,(.+)$')
    $(if ($m.Success) { $m.Groups[1].Value } else { '' })
}

function Format-NimbusAdPath([string] $Dn) {
    # An OU path as people read it, top down: OU=Physical,OU=Computers,OU=Region-A,DC=... is
    # "Region-A / Computers / Physical".
    $parts = @([regex]::Matches($Dn, '(?:[^,\\]|\\.)+') | ForEach-Object { $_.Value.Trim() } | Where-Object { $_ -match '^(OU|CN)=' } |
        ForEach-Object { ($_ -replace '^(OU|CN)=', '') -replace '\\(.)', '$1' })
    [array]::Reverse($parts)
    $parts -join ' / '
}

function Find-NimbusAdHiddenAccount([string] $Domain, [string] $Name) {
    <# The SID of NAME$ by a name lookup (LSA), or $null. Unlike a directory search it also finds an account in an OU this
       service's account may not read, which djoin still runs into (IMG0001140: the search said not in Active Directory, djoin
       said 0x8b0, the account already exists). The domain's DNS name first, then this account's own domain. #>
    $own = ([Security.Principal.WindowsIdentity]::GetCurrent().Name -split '\\')[0]
    foreach ($d in @($Domain, $own) | Where-Object { $_ } | Select-Object -Unique) {
        try { return ([Security.Principal.NTAccount]"$d\$Name`$").Translate([Security.Principal.SecurityIdentifier]).Value } catch { }
    }
    return $null
}

function Get-NimbusAdComputerState([string] $Domain, [string] $Name, [string] $Ou) {
    <# What Active Directory holds for this name, for the check and for a join that ran into an existing account: not there; there,
       where, turned on or not, and whether this service's account may reset it where it is (the Reset Password right on it, in
       any OU, as a reimage reuses the account in place); or there but out of this account's sight (found by name only). #>
    $c = Find-NimbusAdComputer -Domain $Domain -Name $Name
    if (-not $c) {
        $sid = Find-NimbusAdHiddenAccount -Domain $Domain -Name $Name
        if (-not $sid) { return [ordered]@{ exists = $false; name = $Name; domain = $Domain } }
        $account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        return [ordered]@{ exists = $true; name = $Name; domain = $Domain; visible = $false; sid = $sid; dn = $null; where = $null; enabled = $null; canReset = $false; underOu = $false; wouldTidy = $null
            reason ="$Name is already in Active Directory, in a place the join account ($account) cannot see. Remove it from Active Directory, or give the join account read and Reset Password where it is, then press Retry." }
    }
    $underOu = [bool]$Ou -and $c.dn.EndsWith(",$Ou", [StringComparison]::OrdinalIgnoreCase)
    # A domain controller, a server or anything not a computer is never reset, whatever the rights say (2026-11-12).
    $refusal = Get-NimbusAdReuseRefusal -Computer $c -Name $Name
    $canReset = -not $refusal -and [bool]$c.security -and (Test-NimbusAdRight -Security $c.security -Kind Reset -Sids (Get-NimbusAdIdentitySids))
    return [ordered]@{ exists = $true; name = $Name; domain = $Domain; visible = $true; dn = $c.dn; class = $c.class; where = (Format-NimbusAdPath (Get-NimbusAdParentDn $c.dn)); enabled = -not ($c.uac -band 2)
        created = $(if ($c.whenCreated) { $c.whenCreated.ToString('o') } else { $null }); lastLogon = $(if ($c.lastLogon) { $c.lastLogon.ToString('o') } else { $null })
        canReset = [bool]$canReset; underOu = $underOu; reason = $(if ($refusal) { $refusal } elseif (-not $canReset) { Get-NimbusAdResetRefusal -Name $Name -Dn $c.dn } else { $null })
        wouldTidy = $(if ($canReset) { Get-NimbusAdTidyPlan -Computer $c -Ou $Ou } else { $null }) }
}

function Get-NimbusAdReuseRefusal($Computer, [string] $Name) {
    <# Why a reimage may never reuse (reset or tidy) this account whatever the join account's rights, or $null: it is not a computer, or it
       is a domain controller (userAccountControl SERVER_TRUST or PARTIAL_SECRETS, primary group 516 or 521) or a server (its
       operatingSystem). The same rules as domain-computer-retire. #>
    if ([string]$Computer.class -ne 'computer') {
        return "$Name is $(if ($Computer.class) { "a $($Computer.class)" } else { 'not a computer' }) in Active Directory, not a computer account; Nimbus never resets those. Pick another name or remove the conflict in AD."
    }
    if (([int]$Computer.uac -band 0x4002000) -or ([int]$Computer.primaryGroup -in @(516, 521)) -or ([string]$Computer.os -match '(?i)server')) {
        return "$Name is a domain controller or server in Active Directory; Nimbus never resets those. Pick another name or remove the conflict in AD."
    }
    return $null
}

function Get-NimbusAdTidyPlan($Computer, [string] $Ou) {
    <# What a reimage that reuses this computer's account tidies before its join file is made (Nick, 2026-11-11: NYC-DMJ0LQM82 was
       reused where it was, in ToBeDeleted, with an old owner's description): a move into the job's OU when it is not in it (or in an
       OU under it), and its description cleared when it has one. $null for an object a tidy never touches: not a computer, a domain
       controller (writable or read-only) or a server (Get-NimbusAdReuseRefusal). Read only: it says what would happen (the check's wouldTidy). #>
    if (Get-NimbusAdReuseRefusal -Computer $Computer -Name '') { return $null }
    $move = [bool]$Ou -and -not ([string]$Computer.dn).EndsWith(",$Ou", [StringComparison]::OrdinalIgnoreCase)
    return [ordered]@{ moveFrom = $(if ($move) { Get-NimbusAdParentDn $Computer.dn } else { $null }); moveTo = $(if ($move) { $Ou } else { $null })
        clearDescription = [bool][string]$Computer.description }
}

function New-NimbusAdExistsError([string] $Message, $State) {
    # A refusal ServiceNow can act on: the message, and the account as the check reports it (result.computer).
    $e = New-Object Exception $Message
    $e.Data['Result'] = [ordered]@{ computer = $State; exists = $true }
    return $e
}

function Get-NimbusAdResetRefusal([string] $Name, [string] $Dn) {
    # Why a reimage cannot reuse this computer's account, in words for the technician and the device's screen.
    $account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    "$Name is already in Active Directory and the join account ($account) may not reset it ($(Format-NimbusAdPath (Get-NimbusAdParentDn $Dn))). Remove it from Active Directory or give the join account Reset Password there, then press Retry."
}

function Test-NimbusAdParams([string] $Domain, [string] $Ou, [string] $Name) {
    if ($PSBoundParameters.ContainsKey('Name') -and ($Name -notmatch '^[A-Za-z0-9][A-Za-z0-9-]{0,14}$' -or $Name -match '^\d+$')) { throw "Not a computer name: '$Name'" }
    if ($Domain -notmatch '^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { throw "Not a domain name: '$Domain'" }
    if ($Ou -and $Ou -notmatch '^(OU|CN)=[^"]+,DC=[^"]+$') { throw "Not an OU path (OU=...,DC=...): '$Ou'" }
}

function Invoke-NimbusDomainComputerCheck {
    <# A domain-computer-check request (the hybrid join contract, 2026-10-20): whether this name is already a computer in
       Active Directory, where, whether it is turned on, when it last signed in, and whether this service's account may reset
       it where it is (the Reset Password right on it; since 2026-10-26 in any OU, as a reimage reuses the account in place).
       wouldTidy previews what a reuse would tidy (2026-11-11): moveFrom and moveTo (OU DNs, $null when it stays) and
       clearDescription. Read only. #>
    param($Ctx, $Params)
    $name = [string]$Params.name; $domain = [string]$Params.domain; $ou = [string]$Params.ou
    Test-NimbusAdParams -Domain $domain -Ou $ou -Name $name
    return (Get-NimbusAdComputerState -Domain $domain -Name $name -Ou $ou)
}

function Get-NimbusMsiPropertyValue([string] $Path, [string] $Name) {
    # A property of an msi (read only, Windows Installer), or $null; the engine reads msis the same way (Get-NimbusMsiProperty).
    if ($Name -notmatch '^[A-Za-z]+$') { throw "Not an msi property name: '$Name'" }
    try {
        $wi = New-Object -ComObject WindowsInstaller.Installer
        $db = $wi.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $wi, @($Path, 0))
        $view = $db.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $db, @("SELECT Value FROM Property WHERE Property = '$Name'"))
        [void]$view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null)
        $rec = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)
        $v = $(if ($rec) { [string]$rec.GetType().InvokeMember('StringData', 'GetProperty', $null, $rec, 1) } else { $null })
        [void]$view.GetType().InvokeMember('Close', 'InvokeMethod', $null, $view, $null)
        return $v
    }
    catch { return $null }
    finally {
        # Every Windows Installer object let go, or the msi stays open and its folder cannot be removed (found by the test: a copy of
        # each inspected msi was left in TEMP).
        foreach ($o in @($rec, $view, $db, $wi)) { if ($o) { try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($o) } catch { } } }
        $rec = $null; $view = $null; $db = $null; $wi = $null
        [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    }
}

function Invoke-NimbusContentInspect {
    <# A content-inspect request (laptop, 2026-11-06: the Content Library's "Use in sequences"; Nick wants Cisco updates done in
       ServiceNow): reads a file uploaded to the Content Library through its read link and says what it is, so ServiceNow can fill a
       step in (the Cisco step's version must match the msi's ProductVersion; the engine refuses a mismatch). params: url (an HTTPS
       read link to Azure Blob storage), sha256 (checked before anything is read), name. An msi: productVersion, productName,
       manufacturer, productCode; an msi, exe, dll, cab or ps1: its Authenticode signature (status, signer, issuer, thumbprint); an xml:
       its root element (AnyConnectProfile for a Secure Client profile). Nothing is kept. -Fetch is for tests. #>
    param($Ctx, $Params, [scriptblock] $Fetch = { param($u, $p) Invoke-WebRequest -Uri $u -OutFile $p -UseBasicParsing -TimeoutSec 900 })
    $url = [string]$Params.url; $sha = ([string]$Params.sha256).ToLowerInvariant(); $name = [string]$Params.name
    $u = $null; try { $u = [Uri]$url } catch { }
    if (-not $u -or $u.Scheme -ne 'https') { throw 'content-inspect needs an HTTPS read link' }
    if (-not $u.Host.ToLowerInvariant().EndsWith('.blob.core.windows.net')) { throw "content-inspect reads Azure Blob links only, not $($u.Host)" }
    if ($sha -notmatch '^[0-9a-f]{64}$') { throw 'content-inspect needs the file''s SHA-256' }
    if (-not $name) { $name = [IO.Path]::GetFileName($u.AbsolutePath) }
    $ext = [IO.Path]::GetExtension($name).ToLowerInvariant()
    if ($ext -notin '.msi', '.exe', '.dll', '.cab', '.ps1', '.xml', '.zip') { throw "content-inspect does not read $ext files" }
    $dir = Join-Path $env:TEMP ('inspect-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    try {
        $file = Join-Path $dir ('file' + $ext)
        & $Fetch $url $file
        $got = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($got -ne $sha) { throw "The file's SHA-256 is $got, not the one ServiceNow holds ($sha)" }
        $out = [ordered]@{ name = $name; kind = $ext.TrimStart('.'); size = (Get-Item -LiteralPath $file).Length; sha256 = $got }
        if ($ext -eq '.msi') {
            $out.productVersion = Get-NimbusMsiPropertyValue $file 'ProductVersion'; $out.productName = Get-NimbusMsiPropertyValue $file 'ProductName'
            $out.manufacturer = Get-NimbusMsiPropertyValue $file 'Manufacturer'; $out.productCode = Get-NimbusMsiPropertyValue $file 'ProductCode'
        }
        if ($ext -in '.msi', '.exe', '.dll', '.cab', '.ps1') {
            $sig = Get-AuthenticodeSignature -LiteralPath $file
            $c = $sig.SignerCertificate
            $out.signature = [ordered]@{ status = [string]$sig.Status; signer = $(if ($c) { $c.GetNameInfo('SimpleName', $false) } else { $null })
                subject = $(if ($c) { $c.Subject } else { $null }); issuer = $(if ($c) { $c.GetNameInfo('SimpleName', $true) } else { $null }); thumbprint = $(if ($c) { $c.Thumbprint } else { $null }) }
        }
        if ($ext -eq '.xml') { try { $x = [xml][IO.File]::ReadAllText($file); $out.root = $x.DocumentElement.LocalName } catch { $out.root = $null; $out.problem = 'not well-formed XML' } }
        return $out
    }
    finally {
        [GC]::Collect(); [GC]::WaitForPendingFinalizers()
        Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $dir) { Start-Sleep -Milliseconds 500; Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $dir) { Write-NimbusServerLog "content-inspect could not remove $dir" 'WARN' }
    }
}

function Remove-NimbusAdComputerObject([string] $Domain, [string] $Dn) {
    # Deletes a computer object and what it holds (its BitLocker recovery objects; IntuneSync keeps those keys) as this service's account.
    Add-Type -AssemblyName System.DirectoryServices
    $e = New-Object DirectoryServices.DirectoryEntry("LDAP://$Domain/$Dn")
    try { $e.psbase.DeleteTree() } finally { $e.psbase.Dispose() }
}

function Invoke-NimbusDomainComputerRetire {
    <# A domain-computer-retire request (Nick, 2026-11-06: an Entra reimage of a device that was on the domain removes its old computer
       object; "IntuneSync would record old bitlocker keys and stuff so just clean up. Just make sure it matches the same record we have
       to be cautious!"). Removes NAME$ only when every check holds, and says which one did not otherwise:
         - a computer object, not a domain controller, not a server;
         - its objectSid equals params.sid, the onPremisesSecurityIdentifier of this device's own old Entra record (ServiceNow finds it
           through the device's old Intune record, by serial, before the image starts): two records agree it is the same device;
         - it existed before the job started (params.jobStarted) and has not signed in to the domain since;
         - it is under params.ou when one is given.
       params.mode report (the default) changes nothing and says what delete would do. Returns what it found and did. #>
    param($Ctx, $Params)
    $name = [string]$Params.name; $domain = [string]$Params.domain; $ou = [string]$Params.ou; $sid = [string]$Params.sid
    $mode = $(if ([string]$Params.mode -eq 'delete') { 'delete' } else { 'report' })
    Test-NimbusAdParams -Domain $domain -Ou $ou -Name $name
    if ($sid -and $sid -notmatch '^S-1-5-21(-\d+){4}$') { throw "Not a computer SID: '$sid'" }
    $started = $null
    if ([string]$Params.jobStarted) { try { $started = ([datetime]::Parse([string]$Params.jobStarted, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind)).ToUniversalTime() } catch { throw "Not a time: '$($Params.jobStarted)'" } }
    $out = [ordered]@{ name = $name; domain = $domain; mode = $mode; found = $false; dn = $null; sid = $null; deleted = $false; wouldDelete = $false; refused = $null }
    $c = Find-NimbusAdComputer -Domain $domain -Name $name
    if (-not $c) { return $out }
    $out.found = $true; $out.dn = $c.dn; $out.sid = $c.sid
    $why = @()
    if ($c.class -and $c.class -ne 'computer') { $why += "it is a $($c.class), not a computer" }
    if ($c.uac -band 8192) { $why += 'it is a domain controller' }
    if ($c.os -match '(?i)server') { $why += "it runs $($c.os)" }
    if (-not $sid) { $why += 'no old Entra record of this device names an AD computer, so nothing proves it is the same device' }
    elseif ($c.sid -ne $sid) { $why += "its SID ($($c.sid)) is not the one in this device's old Entra record ($sid), so it is not the same device" }
    if (-not $started) { $why += 'the job start time was not sent' }
    else {
        if (-not $c.whenCreated -or $c.whenCreated -ge $started) { $why += 'it was not there before this job started' }
        if ($c.lastLogon -and $c.lastLogon -ge $started) { $why += 'it signed in to the domain after this job started' }
    }
    if ($ou -and -not $c.dn.EndsWith(",$ou", [StringComparison]::OrdinalIgnoreCase)) { $why += "it is not under $(Format-NimbusAdPath $ou)" }
    if ($why.Count) { $out.refused = ($why -join '; '); return $out }
    if ($mode -eq 'report') { $out.wouldDelete = $true; return $out }
    try { Remove-NimbusAdComputerObject -Domain $domain -Dn $c.dn }
    catch { $out.refused = "the delete was refused ($($_.Exception.GetBaseException().Message))"; return $out }
    if (Find-NimbusAdComputer -Domain $domain -Name $name) { $out.refused = 'it was still in Active Directory after the delete'; return $out }
    $out.deleted = $true
    return $out
}

function Invoke-NimbusDomainJoinTest {
    <# A domain-join-test request (Settings, Domain Join, Test): as this service's account, reaches a domain controller, finds
       the OU, and reads whether the account may create computers there and reset computers in it; and whether djoin is on
       this server. Read only: nothing is created or changed in Active Directory. #>
    param($Ctx, $Params)
    $domain = [string]$Params.domain; $ou = [string]$Params.ou
    Test-NimbusAdParams -Domain $domain -Ou $ou
    $djoinExe = $(if ($env:NIMBUS_DJOIN_EXE) { $env:NIMBUS_DJOIN_EXE } else { Join-Path $env:SystemRoot 'System32\djoin.exe' })
    $t = [ordered]@{ ok = $false; account = [Security.Principal.WindowsIdentity]::GetCurrent().Name; dc = $null; ouFound = $false
        canCreateComputers = $null; canResetExisting = $null; djoin = (Test-Path $djoinExe); problems = @() }
    $o = Get-NimbusAdOu -Domain $domain -Ou $ou
    $t.dc = $o.dc; $t.ouFound = [bool]$o.found
    if ($o.problem) { $t.problems += $o.problem }
    if ($o.found -and $o.security) {
        $sids = Get-NimbusAdIdentitySids
        $t.canCreateComputers = Test-NimbusAdRight -Security $o.security -Kind CreateComputer -Sids $sids
        $t.canResetExisting = Test-NimbusAdRight -Security $o.security -Kind ResetChildComputers -Sids $sids
        if (-not $t.canCreateComputers) { $t.problems += "$($t.account) may not create computers in $ou" }
        if (-not $t.canResetExisting) { $t.problems += "$($t.account) may not reset computers in $ou (reuse cannot work)" }
    }
    if (-not $t.djoin) { $t.problems += "djoin.exe is not on this server ($djoinExe)" }
    $t.ok = [bool]($t.dc -and $t.ouFound -and $t.canCreateComputers -and $t.djoin)
    return $t
}
#endregion

#region New SAS links from ServiceNow (set-links)
function Get-NimbusLinkKey {
    # This server's key for the SAS links ServiceNow sends in a set-links request, so links are fixed
    # or renewed without a visit to the server (Nick, 2026-10-09). RSA 4096 in this computer's
    # certificate store, private key not exportable, made once. Only the public certificate leaves
    # the server (heartbeat linkKey).
    param([switch] $NoCreate)
    $subject = "CN=Nimbus Server link key $env:COMPUTERNAME"
    $c = @(Get-ChildItem Cert:\LocalMachine\My | Where-Object { $_.Subject -eq $subject -and $_.HasPrivateKey } | Sort-Object NotAfter -Descending) | Select-Object -First 1
    if ($c -or $NoCreate) { return $c }
    return (New-SelfSignedCertificate -Subject $subject -Type DocumentEncryptionCert -KeyAlgorithm RSA -KeyLength 4096 -KeyExportPolicy NonExportable `
        -Provider 'Microsoft Software Key Storage Provider' -CertStoreLocation Cert:\LocalMachine\My -NotAfter (Get-Date).AddYears(30) -FriendlyName 'Nimbus Server link key')
}

function Get-NimbusLinkKeyInfo {
    # For the heartbeat: the public certificate ServiceNow encrypts new links to. One link per
    # RSA-OAEP block (a SAS URL is about 250 bytes, a block holds up to 446 with SHA-256).
    try { $c = Get-NimbusLinkKey } catch { return [ordered]@{ error = "No link key: $($_.Exception.Message)" } }
    return [ordered]@{ thumbprint = $c.Thumbprint; cert = [Convert]::ToBase64String($c.RawData); alg = 'RSA-OAEP'; paddings = @('oaep-sha256', 'oaep-sha1'); maxBytes = 446 }
}

function Unprotect-NimbusLink([string] $Cipher, [string] $Padding = 'oaep-sha256') {
    $c = Get-NimbusLinkKey -NoCreate
    if (-not $c) { throw 'This server has no link key yet' }
    $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($c)
    $pad = switch ($Padding) {
        'oaep-sha256' { [Security.Cryptography.RSAEncryptionPadding]::OaepSHA256 }
        'oaep-sha1' { [Security.Cryptography.RSAEncryptionPadding]::OaepSHA1 }
        default { throw "Unknown padding '$Padding' (oaep-sha256 or oaep-sha1)" }
    }
    try { $plain = $rsa.Decrypt([Convert]::FromBase64String($Cipher), $pad) }
    catch { throw "A link could not be decrypted with this server's link key ($Padding)" }
    try { return [Text.Encoding]::UTF8.GetString($plain) } finally { [Array]::Clear($plain, 0, $plain.Length) }
}

function Set-NimbusServerLinks {
    # A signed set-links request: new SAS links, each encrypted to this server's link key. They are
    # used only after every check Setup makes passes with them (permissions, expiry, the right
    # containers, a test file and this server's status written and read back); otherwise the old
    # links stay. The links are never written to a log or a result.
    param($Ctx, $Params)
    if ($Ctx.Config.azure.auth -ne 'sas') { throw 'This server signs in to Azure without SAS links' }
    $key = Get-NimbusLinkKey -NoCreate
    if (-not $Params.keyThumbprint) { throw 'The request names no link key (params.keyThumbprint)' }
    if (-not $key -or $key.Thumbprint -ne [string]$Params.keyThumbprint) {
        throw "The links were encrypted for another key ($($Params.keyThumbprint)); this server's link key is $(if ($key) { $key.Thumbprint } else { 'not made yet' }). Nothing changed."
    }
    $padding = $(if ($Params.padding) { [string]$Params.padding } else { 'oaep-sha256' })
    $new = @{}
    if ($Params.media) { $new.mediaSas = Unprotect-NimbusLink ([string]$Params.media) $padding }
    if ($Params.requests) { $new.requestsSas = Unprotect-NimbusLink ([string]$Params.requests) $padding }
    if ($Params.web) { $new.webSas = Unprotect-NimbusLink ([string]$Params.web) $padding }
    if (-not $new.Count) { throw 'The request holds no links (params.media, params.requests)' }
    $merged = @{}
    foreach ($k in $Ctx.Secrets.Keys) { $merged[$k] = $Ctx.Secrets[$k] }
    foreach ($k in $new.Keys) { $merged[$k] = $new[$k] }
    try { Test-NimbusAzureConnection $Ctx.Config $merged -Running | Out-Null }
    catch { throw "The new links were not used, the old ones stay: $($_.Exception.Message)" }
    Save-NimbusServerSecrets -Secrets $new -ServiceAccount ([string]$Ctx.Config.service.account)
    $Ctx.Secrets = $merged
    $links = Get-NimbusSasLinks $Ctx.Config $merged
    $until = @(Get-NimbusSasStatus $Ctx.Config $merged | ForEach-Object { $_.text }) -join ' '
    $text = "New links in use: boot media $($links.media), requests $($links.requests)$(if ($links.web) { ", Azure Boot site $($links.web)" }). $until"
    Write-NimbusServerLog $text
    return $text
}
#endregion

#region Azure Boot site (docs/13): the Current boot image at fixed links in the static website
# Next to each ISO, the files wimboot starts it from (newer loaders try them first, and fall back to the ISO itself): iPXE's
# signed wimboot (engine\ipxe, pinned here) and four files out of that same ISO. The boot manager (bootx64.efi) depends on the signing,
# proven under Secure Boot with Microsoft's keys (VirtualBox, 2026-11-09), and its embedded signature is checked before anything goes up:
# 2011: the ISO file system's EFI\Boot\bootx64.efi (Microsoft Windows Production PCA 2011).
# 2023: Windows\Boot\EFI_EX\bootmgfw_EX.efi from inside that ISO's boot.wim (Windows UEFI CA 2023). The 2023 ISO's file-system copy is
#       2011-signed, and the file in its El Torito boot image is the CD loader, not a boot manager (wimboot: 0x8000000000000011).
$script:NimbusWimbootSha256 = '5f067ccdc4d084d5bf77b6c853bd0f8402dfc2b4cd1b103d358993ae97fae8e3'
$script:NimbusBootSiteFiles = [ordered]@{ 'bootx64.efi' = 'EFI\Boot\bootx64.efi'; 'BCD' = 'EFI\Microsoft\Boot\BCD'; 'boot.sdi' = 'boot\boot.sdi'; 'boot.wim' = 'sources\boot.wim' }

function Get-NimbusBootSitePlan {
    # Each signing's ISO in the boot media container, and the fixed name in $web that replaces the last one, so a link stored in
    # a device's firmware never changes. folder is where the wimboot files go (the ISO's own folder); manifest names the ISO's hash.
    # A prod boot image always takes the fixed names devices boot (boot/<signing>/). Any other environment takes them only with -Main
    # (Publish-NimbusBootSite decides: as before 0.1.163 until a prod boot image owns the site, 2026-12-05 hot swap); otherwise it
    # gets its own folder, boot/<environment>/<signing>/, so a dev server sharing this storage never replaces what Prod's devices boot.
    # owner: the site's own record of what is in that folder (read before a publish, written after it).
    param([string] $Version, [string] $Environment, [string[]] $Signings, [switch] $Main)
    if ($Environment -notmatch '^[a-z0-9][a-z0-9-]{0,31}$') { throw "The boot image environment '$Environment' is not a name the Azure Boot site can use (letters, digits and dashes)" }
    $root = $(if ($Environment -eq 'prod' -or $Main) { 'boot' } else { "boot/$($Environment.ToLowerInvariant())" })
    return @($Signings | ForEach-Object { [ordered]@{ signing = $_
        source = "boot/$Version/$Environment-$_/Nimbus-Boot-$Version-$Environment-$_.iso"; target = "$root/$_/nimbus-boot.iso"
        manifest = "boot/$Version/$Environment-$_/Nimbus-Boot-$Version-$Environment-$_.json"; folder = "$root/$_"; owner = "$root/$_/nimbus-boot.json" } })
}

function Assert-NimbusServerRole($Ctx, [string] $Environment, [string] $Verb) {
    # A dev server never builds or publishes a prod boot image (so the Azure Boot site's device files, which only a prod one takes,
    # can never come from dev: Nick, 2026-12-05, "i dont ever want ipxe to point to dev"), whatever its ServiceNow asks, even after
    # a clone copied Prod's settings into dev. A Prod server builds and publishes prod ones only.
    $role = [string]$Ctx.Config.instance.role
    if ($role -eq 'dev' -and $Environment -eq 'prod') {
        throw "This is the dev Nimbus Server: it never $Verb a prod boot image, so the Azure Boot site's device files never come from dev. Prod boot images come from the Prod server; check this ServiceNow's nimbus.boot.environment (it should be dev)."
    }
    if ($role -eq 'prod' -and $Environment -ne 'prod') {
        throw "This is the Prod Nimbus Server: it $Verb prod boot images only, and this request is for '$Environment'. Dev boot images come from the dev server."
    }
}

function Set-NimbusServerRole {
    <# Marks this server as Prod's or dev's. Run on the server as an administrator; the service restarts (a build running then is
       answered as interrupted). prod: builds and publishes prod boot images only and updates from promoted releases only
       (prod-server-v<x.y.z>, Promote-NimbusServer.ps1); with -ServiceNow it runs requests from that ServiceNow instance only.
       dev: never a prod boot image, updates from every release (server-v<x.y.z>). #>
    param([Parameter(Mandatory)] [ValidateSet('prod', 'dev')] [string] $Role, [string] $ServiceNow, [switch] $NoRestart)
    if ($ServiceNow -and $ServiceNow.Trim() -notmatch '^[A-Za-z0-9-]+$') { throw "'$ServiceNow' is not a ServiceNow instance name (the part before .service-now.com)" }
    $c = Read-NimbusServerConfig
    $c.instance.role = $Role
    $c.instance.serviceNow = $(if ($ServiceNow) { $ServiceNow.Trim().ToLowerInvariant() } else { '' })
    $c.update.tagPrefix = $(if ($Role -eq 'prod') { 'prod-server-v' } else { 'server-v' })
    Save-NimbusServerConfig $c
    Write-NimbusServerLog "This server is now $Role's$(if ($c.instance.serviceNow) { " (requests from $($c.instance.serviceNow) only)" }); updates from $($c.update.tagPrefix)<version> releases"
    if (-not $NoRestart -and (Get-Service $script:ServiceName -ErrorAction SilentlyContinue)) { Restart-Service $script:ServiceName }
    [pscustomobject]@{ role = $Role; serviceNow = $c.instance.serviceNow; updates = "$($c.update.tagPrefix)<version>"; restarted = (-not $NoRestart) }
}

function Get-NimbusWimboot {
    # The signed wimboot shipped with this server, only when it is exactly the pinned file.
    param([string] $Path = (Join-Path $script:AppRoot 'engine\ipxe\wimboot'))
    if (-not (Test-Path -LiteralPath $Path)) { throw 'wimboot is missing from this Nimbus Server (engine\ipxe\wimboot)' }
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $script:NimbusWimbootSha256) { throw 'wimboot does not match its pinned SHA-256' }
    return $Path
}

function Export-NimbusIsoFiles {
    # Copies files out of an ISO (mounted read only, no drive letter, always unmounted). $Files: name to write = path inside the ISO.
    param([Parameter(Mandatory)] [string] $Iso, [Parameter(Mandatory)] [string] $To, [Parameter(Mandatory)] $Files)
    New-Item -ItemType Directory -Force -Path $To | Out-Null
    $d = Mount-DiskImage -ImagePath $Iso -StorageType ISO -Access ReadOnly -NoDriveLetter -PassThru
    try {
        $root = [string]($d | Get-Volume).Path
        if (-not $root) { throw "Windows mounted $(Split-Path $Iso -Leaf) but shows no volume for it" }
        foreach ($n in $Files.Keys) {
            $from = $root + $Files[$n]; $out = Join-Path $To $n
            if (-not [IO.File]::Exists($from)) { throw "$(Split-Path $Iso -Leaf) has no $($Files[$n])" }
            if (Test-Path -LiteralPath $out) { [IO.File]::SetAttributes($out, 'Normal') }
            [IO.File]::Copy($from, $out, $true); [IO.File]::SetAttributes($out, 'Normal')
        }
    } finally { Dismount-DiskImage -ImagePath $Iso | Out-Null }
}

function Export-NimbusWimFile {
    # One file out of a WIM image: mounted read only under $MountDir, always dismounted with nothing kept.
    param([Parameter(Mandatory)] [string] $Wim, [Parameter(Mandatory)] [string] $File, [Parameter(Mandatory)] [string] $To, [Parameter(Mandatory)] [string] $MountDir, [int] $Index = 1)
    New-Item -ItemType Directory -Force -Path $MountDir | Out-Null
    Mount-WindowsImage -ImagePath $Wim -Index $Index -Path $MountDir -ReadOnly -ErrorAction Stop | Out-Null
    try {
        $from = Join-Path $MountDir $File
        if (-not (Test-Path -LiteralPath $from)) { throw "$(Split-Path $Wim -Leaf) has no $File" }
        Copy-Item -LiteralPath $from -Destination $To -Force; [IO.File]::SetAttributes($To, 'Normal')
    } finally { Dismount-WindowsImage -Path $MountDir -Discard -ErrorAction SilentlyContinue | Out-Null }
}

function Export-NimbusBootSiteFiles {
    # The files wimboot needs from one signing's ISO, in $To, with the boot manager that signing's firmware accepts (checked).
    param([Parameter(Mandatory)] [string] $Iso, [Parameter(Mandatory)] [string] $To, [Parameter(Mandatory)] [ValidateSet('2023', '2011')] [string] $Signing)
    Export-NimbusIsoFiles -Iso $Iso -To $To -Files $script:NimbusBootSiteFiles
    $mgr = Join-Path $To 'bootx64.efi'
    if ($Signing -eq '2023') { Export-NimbusWimFile -Wim (Join-Path $To 'boot.wim') -File 'Windows\Boot\EFI_EX\bootmgfw_EX.efi' -To $mgr -MountDir "$To-mount" }
    if (-not (Test-NimbusEfiSigning -Path $mgr -Signing $Signing)) {
        $want = @{ '2023' = 'Windows UEFI CA 2023'; '2011' = 'Microsoft Windows Production PCA 2011' }[$Signing]
        $got = try { Get-NimbusEfiSigner $mgr } catch { $null }
        throw "The boot manager for Secure Boot $Signing in $(Split-Path $Iso -Leaf) is not signed by $want (signed by: $(if ($got) { $got } else { 'nothing readable' })), so the Azure Boot site was not changed"
    }
}

function Save-NimbusBlobFile {
    # A blob to a file, streamed (an ISO this server no longer holds).
    param([Parameter(Mandatory)] [string] $Url, [Parameter(Mandatory)] [string] $File, [string] $BearerToken)
    $req = [Net.HttpWebRequest]::Create($Url); $req.Method = 'GET'; $req.Timeout = 60000; $req.ReadWriteTimeout = 300000
    $req.Headers.Add('x-ms-version', '2021-08-06')
    if ($BearerToken) { $req.Headers.Add('Authorization', "Bearer $BearerToken") }
    try { $resp = $req.GetResponse() } catch { throw "Could not download $(Split-Path $File -Leaf) from the boot media container: $($_.Exception.GetBaseException().Message)" }
    try {
        $fs = [IO.File]::Create($File)
        try { $resp.GetResponseStream().CopyTo($fs, 4MB) } finally { $fs.Dispose() }
    } finally { $resp.Dispose() }
}

function Publish-NimbusBootSite {
    # A signed publish-boot-site request (ServiceNow, when a boot image becomes Current): Azure copies the ISOs into $web, and this
    # server puts the wimboot files next to each one. The files come out of the very ISO that is published (its hash checked against
    # its manifest): this server's own copy in Builds when it still has it, a download from the boot media container when not.
    # Everything is fetched and checked before the first upload, and each ISO is copied after its files.
    # Where (the Prod move, 2026-12-05, a hot swap with devices imaging all along): a prod boot image goes to the files devices boot
    # and marks the site as Prod's (boot/<signing>/nimbus-boot.json). Until then another environment goes there too, as before, so
    # today's imaging carries on unchanged; once Prod owns the site it goes to boot/<environment>/ instead, and a dev server (role
    # dev) always does. -Takeover (Restore-NimbusBootSite, Nick's rollback at the cutover) puts any boot image there, and its owner.
    param($Ctx, $Params, [switch] $Takeover)
    $version = [string]$Params.version; $environment = [string]$Params.environment
    if ($version -notmatch '^\d+\.\d+\.\d+$' -or -not $environment) { throw 'The request names no boot image (params.version, params.environment)' }
    if (-not $Takeover) { Assert-NimbusServerRole $Ctx $environment 'publishes' }
    if (-not $Ctx.Secrets.webSas) { throw 'No link for the Azure Boot site yet: use Send New Links on USB and Boot Media first' }
    $signings = @($Ctx.Config.boot.signings)
    $main = $Takeover -or $environment -eq 'prod'
    $ownedBy = $null
    if (-not $main -and [string]$Ctx.Config.instance.role -ne 'dev') {
        # Who owns the files devices boot: read, never guessed (a link that cannot read them publishes nothing).
        foreach ($p in @(Get-NimbusBootSitePlan -Version $version -Environment $environment -Signings $signings -Main)) {
            try { $o = Get-NimbusBlobText -ContainerSasUrl $Ctx.Secrets.webSas -BlobPath $p.owner }
            catch { throw "Could not read the Azure Boot site's $($p.owner) ($($_.Exception.Message)), so it is not known whether Prod owns the files devices boot; nothing was changed. The site link needs read permission." }
            if ($o) { try { $j = $o | ConvertFrom-Json; if ([string]$j.environment -eq 'prod') { $ownedBy = $j } } catch { } }
        }
        $main = -not $ownedBy
    }
    $wimboot = Get-NimbusWimboot
    $media = Get-NimbusStorageAccess $Ctx.Config $Ctx.Secrets 'media'
    $work = Join-Path $Ctx.Workspace ('Site-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    try {
        $plan = @(Get-NimbusBootSitePlan -Version $version -Environment $environment -Signings $signings -Main:$main)
        foreach ($p in $plan) {
            $text = Get-NimbusBlobText -ContainerSasUrl $media.Url -BearerToken $media.Token -BlobPath $p.manifest
            if (-not $text) { throw "Boot image $version ($environment, Secure Boot $($p.signing)) is not in the boot media container" }
            $want = [string]($text | ConvertFrom-Json).iso.sha256
            $leaf = Split-Path $p.source -Leaf
            $dir = Join-Path $work $p.signing
            New-Item -ItemType Directory -Force -Path $dir | Out-Null
            $iso = Join-Path $Ctx.Workspace "Builds\$version\$leaf"; $fetched = $false
            if (-not (Test-Path -LiteralPath $iso) -or (Get-FileHash -LiteralPath $iso -Algorithm SHA256).Hash.ToLowerInvariant() -ne $want) {
                $iso = Join-Path $work $leaf; $fetched = $true
                Save-NimbusBlobFile -Url (Get-NimbusBlobUrl -ContainerSasUrl $media.Url -BlobPath $p.source) -File $iso -BearerToken $media.Token
                if ((Get-FileHash -LiteralPath $iso -Algorithm SHA256).Hash.ToLowerInvariant() -ne $want) { throw "$leaf from the boot media container does not match its manifest (hash differs)" }
            }
            Export-NimbusBootSiteFiles -Iso $iso -To $dir -Signing $p.signing
            if ($fetched) { Remove-Item -LiteralPath $iso -Force -ErrorAction SilentlyContinue }
        }
        $done = @(foreach ($p in $plan) {
            $dir = Join-Path $work $p.signing
            Send-NimbusBlob -ContainerSasUrl $Ctx.Secrets.webSas -BlobPath "$($p.folder)/wimboot" -File $wimboot | Out-Null
            foreach ($n in $script:NimbusBootSiteFiles.Keys) { Send-NimbusBlob -ContainerSasUrl $Ctx.Secrets.webSas -BlobPath "$($p.folder)/$n" -File (Join-Path $dir $n) | Out-Null }
            $size = Copy-NimbusBlobInAzure -SourceUrl (Get-NimbusBlobUrl -ContainerSasUrl $media.Url -BlobPath $p.source) `
                -TargetUrl (Get-NimbusBlobUrl -ContainerSasUrl $Ctx.Secrets.webSas -BlobPath $p.target) -ContentType 'application/vnd.efi-iso'
            [ordered]@{ signing = $p.signing; blob = $p.target; size = $size }
        })
    } finally { if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue } }
    $stamp = [ordered]@{ version = $version; environment = $environment; published = (Get-Date).ToUniversalTime().ToString('o'); server = $env:COMPUTERNAME; takeover = [bool]$Takeover }
    $bytes = (New-Object Text.UTF8Encoding($false)).GetBytes(($stamp | ConvertTo-Json))
    foreach ($p in $plan) { Send-NimbusBlob -ContainerSasUrl $Ctx.Secrets.webSas -BlobPath $p.owner -Bytes $bytes -ContentType 'application/json' | Out-Null }
    $where = $(if ($main) { 'the files devices boot' } else { "its own folder (Prod's boot image $($ownedBy.version) stays on the files devices boot)" })
    $text = "Azure Boot site has Nimbus Boot $version ($environment) in $where`: $(($done | ForEach-Object { $_.blob }) -join ', '), each with its wimboot files"
    Write-NimbusServerLog $text
    return [ordered]@{ text = $text; files = $done; main = [bool]$main }
}

function Restore-NimbusBootSite {
    <# Nick's rollback at the Prod cutover: puts a boot image already in the boot media container (for example dev's 1.9.0) back on the
       Azure Boot site's files devices boot, whoever owns them now, and makes its environment their owner (so with dev's, the site is
       back as it was before Prod took it over). Run on a Nimbus Server as an administrator. Any later prod boot image made Current
       takes the files back. #>
    param([Parameter(Mandatory)] [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version, [Parameter(Mandatory)] [string] $Environment)
    $config = Read-NimbusServerConfig
    $ctx = [pscustomobject]@{ Config = $config; Secrets = (Read-NimbusServerSecrets); Workspace = [string]$config.workspace }
    Publish-NimbusBootSite $ctx ([pscustomobject]@{ version = $Version; environment = $Environment }) -Takeover
}
#endregion

function Get-NimbusStorageAccess {
    # Where and how to upload to a container: a container SAS URL, or a plain container URL and a token.
    param($Config, [hashtable] $Secrets, [ValidateSet('media', 'requests')] [string] $Container = 'media')
    if ($Config.azure.auth -eq 'sas') {
        $url = if ($Container -eq 'requests') { $Secrets.requestsSas } else { $Secrets.mediaSas }
        if (-not $url) { throw "No SAS URL for the $Container container" }
        # Boot media and engines never go into the wrong container. The requests channel stays open,
        # so the server still reports the problem and still takes Update Now.
        if ($Container -eq 'media') { $links = Get-NimbusSasLinks $Config $Secrets; if ($links.problem) { throw $links.problem } }
        return [pscustomobject]@{ Url = [string]$url; Token = $null }
    }
    $name = if ($Container -eq 'requests') { $Config.azure.requestsContainer } else { $Config.azure.mediaContainer }
    return [pscustomobject]@{ Url = (Get-NimbusStorageEndpoint $Config) + '/' + $name; Token = (Get-NimbusStorageToken $Config $Secrets) }
}
#endregion

#region Connection test (Setup, Connections page)
function Test-NimbusAzureConnection($Config, [hashtable] $Secrets, [switch] $Running) {
    # Everything Setup can check before it installs: what each SAS link allows and until when,
    # ServiceNow's certificate, an upload to the media container, this server's status written to
    # the requests container and read back, and the signature of any request already waiting.
    # Nothing is ever deleted. -Running: new links for a server already at work (set-links). A
    # requests container shared with a server for another ServiceNow is then no reason to refuse the
    # links (the worker already leaves that server's requests alone); Setup refuses it.
    $script:StorageToken = $null
    $sas = @(Get-NimbusSasStatus $Config $Secrets)
    $bad = @($sas | Where-Object { $_.state -eq 'fail' })
    if ($bad.Count) { throw (($bad | ForEach-Object { $_.text }) -join ' ') }
    $links = Get-NimbusSasLinks $Config $Secrets
    if ($links -and $links.problem) { throw $links.problem }
    $cert = Get-NimbusSigningCert ([string]$Config.requests.signingCert)
    $media = Get-NimbusStorageAccess $Config $Secrets 'media'
    $stamp = [Text.Encoding]::UTF8.GetBytes("Nimbus Server test from $env:COMPUTERNAME at $((Get-Date).ToUniversalTime().ToString('o'))")
    Send-NimbusBlob -ContainerSasUrl $media.Url -BearerToken $media.Token -BlobPath "server-test/$env:COMPUTERNAME.txt" -Bytes $stamp -ContentType 'text/plain' | Out-Null
    $ch = Get-NimbusStorageAccess $Config $Secrets 'requests'
    $facts = Get-NimbusServerFacts $Config $Secrets
    $facts.lastSeen = (Get-Date).ToUniversalTime().ToString('o'); $facts.setup = $true
    Write-NimbusChannelJson $ch "servers/$env:COMPUTERNAME.json" $facts
    if (-not (Get-NimbusBlobText -ContainerSasUrl $ch.Url -BearerToken $ch.Token -BlobPath "servers/$env:COMPUTERNAME.json")) { throw 'Wrote this server''s status to the requests container but could not read it back' }
    # A dev Nimbus Server set up on Prod's requests container (or the other way round) would see the other ServiceNow's requests.
    $others = @(Get-NimbusChannelNeighbours $ch ([string]$Config.requests.thumbprint))
    if ($others.Count -and -not $Running) {
        throw "$($others -join ' and ') already uses the requests container $([string]$Config.azure.requestsContainer) and trusts a different ServiceNow certificate. Each ServiceNow instance needs its own requests container (for example nimbus-requests-dev for the dev instance); the boot media container can be shared."
    }
    $answered = @{}
    foreach ($n in @(Get-NimbusBlobNames -ContainerSasUrl $ch.Url -BearerToken $ch.Token -Prefix 'results/')) { $answered[(Get-NimbusRequestId $n)] = $true }
    $open = @(Get-NimbusBlobNames -ContainerSasUrl $ch.Url -BearerToken $ch.Token -Prefix 'requests/' | Where-Object { -not $answered[(Get-NimbusRequestId $_)] } | Sort-Object)
    $sig = ''
    # With such a neighbour (only when -Running) the newest request may be theirs, signed by their ServiceNow.
    if ($open.Count -and -not $others.Count) {
        $newest = $open[-1]
        try { Read-NimbusSignedJson (Get-NimbusBlobText -ContainerSasUrl $ch.Url -BearerToken $ch.Token -BlobPath $newest) $cert | Out-Null }
        catch { throw "A request is waiting ($newest), but $($_.Exception.Message). Check that this is the certificate ServiceNow signs with." }
        $sig = ' The newest is signed by ServiceNow''s certificate.'
    }
    $note = ''
    $warn = @($sas | Where-Object { $_.state -eq 'warn' })
    if ($warn.Count) { $note = ' ' + (($warn | ForEach-Object { $_.text }) -join ' ') }
    elseif ($sas.Count) { $note = ' The links are valid until ' + ([datetime]($sas | Sort-Object { [datetime]$_.expires } | Select-Object -First 1).expires).ToLocalTime().ToString('MMM d, yyyy') + '; the console warns two weeks before.' }
    $mName = ([Uri]$media.Url).AbsolutePath.Trim('/').Split('/')[-1]; $rName = ([Uri]$ch.Url).AbsolutePath.Trim('/').Split('/')[-1]
    [pscustomobject]@{ ok = $true; text = "Wrote a test file in $mName and this server's status in $rName. $($open.Count) request$(if ($open.Count -ne 1) { 's' }) waiting.$sig$note" }
}
#endregion

#region Builds
function Get-NimbusTemplateDir { Join-Path $env:ProgramData 'OSDCloud\Templates\Nimbus' }

function Update-NimbusTemplate {
    # The OSDCloud template the boot image starts from: built when missing or when the WinPE
    # add-on changed since it was built (recorded in <workspace>\template.json). A template made
    # before Nimbus Server (no record) is kept and recorded.
    param([string] $Workspace, [scriptblock] $Report = { }, [switch] $Force)
    $rec = Join-Path $Workspace 'template.json'
    $i = Get-NimbusAdkInstalled
    $known = if (Test-Path $rec) { [IO.File]::ReadAllText($rec) | ConvertFrom-Json } else { $null }
    $exists = Test-Path (Join-Path (Get-NimbusTemplateDir) 'Media\sources\boot.wim')
    if (-not $Force -and $exists -and (-not $known -or $known.winpeAddon -eq $i.WinPE)) {
        if (-not $known) { Write-NimbusTextFile $rec (@{ winpeAddon = $i.WinPE; adk = $i.Adk; recorded = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json) }
        & $Report 'template' 'skip' 'Template found'
        return $false
    }
    & $Report 'template' 'now' 'Building the WinPE template with PowerShell, .NET, WMI and storage support (about 10 minutes)'
    & (Join-Path $script:AppRoot 'boot\build\Build-NimbusBootImage.ps1') -TemplateOnly -RebuildTemplate:$exists | Out-Null
    Write-NimbusTextFile $rec (@{ winpeAddon = $i.WinPE; adk = $i.Adk; recorded = (Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json)
    & $Report 'template' 'done' 'Template built'
    return $true
}

function Invoke-NimbusServerBuild {
    # Builds boot image <Version> once per Secure Boot signing (2023 for current devices, 2011 for
    # devices whose firmware has not received the 2023 certificate yet), from the boot settings in
    # ServiceNow's request. Returns the build manifests.
    param($Config, $Boot, [Parameter(Mandatory)] [string] $Version, [Parameter(Mandatory)] [string] $Workspace, [scriptblock] $Report = { },
          [string] $BuildScript = (Join-Path $script:AppRoot 'boot\build\Build-NimbusBootImage.ps1'))
    if (-not $Boot -or -not @($Boot.apiBases).Count) { throw 'The request has no boot settings (params.boot with apiBases)' }
    # Every stick this server can sign is built; one it cannot is named in the result
    # ($script:SkippedSignings) instead of failing the others. Checked before anything is downloaded
    # or mounted (the real build only; the lab's stand-in build signs nothing).
    $signings = @($Config.boot.signings)
    $script:SkippedSignings = @()
    if ($BuildScript.EndsWith('Build-NimbusBootImage.ps1')) {
        $bm = Get-NimbusBootManagers
        $i = Get-NimbusAdkInstalled
        $script:SkippedSignings = @($signings | Where-Object { -not $bm.$_ } | ForEach-Object {
            [ordered]@{ bootSigning = $_; reason = ("This server cannot make the {0} Secure Boot stick: the Windows ADK and WinPE add-on {1} have no boot files signed for it. Install the pair {2} (remove {1} in Apps and features if nothing else needs it, then run Nimbus Server Setup again)." -f $_, $i.WinPE, $script:Pins.AdkRelease) } })
        $signings = @($signings | Where-Object { $bm.$_ })
        if (-not $signings.Count) { throw ('This server cannot make any Secure Boot stick. ' + (($script:SkippedSignings | ForEach-Object { $_.reason }) -join ' ')) }
    }
    $out = Join-Path $Workspace "Builds\$Version"
    if (Test-Path $out) { Remove-Item $out -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    $bootCfg = [ordered]@{ environment = [string]$boot.environment; apiBases = @($boot.apiBases); failoverSeconds = [int]$boot.failoverSeconds }
    if ($boot.trustCert) { $bootCfg.trustCert = [string]$boot.trustCert }
    $cfgFile = Join-Path $out 'nimbus.json'
    Write-NimbusTextFile $cfgFile ($bootCfg | ConvertTo-Json)
    $common = @{ Version = $Version; ConfigFile = $cfgFile; OutDir = $out }
    if ($boot.trustCert) {
        if (-not $Config.lab.trustCertFile) { throw "ServiceNow asked for a boot image that trusts $($boot.trustCert), and this server has no lab certificate" }
        $common.TrustCertFile = [string]$Config.lab.trustCertFile
    }
    if (-not $Config.boot.wiredDrivers) { $common.WinPEDriversFile = 'none' }
    # Driver packs are downloaded once for both signings and removed with the work folder.
    $cache = Join-Path $out 'driver-downloads'
    $common.DriverCacheDir = $cache
    $builder = $BuildScript
    $manifests = New-Object System.Collections.Generic.List[string]
    try {
        foreach ($s in $signings) {
            & $Report 'build' 'now' "Building Nimbus Boot $Version, Secure Boot $s"
            $m = @(& $builder @common -BootSigning $s) | Where-Object { $_ -and $_.PSObject.Properties['iso'] } | Select-Object -Last 1
            if (-not $m) { throw "The build for Secure Boot $s returned no manifest" }
            $manifests.Add((Join-Path $out "$($m.name).json"))
            Write-NimbusServerLog ("Built {0}: {1:N0} MB ISO, SHA-256 {2}" -f $m.name, ($m.iso.sizeBytes / 1MB), $m.iso.sha256)
        }
    } catch {
        # A failed build leaves nothing half-made behind (the build script has already unmounted).
        Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue
        throw
    } finally { if (Test-Path $cache) { Remove-Item $cache -Recurse -Force -ErrorAction SilentlyContinue } }
    return $manifests.ToArray()
}

function Publish-NimbusServerBuild {
    # Uploads every signing of a build to the media container. Returns what ServiceNow registers
    # from the request's result: the build's versions and each stick's blobs and hashes.
    param($Config, [hashtable] $Secrets, [string[]] $Manifests, [scriptblock] $Report = { })
    $media = Get-NimbusStorageAccess $Config $Secrets 'media'
    $items = New-Object System.Collections.Generic.List[object]
    $first = $null
    foreach ($f in $Manifests) {
        $m = [IO.File]::ReadAllText($f).TrimStart([char]0xFEFF) | ConvertFrom-Json
        if (-not $first) { $first = $m }
        & $Report 'upload' 'now' "Uploading Nimbus Boot $($m.version), Secure Boot $($m.bootSigning)"
        $r = Publish-NimbusBootMedia -ManifestFile $f -ContainerSasUrl $media.Url -BearerToken $media.Token
        $items.Add([ordered]@{ bootSigning = $m.bootSigning; iso = $r.iso; wim = $r.wim; manifestBlob = $r.manifestBlob })
    }
    Write-NimbusServerLog "Nimbus Boot $($first.version) uploaded to $($Config.azure.mediaContainer)"
    return [ordered]@{
        version = $first.version; environment = $first.environment; built = $first.built; winpeBuild = $first.winpeBuild
        adk = $first.adk; winpeAddon = $first.winpeAddon; osdModule = $first.osdModule; commit = $first.commit
        server = $env:COMPUTERNAME; container = $Config.azure.mediaContainer; media = $items.ToArray()
    }
}

function Get-NimbusLocalBuilds([string] $Workspace) {
    $dir = Join-Path $Workspace 'Builds'
    if (-not (Test-Path $dir)) { return @() }
    $out = foreach ($d in Get-ChildItem $dir -Directory) {
        $ms = @(Get-ChildItem $d.FullName -Filter 'Nimbus-Boot-*.json' -ErrorAction SilentlyContinue | ForEach-Object { [IO.File]::ReadAllText($_.FullName).TrimStart([char]0xFEFF) | ConvertFrom-Json })
        if (-not $ms.Count) { continue }
        [pscustomobject]@{ version = $d.Name; built = $ms[0].built; environment = $ms[0].environment; signings = @($ms | ForEach-Object { $_.bootSigning })
            isoBytes = [long]$ms[0].iso.sizeBytes; isoSha256 = $ms[0].iso.sha256; folder = $d.FullName }
    }
    return @($out | Sort-Object { [datetime]$_.built } -Descending)
}
#endregion

#region Updates (signed Nimbus Server releases from GitHub)
# The Nimbus release certificate every release is signed with (server\New-NimbusReleaseCert.ps1).
# The thumbprint is written here, in this signed module, so an update can never bring its own.
$script:ReleaseThumbprint = '0000000000000000000000000000000000000000'

function Get-NimbusReleaseCert {
    $c = New-Object Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $PSScriptRoot 'release\nimbus-release.cer')
    if ($c.Thumbprint -ne $script:ReleaseThumbprint) { throw 'The release certificate on this server is not the one this version pins' }
    return $c
}

function Compare-NimbusVersion([string] $A, [string] $B) { ([version]$A).CompareTo([version]$B) }

function Test-NimbusReleaseKit {
    # Before anything from an update is used: the release manifest signed by the pinned Nimbus
    # release certificate, every file it lists present and unchanged, nothing in the kit that it
    # does not list, every program and script Authenticode-signed by that same certificate, and a
    # version newer than this one. Returns the manifest, or throws why not.
    param([Parameter(Mandatory)] [string] $KitDir, [string] $CurrentVersion = $script:ServerVersion, $Cert = (Get-NimbusReleaseCert))
    $KitDir = [IO.Path]::GetFullPath($KitDir).TrimEnd('\')
    $mf = Join-Path $KitDir 'release.json'; $sf = Join-Path $KitDir 'release.sig'
    if (-not (Test-Path $mf) -or -not (Test-Path $sf)) { throw 'The update has no signed release manifest' }
    $bytes = [IO.File]::ReadAllBytes($mf)
    $ok = $false
    try {
        $ok = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPublicKey($Cert).VerifyData($bytes, [Convert]::FromBase64String(([IO.File]::ReadAllText($sf)).Trim()),
            [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    } catch { $ok = $false }
    if (-not $ok) { throw 'The release manifest is not signed by the Nimbus release certificate' }
    $m = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    if ($m.product -ne 'Nimbus Server' -or [string]$m.version -notmatch '^\d+\.\d+\.\d+$') { throw 'The release manifest is not for Nimbus Server' }
    if ((Compare-NimbusVersion $m.version $CurrentVersion) -le 0) { throw "Version $($m.version) is not newer than $CurrentVersion" }
    $listed = @{}
    foreach ($f in @($m.files)) {
        $path = Join-Path $KitDir (([string]$f.path) -replace '/', '\')
        if (-not (Test-Path -LiteralPath $path)) { throw "$($f.path) is missing from the update" }
        if ((Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant() -ne [string]$f.sha256) { throw "$($f.path) was changed after it was signed" }
        $listed[[IO.Path]::GetFullPath($path).ToLowerInvariant()] = $true
    }
    foreach ($f in @(Get-ChildItem -LiteralPath $KitDir -Recurse -File)) {
        if ($f.DirectoryName.TrimEnd('\') -eq $KitDir -and $f.Name -in 'release.json', 'release.sig') { continue }
        if (-not $listed[$f.FullName.ToLowerInvariant()]) { throw "$($f.FullName.Substring($KitDir.Length + 1)) is in the update but not in its signed manifest" }
        if ($f.Extension -in '.ps1', '.psm1', '.exe') {
            $sig = Get-AuthenticodeSignature -LiteralPath $f.FullName
            if (-not $sig.SignerCertificate -or $sig.SignerCertificate.Thumbprint -ne $Cert.Thumbprint -or $sig.Status -notin 'Valid', 'UnknownError', 'NotTrusted') {
                throw "$($f.Name) is not signed by the Nimbus release certificate ($($sig.Status))"
            }
        }
    }
    return $m
}

function Select-NimbusServerRelease {
    # The newest release newer than this version: tag <prefix><x.y.z>, not a draft or a
    # prerelease, with its kit NimbusServer-<x.y.z>.zip attached.
    param([object[]] $Releases, [string] $CurrentVersion = $script:ServerVersion, [string] $TagPrefix = 'server-v')
    $best = $null
    foreach ($r in @($Releases)) {
        if (-not $r -or $r.draft -or $r.prerelease) { continue }
        $tag = [string]$r.tag_name
        if (-not $tag.StartsWith($TagPrefix)) { continue }
        $v = $tag.Substring($TagPrefix.Length)
        if ($v -notmatch '^\d+\.\d+\.\d+$' -or (Compare-NimbusVersion $v $CurrentVersion) -le 0) { continue }
        $asset = @($r.assets) | Where-Object { $_ -and $_.name -eq "NimbusServer-$v.zip" } | Select-Object -First 1
        if (-not $asset) { continue }
        if (-not $best -or (Compare-NimbusVersion $v $best.version) -gt 0) {
            $best = [pscustomobject]@{ version = $v; tag = $tag; assetUrl = [string]$asset.url; assetName = [string]$asset.name; size = $asset.size; published = [string]$r.published_at; notes = [string]$r.body }
        }
    }
    return $best
}

function Get-NimbusServerReleases {
    # The releases on the update repository, read with the read-only GitHub token, and the token's
    # expiry when GitHub reports one.
    param($Config, [hashtable] $Secrets)
    if (-not $Secrets.githubToken) { throw 'No GitHub token for updates. Add one in Setup (Service page).' }
    $headers = @{ Authorization = "Bearer $($Secrets.githubToken)"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = "NimbusServer/$script:ServerVersion" }
    try { $r = Invoke-WebRequest -Uri ('{0}/repos/{1}/releases?per_page=30' -f ([string]$Config.update.api).TrimEnd('/'), $Config.update.repo) -Headers $headers -UseBasicParsing -TimeoutSec 30 }
    catch {
        $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
        if ($status -eq 401) { throw 'GitHub refused the update token. Make a new read-only token for the nimbus repository and enter it in Setup.' }
        if ($status -in 403, 404) { throw "GitHub would not show the releases of $($Config.update.repo) with this token (HTTP $status). It needs read access to that repository." }
        throw "Could not reach GitHub for updates: $($_.Exception.Message)"
    }
    $list = $r.Content | ConvertFrom-Json
    $expires = $null
    $raw = [string]$r.Headers['github-authentication-token-expiration']
    if ($raw) { try { $expires = ([datetime]::Parse(($raw -replace '\s*UTC$', ''), [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal)).ToUniversalTime().ToString('o') } catch { } }
    [pscustomobject]@{ Releases = @($list); TokenExpires = $expires }
}

function Save-NimbusServerUpdate {
    # Downloads a release's kit into <workspace>\Updates\<version>, unpacks it and checks it.
    # Returns the kit folder. GitHub answers the asset with a redirect to a signed download link;
    # the token is never sent there.
    param($Config, [hashtable] $Secrets, [Parameter(Mandatory)] $Release)
    $dir = Join-Path ([string]$Config.workspace) "Updates\$($Release.version)"
    if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $zip = Join-Path $dir $Release.assetName
    $req = [Net.HttpWebRequest]::Create($Release.assetUrl)
    $req.Headers.Add('Authorization', "Bearer $($Secrets.githubToken)")
    $req.Accept = 'application/octet-stream'; $req.UserAgent = "NimbusServer/$script:ServerVersion"; $req.AllowAutoRedirect = $false; $req.Timeout = 60000
    $resp = $req.GetResponse()
    try {
        $location = [string]$resp.Headers['Location']
        if (-not $location) {
            $out = [IO.File]::Create($zip)
            try { $resp.GetResponseStream().CopyTo($out) } finally { $out.Dispose() }
        }
    } finally { $resp.Dispose() }
    if ($location) { Invoke-WebRequest -Uri $location -OutFile $zip -UseBasicParsing -TimeoutSec 600 }
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, (Join-Path $dir 'kit'))
    $kit = @(Get-ChildItem (Join-Path $dir 'kit') -Directory)[0]
    if (-not $kit) { throw 'The update kit is empty' }
    $m = Test-NimbusReleaseKit -KitDir $kit.FullName
    if ([string]$m.version -ne $Release.version) { throw "The kit says version $($m.version), the release says $($Release.version)" }
    return $kit.FullName
}

function Start-NimbusServerUpdate {
    # Hands over to this version's Apply-NimbusServerUpdate.ps1, copied into the workspace and run
    # as its own hidden process so it keeps going while the service stops.
    param($Config, [Parameter(Mandatory)] [string] $KitDir, [Parameter(Mandatory)] [string] $ToVersion)
    $ws = [string]$Config.workspace
    $apply = Join-Path $ws 'Updates\Apply-NimbusServerUpdate.ps1'
    Copy-Item (Join-Path $PSScriptRoot 'Apply-NimbusServerUpdate.ps1') $apply -Force
    $cmd = '"{0}" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}" -KitDir "{2}" -InstallDir "{3}" -Workspace "{4}" -FromVersion {5} -ToVersion {6}' -f `
        "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe", $apply, $KitDir, $Config.installDir, $ws, $script:ServerVersion, $ToVersion
    $startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd; ProcessStartupInformation = $startup }
    if ($r.ReturnValue -ne 0) { throw "Could not start the updater (Win32_Process code $($r.ReturnValue))" }
    Write-NimbusServerLog "Updating to $ToVersion now: the updater is running (process $($r.ProcessId))"
}

function Read-NimbusUpdateStatus([string] $Workspace) {
    $f = Join-Path $Workspace 'Updates\update-status.json'
    if (-not (Test-Path $f)) { return $null }
    try { return (ConvertTo-NimbusHashtable ([IO.File]::ReadAllText($f) | ConvertFrom-Json)) } catch { return $null }
}

function Invoke-NimbusServerUpdateCheck {
    # Looks for a newer signed release; in Automatic mode installs it inside the night window
    # (the worker calls this only between requests, never during a build). -Now installs straight
    # away: Update Now in the console, or a signed update request from ServiceNow.
    param($Config, [hashtable] $Secrets, $State, [switch] $Now)
    if (-not $State.update) { $State.update = [ordered]@{} }
    $u = $Config.update
    $State.update.mode = [string]$u.mode
    $State.update.current = $script:ServerVersion
    try {
        $found = Get-NimbusServerReleases $Config $Secrets
        $State.update.tokenExpires = $found.TokenExpires
        $State.update.checked = (Get-Date).ToUniversalTime().ToString('o')
        $State.update.error = $null
        $rel = Select-NimbusServerRelease -Releases $found.Releases -TagPrefix ([string]$u.tagPrefix)
        $State.update.available = $(if ($rel) { $rel.version } else { $null })
        $State.update.availableNotes = $(if ($rel) { [string]$rel.notes } else { $null })
        if (-not $rel) { return "Nimbus Server $script:ServerVersion is up to date" }
        $hour = (Get-Date).Hour
        $inWindow = $hour -ge [int]$u.windowStart -and $hour -lt [int]$u.windowEnd
        if (-not ($Now -or ($u.mode -eq 'automatic' -and $inWindow))) { return "Update $($rel.version) is available" }
        $kit = Save-NimbusServerUpdate -Config $Config -Secrets $Secrets -Release $rel
        Write-NimbusServerLog "Update $($rel.version) downloaded and checked: signed by the Nimbus release certificate, every file unchanged"
        Start-NimbusServerUpdate -Config $Config -KitDir $kit -ToVersion $rel.version
        $State.update.installing = $rel.version
        return "Updating to $($rel.version) now"
    } catch {
        $State.update.error = $_.Exception.Message
        throw
    }
}
#endregion

#region Diagnostics (read only)
function Hide-NimbusSecrets([string] $Text) {
    # Logs hold no secrets by design; this is the second line of defence before anything leaves.
    $t = [regex]::Replace($Text, '\?[^\s"''<>]*\bsig=[^\s"''<>]*', '?<SAS removed>')
    $t = [regex]::Replace($t, '(?i)\b(sig|client_secret|password|access_token)=[^\s&"''<>]+', '$1=<removed>')
    return [regex]::Replace($t, '(?i)Bearer\s+[A-Za-z0-9._~+/=-]+', 'Bearer <removed>')
}

function Get-NimbusSigningPolicy {
    # Whether this server enforces signed code, read only: script execution policies, AppLocker's
    # effective rule collections, Windows Defender Application Control, PowerShell's language mode.
    $out = [ordered]@{ executionPolicy = @(Get-ExecutionPolicy -List | ForEach-Object { "$($_.Scope)=$($_.ExecutionPolicy)" }); languageMode = $ExecutionContext.SessionState.LanguageMode.ToString() }
    try {
        $x = [xml](Get-AppLockerPolicy -Effective -Xml -ErrorAction Stop)
        $out.appLocker = @($x.AppLockerPolicy.RuleCollection | ForEach-Object { [ordered]@{ type = [string]$_.Type; mode = [string]$_.EnforcementMode; rules = @($_.ChildNodes).Count } })
    } catch { $out.appLocker = "Not readable: $($_.Exception.Message)" }
    try {
        $dg = Get-CimInstance -Namespace 'root\Microsoft\Windows\DeviceGuard' -ClassName Win32_DeviceGuard -ErrorAction Stop
        # 0 off, 1 audit, 2 enforced.
        $out.wdac = [ordered]@{ kernel = $dg.CodeIntegrityPolicyEnforcementStatus; usermode = $dg.UsermodeCodeIntegrityPolicyEnforcementStatus }
    } catch { $out.wdac = 'Not readable' }
    return $out
}

function Get-NimbusServerDiagnostics {
    # What IT needs to see without remote access: versions, the ADK pair, the OSD module as Windows
    # PowerShell sees it, the template, the workspace, the service, the checks, and the newest log
    # lines with secrets removed. Reads only; runs nothing it is sent.
    param($Config, [string] $Reason = '', [int] $LogLines = 200)
    $os = Get-CimInstance Win32_OperatingSystem
    $i = Get-NimbusAdkInstalled
    $pair = Test-NimbusAdkPair -Adk $i.Adk -WinPE $i.WinPE -DeploymentTools $i.DeploymentTools
    $modRoot = Join-Path $env:ProgramFiles 'WindowsPowerShell\Modules\OSD'
    $ws = [string]$Config.workspace
    $logs = @()
    if ($ws -and (Test-Path (Join-Path $ws 'Logs'))) {
        foreach ($f in @(Get-ChildItem (Join-Path $ws 'Logs') -File | Sort-Object LastWriteTime -Descending | Select-Object -First 3)) {
            $lines = @(Get-Content $f.FullName -Tail $LogLines -ErrorAction SilentlyContinue | ForEach-Object { Hide-NimbusSecrets ([string]$_) })
            $logs += [ordered]@{ file = $f.Name; written = $f.LastWriteTimeUtc.ToString('o'); lines = $lines }
        }
    }
    $state = $null
    if ($ws) { $st = Get-NimbusServerState $ws; $state = [ordered]@{ channel = $st.channel; current = $st.current; lastBuild = $st.lastBuild; requests = @($st.requests | Select-Object -First 5) } }
    $svc = Get-CimInstance Win32_Service -Filter "Name='$script:ServiceName'" -ErrorAction SilentlyContinue
    $free = $null
    if ($ws) { try { $free = [math]::Floor((Get-CimInstance Win32_LogicalDisk -Filter ("DeviceID='{0}'" -f ([IO.Path]::GetPathRoot($ws).TrimEnd('\')))).FreeSpace / 1GB) } catch { } }
    $checks = @()
    try { $checks = @(Test-NimbusServerRequirements -Workspace $ws -SkipNetwork | ForEach-Object { [ordered]@{ name = $_.name; state = $_.state; detail = $_.detail } }) } catch { $checks = @([ordered]@{ name = 'Requirements'; state = 'fail'; detail = $_.Exception.Message }) }
    [ordered]@{
        server = $env:COMPUTERNAME; generated = (Get-Date).ToUniversalTime().ToString('o'); reason = (Hide-NimbusSecrets $Reason)
        version = $script:ServerVersion; windows = ('{0} {1} (build {2})' -f ([string]$os.Caption).Trim(), $os.Version, $os.BuildNumber)
        powershell = $PSVersionTable.PSVersion.ToString(); runningAs = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        service = $(if ($svc) { [ordered]@{ state = [string]$svc.State; startMode = [string]$svc.StartMode; account = [string]$svc.StartName } } else { $null })
        settings = [ordered]@{ installDir = [string]$Config.installDir; workspace = $ws; azureAuth = [string]$Config.azure.auth; account = [string]$Config.azure.account
            mediaContainer = [string]$Config.azure.mediaContainer; requestsContainer = [string]$Config.azure.requestsContainer; signings = @($Config.boot.signings)
            signingThumbprint = [string]$Config.requests.thumbprint; pollSeconds = $Config.service.pollSeconds
            # The containers the stored links really point at (the two above are only the settings).
            links = $(try { Get-NimbusSasLinks $Config (Read-NimbusServerSecrets) } catch { "unreadable: $($_.Exception.Message)" }) }
        adk = [ordered]@{ adk = $i.Adk; winpeAddon = $i.WinPE; deploymentTools = $i.DeploymentTools; state = $pair.State; text = $pair.Text }
        bootManagers = Get-NimbusBootManagers
        bootManagerFiles = @(Get-NimbusBootManagerFiles)
        osd = [ordered]@{
            pinned = $script:Pins.OsdVersion
            listed = @(Get-Module -ListAvailable OSD -Refresh -ErrorAction SilentlyContinue | ForEach-Object { [ordered]@{ version = $_.Version.ToString(); path = $_.Path } })
            folders = @(if (Test-Path $modRoot) { Get-ChildItem $modRoot -Force | ForEach-Object { [ordered]@{ name = $_.Name; hasManifest = (Test-Path (Join-Path $_.FullName 'OSD.psd1')); items = @(Get-ChildItem $_.FullName -Force -ErrorAction SilentlyContinue).Count } } })
            psModulePath = @($env:PSModulePath -split ';' | Where-Object { $_ })
        }
        template = [ordered]@{ bootWim = (Test-Path (Join-Path (Get-NimbusTemplateDir) 'Media\sources\boot.wim')); record = $(if ($ws -and (Test-Path (Join-Path $ws 'template.json'))) { [IO.File]::ReadAllText((Join-Path $ws 'template.json')) | ConvertFrom-Json } else { $null }) }
        workspaceFreeGB = $free
        signingPolicy = Get-NimbusSigningPolicy
        update = [ordered]@{ settings = $Config.update; status = $(if ($ws) { Read-NimbusUpdateStatus $ws } else { $null }) }
        checks = $checks
        state = $state
        logs = $logs
    }
}

function Send-NimbusServerDiagnostics {
    # Writes servers/<name>-diagnostics.json into the requests container, where ServiceNow shows it.
    param($Config, [hashtable] $Secrets, [string] $Reason = '')
    $d = Get-NimbusServerDiagnostics -Config $Config -Reason $Reason
    $ch = Get-NimbusStorageAccess $Config $Secrets 'requests'
    Write-NimbusChannelJson $ch "servers/$env:COMPUTERNAME-diagnostics.json" $d
    return "servers/$env:COMPUTERNAME-diagnostics.json"
}
#endregion

#region Requests, results, state and the worker loop
function Get-NimbusServerWorkspaceDirs([string] $Workspace) {
    foreach ($d in 'Builds', 'Logs', 'Downloads') { New-Item -ItemType Directory -Force -Path (Join-Path $Workspace $d) | Out-Null }
}

function Get-NimbusServerState([string] $Workspace) {
    $f = Join-Path $Workspace 'state.json'
    if (Test-Path $f) { try { return (ConvertTo-NimbusHashtable ([IO.File]::ReadAllText($f) | ConvertFrom-Json)) } catch { } }
    return [ordered]@{ requests = @(); engines = @(); bootImages = @() }
}

function Save-NimbusServerState($Ctx) {
    # The build lane's own context never writes state.json: the request loop owns it (0.1.156).
    if ($Ctx.NoStateFile) { return }
    $s = $Ctx.State
    $s.updated = (Get-Date).ToUniversalTime().ToString('o')
    $s.activity = $script:Activity.ToArray()
    $s.builds = @(Get-NimbusLocalBuilds $Ctx.Workspace)
    Write-NimbusTextFile (Join-Path $Ctx.Workspace 'state.json') ($s | ConvertTo-Json -Depth 8)
}

function Set-NimbusRequestState($Ctx, $Request, [string] $State, [string] $Message, $Result) {
    # The console's list, and results/<id>.json, where ServiceNow reads how its request went.
    $list = New-Object System.Collections.Generic.List[object]
    foreach ($r in @($Ctx.State.requests)) { if ($r -and $r.id -ne $Request.id) { $list.Add($r) } }
    $list.Insert(0, [ordered]@{ id = $Request.id; number = $Request.number; kind = $Request.kind; title = $Request.title; requestedBy = $Request.requestedBy
        requestedAt = $Request.requestedAt; state = $State; message = $Message; updated = (Get-Date).ToUniversalTime().ToString('o') })
    $Ctx.State.requests = @($list | Select-Object -First 30)
    Save-NimbusServerState $Ctx
    $body = [ordered]@{ id = $Request.id; number = $Request.number; kind = $Request.kind; state = $State; message = $Message
        server = $env:COMPUTERNAME; updated = (Get-Date).ToUniversalTime().ToString('o') }
    if ($null -ne $Result) { $body.result = $Result }
    try { Write-NimbusChannelJson $Ctx.Channel "results/$($Request.id).json" $body }
    catch { Write-NimbusServerLog "Could not write the result of $($Request.number) ($State): $($_.Exception.Message)" 'WARN' }
}

function Invoke-NimbusServerRequest($Ctx, $Request) {
    $label = if ($Request.number) { "$($Request.number) ($($Request.title))" } else { $Request.title }
    Write-NimbusServerLog "Request from $($Request.requestedBy): $label"
    $Ctx.State.current = [ordered]@{ id = $Request.id; number = $Request.number; kind = $Request.kind; title = $Request.title
        requestedBy = $Request.requestedBy; requestedAt = $Request.requestedAt; started = (Get-Date).ToUniversalTime().ToString('o') }
    Set-NimbusRequestState $Ctx $Request 'running' 'Started'
    try {
        switch ($Request.kind) {
            'build-boot-media' {
                $version = [string]$Request.params.version
                $boot = $Request.params.boot
                if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'The request names no boot image version (params.version)' }
                if (-not $boot -or -not @($boot.apiBases).Count) { throw 'The request has no boot settings (params.boot with apiBases)' }
                Assert-NimbusServerRole $Ctx ([string]$boot.environment) 'builds'
                # A version never changes: refused before building when Azure already has it.
                $media = Get-NimbusStorageAccess $Ctx.Config $Ctx.Secrets 'media'
                foreach ($sg in @($Ctx.Config.boot.signings)) {
                    $name = "Nimbus-Boot-$version-$($boot.environment)-$sg"
                    if (Test-NimbusBlobExists -ContainerSasUrl $media.Url -BearerToken $media.Token -BlobPath "boot/$version/$($boot.environment)-$sg/$name.json") {
                        throw "Boot image $version is already published, and a version never changes. Ask for a new version."
                    }
                }
                Update-NimbusTemplate -Workspace $Ctx.Workspace | Out-Null
                $build = @{ Config = $Ctx.Config; Boot = $boot; Version = $version; Workspace = $Ctx.Workspace }
                if ($Ctx.BuildScript) { $build.BuildScript = $Ctx.BuildScript }
                $manifests = @(Invoke-NimbusServerBuild @build)
                $image = Publish-NimbusServerBuild -Config $Ctx.Config -Secrets $Ctx.Secrets -Manifests $manifests
                $i = Get-NimbusAdkInstalled
                $Ctx.State.lastBuild = [ordered]@{ version = $version; adk = $i.Adk; winpeAddon = $i.WinPE; built = (Get-Date).ToUniversalTime().ToString('o') }
                $msg = "Nimbus Boot $version built and uploaded; ServiceNow registers it for approval"
                if (@($script:SkippedSignings).Count) {
                    $image.skipped = @($script:SkippedSignings)
                    $msg = "Nimbus Boot $version built and uploaded with the $((@($image.media) | ForEach-Object { $_.bootSigning }) -join ' and ') stick only. " + (($script:SkippedSignings | ForEach-Object { $_.reason }) -join ' ')
                    Write-NimbusServerLog $msg 'WARN'
                }
                Set-NimbusRequestState $Ctx $Request 'done' $msg ([ordered]@{ bootImage = $image })
            }
            'publish-engine' {
                $media = Get-NimbusStorageAccess $Ctx.Config $Ctx.Secrets 'media'
                $pub = Publish-NimbusEngine -EngineDir (Join-Path $script:AppRoot 'engine') -ContainerSasUrl $media.Url -BearerToken $media.Token
                # features: what this engine can do; ServiceNow sends a pending or msi driver pack only to an engine that lists it.
                $engine = [ordered]@{ version = $pub.version; manifestBlob = $pub.manifestBlob; manifestSha256 = $pub.manifestSha256; files = $pub.files; features = @($pub.features); server = $env:COMPUTERNAME }
                $Ctx.State.engines = @(@([ordered]@{ version = $pub.version; manifestSha256 = $pub.manifestSha256; published = (Get-Date).ToUniversalTime().ToString('o') }) +
                    @($Ctx.State.engines | Where-Object { $_ -and $_.version -ne $pub.version }) | Select-Object -First 10)
                # Another Nimbus Server sharing the media container (the dev one) may have published this very engine: when every file
                # is byte for byte this server's copy it is registered as it is, so this instance runs exactly what that one proved.
                $said = $(if ($pub.adopted) { "Engine $($pub.version) was already in Azure with exactly these files; registered as it is" } else { "Engine $($pub.version) published" })
                Write-NimbusServerLog "$said ($($pub.files) files, hashes checked)"
                Set-NimbusRequestState $Ctx $Request 'done' $said ([ordered]@{ engine = $engine })
            }
            'update-server' {
                $msg = Invoke-NimbusServerUpdateCheck -Config $Ctx.Config -Secrets $Ctx.Secrets -State $Ctx.State -Now
                Set-NimbusRequestState $Ctx $Request 'done' $msg ([ordered]@{ update = $Ctx.State.update })
            }
            'windows-catalog' {
                $lang = $(if ([string]$Request.params.language -match '^[a-z]{2}-[a-z]{2}$') { [string]$Request.params.language } else { 'en-us' })
                $cat = Get-NimbusWindowsCatalog -Language $lang -WorkDir $Ctx.Workspace
                if (-not $cat.files.Count) { throw ("No Windows files found. " + ($cat.errors -join ' ')) }
                $from = ($cat.sources.Keys | ForEach-Object { "$_ from $($cat.sources[$_])" }) -join ', '
                Set-NimbusRequestState $Ctx $Request 'done' "$($cat.files.Count) Windows file(s) ($lang): $from$(if ($cat.errors) { '; ' + ($cat.errors -join ' ') })" ([ordered]@{ windows = $cat })
            }
            'build-windows-image' {
                # An hour or more: every step is told to ServiceNow, and the state is saved each minute for the watchdog.
                $say = { param($m) Write-NimbusServerLog $m; Set-NimbusRequestState $Ctx $Request 'running' $m }
                $beat = { Save-NimbusServerState $Ctx }
                # The lab stands in for the Update Catalog and DISM through $Ctx.ImageHooks (Search, Links, Builder).
                $hooks = @{}; if ($Ctx.ImageHooks) { $hooks = $Ctx.ImageHooks }
                $img = Invoke-NimbusWindowsImage -Ctx $Ctx -Params $Request.params -Say $say -Beat $beat @hooks
                if ($img.unchanged) {
                    Set-NimbusRequestState $Ctx $Request 'done' "No new updates since $($img.unchanged.build): $($img.unchanged.reason)" ([ordered]@{ unchanged = $img.unchanged })
                } else {
                    Set-NimbusRequestState $Ctx $Request 'done' "$($img.fileName) built ($($img.baseBuild) to $($img.build)) and uploaded; ServiceNow registers it for approval" ([ordered]@{ image = $img })
                }
            }
            'hash-download' {
                # Pins any maker download by hand (the laptop's Update Tools rows): fetched once over HTTPS, nothing kept.
                $url = ([string]$Request.params.url) -replace '^http://', 'https://'
                if (-not $url -or ([Uri]$url).Scheme -ne 'https') { throw "No HTTPS url to hash: $($Request.params.url)" }
                $h = Get-NimbusDownloadHashes -Url $url -Md5 ([string]$Request.params.md5) -Sha256 ([string]$Request.params.sha256)
                $dl = [ordered]@{ url = $url; fileName = [IO.Path]::GetFileName(([Uri]$url).AbsolutePath); size = $h.size; sha256 = $h.sha256; md5 = $h.md5 }
                Set-NimbusRequestState $Ctx $Request 'done' "$($dl.fileName): $([math]::Round($h.size / 1MB, 1)) MB, SHA-256 $($h.sha256.Substring(0, 12))..." ([ordered]@{ download = $dl })
            }
            'driver-pack' {
                $pack = Invoke-NimbusDriverPack $Ctx $Request.params
                $msg = $(if ($pack.found) { "$($pack.name): $([math]::Round($pack.size / 1MB)) MB, SHA-256 checked" } else { "No $($pack.os) driver pack for $($pack.manufacturer) $($pack.model) $($pack.sku)" })
                Set-NimbusRequestState $Ctx $Request 'done' $msg ([ordered]@{ driverPack = $pack })
            }
            'domain-join' {
                $join = Invoke-NimbusDomainJoin $Ctx $Request.params
                $tidy = $join.tidy; $join.Remove('tidy')
                $res = [ordered]@{ join = $join }; if ($tidy) { $res.tidy = $tidy }
                $said = "Domain join file made for $($join.computerName) ($($join.domain))"
                if ($join.reused) {
                    $said += ", reusing its existing account in $($join.where) ($(if ($tidy.moved) { "password reset, groups kept; moved here from $(Format-NimbusAdPath $tidy.from)" } else { 'password reset, OU and groups kept' }))"
                    if ($tidy.descriptionCleared) { $said += '; its old description cleared' }
                    if (@($tidy.errors).Count) { $said += '; ' + (@($tidy.errors) -join '; ') }
                }
                Set-NimbusRequestState $Ctx $Request 'done' $said $res
            }
            'domain-computer-check' {
                $c = Invoke-NimbusDomainComputerCheck $Ctx $Request.params
                $w = $c.wouldTidy
                $tidyText = @($(if ($w.moveTo) { "moving it to $(Format-NimbusAdPath $w.moveTo)" }), $(if ($w.clearDescription) { 'clearing its description' }) | Where-Object { $_ }) -join ' and '
                $said = $(if (-not $c.exists) { "$($c.name) is not in Active Directory" } elseif ($c.canReset) { "$($c.name) is in Active Directory ($($c.dn)$(if (-not $c.enabled) { ', turned off' }); this account may reset it, so a reimage reuses it$(if ($tidyText) { ", $tidyText" } else { ' there' }))" } else { $c.reason })
                Set-NimbusRequestState $Ctx $Request 'done' $said ([ordered]@{ computer = $c })
            }
            'content-inspect' {
                $ci = Invoke-NimbusContentInspect $Ctx $Request.params
                $said = "$($ci.name): $([math]::Round($ci.size / 1MB, 1)) MB, SHA-256 checked$(if ($ci.productVersion) { ", version $($ci.productVersion)" })$(if ($ci.signature) { ", signature $($ci.signature.status)$(if ($ci.signature.signer) { " ($($ci.signature.signer))" })" })$(if ($ci.root) { ", $($ci.root)" })"
                Set-NimbusRequestState $Ctx $Request 'done' $said ([ordered]@{ inspect = $ci })
            }
            'domain-computer-retire' {
                $rr = Invoke-NimbusDomainComputerRetire $Ctx $Request.params
                $said = $(if (-not $rr.found) { "$($rr.name) is not in Active Directory; nothing to remove" }
                    elseif ($rr.deleted) { "$($rr.name) removed from Active Directory ($(Format-NimbusAdPath (Get-NimbusAdParentDn $rr.dn))): the same device as its old Entra record (SID $($rr.sid))" }
                    elseif ($rr.wouldDelete) { "$($rr.name) would be removed from Active Directory ($(Format-NimbusAdPath (Get-NimbusAdParentDn $rr.dn))); report only, nothing changed" }
                    else { "$($rr.name) left in Active Directory: $($rr.refused)" })
                Set-NimbusRequestState $Ctx $Request 'done' $said ([ordered]@{ retire = $rr })
            }
            'domain-join-test' {
                $dt = Invoke-NimbusDomainJoinTest $Ctx $Request.params
                $said = $(if ($dt.ok) { "$($dt.account) reaches $($dt.dc) and may create computers in the OU" } else { "Domain join is not ready: $($dt.problems -join '; ')" })
                Set-NimbusRequestState $Ctx $Request 'done' $said ([ordered]@{ domainTest = $dt })
            }
            'set-links' {
                $msg = Set-NimbusServerLinks $Ctx $Request.params
                Set-NimbusRequestState $Ctx $Request 'done' $msg ([ordered]@{ links = (Get-NimbusSasLinks $Ctx.Config $Ctx.Secrets) })
            }
            'publish-boot-site' {
                $site = Publish-NimbusBootSite $Ctx $Request.params
                Set-NimbusRequestState $Ctx $Request 'done' $site.text ([ordered]@{ site = $site.files })
            }
            'diagnostics' {
                $path = Send-NimbusServerDiagnostics -Config $Ctx.Config -Secrets $Ctx.Secrets -Reason "Asked for by $($Request.requestedBy)"
                Set-NimbusRequestState $Ctx $Request 'done' "Diagnostics written to $path" ([ordered]@{ diagnostics = $path })
            }
            default { throw "Nimbus Server $script:ServerVersion does not know requests of kind '$($Request.kind)'" }
        }
    } catch {
        $msg = $_.Exception.Message
        Write-NimbusServerLog "Request failed: $label : $msg" 'ERROR'
        if ($script:LogFile) { try { [IO.File]::AppendAllText($script:LogFile, "  at: $($_.ScriptStackTrace -replace "`r?`n", '; ')`r`n") } catch { } }
        # A refusal may carry what ServiceNow needs to act on it (New-NimbusAdExistsError: the account already in Active Directory).
        Set-NimbusRequestState $Ctx $Request 'failed' $msg $_.Exception.Data['Result']
    } finally {
        $Ctx.State.current = $null
        Save-NimbusServerState $Ctx
    }
}

function Get-NimbusChannelNeighbours($Channel, [string] $Thumbprint) {
    # Other Nimbus Servers whose status is in this requests container and that trust a different ServiceNow certificate: a dev
    # server sharing Prod's container, or Prod sharing dev's. Their names (as they report them), or none.
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($n in @(Get-NimbusBlobNames -ContainerSasUrl $Channel.Url -BearerToken $Channel.Token -Prefix 'servers/')) {
        if ($n -notmatch '^servers/([^/]+)\.json$') { continue }
        $name = $Matches[1]
        if ($name -like '*-diagnostics' -or $name -eq $env:COMPUTERNAME) { continue }
        try { $f = Get-NimbusBlobText -ContainerSasUrl $Channel.Url -BearerToken $Channel.Token -BlobPath $n | ConvertFrom-Json } catch { continue }
        $t = [string]$f.signingThumbprint
        if ($t -and $t -ne $Thumbprint) { $out.Add($(if ($f.name) { [string]$f.name } else { $name })) }
    }
    return $out.ToArray()
}

function Get-NimbusChannelRequests($Ctx) {
    # Requests waiting in the container, oldest first, each checked before anything runs: signed by
    # ServiceNow, holding the id its name says (so a signed request copied under a new name is not
    # run again), for this server, not expired, not already answered. One that fails a check is
    # answered as failed (never run) and logged. The one exception: a signature that does not match
    # while another Nimbus Server in this container trusts a different ServiceNow. That request is
    # theirs, and answering it would cancel it for them, so it is left alone (logged once).
    $ch = $Ctx.Channel
    $neighbours = $null
    $answered = @{}
    foreach ($n in @(Get-NimbusBlobNames -ContainerSasUrl $ch.Url -BearerToken $ch.Token -Prefix 'results/')) { $answered[(Get-NimbusRequestId $n)] = $true }
    $out = New-Object System.Collections.Generic.List[object]
    foreach ($n in @(Get-NimbusBlobNames -ContainerSasUrl $ch.Url -BearerToken $ch.Token -Prefix 'requests/' | Sort-Object)) {
        $id = Get-NimbusRequestId $n
        if (-not $id -or $answered[$id] -or $Ctx.Ignored.Contains($id)) { continue }
        $stub = [pscustomobject]@{ id = $id; number = $id; kind = ''; title = 'Request'; requestedBy = 'unknown'; requestedAt = $null }
        try { $r = Read-NimbusSignedJson (Get-NimbusBlobText -ContainerSasUrl $ch.Url -BearerToken $ch.Token -BlobPath $n) $Ctx.Cert }
        catch {
            $why = $_.Exception.Message
            if ($why -like '*signature does not match*') {
                if ($null -eq $neighbours) { $neighbours = @(try { Get-NimbusChannelNeighbours $ch ([string]$Ctx.Config.requests.thumbprint) } catch { }) }
                if ($neighbours.Count) {
                    [void]$Ctx.Ignored.Add($id)
                    Write-NimbusServerLog "Left $n alone: another ServiceNow signed it, and $($neighbours -join ' and ') in this requests container trusts a different certificate. Give each ServiceNow instance its own requests container." 'WARN'
                    continue
                }
            }
            Write-NimbusServerLog "Refused $n : $why" 'WARN'
            Set-NimbusRequestState $Ctx $stub 'failed' "Not run: $why."
            continue
        }
        if ([string]$r.id -ne $id) {
            Write-NimbusServerLog "Refused $n : it holds request $($r.id)" 'WARN'
            Set-NimbusRequestState $Ctx $stub 'failed' "Not run: it holds request $($r.id), not $id."
            continue
        }
        if ($r.server -and [string]$r.server -ne $env:COMPUTERNAME) { [void]$Ctx.Ignored.Add($id); continue }
        # Pinned to one ServiceNow instance (Set-NimbusServerRole -ServiceNow): a clone of it keeps the signing key, so the key
        # alone does not say which instance sent a request; the instance field does.
        $pin = [string]$Ctx.Config.instance.serviceNow
        if ($pin -and ([string]$r.instance).Trim().ToLowerInvariant() -ne $pin) {
            $from = $(if ($r.instance) { "the ServiceNow instance $($r.instance)" } else { 'a ServiceNow that does not name its instance' })
            Write-NimbusServerLog "Refused $n : it came from $from; this server runs requests from $pin only" 'WARN'
            Set-NimbusRequestState $Ctx $r 'failed' "Not run: it came from $from, and this server runs requests from $pin only. A clone keeps the signing key; give it its own key and requests container."
            continue
        }
        if ($r.expiresAt -and ([datetime]$r.expiresAt).ToUniversalTime() -lt [datetime]::UtcNow) {
            Set-NimbusRequestState $Ctx $r 'failed' "Not run: it expired ($($r.expiresAt)) before this server saw it."
            continue
        }
        $out.Add($r)
    }
    return $out.ToArray()
}

function Read-NimbusServiceNowState($Ctx) {
    # state/boot-images.json, when ServiceNow keeps it: the approval state of each boot image, for
    # the console. Unsigned or forged copies are ignored (logged once a day).
    $t = Get-NimbusBlobText -ContainerSasUrl $Ctx.Channel.Url -BearerToken $Ctx.Channel.Token -BlobPath 'state/boot-images.json'
    if (-not $t) { return }
    try { $Ctx.State.bootImages = @((Read-NimbusSignedJson $t $Ctx.Cert).bootImages) }
    catch { if ($Ctx.StateWarned -ne (Get-Date).Date) { $Ctx.StateWarned = (Get-Date).Date; Write-NimbusServerLog "Ignored state/boot-images.json: $($_.Exception.Message)" 'WARN' } }
}

function Invoke-NimbusServerCleanup($Ctx) {
    # Logs older than the setting and local copies of builds beyond the newest N. Azure and
    # ServiceNow keep every boot image.
    $days = [int]$Ctx.Config.service.logDays
    if ($days -gt 0) {
        Get-ChildItem (Join-Path $Ctx.Workspace 'Logs') -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$days) } | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    # Folders a build left without a manifest (power lost mid-build) once they are a day old.
    foreach ($d in @(Get-ChildItem (Join-Path $Ctx.Workspace 'Builds') -Directory -ErrorAction SilentlyContinue)) {
        if (-not (Get-ChildItem $d.FullName -Filter 'Nimbus-Boot-*.json' -ErrorAction SilentlyContinue) -and $d.LastWriteTime -lt (Get-Date).AddDays(-1)) {
            Remove-Item $d.FullName -Recurse -Force -ErrorAction SilentlyContinue
            Write-NimbusServerLog "Removed $($d.Name), a build that never finished"
        }
    }
    $keep = [math]::Max(1, [int]$Ctx.Config.boot.keepImages)
    foreach ($b in @(Get-NimbusLocalBuilds $Ctx.Workspace | Select-Object -Skip $keep)) {
        Remove-Item $b.folder -Recurse -Force -ErrorAction SilentlyContinue
        Write-NimbusServerLog "Removed the local copy of Nimbus Boot $($b.version) (kept in Azure)"
    }
}

function Test-NimbusAdkChanged($Ctx) {
    $last = $Ctx.State.lastBuild
    if (-not $last) { return $false }
    $i = Get-NimbusAdkInstalled
    return ($i.Adk -ne $last.adk -or $i.WinPE -ne $last.winpeAddon)
}

#region What's New and health (Nick, 2026-10-09: notes with every update; alerts for anything down; self-healing)
function Get-NimbusReleaseNotes {
    # Every release's notes, newest first (release-notes.json beside this module, shipped in every kit).
    $file = Join-Path $PSScriptRoot 'release-notes.json'
    if (-not (Test-Path $file)) { return @() }
    # (Windows PowerShell hands a JSON array back as one object: the pipeline unrolls it.)
    try { $j = [IO.File]::ReadAllText($file).TrimStart([char]0xFEFF) | ConvertFrom-Json; return @($j | ForEach-Object { $_ }) } catch { return @() }
}

function Get-NimbusWhatsNew {
    <# What changed since -From (every release newer than it, up to this one), or this release's notes when -From is empty. #>
    param([string] $From, [string] $To = $script:ServerVersion, $Notes = (Get-NimbusReleaseNotes))
    $to = $To -as [version]
    $from = $From -as [version]
    return @(@($Notes) | Where-Object { $_ -and ($_.version -as [version]) } | Where-Object {
        $v = [version]$_.version
        $v -le $to -and $(if ($from) { $v -gt $from } else { $v -eq $to })
    } | ForEach-Object { [ordered]@{ version = [string]$_.version; date = [string]$_.date; title = [string]$_.title; changes = @($_.changes) } })
}

function Get-NimbusServerHealth {
    <#
        What ServiceNow alerts on: each check as { key, level: ok | warn | bad, text }. Pure, so the suite tests every rule;
        the cycle gathers the inputs.
    #>
    param([double] $FreeGB = -1, $Adk, [string[]] $Osd = @(), [string] $OsdPin, $Links, $SasExpires, $CertExpires, $TokenExpires,
          [bool] $HasToken = $true, [string] $UpdateMode = 'automatic', $LastUpdate, $Channel, [datetime] $Now = (Get-Date).ToUniversalTime())
    $out = New-Object System.Collections.Generic.List[object]
    $add = { param($k, $l, $t) $out.Add([ordered]@{ key = $k; level = $l; text = $t }) }
    $days = { param($when) if (-not $when) { $null } else { try { (([datetime]$when).ToUniversalTime() - $Now).TotalDays } catch { $null } } }
    if ($FreeGB -ge 0) {
        if ($FreeGB -lt 5) { & $add 'disk' 'bad' "Only $([math]::Round($FreeGB, 1)) GB free for builds; boot image builds need about 10 GB" }
        elseif ($FreeGB -lt 15) { & $add 'disk' 'warn' "$([math]::Round($FreeGB, 1)) GB free for builds" }
        else { & $add 'disk' 'ok' "$([math]::Round($FreeGB)) GB free" }
    }
    if ($Adk) { if ([string]$Adk.state -eq 'ok') { & $add 'adk' 'ok' "Windows ADK and WinPE add-on $($Adk.adk)" } else { & $add 'adk' 'bad' ([string]$Adk.text) } }
    if ($OsdPin) { if (@($Osd) -contains $OsdPin) { & $add 'osd' 'ok' "OSD module $OsdPin" } else { & $add 'osd' 'warn' "OSD module $OsdPin is missing (found: $(if (@($Osd).Count) { @($Osd) -join ', ' } else { 'none' }))" } }
    if ($Links) { if ($Links.problem) { & $add 'links' 'bad' ([string]$Links.problem) } else { & $add 'links' 'ok' 'Azure links point at the right containers' } }
    foreach ($e in @(@('sas', $SasExpires, 'The Azure links'), @('cert', $CertExpires, 'The request signing certificate'), @('token', $TokenExpires, 'The GitHub token for updates'))) {
        $d = & $days $e[1]
        if ($null -eq $d) { continue }
        if ($d -lt 0) { & $add $e[0] 'bad' "$($e[2]) expired on $(([datetime]$e[1]).ToString('yyyy-MM-dd'))" }
        elseif ($d -lt 7) { & $add $e[0] 'bad' "$($e[2]) expire in $([math]::Ceiling($d)) day(s)" }
        elseif ($d -lt 30) { & $add $e[0] 'warn' "$($e[2]) expire in $([math]::Ceiling($d)) days" }
        else { & $add $e[0] 'ok' "$($e[2]) are good until $(([datetime]$e[1]).ToString('yyyy-MM-dd'))" }
    }
    if ($UpdateMode -ne 'off' -and -not $HasToken) { & $add 'updates' 'warn' 'No GitHub token, so this server cannot see new versions' }
    elseif ($LastUpdate -and [string]$LastUpdate.state -eq 'failed') { & $add 'updates' 'warn' "The last update failed: $($LastUpdate.message)" }
    if ($Channel -and -not $Channel.ok) { & $add 'requests' 'bad' "The requests container is not reachable: $($Channel.text)" }
    return $out.ToArray()
}

function Set-NimbusServiceRecovery {
    # Windows starts the service again if it stops unexpectedly (1 minute, 1 minute, then 5 minutes; the count resets daily).
    if (-not (Get-Service NimbusServer -ErrorAction SilentlyContinue)) { return }
    try { & sc.exe failure NimbusServer reset= 86400 actions= restart/60000/restart/60000/restart/300000 | Out-Null } catch { }
}
#endregion

#region Build lane (0.1.156, docs/18 milestone M1): "Builds never delay imaging"
# A boot image build (20 to 40 minutes) or a Windows image build (an hour or more) ran inside the request loop, so a live job's domain
# check, join file and driver pack waited behind it. These kinds now run one at a time in a runspace beside the loop: the loop keeps
# answering everything else, owns state.json and the heartbeat, and collects the build's outcome when it ends.
$script:LaneKinds = @('build-boot-media', 'build-windows-image')

function Test-NimbusLaneBusy($Ctx) { return [bool]($Ctx.Lane -and $Ctx.Lane.Handle -and -not $Ctx.Lane.Handle.IsCompleted) }

function Start-NimbusServerLane($Ctx, $Request) {
    # The request is marked running here (its result blob, so the loop never takes it again) and in lane.json (a service stop mid-build
    # is answered as interrupted at the next start). The lane builds with its own context, which writes no state.json and logs to
    # lane-<date>.log; the loop's heartbeat names it as the current request while the loop itself is idle.
    $label = if ($Request.number) { "$($Request.number) ($($Request.title))" } else { $Request.title }
    Write-NimbusServerLog "Request from $($Request.requestedBy): $label, built beside the request loop"
    $info = [ordered]@{ id = $Request.id; number = $Request.number; kind = $Request.kind; title = $Request.title; requestedBy = $Request.requestedBy
        requestedAt = $Request.requestedAt; started = (Get-Date).ToUniversalTime().ToString('o') }
    Write-NimbusTextFile (Join-Path $Ctx.Workspace 'lane.json') ($info | ConvertTo-Json -Depth 4)
    Set-NimbusRequestState $Ctx $Request 'running' 'Started beside the request loop, so live jobs are not kept waiting'
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript({
        param($Module, $RequestJson, $BuildScript, $LogFile)
        Import-Module $Module
        $r = $RequestJson | ConvertFrom-Json
        $l = New-NimbusServerContext
        $l.NoStateFile = $true; $l.Interrupted = $null
        if ($BuildScript) { $l.BuildScript = $BuildScript }
        & (Get-Module NimbusServer) { param($f) $script:LogFile = $f } $LogFile
        $l.Channel = Get-NimbusStorageAccess $l.Config $l.Secrets 'requests'
        Invoke-NimbusServerRequest $l $r
        $mine = @($l.State.requests | Where-Object { $_ -and $_.id -eq $r.id }) | Select-Object -First 1
        @{ request = $mine; lastBuild = $l.State.lastBuild }
    }).AddArgument((Join-Path $PSScriptRoot 'NimbusServer.psm1')).AddArgument(($Request | ConvertTo-Json -Depth 12)).AddArgument([string]$Ctx.BuildScript).AddArgument((Join-Path $Ctx.Workspace ("Logs\lane-{0}.log" -f (Get-Date).ToString('yyyyMMdd'))))
    $Ctx.Lane = @{ PowerShell = $ps; Handle = $ps.BeginInvoke(); Request = $Request }
    $Ctx.State.lane = $info
}

function Update-NimbusServerLane($Ctx) {
    # When the lane's build has ended: its outcome joins the console's request list (ServiceNow already has the result blob), lane.json
    # goes, and the lane is free for the next build. A lane that threw is answered failed here.
    if (-not $Ctx.Lane -or -not $Ctx.Lane.Handle -or -not $Ctx.Lane.Handle.IsCompleted) { return }
    $lane = $Ctx.Lane; $out = $null
    try { $out = @($lane.PowerShell.EndInvoke($lane.Handle)) | Select-Object -Last 1 }
    catch { Write-NimbusServerLog "The build lane stopped: $($_.Exception.Message)" 'ERROR'; Set-NimbusRequestState $Ctx $lane.Request 'failed' "The build stopped: $($_.Exception.Message)" }
    if ($lane.PowerShell.HadErrors -and -not $out) { foreach ($e in @($lane.PowerShell.Streams.Error)) { Write-NimbusServerLog "Build lane: $($e.Exception.Message)" 'WARN' } }
    if ($out -and $out.request) {
        $list = New-Object System.Collections.Generic.List[object]
        $list.Add($out.request); foreach ($r in @($Ctx.State.requests)) { if ($r -and $r.id -ne $lane.Request.id) { $list.Add($r) } }
        $Ctx.State.requests = @($list | Select-Object -First 30)
        Write-NimbusServerLog "Build lane: $($lane.Request.number) ended $($out.request.state): $($out.request.message)"
    }
    if ($out -and $out.lastBuild) { $Ctx.State.lastBuild = $out.lastBuild }
    try { $lane.PowerShell.Dispose() } catch { }
    Remove-Item (Join-Path $Ctx.Workspace 'lane.json') -Force -ErrorAction SilentlyContinue
    $Ctx.Lane = $null; $Ctx.State.lane = $null
    Save-NimbusServerState $Ctx
}
#endregion

function Invoke-NimbusServerCycle($Ctx) {
    # One turn of the worker: this server's checks, its status in the requests container (also the
    # heartbeat ServiceNow watches), ServiceNow's boot image states, then every waiting request,
    # one at a time.
    $s = $Ctx.State
    $i = Get-NimbusAdkInstalled
    $pair = Test-NimbusAdkPair -Adk $i.Adk -WinPE $i.WinPE -DeploymentTools $i.DeploymentTools
    $s.adk = [ordered]@{ adk = $i.Adk; winpeAddon = $i.WinPE; state = $pair.State; text = $pair.Text }
    $links = @(Get-NimbusSasStatus $Ctx.Config $Ctx.Secrets)
    $s.azure = [ordered]@{ auth = [string]$Ctx.Config.azure.auth; links = $links }
    # Once a day for each problem, a SAS link close to expiry (or unusable) goes into the log too.
    foreach ($l in @($links | Where-Object { $_.state -ne 'ok' })) {
        if ($Ctx.SasWarned[$l.text] -ne (Get-Date).Date) { $Ctx.SasWarned[$l.text] = (Get-Date).Date; Write-NimbusServerLog $l.text 'WARN' }
    }
    if (-not $Ctx.LastDaily -or $Ctx.LastDaily -lt (Get-Date).AddDays(-1)) { $Ctx.LastDaily = Get-Date; Invoke-NimbusServerCleanup $Ctx }
    # A build the lane finished since the last turn (0.1.156).
    try { Update-NimbusServerLane $Ctx } catch { Write-NimbusServerLog "Build lane: $($_.Exception.Message)" 'WARN' }
    try {
        $Ctx.Channel = Get-NimbusStorageAccess $Ctx.Config $Ctx.Secrets 'requests'
        $facts = Get-NimbusServerFacts $Ctx.Config $Ctx.Secrets
        $facts.lastSeen = (Get-Date).ToUniversalTime().ToString('o')
        # The request in hand: the loop's own, else the build the lane runs beside it (so ServiceNow shows the server busy with it).
        $facts.current = $(if ($s.current) { $s.current } else { $s.lane })
        $facts.lane = $s.lane
        $facts.adkChanged = [bool](Test-NimbusAdkChanged $Ctx)
        try { $facts.packageBuild = Get-NimbusPackageBuild } catch { $facts.packageBuild = [ordered]@{ ready = $false; icd = $null; methods = @(); problem = "Could not check: $($_.Exception.Message)" } }
        $facts.update = [ordered]@{ mode = [string]$Ctx.Config.update.mode; available = $s.update.available; checked = $s.update.checked; error = $s.update.error
            tokenExpires = $s.update.tokenExpires; last = (Read-NimbusUpdateStatus $Ctx.Workspace)
            # When it looks at GitHub next, so a new release's arrival can be told apart from a silent server.
            nextCheck = $(if ($Ctx.LastUpdateCheck -and $Ctx.Config.update.mode -ne 'off') { $Ctx.LastUpdateCheck.ToUniversalTime().AddMinutes([math]::Max(15, [int]$Ctx.Config.update.checkMinutes)).ToString('o') } else { $null })
            window = '{0}:00 to {1}:00 server time' -f [int]$Ctx.Config.update.windowStart, [int]$Ctx.Config.update.windowEnd
            # The notes: what an available update brings, and what changed in the last one (Nick: What's New with every update).
            availableNotes = $s.update.availableNotes }
        $last = $facts.update.last
        $facts.update.whatsNew = @(Get-NimbusWhatsNew -From $(if ($last -and [string]$last.state -eq 'done' -and [string]$last.to -eq $script:ServerVersion) { [string]$last.from } else { '' }))
        # Health, for ServiceNow's alerts.
        $free = -1
        try { $free = (Get-PSDrive -Name ([IO.Path]::GetPathRoot($Ctx.Workspace).Substring(0, 1)) -ErrorAction Stop).Free / 1GB } catch { }
        $certExpires = $null
        try { $certExpires = $Ctx.Cert.NotAfter.ToUniversalTime().ToString('o') } catch { }
        $facts.health = @(Get-NimbusServerHealth -FreeGB $free -Adk $s.adk -Osd @(Get-NimbusOsdVersions) -OsdPin $script:Pins.OsdVersion -Links $facts.links `
            -SasExpires $facts.sasExpires -CertExpires $certExpires -TokenExpires $s.update.tokenExpires -HasToken ([bool]$Ctx.Secrets.githubToken) `
            -UpdateMode ([string]$Ctx.Config.update.mode) -LastUpdate $last -Channel $s.channel)
        Write-NimbusChannelJson $Ctx.Channel "servers/$env:COMPUTERNAME.json" $facts
        Read-NimbusServiceNowState $Ctx
        if ($Ctx.Interrupted) {
            Set-NimbusRequestState $Ctx $Ctx.Interrupted 'failed' 'Interrupted: the service stopped during this request. Ask for it again in ServiceNow.'
            $Ctx.Interrupted = $null
        }
        $requests = @(Get-NimbusChannelRequests $Ctx)
        if (-not $s.channel -or -not $s.channel.ok) { Write-NimbusServerLog "Reading ServiceNow's requests from $($Ctx.Config.azure.requestsContainer)" }
        $s.channel = [ordered]@{ ok = $true; checked = (Get-Date).ToUniversalTime().ToString('o'); text = "$($requests.Count) waiting" }
    } catch {
        $msg = $_.Exception.Message
        if (-not $s.channel -or $s.channel.ok -or $s.channel.text -ne $msg) { Write-NimbusServerLog "The requests container is not reachable: $msg" 'WARN' }
        $s.channel = [ordered]@{ ok = $false; checked = (Get-Date).ToUniversalTime().ToString('o'); text = $msg }
        Save-NimbusServerState $Ctx
        return
    }
    Save-NimbusServerState $Ctx
    foreach ($r in $requests) {
        if (Test-Path (Join-Path $Ctx.Workspace 'stop.request')) { break }
        # Long builds go to the lane, one at a time; a second waits for it. An update waits too: it restarts the service mid-build.
        if ($Ctx.LaneOn -and [string]$r.kind -in $script:LaneKinds) {
            if (-not (Test-NimbusLaneBusy $Ctx)) { Start-NimbusServerLane $Ctx $r }
            continue
        }
        if ([string]$r.kind -eq 'update-server' -and (Test-NimbusLaneBusy $Ctx)) { continue }
        Invoke-NimbusServerRequest $Ctx $r
    }
    # Updates: checked every checkMinutes, between requests only; Automatic installs at night. The
    # mode is read again each turn, so a change in the console applies without a restart.
    try { $Ctx.Config.update = (Read-NimbusServerConfig).update } catch { }
    $s.update = $(if ($s.update) { $s.update } else { [ordered]@{} })
    $s.update.last = Read-NimbusUpdateStatus $Ctx.Workspace
    $every = [math]::Max(15, [int]$Ctx.Config.update.checkMinutes)
    # Without a token nothing is ever checked: say so (console and ServiceNow), never stay silent.
    $s.update.mode = [string]$Ctx.Config.update.mode
    if ($Ctx.Config.update.mode -ne 'off' -and -not $Ctx.Secrets.githubToken) {
        $s.update.error = 'No GitHub token, so this server cannot see new versions. Add one in Setup (console, Settings, Change Settings).'
    }
    # Never while the lane builds: an Automatic update restarts the service (0.1.156).
    if ($Ctx.Config.update.mode -ne 'off' -and $Ctx.Secrets.githubToken -and -not (Test-NimbusLaneBusy $Ctx) -and (-not $Ctx.LastUpdateCheck -or $Ctx.LastUpdateCheck -lt (Get-Date).AddMinutes(-$every))) {
        $Ctx.LastUpdateCheck = Get-Date
        try { $msg = Invoke-NimbusServerUpdateCheck -Config $Ctx.Config -Secrets $Ctx.Secrets -State $s; if ($msg -like 'Updating*') { Write-NimbusServerLog $msg } }
        catch { Write-NimbusServerLog "Update check: $($_.Exception.Message)" 'WARN' }
    }
    Save-NimbusServerState $Ctx
}

function New-NimbusServerContext {
    param($Config = (Read-NimbusServerConfig), [hashtable] $Secrets = (Read-NimbusServerSecrets))
    $ws = [string]$Config.workspace
    if (-not $ws) { throw 'No workspace in the settings' }
    Get-NimbusServerWorkspaceDirs $ws
    $script:LogFile = Join-Path $ws ("Logs\worker-{0}.log" -f (Get-Date).ToString('yyyyMMdd'))
    Initialize-NimbusServerTrust $Config
    $cert = Get-NimbusSigningCert ([string]$Config.requests.signingCert) ([string]$Config.requests.thumbprint)
    $state = Get-NimbusServerState $ws
    $state.service = [ordered]@{ pid = $PID; started = (Get-Date).ToUniversalTime().ToString('o'); version = $script:ServerVersion; account = [Security.Principal.WindowsIdentity]::GetCurrent().Name }
    foreach ($k in 'requests', 'engines', 'bootImages') { if (-not $state.Contains($k)) { $state[$k] = @() } }
    foreach ($line in @($state.activity)) { if ($line) { $script:Activity.Add([string]$line) } }
    # A request still marked current was cut off (power, a killed service): ServiceNow is told.
    $interrupted = $null
    if ($state.current -and $state.current.id) { $interrupted = [pscustomobject]$state.current; $state.current = $null }
    # A build the lane was running when the service stopped (lane.json, 0.1.156): answered as interrupted like a cut-off request.
    $laneFile = Join-Path $ws 'lane.json'
    if (-not $interrupted -and (Test-Path $laneFile)) {
        try { $interrupted = [IO.File]::ReadAllText($laneFile) | ConvertFrom-Json } catch { }
        Remove-Item $laneFile -Force -ErrorAction SilentlyContinue
    }
    $state.lane = $null
    # BuildScript: the lab tests put a quick stand-in here; empty means the real boot image build.
    # LaneOn: long builds run beside the request loop (Start-NimbusServerLane); the service turns it on, tests that want it too.
    # NoStateFile: the lane's own context, which never writes state.json.
    [pscustomobject]@{ Config = $Config; Secrets = $Secrets; Workspace = $ws; State = $state; Cert = $cert; Channel = $null; Interrupted = $interrupted
        Ignored = (New-Object 'System.Collections.Generic.HashSet[string]'); LastDaily = $null; LastUpdateCheck = $null; BuildScript = $null; ImageHooks = $null; SasWarned = @{}; StateWarned = $null
        LaneOn = $false; Lane = $null; NoStateFile = $false }
}

function Clear-NimbusStaleMounts([string] $Workspace) {
    # A build stopped mid-way (power, service stop) leaves boot.wim mounted under the workspace.
    try {
        foreach ($m in @(Get-WindowsImage -Mounted -ErrorAction Stop | Where-Object { $_.Path -like "$Workspace\*" })) {
            Write-NimbusServerLog "Discarding a build left mounted at $($m.Path)" 'WARN'
            Dismount-WindowsImage -Path $m.Path -Discard -ErrorAction SilentlyContinue | Out-Null
        }
        Clear-WindowsCorruptMountPoint -ErrorAction SilentlyContinue | Out-Null
    } catch { Write-NimbusServerLog "Could not check for leftover mounts: $($_.Exception.Message)" 'WARN' }
}

#region HTTP boot answer (docs/13-onsite-https-boot.md): UEFI HTTP boot clients only, never PXE
# This server is one more IP helper address on each client subnet, next to SCCM's. It answers a DHCP Discover only when its vendor
# class is HTTPClient (UEFI HTTP boot) on x64 (client architecture 16), with a proxy offer: no address (the normal DHCP server
# gives that), only the boot link (option 67 and the file field) and HTTPClient (option 60, which UEFI needs to take the link).
# A PXEClient request is never answered, so SCCM's PXE stays exactly as it is. Off unless the settings turn it on.

function ConvertFrom-NimbusDhcpPacket([byte[]] $Bytes) {
    # A BOOTP/DHCP packet (RFC 2131) as a hashtable: op, xid, flags, giaddr, chaddr, options by code, and the message type,
    # vendor class and client architecture read from them. $null when it is not one (too short, no magic cookie, cut options).
    if (-not $Bytes -or $Bytes.Count -lt 240) { return $null }
    if ($Bytes[236] -ne 99 -or $Bytes[237] -ne 130 -or $Bytes[238] -ne 83 -or $Bytes[239] -ne 99) { return $null }
    $p = [ordered]@{ op = [int]$Bytes[0]; htype = $Bytes[1]; hlen = $Bytes[2]; xid = [byte[]]$Bytes[4..7]; flags = [byte[]]$Bytes[10..11]
        giaddr = New-Object Net.IPAddress (, [byte[]]$Bytes[24..27]); chaddr = [byte[]]$Bytes[28..43]; options = @{} }
    $i = 240
    while ($i -lt $Bytes.Count) {
        $code = [int]$Bytes[$i]
        if ($code -eq 255) { break }
        if ($code -eq 0) { $i++; continue }
        if ($i + 1 -ge $Bytes.Count) { return $null }
        $len = [int]$Bytes[$i + 1]
        if ($i + 2 + $len -gt $Bytes.Count) { return $null }
        $p.options[$code] = $(if ($len) { [byte[]]$Bytes[($i + 2)..($i + 1 + $len)] } else { [byte[]]@() })
        $i += 2 + $len
    }
    $p.messageType = $(if ($p.options[53]) { [int]$p.options[53][0] } else { 0 })
    $p.vendorClass = $(if ($p.options[60]) { [Text.Encoding]::ASCII.GetString($p.options[60]) } else { '' })
    $p.arch = $(if ($p.options[93] -and $p.options[93].Count -ge 2) { [int]$p.options[93][0] * 256 + [int]$p.options[93][1] } else { -1 })
    return $p
}

function Test-NimbusHttpBootDiscover($Packet) {
    # A Discover from a UEFI HTTP boot client on x64: vendor class HTTPClient and client architecture 16 (option 93, or the
    # architecture in the vendor class when option 93 is missing). Everything else, PXEClient first of all, is not ours.
    if (-not $Packet -or $Packet.op -ne 1 -or $Packet.messageType -ne 1) { return $false }
    if (-not $Packet.vendorClass.StartsWith('HTTPClient')) { return $false }
    if ($Packet.arch -ge 0) { return $Packet.arch -eq 16 }
    return $Packet.vendorClass -match '^HTTPClient:Arch:00016'
}

function New-NimbusHttpBootOffer($Packet, [string] $Link, [Net.IPAddress] $ServerIp) {
    # The proxy offer: the request's transaction, flags, relay and hardware address; no address for the client (yiaddr 0);
    # this server as siaddr and server identifier; HTTPClient and the boot link (option 67, and the file field when it fits).
    if ($Link -notmatch '^https?://[^\s"]+$') { throw "The HTTP boot link must be one http or https URL, not '$Link'" }
    $l = [Text.Encoding]::ASCII.GetBytes($Link)
    if ($l.Count -gt 255) { throw 'The HTTP boot link is longer than DHCP option 67 allows (255 characters)' }
    $b = New-Object byte[] 240
    $b[0] = 2; $b[1] = $Packet.htype; $b[2] = $Packet.hlen
    [Array]::Copy($Packet.xid, 0, $b, 4, 4); [Array]::Copy($Packet.flags, 0, $b, 10, 2)
    [Array]::Copy($ServerIp.GetAddressBytes(), 0, $b, 20, 4)
    [Array]::Copy($Packet.giaddr.GetAddressBytes(), 0, $b, 24, 4)
    [Array]::Copy($Packet.chaddr, 0, $b, 28, 16)
    if ($l.Count -le 127) { [Array]::Copy($l, 0, $b, 108, $l.Count) }
    $b[236] = 99; $b[237] = 130; $b[238] = 83; $b[239] = 99
    $opt = New-Object 'System.Collections.Generic.List[byte]'
    $add = { param([int] $Code, [byte[]] $Value) $opt.Add([byte]$Code); $opt.Add([byte]$Value.Count); $opt.AddRange($Value) }
    & $add 53 ([byte[]]@(2))
    & $add 54 $ServerIp.GetAddressBytes()
    & $add 60 ([Text.Encoding]::ASCII.GetBytes('HTTPClient'))
    & $add 67 $l
    if ($Packet.options[97]) { & $add 97 $Packet.options[97] }
    $opt.Add([byte]255)
    $out = New-Object byte[] ($b.Count + $opt.Count)
    [Array]::Copy($b, 0, $out, 0, $b.Count); $opt.CopyTo($out, $b.Count)
    return , $out
}

function Get-NimbusHttpBootAnswer([byte[]] $Bytes, [string] $Link, [Net.IPAddress] $ServerIp, [int] $RelayPort = 67, [int] $ClientPort = 68) {
    # One received datagram: the offer and where it goes (through the relay that forwarded it, else a broadcast on this
    # subnet), or $null when it is not a UEFI HTTP boot Discover.
    $p = ConvertFrom-NimbusDhcpPacket $Bytes
    if (-not (Test-NimbusHttpBootDiscover $p)) { return $null }
    $relayed = -not $p.giaddr.Equals([Net.IPAddress]::Any)
    return @{ Bytes = (New-NimbusHttpBootOffer $p $Link $ServerIp)
        Address = $(if ($relayed) { $p.giaddr } else { [Net.IPAddress]::Broadcast }); Port = $(if ($relayed) { $RelayPort } else { $ClientPort })
        Client = (@($p.chaddr[0..5] | ForEach-Object { $_.ToString('x2') }) -join ':'); Relay = $(if ($relayed) { $p.giaddr.ToString() } else { '' }) }
}

function Invoke-NimbusHttpBootLoop {
    <# Listens on UDP -Port and answers UEFI HTTP boot Discovers until -StopFile appears (or -MaxSeconds pass). Port 67 already
       taken (WDS, a PXE responder) stops it with that reason instead of taking anything over. One line per answer in -LogFile.
       -RelayPort and -ClientPort are for the lab test only. #>
    param([Parameter(Mandatory)] [string] $Link, [Parameter(Mandatory)] [string] $ServerIp, [int] $Port = 67, [string] $StopFile, [string] $LogFile,
          [int] $RelayPort = 67, [int] $ClientPort = 68, [int] $MaxSeconds = 0)
    $ip = [Net.IPAddress]::Parse($ServerIp)
    $log = { param([string] $m) if ($LogFile) { Add-Content -Path $LogFile -Value ('{0} {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'), $m) -Encoding UTF8 } }
    $udp = New-Object Net.Sockets.UdpClient
    try {
        $udp.Client.ExclusiveAddressUse = $true
        $udp.EnableBroadcast = $true
        try { $udp.Client.Bind((New-Object Net.IPEndPoint ([Net.IPAddress]::Any), $Port)) }
        catch { & $log "HTTP boot answer not started: UDP $Port is in use here ($($_.Exception.Message))"; throw "UDP $Port is in use on this server" }
        $udp.Client.ReceiveTimeout = 1000
        & $log "HTTP boot answer listening on UDP $Port as $ServerIp; link $Link"
        $until = $(if ($MaxSeconds) { (Get-Date).AddSeconds($MaxSeconds) } else { [datetime]::MaxValue })
        while (-not ($StopFile -and (Test-Path $StopFile)) -and (Get-Date) -lt $until) {
            $from = New-Object Net.IPEndPoint ([Net.IPAddress]::Any), 0
            try { $data = $udp.Receive([ref]$from) }
            catch [Net.Sockets.SocketException] { continue }
            try {
                $a = Get-NimbusHttpBootAnswer $data $Link $ip $RelayPort $ClientPort
                if ($a) {
                    [void]$udp.Send($a.Bytes, $a.Bytes.Count, (New-Object Net.IPEndPoint $a.Address, $a.Port))
                    & $log "Answered $($a.Client)$(if ($a.Relay) { " through relay $($a.Relay)" } else { ' (same subnet)' })"
                }
            }
            catch { & $log "Could not answer a request from $($from.Address): $($_.Exception.Message)" }
        }
        & $log 'HTTP boot answer stopped'
    }
    finally { $udp.Close() }
}

function Start-NimbusHttpBootAnswer($Ctx) {
    # The worker starts it beside its own loop when the settings turn it on; returns the runspace (to stop) or $null.
    $h = $Ctx.Config.httpBoot
    if (-not $h -or -not $h.enabled) { return $null }
    if ([string]$h.link -notmatch '^https?://[^\s"]+$') { Write-NimbusServerLog 'HTTP boot answer is on but has no valid link; not started' 'WARN'; return $null }
    $ip = [string]$h.serverIp
    if (-not $ip) {
        $ip = @(Get-NetIPConfiguration -ErrorAction SilentlyContinue | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
            ForEach-Object { @($_.IPv4Address)[0].IPAddress }) | Select-Object -First 1
    }
    if (-not $ip) { Write-NimbusServerLog 'HTTP boot answer is on but this server has no IPv4 address with a gateway; not started' 'WARN'; return $null }
    $ps = [PowerShell]::Create()
    [void]$ps.AddScript({
        param($Module, $Link, $Ip, $Port, $Stop, $Log)
        Import-Module $Module
        Invoke-NimbusHttpBootLoop -Link $Link -ServerIp $Ip -Port $Port -StopFile $Stop -LogFile $Log
    }).AddArgument((Join-Path $PSScriptRoot 'NimbusServer.psm1')).AddArgument([string]$h.link).AddArgument($ip).AddArgument([int]$h.port).AddArgument((Join-Path $Ctx.Workspace 'stop.request')).AddArgument((Join-Path $Ctx.Workspace ("Logs\httpboot-{0}.log" -f (Get-Date).ToString('yyyyMMdd'))))
    $handle = $ps.BeginInvoke()
    Write-NimbusServerLog "HTTP boot answer started on UDP $($h.port) as $ip (UEFI HTTP boot clients only; PXE is left to SCCM)"
    return @{ PowerShell = $ps; Handle = $handle }
}
#endregion

function Start-NimbusServerWorker {
    # The service's loop. Ends when <workspace>\stop.request appears (the service is stopping).
    $ctx = New-NimbusServerContext
    # Long builds beside the request loop (0.1.156): the service always; tests that run the loop by hand choose.
    $ctx.LaneOn = $true
    $stop = Join-Path $ctx.Workspace 'stop.request'
    if (Test-Path $stop) { Remove-Item $stop -Force }
    Write-NimbusServerLog "Nimbus Server $script:ServerVersion started as $($ctx.State.service.account)"
    Set-NimbusServiceRecovery
    Clear-NimbusStaleMounts $ctx.Workspace
    # Beside the loop, never in it: a build never delays it, and it stops with the same stop request.
    $httpBoot = $null
    try { $httpBoot = Start-NimbusHttpBootAnswer $ctx } catch { Write-NimbusServerLog "HTTP boot answer could not start: $($_.Exception.Message)" 'WARN' }
    $poll = [math]::Max(15, [int]$ctx.Config.service.pollSeconds)
    while (-not (Test-Path $stop)) {
        try { Invoke-NimbusServerCycle $ctx } catch { Write-NimbusServerLog "Worker turn failed: $($_.Exception.Message)" 'ERROR' }
        $script:LogFile = Join-Path $ctx.Workspace ("Logs\worker-{0}.log" -f (Get-Date).ToString('yyyyMMdd'))
        for ($t = 0; $t -lt $poll -and -not (Test-Path $stop); $t++) { Start-Sleep -Seconds 1 }
    }
    if ($httpBoot) { try { [void]$httpBoot.Handle.AsyncWaitHandle.WaitOne(5000); $httpBoot.PowerShell.Dispose() } catch { } }
    # A build still running is stopped; lane.json stays, so the next start answers it as interrupted.
    if (Test-NimbusLaneBusy $ctx) {
        Write-NimbusServerLog "Stopping the build lane mid-build ($($ctx.Lane.Request.number)); it is answered as interrupted at the next start" 'WARN'
        try { $ctx.Lane.PowerShell.Stop(); $ctx.Lane.PowerShell.Dispose() } catch { }
    }
    Remove-Item $stop -Force -ErrorAction SilentlyContinue
    Write-NimbusServerLog 'Nimbus Server stopped'
    $ctx.State.service.stopped = (Get-Date).ToUniversalTime().ToString('o')
    Save-NimbusServerState $ctx
}
#endregion

#region Install and uninstall
function Grant-NimbusServiceLogonRight([string] $Account) {
    # "Log on as a service" for the service's account, as the Services console grants it.
    if (-not ('NimbusLsa' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Security.Principal;
public static class NimbusLsa {
    [StructLayout(LayoutKind.Sequential)] struct LSA_UNICODE_STRING { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
    [StructLayout(LayoutKind.Sequential)] struct LSA_OBJECT_ATTRIBUTES { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
    [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr system, ref LSA_OBJECT_ATTRIBUTES attrs, uint access, out IntPtr handle);
    [DllImport("advapi32.dll")] static extern uint LsaAddAccountRights(IntPtr handle, byte[] sid, LSA_UNICODE_STRING[] rights, uint count);
    [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr handle);
    [DllImport("advapi32.dll")] static extern int LsaNtStatusToWinError(uint status);
    public static void Grant(string account, string right) {
        var sid = (SecurityIdentifier)new NTAccount(account).Translate(typeof(SecurityIdentifier));
        var bytes = new byte[sid.BinaryLength]; sid.GetBinaryForm(bytes, 0);
        var attrs = new LSA_OBJECT_ATTRIBUTES(); IntPtr h;
        uint st = LsaOpenPolicy(IntPtr.Zero, ref attrs, 0x00000800 | 0x00000010, out h);
        if (st != 0) throw new System.ComponentModel.Win32Exception(LsaNtStatusToWinError(st));
        try {
            var s = new LSA_UNICODE_STRING { Buffer = Marshal.StringToHGlobalUni(right), Length = (ushort)(right.Length * 2), MaximumLength = (ushort)((right.Length + 1) * 2) };
            try { st = LsaAddAccountRights(h, bytes, new[] { s }, 1); } finally { Marshal.FreeHGlobal(s.Buffer); }
            if (st != 0) throw new System.ComponentModel.Win32Exception(LsaNtStatusToWinError(st));
        } finally { LsaClose(h); }
    }
}
'@
    }
    [NimbusLsa]::Grant($Account, 'SeServiceLogonRight')
}

function Register-NimbusServerService {
    # The Nimbus Server service: Automatic (delayed start), restarted by Windows after a minute if it
    # ever stops on its own. A password goes to Windows through WMI, never on a command line.
    param([Parameter(Mandatory)] [string] $ExePath, [string] $Account = 'LocalSystem', [string] $Password)
    $bin = '"{0}" /service' -f $ExePath
    $system = $Account -in '', 'LocalSystem', 'NT AUTHORITY\SYSTEM'
    $startName = if ($system) { 'LocalSystem' } else { $Account }
    if (-not $system) { Grant-NimbusServiceLogonRight $Account }
    $existing = Get-CimInstance Win32_Service -Filter "Name='$script:ServiceName'"
    if ($existing) {
        if ($existing.State -ne 'Stopped') { Stop-NimbusServerService }
        $cim = @{ PathName = $bin; StartName = $startName }
        if (-not $system) { $cim.StartPassword = [string]$Password } else { $cim.StartPassword = '' }
        $r = Invoke-CimMethod -InputObject $existing -MethodName Change -Arguments $cim
    } else {
        $cim = @{ Name = $script:ServiceName; DisplayName = 'Nimbus Server'; PathName = $bin; ServiceType = [byte]16; ErrorControl = [byte]1
                   StartMode = 'Automatic'; DesktopInteract = $false; StartName = $startName }
        if (-not $system) { $cim.StartPassword = [string]$Password }
        $r = Invoke-CimMethod -ClassName Win32_Service -MethodName Create -Arguments $cim
    }
    if ($r.ReturnValue -ne 0) { throw "Windows could not register the service (Win32_Service code $($r.ReturnValue))" }
    foreach ($a in @(@('config', $script:ServiceName, 'start=', 'delayed-auto'),
                     @('description', $script:ServiceName, 'Builds the Nimbus boot media, uploads it to Azure and takes build requests from ServiceNow.'),
                     @('failure', $script:ServiceName, 'reset=', '86400', 'actions=', 'restart/60000/restart/60000/restart/60000'),
                     @('failureflag', $script:ServiceName, '1'))) {
        $o = & sc.exe @a 2>&1
        if ($LASTEXITCODE -ne 0) { throw "sc.exe $($a[0]) failed: $o" }
    }
}

function Stop-NimbusServerService([int] $TimeoutSeconds = 150) {
    $s = Get-Service $script:ServiceName -ErrorAction SilentlyContinue
    if (-not $s -or $s.Status -eq 'Stopped') { return }
    & sc.exe stop $script:ServiceName | Out-Null
    try { $s.WaitForStatus('Stopped', [TimeSpan]::FromSeconds($TimeoutSeconds)) }
    catch { throw "The Nimbus Server service did not stop within $TimeoutSeconds seconds; nothing was removed. Stop it in Services, then run this again." }
}

function Set-NimbusServerArp {
    param([string] $InstallDir, [string] $ExePath, [long] $ExtraKB = 0)
    New-Item -Path $script:ArpKey -Force | Out-Null
    $kb = [long]((Get-ChildItem $InstallDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum / 1KB) + $ExtraKB
    $values = [ordered]@{
        DisplayName = 'Nimbus Server'; DisplayVersion = $script:ServerVersion; Publisher = 'Nimbus'; InstallLocation = $InstallDir
        DisplayIcon = "$ExePath,0"; UninstallString = ('"{0}" /uninstall' -f $ExePath); QuietUninstallString = ('"{0}" /uninstall /quiet' -f $ExePath)
        InstallDate = (Get-Date).ToString('yyyyMMdd'); Comments = 'Builds and publishes Nimbus boot media'
    }
    foreach ($k in $values.Keys) { New-ItemProperty -Path $script:ArpKey -Name $k -Value $values[$k] -PropertyType String -Force | Out-Null }
    foreach ($k in 'NoModify', 'NoRepair') { New-ItemProperty -Path $script:ArpKey -Name $k -Value 1 -PropertyType DWord -Force | Out-Null }
    New-ItemProperty -Path $script:ArpKey -Name EstimatedSize -Value ([int][math]::Min([int]::MaxValue, $kb)) -PropertyType DWord -Force | Out-Null
}

function Set-NimbusStartMenu([string] $ExePath, [switch] $Remove) {
    $lnk = Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Nimbus Server.lnk'
    if ($Remove) { Remove-Item $lnk -Force -ErrorAction SilentlyContinue; return }
    $sh = New-Object -ComObject WScript.Shell
    $l = $sh.CreateShortcut($lnk); $l.TargetPath = $ExePath; $l.IconLocation = "$ExePath,0"; $l.Description = 'Nimbus Server console'; $l.Save()
}

function Install-NimbusServer {
    # Everything Setup's Install page lists, in order. Each part is safe to run again, so after a
    # failure Install simply runs again. $Answers: installDir, exePath, payloadDir, config,
    # secrets, signingCertFile, servicePassword. The first boot image comes from ServiceNow's first
    # Build boot media request, which the service takes within a minute.
    param([Parameter(Mandatory)] $Answers, [scriptblock] $Report = { })
    $config = Merge-NimbusServerConfig $Answers.config
    $installDir = [string]$Answers.installDir
    $ws = [string]$config.workspace
    if (-not $installDir -or -not $ws) { throw 'installDir and workspace are required' }
    $config.installDir = $installDir
    Get-NimbusServerWorkspaceDirs $ws
    $script:LogFile = Join-Path $ws ("Logs\setup-{0}.log" -f (Get-Date).ToString('yyyyMMdd-HHmmss'))
    Write-NimbusServerLog "Setup of Nimbus Server $script:ServerVersion into $installDir, workspace $ws"
    $downloads = Join-Path $ws 'Downloads'
    $cfgDir = Get-NimbusServerConfigDir
    New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
    if ($Answers.signingCertFile) {
        $cert = Get-NimbusSigningCert ([string]$Answers.signingCertFile)
        $certFile = Join-Path $cfgDir 'servicenow-signing.cer'
        [IO.File]::WriteAllBytes($certFile, $cert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Cert))
        $config.requests.signingCert = $certFile; $config.requests.thumbprint = $cert.Thumbprint
    } elseif (-not $config.requests.signingCert) { throw 'ServiceNow''s signing certificate is required' }

    $plan = Get-NimbusAdkPlan -Signings @($config.boot.signings)
    if ($plan.Action -eq 'replace') {
        if (-not $Answers.replaceAdk) { throw "$($plan.Text) Allow it on the Requirements page (replaceAdk in the answers), or install Nimbus Server on its own server." }
        & $Report 'download' 'now' "Removing the Windows ADK $($plan.Installed.Adk) and WinPE add-on $($plan.Installed.WinPE) (allowed on the Requirements page)"
        Remove-NimbusAdkPair -LogDir (Join-Path $ws 'Logs')
    }
    if ($plan.Action -in 'install', 'replace') {
        Install-NimbusAdkPair -DownloadDir $downloads -LogDir (Join-Path $ws 'Logs') -Report $Report | Out-Null
        $config.installed.adkPair = $true
    }
    else { foreach ($t in 'download', 'adk', 'winpe') { & $Report $t 'skip' $plan.Text } }

    if (@(Get-NimbusOsdVersions) -contains $script:Pins.OsdVersion) { & $Report 'osd' 'skip' "OSD $($script:Pins.OsdVersion) is already installed" }
    else {
        & $Report 'osd' 'now' "Installing the OSD module $($script:Pins.OsdVersion)"
        Install-NimbusOsdModule -DownloadDir $downloads | Out-Null
        $config.installed.osdModule = $true
        & $Report 'osd' 'done' "OSD $($script:Pins.OsdVersion) installed"
    }

    & $Report 'files' 'now' "Copying Nimbus Server to $installDir"
    $exe = Join-Path $installDir 'NimbusServer.exe'
    if (Get-Service $script:ServiceName -ErrorAction SilentlyContinue | Where-Object Status -ne 'Stopped') { Stop-NimbusServerService }
    New-Item -ItemType Directory -Force -Path $installDir | Out-Null
    $app = Join-Path $installDir 'app'
    if ([IO.Path]::GetFullPath([string]$Answers.payloadDir).TrimEnd('\') -ne [IO.Path]::GetFullPath($app).TrimEnd('\')) {
        if (Test-Path $app) { Remove-Item $app -Recurse -Force }
        Copy-Item ([string]$Answers.payloadDir) $app -Recurse -Force
    }
    if ($Answers.exePath -and ([IO.Path]::GetFullPath([string]$Answers.exePath) -ne [IO.Path]::GetFullPath($exe))) { Copy-Item ([string]$Answers.exePath) $exe -Force }
    $account = [string]$config.service.account
    Save-NimbusServerConfig $config
    $secrets = @{}
    if ($Answers.secrets) { foreach ($p in $Answers.secrets.PSObject.Properties) { $secrets[$p.Name] = [string]$p.Value } }
    Save-NimbusServerSecrets -Secrets $secrets -ServiceAccount $account
    if ($account -and $account -ne 'LocalSystem') {
        & icacls.exe $ws /grant ('{0}:(OI)(CI)M' -f $account) | Out-Null
        if ($config.lab.trustCertFile) { & icacls.exe ([string]$config.lab.trustCertFile) /grant ('{0}:R' -f $account) | Out-Null }
    }
    Set-NimbusServerArp -InstallDir $installDir -ExePath $exe -ExtraKB $(if ($config.installed.adkPair) { 4300000 } else { 0 })
    Set-NimbusStartMenu -ExePath $exe
    & $Report 'files' 'done' 'Installed; settings saved, sign-ins encrypted for this server, ServiceNow''s certificate trusted'

    Update-NimbusTemplate -Workspace $ws -Report $Report | Out-Null

    & $Report 'service' 'now' 'Registering the Nimbus Server service'
    Register-NimbusServerService -ExePath $exe -Account $account -Password ([string]$Answers.servicePassword)
    Start-Service $script:ServiceName
    (Get-Service $script:ServiceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(60))
    & $Report 'service' 'done' "Running as $(if ($account) { $account } else { 'LocalSystem' })"
    Write-NimbusServerLog 'Setup finished'
    [pscustomobject]@{ installDir = $installDir; exe = $exe; workspace = $ws; account = $account; pollSeconds = $config.service.pollSeconds
        mediaContainer = $config.azure.mediaContainer; requestsContainer = $config.azure.requestsContainer; thumbprint = $config.requests.thumbprint; auth = $config.azure.auth }
}

function Uninstall-NimbusServer {
    # Removes the service, the program, its settings and sign-ins. Keeps the workspace unless told
    # otherwise, and the ADK pair unless Setup installed it and removal was asked for. Boot images
    # in Azure and records in ServiceNow are never touched.
    param([switch] $RemoveWorkspace, [switch] $RemoveAdk, [scriptblock] $Report = { })
    $config = $null
    try { $config = Read-NimbusServerConfig } catch { }
    & $Report 'service' 'now' 'Stopping and removing the service'
    Stop-NimbusServerService
    if (Get-Service $script:ServiceName -ErrorAction SilentlyContinue) {
        $o = & sc.exe delete $script:ServiceName 2>&1
        if ($LASTEXITCODE -ne 0) { throw "sc.exe delete failed: $o" }
    }
    & $Report 'service' 'done' 'Service removed'
    & $Report 'files' 'now' 'Removing Nimbus Server'
    $installDir = if ($config) { [string]$config.installDir } else { [string](Get-ItemProperty $script:ArpKey -ErrorAction SilentlyContinue).InstallLocation }
    Set-NimbusStartMenu -Remove
    if (Test-Path $script:ArpKey) { Remove-Item $script:ArpKey -Recurse -Force }
    $cfgDir = Get-NimbusServerConfigDir
    if (Test-Path $cfgDir) { Remove-Item $cfgDir -Recurse -Force }
    if ($installDir -and (Test-Path (Join-Path $installDir 'app'))) { Remove-Item (Join-Path $installDir 'app') -Recurse -Force }
    & $Report 'files' 'done' 'Program, settings and sign-ins removed'
    if ($config -and $config.workspace -and (Test-Path $config.workspace)) {
        if ($RemoveWorkspace) { Remove-Item $config.workspace -Recurse -Force; & $Report 'workspace' 'done' 'Workspace removed' }
        else { & $Report 'workspace' 'skip' "Workspace kept: $($config.workspace)" }
    }
    if ($RemoveAdk -and $config -and $config.installed.adkPair) {
        & $Report 'adk' 'now' 'Removing the Windows ADK and WinPE add-on'
        foreach ($r in @(Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
                         Where-Object { $_.DisplayName -match '^Windows Assessment and Deployment Kit' -and $_.BundleCachePath } | Sort-Object { $_.DisplayName -notmatch 'Preinstallation' })) {
            $p = Start-Process -FilePath $r.BundleCachePath -ArgumentList '/uninstall /quiet /norestart' -Wait -PassThru -WindowStyle Hidden
            if ($p.ExitCode -notin 0, 3010) { throw "Removing $($r.DisplayName) ended with code $($p.ExitCode)" }
        }
        & $Report 'adk' 'done' 'Windows ADK and WinPE add-on removed'
    }
    return [pscustomobject]@{ installDir = $installDir; workspaceKept = [bool]($config -and $config.workspace -and -not $RemoveWorkspace) }
}
#endregion

Export-ModuleMember -Function Set-NimbusServerRole, Restore-NimbusBootSite, Assert-NimbusServerRole, Get-NimbusChannelNeighbours, Test-NimbusLaneBusy, Start-NimbusServerLane, Update-NimbusServerLane, ConvertFrom-NimbusDhcpPacket, Test-NimbusHttpBootDiscover, New-NimbusHttpBootOffer, Get-NimbusHttpBootAnswer, Invoke-NimbusHttpBootLoop, Start-NimbusHttpBootAnswer, Test-NimbusAdRight,ConvertTo-NimbusAdSecurity, Invoke-NimbusDomainComputerCheck, Invoke-NimbusDomainJoinTest, Get-NimbusServerPins, Get-NimbusServerConfigDir, New-NimbusServerConfig, ConvertTo-NimbusHashtable, Merge-NimbusServerConfig,
    Write-NimbusTextFile, Read-NimbusServerConfig, Save-NimbusServerConfig, Save-NimbusServerSecrets, Read-NimbusServerSecrets, Initialize-NimbusServerTrust,
    Write-NimbusServerLog, Get-NimbusAdkInstalled, Get-NimbusPackageBuild, Test-NimbusAdkPair,Get-NimbusBootManagers, Get-NimbusAdkPlan, Remove-NimbusAdkPair, Get-NimbusOsdVersions, Test-NimbusHostReachable, Test-NimbusServerRequirements,
    Get-NimbusPinnedFile, Install-NimbusAdkPair, Install-NimbusOsdModule, Hide-NimbusSecrets, Get-NimbusServerDiagnostics, Send-NimbusServerDiagnostics, Get-NimbusSigningCert, Read-NimbusSignedJson, Get-NimbusRequestId,
    Write-NimbusChannelJson, Get-NimbusServerFacts, Get-NimbusStorageEndpoint, Get-NimbusStorageToken, Get-NimbusSasInfo, Test-NimbusSasUrl, Get-NimbusSasLinks, Get-NimbusLinkKey, Get-NimbusLinkKeyInfo, Set-NimbusServerLinks, Invoke-NimbusDomainJoin, Read-NimbusJoinFile, Find-NimbusDriverPack, Get-NimbusDownloadHashes, Save-NimbusServerDownload, Invoke-NimbusDism, Get-NimbusWimBuild, Get-NimbusCatalogOsName, Select-NimbusCatalogUpdates, Find-NimbusWindowsUpdates, Get-NimbusCatalogLinks, Save-NimbusCatalogFiles, Clear-NimbusImageWork, Build-NimbusWindowsImage, Invoke-NimbusWindowsImage, Get-NimbusReleaseNotes, Get-NimbusWhatsNew, Get-NimbusServerHealth, Set-NimbusServiceRecovery, Invoke-NimbusDriverPack, ConvertFrom-NimbusProductsXml, Get-NimbusWindowsCatalog,
    Get-NimbusBootSitePlan, Get-NimbusWimboot, Export-NimbusIsoFiles, Export-NimbusWimFile, Export-NimbusBootSiteFiles, Publish-NimbusBootSite, ConvertFrom-NimbusDellCatalog, Get-NimbusDellCatalog, Get-NimbusSasStatus, Get-NimbusStorageAccess, Test-NimbusAzureConnection, Update-NimbusTemplate, Invoke-NimbusServerBuild, Publish-NimbusServerBuild,
    Get-NimbusLocalBuilds, Get-NimbusServerState, Save-NimbusServerState, Set-NimbusRequestState, Invoke-NimbusServerRequest, Get-NimbusChannelRequests,
    Read-NimbusServiceNowState, Invoke-NimbusServerCleanup, Test-NimbusAdkChanged, Invoke-NimbusServerCycle, New-NimbusServerContext,
    Clear-NimbusStaleMounts, Start-NimbusServerWorker, Register-NimbusServerService, Stop-NimbusServerService, Set-NimbusServerArp,
    Install-NimbusServer, Uninstall-NimbusServer, Get-NimbusReleaseCert, Compare-NimbusVersion, Test-NimbusReleaseKit, Select-NimbusServerRelease,
    Get-NimbusServerReleases, Save-NimbusServerUpdate, Start-NimbusServerUpdate, Read-NimbusUpdateStatus, Invoke-NimbusServerUpdateCheck, Get-NimbusSigningPolicy
