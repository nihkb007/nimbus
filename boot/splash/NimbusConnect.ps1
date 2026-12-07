<#
    The connect screen (state "connect"), dot-sourced by Show-NimbusSplash.ps1 like NimbusMenu.ps1, so it shares $ui, $P and the
    helpers. The last screen of a remote hybrid job (Nick, 2026-10-24: "build it and let me test"): Windows can sign a domain user in
    away from the company network only once it has seen that user sign in with a domain controller in reach, and the company VPN
    (Cisco Secure Client, SAML) connects only after a sign-in. This screen runs in the setup session, which is signed in already: it
    opens Cisco Secure Client, sees the domain answer once the VPN is up, and signs the user in once in the background with Windows'
    secondary logon (what runas does), which Windows then remembers.
    Only the result crosses to first boot, as <StateFile>.connect, written whole and swapped in: { n, user } (DOMAIN\user). The
    password never leaves this process: it stays in the PasswordBox and a SecureString until the sign-in is done. First boot checks
    Windows' own record of the sign-in (the user's profile) and answers through the state file (connect.answer = n, connect.error),
    or moves on to Ready.
    The state's connect: { domain (DNS name), netbios, vpnUi (Secure Client's window), answer, error }.
#>

$script:cx = @{ built = $false; n = 0; busy = $false; waiting = $false; done = $false; dc = $false; dcSync = $null; dcSeen = 0; signSync = $null; guardAt = [datetime]::MinValue
    vpnLaunch = $null; vpnWatch = $null; watchAt = [datetime]::MinValue; vpnNote = ''; vpnBad = $false; vpnSeen = -1
    error = ''; topmost = $null; shown = $false; preview = '' }

# The domain check and the sign-in never run on the screen's thread (test VM, 2026-11-12: after the VPN connected the user name box
# took one letter, then nothing, and the watchdog said "The connect screen stopped responding (doing: starting a domain check)": the
# screen's thread opened a runspace and started and ended every check itself). Both run as background work (Start-SplashWork in
# Show-NimbusSplash.ps1): the domain check is one loop for as long as this screen shows, every 4 s, and it also counts Secure Client's
# visible windows each second; the screen's timer only reads what the loop wrote.
$script:cxDcLoop = {
    param($Sync)
    $check = [scriptblock]::Create([string]$Sync.check)
    $pattern = 'Cisco|Secure Client|AnyConnect'
    while (-not $Sync.stop) {
        $t0 = Get-Date
        $dc = $false
        try { $dc = [bool](@(& $check ([string]$Sync.domain)) | Select-Object -Last 1) } catch { $Sync.error = $_.Exception.Message }
        $Sync.dc = $dc; $Sync.n = [int]$Sync.n + 1
        do {
            # Secure Client's visible windows (-1: not running, or no window helpers).
            $shown = -1
            try {
                $t = $Sync.windows
                if ($t -and $Sync.vpnExe) {
                    $name = [IO.Path]::GetFileNameWithoutExtension([string]$Sync.vpnExe)
                    $ids = [int[]]@(Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $Sync.session } | ForEach-Object { $_.Id })
                    if ($ids.Count) { $shown = @($t::Find($ids, $pattern, $false) | Where-Object { $_ -like '*(visible)' }).Count }
                }
            }
            catch { }
            $Sync.vpnShown = $shown
            for ($i = 0; $i -lt 10 -and -not $Sync.stop; $i++) { Start-Sleep -Milliseconds 100 }
        } while (-not $Sync.stop -and ((Get-Date) - $t0).TotalSeconds -lt 4)
    }
}

# The one sign-in, once per press of Sign in: its result (or the reason it failed) comes back in the table.
$script:cxSignRun = {
    param($Sync)
    try { $Sync.result = @(& ([scriptblock]::Create([string]$Sync.script)) $Sync.cred) | Select-Object -Last 1 }
    catch { $Sync.result = @{ ok = $false; error = [string]$_.Exception.Message } }
    finally { $Sync.cred = $null; $Sync.done = $true }
}

# Same check as the engine's Test-NimbusDomainAnswers, as the setup account: the domain controllers' DNS record, asked of every DNS
# server the adapters have (straight, so an empty answer cached before the VPN came up never hides it), then their LDAP port.
$script:cxDcScript = {
    param([string] $Domain)
    $servers = @(Get-DnsClientServerAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | ForEach-Object { $_.ServerAddresses } | Where-Object { $_ } | Select-Object -Unique)
    $srv = @()
    foreach ($s in @($servers) + @($null)) {
        try {
            $q = @{ Name = "_ldap._tcp.dc._msdcs.$Domain"; Type = 'SRV'; QuickTimeout = $true; ErrorAction = 'Stop' }
            if ($s) { $q.Server = $s }
            $srv = @(Resolve-DnsName @q | Where-Object { $_.Type -eq 'SRV' } | Sort-Object Priority, Weight)
        }
        catch { }
        if ($srv.Count) { break }
    }
    foreach ($r in @($srv | Select-Object -First 3)) {
        $c = New-Object Net.Sockets.TcpClient
        try { if ($c.ConnectAsync([string]$r.NameTarget, [int]$r.Port).Wait(1500) -and $c.Connected) { return $true } } catch { } finally { $c.Close() }
    }
    return $false
}

