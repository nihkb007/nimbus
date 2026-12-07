#Requires -Version 5.1
<#
.SYNOPSIS
    Checks the splash: the QR encoder against the npm "qrcode" package, every state rendering at
    common resolutions (4:3 to 16:10) with nothing cut off and QR codes that decode (jsQR), the
    window covering the screen, the power chip, cancel at the device, the connect screen's domain
    check off the screen's thread, the bootstrap's splash file end to end on the claim path, the
    Esc relay from the splash to the countdown, Needs attention on a failed step, and the grouped
    device menu (Windows 11, Windows 10, Not an install) with its "Are you sure?" card, and scan to unlock (the claim
    poll's status menu, against stubbed ServiceNow answers, and its signed-in line). Exit code 0
    only when every check passed.
.EXAMPLE
    powershell -File lab\tests\Test-NimbusSplash.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab -ToolsDir C:\Users\you\Documents\Nimbus\Build\tools\azurite
#>
param(
    [Parameter(Mandatory)] [string] $LabDir,
    [Parameter(Mandatory)] [string] $ToolsDir,
    [string] $MockBase = 'https://127.0.0.1:8787'
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path (Split-Path $PSScriptRoot)
Import-Module (Join-Path $repo 'boot\splash\NimbusQr.psm1') -Force
Import-Module (Join-Path $repo 'lab\testloop\NimbusLab.psm1') -Force
$ps51 = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$viewer = Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'
$decode = Join-Path $repo 'lab\tools\qr-decode.js'
$work = Join-Path $LabDir ('splash-test-' + (Get-Date -Format 'HHmmss'))
New-Item -ItemType Directory -Force -Path $work | Out-Null

$results = New-Object System.Collections.Generic.List[object]
function Check([string] $Name, [scriptblock] $Test) {
    try { $ok = [bool](& $Test); $detail = '' } catch { $ok = $false; $detail = $_.Exception.Message }
    $results.Add([pscustomobject]@{ Passed = $ok; Check = $Name; Detail = $detail })
}
function Render([string] $Png, [int] $W, [int] $H, [string] $Sample, [string] $StateFile) {
    $a = @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', $viewer, '-RenderTo', $Png, '-Width', $W, '-Height', $H)
    if ($Sample) { $a += @('-Sample', $Sample) } else { $a += @('-StateFile', $StateFile) }
    & $ps51 @a 2>&1 | Out-Null
    if (-not (Test-Path $Png)) { throw "No render: $Png" }
}
function Read-Qr([string] $Png) { (& node $decode $ToolsDir $Png 2>$null) }

#region QR encoder against npm qrcode
Check 'Code screen: a personal code is 6 digits; the global tech password up to maxLength (12); old hellos stay at 6' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-MenuCodeMax' }, $true)
    . ([scriptblock]::Create($fn.Extent.Text))
    (Get-MenuCodeMax @{ techCode = @{ length = 6; maxLength = 12 } }) -eq 12 -and (Get-MenuCodeMax @{ techCode = @{ length = 6 } }) -eq 6 -and
        (Get-MenuCodeMax @{ techCode = @{ length = 6; maxLength = 0 } }) -eq 6 -and (Get-MenuCodeMax @{ }) -eq 6
}
Check 'Menu site: a typed code (naming.typeSite) wins over the picker; 2 to 6 letters or digits, never UNK or LAB; Back, Esc and Left/Right; Start sends it' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuSites', 'Get-MenuSite', 'Test-MenuSiteOk', 'Invoke-MenuText', 'Invoke-MenuKey', 'Invoke-MenuStart', 'Get-MenuSerialTail', 'Get-MenuCodeMax') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    function Show-MenuView($s) { }
    $script:sent = $null
    function Send-MenuInput([hashtable] $Action) { $script:sent = $Action }
    $naming = @{ sites = @(@{ code = 'CHI' }, @{ code = 'NYC' }); site = 'CHI'; typeSite = $true; sitePattern = '^[A-Z0-9]{2,6}$'; suffix = '-LPC121J2C' }
    $script:state = @{ state = 'menu'; device = @{ serial = 'PC121J2C' }; menu = @{ naming = $naming; userFiles = @{ offered = $false } } }
    $script:m = @{ view = 'details'; focus = 0; typed = ''; siteIx = 0; chosen = @{ id = 'seq1'; wipe = $false }; busy = $false; error = ''; confirm = ''; keep = $false; shownAt = 'x' }
    $s = $script:state
    $picked = (Get-MenuSite $s) -eq 'CHI'
    foreach ($c in 'o', 'k', 'c') { Invoke-MenuText $c }
    $typed = (Get-MenuSite $s) -eq 'OKC' -and (Test-MenuSiteOk $s 'OKC')
    foreach ($c in 'X', 'Y', 'Z', 'W') { Invoke-MenuText $c }
    $capped = $script:m.typed -eq 'OKCXYZ'
    [void](Invoke-MenuKey 'Back' $false); [void](Invoke-MenuKey 'Back' $false)
    $back = $script:m.typed -eq 'OKCX'
    $rules = -not (Test-MenuSiteOk $s 'X') -and -not (Test-MenuSiteOk $s 'UNK') -and -not (Test-MenuSiteOk $s 'LAB') -and -not (Test-MenuSiteOk $s 'TOOLONG') -and (Test-MenuSiteOk $s 'NYC')
    [void](Invoke-MenuKey 'Escape' $false)
    $esc = $script:m.typed -eq '' -and $script:m.view -eq 'details' -and (Get-MenuSite $s) -eq 'CHI'
    foreach ($c in 't', 'u', 'l') { Invoke-MenuText $c }
    [void](Invoke-MenuKey 'Right' $false)
    $toPicker = $script:m.typed -eq '' -and (Get-MenuSite $s) -eq 'NYC'
    foreach ($c in 'b', 'r', 'z') { Invoke-MenuText $c }
    Invoke-MenuStart $s
    $start = $script:sent.site -eq 'BRZ' -and $script:sent.sequenceId -eq 'seq1'
    # Without typeSite (an older ServiceNow), letters do nothing on the Name field and a code not listed cannot start.
    $naming.typeSite = $false; $script:m.typed = ''; $script:m.busy = $false; $script:sent = $null
    Invoke-MenuText 'q'
    $old = $script:m.typed -eq '' -and -not (Test-MenuSiteOk $s 'OKC')
    $picked -and $typed -and $capped -and $back -and $rules -and $esc -and $toPicker -and $start -and $old
}
Check 'Menu VM name (naming.nameEditable): typing on the Name field writes the whole name (15 at most), Back and Esc undo it, Start sends it with the site; all digits or a bad name never starts; a physical device keeps the site code' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuSites', 'Get-MenuSite', 'Test-MenuSiteOk', 'Test-MenuNameOk', 'Invoke-MenuText', 'Invoke-MenuKey', 'Invoke-MenuStart', 'Get-MenuSerialTail', 'Get-MenuCodeMax') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    function Show-MenuView($s) { }
    $script:sent = $null
    function Send-MenuInput([hashtable] $Action) { $script:sent = $Action }
    $naming = @{ sites = @(@{ code = 'CHI' }); site = 'CHI'; typeSite = $true; nameEditable = $true; namePattern = '^[A-Za-z0-9][A-Za-z0-9-]{0,14}$'; suffix = '-D0001234567' }
    $script:state = @{ state = 'menu'; device = @{ serial = 'VMSERIAL' }; menu = @{ naming = $naming; userFiles = @{ offered = $false } } }
    $script:m = @{ view = 'details'; focus = 0; typed = ''; vmName = ''; siteIx = 0; chosen = @{ id = 'seq1'; wipe = $false }; busy = $false; error = ''; confirm = ''; keep = $false; shownAt = 'x' }
    $s = $script:state
    foreach ($c in 'h', 'o', 'u', '-', 'v', 'm', '0', '1') { Invoke-MenuText $c }
    $typed = $script:m.vmName -eq 'CHI-VM01' -and $script:m.typed -eq '' -and (Get-MenuSite $s) -eq 'CHI'
    foreach ($c in 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h') { Invoke-MenuText $c }
    $capped = $script:m.vmName.Length -eq 15
    [void](Invoke-MenuKey 'Back' $false)
    $back = $script:m.vmName.Length -eq 14
    [void](Invoke-MenuKey 'Escape' $false)
    $esc = $script:m.vmName -eq '' -and $script:m.view -eq 'details'
    foreach ($c in 'v', 'm', '-', 'b', 'u', 'i', 'l', 'd') { Invoke-MenuText $c }
    Invoke-MenuStart $s
    $start = $script:sent.name -eq 'VM-BUILD' -and $script:sent.site -eq 'CHI' -and $script:sent.sequenceId -eq 'seq1'
    $script:sent = $null; $script:m.vmName = '1234'; $script:m.busy = $false
    Invoke-MenuStart $s
    $digits = $null -eq $script:sent -and $script:m.error -like 'A device name is*'
    $rules = (Test-MenuNameOk $s 'CHI-D123') -and -not (Test-MenuNameOk $s '-ABC') -and -not (Test-MenuNameOk $s 'ABCDEFGHIJKLMNOP') -and -not (Test-MenuNameOk $s '123')
    # A physical device (no nameEditable): letters type the site code as before, and Start sends no name.
    $naming.nameEditable = $false; $script:m.vmName = ''; $script:m.typed = ''; $script:m.error = ''; $script:sent = $null
    foreach ($c in 't', 'u', 'l') { Invoke-MenuText $c }
    Invoke-MenuStart $s
    $physical = $script:m.vmName -eq '' -and $script:sent.site -eq 'NYC' -and -not $script:sent.Contains('name')
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $typed -and $capped -and $back -and $esc -and $start -and $digits -and $rules -and $physical -and $src -match 'if \(\$In\.name\) \{ \$body\.name = \[string\]\$In\.name \}'
}
Check 'Scheduled for This Device keys (0.9.24, laptop (71c)): the card is lit first; Enter starts the scheduled job in one key (scheduledJob, replace false, no sequence or site); Down goes to the list and Up at its top comes back; typing a filter leaves it; a wipe asks for the serial''s last four on Check and start and Esc comes back to the card; a card the code cannot start, or a refused one, lights the list and Enter picks a list row; no scheduled job: the menu as before' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuScheduled', 'Test-MenuSchedStartable', 'Get-MenuSchedSequence', 'Get-MenuSequences', 'Get-MenuOrdered', 'Get-MenuGroup', 'Get-MenuJoinKind', 'Get-MenuTagText',
        'Get-MenuSites', 'Get-MenuSite', 'Test-MenuSiteOk', 'Get-MenuSerialTail', 'Get-MenuCodeMax', 'Invoke-MenuText', 'Invoke-MenuKey', 'Invoke-MenuStart', 'Invoke-MenuStartScheduled', 'Enter-MenuState', 'Apply-MenuState') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    function Show-MenuView($s) { }
    $script:sent = $null
    function Send-MenuInput([hashtable] $Action) { $script:sent = $Action; $script:m.busy = $true; $script:m.n++ }
    $seqs = @([pscustomobject]@{ id = 'a'; name = 'Standard Laptop'; windows = 'Windows 11 25H2'; finish = 'entra' }, [pscustomobject]@{ id = 'b'; name = 'Standard Laptop, Domain Joined'; windows = 'Windows 11 25H2'; finish = 'hybrid' },
        [pscustomobject]@{ id = 'w'; name = 'Wipe and Retire'; wipe = $true })
    $naming = [pscustomobject]@{ sites = @([pscustomobject]@{ code = 'DAL' }); site = 'DAL'; suffix = '-L7KQ4CP2' }
    $job = { param([bool] $Go = $true, [bool] $Wipe = $false) [pscustomobject]@{ number = 'IMG0001450'; sequenceId = $(if ($Wipe) { 'w' } else { 'b' }); sequence = 'x'; deviceName = 'DAL-L7KQ4CP2'; wipe = $Wipe; startable = $Go; why = $(if (-not $Go) { 'Your code covers NYC only.' }) } }
    $new = { param($Sched) $script:state = @{ state = 'menu'; device = @{ serial = '7KQ4CP2' }; menu = [pscustomobject]@{ sequences = $seqs; naming = $naming; userFiles = [pscustomobject]@{ offered = $false }; scheduledJob = $Sched }; claim = @{ code = 'TTG-6GQ' } }
        $script:m = @{ view = ''; sel = 0; filter = ''; siteIx = -1; typed = ''; busy = $false; error = ''; confirm = ''; focus = 0; n = 0; stateKey = ''; scroll = 0.0; reveal = $true; shownAt = $null; sure = $false; existing = $null }
        Apply-MenuState $script:state; $script:sent = $null }
    & $new (& $job)
    $s = $script:state
    $lit = $script:m.onSched -and $script:m.view -eq 'list'
    [void](Invoke-MenuKey 'Return' $false)
    $one = $script:sent.action -eq 'start' -and $script:sent.scheduledJob -eq 'IMG0001450' -and $script:sent.replace -eq $false -and -not $script:sent.Contains('sequenceId') -and -not $script:sent.Contains('site')
    $script:m.busy = $false; $script:sent = $null
    [void](Invoke-MenuKey 'Down' $false); $down = -not $script:m.onSched -and $script:m.sel -eq 0
    [void](Invoke-MenuKey 'Down' $false); [void](Invoke-MenuKey 'Up' $false); $stays = -not $script:m.onSched -and $script:m.sel -eq 0
    [void](Invoke-MenuKey 'Up' $false); $back = $script:m.onSched
    [void](Invoke-MenuKey 'Down' $false); [void](Invoke-MenuKey 'Return' $false)
    $listPick = $script:m.view -eq 'details' -and $script:m.chosen.id -eq 'a' -and $null -eq $script:sent
    [void](Invoke-MenuKey 'Escape' $false); [void](Invoke-MenuKey 'Home' $false); $homeKey = $script:m.onSched
    Invoke-MenuText 's'; $filtered = -not $script:m.onSched -and $script:m.filter -eq 's'
    [void](Invoke-MenuKey 'Up' $false); $noBackWithFilter = -not $script:m.onSched
    # A scheduled wipe: Check and start with the serial's last four, then scheduledJob and confirmSerial; Esc back to the card.
    & $new (& $job $true $true)
    [void](Invoke-MenuKey 'Return' $false)
    $wipeDetails = $script:m.view -eq 'details' -and $script:m.schedJob -eq 'IMG0001450' -and $null -eq $script:sent
    Invoke-MenuStart $script:state; $noSerial = $null -eq $script:sent
    foreach ($c in '4', 'c', 'p', '2') { Invoke-MenuText $c }
    Invoke-MenuStart $script:state
    $wipeGo = $script:sent.scheduledJob -eq 'IMG0001450' -and $script:sent.confirmSerial -eq '4CP2' -and -not $script:sent.Contains('sequenceId')
    $script:m.busy = $false
    [void](Invoke-MenuKey 'Escape' $false); $wipeEsc = $script:m.view -eq 'list' -and $script:m.onSched -and $script:m.schedJob -eq ''
    # Not startable with this code: the list is lit and Enter picks its row.
    & $new (& $job $false)
    $notLit = -not $script:m.onSched
    [void](Invoke-MenuKey 'Up' $false); $noUp = -not $script:m.onSched
    [void](Invoke-MenuKey 'Return' $false); $rowNotJob = $script:m.view -eq 'details' -and $null -eq $script:sent
    # Refused at Start (scheduled_job_gone): the bootstrap's answer lights the list, and the card is no longer startable.
    & $new (& $job)
    [void](Invoke-MenuKey 'Return' $false)
    $script:state.answer = $script:m.n; $script:state.error = ''; $script:state.errorView = 'list'; $script:state.scheduledRefused = @{ number = 'IMG0001450'; why = 'That scheduled job is no longer waiting for this device.' }
    Apply-MenuState $script:state
    $refused = -not $script:m.onSched -and -not $script:m.busy -and -not (Test-MenuSchedStartable $script:state)
    # No scheduled job: as before.
    & $new $null
    $plain = -not $script:m.onSched
    [void](Invoke-MenuKey 'Return' $false); $plainPick = $script:m.view -eq 'details' -and $script:m.chosen.id -eq 'a'
    $lit -and $one -and $down -and $stays -and $back -and $listPick -and $homeKey -and $filtered -and $noBackWithFilter -and $wipeDetails -and $noSerial -and $wipeGo -and $wipeEsc -and
        $notLit -and $noUp -and $rowNotJob -and $refused -and $plain -and $plainPick
}
Check 'Dashboard setup: the find box keeps the dashboards whose name has every typed word, any order and case; the password crosses to first boot only encrypted with its key (RSA OAEP) and decrypts there' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusDashboard.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-DashboardMatches', 'New-DashboardSecret') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    $list = @(@{ name = 'CHI NOC wall' }, @{ name = 'NYC Service Desk queue' }, @{ name = 'Operations room' }, @{ name = 'NYC Lobby welcome' })
    $nyc = (Get-DashboardMatches $list 'nyc') -join ','; $two = (Get-DashboardMatches $list 'desk NYC') -join ','
    $all = (Get-DashboardMatches $list '  ') -join ','; $none = (Get-DashboardMatches $list 'zzz').Count
    $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider(2048); $rsa.PersistKeyInCsp = $false
    $secret = New-DashboardSecret $rsa.ToXmlString($false) 'Corr3ct-h0rse!'
    $back = [Text.Encoding]::UTF8.GetString($rsa.Decrypt([Convert]::FromBase64String($secret), $true))
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusDashboard.ps1'))
    $nyc -eq '1,3' -and $two -eq '1' -and $all -eq '0,1,2,3' -and $none -eq 0 -and $back -eq 'Corr3ct-h0rse!' -and $secret -notmatch 'h0rse' -and
        $src -match 'SecureStringToBSTR' -and $src -match 'ZeroFreeBSTR' -and $src -notmatch 'secret = \$dx\.pass\.Password'
}
Check 'Dashboard setup: after a refused sign-in the keyboard goes to the field first boot''s answer names (else the password box), enabled again first, its text selected; an accepted one moves nothing' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusDashboard.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Set-DashboardFocus', 'Apply-DashboardState', 'Update-DashboardView') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    foreach ($stub in 'Initialize-DashboardView', 'Update-DashboardList', 'Set-DashboardAccountFromPick', 'Show-DashboardLayout', 'Update-DashboardHints', 'Set-ConnectIcon', 'Set-ConnectStatus') {
        . ([scriptblock]::Create("function $stub { }"))
    }
    $P = @{ ok = 'g'; warn = 'a'; selLine = 's'; line = 'l' }; $RenderTo = $null
    $script:dfLog = New-Object System.Collections.Generic.List[string]
    # Stand-in fields that note every focus and selection, and whether the field was enabled at that moment (WPF gives a disabled one no focus).
    $newField = { param($n, $t) $o = [pscustomobject]@{ Name = $n; Text = $t; IsEnabled = $true }
        $o | Add-Member ScriptMethod Focus { $script:dfLog.Add("focus $($this.Name) $($this.IsEnabled)"); $this.IsEnabled }
        $o | Add-Member ScriptMethod SelectAll { $script:dfLog.Add("select $($this.Name) $($this.IsEnabled)") }
        $o | Add-Member ScriptMethod Clear { $this.Text = '' }
        $o }
    $answer = { param([string] $Field, [string] $Why, [bool] $Done = $false)
        $script:dx = @{ built = $true; n = 1; busy = $true; shown = $true; sel = 0; filter = ''; done = $false; acctTyped = $false; error = ''; field = ''
            list = @(@{ name = 'NOC wall' }, @{ name = 'Lab wall' }); visible = @(0, 1); names = 'NOC wall|Lab wall'; rows = @{}
            find = (& $newField 'find' 'wall'); acct = (& $newField 'account' 'nimdash'); pass = (& $newField 'password' 'wrong'); finish = [pscustomobject]@{ IsEnabled = $true }
            s1 = @{}; s2 = @{ card = [pscustomobject]@{ BorderBrush = $null } }; status = @{} }
        Update-DashboardView   # Finish was pressed: the fields are off while first boot checks the account
        $script:dfLog.Clear()
        Apply-DashboardState @{ state = 'dashboard'; dashboard = @{ dashboards = @(@{ name = 'NOC wall' }, @{ name = 'Lab wall' }); answer = 1; error = $Why; field = $Field; done = $Done } }
        return (@($script:dfLog) -join '; ') }
    $acct = & $answer 'account' 'nimdash cannot sign in here (an account restriction, such as sign-in hours or a blank password).'
    $pw = & $answer 'password' 'The user name or password is incorrect.'
    $none = & $answer '' 'Windows could not sign in as nimdash (error 1792).'
    $pick = & $answer 'pick' 'Choose a dashboard.'
    $ok = & $answer '' '' $true
    $free = $script:dx.done -and -not $script:dx.find.IsEnabled
    if ($acct -ne 'focus account True; select account True') { throw "account: $acct" }
    $pw -eq 'focus password True; select password True' -and $none -eq 'focus password True; select password True' -and $pick -eq 'focus find True; select find True' -and $ok -eq '' -and $free
}
Check 'Tech codes (draft 6): hints by digits typed for a 5-minute or a personal code; Esc on the menu after a code goes back to the code screen (Not you?); the boot image passes the signed-in card and an expired code''s own words' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuCodeHint', 'Get-MenuSequences', 'Get-MenuOrdered', 'Get-MenuGroup', 'Get-MenuJoinKind', 'Get-MenuTagText', 'Invoke-MenuKey') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        if ($fn) { . ([scriptblock]::Create($fn.Extent.Text)) }
    }
    function Show-MenuView($s) { }
    $hints = @(0, 3, 6, 7, 9, 10 | ForEach-Object { Get-MenuCodeHint $_ 6 10 })
    $want = @('Your own code has 10 digits. A 5-minute code has 6.', '3 more for a 5-minute code, 7 more for your own code.',
        'Press Enter for a 5-minute code, or keep typing your own 10-digit code.', '3 more digits for your own code.', '1 more digit for your own code.', 'Press Enter to continue.')
    $script:state = @{ state = 'menu'; signedIn = @{ name = 'Pat Tech'; text = 'Tech code good until Feb 4, 2027.'; warn = $false }; menu = @{ sequences = @(@{ id = 's1'; name = 'Windows 11 25H2' }) } }
    $script:m = @{ view = 'list'; filter = ''; sel = 0; digits = '9'; error = ''; busy = $false }
    [void](Invoke-MenuKey 'Escape' $false)
    $esc = $script:m.view -eq 'code' -and $script:m.digits -eq ''
    $script:state.signedIn = $null; $script:m.view = 'list'
    [void](Invoke-MenuKey 'Escape' $false)
    $noCode = $script:m.view -eq 'list'
    $menu = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1'))
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    ($hints -join '|') -eq ($want -join '|') -and $esc -and $noCode -and
        $menu -match 'Signed in as \$\(\$s\.signedIn\.name\)' -and $menu -match "if \(\`$s\.state -eq 'menu' -and \`$m\.view -eq 'code' -and -not \`$m\.error\) \{ \`$m\.view = 'list'" -and
        $boot -match 'signedIn = \$r\.techCode' -and $boot -match "\[string\]\`$_\.Exception\.Data\['Code'\] -eq 'expired'" -and $boot -match 'personalLength = \$\(if \(\$tc\.personalLength\)'
}
Check 'Menu site list: a click on Name opens every site (typed letters narrow it), one click picks it; it renders' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuSites', 'Get-MenuSite', 'Invoke-MenuClick', 'Invoke-MenuText', 'Invoke-MenuKey') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        . ([scriptblock]::Create($fn.Extent.Text))
    }
    function Show-MenuView($s) { }
    Add-Type -AssemblyName PresentationFramework
    $script:state = @{ state = 'menu'; menu = @{ naming = @{ sites = @(@{ code = 'CHI' }, @{ code = 'NYC' }, @{ code = 'TUN' }); site = 'CHI'; typeSite = $true; suffix = '-X' } } }
    $script:m = @{ view = 'details'; focus = 1; typed = ''; siteIx = 0; sitePick = $false; chosen = @{ id = 'a'; wipe = $false }; busy = $false; error = '' }
    $ui = @{ MenuBox = $null }
    Invoke-MenuClick (New-Object Windows.Controls.Border -Property @{ Tag = 'name' })
    $opened = $script:m.sitePick -and $script:m.focus -eq 0 -and (Get-MenuSite $script:state) -eq 'CHI'
    Invoke-MenuClick (New-Object Windows.Controls.Border -Property @{ Tag = 'site:NYC' })
    $picked = -not $script:m.sitePick -and (Get-MenuSite $script:state) -eq 'NYC'
    $png = Join-Path $work 'sitepick-1440x960.png'
    Render $png 1440 960 'sitepick' $null
    $opened -and $picked -and (Get-Item $png).Length -gt 50KB
}
Check 'Menu groups (docs/mockups/nimbus-menu-groups.html): Windows 11, then Windows 10, then the wipe (by its wipe flag, whatever release it carries); Up and Down follow that order across the groups; the filter narrows it and Enter picks from it' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuGroup', 'Get-MenuOrdered', 'Get-MenuJoinKind', 'Get-MenuJoin', 'Get-MenuTagText', 'Get-MenuSequences', 'Invoke-MenuKey') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    function Show-MenuView($s) { }
    # ServiceNow's order: by name, so Windows 10 came first (Nick, 2026-11-12: "I also keep selecting the wrong image like windows 10").
    $seqs = @(@{ id = 'h10'; name = 'Windows 10 22H2 (Hybrid)'; windows = 'Windows 10 22H2'; join = 'domain'; finish = 'hybrid' },
        @{ id = 'w'; name = 'Wipe and Retire'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; wipe = $true },
        @{ id = 'e11'; name = 'Windows 11 25H2'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra' },
        @{ id = 'n10'; name = 'Newest Windows 10'; windows = 'Newest Windows 10'; finish = 'hybrid' },
        @{ id = 'h11'; name = 'Windows 11 24H2 (Hybrid)'; windows = 'Windows 11 24H2'; join = 'domain'; finish = 'hybrid' })
    $script:state = @{ state = 'menu'; menu = @{ sequences = $seqs } }
    $script:m = @{ view = 'list'; filter = ''; sel = 0; error = ''; busy = $false; confirm = ''; sure = $false }
    $s = $script:state
    $walk = @(0..5 | ForEach-Object { (Get-MenuSequences $s)[$script:m.sel].id; [void](Invoke-MenuKey 'Down' $false) }) -join ','
    [void](Invoke-MenuKey 'Up' $false)
    $up = (Get-MenuSequences $s)[$script:m.sel].id
    $kinds = @(Get-MenuSequences $s | ForEach-Object { "$(Get-MenuGroup $_)/$(Get-MenuJoinKind $_)" }) -join ','
    $tags = @(Get-MenuSequences $s | ForEach-Object { Get-MenuTagText $_ } | Select-Object -Unique) -join ','
    $filtered = @(foreach ($f in '10', '11', 'cloud', 'hybrid', 'wipe') { $script:m.filter = $f; (@(Get-MenuSequences $s | ForEach-Object { $_.id }) -join '+') }) -join ','
    $script:m.filter = '10'; $script:m.sel = 0
    [void](Invoke-MenuKey 'Down' $false); [void](Invoke-MenuKey 'Return' $false)
    $picked = $script:m.view -eq 'details' -and $script:m.chosen.id -eq 'n10' -and -not $script:m.sure
    if ($walk -ne 'e11,h11,h10,n10,w,w') { throw "Down walked $walk" }
    if ($filtered -ne 'h10+n10,e11+h11,e11,h11+h10+n10,w') { throw "Filters gave $filtered" }
    $up -eq 'n10' -and $kinds -eq 'w11/entra,w11/domain,w10/domain,w10/domain,wipe/wipe' -and
        $tags -eq 'Cloud only (Entra),Domain joined (Hybrid),Erases every drive, no Windows' -and $picked
}
Check 'Menu keys for a long list (laptop (36a), Nick: "its hard to scroll"): PgDn and PgUp move by the cards that fit (by either of WPF''s names, Next and Prior), Home and End go to the ends; every move brings the chosen card into view and a filter starts the list at the top' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuGroup', 'Get-MenuOrdered', 'Get-MenuSequences', 'Invoke-MenuKey', 'Invoke-MenuText') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    function Show-MenuView($s) { }
    $seqs = @(1..12 | ForEach-Object { @{ id = "s$_"; name = ('Windows 11 seq {0:00}' -f $_); windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra' } })
    $script:state = @{ state = 'menu'; menu = @{ sequences = $seqs } }
    $script:m = @{ view = 'list'; filter = ''; sel = 0; error = ''; busy = $false; confirm = ''; sure = $false; scroll = 300.0; reveal = $false }
    $script:menuList = @{ page = 4 }
    $got = @()
    foreach ($k in 'PageDown', 'Next', 'Next', 'Prior', 'PageUp', 'End', 'Home', 'Up') {
        $script:m.reveal = $false
        $handled = Invoke-MenuKey $k $false
        $got += "$k=$($script:m.sel)$(if ($script:m.reveal) { '+' })$(if (-not $handled) { '!' })"
    }
    $script:m.scroll = 300.0; $script:m.sel = 7; Invoke-MenuText 'w'
    $filtered = $script:m.scroll -eq 0 -and $script:m.reveal -and $script:m.sel -eq 0
    $script:menuList = $null; $script:m.filter = ''; $script:m.sel = 0
    [void](Invoke-MenuKey 'Next' $false)
    $noList = $script:m.sel -eq 3
    if (($got -join ',') -ne 'PageDown=4+,Next=8+,Next=11+,Prior=7+,PageUp=3+,End=11+,Home=0+,Up=0+') { throw ($got -join ',') }
    $filtered -and $noList
}
Check 'Menu list on a real laptop (laptop (36a)): a scroll bar to drag or click in, the list dragged by the pointer (a drag never picks the card under it), the wheel anywhere on the screen, and the list keeping its place when it is drawn again; the chosen card comes into view only when a key or a click chose it' {
    # WPF for the scroll bar's look (this check must not lean on an earlier one having loaded it).
    Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
    $menuSrc = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1'))
    $src = [IO.File]::ReadAllText($viewer)
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    $fn = { param($name) $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text }
    $drag = & $fn 'Add-MenuListDrag'; $view = & $fn 'Show-MenuView'
    $vAst = [Management.Automation.Language.Parser]::ParseFile($viewer, [ref]$null, [ref]$null)
    $sel = $vAst.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Show-MenuSelected' }, $true).Extent.Text
    # The scroll bar's look parses (WPF reads it when the list is drawn), with a thumb and paging on both sides of it.
    . ([scriptblock]::Create((& $fn 'Get-MenuScrollBarStyle')))
    $P = @{ thumb = [Windows.Media.Brushes]::SteelBlue; track = [Windows.Media.Brushes]::Black }; $script:menuBarStyle = $null
    $style = Get-MenuScrollBarStyle
    $styleOk = $style -is [Windows.Style] -and $style.TargetType -eq [Windows.Controls.Primitives.ScrollBar]
    # Under the list: what is out of view, below first (that is where the list goes on).
    . ([scriptblock]::Create((& $fn 'Get-MenuMoreText')))
    $more = @(foreach ($c in @(0, 3), @(4, 0), @(2, 5), @(0, 0)) { $r = Get-MenuMoreText $c[0] $c[1]; "$($r.text)|$($r.dir)" }) -join ';'
    if ($more -ne '3 more below|down;4 more above|up;5 more below|down;|') { throw "more: $more" }
    $styleOk -and
        $view -match "VerticalScrollBarVisibility = 'Auto'" -and $view -match "PanningMode = 'VerticalOnly'" -and $view -match '\$sv\.Resources\.Add\(\[Windows\.Controls\.Primitives\.ScrollBar\], \(Get-MenuScrollBarStyle\)\)' -and
        $view -match 'keep = \[double\]\$m\.scroll; live = \$false' -and $view -match 'Add-MenuListDrag \$sv' -and $view -match '\$sv\.Add_ScrollChanged\(' -and
        $drag -match '\[Windows\.Controls\.Primitives\.ScrollBar\]\) \{ return \}' -and $drag -match '\[math\]::Abs\(\$dy\) -lt 8' -and $drag -match 'if \(\$d -and \$d\.moving\) \{ \$sender\.ReleaseMouseCapture\(\); \$e\.Handled = \$true \}' -and
        $sel -match '\$off = \$\(if \(\$l\.live\) \{ \[double\]\$l\.sv\.VerticalOffset \} else \{ \[double\]\$l\.keep \}\)' -and $sel -match 'if \(\$m\.reveal -and \$l\.row\)' -and $sel -match '\$m\.reveal = \$false' -and
        $src -match '\$window\.Add_PreviewMouseWheel\(\{ param\(\$s, \$e\) try \{ if \(\$ui\.MenuBox\.Visibility -eq ''Visible'' -and \(Move-MenuListScroll \(-\[double\]\$e\.Delta\)\)\) \{ \$e\.Handled = \$true \}' -and
        $menuSrc -match "elseif \(\`$tag -like 'more:\*'\)" -and $menuSrc -notmatch "VerticalScrollBarVisibility = 'Hidden'"
}
Check 'Menu Other group: an install whose Windows label is empty or unknown goes under Other (after Windows 10, before Not an install), keeps its join tag and never looks like a wipe; only the wipe flag makes the red card' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuGroup', 'Get-MenuOrdered', 'Get-MenuJoinKind', 'Get-MenuTagText') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    $seqs = @(@{ id = 'x'; name = 'No release'; windows = ''; finish = 'hybrid' }, @{ id = 'w'; name = 'Wipe and Retire'; windows = ''; wipe = $true },
        @{ id = 'y'; name = 'Future'; windows = 'Windows 12 24H2'; finish = 'entra' }, @{ id = 'h10'; name = 'W10'; windows = 'Windows 10 22H2'; finish = 'hybrid' },
        @{ id = 'e11'; name = 'W11'; windows = 'Newest Windows 11'; finish = 'entra' })
    $units = @(Get-MenuOrdered $seqs | ForEach-Object { "$($_.id)/$(Get-MenuGroup $_)/$(Get-MenuJoinKind $_)/$(Get-MenuTagText $_)" }) -join ','
    if ($units -ne 'e11/w11/entra/Cloud only (Entra),h10/w10/domain/Domain joined (Hybrid),x/other/domain/Domain joined (Hybrid),y/other/entra/Cloud only (Entra),w/wipe/wipe/Erases every drive, no Windows') { throw $units }
    # Drawn: an Other heading styled like Windows 11 with its count, plain cards with their join tags, the red card only for the wipe.
    $state = @{ state = 'menu'; network = 'Ethernet'; power = 'On AC power'; version = 'test'; device = @{ serial = 'PF4XK2M1'; model = 'Dell Pro Precision 7 16' }
        claim = @{ code = 'K7Q-4MP'; url = 'https://example.service-now.com/x?code=K7Q4MP' }; drives = @(); windowsDrive = 0; log = @('09:41:21  Menu ready')
        menu = @{ startedBy = 'Nick Butcher'; naming = @{ site = 'NYC'; siteFrom = 'subnet'; suffix = '-LPF4XK2M1'; sites = @(@{ code = 'NYC' }) }; bench = @{ sequenceId = 'x' }
            sequences = $seqs; userFiles = @{ offered = $false } } }
    $file = Join-Path $work 'menuother.json'
    $state | ConvertTo-Json -Depth 8 | Set-Content $file -Encoding UTF8
    $png = Join-Path $work 'menuother-1366x768.png'
    Render $png 1366 768 $null $file
    $f = Get-Content "$png.json" -Raw | ConvertFrom-Json
    $got = @($f.menu) -join ';'
    $want = 'kv|Windows|Not given;kv|Joins|Domain joined (Hybrid)|domain;count|5 task sequences;group|w11|1 sequence;card|e11|entra;group|w10|only for devices that must stay on Windows 10;card|h10|domain;' +
        'group|other|2 sequences;card|x|domain|on;card|y|entra;group|apart;card|w|wipe'
    if ($got -ne $want) { throw $got }
    $f.fits
}
Check 'Batch device (laptop (81c)): an assigned job of a technician''s batch says "Batch for a technician", "Device N of M" and whose batch it is on the assigned screen, which fits at every size; other assigned jobs keep their words' {
    foreach ($size in $sizes) {
        $f = Read-Fit (Join-Path $work "assignedbatch-$($size[0])x$($size[1]).png")
        if (-not $f.fits) { throw "assignedbatch does not fit at $($size[0])x$($size[1]) ($($f.overflow))" }
    }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $fn = [regex]::Match($src, '(?s)function Start-Countdown\b.*?\n}').Value
    $fn -match [regex]::Escape("`$subtitle = 'Batch for a technician'; `$title = `"Device `$([int]`$batch.index) of `$([int]`$batch.total)`"") -and
        $fn -match [regex]::Escape("in batch `$(`$batch.number) under `$who's name.") -and $fn -match [regex]::Escape("`$subtitle = 'Assigned, starting soon'; `$title = `"Assigned by `$(`$a.assignedBy)`"") -and
        $fn -match [regex]::Escape('state = ''assigned''; subtitle = $subtitle; title = $title') -and $src -match [regex]::Escape('; batch $($hello.assignment.batch.number), device $($hello.assignment.batch.index) of $($hello.assignment.batch.total)') -and
        # The scheduled job of a batch started from the menu (menuStart's assignment.batch): its line too.
        [regex]::Match($src, '(?s)function Use-NimbusClaimedJob\b.*?\n}').Value -match '(?s)\$batch = \$Claimed\.assignment\.batch.*Add-NimbusSplashLine \$\(if \(\[string\]\$batch\.text\)'
}
Check 'Default task sequence (laptop (78a)): the menu lights ServiceNow''s default (defaultSequenceId, or the row marked default); a sequence recommended for the model and the bench''s last sequence still come first' {
    $seqs = @(@{ id = 'x'; name = 'No release'; windows = ''; finish = 'hybrid' }, @{ id = 'h10'; name = 'W10'; windows = 'Windows 10 22H2'; finish = 'hybrid' },
        @{ id = 'e11'; name = 'W11'; windows = 'Newest Windows 11'; finish = 'entra' }, @{ id = 'h11'; name = 'W11 Hybrid'; windows = 'Newest Windows 11'; finish = 'hybrid'; default = $true })
    $lit = @{}
    foreach ($case in @(@{ n = 'byid'; menu = @{ defaultSequenceId = 'h10' }; seqs = @($seqs | ForEach-Object { $c = $_.Clone(); $c.Remove('default'); $c }) },
            @{ n = 'byflag'; menu = @{}; seqs = $seqs },
            @{ n = 'recommended'; menu = @{ defaultSequenceId = 'h11' }; seqs = @($seqs | ForEach-Object { $c = $_.Clone(); if ($c.id -eq 'e11') { $c.recommended = $true }; $c }) },
            @{ n = 'bench'; menu = @{ defaultSequenceId = 'h11'; bench = @{ sequenceId = 'x' } }; seqs = $seqs },
            @{ n = 'none'; menu = @{}; seqs = @($seqs | ForEach-Object { $c = $_.Clone(); $c.Remove('default'); $c }) })) {
        $menu = @{ startedBy = 'Nick Butcher'; naming = @{ site = 'NYC'; siteFrom = 'subnet'; suffix = '-LPF4XK2M1'; sites = @(@{ code = 'NYC' }) }; sequences = $case.seqs; userFiles = @{ offered = $false } }
        foreach ($k in $case.menu.Keys) { $menu[$k] = $case.menu[$k] }
        $state = @{ state = 'menu'; network = 'Ethernet'; power = 'On AC power'; version = 'test'; device = @{ serial = 'PF4XK2M1'; model = 'Dell Pro Precision 7 16' }
            claim = @{ code = 'K7Q-4MP'; url = 'https://example.service-now.com/x?code=K7Q4MP' }; drives = @(); windowsDrive = 0; log = @('09:41:21  Menu ready'); menu = $menu }
        $file = Join-Path $work "menudefault-$($case.n).json"
        $state | ConvertTo-Json -Depth 8 | Set-Content $file -Encoding UTF8
        $png = Join-Path $work "menudefault-$($case.n)-1366x768.png"
        Render $png 1366 768 $null $file
        $f = Get-Content "$png.json" -Raw | ConvertFrom-Json
        $lit[$case.n] = @(@($f.menu) | Where-Object { $_ -match '^card\|[^|]+\|[^|]+\|on$' } | ForEach-Object { ($_ -split '\|')[1] }) -join ','
    }
    $want = 'byid=h10;byflag=h11;recommended=e11;bench=x;none=e11'
    $got = (@('byid', 'byflag', 'recommended', 'bench', 'none') | ForEach-Object { "$_=$($lit[$_])" }) -join ';'
    if ($got -ne $want) { throw $got }
    $true
}
Check 'Are you sure? (menu sequence confirm): Start on a sequence with ServiceNow''s confirm shows the card and sends nothing; Esc goes back; Tab or typing put it away; only a second Enter or Start click starts, with confirmed; no confirm starts at once; the bootstrap passes confirmed on' {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\splash\NimbusMenu.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Get-MenuSites', 'Get-MenuSite', 'Test-MenuSiteOk', 'Invoke-MenuText', 'Invoke-MenuKey', 'Invoke-MenuStart', 'Invoke-MenuClick', 'Get-MenuSerialTail', 'Get-MenuCodeMax') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    function Show-MenuView($s) { }
    $script:sent = $null
    function Send-MenuInput([hashtable] $Action) { $script:sent = $Action }
    Add-Type -AssemblyName PresentationFramework
    $ui = @{ MenuBox = $null }
    $naming = @{ sites = @(@{ code = 'NYC' }); site = 'NYC'; suffix = '-LPF4XK2M1' }
    $script:state = @{ state = 'menu'; device = @{ serial = 'PF4XK2M1' }; menu = @{ naming = $naming; userFiles = @{ offered = $false } } }
    $script:m = @{ view = 'details'; focus = 0; typed = ''; vmName = ''; siteIx = 0; chosen = @{ id = 'h10'; confirm = 'No Dell Pro Precision 7 16 has had Windows 10 before.' }
        busy = $false; error = ''; confirm = ''; keep = $false; shownAt = 'x'; sure = $false }
    [void](Invoke-MenuKey 'Return' $false)
    $asks = $script:m.sure -and $null -eq $script:sent
    [void](Invoke-MenuKey 'Escape' $false)
    $back = -not $script:m.sure -and $script:m.view -eq 'details' -and $null -eq $script:sent
    [void](Invoke-MenuKey 'Return' $false); [void](Invoke-MenuKey 'Tab' $false)
    $tab = -not $script:m.sure -and $null -eq $script:sent
    [void](Invoke-MenuKey 'Return' $false); Invoke-MenuText 'x'
    $typed = -not $script:m.sure -and $null -eq $script:sent
    [void](Invoke-MenuKey 'Return' $false); [void](Invoke-MenuKey 'Return' $false)
    $second = $script:sent.confirmed -eq $true -and $script:sent.sequenceId -eq 'h10' -and -not $script:m.sure
    $script:sent = $null
    Invoke-MenuClick (New-Object Windows.Controls.Border -Property @{ Tag = 'start' })
    $click1 = $script:m.sure -and $null -eq $script:sent
    Invoke-MenuClick (New-Object Windows.Controls.Border -Property @{ Tag = 'start' })
    $click2 = $script:sent.confirmed -eq $true
    # No confirm (what ServiceNow sends today): Start goes at once and says nothing about a confirm.
    $script:sent = $null; $script:m.chosen = @{ id = 'e11' }
    [void](Invoke-MenuKey 'Return' $false)
    $plain = $script:sent.sequenceId -eq 'e11' -and -not $script:sent.Contains('confirmed') -and -not $script:m.sure
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $asks -and $back -and $tab -and $typed -and $second -and $click1 -and $click2 -and $plain -and $boot -match 'if \(\$In\.confirmed\) \{ \$body\.confirmed = \$true \}'
}
# Scan to unlock (contract draft 7): the bootstrap's own functions against stubbed ServiceNow answers. $Polls answer GET
# boot/claim/{code} in turn (a scriptblock may also press a key on the splash: it writes the input file); $Starts answer POST
# boot/menu/{code}/start and $Pins POST boot/pin/{code} in turn (a hashtable with Status throws that HTTP error). Each poll first
# notes what the splash shows, so seen[k] is the screen after poll k.
function Invoke-ScanBoot([scriptblock] $Run, [object[]] $Polls, [object[]] $Starts = @(), [object[]] $Pins = @()) {
    $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    foreach ($name in 'Wait-ForMenu', 'Wait-ForClaim', 'Invoke-NimbusMenuAction', 'Get-NimbusScanPatch', 'Request-Job') {
        $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true)
        if ($fn) { . ([scriptblock]::Create($fn.Extent.Text)) }
    }
    $script:sb = @{ polls = $Polls; starts = $Starts; pins = $Pins; nPoll = 0; nStart = 0; nPin = 0; writes = 0; clock = [datetime]'2026-11-12T09:41:00'
        seen = New-Object System.Collections.Generic.List[object]; calls = New-Object System.Collections.Generic.List[string]; bodies = New-Object System.Collections.Generic.List[object]; lines = New-Object System.Collections.Generic.List[string]; hello = $null }
    $global:Nimbus = @{ ApiIndex = 0; SplashFile = (Join-Path $work "scan-$([guid]::NewGuid().ToString('N')).json")
        Splash = @{ state = 'boot'; device = @{ name = ''; serial = 'PF4XK2M1'; model = 'Dell Pro Precision 7 16'; windows = ''; sequence = ''; job = '' } } }
    function Get-Date { $script:sb.clock }
    function Start-Sleep([int] $Seconds, [int] $Milliseconds) { $script:sb.clock = $script:sb.clock.AddSeconds($Seconds).AddMilliseconds($Milliseconds) }
    function Set-NimbusSplash([hashtable] $Patch) { foreach ($k in $Patch.Keys) { $global:Nimbus.Splash[$k] = $Patch[$k] }; $script:sb.writes++ }
    function Confirm-NimbusSplash { }
    function Write-NimbusLog([string] $Message, [string] $Level) { }
    function Write-NimbusSerial([string] $Text) { }
    function Add-NimbusSplashLine([string] $Text) { $script:sb.lines.Add($Text) }
    function Show-Screen { }
    function Get-NimbusDrives { @{ Drives = @(); Windows = 0 } }
    function Add-NimbusVariables($Source) { }
    function Update-NimbusBootstrap($Hello) { }
    function Start-Countdown($Job) { $true }
    function Get-ScanAnswer($List, [int] $I) {
        $a = $List[$I]
        if ($a -is [scriptblock]) { $a = & $a }
        if ($a -is [hashtable] -and $a.Status) { $e = [Exception]::new("API $($a.Status)"); foreach ($k in $a.Keys) { $e.Data[$k] = $a[$k] }; throw $e }
        return $a
    }
    function Invoke-NimbusApi([string] $Method, [string] $Path, $Body, [string] $Token, [switch] $Quick) {
        $sb = $script:sb; $sb.calls.Add("$Method $Path")
        $sp = $global:Nimbus.Splash
        if ($Path -like 'boot/claim/*') {
            $sb.seen.Add(@{ state = [string]$sp.state; who = [string]$sp.signedIn.name; kind = [string]$sp.signedIn.kind; error = [string]$sp.error; errorView = [string]$sp.errorView
                startedBy = [string]$sp.menu.startedBy; code = [string]$sp.claim.code; writes = $sb.writes })
            if ($sb.seen.Count -gt 40) { throw 'The bootstrap never stopped polling' }
            if ($sb.nPoll -ge @($sb.polls).Count) { $e = [Exception]::new('API 410'); $e.Data['Status'] = 410; throw $e }
            $sb.nPoll++; return (Get-ScanAnswer $sb.polls ($sb.nPoll - 1))
        }
        if ($Path -like 'boot/menu/*/start') { $sb.bodies.Add($Body); $sb.nStart++; return (Get-ScanAnswer $sb.starts ($sb.nStart - 1)) }
        if ($Path -like 'boot/pin/*') { $sb.nPin++; return (Get-ScanAnswer $sb.pins ($sb.nPin - 1)) }
        if ($Path -eq 'boot/hello') { $sb.hello = $Body; return [pscustomobject]@{ status = 'assigned'; jobId = 'J9'; jobToken = 'jt'; assignment = [pscustomobject]@{ sequence = 'Windows 11 25H2'; deviceName = 'NYC-DPF4XK2M1'; assignedBy = 'Pat Tech' } } }
        throw "Unexpected call $Method $Path"
    }
    $result = & $Run
    # ToArray: in Windows PowerShell 5.1, @() of a List[object] inside a hashtable literal throws "Argument types do not match".
    $sb = $script:sb
    return @{ result = $result; seen = $sb.seen.ToArray(); calls = $sb.calls.ToArray(); bodies = $sb.bodies.ToArray(); lines = $sb.lines.ToArray(); hello = $sb.hello; splash = $global:Nimbus.Splash }
}
$scanMenu = { param([string] $Who) [pscustomobject]@{ startedBy = $Who; bench = $null; waitingJob = $false
    naming = [pscustomobject]@{ site = 'NYC'; siteTypable = $true; sitePattern = '^[A-Z0-9]{2,5}$'; suffix = '-DPF4XK2M1'; sites = @([pscustomobject]@{ code = 'NYC'; name = 'Headquarters' }) }
    sequences = @([pscustomobject]@{ id = 'e11'; name = 'Windows 11 25H2'; windows = 'Windows 11 25H2'; join = 'entra' }); userFiles = [pscustomobject]@{ offered = $false } } }
