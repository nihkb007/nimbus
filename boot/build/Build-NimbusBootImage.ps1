#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
    Builds the Nimbus boot image (boot.wim) and ISO from an OSDCloud WinPE template.
.DESCRIPTION
    1. Makes sure the OSDCloud template exists and really has PowerShell and .NET in WinPE.
    2. Copies the template media to a fresh work folder and injects the bootstrap
       (X:\Nimbus\Start-Nimbus.ps1, nimbus.json, the lab certificate for lab builds) and startnet.cmd,
       and the network and storage drivers WinPE lacks (-WinPEDriversFile: Intel Ethernet, Intel
       VMD and the OEM WinPE packs), each downloaded from its maker and checked against its SHA-256.
    3. Re-exports boot.wim with maximum compression.
    4. Places boot files signed for -BootSigning (2023: Windows UEFI CA 2023, 2011: Microsoft
       Windows Production PCA 2011), checks the signature, and builds the ISO without the
       "press any key" prompt.
    5. Writes a manifest with versions and SHA-256 hashes, ready to register in ServiceNow.
    Leaves the OSDCloud pointer files in ProgramData as it found them.
    Runs on the test machine and in Nimbus Server (nimbus-srv01): Windows PowerShell 5.1, elevated,
    with the Windows ADK, the WinPE add-on and the OSD module installed. -TemplateOnly builds or
    refreshes the OSDCloud template and stops (Nimbus Server's setup does this as its own step).
.EXAMPLE
    .\Build-NimbusBootImage.ps1 -Version 0.1.0 -ConfigFile ..\config\lab.json `
        -TrustCertFile C:\Users\you\Documents\Nimbus\Build\lab\certs\nimbus-lab.cer `
        -OutDir C:\Users\you\Documents\Nimbus\Build\boot
#>
[CmdletBinding(DefaultParameterSetName = 'Build')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Build')] [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version,
    [Parameter(Mandatory, ParameterSetName = 'Build')] [string] $ConfigFile,
    [Parameter(Mandatory, ParameterSetName = 'Build')] [string] $OutDir,
    [Parameter(Mandatory, ParameterSetName = 'Template')] [switch] $TemplateOnly,
    [string] $TrustCertFile,
    [ValidateSet('2023', '2011')] [string] $BootSigning = '2023',
    [string] $TemplateName = 'Nimbus',
    [switch] $RebuildTemplate,
    # The WinPE driver packs to add (name, url, sha256, include folders); default
    # boot\config\winpe-drivers.json. 'none': no drivers added.
    [string] $WinPEDriversFile,
    # Lab only: keep the downloaded packs here between builds. Without it nothing is kept.
    [string] $DriverCacheDir
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
if (-not $WinPEDriversFile) { $WinPEDriversFile = Join-Path $repo 'boot\config\winpe-drivers.json' }
if ($WinPEDriversFile -eq 'none') { $WinPEDriversFile = $null }
$started = Get-Date

function Write-Step([string] $Text) { Write-Host "[$((Get-Date).ToString('HH:mm:ss'))] $Text" -ForegroundColor Cyan }

#region Preflight
if ($PSVersionTable.PSEdition -ne 'Desktop') { throw 'Use Windows PowerShell 5.1 (powershell.exe). DISM servicing through the OSD module fails in PowerShell 7.' }
if ($TemplateOnly) { $config = [pscustomobject]@{ apiBases = @('https://template.only') } }
else { $config = [IO.File]::ReadAllText((Resolve-Path $ConfigFile)).TrimStart([char]0xFEFF) | ConvertFrom-Json }
# apiBases: the imaging service endpoints in order (ServiceNow, then the standby); apiBase alone still works.
$apiBases = @(@($config.apiBases) + @($config.apiBase) | Where-Object { $_ })
if (-not $apiBases.Count) { throw "$ConfigFile has no apiBases" }
foreach ($b in $apiBases) { if (([Uri] $b).Scheme -ne 'https') { throw "$ConfigFile lists $b; devices talk HTTPS only" } }
if ($config.trustCert -and -not $TrustCertFile) { throw "$ConfigFile trusts $($config.trustCert); pass -TrustCertFile" }
if ($config.environment -eq 'production' -and $config.trustCert) { throw 'Production configs must not trust extra certificates' }

$adkRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\Assessment and Deployment Kit'
$oscdimgDir = Join-Path $adkRoot 'Deployment Tools\amd64\Oscdimg'
$oscdimg = Join-Path $oscdimgDir 'oscdimg.exe'
if (-not (Test-Path $oscdimg)) { throw "oscdimg.exe not found in $oscdimgDir; install the Windows ADK Deployment Tools" }
Import-Module OSD -ErrorAction Stop

$adkVersions = Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match '^Windows Assessment and Deployment Kit' } |
    Select-Object DisplayName, DisplayVersion
$adk = ($adkVersions | Where-Object DisplayName -notmatch 'Preinstallation').DisplayVersion | Select-Object -First 1
$winpe = ($adkVersions | Where-Object DisplayName -match 'Preinstallation').DisplayVersion | Select-Object -First 1
if ($adk -and $winpe -and $adk -ne $winpe) {
    Write-Warning "Windows ADK $adk and WinPE add-on $winpe do not match. Microsoft supports matching versions only."
}
#endregion

#region Template
$pointerDir = Join-Path $env:ProgramData 'OSDCloud'
$pointerBackup = @{}
foreach ($p in 'template.json', 'workspace.json') {
    $f = Join-Path $pointerDir $p
    $pointerBackup[$p] = if (Test-Path $f) { [IO.File]::ReadAllBytes($f) } else { $null }
}
$templateDir = Join-Path $pointerDir "Templates\$TemplateName"
try {
    if ($RebuildTemplate -or -not (Test-Path "$templateDir\Media\sources\boot.wim")) {
        Write-Step "Building OSDCloud template $TemplateName (WinPE with PowerShell, .NET, WMI, storage, BitLocker)"
        New-OSDCloudTemplate -Name $TemplateName | Out-Null
    }
}
finally {
    foreach ($p in $pointerBackup.Keys) {
        $f = Join-Path $pointerDir $p
        if ($null -eq $pointerBackup[$p]) { if (Test-Path $f) { Remove-Item $f -Force } }
        else { [IO.File]::WriteAllBytes($f, $pointerBackup[$p]) }
    }
}
if (-not (Test-Path "$templateDir\Media\sources\boot.wim")) { throw "Template $TemplateName has no boot.wim" }
if ($TemplateOnly) { Write-Step "Template $TemplateName is ready"; return [pscustomobject]@{ template = $templateDir } }
#endregion

#region Work folder and injection
$work = Join-Path $OutDir 'work'
$media = Join-Path $work 'Media'
$mount = Join-Path $work 'mount'
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $media, $mount | Out-Null
Write-Step 'Copying template media'
robocopy "$templateDir\Media" $media /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy of template media failed ($LASTEXITCODE)" }
$wim = Join-Path $media 'sources\boot.wim'
attrib -r $wim

Write-Step 'Mounting boot.wim'
Mount-WindowsImage -ImagePath $wim -Index 1 -Path $mount | Out-Null
$committed = $false
try {
    foreach ($need in 'Windows\System32\WindowsPowerShell\v1.0\powershell.exe',
                      'Windows\Microsoft.NET\Framework64\v4.0.30319\clr.dll') {
        if (-not (Test-Path (Join-Path $mount $need))) {
            throw "Template $TemplateName is missing $need. Its WinPE packages did not install; run again with -RebuildTemplate and read the template log in $templateDir\Logs."
        }
    }
    $winpeBuild = (Get-Item (Join-Path $mount 'Windows\System32\ntoskrnl.exe')).VersionInfo.ProductVersion

    Write-Step 'Injecting the Nimbus bootstrap'
    $nimbus = Join-Path $mount 'Nimbus'
    New-Item -ItemType Directory -Force -Path $nimbus | Out-Null
    Copy-Item (Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1') $nimbus -Force
    # The splash viewer lives in the image: Claim and Assigned show before any job exists.
    New-Item -ItemType Directory -Force -Path (Join-Path $nimbus 'Splash') | Out-Null
    Copy-Item (Join-Path $repo 'boot\splash\*') (Join-Path $nimbus 'Splash') -Force
    Copy-Item $ConfigFile (Join-Path $nimbus 'nimbus.json') -Force
    if ($config.trustCert) { Copy-Item $TrustCertFile (Join-Path $nimbus $config.trustCert) -Force }
    # No console window, ever: winpeshl.ini starts the hidden launcher instead of cmd.exe and
    # startnet.cmd, so no shell is left open on the device either.
    Copy-Item (Join-Path $repo 'boot\bootstrap\Start-Nimbus.vbs') $nimbus -Force
    Copy-Item (Join-Path $repo 'boot\bootstrap\winpeshl.ini') (Join-Path $mount 'Windows\System32\winpeshl.ini') -Force
    # The splash's night sky as the WinPE wallpaper, for the seconds before the splash draws.
    Add-Type -AssemblyName System.Drawing
    $bmp = New-Object Drawing.Bitmap 1920, 1080
    $gfx = [Drawing.Graphics]::FromImage($bmp)
    $sky = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.Rectangle 0, 0, 1920, 1080), ([Drawing.Color]::FromArgb(2, 5, 14)), ([Drawing.Color]::FromArgb(26, 52, 112)), 90
    $gfx.FillRectangle($sky, 0, 0, 1920, 1080); $gfx.Dispose()
    $wallpaper = Join-Path $mount 'Windows\System32\winpe.jpg'
    if (Test-Path $wallpaper) {
        & takeown.exe /f $wallpaper /a | Out-Null
        & icacls.exe $wallpaper /grant '*S-1-5-32-544:F' | Out-Null
    }
    $bmp.Save($wallpaper, [Drawing.Imaging.ImageFormat]::Jpeg); $bmp.Dispose()

    # Network and storage drivers WinPE lacks: without them a device shows no network (Intel
    # I219/I225) or no disk (Intel VMD). From the makers, hash-checked; nothing is kept unless
    # -DriverCacheDir is given (lab).
    $winpeDrivers = @()
    if ($WinPEDriversFile) {
        $packs = @([IO.File]::ReadAllText($WinPEDriversFile).TrimStart([char]0xFEFF) | ConvertFrom-Json | ForEach-Object { $_ })
        $dlDir = if ($DriverCacheDir) { $DriverCacheDir } else { Join-Path $work 'winpe-downloads' }
        New-Item -ItemType Directory -Force -Path $dlDir | Out-Null
        $n = 0
        foreach ($p in $packs) {
            $n++
            $file = Join-Path $dlDir ([IO.Path]::GetFileName(([Uri]$p.url).AbsolutePath))
            if (-not (Test-Path $file) -or (Get-FileHash $file -Algorithm SHA256).Hash -ne $p.sha256) {
                Write-Step "Downloading $($p.name)"
                Invoke-WebRequest -Uri $p.url -OutFile $file -UseBasicParsing
            }
            $hash = (Get-FileHash $file -Algorithm SHA256).Hash
            if ($hash -ne $p.sha256) { Remove-Item $file -Force; throw "$($p.name): SHA-256 $hash does not match the pinned $($p.sha256)" }
            $ext = Join-Path $work "winpe-drivers\$n"
            New-Item -ItemType Directory -Force -Path $ext | Out-Null
            if ($file -like '*.cab') { & (Join-Path $env:SystemRoot 'System32\expand.exe') $file -F:* $ext | Out-Null }
            else { Expand-Archive -Path $file -DestinationPath $ext -Force }
            # Copied as files (X:\Nimbus\Drivers); the bootstrap loads, with drvload, only what a
            # device without a driver needs. No offline servicing (it needs registry hive
            # loading, which a build session may not have), and every boot stays as fast.
            $added = 0
            foreach ($inc in @($p.include)) {
                $dir = Join-Path $ext $inc
                if (-not (Test-Path $dir)) { throw "$($p.name): no folder $inc in the pack" }
                $to = Join-Path $mount ("Nimbus\Drivers\$n\" + ($inc -replace '[\/:]', '_'))
                Write-Step "Adding WinPE drivers: $($p.name), $inc"
                robocopy $dir $to /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
                if ($LASTEXITCODE -ge 8) { throw "Copying $inc failed ($LASTEXITCODE)" }
                $count = @(Get-ChildItem $to -Recurse -Filter '*.inf').Count
                if (-not $count) { throw "$($p.name): no driver (.inf) in $inc" }
                $added += $count
            }
            $winpeDrivers += [ordered]@{ name = $p.name; sha256 = $p.sha256; drivers = $added }
            Write-Step "  $added driver package(s) from $($p.name)"
        }
        Remove-Item (Join-Path $work 'winpe-drivers') -Recurse -Force -ErrorAction SilentlyContinue
        if (-not $DriverCacheDir) { Remove-Item $dlDir -Recurse -Force -ErrorAction SilentlyContinue }
    }

    # The source: source.json in an installed Nimbus Server (no git there), else the repo's commit.
    $commit = $null; $dirty = $null
    $sourceFile = Join-Path $repo 'source.json'
    if (Test-Path $sourceFile) { $src = [IO.File]::ReadAllText($sourceFile).TrimStart([char]0xFEFF) | ConvertFrom-Json; $commit = $src.commit; $dirty = [bool]$src.dirty }
    elseif (Get-Command git -ErrorAction SilentlyContinue) {
        $commit = (git -C $repo rev-parse --short HEAD 2>$null)
        $dirty = [bool](git -C $repo status --porcelain 2>$null)
    }
    @{ version = $Version; environment = $config.environment; built = (Get-Date).ToUniversalTime().ToString('o')
       commit = $commit; dirty = $dirty; winpeBuild = $winpeBuild; bootSigning = $BootSigning; winpeDrivers = $winpeDrivers } |
        ConvertTo-Json | Set-Content (Join-Path $nimbus 'build.json') -Encoding UTF8

    Write-Step 'Saving boot.wim'
    Dismount-WindowsImage -Path $mount -Save | Out-Null
    $committed = $true
}
finally {
    if (-not $committed) { Dismount-WindowsImage -Path $mount -Discard -ErrorAction SilentlyContinue | Out-Null }
}

Write-Step 'Re-exporting boot.wim with maximum compression'
$exported = Join-Path $work 'boot-export.wim'
Export-WindowsImage -SourceImagePath $wim -SourceIndex 1 -DestinationImagePath $exported -CompressionType max | Out-Null
Move-Item $exported $wim -Force
#endregion

#region Boot files for the chosen signing
$issuer = @{ '2023' = 'Windows UEFI CA 2023'; '2011' = 'Microsoft Windows Production PCA 2011' }[$BootSigning]
# The signature inside the file, as firmware reads it (NimbusEfi.psm1): for Windows' own boot files
# Get-AuthenticodeSignature reports the catalog's signer instead.
Import-Module (Join-Path $PSScriptRoot 'NimbusEfi.psm1') -Force
function Test-Signer([string] $Path) { return (Test-NimbusEfiSigning -Path $Path -Signing $BootSigning) }
$candidates = if ($BootSigning -eq '2023') {
    @("$templateDir\Media\EFI\Boot\bootx64.efi", "$env:SystemRoot\Boot\EFI_EX\bootmgfw_EX.efi",
      (Join-Path $adkRoot 'Windows Preinstallation Environment\amd64\Media\EFI\Boot\bootx64.efi'))
} else {
    @("$env:SystemRoot\Boot\EFI\bootmgfw.efi", "$templateDir\Media\EFI\Microsoft\Boot\bootmgfw.efi")
}
$bootmgr = $candidates | Where-Object { Test-Signer $_ } | Select-Object -First 1
if (-not $bootmgr) { throw "No boot manager signed by $issuer found in: $($candidates -join ', ')" }
Write-Step "Boot manager signed by $issuer from $bootmgr"
Copy-Item $bootmgr (Join-Path $media 'EFI\Boot\bootx64.efi') -Force
Copy-Item $bootmgr (Join-Path $media 'EFI\Microsoft\Boot\bootmgfw.efi') -Force
if ($BootSigning -eq '2023') {
    # The 2023 boot manager needs the matching fonts.
    $fontsEx = Join-Path $env:SystemRoot 'Boot\Fonts_EX'
    if (Test-Path $fontsEx) {
        foreach ($font in Get-ChildItem $fontsEx -Filter '*_EX.ttf') {
            Copy-Item $font.FullName (Join-Path $media ("EFI\Microsoft\Boot\Fonts\" + ($font.Name -replace '_EX\.ttf$', '.ttf'))) -Force
        }
    }
}
if (-not (Test-Signer (Join-Path $media 'EFI\Boot\bootx64.efi'))) { throw 'bootx64.efi signature check failed after copy' }
$efisys = Join-Path $oscdimgDir $(if ($BootSigning -eq '2023') { 'efisys_noprompt_EX.bin' } else { 'efisys_noprompt.bin' })
#endregion

#region ISO and manifest
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$name = "Nimbus-Boot-$Version-$($config.environment)-$BootSigning"
$iso = Join-Path $OutDir "$name.iso"
$finalWim = Join-Path $OutDir "$name.wim"
Write-Step "Building $name.iso"
# One preformatted command line: Windows PowerShell mangles embedded quotes in native arguments.
$oscdArgs = '-m -o -u2 -udfver102 -lNIMBUS -bootdata:2#p0,e,b"{0}"#pEF,e,b"{1}" "{2}" "{3}"' -f `
    (Join-Path $media 'boot\etfsboot.com'), $efisys, $media, $iso
$p = Start-Process -FilePath $oscdimg -ArgumentList $oscdArgs -Wait -PassThru -NoNewWindow `
    -RedirectStandardOutput (Join-Path $work 'oscdimg.out') -RedirectStandardError (Join-Path $work 'oscdimg.err')
if ($p.ExitCode -ne 0) { throw "oscdimg failed ($($p.ExitCode)): $(Get-Content (Join-Path $work 'oscdimg.err') -Raw)" }
Copy-Item $wim $finalWim -Force

$manifest = [ordered]@{
    name = $name; version = $Version; environment = $config.environment; bootSigning = $BootSigning
    built = (Get-Date).ToUniversalTime().ToString('o'); commit = $commit; dirty = $dirty
    winpeBuild = $winpeBuild; adk = $adk; winpeAddon = $winpe; osdModule = (Get-Module OSD).Version.ToString()
    iso = @{ file = (Split-Path $iso -Leaf); sizeBytes = (Get-Item $iso).Length; sha256 = (Get-FileHash $iso).Hash.ToLower() }
    wim = @{ file = (Split-Path $finalWim -Leaf); sizeBytes = (Get-Item $finalWim).Length; sha256 = (Get-FileHash $finalWim).Hash.ToLower() }
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $OutDir "$name.json") -Encoding UTF8
Remove-Item $work -Recurse -Force
Write-Step ("Done in {0:mm\:ss}: {1} ({2:N0} MB ISO, {3:N0} MB boot.wim)" -f ((Get-Date) - $started), $iso, ($manifest.iso.sizeBytes / 1MB), ($manifest.wim.sizeBytes / 1MB))
[pscustomobject]$manifest
#endregion
