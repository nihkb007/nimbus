<#
    The dashboard setup screen (state "dashboard"), dot-sourced by Show-NimbusSplash.ps1 after NimbusConnect.ps1, whose field, button
    and card helpers it uses. The last screen of a dashboard display's job (Nick, 2026-11-07): the tech picks the display's dashboard
    (defined in ServiceNow; a box finds one among many: "we could have 30") and types its account's password. Only an answer crosses
    to first boot, as <StateFile>.dashboard, written whole and swapped in: { n, pick, account, secret }, the secret being the password
    encrypted with the RSA public key first boot made for this wait (state dashboard.key, OAEP), so it is never on disk in the clear.
    First boot checks the account with Windows and answers through the state (dashboard.answer = n, error, field), or moves on.
    The state's dashboard: { key, dashboards: [{ name, summary, account }], allowLocal, answer, error, field, done }.
#>

$script:dx = @{ built = $false; n = 0; busy = $false; shown = $false; sel = 0; filter = ''; list = @(); visible = @(); names = $null
    acctTyped = $false; error = ''; field = ''; done = $false; rows = @{} }

function Get-DashboardMatches([object[]] $List, [string] $Filter) {
    # The dashboards whose name holds every typed word (any order, any case), as places in the full list.
    $words = @(([string]$Filter).Trim() -split '\s+' | Where-Object { $_ })
    $out = @()
    for ($i = 0; $i -lt @($List).Count; $i++) {
        $n = [string]$List[$i].name; $ok = $true
        foreach ($w in $words) { if ($n.IndexOf($w, [StringComparison]::OrdinalIgnoreCase) -lt 0) { $ok = $false; break } }
        if ($ok) { $out += $i }
    }
    return , $out
}

function New-DashboardSecret([string] $KeyXml, [string] $Plain) {
    # The password encrypted for first boot only (RSA OAEP, the key it made for this wait), as base64.
    $rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
    try {
        $rsa.PersistKeyInCsp = $false; $rsa.FromXmlString($KeyXml)
        $bytes = [Text.Encoding]::UTF8.GetBytes($Plain)
        try { return [Convert]::ToBase64String($rsa.Encrypt($bytes, $true)) } finally { [Array]::Clear($bytes, 0, $bytes.Length) }
    }
    finally { $rsa.Clear() }
}