# The one sign-in: a hidden, empty command run as the user with their profile loaded. Windows signs them in interactively against a
# domain controller (over the VPN) and keeps that sign-in for later, as for any sign-in at the keyboard.
$script:cxSignScript = {
    param($Credential)
    try {
        $sys = Join-Path $env:SystemRoot 'System32'
        $p = Start-Process -FilePath (Join-Path $sys 'cmd.exe') -ArgumentList '/d /c exit 0' -Credential $Credential -LoadUserProfile -WindowStyle Hidden `
            -WorkingDirectory $sys -PassThru -ErrorAction Stop
        [void]$p.WaitForExit(120000)
        return @{ ok = $true; error = '' }
    }
    catch { return @{ ok = $false; error = [string]$_.Exception.Message } }
}

function Get-ConnectSignInError([string] $Message) {
    # Windows' reason, in words for the person at the screen.
    switch -Regex ($Message) {
        'user name or password is incorrect|unknown user name or bad password' { return 'That user name or password is not right. Try again.' }
        'no logon servers' { return 'Windows could not reach the company network. Connect the VPN first (step 1), then sign in again.' }
        'locked' { return 'This account is locked. Ask IT to unlock it, then sign in again.' }
        'disabled' { return 'This account is turned off. Contact IT.' }
        'must be changed|must change' { return 'Your password must be changed first. Change it on another device or ask IT, then sign in here with the new one.' }
        'expired' { return 'Your password has expired. Change it on another device or ask IT, then sign in here with the new one.' }
        'logon type' { return 'This account may not sign in to this laptop. Contact IT.' }
        'restriction' { return 'This account cannot sign in right now (an account restriction). Contact IT.' }
    }
    return "Windows could not sign you in: $Message"
}

function Get-ConnectAccount([string] $Typed, [string] $Netbios) {
    # DOMAIN\user from what was typed: a bare user name gets the domain; DOMAIN\user stays; name@domain becomes DOMAIN\name.
    $t = $Typed.Trim()
    if (-not $t) { return $null }
    if ($t.Contains('\')) { $d, $u = $t -split '\\', 2; if (-not $d -or -not $u) { return $null }; return "$($d.ToUpperInvariant())\$u" }
    if ($t.Contains('@')) { $t = ($t -split '@')[0]; if (-not $t) { return $null } }
    return "$Netbios\$t"
}

#region Build (once)
function New-ConnectButton([string] $Text) {
    $t = New-MenuText $Text 15.5 $P.ink 'SemiBold' 'NoWrap'
    $b = New-MenuBorder $t '22,11' 12 $P.btnBg $P.btnLine
    $b.Cursor = 'Hand'; $b.HorizontalAlignment = 'Left'; $b.VerticalAlignment = 'Center'
    $b.Add_MouseEnter({ param($s, $e) if ($s.IsEnabled) { $s.Opacity = 0.86 } })
    $b.Add_MouseLeave({ param($s, $e) if ($s.IsEnabled) { $s.Opacity = 1 } })
    $b.Add_IsEnabledChanged({ param($s, $e) $s.Opacity = $(if ($s.IsEnabled) { 1 } else { 0.4 }) })
    return $b
}

function New-ConnectInput($Box, [string] $Hint, [string] $Prefix) {
    # A field in the menu's look: a real TextBox or PasswordBox inside, a hint while it is empty, the border lit while it has focus.
    $Box.FontSize = 16; $Box.Foreground = $P.ink; $Box.Background = [Windows.Media.Brushes]::Transparent; $Box.BorderThickness = 0
    $Box.CaretBrush = $P.ink; $Box.SelectionBrush = $P.accent; $Box.VerticalContentAlignment = 'Center'; $Box.Padding = '0'; $Box.FocusVisualStyle = $null
    $hintText = New-MenuText $Hint 16 $P.faint 'Normal' 'NoWrap'
    $hintText.IsHitTestVisible = $false; $hintText.VerticalAlignment = 'Center'; $hintText.Margin = '2,0,0,0'
    $inner = New-Object Windows.Controls.Grid
    [void]$inner.Children.Add($hintText); [void]$inner.Children.Add($Box)
    $row = New-Object Windows.Controls.DockPanel
    if ($Prefix) {
        $pre = New-MenuText $Prefix 16 $P.muted 'Normal' 'NoWrap'; $pre.VerticalAlignment = 'Center'
        [Windows.Controls.DockPanel]::SetDock($pre, 'Left'); [void]$row.Children.Add($pre)
    }
    [void]$row.Children.Add($inner)
    $field = New-MenuBorder $row '16,0' 12 $P.boxBg $P.line
    $field.Height = 48; $field.Margin = '0,0,0,10'; $field.Cursor = 'IBeam'
    # The handlers run after this function has returned: they find the field and the box through Tag, not this function's variables.
    $field.Tag = $Box; $Box.Tag = $field
    $field.Add_MouseLeftButtonDown({ param($s, $e) [void]$s.Tag.Focus() })
    $Box.Add_GotKeyboardFocus({ param($s, $e) $s.Tag.BorderBrush = $P.selLine; $s.Tag.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ Color = (C '#86CBFF'); BlurRadius = 12; ShadowDepth = 0; Opacity = 0.35 } })
    $Box.Add_LostKeyboardFocus({ param($s, $e) $s.Tag.BorderBrush = $P.line; $s.Tag.Effect = $null })
    return @{ field = $field; hint = $hintText; prefix = $pre }
}

function New-ConnectStep([string] $Title, [string] $Text) {
    # A numbered card: the icon (swapped as the step goes), its title and line, then the step's own controls in body.
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 44 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    $icon = New-Object Windows.Controls.Border -Property @{ VerticalAlignment = 'Top'; HorizontalAlignment = 'Left'; Margin = '0,2,0,0' }
    [void]$g.Children.Add($icon)
    $body = New-Object Windows.Controls.StackPanel
    [void]$body.Children.Add((New-MenuText $Title 18.5 $P.ink))
    $line = New-MenuText $Text 14.5 $P.muted; $line.Margin = '0,4,0,14'; $line.LineHeight = 21
    [void]$body.Children.Add($line)
    [Windows.Controls.Grid]::SetColumn($body, 1); [void]$g.Children.Add($body)
    $card = New-MenuBorder $g '22,18,24,18' 16 $P.glass $P.line
    $card.Margin = '0,14,0,0'
    return @{ card = $card; icon = $icon; body = $body; kind = '' }
}

function New-ConnectStatus {
    # Beside a button in a DockPanel: the text takes the rest of the card's width and wraps there (it ran off the card at 1024x768).
    $sp = New-Object Windows.Controls.DockPanel -Property @{ VerticalAlignment = 'Center'; Margin = '18,0,0,0'; LastChildFill = $true }
    $dot = New-Object Windows.Shapes.Ellipse -Property @{ Width = 8; Height = 8; Margin = '0,0,9,0'; VerticalAlignment = 'Center' }
    [Windows.Controls.DockPanel]::SetDock($dot, 'Left')
    $txt = New-MenuText '' 14.5 $P.muted 'Normal' 'Wrap'; $txt.VerticalAlignment = 'Center'
    [void]$sp.Children.Add($dot); [void]$sp.Children.Add($txt)
    return @{ panel = $sp; dot = $dot; text = $txt }
}

function Initialize-ConnectView {
    $cx = $script:cx
    if ($cx.built) { return }
    $cx.panel = New-Object Windows.Controls.StackPanel -Property @{ Width = 600; Margin = '0,14,0,0'; Visibility = 'Collapsed' }
    # Step 1: the VPN.
    $cx.s1 = New-ConnectStep 'Connect to the company VPN' 'Open Cisco Secure Client and connect the way you do every day.'
    $r1 = New-Object Windows.Controls.DockPanel -Property @{ LastChildFill = $true }
    $cx.vpnButton = New-ConnectButton 'Open Cisco Secure Client'
    [Windows.Controls.DockPanel]::SetDock($cx.vpnButton, 'Left')
    $cx.vpnButton.Add_MouseLeftButtonUp({ try { Open-ConnectVpn } catch { Write-ViewerError $_ } })
    $cx.vpnStatus = New-ConnectStatus
    [void]$r1.Children.Add($cx.vpnButton); [void]$r1.Children.Add($cx.vpnStatus.panel)
    [void]$cx.s1.body.Children.Add($r1)
    # Step 2: the one sign-in.
    $cx.s2 = New-ConnectStep 'Sign in once with your company account' 'Your work user name and password. Windows checks them over the VPN; Nimbus never keeps your password.'
    $cx.user = New-Object Windows.Controls.TextBox
    $cx.userField = New-ConnectInput $cx.user 'user name' 'DOMAIN\'
    $cx.pass = New-Object Windows.Controls.PasswordBox
    $cx.passField = New-ConnectInput $cx.pass 'password' $null
    $cx.user.Add_TextChanged({ try { Update-ConnectHints } catch { Write-ViewerError $_ } })
    $cx.pass.Add_PasswordChanged({ try { Update-ConnectHints } catch { Write-ViewerError $_ } })
    $cx.user.Add_KeyDown({ param($s, $e) if ($e.Key -eq 'Return') { [void]$script:cx.pass.Focus(); $e.Handled = $true } })
    $cx.pass.Add_KeyDown({ param($s, $e) if ($e.Key -eq 'Return') { $e.Handled = $true; try { Invoke-ConnectSignIn } catch { Write-ViewerError $_ } } })
    [void]$cx.s2.body.Children.Add($cx.userField.field); [void]$cx.s2.body.Children.Add($cx.passField.field)
    $r2 = New-Object Windows.Controls.DockPanel -Property @{ LastChildFill = $true; Margin = '0,4,0,0' }
    $cx.signButton = New-ConnectButton 'Sign in'
    [Windows.Controls.DockPanel]::SetDock($cx.signButton, 'Left')
    $cx.signButton.Add_MouseLeftButtonUp({ try { Invoke-ConnectSignIn } catch { Write-ViewerError $_ } })
    $cx.signStatus = New-ConnectStatus
    [void]$r2.Children.Add($cx.signButton); [void]$r2.Children.Add($cx.signStatus.panel)
    [void]$cx.s2.body.Children.Add($r2)
    [void]$cx.panel.Children.Add($cx.s1.card); [void]$cx.panel.Children.Add($cx.s2.card)
    # Under the title and its sentence, where the ring is on the other screens.
    [void]$ui.Detail.Parent.Children.Add($cx.panel)
    $cx.timer = New-Object Windows.Threading.DispatcherTimer
    $cx.timer.Interval = [TimeSpan]::FromMilliseconds(400)
    $cx.timer.Add_Tick({ try { Step-Connect } catch { Write-ViewerError $_ } })
    # The window helpers, built once when the screen first shows (a second or two; the button works without them, less well).
    if (-not $RenderTo -and -not ('NimbusConnectWindows' -as [type])) {
        try { Add-Type -TypeDefinition $script:cxWindowsCode -ErrorAction Stop } catch { Write-ViewerError $_; Write-ConnectNote "The window helpers could not be built: $($_.Exception.Message)" }
    }
    # The watchdog: when this screen stops responding, and what it was doing, on the job timeline.
    if (-not $RenderTo -and ('NimbusConnectWatch' -as [type])) {
        try { [NimbusConnectWatch]::Start((New-Object Windows.Interop.WindowInteropHelper $window).Handle, "$StateFile.connectlog") } catch { Write-ViewerError $_ }
    }
    # The notification area for Secure Client's icon: only on a device, as the setup account, and only where there is none.
    if ($env:USERNAME -eq 'NimbusSetup' -and -not ($Demo -or $Windowed -or $RecordTo) -and ('NimbusConnectTray' -as [type])) {
        try { Write-ConnectNote $(if ([NimbusConnectTray]::Start()) { 'Notification area for this session started' } else { 'Notification area not started (one exists, or it could not be made)' }) }
        catch { Write-ViewerError $_ }
    }
    # The sign-in's runspace opens now, in the background, so Sign in starts at once.
    if (-not $RenderTo) { try { [void](Open-SplashWork 'connect-sign') } catch { Write-ViewerError $_ } }
    $cx.built = $true
}
#endregion

#region Show
function Set-ConnectIcon($Step, [string] $Kind, [string] $N) {
    if ($Step.kind -eq $Kind) { return }
    $old = $Step.kind; $Step.kind = $Kind
    $Step.icon.Child = New-GateIcon $Kind $N
    if ($old) { Show-Pop $Step.icon.Child }
}

function Set-ConnectStatus($Status, [string] $Text, $Dot) {
    $Status.text.Text = $Text
    $Status.dot.Visibility = $(if ($Dot) { 'Visible' } else { 'Collapsed' })
    if ($Dot) { $Status.dot.Fill = $Dot }
    $Status.text.Foreground = $(if ($Dot -eq $P.warn) { $P.warnInk } else { $P.muted })
}

function Update-ConnectHints {
    $cx = $script:cx
    $cx.userField.hint.Visibility = $(if ($cx.user.Text) { 'Hidden' } else { 'Visible' })
    $cx.passField.hint.Visibility = $(if ($cx.pass.SecurePassword.Length) { 'Hidden' } else { 'Visible' })
    # Typing DOMAIN\ or an email address yourself takes the place of the domain in front.
    $own = $cx.user.Text.Contains('\') -or $cx.user.Text.Contains('@')
    if ($cx.userField.prefix) { $cx.userField.prefix.Visibility = $(if ($own) { 'Collapsed' } else { 'Visible' }) }
}

function Update-ConnectView {
    $cx = $script:cx
    $dc = $cx.dc -or $cx.preview -eq 'connected'
    if ($cx.done) { Set-ConnectIcon $cx.s1 'ok' '1' }
    else { Set-ConnectIcon $cx.s1 $(if ($dc) { 'ok' } else { 'num' }) '1' }
    if ($dc) { Set-ConnectStatus $cx.vpnStatus 'Connected to the company network' $P.ok }
    elseif ($cx.vpnNote) { Set-ConnectStatus $cx.vpnStatus $cx.vpnNote $(if ($cx.vpnBad) { $P.warn } else { $P.accent }) }
    else { Set-ConnectStatus $cx.vpnStatus 'Not connected yet' $P.ghost }
    $cx.s1.card.BorderBrush = $(if (-not $dc -and -not $cx.done) { $P.selLine } else { $P.line })
    $cx.s2.card.BorderBrush = $(if ($dc -and -not $cx.done) { $P.selLine } else { $P.line })
    $cx.s2.card.Opacity = $(if ($dc -or $cx.done -or $cx.busy) { 1 } else { 0.62 })
    if ($cx.done) {
        Set-ConnectIcon $cx.s2 'ok' '2'
        Set-ConnectStatus $cx.signStatus 'Signed in. Windows remembers it now.' $P.ok
    }
    elseif ($cx.busy -or $cx.waiting) {
        Set-ConnectIcon $cx.s2 'run' '2'
        Set-ConnectStatus $cx.signStatus 'Checking your account with the company network. This can take a minute.' $null
    }
    else {
        Set-ConnectIcon $cx.s2 $(if ($cx.error) { 'bad' } else { 'num' }) '2'
        if ($cx.error) { Set-ConnectStatus $cx.signStatus $cx.error $P.warn } else { Set-ConnectStatus $cx.signStatus '' $null }
    }
    $free = -not ($cx.busy -or $cx.waiting -or $cx.done)
    $cx.signButton.IsEnabled = $free; $cx.user.IsEnabled = $free; $cx.pass.IsEnabled = $free
    $cx.vpnButton.IsEnabled = -not $cx.done
    Update-ConnectHints
}

function Show-ConnectLayout([bool] $On) {
    # The connect screen takes the menu's narrower side columns, so its two steps fit beside the device and the ready check.
    $cx = $script:cx
    $cols = $ui.MainGrid.ColumnDefinitions
    if ($On) { $w = 340, 36, 36, 300 } else { $w = 360, 40, 40, 400 }
    $cols[0].Width = $w[0]; $cols[1].Width = $w[1]; $cols[3].Width = $w[2]; $cols[4].Width = $w[3]
    $cx.panel.Visibility = $(if ($On) { 'Visible' } else { 'Collapsed' })
    if ($On) {
        $ui.RingWrap.Visibility = 'Collapsed'; $ui.ClaimBox.Visibility = 'Collapsed'
        # Cisco Secure Client and its Microsoft sign-in open over the screen, so it stops staying on top.
        if ($null -eq $cx.topmost) { $cx.topmost = $window.Topmost }
        $window.Topmost = $false
        Show-Fresh $cx.panel 10 0.6
        if (-not $RenderTo) { Start-ConnectDomainCheck; $cx.timer.Start() }
    }
    else {
        if ($null -ne $cx.topmost) { $window.Topmost = $cx.topmost; $cx.topmost = $null }
        $cx.timer.Stop()
        if ($cx.dcSync) { $cx.dcSync.stop = $true; $cx.dcSync = $null }
    }
}

function Start-ConnectDomainCheck {
    # The domain check's loop (and Secure Client's windows), for as long as this screen shows: started here, read by Step-Connect.
    $cx = $script:cx
    $cx.dcSync = [hashtable]::Synchronized(@{ stop = $false; n = 0; dc = $false; error = ''; vpnShown = -1
        domain = [string]$script:state.connect.domain; vpnExe = [string]$script:state.connect.vpnUi; check = $script:cxDcScript.ToString()
        session = [Diagnostics.Process]::GetCurrentProcess().SessionId; windows = $(if ('NimbusConnectWindows' -as [type]) { [NimbusConnectWindows] } else { $null }) })
    $cx.dcSeen = 0; $cx.vpnSeen = -1
    [void](Start-SplashWork 'connect-dc' $script:cxDcLoop $cx.dcSync)
}

function Set-ConnectFocus([string] $Why, [switch] $IfFree) {
    <# The VPN came up, or Secure Client's window went away: this screen comes to the front with the keyboard in the user name box
       (test VM, 2026-11-12: after the VPN connected the box took one letter, then nothing). Not while a sign-in runs or after it,
       and never away from a box the person is typing in here. -IfFree (Secure Client's window closed): only when no other program
       has the foreground, so a sign-in window of the VPN's own (SAML) keeps the keyboard. #>
    $cx = $script:cx
    if ($RenderTo -or -not $cx.built -or $cx.done -or $cx.busy -or $cx.waiting) { return }
    if ($window.IsActive -and ($cx.user.IsKeyboardFocusWithin -or $cx.pass.IsKeyboardFocusWithin)) { return }
    if ($IfFree -and ('NimbusConnectWindows' -as [type])) {
        $fg = 0; try { $fg = [NimbusConnectWindows]::ForegroundPid() } catch { }
        $vpnName = [IO.Path]::GetFileNameWithoutExtension([string]$script:state.connect.vpnUi)
        if ($fg -and $fg -ne $PID -and (Get-Process -Id $fg -ErrorAction SilentlyContinue).ProcessName -ne $vpnName) { return }
    }
    $front = $true
    if ('NimbusConnectWindows' -as [type]) {
        try { $front = [NimbusConnectWindows]::Front((New-Object Windows.Interop.WindowInteropHelper $window).Handle) } catch { Write-ViewerError $_ }
    }
    [void]$window.Activate(); [void]$window.Focus()
    [void][Windows.Input.Keyboard]::Focus($cx.user); [void]$cx.user.Focus()
    $cx.user.CaretIndex = $cx.user.Text.Length
    Write-ConnectNote "This screen came to the front with the keyboard in the user name ($Why)$(if (-not $front) { '; Windows kept another window in front' })"
}

function Apply-ConnectState($s) {
    # Called by Apply-State on every state: shows or hides the connect screen, and takes first boot's answer to a sign-in.
    $cx = $script:cx
    $on = [string]$s.state -eq 'connect'
    if (-not $on) { if ($cx.shown) { Show-ConnectLayout $false; $cx.shown = $false }; return }
    Set-ConnectActivity 'drawing the screen'
    Initialize-ConnectView
    $netbios = $(if ($s.connect.netbios) { [string]$s.connect.netbios } else { 'DOMAIN' })
    if ($cx.userField.prefix) { $cx.userField.prefix.Text = "$netbios\" }
    if ($RenderTo -and $s.connectPreview) { $cx.preview = [string]$s.connectPreview; if ($cx.preview -eq 'error') { $cx.error = Get-ConnectSignInError 'The user name or password is incorrect.' } }
    if ($cx.waiting -and $null -ne $s.connect.answer -and [long]$s.connect.answer -ge $cx.n) {
        $cx.waiting = $false
        $cx.error = [string]$s.connect.error
        if ($cx.error) { $cx.pass.Clear(); [void]$cx.pass.Focus() }
    }
    if (-not $cx.shown) { Show-ConnectLayout $true; $cx.shown = $true }
    Update-ConnectView
}
#endregion

#region Act
# Secure Client lives in the notification area, and this session has none (no Explorer): its window can start hidden, minimized or
# behind this screen (IMG0001127, Nick: "the open cisco secure client button doesnt work"). These show the titled windows of its
# processes and bring them forward.
$script:cxWindowsCode = @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Text.RegularExpressions;
public static class NimbusConnectWindows {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    static List<IntPtr> Windows(int[] pids, string titlePattern, List<string> found) {
        var ids = new List<uint>(); foreach (var p in pids) ids.Add((uint)p);
        var rx = new Regex(titlePattern, RegexOptions.IgnoreCase); var hits = new List<IntPtr>();
        EnumWindows((h, l) => {
            uint pid; GetWindowThreadProcessId(h, out pid);
            // Owned windows count too: a program's main window can have a hidden owner (Windows Forms does that for windows
            // without a taskbar button), and Secure Client's may.
            if (!ids.Contains(pid)) return true;
            var sb = new StringBuilder(256); GetWindowText(h, sb, 256); var t = sb.ToString();
            if (t.Length == 0 || !rx.IsMatch(t)) return true;
            RECT r; GetWindowRect(h, out r);
            found.Add(t + " (" + (!IsWindowVisible(h) ? "hidden" : IsIconic(h) ? "minimized" : "visible") + ", " + (r.Right - r.Left) + "x" + (r.Bottom - r.Top) + " at " + r.Left + "," + r.Top + ")"); hits.Add(h);
            return true;
        }, IntPtr.Zero);
        return hits;
    }
    // "title (visible|hidden|minimized, WxH at X,Y)" for each top-level, unowned window of these processes whose title matches,
    // empty when there is none; with show, each is also shown (SW_RESTORE) and brought forward.
    public static string[] Find(int[] pids, string titlePattern, bool show) {
        var found = new List<string>(); var hits = Windows(pids, titlePattern, found);
        if (show) foreach (var h in hits) { ShowWindow(h, 9); SetForegroundWindow(h); }
        return found.ToArray();
    }
    public static string[] Show(int[] pids, string titlePattern) { return Find(pids, titlePattern, true); }
    // Brings each visible matching window in front of this screen and onto the screen (IMG0001130: "visible" by Windows' account,
    // yet nowhere to be seen): one that lies off the screen is centred, then it goes to the top (above even this screen for a moment,
    // then back to normal, so it stays in front without being always on top) and takes the keyboard. Never waits on that program
    // (asynchronous moves). Returns where each window was and whether it was moved.
    public static string[] Raise(int[] pids, string titlePattern) {
        var found = new List<string>(); var hits = Windows(pids, titlePattern, found); var said = new List<string>();
        int sw = GetSystemMetrics(0), sh = GetSystemMetrics(1);
        for (int i = 0; i < hits.Count; i++) {
            var h = hits[i];
            if (!IsWindowVisible(h)) continue;
            if (IsIconic(h)) ShowWindow(h, 9);
            RECT r; GetWindowRect(h, out r); int w = r.Right - r.Left, ht = r.Bottom - r.Top;
            if (w < 40 || ht < 40) continue;
            bool off = r.Left < 0 || r.Top < 0 || r.Right > sw || r.Bottom > sh;
            uint flags = 0x0001 | 0x0040 | 0x4000 | (off ? 0u : 0x0002u);
            SetWindowPos(h, new IntPtr(-1), Math.Max(0, (sw - w) / 2), Math.Max(0, (sh - ht) / 2), 0, 0, flags);
            SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);
            SetForegroundWindow(h);
            said.Add(found[i] + (off ? " moved onto the screen" : "") + " brought to the front");
        }
        return said.ToArray();
    }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint attach, uint to, bool on);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    // This screen's own window to the front with the keyboard (after the VPN connects, or Secure Client hides): above every window
    // for a moment, then back to normal, and the foreground taken while sharing the input of whoever has it (Windows gives the
    // foreground only to the program the last input went to). Never attaches to a window that does not respond. True when this
    // window has the foreground.
    public static bool Front(IntPtr h) {
        if (h == IntPtr.Zero) return false;
        if (IsIconic(h)) ShowWindow(h, 9);
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);
        SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);
        IntPtr fg = GetForegroundWindow();
        if (fg == h) return true;
        uint pid; uint other = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out pid);
        uint me = GetCurrentThreadId();
        bool attached = other != 0 && other != me && !IsHungAppWindow(fg) && AttachThreadInput(me, other, true);
        try { BringWindowToTop(h); SetForegroundWindow(h); }
        finally { if (attached) AttachThreadInput(me, other, false); }
        return GetForegroundWindow() == h;
    }
    // The process whose window has the foreground (0: none).
    public static int ForegroundPid() {
        IntPtr fg = GetForegroundWindow(); if (fg == IntPtr.Zero) return 0;
        uint pid; GetWindowThreadProcessId(fg, out pid); return (int)pid;
    }
}

// A notification area for a session without Explorer (IMG0001128, Nick: "It opens then disappears"): Secure Client opens its
// window, finds no notification area for its icon and hides again. Programs add icons with Shell_NotifyIcon, which hands them to
// the window of class Shell_TrayWnd (as alternative Windows shells do it); this is that window, made only where none exists, and
// Click does what a click on a program's icon does.
public static class NimbusConnectTray {
    delegate IntPtr WndProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct WNDCLASSEX { public uint cbSize; public uint style; public WndProc lpfnWndProc; public int cbClsExtra; public int cbWndExtra; public IntPtr hInstance;
        public IntPtr hIcon; public IntPtr hCursor; public IntPtr hbrBackground; public string lpszMenuName; public string lpszClassName; public IntPtr hIconSm; }
    [StructLayout(LayoutKind.Sequential)] struct COPYDATASTRUCT { public IntPtr dwData; public uint cbData; public IntPtr lpData; }
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern ushort RegisterClassEx(ref WNDCLASSEX c);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateWindowEx(uint ex, string cls, string name, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
    [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int x; public int y; }
    [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint min, uint max);
    [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
    class Icon { public IntPtr Owner; public uint Id; public uint Callback; public uint Version; public string Tip = ""; public uint Pid; }
    static readonly List<Icon> icons = new List<Icon>();
    static WndProc proc; static volatile IntPtr hwnd;
    public static volatile bool InHandler;
    public static bool Running { get { return hwnd != IntPtr.Zero; } }
    // Makes the window on a thread of its own with its own message loop, never the screen's: whatever programs do to the
    // notification area cannot freeze the screen (IMG0001129: it stopped responding once the VPN connected). Then asks running
    // programs to add their icons again (TaskbarCreated, as when Explorer starts). False when a notification area exists already,
    // or it could not be made.
    public static bool Start() {
        if (hwnd != IntPtr.Zero) return true;
        if (FindWindow("Shell_TrayWnd", null) != IntPtr.Zero) return false;
        var ready = new System.Threading.ManualResetEvent(false);
        var t = new System.Threading.Thread(() => {
            try {
                proc = Handle;
                var wc = new WNDCLASSEX(); wc.cbSize = (uint)Marshal.SizeOf(typeof(WNDCLASSEX)); wc.lpfnWndProc = proc; wc.hInstance = GetModuleHandle(null); wc.lpszClassName = "Shell_TrayWnd";
                // Where a taskbar normally is, along the bottom of the screen (hidden, never drawn): programs place their windows
                // beside the taskbar, and a size-0 one in the top corner put Secure Client's off the screen (IMG0001130).
                int sw = GetSystemMetrics(0), sh = GetSystemMetrics(1);
                if (RegisterClassEx(ref wc) != 0) hwnd = CreateWindowEx(0x80, "Shell_TrayWnd", "", 0x80000000, 0, sh - 48, sw, 48, IntPtr.Zero, IntPtr.Zero, wc.hInstance, IntPtr.Zero);
            } catch { }
            ready.Set();
            if (hwnd == IntPtr.Zero) return;
            PostMessage((IntPtr)0xffff, RegisterWindowMessage("TaskbarCreated"), IntPtr.Zero, IntPtr.Zero);
            MSG m; while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
        });
        t.IsBackground = true; t.SetApartmentState(System.Threading.ApartmentState.STA); t.Start();
        ready.WaitOne(5000);
        return hwnd != IntPtr.Zero;
    }
    static IntPtr Handle(IntPtr h, uint m, IntPtr w, IntPtr l) {
        if (m == 0x004A) {
            InHandler = true;
            try {
                var cds = (COPYDATASTRUCT)Marshal.PtrToStructure(l, typeof(COPYDATASTRUCT));
                if (cds.dwData == (IntPtr)1 && cds.cbData >= 32) { lock (icons) Take(cds.lpData, (int)cds.cbData); return (IntPtr)1; }
            } catch { }
            finally { InHandler = false; }
            return IntPtr.Zero;
        }
        return DefWindowProc(h, m, w, l);
    }
    // The tray message: a signature (0x34753423), NIM_ADD (0), NIM_MODIFY (1), NIM_DELETE (2) or NIM_SETVERSION (4), then
    // NOTIFYICONDATA in its 32-bit handle layout: hWnd at 12, uID 16, uFlags 20, uCallbackMessage 24, szTip 32, uVersion 808.
    static void Take(IntPtr p, int n) {
        if (Marshal.ReadInt32(p, 0) != 0x34753423) return;
        int msg = Marshal.ReadInt32(p, 4);
        var owner = new IntPtr(Marshal.ReadInt32(p, 12)); uint id = (uint)Marshal.ReadInt32(p, 16); uint flags = (uint)Marshal.ReadInt32(p, 20);
        Icon ic = icons.Find(i => i.Owner == owner && i.Id == id);
        if (msg == 2) { if (ic != null) icons.Remove(ic); return; }
        if (ic == null) { if (msg != 0 && msg != 1 && msg != 4) return; ic = new Icon(); ic.Owner = owner; ic.Id = id; uint pid; GetWindowThreadProcessId(owner, out pid); ic.Pid = pid; icons.Add(ic); }
        if ((flags & 1) != 0) ic.Callback = (uint)Marshal.ReadInt32(p, 24);
        if ((flags & 4) != 0 && n >= 288) ic.Tip = Marshal.PtrToStringUni(new IntPtr(p.ToInt64() + 32)) ?? "";
        if (msg == 4 && n >= 812) ic.Version = (uint)Marshal.ReadInt32(p, 808);
    }
    // A left click (double: a double click) on the icons of these processes, as Explorer sends it: button down and up, and
    // NIN_SELECT for version 4 icons (event in the low word, icon id in the high word, the place in wParam). Returns how many.
    public static int Click(int[] pids, bool twice) {
        int n = 0; int x = GetSystemMetrics(0) / 2, y = GetSystemMetrics(1) / 2;
        Icon[] all; lock (icons) all = icons.ToArray();
        foreach (var ic in all) {
            if (Array.IndexOf(pids, (int)ic.Pid) < 0 || ic.Callback == 0) continue;
            AllowSetForegroundWindow((int)ic.Pid);
            uint[] events = twice ? new uint[] { 0x0203, 0x0202 } : (ic.Version >= 4 ? new uint[] { 0x0201, 0x0202, 0x0400 } : new uint[] { 0x0201, 0x0202 });
            foreach (var ev in events) {
                if (ic.Version >= 4) PostMessage(ic.Owner, ic.Callback, new IntPtr((y << 16) | (x & 0xffff)), new IntPtr((int)((ic.Id << 16) | ev)));
                else PostMessage(ic.Owner, ic.Callback, new IntPtr((int)ic.Id), new IntPtr((int)ev));
            }
            n++;
        }
        return n;
    }
    public static string[] Icons() { var r = new List<string>(); lock (icons) foreach (var i in icons) r.Add("process " + i.Pid + " icon " + i.Id + " v" + i.Version + (i.Callback == 0 ? " no callback" : "") + (i.Tip.Length > 0 ? " '" + i.Tip + "'" : "")); return r.ToArray(); }
}

// A watchdog on a thread of its own (IMG0001129: the screen stopped responding once the VPN connected, and nothing said why):
// when Windows counts the screen's window as hung (no messages handled for 5 s) and when it responds again, a note for first boot
// (the job timeline) with what the screen was doing (Activity, set by the screen as it works).
public static class NimbusConnectWatch {
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    public static volatile string Activity = "";
    static System.Threading.Timer timer; static DateTime hungSince = DateTime.MinValue;
    public static void Start(IntPtr window, string noteFile) {
        if (timer != null || window == IntPtr.Zero) return;
        timer = new System.Threading.Timer(o => {
            try {
                bool hung = IsHungAppWindow(window);
                if (hung && hungSince == DateTime.MinValue) { hungSince = DateTime.Now; Note(noteFile, "! The connect screen stopped responding (doing: " + Activity + (NimbusConnectTray.InHandler ? "; in the notification area" : "") + ")"); }
                else if (!hung && hungSince != DateTime.MinValue) { Note(noteFile, "! The connect screen responds again after " + (int)(DateTime.Now - hungSince).TotalSeconds + " s (doing: " + Activity + ")"); hungSince = DateTime.MinValue; }
            } catch { }
        }, null, 1000, 1000);
    }
    static void Note(string f, string t) { try { System.IO.File.AppendAllText(f, DateTime.Now.ToString("HH:mm:ss") + " " + t + Environment.NewLine); } catch { } }
}
'@

function Set-ConnectActivity([string] $Text) {
    # What the screen is doing now, for the watchdog's note if it stops responding.
    if ('NimbusConnectWatch' -as [type]) { [NimbusConnectWatch]::Activity = $Text }
}

function Write-ConnectNote([string] $Text) {
    # A line for first boot's log (and, starting with "!", for the job's timeline): what happened on this screen. Never a password.
    try { Add-Content -LiteralPath "$StateFile.connectlog" -Value ('{0} {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text) -Encoding UTF8 } catch { }
}

function Get-ConnectVpnProcesses([string] $Exe) {
    $mySession = [Diagnostics.Process]::GetCurrentProcess().SessionId
    @(Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($Exe)) -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $mySession })
}

function Open-ConnectVpn {
    # Secure Client's own window, as the setup account. Only a program under Program Files, as first boot found it. Step-Connect then
    # finds its window and brings it forward, or says why not.
    $cx = $script:cx
    Set-ConnectActivity 'opening Secure Client'
    $exe = [string]$script:state.connect.vpnUi
    $ok = $exe -and $exe.EndsWith('.exe', [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $exe) -and
        (@($env:ProgramFiles, ${env:ProgramFiles(x86)}) | Where-Object { $_ -and $exe.StartsWith($_ + '\', [StringComparison]::OrdinalIgnoreCase) }).Count
    if (-not $ok) { $cx.vpnNote = 'Cisco Secure Client was not found on this laptop. Contact IT.'; $cx.vpnBad = $true; Write-ConnectNote "! Cisco Secure Client not found ($exe)"; Update-ConnectView; return }
    $running = @(Get-ConnectVpnProcesses $exe)
    # Already running (in this screen's notification area): its icon is clicked instead of starting a second copy.
    $p = $(if ($running.Count) { $null } else { Start-Process -FilePath $exe -PassThru })
    $cx.vpnLaunch = @{ exe = $exe; proc = $p; at = Get-Date; tries = 0; clicked = $null; twice = $false; forced = $false }
    $cx.vpnWatch = $null
    $cx.vpnNote = 'Opening Cisco Secure Client...'; $cx.vpnBad = $false
    Write-ConnectNote $(if ($p) { "Started $([IO.Path]::GetFileName($exe)) (process $($p.Id))" } else { "$([IO.Path]::GetFileName($exe)) already running (process $(@($running | ForEach-Object { $_.Id }) -join ', '))" })
    Update-ConnectView
}

function Step-ConnectVpnWindow {
    # After the button, about once a second for up to 20 s: Secure Client's window open is the goal. Its notification icon is
    # clicked as soon as it has one (a double click 2 s later if that did not open it), and at 8 s its window is shown directly.
    $cx = $script:cx; $l = $cx.vpnLaunch
    if (-not $l) { return }
    $l.tries++
    $procs = @(Get-ConnectVpnProcesses $l.exe)
    $secs = [int]((Get-Date) - $l.at).TotalSeconds
    if (-not $procs.Count) {
        if (($l.proc -and $l.proc.HasExited) -or $secs -ge 15) {
            $code = $(try { $l.proc.ExitCode } catch { '?' })
            $cx.vpnNote = 'Cisco Secure Client closed right away. Try the button again; if it keeps closing, contact IT.'; $cx.vpnBad = $true
            Write-ConnectNote "! Cisco Secure Client closed right away (exit code $code after $secs s)"
            $cx.vpnLaunch = $null; Update-ConnectView
        }
        return
    }
    $ids = [int[]]@($procs | ForEach-Object { $_.Id })
    $pattern = 'Cisco|Secure Client|AnyConnect'
    $helper = [bool]('NimbusConnectWindows' -as [type])
    $states = @(); if ($helper) { try { $states = @([NimbusConnectWindows]::Find($ids, $pattern, $false)) } catch { Write-ViewerError $_ } }
    $tray = [bool]('NimbusConnectTray' -as [type]) -and [NimbusConnectTray]::Running
    $open = @($states | Where-Object { $_ -like '*(visible)' })
    if (-not $helper) {
        # Without the helpers (they could not be built): Windows' own idea of the main window counts.
        $open = @($procs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | ForEach-Object { "$($_.MainWindowTitle) (main window)" })
    }
    if ($open.Count) {
        $how = $(if ($l.forced) { 'shown directly' } elseif ($l.twice) { 'after a double click on its icon' } elseif ($l.clicked) { 'after a click on its icon' } else { 'by itself' })
        # Open by Windows' account is not enough (IMG0001130: "visible", yet Nick saw nothing): onto the screen and in front.
        $raised = @(); if ($helper) { try { $raised = @([NimbusConnectWindows]::Raise($ids, $pattern)) } catch { Write-ViewerError $_ } }
        $cx.vpnNote = 'Cisco Secure Client is open. Connect there, then come back here.'; $cx.vpnBad = $false
        Write-ConnectNote "! Cisco Secure Client window open after $secs s, $how`: $(if ($raised.Count) { $raised -join '; ' } else { $open -join '; ' })"
        # It hid its window again before (IMG0001128): watched for 15 s more, so the screen and IT hear of it.
        $cx.vpnWatch = @{ ids = $ids; until = (Get-Date).AddSeconds(15) }
        $cx.vpnLaunch = $null; Update-ConnectView
        return
    }
    if ($tray -and -not $l.clicked -and [NimbusConnectTray]::Click($ids, $false)) { $l.clicked = Get-Date; Write-ConnectNote "Clicked its notification icon: $([NimbusConnectTray]::Icons() -join '; ')"; return }
    if ($l.clicked -and -not $l.twice -and ((Get-Date) - $l.clicked).TotalSeconds -ge 2) { [void][NimbusConnectTray]::Click($ids, $true); $l.twice = $true; Write-ConnectNote 'Double-clicked its notification icon'; return }
    if ($helper -and -not $l.forced -and $secs -ge 8) { $l.forced = $true; $shown = @([NimbusConnectWindows]::Show($ids, $pattern)); Write-ConnectNote "Showed its window directly: $($shown -join '; ')"; return }
    if ($secs -ge 20) {
        $cx.vpnNote = 'Cisco Secure Client started but showed no window. Try the button again, or contact IT.'; $cx.vpnBad = $true
        $icons = $(if ($tray) { [NimbusConnectTray]::Icons() -join '; ' } else { 'no notification area' })
        Write-ConnectNote "! Cisco Secure Client is running ($($procs.Count) process(es)) but showed no window after $secs s; windows: $($states -join '; '); icons: $icons"
        $cx.vpnLaunch = $null; Update-ConnectView
    }
}

