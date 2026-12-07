<#
.SYNOPSIS
    The four standard imaging sequences from one step list (Nick, 2026-11-06: "Our Hybrid images for Windows 10 and Windows 11
    should be EXACTLY the same just the different version of Windows Selected"; "The hybrids only have the domain join and cisco
    part like its set now"): Windows 11 25H2, Windows 11 25H2 (Hybrid), Windows 10 22H2, Windows 10 22H2 (Hybrid).
.DESCRIPTION
    The source is the newest approved version of -Source (Windows 11 25H2 (Hybrid)). Hybrid = those steps; Entra = the same steps
    with the offline domain join off and without Cisco Secure Client and the ConfigMgr client (the hybrid-only steps). Variables are
    the source's, with JoinMethod entra or hybrid. Windows 10 differs only in the Windows release. A sequence whose newest version
    already has exactly these steps and variables is left alone; any other gets a new version, submitted for Nick's approval.
    -Lab writes the lab mirrors instead (same steps and variables, plus LabVirtual so a VM skips the BIOS step, and the Azure
    Boot entry kept on), approved by the test machine, for the lab proof. -WhatIf shows what would change.
.EXAMPLE
    powershell -File lab\domain\Set-NimbusStandardSequences.ps1 -WhatIf
#>
param([string] $Source = 'Windows 11 25H2 (Hybrid)', [switch] $Lab, [switch] $WhatIf)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot '..\testloop\NimbusDev.psm1') -Force

$hybridOnly = @('s17v', 's17c')
$src = Get-NimDevSequence $Source
$sv = $src.version
# The source is the newest version: approved, or one this script submitted and Nick has not approved yet (rerunning on it changes
# nothing it already did: the app list and the condition below are set, not added twice).
if ([string]$sv.state -notin 'approved', 'awaiting_approval') { throw "$Source v$($sv.version) is $($sv.state); the source must be approved or awaiting approval" }
function Copy-Deep($o) { ConvertFrom-Json (ConvertTo-Json -InputObject $o -Depth 30) }
$steps = @((Copy-Deep @($sv.steps)) | ForEach-Object { $_ })
foreach ($id in @('s8', 's4', 's17b') + $hybridOnly) { if (-not @($steps | Where-Object { $_.id -eq $id }).Count) { throw "$Source v$($sv.version) has no $id" } }
# One consumer app list for every image: Windows 10's own consumer apps (from Windows 10 22H2 v4) join the list; a name a Windows
# version does not have is passed over there.
$appx = @($steps | Where-Object { $_.id -eq 's4' })[0]
$appx.params.packages = @(@($appx.params.packages) + @('Microsoft.SkypeApp', 'Microsoft.MixedReality.Portal', 'Microsoft.Microsoft3DViewer', 'Microsoft.Messaging', 'Microsoft.OneConnect', 'Microsoft.Wallet') | Select-Object -Unique)
# BitLocker skips itself on a virtual machine (Nick, 2026-11-06: "VMs should auto skip blocks ... as they wont have access to SNOW");
# engine 0.13.91 sets VirtualMachine. A real device always runs it (and an older engine, which does not set it, too).
$bl = @($steps | Where-Object { $_.id -eq 's17b' })[0]
$bl | Add-Member -NotePropertyName when -NotePropertyValue @([pscustomobject]@{ var = 'VirtualMachine'; notEquals = 'true' }) -Force
$vars = [ordered]@{}; foreach ($p in $sv.variables.PSObject.Properties) { $vars[$p.Name] = [string]$p.Value }
# A physical device gets the Azure Boot entry by default; forcing it would put one on virtual machines too.
$vars.Remove('NimbusHttpBootEntry')