#region Build (once)
function Initialize-DashboardView {
    $dx = $script:dx
    if ($dx.built) { return }
    $dx.panel = New-Object Windows.Controls.StackPanel -Property @{ Width = 600; Margin = '0,6,0,0'; Visibility = 'Collapsed' }
    # 1: the dashboard, from ServiceNow.
    $dx.s1 = New-ConnectStep 'Choose the dashboard from ServiceNow' ''
    # No line under the title either: the find box says to type, and Up and Down choose.
    $dx.s1.body.Children[1].Visibility = 'Collapsed'; $dx.s1.body.Children[0].Margin = '0,0,0,12'
    $dx.find = New-Object Windows.Controls.TextBox
    $dx.findField = New-ConnectInput $dx.find 'type to find a dashboard' $null
    $dx.find.Add_TextChanged({ try { $script:dx.filter = $script:dx.find.Text; Update-DashboardList; Update-DashboardHints } catch { Write-ViewerError $_ } })
    $dx.find.Add_PreviewKeyDown({ param($s, $e) try { Invoke-DashboardKey $e 'find' } catch { Write-ViewerError $_ } })
    [void]$dx.s1.body.Children.Add($dx.findField.field)
    $dx.listPanel = New-Object Windows.Controls.StackPanel
    # Three rows show and the rest scroll (no bar: the find box and Up and Down reach them), so 30 dashboards stay one short card.
    $dx.scroll = New-Object Windows.Controls.ScrollViewer -Property @{ MaxHeight = 180; VerticalScrollBarVisibility = 'Hidden'; Focusable = $false }
    $dx.scroll.Content = $dx.listPanel
    [void]$dx.s1.body.Children.Add($dx.scroll)
    # 2: the account and its password, side by side.
    $dx.s2 = New-ConnectStep "The account's password" ''
    # No line under the title: the notice below the screen says it (Windows signs it in by itself from now on).
    $dx.s2.body.Children[1].Visibility = 'Collapsed'; $dx.s2.body.Children[0].Margin = '0,0,0,12'
    $dx.acct = New-Object Windows.Controls.TextBox
    $dx.acctField = New-ConnectInput $dx.acct 'name@company.com' $null
    $dx.pass = New-Object Windows.Controls.PasswordBox
    $dx.passField = New-ConnectInput $dx.pass 'password' $null
    $pair = New-Object Windows.Controls.Grid
    [void]$pair.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = New-Object Windows.GridLength(1.35, 'Star') }))
    [void]$pair.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 10 }))
    [void]$pair.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = New-Object Windows.GridLength(1, 'Star') }))
    [Windows.Controls.Grid]::SetColumn($dx.passField.field, 2)
    [void]$pair.Children.Add($dx.acctField.field); [void]$pair.Children.Add($dx.passField.field)
    $dx.acct.Add_TextChanged({ try { if ($script:dx.acct.IsKeyboardFocusWithin) { $script:dx.acctTyped = $true }; Update-DashboardHints } catch { Write-ViewerError $_ } })
    $dx.pass.Add_PasswordChanged({ try { Update-DashboardHints } catch { Write-ViewerError $_ } })
    $dx.acct.Add_PreviewKeyDown({ param($s, $e) try { Invoke-DashboardKey $e 'account' } catch { Write-ViewerError $_ } })
    $dx.pass.Add_PreviewKeyDown({ param($s, $e) try { Invoke-DashboardKey $e 'password' } catch { Write-ViewerError $_ } })
    [void]$dx.s2.body.Children.Add($pair)
    $r = New-Object Windows.Controls.DockPanel -Property @{ LastChildFill = $true; Margin = '0,4,0,0' }
    $dx.finish = New-ConnectButton 'Finish and sign in'
    [Windows.Controls.DockPanel]::SetDock($dx.finish, 'Left')
    $dx.finish.Add_MouseLeftButtonUp({ try { Invoke-DashboardFinish } catch { Write-ViewerError $_ } })
    $dx.status = New-ConnectStatus
    [void]$r.Children.Add($dx.finish); [void]$r.Children.Add($dx.status.panel)
    [void]$dx.s2.body.Children.Add($r)
    $dx.s2.card.Margin = '0,10,0,0'
    [void]$dx.panel.Children.Add($dx.s1.card); [void]$dx.panel.Children.Add($dx.s2.card)
    # Under the title and its sentence, where the ring is on the other screens.
    [void]$ui.Detail.Parent.Children.Add($dx.panel)
    $dx.built = $true
}

function New-DashboardRow($Item, [bool] $On, [int] $Index) {
    $sp = New-Object Windows.Controls.StackPanel
    [void]$sp.Children.Add((New-MenuText ([string]$Item.name) 16 $P.ink 'SemiBold' 'NoWrap'))
    $sum = New-MenuText ([string]$Item.summary) 13 $P.faint 'Normal' 'NoWrap'; $sum.Margin = '0,2,0,0'
    [void]$sp.Children.Add($sum)
    $b = New-MenuBorder $sp '14,6' 12 $(if ($On) { $P.sel } else { $P.boxBg }) $(if ($On) { $P.selLine } else { $P.line })
    $b.Margin = '0,0,0,6'; $b.Cursor = 'Hand'; $b.Tag = $Index
    $b.Add_MouseLeftButtonUp({ param($s, $e) try { if ($script:dx.busy -or $script:dx.done) { return }; $script:dx.sel = [int]$s.Tag; Set-DashboardAccountFromPick; Update-DashboardList; [void]$script:dx.pass.Focus() } catch { Write-ViewerError $_ } })
    return $b
}
#endregion

#region Show
function Update-DashboardList {
    $dx = $script:dx
    $dx.visible = Get-DashboardMatches $dx.list $dx.filter
    if ($dx.visible.Count -and $dx.visible -notcontains $dx.sel) { $dx.sel = $dx.visible[0]; Set-DashboardAccountFromPick }
    $dx.listPanel.Children.Clear(); $dx.rows = @{}
    foreach ($i in $dx.visible) { $row = New-DashboardRow $dx.list[$i] ($i -eq $dx.sel) $i; [void]$dx.listPanel.Children.Add($row); $dx.rows[$i] = $row }
    if (-not $dx.visible.Count) { [void]$dx.listPanel.Children.Add((New-MenuText "No dashboard has '$($dx.filter)' in its name." 14 $P.warnInk)) }
    if ($dx.rows.ContainsKey($dx.sel) -and -not $RenderTo) { $dx.rows[$dx.sel].BringIntoView() }
    $dx.findField.hint.Text = $(if ($dx.list.Count -gt 3) { "type to find one of $($dx.list.Count); Up and Down choose" } else { 'type to find; Up and Down choose' })
}