function Step-ConnectVpnWatch {
    # For 15 s after Secure Client's window opened: did it hide again?
    $cx = $script:cx; $w = $cx.vpnWatch
    if (-not $w -or -not ('NimbusConnectWindows' -as [type])) { return }
    if ((Get-Date) -gt $w.until) { $cx.vpnWatch = $null; return }
    $states = @([NimbusConnectWindows]::Find($w.ids, 'Cisco|Secure Client|AnyConnect', $false))
    if ($states.Count -and -not @($states | Where-Object { $_ -like '*(visible)' }).Count) {
        $cx.vpnWatch = $null
        # Connected already: Secure Client hides its window once it is done, which is no fault.
        if (-not $cx.dc) {
            $cx.vpnNote = 'Cisco Secure Client closed its window again. Try the button again; if it keeps closing, contact IT.'; $cx.vpnBad = $true
            Write-ConnectNote "! Cisco Secure Client hid its window again: $($states -join '; ')"
        }
        Update-ConnectView
        Set-ConnectFocus "Secure Client's window closed" -IfFree
    }
}

function Invoke-ConnectSignIn {
    $cx = $script:cx
    if ($cx.busy -or $cx.waiting -or $cx.done) { return }
    Set-ConnectActivity 'starting the sign-in'
    $netbios = [string]$script:state.connect.netbios
    $account = Get-ConnectAccount $cx.user.Text $netbios
    if (-not $account) { $cx.error = 'Type your user name.'; Update-ConnectView; [void]$cx.user.Focus(); return }
    if (-not $cx.pass.SecurePassword.Length) { $cx.error = 'Type your password.'; Update-ConnectView; [void]$cx.pass.Focus(); return }
    $cx.cred = New-Object Management.Automation.PSCredential ($account, $cx.pass.SecurePassword)
    $cx.account = $account; $cx.error = ''; $cx.busy = $true
    $cx.signSync = [hashtable]::Synchronized(@{ stop = $false; done = $false; result = $null; cred = $cx.cred; script = $script:cxSignScript.ToString() })
    [void](Start-SplashWork 'connect-sign' $script:cxSignRun $cx.signSync)
    Update-ConnectView
}