$scanAnswer = { param([string] $Who) [pscustomobject]@{ status = 'menu'; expiresAt = '2026-11-12T15:56:00Z'; menu = (& $scanMenu $Who); techCode = [pscustomobject]@{ name = $Who; kind = 'scan' } } }
$scanPress = { param([int] $N, [hashtable] $What) { $What.n = $N; [IO.File]::WriteAllText("$($global:Nimbus.SplashFile).input", ($What | ConvertTo-Json -Compress)) }.GetNewClosure() }
$scanGone = 'The phone scan no longer works here. Scan the code again, or enter a tech code.'
$scanCodeHello = [pscustomobject]@{ status = 'code'; claimCode = 'K7Q-4MP'; claimToken = 'ct'; claimUrl = 'https://example.service-now.com/x?code=K7Q4MP'; pollSeconds = 2
    techCode = [pscustomobject]@{ length = 6; minutes = 5 }; network = [pscustomobject]@{ label = 'Office network (NYC), tech code required' } }
$script:scan1 = $null
Check 'Scan to unlock (draft 7): on the code screen, a claim poll answering menu switches to that tech''s menu with "Unlocked by <name> with a phone scan."; the same answer again changes nothing; a menu with another name updates the line' {
    # A closure keeps only its own scope's variables, so what it returns is made first.
    $pressStart = { param([int] $N) $press = & $scanPress $N @{ action = 'start'; sequenceId = 'e11'; site = 'NYC'; keepUserData = $false }; $pat = & $scanAnswer 'Pat Tech'; { & $press; $pat }.GetNewClosure() }
    $script:scan1 = Invoke-ScanBoot -Run { Wait-ForMenu $scanCodeHello } -Polls @(
        [pscustomobject]@{ status = 'waiting' }, (& $scanAnswer 'Nick Butcher'), (& $scanAnswer 'Nick Butcher'), (& $scanAnswer 'Pat Tech'),
        (& $pressStart 1), [pscustomobject]@{ status = 'waiting' }, (& $scanAnswer 'Pat Tech'), (& $pressStart 2)) `
        -Starts @(@{ Status = 403; Code = 'pin_required'; Message = $scanGone }, [pscustomobject]@{ jobId = 'J1'; jobToken = 'jt1'; assignment = [pscustomobject]@{ claimedBy = 'Pat Tech'; sequence = 'Windows 11 25H2'; deviceName = 'NYC-DPF4XK2M1' } })
    $v = $script:scan1.seen
    $first = $v[1].state -eq 'code' -and $v[2].state -eq 'menu' -and $v[2].who -eq 'Nick Butcher' -and $v[2].kind -eq 'scan' -and $v[2].startedBy -eq 'Nick Butcher' -and $v[2].code -eq 'K7Q-4MP'
    $same = $v[3].who -eq 'Nick Butcher' -and $v[3].writes -eq $v[2].writes
    $other = $v[4].state -eq 'menu' -and $v[4].who -eq 'Pat Tech' -and $v[4].kind -eq 'scan' -and $v[4].startedBy -eq 'Pat Tech' -and $v[4].writes -gt $v[3].writes
    $said = @($script:scan1.lines) -contains 'Unlocked by Nick Butcher with a phone scan' -and @($script:scan1.lines) -contains 'Unlocked by Pat Tech with a phone scan'
    $menu = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1'))
    if (-not ($first -and $same -and $other -and $said)) { throw "first $first, same $same, other $other, splash log $($said): $(($v | ForEach-Object { "$($_.state)/$($_.who)/$($_.writes)" }) -join ', ')" }
    $menu -match 'Unlocked by \$\(\$s\.signedIn\.name\)'
}
Check 'Scan to unlock: Start sends the usual POST boot/menu/{code}/start; a 403 pin_required goes back to the code screen with ServiceNow''s words; a new scan opens the menu again, and Start then starts the job' {
    $r = $script:scan1
    if (-not $r) { throw 'The scan run did not happen' }
    $v = $r.seen
    $starts = @($r.calls | Where-Object { $_ -like 'POST boot/menu/*' })
    $back = $v[5].state -eq 'code' -and $v[5].error -eq $scanGone -and $v[5].errorView -eq 'code'
    $again = $v[7].state -eq 'menu' -and $v[7].who -eq 'Pat Tech' -and $v[7].error -eq ''
    $started = $r.result.jobId -eq 'J1' -and $starts.Count -eq 2 -and ($starts -join '|') -eq 'POST boot/menu/K7Q4MP/start|POST boot/menu/K7Q4MP/start' -and $r.bodies[1].sequenceId -eq 'e11' -and $r.bodies[1].site -eq 'NYC'
    if (-not ($back -and $again -and $started)) { throw "back $back ($($v[5].state): $($v[5].error)), again $again, started $started ($($r.result.jobId), $($starts -join '|'))" }
    $true
}
Check 'Scan to unlock: on the claim screen a menu answer switches to the menu with the scan line (the claim code stays beside it), and claimed still starts the job; a wrong tech code typed after a scan stays on the code screen' {
    $c = Invoke-ScanBoot -Run { Wait-ForClaim ([pscustomobject]@{ status = 'claim'; claimCode = 'K7Q-4MZ'; claimToken = 'ct'; claimUrl = 'https://example.service-now.com/x?code=K7Q4MZ'; pollSeconds = 2; expiresInSeconds = 900 }) } -Polls @(
        [pscustomobject]@{ status = 'waiting' }, (& $scanAnswer 'Nick Butcher'), (& $scanAnswer 'Nick Butcher'), [pscustomobject]@{ status = 'claimed'; jobId = 'J2'; jobToken = 'jt2' })
    $v = $c.seen
    $claim = $v[1].state -eq 'claim' -and $v[2].state -eq 'menu' -and $v[2].who -eq 'Nick Butcher' -and $v[2].kind -eq 'scan' -and $v[2].startedBy -eq 'Nick Butcher' -and $v[2].code -eq 'K7Q-4MZ' -and $c.result.jobId -eq 'J2'
    # Esc (Not you?) on a scan menu and a mistyped code: ServiceNow still answers menu for the scan, and the code screen keeps its error.
    $typo = & $scanPress 1 @{ action = 'code'; techCode = '000000' }; $nick = & $scanAnswer 'Nick Butcher'
    $w = Invoke-ScanBoot -Run { Wait-ForMenu $scanCodeHello } -Polls @((& $scanAnswer 'Nick Butcher'), { & $typo; $nick }.GetNewClosure(), (& $scanAnswer 'Nick Butcher'), (& $scanAnswer 'Nick Butcher')) `
        -Pins @(@{ Status = 401; Code = 'bad_code'; Error = @{ triesLeft = 2 } })
    $kept = $w.seen[2].state -eq 'code' -and $w.seen[2].error -like 'That code did not work*' -and $w.seen[3].state -eq 'code' -and $w.seen[3].error -like 'That code did not work*'
    if (-not ($claim -and $kept)) { throw "claim $claim ($(($v | ForEach-Object { "$($_.state)/$($_.who)" }) -join ', '), $($c.result.jobId)), typo kept $kept ($(($w.seen | ForEach-Object { "$($_.state)/$($_.error)" }) -join ', '))" }
    $true
}
Check 'Scan to unlock: the hello says ui 3 (the boot image understands the claim poll''s status menu)' {
    $h = Invoke-ScanBoot -Run { Request-Job ([ordered]@{ serial = 'PF4XK2M1'; model = 'Dell Pro Precision 7 16' }) } -Polls @()
    if ($h.hello.ui -ne 3) { throw "ui $($h.hello.ui)" }
    $h.hello.mode -eq 'walkup' -and $h.hello.serial -eq 'PF4XK2M1'
}
Check 'Menu input and connect answer files: the first send makes the file, a second swaps in over it first time, with no viewer error and no .tmp left ([IO.File]::Replace with a $null backup path always threw in PowerShell 5.1, so a second menu input was lost)' {
    foreach ($src in @(@('boot\splash\NimbusMenu.ps1', 'Send-MenuInput'), @('boot\splash\NimbusConnect.ps1', 'Send-ConnectResult'))) {
        $ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo $src[0]), [ref]$null, [ref]$null)
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $src[1] }, $true).Extent.Text))
    }
    $script:viewerErrors = New-Object System.Collections.Generic.List[string]
    function Write-ViewerError($ErrorRecord) { $script:viewerErrors.Add([string]$ErrorRecord) }
    $dir = Join-Path $work 'swap'; New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $StateFile = Join-Path $dir 'splash.json'
    $script:m = @{ n = 0; busy = $false; error = '' }
    $script:cx = @{ n = 0 }
    Send-MenuInput @{ action = 'code'; code = '111111' }
    Send-MenuInput @{ action = 'start'; id = 'seq1' }
    $connectError = ''
    try { Send-ConnectResult 'first@contoso.com'; Send-ConnectResult 'second@contoso.com' } catch { $connectError = $_.Exception.Message }
    if ($script:viewerErrors.Count -or $connectError) { throw "Menu: $($script:viewerErrors -join ' / '); connect: $connectError" }
    $menu = [IO.File]::ReadAllText("$StateFile.input") | ConvertFrom-Json
    $answer = [IO.File]::ReadAllText("$StateFile.connect") | ConvertFrom-Json
    $menu.action -eq 'start' -and $menu.id -eq 'seq1' -and $menu.n -eq $script:m.n -and $answer.user -eq 'second@contoso.com' -and $answer.n -eq $script:cx.n -and
        -not (Test-Path "$StateFile.input.tmp") -and -not (Test-Path "$StateFile.connect.tmp")
}
Check 'QR: 48 matrices identical to npm qrcode (v1-v10, all masks)' {
    $ref = Join-Path $repo 'lab\tools\qr-reference.js'
    $cases = @(@('NIMBUS', 1), @('https://10.0.2.2:8787/lab/claim?code=K7Q4MP', 4),
        @('https://example.service-now.com/nav_to.do?uri=x_intune_imaging_claim.do?code=K7Q4MP', 6),
        @(('https://example.service-now.com/' + ('a' * 120)), 8), @(('https://example.service-now.com/job/' + ('b' * 140)), 9), @(('x' * 200), 10))
    foreach ($c in $cases) { foreach ($mask in 0..7) {
        $mine = (New-NimbusQrMatrix -Text $c[0] -Version $c[1] -Mask $mask).Rows -join "`n"
        $theirs = ((& node $ref $ToolsDir $c[0] $c[1] $mask 2>$null) -split "`n") -join "`n"
        if (-not $theirs -or $mine -ne $theirs) { throw "v$($c[1]) mask $mask differs" }
    } }
    $true
}
Check 'QR: a version too small for the text is refused, never truncated' {
    try { New-NimbusQrMatrix -Text ('y' * 100) -Version 3 | Out-Null; $false } catch { $_.Exception.Message -like '*do not fit*' }
}
#endregion