function Set-DashboardAccountFromPick {
    # The chosen dashboard's usual account, unless the tech typed one of their own.
    $dx = $script:dx
    if ($dx.acctTyped -or $dx.sel -lt 0 -or $dx.sel -ge $dx.list.Count) { return }
    $a = [string]$dx.list[$dx.sel].account
    if ($dx.acct.Text -ne $a) { $dx.acct.Text = $a }
}

function Update-DashboardHints {
    $dx = $script:dx
    $dx.findField.hint.Visibility = $(if ($dx.find.Text) { 'Hidden' } else { 'Visible' })
    $dx.acctField.hint.Visibility = $(if ($dx.acct.Text) { 'Hidden' } else { 'Visible' })
    $dx.passField.hint.Visibility = $(if ($dx.pass.SecurePassword.Length) { 'Hidden' } else { 'Visible' })
}

function Update-DashboardView {
    $dx = $script:dx
    Set-ConnectIcon $dx.s1 $(if ($dx.field -eq 'pick' -and $dx.error) { 'bad' } elseif ($dx.visible.Count) { 'ok' } else { 'num' }) '1'
    if ($dx.done) { Set-ConnectIcon $dx.s2 'ok' '2'; Set-ConnectStatus $dx.status 'Accepted. Restarting to sign in by itself.' $P.ok }
    elseif ($dx.busy) { Set-ConnectIcon $dx.s2 'run' '2'; Set-ConnectStatus $dx.status 'Checking the account with Windows. This can take a minute.' $null }
    else {
        Set-ConnectIcon $dx.s2 $(if ($dx.error -and $dx.field -ne 'pick') { 'bad' } else { 'num' }) '2'
        if ($dx.error) { Set-ConnectStatus $dx.status $dx.error $P.warn } else { Set-ConnectStatus $dx.status '' $null }
    }
    $free = -not ($dx.busy -or $dx.done)
    $dx.find.IsEnabled = $free; $dx.acct.IsEnabled = $free; $dx.pass.IsEnabled = $free; $dx.finish.IsEnabled = $free
    $dx.s2.card.BorderBrush = $(if ($free) { $P.selLine } else { $P.line })
    Update-DashboardHints
}

function Set-DashboardFocus([switch] $Answer) {
    # Where typing goes: the field the last error was about; else the password when the account is filled in, with a list of one;
    # else the find box. After a refused sign-in (-Answer): the field first boot's answer names, else the password box, with its text
    # selected so typing replaces it. Called once the fields are enabled again: a disabled field takes no focus.
    $dx = $script:dx
    if ($RenderTo) { return }
    $to = switch ($dx.field) { 'account' { $dx.acct } 'password' { $dx.pass } 'pick' { $dx.find } default { $null } }
    if (-not $to -and $Answer) { $to = $dx.pass }
    if (-not $to) { $to = $(if ($dx.list.Count -gt 1) { $dx.find } elseif ($dx.acct.Text) { $dx.pass } else { $dx.acct }) }
    [void]$to.Focus()
    if ($Answer) { $to.SelectAll() }
}

function Show-DashboardLayout([bool] $On) {
    # The connect screen's narrower side columns, so the two cards fit beside the device and the ready check.
    $dx = $script:dx
    $cols = $ui.MainGrid.ColumnDefinitions
    if ($On) { $w = 340, 36, 36, 300 } else { $w = 360, 40, 40, 400 }
    $cols[0].Width = $w[0]; $cols[1].Width = $w[1]; $cols[3].Width = $w[2]; $cols[4].Width = $w[3]
    $dx.panel.Visibility = $(if ($On) { 'Visible' } else { 'Collapsed' })
    if ($On) { $ui.RingWrap.Visibility = 'Collapsed'; $ui.ClaimBox.Visibility = 'Collapsed'; Show-Fresh $dx.panel 10 0.6 }
}