function Get-Flavor([bool] $Hybrid) {
    $s = @((Copy-Deep $steps) | ForEach-Object { $_ })
    if (-not $Hybrid) { $s = @($s | Where-Object { $hybridOnly -notcontains $_.id }) }
    foreach ($x in $s) { if ($x.id -eq 's8') { $x.disabled = (-not $Hybrid) } }
    $v = [ordered]@{}; foreach ($k in $vars.Keys) { $v[$k] = $vars[$k] }
    $v['JoinMethod'] = $(if ($Hybrid) { 'hybrid' } else { 'entra' })
    if ($Lab) { $v['LabVirtual'] = 'true'; $v['NimbusHttpBootEntry'] = 'true' }
    return @{ Steps = $s; Variables = $v }
}
function Get-Key($Steps, $Vars) {
    $h = [ordered]@{}; foreach ($k in @($Vars.Keys | Sort-Object)) { $h[$k] = [string]$Vars[$k] }
    return (ConvertTo-Json -InputObject @{ s = @($Steps); v = $h } -Depth 30 -Compress)
}

$targets = @(
    @{ Name = 'Windows 11 25H2'; Lab = 'Lab Standard Windows 11 (VM)'; Hybrid = $false; Release = '25H2' },
    @{ Name = 'Windows 11 25H2 (Hybrid)'; Lab = 'Lab Standard Windows 11 Hybrid (VM)'; Hybrid = $true; Release = '25H2' },
    @{ Name = 'Windows 10 22H2'; Lab = 'Lab Standard Windows 10 (VM)'; Hybrid = $false; Release = 'W10 22H2' },
    @{ Name = 'Windows 10 22H2 (Hybrid)'; Lab = 'Lab Standard Windows 10 Hybrid (VM)'; Hybrid = $true; Release = 'W10 22H2' })
foreach ($t in $targets) {
    $f = Get-Flavor $t.Hybrid
    $name = $(if ($Lab) { $t.Lab } else { $t.Name })
    $cur = Get-NimDevSequence $name
    $kind = $(if ($t.Hybrid) { 'hybrid' } else { 'Entra' })
    if ($cur) {
        if ($Lab -and -not $cur.sequence.lab) { throw "Refused: '$name' is not a lab sequence" }
        if (-not $Lab -and $cur.sequence.lab) { throw "Refused: '$name' is a lab sequence" }
        $cv = $cur.version
        $curVars = [ordered]@{}; foreach ($p in $cv.variables.PSObject.Properties) { $curVars[$p.Name] = [string]$p.Value }
        $same = ((Get-Key @($cv.steps) $curVars) -eq (Get-Key $f.Steps $f.Variables)) -and [string]$cv.windowsRelease -eq $t.Release
        if ($same) { '{0}: v{1} ({2}) already has these steps; left alone' -f $name, $cv.version, $cv.state; continue }
        $was = "v$($cv.version) ($($cv.state)), $(@($cv.steps).Count) steps, ids $((@($cv.steps) | ForEach-Object { $_.id }) -join ' ')"
    }
    else { $was = 'new' }
    $notes = "The standard $kind image: $Source v$($sv.version)'s steps exactly$(if (-not $t.Hybrid) { ', without the domain join, Cisco Secure Client and the ConfigMgr client' }), Windows $($t.Release). Nick, 2026-11-06: the Windows 10 and Windows 11 images the same apart from the Windows version, Hybrid only adds the domain join and Cisco."
    '{0}: {1} -> {2} steps ({3}), Windows {4}' -f $name, $was, @($f.Steps).Count, ((@($f.Steps) | ForEach-Object { $_.id + $(if ($_.disabled) { '(off)' } else { '' }) }) -join ' '), $t.Release
    if ($WhatIf) { continue }
    $desc = $(if ($cur -and [string]$cur.sequence.description -and -not $Lab) { [string]$cur.sequence.description }
        elseif ($Lab) { "Lab copy of the standard $kind image ($($t.Name)): the same steps and variables, plus LabVirtual (a VM skips the BIOS step) with the Azure Boot entry on." }
        else { "Windows $($t.Release), $kind. The same steps as the other standard images; only the Windows version differs." })
    $r = Set-NimDevSequence -Name $name -Steps @($f.Steps) -Variables $f.Variables -Description $desc -Finish $(if ($t.Hybrid) { 'hybrid' } else { 'entra' }) `
        -WindowsRelease $t.Release -Notes $notes -Lab:$Lab
    $r | Format-List | Out-String | ForEach-Object { $_.Trim() }
}