#region Every state renders, nothing is cut off; QR codes decode at each size
# Every screen at 4:3, 16:9 (1366 x 768, 1920 x 1080), 3:2 and 16:10 (Nick, 2026-11-12: a band down the right of a 1920 x 1080 screen,
# the menu cut off at the bottom of a 16:10 Dell Pro Precision 7 16). Each render writes <png>.json: how far the middle of the screen
# runs past its room in the frame as drawn (overflow above 0 is cut off). Rendered six at a time.
function Start-Renders($Jobs, [int] $Parallel = 6) {
    $queue = [System.Collections.Queue]::new(@($Jobs)); $running = @()
    while ($queue.Count -or $running.Count) {
        while ($queue.Count -and $running.Count -lt $Parallel) {
            $j = $queue.Dequeue()
            $a = @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', "`"$viewer`"", '-RenderTo', "`"$($j.png)`"", '-Width', $j.w, '-Height', $j.h, '-Sample', $j.s)
            if ($j.noFit) { $a += '-NoFit' }
            $running += Start-Process $ps51 -ArgumentList $a -PassThru -WindowStyle Hidden
        }
        Start-Sleep -Milliseconds 300
        $running = @($running | Where-Object { -not $_.HasExited })
    }
}
function Read-Fit([string] $Png) { Get-Content "$Png.json" -Raw | ConvertFrom-Json }
$sizes = @(@(1024, 768), @(1366, 768), @(1440, 960), @(1920, 1080), @(2560, 1600))
$screens = 'claim', 'assigned', 'assignedbatch', 'progress', 'attention', 'connect', 'connected', 'connecterror', 'dashboard', 'dashboardfind', 'dashboarderror', 'ready',
    'menu', 'menu4', 'menulong', 'details', 'notcharging', 'cancelask', 'cancelling', 'menugroups', 'menufilter', 'menuconfirm', 'menuscan', 'menumany', 'menuexisting', 'menuexisting2', 'menuexistingsched', 'menuexistingesc', 'undo', 'undonobar', 'menuwentback', 'code', 'codewait', 'sched', 'schedbatch', 'schedno'