function Apply-DashboardState($s) {
    # Called by Apply-State on every state: shows or hides the dashboard setup screen, and takes first boot's answer.
    $dx = $script:dx
    $on = [string]$s.state -eq 'dashboard'
    if (-not $on) { if ($dx.shown) { Show-DashboardLayout $false; $dx.shown = $false }; return }
    Initialize-DashboardView
    $list = @($s.dashboard.dashboards | Where-Object { $_ })
    $names = ($list | ForEach-Object { [string]$_.name }) -join '|'
    if ($dx.names -ne $names) { $dx.names = $names; $dx.list = $list; $dx.sel = 0; $dx.acctTyped = $false; Update-DashboardList; Set-DashboardAccountFromPick }
    if ($RenderTo -and $s.dashboardPreview -eq 'error') { $dx.error = 'The user name or password is incorrect.'; $dx.field = 'password' }
    if ($RenderTo -and $s.dashboardFind) { $dx.find.Text = [string]$s.dashboardFind }
    if ($dx.busy -and $null -ne $s.dashboard.answer -and [long]$s.dashboard.answer -ge $dx.n) {
        $dx.busy = $false
        $dx.error = [string]$s.dashboard.error; $dx.field = [string]$s.dashboard.field
        if ($s.dashboard.done) { $dx.done = $true }
        # A refused sign-in: the fields are enabled again first (the focus went nowhere while they were still off), then the keyboard is
        # in the field the answer names, its text selected.
        if ($dx.error -and -not $dx.done) { Update-DashboardView; Set-DashboardFocus -Answer }
    }
    if (-not $dx.shown) { Show-DashboardLayout $true; $dx.shown = $true; Set-DashboardFocus }
    Update-DashboardView
}
#endregion

#region Act
function Move-DashboardPick([int] $By) {
    $dx = $script:dx
    if (-not $dx.visible.Count) { return }
    $at = [array]::IndexOf([object[]]$dx.visible, $dx.sel)
    $at = [math]::Max(0, [math]::Min($dx.visible.Count - 1, $at + $By))
    $dx.sel = [int]$dx.visible[$at]
    Set-DashboardAccountFromPick
    Update-DashboardList
}

function Invoke-DashboardKey($E, [string] $Where) {
    # Up and Down choose in the find box; Enter goes on: find, then account, then password, then Finish.
    $dx = $script:dx
    if ($dx.busy -or $dx.done) { $E.Handled = $true; return }
    switch ([string]$E.Key) {
        'Down' { if ($Where -eq 'find') { Move-DashboardPick 1; $E.Handled = $true } }
        'Up' { if ($Where -eq 'find') { Move-DashboardPick -1; $E.Handled = $true } }
        'Return' {
            $E.Handled = $true
            if ($Where -eq 'find') { if ($dx.acct.Text) { [void]$dx.pass.Focus() } else { [void]$dx.acct.Focus() } }
            elseif ($Where -eq 'account') { [void]$dx.pass.Focus() }
            else { Invoke-DashboardFinish }
        }
    }
}

function Invoke-DashboardFinish {
    $dx = $script:dx
    if ($dx.busy -or $dx.done) { return }
    $s = $script:state
    $dx.error = ''; $dx.field = ''
    if (-not $dx.visible.Count) { $dx.error = 'Choose a dashboard.'; $dx.field = 'pick' }
    elseif (-not $dx.acct.Text.Trim()) { $dx.error = 'Type the account, like name@company.com.'; $dx.field = 'account' }
    elseif (-not $dx.pass.SecurePassword.Length) { $dx.error = 'Type the password.'; $dx.field = 'password' }
    elseif (-not [string]$s.dashboard.key) { $dx.error = 'Setup is not ready for the password yet. Try again in a moment.' }
    if ($dx.error) { Update-DashboardView; Set-DashboardFocus; return }
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dx.pass.SecurePassword)
    try { $secret = New-DashboardSecret ([string]$s.dashboard.key) ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    # Never at or below what first boot answered already (a viewer started again mid-wait counts from 0).
    $dx.n = [long]$dx.n + 1
    if ($null -ne $s.dashboard.answer -and $dx.n -le [long]$s.dashboard.answer) { $dx.n = [long]$s.dashboard.answer + 1 }
    $file = "$StateFile.dashboard"
    [IO.File]::WriteAllText("$file.tmp", (@{ n = $dx.n; pick = $dx.sel; account = $dx.acct.Text.Trim(); secret = $secret } | ConvertTo-Json -Compress))
    # No backup is [NullString]::Value: PowerShell hands $null to a .NET string as '', which File.Replace refuses.
    if (Test-Path $file) { [IO.File]::Replace("$file.tmp", $file, [NullString]::Value) } else { [IO.File]::Move("$file.tmp", $file) }
    $dx.busy = $true
    Update-DashboardView
}
#endregion