function Send-ConnectResult([string] $Account) {
    # Milliseconds since 1970: only grows, also across a restart of this viewer (as the menu's input).
    $cx = $script:cx
    $cx.n = [math]::Max($cx.n + 1, [long](([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalMilliseconds))
    $file = "$StateFile.connect"
    [IO.File]::WriteAllText("$file.tmp", (@{ n = $cx.n; user = $Account } | ConvertTo-Json -Compress))
    # No backup: [NullString]::Value, as PowerShell 5.1 passes $null to .NET as '', which Replace refuses.
    if (Test-Path $file) { [IO.File]::Replace("$file.tmp", $file, [NullString]::Value) } else { [IO.File]::Move("$file.tmp", $file) }
}

function Step-Connect {
    # Twice and a half a second while the connect screen shows: the domain check in the background, and the sign-in's outcome.
    $cx = $script:cx
    if (-not $script:state -or [string]$script:state.state -ne 'connect') { return }
    $changed = $false
    # The setup session has no desktop, and it must not get one (laptop, 2026-10-25): an Explorer started from a dialog or a browser
    # download would become this session's desktop and taskbar, so it is closed. Only on a device, as the setup account itself.
    if ($env:USERNAME -eq 'NimbusSetup' -and -not ($Demo -or $Windowed -or $RecordTo) -and ((Get-Date) - $cx.guardAt).TotalSeconds -ge 2) {
        $cx.guardAt = Get-Date
        $mySession = [Diagnostics.Process]::GetCurrentProcess().SessionId
        Get-Process -Name explorer -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $mySession } | Stop-Process -Force -ErrorAction SilentlyContinue
    }
    # Secure Client's window after the button, about once a second; then whether it stays open.
    if ($cx.vpnLaunch -and ((Get-Date) - $cx.vpnLaunch.at).TotalMilliseconds -ge 1000 * ($cx.vpnLaunch.tries + 1)) { Set-ConnectActivity "looking for Secure Client's window"; Step-ConnectVpnWindow }
    elseif ($cx.vpnWatch -and ((Get-Date) - $cx.watchAt).TotalSeconds -ge 1) { $cx.watchAt = Get-Date; Set-ConnectActivity "watching Secure Client's window"; Step-ConnectVpnWatch }
    # Background work started or ended (the domain check's loop, the sign-in): never waits.
    Set-ConnectActivity 'checking the background work'
    Step-SplashWork
    # The domain check: only what its loop wrote (Start-ConnectDomainCheck); it is never run, started or ended here.
    $d = $cx.dcSync
    if ($d) {
        Set-ConnectActivity 'reading the domain check'
        $d.domain = [string]$script:state.connect.domain; $d.vpnExe = [string]$script:state.connect.vpnUi
        if ($d.n -ne $cx.dcSeen) {
            $cx.dcSeen = $d.n
            $dc = [bool]$d.dc
            if ($dc -ne $cx.dc) {
                $cx.dc = $dc; $changed = $true
                Write-ConnectNote $(if ($dc) { '! The company network answers (VPN connected)' } else { '! The company network stopped answering (VPN disconnected?)' })
                # Connected: this screen to the front, the keyboard in the user name (Secure Client is done with it now).
                if ($dc) { Set-ConnectFocus 'the VPN connected' }
            }
        }
        # Secure Client's window went away (connected, or closed): the keyboard comes back here.
        $shown = [int]$d.vpnShown
        if ($cx.vpnSeen -gt 0 -and $shown -eq 0) { Set-ConnectFocus "Secure Client's window closed" -IfFree }
        $cx.vpnSeen = $shown
    }
    Set-ConnectActivity 'waiting'
    $sg = $cx.signSync
    if ($sg -and ($sg.done -or $sg.failed)) {
        $res = $(if ($sg.done) { $sg.result } else { @{ ok = $false; error = 'The sign-in could not start on this laptop.' } })
        $cx.signSync = $null; $cx.busy = $false; $changed = $true
        # The password is not kept for anything else.
        try { $cx.cred.Password.Dispose() } catch { }
        $cx.cred = $null
        if ($res -and $res.ok) {
            # First boot checks Windows' record of it and moves on to Ready, or answers why not.
            $cx.waiting = $true; $cx.error = ''
            Send-ConnectResult $cx.account
        }
        else {
            $cx.error = Get-ConnectSignInError ([string]$res.error)
            $cx.pass.Clear(); [void]$cx.pass.Focus()
        }
    }
    if ($changed) { Update-ConnectView }
}
#endregion