$jobs = @(foreach ($size in $sizes) { foreach ($s in $screens) { @{ s = $s; w = $size[0]; h = $size[1]; png = (Join-Path $work "$s-$($size[0])x$($size[1]).png") } } })
# The long menu on the smallest real laptop screens (laptop (36a)): 1366 x 768 and 1280 x 720 at 100% and at 125% (1093 x 614, 1024 x 576
# in WPF's units), and what a tech does there.
$small = @(@(1366, 768), @(1280, 720), @(1093, 614), @(1024, 576))
$jobs += @(foreach ($size in $small) { foreach ($s in 'menumany', 'menumanyredraw', 'menumanypgup', 'menumanyend', 'menumanymore') { @{ s = $s; w = $size[0]; h = $size[1]; png = (Join-Path $work "small-$s-$($size[0])x$($size[1]).png") } } })
# Without the fit, the frames that need it: the check below must see them cut off (the detector works).
$jobs += @(foreach ($s in 'menu4', 'connect') { @{ s = $s; w = 1920; h = 1080; noFit = $true; png = (Join-Path $work "nofit-$s-1920x1080.png") } })
Start-Renders $jobs
foreach ($size in $sizes) {
    foreach ($s in $screens) {
        $png = Join-Path $work "$s-$($size[0])x$($size[1]).png"
        Check "Render $s at $($size[0])x$($size[1]), nothing cut off" {
            if (-not (Test-Path $png)) { throw "No render: $png" }
            $f = Read-Fit $png
            if (-not $f.fits) { throw "cut off by $($f.overflow) px (scale $($f.scale))" }
            (Get-Item $png).Length -gt 50KB
        }
    }
    Check "Claim QR decodes at $($size[0])x$($size[1])" { (Read-Qr (Join-Path $work "claim-$($size[0])x$($size[1]).png")) -like 'https://*code=K7Q4MZ' }
    Check "Attention QR decodes at $($size[0])x$($size[1])" { (Read-Qr (Join-Path $work "attention-$($size[0])x$($size[1]).png")) -like '*number=IMG0001042' }
}
Check 'Menu groups render as approved at 1366x768, 1920x1080 and 2560x1600: Windows 11 (2 sequences), Windows 10 (older), Not an install with the wipe, a join tag on every card, the device card''s Windows and Joins (in the join''s colour) following the lit card' {
    $want = 'kv|Windows|Windows 11 25H2;kv|Joins|Cloud only (Entra)|entra;count|4 task sequences;group|w11|2 sequences;card|e11|entra|on;card|h11|domain;' +
        'group|w10|only for devices that must stay on Windows 10;card|h10|domain;group|apart;card|w|wipe'
    $bad = @(foreach ($size in '1366x768', '1920x1080', '2560x1600') { $got = @((Read-Fit (Join-Path $work "menugroups-$size.png")).menu) -join ';'; if ($got -ne $want) { "$($size): $got" } })
    if ($bad.Count) { throw ($bad -join ' / ') }
    $true
}
Check 'Long menu on small laptop screens (laptop (36a)): 12 sequences at 1366x768 and 1280x720, at 100% and 125%: nothing cut off, the remembered card in view, "N more below" and the Windows 11 heading pinned; the wheel then a redraw keeps the place; PgUp moves three cards; End reaches the wipe ("N more above"); the cue pages down; the 4-sequence menu shows no cue' {
    $bad = @()
    foreach ($size in $small) {
        $t = "$($size[0])x$($size[1])"
        $f = @{}; foreach ($s in 'menumany', 'menumanyredraw', 'menumanypgup', 'menumanyend', 'menumanymore') { $f[$s] = Read-Fit (Join-Path $work "small-$s-$t.png") }
        $on = { param($x) [string](@($x.menu) | Where-Object { $_ -like 'card|*|on' } | Select-Object -First 1) }
        $c = $f.menumany.menuCues
        if (-not $f.menumany.fits -or (& $on $f.menumany) -ne 'card|h10b|domain|on' -or $c.below -lt 1 -or $c.more -notlike '* more below' -or $c.stick -ne 'w11' -or $c.above -lt 1 -or
            -not $c.shown.more -or -not $c.shown.stick -or -not $c.shown.bar) { $bad += "$t many: $(& $on $f.menumany) $($c | ConvertTo-Json -Compress)" }
        $r = $f.menumanyredraw.menuCues
        if ([math]::Abs(($c.scroll - 240) - $r.scroll) -gt 1 -or (& $on $f.menumanyredraw) -ne 'card|h10b|domain|on') { $bad += "$t redraw: $($c.scroll) -> $($r.scroll)" }
        if ((& $on $f.menumanypgup) -ne 'card|s11|entra|on') { $bad += "$t pgup: $(& $on $f.menumanypgup)" }
        $e = $f.menumanyend.menuCues
        if ((& $on $f.menumanyend) -ne 'card|w|wipe|on' -or $e.below -ne 0 -or $e.more -notlike '* more above') { $bad += "$t end: $(& $on $f.menumanyend) $($e | ConvertTo-Json -Compress)" }
        $mo = $f.menumanymore.menuCues
        if ($mo.scroll -lt 100 -or $mo.above -lt 1) { $bad += "$t more: $($mo | ConvertTo-Json -Compress)" }
        foreach ($s in $f.Keys) { if (-not $f[$s].fits) { $bad += "$t $s cut off by $($f[$s].overflow)" } }
    }
    $g = (Read-Fit (Join-Path $work 'menugroups-1920x1080.png')).menuCues
    if ($g.more -or $g.stick -or $g.above -or $g.below -or $g.shown.more -or $g.shown.stick -or $g.shown.bar) { $bad += "menugroups shows cues: $($g | ConvertTo-Json -Compress)" }
    if ($bad.Count) { throw ($bad -join ' / ') }
    $true
}
Check 'Menu filter that empties Windows 10 ("11"): the Windows 10 heading and Not an install go with their cards; 2 of 4 left, Windows 11 lit' {
    $got = @((Read-Fit (Join-Path $work 'menufilter-1920x1080.png')).menu) -join ';'
    if ($got -ne 'kv|Windows|Windows 11 25H2;kv|Joins|Cloud only (Entra)|entra;count|2 of 4;group|w11|2 sequences;card|e11|entra|on;card|h11|domain') { throw $got }
    $true
}
Check 'Are you sure? renders: the amber card with ServiceNow''s words on Check and start, the device card on Windows 10 22H2, Domain joined' {
    $got = @((Read-Fit (Join-Path $work 'menuconfirm-1920x1080.png')).menu) -join ';'
    $want = 'kv|Windows|Windows 10 22H2;kv|Joins|Domain joined (Hybrid)|domain;confirm|No Dell Pro Precision 7 16 has been imaged with Windows 10 before. Every other one at this site got Windows 11 25H2.'
    if ($got -ne $want) { throw $got }
    $true
}
Check 'Start over renders (HANDOFF (58g)): the amber "This device already has a job" card with the job, who started it and where it got to, the button says Start Over, it fits at every size; Esc puts it away and the button is Erase and Install again' {
    foreach ($size in $sizes) {
        $f = Read-Fit (Join-Path $work "menuexisting-$($size[0])x$($size[1]).png")
        if (-not $f.fits) { throw "menuexisting does not fit at $($size[0])x$($size[1]) ($($f.overflow))" }
        if (@($f.menu) -notcontains 'existing|IMG0001380') { throw "no start-over card at $($size[0])x$($size[1]): $(@($f.menu) -join ';')" }
        $e = Read-Fit (Join-Path $work "menuexistingesc-$($size[0])x$($size[1]).png")
        if (@($e.menu) -match '^existing\|') { throw "Esc left the card at $($size[0])x$($size[1])" }
        # Laptop (68b): Start Over ends every open job of the serial, so the card names them all; laptop (71b): a scheduled job keeps its details.
        $one = @($f.menu) -match '^existingText\|'
        if (-not ($one.Count -eq 1 -and $one[0] -eq 'existingText|IMG0001380, started 2 minutes ago by Pat Example, now at Erase the drives and partition. Start over with what you picked here? IMG0001380 is cancelled and says why.')) {
            throw "one job's words at $($size[0])x$($size[1]): $($one -join ';')" }
        $two = Read-Fit (Join-Path $work "menuexisting2-$($size[0])x$($size[1]).png")
        if (-not $two.fits) { throw "menuexisting2 does not fit at $($size[0])x$($size[1]) ($($two.overflow))" }
        $tw = @($two.menu) -match '^existingText\|'
        if (-not ($tw.Count -eq 1 -and $tw[0] -eq 'existingText|IMG0001380 with Windows 11 25H2 (Hybrid), started 2 minutes ago by Pat Example, now at Erase the drives and partition. Start over with what you picked here? IMG0001380 and IMG0001379 are both cancelled and say why.')) {
            throw "two jobs' words at $($size[0])x$($size[1]): $($tw -join ';')" }
        $sc = Read-Fit (Join-Path $work "menuexistingsched-$($size[0])x$($size[1]).png")
        if (-not $sc.fits) { throw "menuexistingsched does not fit at $($size[0])x$($size[1]) ($($sc.overflow))" }
        $sw = @($sc.menu) -match '^existingText\|'
        if (-not ($sw.Count -eq 1 -and $sw[0] -eq 'existingText|IMG0001437 with Windows 11 25H2 (Hybrid) was scheduled for this device by Jordan Lee, 16 hours ago. Start over with what you picked here instead? IMG0001437 is cancelled and says why. Its site, owner, ticket and software carry over.')) {
            throw "scheduled job's words at $($size[0])x$($size[1]): $($sw -join ';')" }
    }
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1'))
    $src -match "\`$btnText = if \(\`$m\.busy\) \{ 'Starting\.\.\.' \} elseif \(\`$existing\) \{ 'Start Over' \}" -and
        $src -match 'if \(\$m\.existing\) \{ \$replace = \$true; \$m\.existing = \$null' -and $src -match '\$go\.replace = \$replace' -and
        $src -match "'This device already has a job' \}" -and $src -match 'New-MenuText \$title 16' -and $src -match "Press Enter to start over, Esc to go back\."
}
Check 'Scheduled for This Device renders (0.9.24, laptop (71c), the approved mockup): the code screen of a device a job waits for says so in an amber box before the code boxes; the menu shows the job first, lit, with its name, owner, ticket, software and the erase line and no lit row; the card a code cannot start says ServiceNow''s reason and the list is lit; every one fits at every size' {
    foreach ($size in $sizes) {
        $c = Read-Fit (Join-Path $work "codewait-$($size[0])x$($size[1]).png")
        if (@($c.menu) -notcontains 'waiting|code') { throw "no waiting box at $($size[0])x$($size[1]): $(@($c.menu) -join ';')" }
        $plain = Read-Fit (Join-Path $work "code-$($size[0])x$($size[1]).png")
        if (@($plain.menu) -contains 'waiting|code') { throw "a waiting box with no job waiting at $($size[0])x$($size[1])" }
        $g = @((Read-Fit (Join-Path $work "sched-$($size[0])x$($size[1]).png")).menu)
        foreach ($want in 'sched|IMG0001450|on|go|Standard Laptop, Domain Joined|Scheduled by Jordan Lee, 16 hours ago', 'sched-kv|Name|DAL-LPF4XK2M1', 'sched-kv|Owner|Sam Patel',
            'sched-kv|Ticket|RITM0012345', 'sched-kv|Software|The standard apps, plus Visio and Project', 'sched-erase|Starting it erases every internal drive. Windows goes on the 512 GB NVMe disk.',
            'kv|Joins|Domain joined (Hybrid)|domain') {
            if ($g -notcontains $want) { throw "sched at $($size[0])x$($size[1]) lacks '$want': $($g -join ';')" }
        }
        if (@($g | Where-Object { $_ -match '^card\|.*\|on$' }).Count) { throw "a list row is lit beside the scheduled card at $($size[0])x$($size[1])" }
        $n = @((Read-Fit (Join-Path $work "schedno-$($size[0])x$($size[1]).png")).menu)
        if ($n -notcontains 'sched|IMG0001450|off|no|Standard Laptop, Domain Joined|Scheduled by Jordan Lee, 16 hours ago' -or $n -notcontains 'sched-why|Your tech code covers NYC only, and this job is for DAL.') { throw "schedno at $($size[0])x$($size[1]): $($n -join ';')" }
        if (-not @($n | Where-Object { $_ -match '^card\|.*\|on$' }).Count -or @($n | Where-Object { $_ -like 'sched-erase|*' -or $_ -like 'sched-kv|*' }).Count) { throw "schedno lights no row, or shows the start parts, at $($size[0])x$($size[1])" }
        # A device of a technician's batch (0.9.25, laptop (81c) scheduledJob.batch): a Batch row; the card without a batch has none.
        $b = @((Read-Fit (Join-Path $work "schedbatch-$($size[0])x$($size[1]).png")).menu)
        if ($b -notcontains 'sched-kv|Batch|BAT0000005, device 2 of 3' -or $b -notcontains 'sched|IMG0001451|on|go|Standard Laptop, Domain Joined|Scheduled by Sam Ortiz, 25 minutes ago') { throw "schedbatch at $($size[0])x$($size[1]): $($b -join ';')" }
        if (@($g | Where-Object { $_ -like 'sched-kv|Batch|*' }).Count) { throw "a Batch row on a job not in a batch at $($size[0])x$($size[1])" }
    }
    # The code screen's last line no longer says "Nothing changes ..." over a waiting job (IMG0001435).
    $src = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1'))
    $src -match "elseif \(\`$m\.view -eq 'code' -and \`$s\.waitingJob\) \{ 'A job is waiting for this device\. Type your tech code to start it\.' \}"
}
Check 'Undo before the wipe renders (HANDOFF (58h)): the job screen before the erase shows the name, site and sequence with "Press B to go back" and fits at every size; a job screen without it shows none; the menu after B opens on the same sequence''s details with the "Went back" note' {
    foreach ($size in $sizes) {
        $f = Read-Fit (Join-Path $work "undo-$($size[0])x$($size[1]).png")
        if ($f.undo -ne 'Visible') { throw "no undo box at $($size[0])x$($size[1])" }
        if (-not $f.fits) { throw "undo does not fit at $($size[0])x$($size[1]) ($($f.overflow))" }
        # The mockup's bar runs out over the engine's seconds; with no seconds the box shows without a bar.
        if ([double]$f.undoBar -ne 18) { throw "undo bar not over 18 s at $($size[0])x$($size[1]) ($($f.undoBar))" }
        $nb = Read-Fit (Join-Path $work "undonobar-$($size[0])x$($size[1]).png")
        if ($nb.undo -ne 'Visible' -or [double]$nb.undoBar -ne 0 -or -not $nb.fits) { throw "undo without seconds at $($size[0])x$($size[1]): $($nb.undo) bar $($nb.undoBar)" }
        $pg = Read-Fit (Join-Path $work "progress-$($size[0])x$($size[1]).png")
        if ($pg.undo -ne 'Collapsed' -or [double]$pg.undoBar -ne 0) { throw "an undo box on the plain job screen at $($size[0])x$($size[1])" }
        $w = Read-Fit (Join-Path $work "menuwentback-$($size[0])x$($size[1]).png")
        if (@($w.menu) -notcontains 'wentback') { throw "no Went back note at $($size[0])x$($size[1]): $(@($w.menu) -join ';')" }
        if ((@($w.menu) -join ';') -notmatch 'Domain joined') { throw "not on the Hybrid sequence at $($size[0])x$($size[1]): $(@($w.menu) -join ';')" }
        if (-not $w.fits) { throw "menuwentback does not fit at $($size[0])x$($size[1])" }
    }
    $sp = [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\Show-NimbusSplash.ps1'))
    $sp -match "Set-Content -LiteralPath ""\`$StateFile\.cancel"" -Value '\{ ""undo"": true \}'" -and $sp -match "if \(Invoke-UndoKey \`$Key\) \{ return \`$true \}" -and
        $sp -match 'Wrong name, site or sequence\? Press B to go back and change it\.' -and
        $sp -match "Text = 'Going back to the menu\.\.\.'" -and $sp -notmatch 'Going back to the menu\. Nothing was erased' -and
        [IO.File]::ReadAllText((Join-Path $repo 'boot\splash\NimbusMenu.ps1')) -match "'Went back before anything was erased' '[^']+' 'ok'" -and
        $sp -match "okIcBg = B '#297BE3B5'"
}
Check 'Scan to unlock renders: "Unlocked by Nick Butcher with a phone scan." in place of the tech code card, above the same grouped menu, at 1024x768, 1920x1080 and 2560x1600; the tech code card keeps its words' {
    $want = 'kv|Windows|Windows 11 25H2;kv|Joins|Cloud only (Entra)|entra;signed|scan|Unlocked by Nick Butcher with a phone scan. Not you? Esc.;count|4 task sequences;group|w11|2 sequences;card|e11|entra|on;card|h11|domain;' +
        'group|w10|only for devices that must stay on Windows 10;card|h10|domain;group|apart;card|w|wipe'
    $bad = @(foreach ($size in '1024x768', '1920x1080', '2560x1600') { $got = @((Read-Fit (Join-Path $work "menuscan-$size.png")).menu) -join ';'; if ($got -ne $want) { "$($size): $got" } })
    if ($bad.Count) { throw ($bad -join ' / ') }
    $code = "$(@((Read-Fit (Join-Path $work 'menu4-1920x1080.png')).menu) | Where-Object { $_ -like 'signed|*' })"
    if ($code -ne 'signed|code|Signed in as Nick Butcher. Tech code good until Feb 4, 2027. Not you? Esc.') { throw $code }
    # The chip at the top says how the menu opened: a phone scan, never "Tech code" for it.
    $chips = @((Read-Fit (Join-Path $work 'menuscan-1920x1080.png')).chips)
    if ($chips -notcontains 'Phone scan: Nick Butcher' -or @($chips | Where-Object { $_ -like 'Tech code*' }).Count) { throw "chips: $($chips -join ', ')" }
    @((Read-Fit (Join-Path $work 'menu4-1920x1080.png')).chips) -contains 'Tech code: Nick Butcher'
}
Check 'The cut-off check finds what the fit fixes: without it, Nick''s 4-sequence menu and the connect screen run past their room at 1920x1080' {
    $menu = Read-Fit (Join-Path $work 'nofit-menu4-1920x1080.png'); $connect = Read-Fit (Join-Path $work 'nofit-connect-1920x1080.png')
    -not $menu.fits -and $menu.overflow -gt 5 -and -not $connect.fits -and $connect.overflow -gt 5
}
Check 'The window covers the whole screen from the screen''s own size, never the stale work area that Maximized follows' {
    $ast = [Management.Automation.Language.Parser]::ParseFile($viewer, [ref]$null, [ref]$null)
    $fn = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Set-WindowToScreen' }, $true)
    . ([scriptblock]::Create($fn.Extent.Text))
    function Write-ViewerNote([string] $Text) { }
    $Demo = $false; $Windowed = $false; $RecordTo = $null; $RenderTo = $null
    $window = [pscustomobject]@{ WindowState = 'Maximized'; Left = 0.0; Top = 0.0; Width = 1440.0; Height = 900.0 }
    $moved = Set-WindowToScreen 1920 1080
    $covers = $window.WindowState -eq 'Normal' -and $window.Left -eq 0 -and $window.Top -eq 0 -and $window.Width -eq 1920 -and $window.Height -eq 1080
    $again = Set-WindowToScreen 1920 1080
    $window.Width = [double]::NaN
    $unsized = Set-WindowToScreen 2560 1600
    $src = [IO.File]::ReadAllText($viewer)
    $moved -and $covers -and -not $again -and $unsized -and $window.Width -eq 2560 -and $src -notmatch "WindowState = 'Maximized'"
}
Check 'Power chip (laptop (36b)): charging, fully charged, plugged in (never "not charging", whatever the battery reports on AC), plugged in but draining over 1 W (amber), on battery (amber under 30%), a desktop on AC power; the bootstrap words it the same' {
    $sAst = [Management.Automation.Language.Parser]::ParseFile($viewer, [ref]$null, [ref]$null)
    . ([scriptblock]::Create($sAst.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-PowerChip' }, $true).Extent.Text))
    $bAst = [Management.Automation.Language.Parser]::ParseFile((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'), [ref]$null, [ref]$null)
    $bootChip = $bAst.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'global:Get-NimbusPowerChip' }, $true).Extent.Text
    . ([scriptblock]::Create($bootChip.Replace('function global:', 'function ')))
    $cases = @(
        @(@{ present = $false }, 'On AC power', $false),
        @(@{ present = $true; status = 6; charge = 54 }, 'Charging 54%', $false),
        @(@{ present = $true; status = 2; charge = 54; online = $true; charging = $true }, 'Charging 54%', $false),
        @(@{ present = $true; status = 2; charge = 100 }, 'Fully charged 100%', $false),
        @(@{ present = $true; status = 3; charge = 97 }, 'Fully charged 97%', $false),
        @(@{ present = $true; status = 2; charge = 54 }, 'Plugged in 54%', $false),
        @(@{ present = $true; status = 2; charge = 54; online = $true; charging = $false }, 'Plugged in 54%', $false),
        # Nick's laptop (36b): on AC with the battery held (a charge threshold, conservation mode), reported as status 1 with PowerOnline.
        @(@{ present = $true; status = 1; charge = 80; online = $true; charging = $false; discharging = $false; drain = 0 }, 'Plugged in 80%', $false),
        @(@{ present = $true; status = 1; charge = 54; online = $true; charging = $false; discharging = $true; drain = 9500 }, 'Plugged in, battery draining 54%', $true),
        @(@{ present = $true; status = 1; charge = 54; online = $true; charging = $false; discharging = $true; drain = 300 }, 'Plugged in 54%', $false),
        @(@{ present = $true; status = 1; charge = 54 }, 'On battery 54%', $false),
        @(@{ present = $true; status = 1; charge = 22 }, 'On battery 22%', $true),
        @(@{ present = $true; status = 1; charge = 54; online = $false; charging = $false; discharging = $true; drain = 9000 }, 'On battery 54%', $false),
        # Either reading saying AC is AC.
        @(@{ present = $true; status = 2; charge = 40; online = $false; charging = $false }, 'Plugged in 40%', $false),
        @(@{ present = $true; status = 1; charge = $null }, 'On battery', $false))
    $bad = @(foreach ($c in $cases) {
        $a = Get-PowerChip $c[0]; $b = Get-NimbusPowerChip $c[0]
        if ($a.text -ne $c[1] -or $a.warn -ne $c[2] -or $b.text -ne $a.text -or $b.warn -ne $a.warn) { "$($c[1]): splash '$($a.text)' $($a.warn), boot '$($b.text)' $($b.warn)" } })
    $amber = (Read-Fit (Join-Path $work 'notcharging-1920x1080.png')).chips -contains 'Plugged in, battery draining 54%'
    $src = [IO.File]::ReadAllText($viewer)
    if ($bad.Count) { throw ($bad -join '; ') }
    # Read by its own loop every 30 s (Start-SplashWork), never in a function on the screen's thread.
    $loop = $sAst.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:powerLoop' }, $true)
    $inFns = @($sAst.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Extent.Text -match 'Get-CimInstance Win32_Battery' }, $true) | ForEach-Object { $_.Name })
    if ($inFns.Count -or -not $amber) { throw "Battery read in: $($inFns -join ', '); amber chip drawn: $amber" }
    $loop.Extent.Text -match 'Get-CimInstance Win32_Battery' -and $src -match "Start-SplashWork 'power' \`$script:powerLoop"
}
Check 'Cancel at the device (boot image only): Esc on a running job asks, Enter keeps going, Esc again or C writes the cancel file and says Cancelling; never on the menu, claim, connect or countdown screens' {
    $ast = [Management.Automation.Language.Parser]::ParseFile($viewer, [ref]$null, [ref]$null)
    foreach ($name in 'Test-CancelAllowed', 'Invoke-CancelKey', 'Confirm-CancelJob', 'Update-CancelView') {
        . ([scriptblock]::Create($ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text))
    }
    $script:views = @()
    function Set-CancelView([string] $View) { $script:cancel.view = $View; $script:views += $(if ($View) { $View } else { 'none' }) }
    function Write-ViewerNote([string] $Text) { }
    function Write-ViewerError($e) { }
    $RenderTo = $null; $script:inWinPE = $true
    $StateFile = Join-Path $work 'cancel-splash.json'; Remove-Item "$StateFile.cancel" -ErrorAction SilentlyContinue
    $script:cancel = @{ view = ''; error = '' }
    $job = @{ state = 'progress'; started = '2026-11-12T10:00:00Z'; percent = 18 }
    $script:state = $job
    $open = (Invoke-CancelKey 'Escape') -and $script:cancel.view -eq 'ask'
    $keep = (Invoke-CancelKey 'Return') -and $script:cancel.view -eq '' -and -not (Test-Path "$StateFile.cancel")
    [void](Invoke-CancelKey 'Escape'); $other = (Invoke-CancelKey 'X') -and $script:cancel.view -eq 'ask'
    [void](Invoke-CancelKey 'C'); $byC = $script:cancel.view -eq 'cancelling' -and (Test-Path "$StateFile.cancel")
    Remove-Item "$StateFile.cancel"; $script:cancel.view = ''
    [void](Invoke-CancelKey 'Escape'); [void](Invoke-CancelKey 'Escape'); $byEsc = $script:cancel.view -eq 'cancelling' -and (Test-Path "$StateFile.cancel")
    # A restarted viewer finds the waiting cancel file and says Cancelling again; once the job screen goes, so does the card.
    $script:cancel.view = ''; Update-CancelView $job; $again = $script:cancel.view -eq 'cancelling'
    Update-CancelView @{ state = 'attention'; started = 'x' }; $gone = $script:cancel.view -eq ''
    Remove-Item "$StateFile.cancel"
    $never = @(foreach ($s in @(@{ state = 'menu' }, @{ state = 'code' }, @{ state = 'claim' }, @{ state = 'connect'; started = 'x' }, @{ state = 'assigned' },
            @{ state = 'progress'; started = $null }, @{ state = 'progress'; started = 'x'; countdownEnds = 'y' }, @{ state = 'progress'; started = 'x'; percent = 100 })) {
        $script:state = $s; $script:cancel.view = ''
        if ((Invoke-CancelKey 'Escape') -or $script:cancel.view) { $s.state } })
    $script:state = $job; $script:inWinPE = $false; $script:cancel.view = ''
    $notPe = -not (Invoke-CancelKey 'Escape')
    $boot = [IO.File]::ReadAllText((Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'))
    $staleCleared = $boot -match "Remove-Item `"\`$\(\`$global:Nimbus\.SplashFile\)\.cancel`"[^\r\n]*\r?\n\s*Set-NimbusSplash @\{ state = 'progress'"
    $card = (Read-Fit (Join-Path $work 'cancelask-1920x1080.png')).cancel -eq 'Visible' -and (Read-Fit (Join-Path $work 'progress-1920x1080.png')).cancel -eq 'Collapsed'
    if ($never.Count) { throw "Cancel offered on: $($never -join ', ')" }
    $open -and $keep -and $other -and $byC -and $byEsc -and $again -and $gone -and $notPe -and $staleCleared -and $card
}
#endregion

#region The connect screen never waits on the domain check
Check 'Connect screen: the domain check runs in its own loop off the screen''s thread; the timer only reads it, keeps under 100 ms a tick while a check takes 2 s, and takes the result' {
    # Static: the timer's function and every other function on the screen's thread never run, start or end a check.
    $cPath = Join-Path $repo 'boot\splash\NimbusConnect.ps1'
    $cAst = [Management.Automation.Language.Parser]::ParseFile($cPath, [ref]$null, [ref]$null)
    $fns = @($cAst.FindAll({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] }, $true))
    $onUi = @($fns | Where-Object { $_.Extent.Text -match 'Resolve-DnsName|TcpClient|\.EndInvoke\(|\.BeginInvoke\(|\.Open\(\)|\.Invoke\(\)|& \$script:cxDcScript|Start-ConnectWork' } | ForEach-Object { $_.Name })
    $dcText = $cAst.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:cxDcScript' }, $true)
    $static = -not $onUi.Count -and $dcText -and ([IO.File]::ReadAllText($cPath)) -match "Start-SplashWork 'connect-dc' \`$script:cxDcLoop"
    if (-not $static) { throw "Run on the screen's thread: $($onUi -join ', ')" }
    # Live: the real background work and timer functions, with a domain check that takes 2 s and answers.
    $sAst = [Management.Automation.Language.Parser]::ParseFile($viewer, [ref]$null, [ref]$null)
    foreach ($name in 'Open-SplashWork', 'Start-SplashWork', 'Step-SplashWork') { . ([scriptblock]::Create($sAst.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name }, $true).Extent.Text)) }
    foreach ($name in 'Start-ConnectDomainCheck', 'Step-Connect') { . ([scriptblock]::Create(($fns | Where-Object Name -eq $name).Extent.Text)) }
    . ([scriptblock]::Create($cAst.Find({ param($n) $n -is [Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$script:cxDcLoop' }, $true).Extent.Text))
    $script:cxDcScript = { param([string] $Domain) Start-Sleep -Seconds 2; $Domain -eq 'contoso.test' }
    $script:bgWork = @{}; $script:focused = @()
    function Write-ViewerNote([string] $Text) { }
    function Write-ConnectNote([string] $Text) { }
    function Set-ConnectActivity([string] $Text) { }
    function Update-ConnectView { }
    function Set-ConnectFocus([string] $Why, [switch] $IfFree) { $script:focused += $Why }
    $script:state = [pscustomobject]@{ state = 'connect'; connect = [pscustomobject]@{ domain = 'contoso.test'; vpnUi = '' } }
    $script:cx = @{ dc = $false; dcSync = $null; dcSeen = 0; vpnSeen = -1; signSync = $null; vpnLaunch = $null; vpnWatch = $null; guardAt = Get-Date; watchAt = Get-Date }
    $sw = [Diagnostics.Stopwatch]::StartNew(); Start-ConnectDomainCheck; $start = $sw.ElapsedMilliseconds
    $slowest = 0; $deadline = (Get-Date).AddSeconds(15)
    while (-not $script:cx.dc -and (Get-Date) -lt $deadline) {
        $sw.Restart(); Step-Connect; $t = $sw.ElapsedMilliseconds
        if ($t -gt $slowest) { $slowest = $t }
        Start-Sleep -Milliseconds 100
    }
    $script:cx.dcSync.stop = $true
    if (-not $script:cx.dc) { throw "The domain check's answer never arrived (slowest tick $slowest ms)" }
    if ($slowest -ge 100 -or $start -ge 100) { throw "The screen's thread waited: start $start ms, slowest tick $slowest ms" }
    $script:focused -contains 'the VPN connected'
}
#endregion

#region End to end with the bootstrap and the mock
Initialize-NimLabTrust -CertFile (Join-Path $LabDir 'certs\nimbus-lab.cer')
Start-NimLabMock -LabDir $LabDir -MockBase $MockBase | Out-Null
$simDir = Join-Path $work 'sim'
New-Item -ItemType Directory -Force -Path $simDir | Out-Null
Copy-Item (Join-Path $LabDir 'certs\nimbus-lab.cer') $simDir
$config = Get-Content (Join-Path $repo 'boot\config\lab.json') -Raw | ConvertFrom-Json
$config.PSObject.Properties.Remove('apiBases')
$config | Add-Member -NotePropertyName apiBase -NotePropertyValue "$MockBase/api/nimbus/v1" -Force
$config | ConvertTo-Json | Set-Content (Join-Path $simDir 'nimbus.json') -Encoding UTF8
$bootstrap = Join-Path $repo 'boot\bootstrap\Start-Nimbus.ps1'
function Start-Bootstrap([string] $Serial) {
    $wd = Join-Path $simDir $Serial
    $args = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Simulate -ConfigPath "{1}" -WorkDir "{2}" -MaxWaitMinutes 2 -SerialOverride {3}' -f $bootstrap, (Join-Path $simDir 'nimbus.json'), $wd, $Serial
    $p = Start-Process $ps51 -ArgumentList $args -PassThru -WindowStyle Hidden -RedirectStandardOutput "$wd.out" -RedirectStandardError "$wd.err"
    $null = $p.Handle   # without this, ExitCode reads $null after the process exits
    return @{ Process = $p; Splash = (Join-Path $wd 'splash.json') }
}
function Wait-For([scriptblock] $Cond, [int] $Seconds) {
    for ($i = 0; $i -lt $Seconds; $i++) { $r = & $Cond; if ($r) { return $r }; Start-Sleep 1 }
    throw 'Timed out'
}

$stamp = Get-Date -Format 'HHmmss'
Check 'A stick with an older bootstrap fetches the Current engine''s, hands over to it, and the new one says hello again' {
    # The stick's copy says it is 0.0.1; the mock's hello names the Current engine, which carries the repo's bootstrap.
    $serial = "SPLU$stamp"; $wd = Join-Path $simDir $serial
    $stick = Join-Path $simDir 'stick'; New-Item -ItemType Directory -Force -Path $stick | Out-Null
    $old = Join-Path $stick 'Start-Nimbus.ps1'
    [IO.File]::WriteAllText($old, ([regex]::Replace([IO.File]::ReadAllText($bootstrap), "\`$BootstrapVersion = '[\d.]+'", "`$BootstrapVersion = '0.0.1'")))
    $args = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Simulate -ConfigPath "{1}" -WorkDir "{2}" -MaxWaitMinutes 2 -SerialOverride {3}' -f $old, (Join-Path $simDir 'nimbus.json'), $wd, $serial
    $p = Start-Process $ps51 -ArgumentList $args -PassThru -WindowStyle Hidden -RedirectStandardOutput "$wd.out" -RedirectStandardError "$wd.err"
    try {
        # The new bootstrap's own hello: its log names its version and the new claim code (the mock keeps one claim per serial).
        $two = Wait-For { $t = (Get-ChildItem (Join-Path $wd 'Logs') -Filter 'nimbus-*.log' -ErrorAction SilentlyContinue | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"; if ($t -match 'bootstrap 0\.\d+\.\d+ \(simulation\)[\s\S]*Claim code' -and $t -match 'takes over') { $t } } 60
        $engineVersion = ([IO.File]::ReadAllText((Join-Path $repo 'engine\engine.json')) | ConvertFrom-Json).version
        $live = Join-Path $wd "Live\$engineVersion\Bootstrap\Start-Nimbus.ps1"
        $child = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like "*$serial*" -and $_.CommandLine -like '*-Relaunched*' }
        $logs = (Get-ChildItem (Join-Path $wd 'Logs') -Filter 'nimbus-*.log' | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
        (Test-Path $live) -and (Get-FileHash $live).Hash -eq (Get-FileHash $bootstrap).Hash -and @($child).Count -eq 1 -and
            $logs -match 'takes over from 0\.0\.1' -and $two
    }
    finally {
        Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like "*$serial*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    }
}
Check 'A bootstrap as new as the engine''s carries on without fetching it' {
    $serial = "SPLN$stamp"
    $b = Start-Bootstrap $serial
    try {
        Wait-For { Get-NimLabClaims -MockBase $MockBase -Serial $serial | Select-Object -First 1 } 40 | Out-Null
        Start-Sleep -Seconds 3
        $wd = Join-Path $simDir $serial
        $logs = (Get-ChildItem (Join-Path $wd 'Logs') -Filter 'nimbus-*.log' | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
        $logs -match 'is current \(engine' -and -not (Test-Path (Join-Path $wd 'Live\*\Bootstrap'))
    }
    finally { if (-not $b.Process.HasExited) { Stop-Process -Id $b.Process.Id -Force } }
}
$labVars = Join-Path $LabDir 'variables.json'
$labCompany = if (Test-Path $labVars) { [string](Get-Content $labVars -Raw | ConvertFrom-Json).NimbusCompanyName } else { '' }
Check 'Bootstrap shows the claim on the splash, and its QR opens the claim URL' {
    $serial = "SPLC$stamp"
    $b = Start-Bootstrap $serial
    $claim = Wait-For { Get-NimLabClaims -MockBase $MockBase -Serial $serial | Select-Object -First 1 } 40
    $state = Wait-For { if (Test-Path $b.Splash) { $s = Get-Content $b.Splash -Raw | ConvertFrom-Json; if ($s.state -eq 'claim') { $s } } } 20
    Render (Join-Path $work 'e2e-claim.png') 1440 960 $null $b.Splash
    $url = Read-Qr (Join-Path $work 'e2e-claim.png')
    Invoke-NimLabClaim -MockBase $MockBase -Code $claim.code | Out-Null
    if (-not $b.Process.WaitForExit(90000)) { Stop-Process -Id $b.Process.Id -Force; throw 'Bootstrap did not finish' }
    $final = Get-Content $b.Splash -Raw | ConvertFrom-Json
    # Plain sentences in the splash log (never the technical log) and the job number, not its id.
    $log = @($final.log) -join '|'
    ($state.claim.code -eq $claim.code) -and ($url -eq "$MockBase/lab/claim?code=$($claim.code -replace '-', '')") -and
        ($b.Process.ExitCode -eq 0) -and ($final.state -eq 'progress') -and ([int]$final.percent -eq 100) -and ($final.device.job -like 'IMG*') -and
        ($log -like '*Received the plan for*') -and ($log -like '*Checked access to ServiceNow*') -and ($log -notmatch '\[INFO\]') -and ($log -notlike '*Step s*') -and
        # The company name from ServiceNow's global variables (lab: <LabDir>ariables.json), shown from the claim screen on.
        ($state.company -eq $labCompany) -and ($final.company -eq $labCompany)
}
Check 'Esc on the splash (cancel file) cancels the assigned countdown' {
    $serial = "SPLA$stamp"
    $a = New-NimLabAssignment -MockBase $MockBase -Serial $serial -CountdownSeconds 30
    $b = Start-Bootstrap $serial
    Wait-For { if (Test-Path $b.Splash) { (Get-Content $b.Splash -Raw | ConvertFrom-Json).state -eq 'assigned' } } 40 | Out-Null
    Set-Content -Path "$($b.Splash).cancel" -Value 'esc'
    $state = Wait-For { $j = Invoke-NimLabMock -MockBase $MockBase -Path "/lab/jobs/$($a.jobId)"; if ($j.state -eq 'Cancelled') { $j.state } } 20
    $claim = Wait-For { Get-NimLabClaims -MockBase $MockBase -Serial $serial | Select-Object -First 1 } 30
    Stop-Process -Id $b.Process.Id -Force
    ($state -eq 'Cancelled') -and $claim.code
}
Check 'A failed step shows Needs attention with the reason and the job QR' {
    $serial = "SPLF$stamp"
    $steps = @(@{ id = 's1'; type = 'facts'; name = 'Collect device facts'; params = @{}; continueOnError = $false },
               @{ id = 's2'; type = 'bogus'; name = 'Not a real step'; params = @{}; continueOnError = $false })
    New-NimLabAssignment -MockBase $MockBase -Serial $serial -CountdownSeconds 0 -Steps $steps | Out-Null
    $b = Start-Bootstrap $serial
    if (-not $b.Process.WaitForExit(90000)) { Stop-Process -Id $b.Process.Id -Force; throw 'Bootstrap did not finish' }
    $s = Get-Content $b.Splash -Raw | ConvertFrom-Json
    Render (Join-Path $work 'e2e-attention.png') 1440 960 $null $b.Splash
    $url = Read-Qr (Join-Path $work 'e2e-attention.png')
    # Where it stopped, in words, on the screen; the error itself in the splash log.
    ($s.state -eq 'attention') -and ($s.detail -like 'Setup stopped while **not a real step**.*') -and ((@($s.log) -join '|') -like "*Error: Unknown step type 'bogus'*") -and ($url -like "$MockBase/lab/job/*")
}
Check 'A compressed job plays through with no viewer errors, and the ring glides between updates' {
    $flow = Join-Path $work 'flow'
    $out = & $ps51 -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'lab\tools\Invoke-SplashFlow.ps1') -OutDir $flow 2>&1 | Out-String
    $frames = @(Get-ChildItem $flow -Filter 'frame-*.png').Count
    ($out -match 'Viewer errors: none') -and ($frames -ge 150)
}
#endregion

$results | Format-Table Passed, Check, Detail -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$failed = @($results | Where-Object { -not $_.Passed }).Count
Write-Host "$($results.Count - $failed) of $($results.Count) checks passed. Renders in $work"
if ($failed) { exit 1 }
