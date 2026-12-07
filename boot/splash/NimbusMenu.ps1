<#
    The bench menu screens (docs/mockups/nimbus-bench-menu.html v4, approved by Nick 2026-10-09; contract draft 5 in
    docs/11-boot-menu.md), dot-sourced by Show-NimbusSplash.ps1, so they share its $ui, $P and helpers.
      - state "menu": choose a task sequence, then check the device details (site, user files) and Erase and Install. The list is
        grouped (docs/mockups/nimbus-menu-groups.html, approved 2026-11-12): Windows 11, Windows 10, Other (an install with no or an
        unknown release label), then Not an install (the wipe flag only);
        a sequence carrying ServiceNow's confirm text asks "Are you sure?" at Start, and only a second Enter starts it.
        Above the list, whose tech code opened it (signedIn), or whose phone scan (signedIn.kind scan, contract draft 7).
      - state "code": enter the six-digit tech code from My Tech Code in ServiceNow.
    Keys stay here (moving, filtering and the site picker react at once); only a decision crosses to the bootstrap, as
    <StateFile>.input, written whole and swapped in: { n, action: start | code, ... }. The bootstrap answers through the
    state file (answer = n, error, errorView, or the next state). The tech code lives only in that input file.
#>

$script:m = @{ view = ''; sel = 0; filter = ''; siteIx = -1; typed = ''; sitePick = $false; keep = $false; focus = 0; digits = ''; confirm = ''; busy = $false; n = 0
    shownAt = $null; stateKey = ''; error = ''; errorView = ''; seqs = @(); chosen = $null; sure = $false
    # The list's place, kept across redraws (every key and click draws it again), and whether the chosen card must come into view.
    scroll = 0.0; reveal = $true }
# What the list shows around it (Update-MenuScrollCues): cards above and below, the pinned heading, the offset. For the render tests.
$script:menuCues = $null
$script:menuDrag = $null
# What the last frame drew, in order (headings, cards, the device card's Windows and Joins, the confirm card): for the render tests.
$script:menuDrawn = New-Object System.Collections.Generic.List[string]

# The grouped menu's colours (docs/mockups/nimbus-menu-groups.html, approved by Nick 2026-11-12: "Menus look good, build it").
$P.danger = B '#FF8A80'; $P.dangerInk = B '#FFC9C4'
$P.entraInk = B '#CBE8FF'; $P.entraBg = B '#2986CBFF'; $P.entraTag = B '#8C86CBFF'
$P.domainInk = B '#E2DBFF'; $P.domainBg = B '#2BB7A8FF'; $P.domainTag = B '#99B7A8FF'
$P.wipeTagBg = B '#21FF8A80'; $P.wipeTag = B '#8CFF8A80'; $P.wipeBg = B '#0DFF8A80'; $P.wipeOnBg = B '#1AFF8A80'; $P.wipeDot = B '#80FF8A80'
# The list's scroll bar and pinned heading (laptop (36a)): the panel's navy behind the heading, fading out below it.
$P.thumb = B '#5986CBFF'; $P.track = B '#0FFFFFFF'
$P.stickBg = New-Object Windows.Media.LinearGradientBrush
$P.stickBg.StartPoint = New-Object Windows.Point 0, 0; $P.stickBg.EndPoint = New-Object Windows.Point 0, 1
foreach ($stop in @(@('#F50A1633', 0.0), @('#EB0A1633', 0.7), @('#000A1633', 1.0))) { $P.stickBg.GradientStops.Add((New-Object Windows.Media.GradientStop (C $stop[0]), $stop[1])) }
$P.stickBg.Freeze()
function New-MenuWipeEdge([string] $Line) {
    # The wipe card's edge: 4 px of solid red down the left, the rest of the border a fainter red (one brush, so one Border).
    $br = New-Object Windows.Media.LinearGradientBrush
    $br.MappingMode = 'Absolute'; $br.StartPoint = New-Object Windows.Point 0, 0; $br.EndPoint = New-Object Windows.Point 4, 0
    foreach ($st in @(@('#FF8A80', 0.0), @('#FF8A80', 0.99), @($Line, 1.0))) { [void]$br.GradientStops.Add((New-Object Windows.Media.GradientStop (C $st[0]), $st[1])) }
    $br.Freeze()
    return $br
}
$P.wipeEdge = New-MenuWipeEdge '#73FF8A80'; $P.wipeEdgeOn = New-MenuWipeEdge '#B3FF8A80'

function New-MenuText([string] $Text, [double] $Size, $Brush, [string] $Weight = 'Normal', [string] $Wrap = 'Wrap') {
    $t = New-Object Windows.Controls.TextBlock -Property @{ Text = $Text; FontSize = $Size; Foreground = $Brush; FontWeight = $Weight; TextWrapping = $Wrap }
    return $t
}
function New-MenuBorder($Child, [string] $Pad = '14,12', [double] $Radius = 12, $Bg = $null, $Line = $null) {
    $b = New-Object Windows.Controls.Border -Property @{ CornerRadius = $Radius; BorderThickness = 1; Padding = $Pad; Child = $Child }
    $b.Background = if ($Bg) { $Bg } else { $P.boxBg }
    $b.BorderBrush = if ($Line) { $Line } else { $P.line }
    return $b
}
function New-MenuTag([string] $Text, $Ink = $P.muted, $Line = $P.line) {
    $b = New-MenuBorder (New-MenuText $Text 12.5 $Ink) '10,3' 999 $P.tagBg $Line
    $b.Margin = '0,0,8,0'
    return $b
}
function New-MenuKeys($Pairs) {
    # Key hints: a few keycaps, then what they do.
    $wp = New-Object Windows.Controls.WrapPanel
    foreach ($pair in $Pairs) {
        $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal'; Margin = '0,4,20,0' }
        foreach ($k in @($pair[0])) {
            $cap = New-MenuBorder (New-Object Windows.Controls.TextBlock -Property @{ Text = $k; FontSize = 12; FontWeight = 'SemiBold'; FontFamily = $Mono; Foreground = $P.ink }) '7,2' 6 $P.tagBg $P.line
            $cap.BorderThickness = '1,1,1,2'; $cap.Margin = '0,0,6,0'
            [void]$sp.Children.Add($cap)
        }
        [void]$sp.Children.Add((New-MenuText $pair[1] 14 $P.faint))
        [void]$wp.Children.Add($sp)
    }
    return $wp
}
#region The list's scrolling (laptop (36a))
$script:menuBarStyle = $null
function Get-MenuScrollBarStyle {
    # A slim scroll bar in the screen's colours: a thumb to drag, and the track above and below it pages the list on a click. WinPE's
    # plain theme would draw a grey bar with arrows; this one is drawn here, once.
    if ($script:menuBarStyle) { return $script:menuBarStyle }
    $thumb = $P.thumb.Color.ToString(); $track = $P.track.Color.ToString()
    $xaml = @"
<Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="ScrollBar">
  <Setter Property="Width" Value="18"/>
  <Setter Property="MinWidth" Value="18"/>
  <Setter Property="Template">
    <Setter.Value>
      <ControlTemplate TargetType="ScrollBar">
        <Border Background="$track" CornerRadius="6" Margin="8,2,0,12">
          <Track x:Name="PART_Track" IsDirectionReversed="True">
            <Track.DecreaseRepeatButton>
              <RepeatButton Command="ScrollBar.PageUpCommand" Focusable="False"><RepeatButton.Template><ControlTemplate TargetType="RepeatButton"><Border Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton>
            </Track.DecreaseRepeatButton>
            <Track.IncreaseRepeatButton>
              <RepeatButton Command="ScrollBar.PageDownCommand" Focusable="False"><RepeatButton.Template><ControlTemplate TargetType="RepeatButton"><Border Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton>
            </Track.IncreaseRepeatButton>
            <Track.Thumb>
              <Thumb Focusable="False" MinHeight="36"><Thumb.Template><ControlTemplate TargetType="Thumb"><Border Background="$thumb" CornerRadius="5"/></ControlTemplate></Thumb.Template></Thumb>
            </Track.Thumb>
          </Track>
        </Border>
      </ControlTemplate>
    </Setter.Value>
  </Setter>
</Style>
"@
    $script:menuBarStyle = [Windows.Markup.XamlReader]::Parse($xaml)
    return $script:menuBarStyle
}

function Get-MenuMoreText([int] $Above, [int] $Below) {
    # Under the list: how many cards are out of view, and which way a click pages (below first: that is where the list goes on).
    if ($Below -gt 0) { return @{ text = "$Below more below"; dir = 'down' } }
    if ($Above -gt 0) { return @{ text = "$Above more above"; dir = 'up' } }
    return @{ text = ''; dir = '' }
}

function New-MenuMore {
    # The "N more below" cue: a chevron and the words; a click (or tap) pages the list that way (Invoke-MenuClick, tag more:<dir>).
    $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
    $chev = New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse('M0,0 L5,5 L10,0'); Stroke = $P.accent; StrokeThickness = 2; Margin = '0,0,8,0'; VerticalAlignment = 'Center' }
    [void]$sp.Children.Add($chev)
    [void]$sp.Children.Add((New-MenuText '' 14 $P.muted 'SemiBold' 'NoWrap'))
    $b = New-MenuBorder $sp '12,5' 12 $P.boxBg $P.line
    $b.Margin = '16,4,0,0'; $b.VerticalAlignment = 'Top'; $b.Cursor = 'Hand'; $b.Visibility = 'Collapsed'; $b.Tag = 'more:down'
    return $b
}

function New-MenuStickyHead([string] $Group) {
    # The pinned heading: the group's name as its own heading says it, over the top of the list while its cards scroll by.
    $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
    $label = switch ($Group) { 'w10' { 'WINDOWS 10' } 'other' { 'OTHER' } 'wipe' { 'NOT AN INSTALL' } default { 'WINDOWS 11' } }
    Set-Spaced $sp $label 13 0.2 $(if ($Group -in 'w10', 'wipe') { $P.faint } else { $P.ink }) 'SemiBold'
    return $sp
}

function Update-MenuScrollCues($Sv) {
    <# After every scroll of the list: its place is kept (once it is laid out), "N more below" or "N more above" says what is out of view,
       the heading of the group whose cards are at the top is pinned there once its own heading has scrolled away, and PgUp/PgDn move by
       the cards that fit. #>
    $l = $script:menuList
    if (-not $l -or -not [object]::ReferenceEquals($l.sv, $Sv)) { return }
    if ($l.live) { $script:m.scroll = [double]$Sv.VerticalOffset }
    $off = [double]$Sv.VerticalOffset; $vh = [double]$Sv.ViewportHeight
    if (-not ($vh -gt 0)) { return }
    $above = 0; $below = 0; $inView = 0; $first = $null
    foreach ($c in $l.cards) {
        $y = $c.el.TranslatePoint((New-Object Windows.Point 0, 0), $l.rows).Y; $h = [double]$c.el.ActualHeight
        if ($y + $h -le $off + 6) { $above++ }
        elseif ($y -ge $off + $vh - 6) { $below++ }
        else { if (-not $first) { $first = $c }; if ($y -ge $off - 1 -and $y + $h -le $off + $vh + 1) { $inView++ } }
    }
    $l.page = [math]::Max(1, $inView - 1)
    $pin = ''
    if ($first) {
        $own = @($l.heads | Where-Object { $_.group -eq $first.group }) | Select-Object -First 1
        if ($own -and ($own.el.TranslatePoint((New-Object Windows.Point 0, 0), $l.rows).Y + 4) -lt $off) { $pin = [string]$first.group }
    }
    if ($pin) {
        if ($l.stickGroup -ne $pin) { $l.stick.Child = New-MenuStickyHead $pin; $l.stickGroup = $pin }
        $l.stick.Visibility = 'Visible'
    }
    else { $l.stick.Visibility = 'Collapsed'; $l.stickGroup = '' }
    $more = Get-MenuMoreText $above $below
    if ($more.text) {
        $l.more.Child.Children[1].Text = $more.text
        $l.more.Child.Children[0].Data = [Windows.Media.Geometry]::Parse($(if ($more.dir -eq 'up') { 'M0,5 L5,0 L10,5' } else { 'M0,0 L5,5 L10,0' }))
        $l.more.Tag = "more:$($more.dir)"; $l.more.Visibility = 'Visible'
    }
    else { $l.more.Visibility = 'Collapsed' }
    # What is on the screen, as WPF has it (the render tests read it): the cue, the pinned heading and the scroll bar.
    $script:menuCues = @{ above = $above; below = $below; stick = $pin; more = $more.text; scroll = [math]::Round($off); page = $l.page
        shown = @{ more = ($l.more.Visibility -eq 'Visible'); stick = ($l.stick.Visibility -eq 'Visible'); bar = ([string]$Sv.ComputedVerticalScrollBarVisibility -eq 'Visible') } }
}

function Move-MenuListScroll([double] $By) {
    # Scrolls the list by $By (the wheel, a page from the cue); the selection stays where it is. $false when no list is up.
    $l = $script:menuList
    if (-not $l -or $script:m.view -ne 'list') { return $false }
    $l.sv.ScrollToVerticalOffset([math]::Max(0, [math]::Min([double]$l.sv.ScrollableHeight, [double]$l.sv.VerticalOffset + $By)))
    return $true
}

function Get-MenuParent($El) {
    # The element a visual or a text run sits in (a click can land on a Run inside a TextBlock, which has no visual parent).
    if ($El -is [Windows.Media.Visual] -or $El -is [Windows.Media.Media3D.Visual3D]) { return [Windows.Media.VisualTreeHelper]::GetParent($El) }
    if ($El -is [Windows.DependencyObject]) { return [Windows.LogicalTreeHelper]::GetParent($El) }
    return $null
}

function Add-MenuListDrag($Sv) {
    # Press and drag the list to scroll it: a touchpad's click and move in the boot image, a mouse, a pen. A press that does not move
    # (8 px) stays a click on the card. The scroll bar drags its own way. A finger pans by itself (PanningMode).
    $Sv.Add_PreviewMouseLeftButtonDown({
        param($sender, $e)
        try {
            $script:menuDrag = $null
            for ($el = $e.OriginalSource; $el -and -not [object]::ReferenceEquals($el, $sender); $el = Get-MenuParent $el) {
                if ($el -is [Windows.Controls.Primitives.ScrollBar]) { return }
            }
            $script:menuDrag = @{ y = $e.GetPosition($sender).Y; off = [double]$sender.VerticalOffset; moving = $false }
        }
        catch { Write-ViewerError $_ }
    })
    $Sv.Add_PreviewMouseMove({
        param($sender, $e)
        try {
            $d = $script:menuDrag
            if (-not $d -or $e.LeftButton -ne 'Pressed') { return }
            $dy = $e.GetPosition($sender).Y - $d.y
            if (-not $d.moving -and [math]::Abs($dy) -lt 8) { return }
            if (-not $d.moving) { $d.moving = $true; [void]$sender.CaptureMouse() }
            $sender.ScrollToVerticalOffset([math]::Max(0, [math]::Min([double]$sender.ScrollableHeight, $d.off - $dy)))
            $e.Handled = $true
        }
        catch { Write-ViewerError $_ }
    })
    $Sv.Add_PreviewMouseLeftButtonUp({
        param($sender, $e)
        try {
            $d = $script:menuDrag; $script:menuDrag = $null
            # A drag is not a click: the card under the pointer is not picked.
            if ($d -and $d.moving) { $sender.ReleaseMouseCapture(); $e.Handled = $true }
        }
        catch { Write-ViewerError $_ }
    })
}
#endregion

function New-MenuNote([string] $Icon, [string] $Title, [string] $Text, [string] $Kind) {
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 40 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    $ic = New-Object Windows.Controls.Border -Property @{ Width = 22; Height = 22; CornerRadius = 11; VerticalAlignment = 'Top'; HorizontalAlignment = 'Left'; Margin = '0,1,0,0' }
    # 'ok' (the approved start-over mockup's went-back note): a green mark on a plain box.
    $ic.Background = switch ($Kind) { 'erase' { $P.warnIcBg } 'ok' { $P.okIcBg } default { $P.wasIcBg } }
    $ic.Child = New-Object Windows.Controls.TextBlock -Property @{ Text = $Icon; FontSize = 13; FontWeight = 'Bold'; HorizontalAlignment = 'Center'; VerticalAlignment = 'Center'
        Foreground = $(switch ($Kind) { 'erase' { $P.warn } 'ok' { $P.ok } default { $P.accent } }) }
    $sp = New-Object Windows.Controls.StackPanel
    [void]$sp.Children.Add((New-MenuText $Title 16 $P.ink 'SemiBold'))
    $t = New-MenuText $Text 14 $P.muted; $t.LineHeight = 20; $t.Margin = '0,4,0,0'
    [void]$sp.Children.Add($t)
    [Windows.Controls.Grid]::SetColumn($sp, 1)
    [void]$g.Children.Add($ic); [void]$g.Children.Add($sp)
    $b = New-MenuBorder $g '16,14' 14 $(switch ($Kind) { 'erase' { $P.eraseBg } 'ok' { $P.boxBg } default { $P.wasBg } }) $(switch ($Kind) { 'erase' { $P.eraseLine } 'ok' { $P.line } default { $P.wasLine } })
    return $b
}
function New-MenuMessage([string] $Text) {
    $t = New-MenuText $Text 15.5 $P.warnInk; $t.LineHeight = 23
    return (New-MenuBorder $t '16,14' 14 $P.msgBg $P.msgLine)
}

function Get-MenuSequences($s) {
    # The cards in the order the screen shows them (Up and Down follow it), narrowed by the filter: the name, the Windows release
    # (not a wipe's, it installs none) and the tag's words.
    $f = $script:m.filter.ToLowerInvariant()
    return @(Get-MenuOrdered $s.menu.sequences | Where-Object {
        -not $f -or ("$($_.name) $(if (-not $_.wipe) { $_.windows }) $(Get-MenuTagText $_)").ToLowerInvariant().Contains($f) })
}
# The groups (Nick, 2026-11-12: "I also keep selecting the wrong image like windows 10 because they are not clearly defined"):
# Windows 11 first, then Windows 10, then Other (an install whose release label is empty or not one of those), then the wipe below its
# own divider. From the menu data as ServiceNow sends it: wipe (the sequence runs a secure erase; the only way to the red card), then
# windows (its release label: "Windows 11 25H2", "Newest Windows 10").
function Get-MenuGroup($q) {
    if ($q.wipe) { return 'wipe' }
    $w = [string]$q.windows
    if ($w -match '\bWindows 10\b') { return 'w10' }
    if ($w -match '\bWindows 11\b') { return 'w11' }
    return 'other'
}
function Get-MenuOrdered($Seqs) {
    # ServiceNow's order inside each group (it sorts by name, which put Windows 10 first).
    $all = @(@($Seqs) | Where-Object { $_ })
    return @(foreach ($g in 'w11', 'w10', 'other', 'wipe') { $all | Where-Object { (Get-MenuGroup $_) -eq $g } })
}
# Cloud only or Domain joined at a glance (laptop, 2026-10-12: Nick runs more Hybrid than Entra-only sequences); every install has one.
function Get-MenuJoinKind($q) {
    if ($q.wipe) { return 'wipe' }
    if ([string]$q.join -eq 'domain' -or [string]$q.finish -eq 'hybrid') { return 'domain' }
    return 'entra'
}
function Get-MenuJoin($q) {
    switch (Get-MenuJoinKind $q) { 'wipe' { 'Nothing (wiped, then off)' } 'domain' { 'Domain joined (Hybrid)' } default { 'Cloud only (Entra)' } }
}
function Get-MenuTagText($q) {
    switch (Get-MenuJoinKind $q) { 'wipe' { 'Erases every drive, no Windows' } 'domain' { 'Domain joined (Hybrid)' } default { 'Cloud only (Entra)' } }
}
function Get-MenuSites($s) { return @(@($s.menu.naming.sites) | Where-Object { $_ } | ForEach-Object { [string]$_.code }) }
function Get-MenuSite($s) {
    # A typed site code wins over the picker (laptop, 2026-10-12: naming.typeSite; Nick: "we add sites often").
    if ($script:m.typed) { return $script:m.typed }
    $sites = @(Get-MenuSites $s)
    if ($script:m.siteIx -lt 0 -or -not $sites.Count) { return 'UNK' }
    return $sites[$script:m.siteIx % $sites.Count]
}
function Test-MenuSiteOk($s, [string] $Site) {
    # What Start accepts: a listed site, or (typeSite) any code matching naming.sitePattern; never UNK or LAB typed in.
    if (-not $Site -or $Site -eq 'UNK') { return $false }
    if (@(Get-MenuSites $s) -contains $Site) { return $true }
    if (-not $s.menu.naming.typeSite -or $Site -in 'UNK', 'LAB') { return $false }
    $pattern = if ($s.menu.naming.sitePattern) { [string]$s.menu.naming.sitePattern } else { '^[A-Z0-9]{2,6}$' }
    return [bool]($Site -cmatch $pattern)
}
function Test-MenuNameOk($s, [string] $Name) {
    # A name typed for a virtual machine (Nick, 2026-11-06, option A: naming.nameEditable): naming.namePattern, never all digits.
    $pattern = if ($s.menu.naming.namePattern) { [string]$s.menu.naming.namePattern } else { '^[A-Za-z0-9][A-Za-z0-9-]{0,14}$' }
    return [bool]($Name -match $pattern -and $Name -notmatch '^\d+$')
}
function Get-MenuDrive($s) {
    # The drive Windows goes on, as the device found it (the partition step picks it the same way).
    $d = @($s.drives); $i = [int]$s.windowsDrive
    if (-not $d.Count -or $i -ge $d.Count) { return $null }
    return $d[$i]
}

# The job scheduled for this device (laptop (71a) menu.scheduledJob; approved mockup "Scheduled for This Device", Nick 2026-12-02: "lets
# go"). IMG0001435 sat all night on the tech code screen with a job scheduled for it and nothing on the screen said so. It is shown first
# and starts in one key, unless ServiceNow says this code cannot start it (startable false, with why) or refused it at Start
# (scheduledRefused, from the bootstrap).
function Get-MenuScheduled($s) {
    $q = $s.menu.scheduledJob
    if (-not $q -or -not ([string]$q.number).Trim()) { return $null }
    return $q
}
function Test-MenuSchedStartable($s) {
    $q = Get-MenuScheduled $s
    if (-not $q -or $q.startable -eq $false) { return $false }
    if ($s.scheduledRefused -and [string]$s.scheduledRefused.number -eq [string]$q.number) { return $false }
    return $true
}
function Get-MenuSchedSequence($s, $q) {
    # Its sequence as the menu lists it (Windows, join, wipe), else what the job itself says.
    $hit = @(@($s.menu.sequences) | Where-Object { $_ -and [string]$_.id -eq [string]$q.sequenceId }) | Select-Object -First 1
    if ($hit) { return $hit }
    return [pscustomobject]@{ id = [string]$q.sequenceId; name = [string]$q.sequence; wipe = [bool]$q.wipe; windows = ''; join = '' }
}
function Get-MenuSchedSoftware($q) {
    # ServiceNow's software for the job, in words: a sentence, or a list of names.
    $sw = $q.software
    if ($null -eq $sw) { return '' }
    if ($sw -is [string]) { return $sw.Trim() }
    $names = @(@($sw) | ForEach-Object { if ($_ -is [string]) { $_ } elseif ($_.name) { [string]$_.name } } | Where-Object { $_ })
    return ($names -join ', ')
}

function Send-MenuInput([hashtable] $Action) {
    # Milliseconds since 1970: only grows, also across a restart of this viewer.
    $script:m.n = [math]::Max($script:m.n + 1, [long](([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalMilliseconds))
    $Action.n = $script:m.n
    $file = "$StateFile.input"
    try {
        [IO.File]::WriteAllText("$file.tmp", ($Action | ConvertTo-Json -Compress))
        # No backup: [NullString]::Value, as PowerShell 5.1 passes $null to .NET as '', which Replace refuses.
        if (Test-Path $file) { [IO.File]::Replace("$file.tmp", $file, [NullString]::Value) } else { [IO.File]::Move("$file.tmp", $file) }
    }
    catch { Write-ViewerError $_ }
    $script:m.busy = $true; $script:m.error = ''
}

function Show-MenuLayout([bool] $On) {
    # The menu uses the mockup's columns (device 340, sequences, ServiceNow 300); the job screens keep theirs.
    $cols = $ui.MainGrid.ColumnDefinitions
    if ($On) { $w = 340, 36, 36, 300 } else { $w = 360, 40, 40, 400 }
    $cols[0].Width = $w[0]; $cols[1].Width = $w[1]; $cols[3].Width = $w[2]; $cols[4].Width = $w[3]
    $menuVis = if ($On) { 'Visible' } else { 'Collapsed' }
    $jobVis = if ($On) { 'Collapsed' } else { 'Visible' }
    $ui.MenuBox.Visibility = $menuVis; $ui.SnCard.Visibility = $menuVis
    $ui.GateCard.Visibility = $jobVis; $ui.Title.Visibility = $jobVis; $ui.Detail.Visibility = $jobVis; $ui.Rail.Visibility = $jobVis
    if ($On) { $ui.RingWrap.Visibility = 'Collapsed'; $ui.ClaimBox.Visibility = 'Collapsed' }
}

function Enter-MenuState($s) {
    # A new menu (first hello, or after a tech code), or the tech code screen: start from the top.
    $m = $script:m
    $m.filter = ''; $m.digits = ''; $m.confirm = ''; $m.busy = $false; $m.error = ''; $m.focus = 0; $m.sure = $false; $m.existing = $null
    $m.onSched = $false; $m.schedJob = ''
    if ([string]$s.state -eq 'code') { $m.view = 'code'; return }
    # In the order the screen shows them, so the preselected one is the card that lights up.
    $m.seqs = @(Get-MenuOrdered $s.menu.sequences)
    $m.view = if ($m.seqs.Count) { 'list' } else { 'none' }
    $m.sel = 0; $m.scroll = 0.0; $m.reveal = $true
    # The default task sequence (laptop (78a); Nick: "Make the default image the windows 11 hybrid (this should be changable in
    # servicenow)"): menu.defaultSequenceId, or the row marked default. A sequence recommended for this model, and the bench's last
    # sequence (below), still come first.
    $defId = [string]$s.menu.defaultSequenceId
    for ($i = 0; $i -lt $m.seqs.Count; $i++) { if (($defId -and [string]$m.seqs[$i].id -eq $defId) -or $m.seqs[$i].default -eq $true) { $m.sel = $i; break } }
    for ($i = 0; $i -lt $m.seqs.Count; $i++) { if ($m.seqs[$i].recommended) { $m.sel = $i; break } }
    # Bench memory (laptop, 2026-10-12): the sequence last started here comes first, so device 2 to 30 is Enter, Enter.
    if ($s.menu.bench -and $s.menu.bench.sequenceId) {
        for ($i = 0; $i -lt $m.seqs.Count; $i++) { if ([string]$m.seqs[$i].id -eq [string]$s.menu.bench.sequenceId) { $m.sel = $i; break } }
    }
    $sites = @(Get-MenuSites $s)
    $m.siteIx = [array]::IndexOf([string[]]$sites, [string]$s.menu.naming.site); $m.typed = ''; $m.vmName = ''
    $m.keep = [bool]$s.menu.userFiles.offered
    # The scheduled job's card comes first and is the one Enter starts (laptop (71c)); Down goes to the full list.
    $m.onSched = [bool]($m.view -eq 'list' -and (Test-MenuSchedStartable $s))
    if (-not $m.shownAt) { $m.shownAt = [DateTime]::UtcNow.ToString('o') }
    # Samples and tests only: open on Device Details with the recommended sequence.
    if ($s.menuView -eq 'details' -and $m.seqs.Count) { $m.chosen = $m.seqs[$m.sel]; $m.view = 'details' }
    if ($s.menuSitePick) { $m.sitePick = $true; $m.typed = [string]$s.menuTyped }
    if ($s.menuFilter) { $m.filter = [string]$s.menuFilter; $m.sel = 0 }
    if ($s.menuSure -and $m.view -eq 'details' -and ([string]$m.chosen.confirm).Trim()) { $m.sure = $true }
    if ($s.menuExisting -and $m.view -eq 'details') { $m.existing = $s.menuExisting }
    # Back from the job screen before the wipe (B, HANDOFF (58h), the approved mockup's screen 3): the same details, picks kept, the name
    # field ready, and a note that nothing was erased.
    $m.wentBack = $false
    $pf = $s.menuPrefill
    if ($pf -and [string]$pf.sequenceId -and $m.seqs.Count) {
        for ($i = 0; $i -lt $m.seqs.Count; $i++) { if ([string]$m.seqs[$i].id -eq [string]$pf.sequenceId) { $m.sel = $i; break } }
        $m.chosen = $m.seqs[$m.sel]; $m.view = 'details'; $m.focus = 0; $m.wentBack = $true
        if ([string]$pf.site) { $ix = [array]::IndexOf([string[]]$sites, [string]$pf.site); if ($ix -ge 0) { $m.siteIx = $ix } }
    }
}

function Apply-MenuState($s) {
    $m = $script:m
    $key = "$($s.state)|$($s.claim.code)|$(($s.menu | ConvertTo-Json -Depth 6 -Compress))"
    if ($key -ne $m.stateKey) { $m.stateKey = $key; Enter-MenuState $s }
    # The bootstrap's answer to the last decision: an error goes back on the screen it came from.
    if ($m.busy -and $null -ne $s.answer -and [long]$s.answer -ge $m.n) {
        $m.busy = $false
        $m.error = [string]$s.error; $m.errorView = [string]$s.errorView
        # ServiceNow's "this device already has a job" answer: the start-over card (New-MenuExisting).
        $m.existing = $(if ($s.existingJob -and [string]$s.existingJob.number) { $s.existingJob } else { $null })
        if ($m.error -and $m.errorView -eq 'details' -and $m.view -eq 'list') { $m.view = 'details' }
        # The scheduled job refused at Start (gone, or not for this code): its card says why and the full list is lit.
        if ($m.errorView -eq 'list') { $m.onSched = $false; if ($m.view -eq 'details' -and $m.schedJob) { $m.view = 'list' }; $m.schedJob = '' }
        if ($s.state -eq 'code') { $m.digits = '' }
        # A code typed again from the menu (Esc, Not you?) that opens the same menu: back to the list.
        if ($s.state -eq 'menu' -and $m.view -eq 'code' -and -not $m.error) { $m.view = 'list'; $m.digits = '' }
    }
    Show-MenuView $s
}

function Show-MenuView($s) {
    $m = $script:m
    $sites = @(Get-MenuSites $s)
    $site = Get-MenuSite $s
    $suffix = [string]$s.menu.naming.suffix
    $drive = Get-MenuDrive $s
    $driveText = if ($drive) { "$($drive.sizeGB) GB $($drive.model) ($($drive.bus))" } else { 'Found when it starts' }

    # The scheduled job (laptop (71c)): while its card is lit, the device card shows the job's name and sequence.
    $sched = Get-MenuScheduled $s
    $schedOn = [bool]($m.view -eq 'list' -and $m.onSched -and $sched)
    # Device card: the name (the site picks its colour), and what is chosen so far.
    $ui.DName.Inlines.Clear()
    if ($m.view -eq 'code') { $ui.DName.Inlines.Add((New-Object Windows.Documents.Run 'Not named yet')); $ui.DName.Foreground = $P.faint }
    elseif ($schedOn -and ([string]$sched.deviceName).Trim()) {
        $dn = ([string]$sched.deviceName).Trim(); $cut = $dn.IndexOf('-')
        $r = New-Object Windows.Documents.Run $(if ($cut -gt 0) { $dn.Substring(0, $cut) } else { $dn }); $r.Foreground = $P.accent
        $ui.DName.Inlines.Add($r)
        if ($cut -gt 0) { $ui.DName.Inlines.Add((New-Object Windows.Documents.Run $dn.Substring($cut).Replace('-', [string][char]0x2011))) }
        $ui.DName.Foreground = $P.ink
    }
    else {
        if ($m.vmName) {
            $r = New-Object Windows.Documents.Run $m.vmName.Replace('-', [string][char]0x2011); $r.Foreground = if (Test-MenuNameOk $s $m.vmName) { $P.accent } else { $P.warn }
            $ui.DName.Inlines.Add($r)
        }
        else {
            $r = New-Object Windows.Documents.Run $site; $r.Foreground = if (-not (Test-MenuSiteOk $s $site)) { $P.warn } else { $P.accent }
            $ui.DName.Inlines.Add($r); $ui.DName.Inlines.Add((New-Object Windows.Documents.Run $suffix.Replace('-', [string][char]0x2011)))
        }
        $ui.DName.Foreground = $P.ink
    }
    $script:menuDrawn = New-Object System.Collections.Generic.List[string]
    # The card follows the sequence: the one lit in the list (mockup "Joins" row), then the one chosen.
    $list = @()
    if ($m.view -eq 'list') { $list = @(Get-MenuSequences $s); if ($m.sel -ge $list.Count) { $m.sel = [math]::Max(0, $list.Count - 1) } }
    $chosen = if ($m.view -eq 'details') { $m.chosen } elseif ($schedOn) { Get-MenuSchedSequence $s $sched } elseif ($list.Count) { $list[$m.sel] } else { $null }
    $from = switch ([string]$s.menu.naming.siteFrom) { 'subnet' { 'Office subnet' } 'owner' { 'Owner in ServiceNow' } 'device' { 'Its last name' } 'lab' { 'Lab device' } 'none' { 'Not known (pick the site)' }
        'bench' { 'The last device started here' }
        default { if ($site -eq 'UNK') { 'Not known (pick the site)' } else { 'ServiceNow' } } }
    if ([string]$s.menu.naming.siteFrom -in 'device', '' -and $s.menu.device.known -and $s.menu.device.lastName) { $from = "Its last name ($($s.menu.device.lastName))" }
    # The tech changed the site: the card says so instead of where the preset came from.
    if ($site -ne [string]$s.menu.naming.site -and $site -ne 'UNK') { $from = $(if ($m.typed) { 'Typed here' } else { 'Picked here' }) }
    if ($schedOn) { $from = 'The job scheduled for this device' }
    $wiping = $chosen -and $chosen.wipe
    $drivesText = if ($wiping) { "$([math]::Max(1, @($s.drives).Count)) internal, all wiped" } elseif (@($s.drives).Count -gt 1) { "$(@($s.drives).Count) internal: Windows on $driveText" } else { $driveText }
    # Its Windows and its join in the cards' colours: blue Cloud only, purple Domain joined, red for a wipe.
    $kind = if ($chosen) { Get-MenuJoinKind $chosen } else { '' }
    $winText = if (-not $chosen) { 'Not chosen yet' } elseif ($kind -eq 'wipe') { 'No Windows' } elseif (([string]$chosen.windows).Trim()) { [string]$chosen.windows } else { 'Not given' }
    $joinText = if ($chosen) { Get-MenuJoin $chosen } else { 'Not chosen yet' }
    $joinInk = switch ($kind) { 'entra' { $P.accent } 'domain' { $P.accent2 } 'wipe' { $P.dangerInk } default { $null } }
    Set-Kv @(@('Serial', $s.device.serial), @('Model', $s.device.model), @('Drives', $drivesText),
        @('Sequence', $(if ($chosen) { [string]$chosen.name } else { 'Not chosen yet' })), @('Windows', $winText), @('Joins', $joinText, $joinInk),
        @('Name from', $(if ($m.view -eq 'code') { 'ServiceNow, after the code' } else { $from })))
    $script:menuDrawn.Add("kv|Windows|$winText"); $script:menuDrawn.Add("kv|Joins|$joinText|$kind")

    # ServiceNow card: the claim stays on every menu screen.
    if ($s.claim.url) { $ui.SnQr.Source = Get-Qr ([string]$s.claim.url) }
    if (Test-Changed 'sncode' $s.claim.code) { Set-Spaced $ui.SnCode ([string]$s.claim.code) 26 0.14 $P.ink 'SemiBold' $Mono }
    $ui.SnWho.Inlines.Clear()
    $ui.SnWho.Inlines.Add((New-Object Windows.Documents.Run "Started by`n"))
    $who = if ($m.view -eq 'code') { 'You, after your tech code' } else { [string]$s.menu.startedBy }
    $wr = New-Object Windows.Documents.Run $who; $wr.Foreground = $P.ink; $wr.FontSize = 15
    $ui.SnWho.Inlines.Add($wr)

    # The subtitle and the footer note follow the screen (mockup v4).
    $sub = switch ($m.view) { 'details' { 'Check and start' } 'code' { 'Tech code' } default { 'Choose a task sequence' } }
    if (Test-Changed 'sub' $sub) { Set-Spaced $ui.Sub $sub.ToUpperInvariant() 13 0.18 $P.faint }
    # The code screen of a device a job waits for (hello waitingJob): this line said "Nothing changes ..." over the bootstrap's own words
    # until 0.9.24, so the screen never told the tech a job was waiting (IMG0001435).
    $ui.Notice.Text = if ($m.view -eq 'details' -and $m.chosen.wipe) { 'The wipe starts at once; ServiceNow records who started it and keeps the certificate.' }
        elseif ($m.view -eq 'details') { 'Erase and Install starts at once; ServiceNow records who started it and from where.' }
        elseif ($schedOn) { 'Enter starts the scheduled job and records who started it.' }
        elseif ($m.view -eq 'code' -and $s.waitingJob) { 'A job is waiting for this device. Type your tech code to start it.' }
        else { 'Nothing changes on this device until you start a task sequence.' }
    $box = $ui.MenuBox
    $box.Children.Clear()
    $script:menuList = $null
    $h1 = New-MenuText '' 34 $P.ink
    $lead = New-MenuText '' 16.5 $P.muted; $lead.LineHeight = 25; $lead.Margin = '0,8,0,18'
    [void]$box.Children.Add($h1); [void]$box.Children.Add($lead)
    switch ($m.view) {
        'none' {
            $h1.Text = 'No task sequences for this model yet'
            $lead.Text = "Nothing approved fits a $($s.device.model) here. Start it from ServiceNow with the code beside this, or ask IT to allow a sequence for this model."
        }
        'list' {
            $h1.Text = 'Choose a task sequence'
            $lead.Text = "Only sequences approved for a $($s.device.model) at this site are listed."
            $lead.Margin = $(if ($s.signedIn -and $s.signedIn.name) { '0,4,0,8' } else { '0,8,0,12' })
            # Whose tech code opened this menu (contract draft 6): the name and ServiceNow's words on the code, amber when it ends soon.
            # Whose phone scan opened it (contract draft 7, kind scan): "Unlocked by <name> with a phone scan." in the same place.
            if ($s.signedIn -and $s.signedIn.name) {
                $scan = [string]$s.signedIn.kind -eq 'scan'
                # One compact line, so the list keeps its room (the heading was pushed off the top at 1024 x 768).
                $card = New-Object Windows.Controls.Border -Property @{ CornerRadius = 10; BorderThickness = 1; Padding = '12,6,12,6'; Margin = '0,0,0,8'; Background = $P.boxBg }
                $card.BorderBrush = if ($s.signedIn.warn) { $P.warn } else { $P.line }
                $line = New-MenuText '' 13 $P.faint
                $who = New-Object Windows.Documents.Run $(if ($scan) { "Unlocked by $($s.signedIn.name)" } else { "Signed in as $($s.signedIn.name)" }); $who.Foreground = $P.ink
                [void]$line.Inlines.Add($who)
                if ($scan) { [void]$line.Inlines.Add((New-Object Windows.Documents.Run ' with a phone scan.')) }
                elseif ($s.signedIn.text) { $tx = New-Object Windows.Documents.Run ('. ' + ([string]$s.signedIn.text).TrimEnd('.') + '.'); if ($s.signedIn.warn) { $tx.Foreground = $P.warn }; [void]$line.Inlines.Add($tx) }
                [void]$line.Inlines.Add((New-Object Windows.Documents.Run ' Not you? Esc.'))
                $card.Child = $line
                [void]$box.Children.Add($card)
                $script:menuDrawn.Add("signed|$(if ($scan) { 'scan' } else { 'code' })|$(@($line.Inlines | ForEach-Object { $_.Text }) -join '')")
            }
            # Scheduled for This Device (laptop (71c), approved mockup): above the list; a refusal at Start shows under it.
            if ($sched) { [void]$box.Children.Add((New-MenuScheduled $s $sched $schedOn (Test-MenuSchedStartable $s))) }
            if ($m.error -and $m.errorView -eq 'list' -and -not $m.busy) { $e = New-MenuMessage $m.error; $e.Margin = '0,0,0,10'; [void]$box.Children.Add($e); $script:menuDrawn.Add("error|list|$($m.error)") }
            $all = @(@($s.menu.sequences) | Where-Object { $_ }).Count
            $fl = New-Object Windows.Controls.DockPanel
            $count = New-MenuText $(if ($list.Count -eq $all) { "$all task sequences" } else { "$($list.Count) of $all" }) 14 $P.faint 'Normal' 'NoWrap'
            [Windows.Controls.DockPanel]::SetDock($count, 'Right')
            [void]$fl.Children.Add($count)
            $fp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
            [void]$fp.Children.Add((New-MenuText 'Filter ' 15 $P.faint))
            [void]$fp.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $m.filter; FontSize = 15; FontFamily = $Mono; Foreground = $P.ink }))
            [void]$fp.Children.Add((New-Object Windows.Shapes.Rectangle -Property @{ Width = 2; Height = 18; Fill = $P.accent; Margin = '2,0,0,0'; VerticalAlignment = 'Center' }))
            [void]$fl.Children.Add($fp)
            $fb = New-Object Windows.Controls.Border -Property @{ BorderThickness = '0,0,0,1'; BorderBrush = $P.line; Padding = '2,6,2,10'; Child = $fl; Margin = '0,0,0,12' }
            [void]$box.Children.Add($fb)
            if ($m.sel -ge $list.Count) { $m.sel = [math]::Max(0, $list.Count - 1) }
            if (-not $list.Count) {
                $t = New-MenuText "Nothing matches `"$($m.filter)`". Backspace clears the filter." 16.5 $P.faint; $t.Margin = '2,10,0,0'
                [void]$box.Children.Add($t)
            }
            # The list scrolls inside the screen, keeping the chosen one in view; it takes the height the screen has left (Update-Fit:
            # on a 16:10 Dell the list and the key hints ran off the bottom, Nick 2026-11-12).
            # The headings are rows of the list, so they scroll with it; a group the filter empties shows no heading.
            $script:menuDrawn.Add("count|$($count.Text)")
            $rows = New-Object Windows.Controls.StackPanel
            $selRow = $null; $selHead = $null; $prev = ''
            $heads = New-Object System.Collections.Generic.List[object]; $cards = New-Object System.Collections.Generic.List[object]
            for ($i = 0; $i -lt $list.Count; $i++) {
                $g = Get-MenuGroup $list[$i]
                $head = $null
                if ($g -ne $prev) {
                    $head = New-MenuGroupHead $g @($list | Where-Object { (Get-MenuGroup $_) -eq $g }).Count ($i -eq 0)
                    [void]$rows.Children.Add($head)
                    $heads.Add(@{ el = $head; group = $g })
                    $prev = $g
                }
                $lit = $i -eq $m.sel -and -not $schedOn
                $row = New-MenuRow $list[$i] $lit $i
                if ($lit) { $selRow = $row; $selHead = $head }
                [void]$rows.Children.Add($row)
                $cards.Add(@{ el = $row; group = $g })
            }
            # Easy to move through on a real laptop (laptop (36a), Nick 2026-11-18: "its hard to scroll"). The boot image has no touchpad
            # driver, so a two-finger scroll never arrives: a scroll bar to drag or click in (Get-MenuScrollBarStyle), the list dragged by
            # the pointer or a finger (Add-MenuListDrag), the wheel anywhere on the screen, PgUp, PgDn, Home and End, "N more below" under
            # the list (a click pages), the group's heading pinned while its cards scroll by, and the list keeping its place when it is
            # drawn again (every key and click draws it again).
            $sv = New-Object Windows.Controls.ScrollViewer -Property @{ VerticalScrollBarVisibility = 'Auto'; HorizontalScrollBarVisibility = 'Disabled'; Content = $rows; Focusable = $false; PanningMode = 'VerticalOnly' }
            $sv.Resources.Add([Windows.Controls.Primitives.ScrollBar], (Get-MenuScrollBarStyle))
            $stageH = if ($ui.Stage.Height -gt 0) { [double]$ui.Stage.Height } else { 960.0 }
            $sv.MaxHeight = [math]::Max($(if ($sched) { 150 } else { 260 }), $stageH - 470 - $(if ($sched) { 230 } else { 0 }))
            $stick = New-Object Windows.Controls.Border -Property @{ VerticalAlignment = 'Top'; IsHitTestVisible = $false; Visibility = 'Collapsed'; Padding = '2,4,2,14'; Margin = '0,0,18,0'; Background = $P.stickBg }
            $wrap = New-Object Windows.Controls.Grid
            [void]$wrap.Children.Add($sv); [void]$wrap.Children.Add($stick)
            [void]$box.Children.Add($wrap)
            $foot = New-Object Windows.Controls.DockPanel -Property @{ Margin = '0,12,0,0'; LastChildFill = $true }
            $more = New-MenuMore
            [Windows.Controls.DockPanel]::SetDock($more, 'Right')
            [void]$foot.Children.Add($more)
            # With the scheduled card lit its own Enter and Down hints are on it; the footer only says how to move and filter.
            $k = if ($schedOn) { New-MenuKeys @(@(@('Up', 'Down'), 'Choose'), @('A-Z', 'Filter')) }
                else { New-MenuKeys @(@(@('Up', 'Down'), 'Choose'), @(@('PgUp', 'PgDn'), 'Page'), @('Enter', 'Continue'), @('A-Z', 'Filter')) }
            [void]$foot.Children.Add($k)
            [void]$box.Children.Add($foot)
            # The first card of a group comes into view with its heading (top). keep: the place to go back to once laid out (live).
            $script:menuList = @{ sv = $sv; rows = $rows; row = $selRow; top = $selHead; heads = $heads; cards = $cards; stick = $stick; stickGroup = ''; more = $more
                keep = [double]$m.scroll; live = $false; page = 3 }
            $sv.Add_ScrollChanged({ param($sender, $e) try { Update-MenuScrollCues $sender } catch { Write-ViewerError $_ } })
            Add-MenuListDrag $sv
        }
        'details' {
            $q = $m.chosen
            $h1.Text = 'Check the device details'
            $wipe = [bool]$q.wipe
            $lead.Text = if ($wipe) { "Wipe and retire: every internal drive is erased and checked$(if ($q.minutes) { ", about $($q.minutes) minutes" })." }
                elseif (-not ([string]$q.windows).Trim()) { "$(Get-MenuJoin $q)$(if ($q.minutes) { ", about $($q.minutes) minutes" })." }
                else { "$($q.windows), $(Get-MenuJoin $q)$(if ($q.minutes) { ", about $($q.minutes) minutes" })." }
            $form = New-Object Windows.Controls.StackPanel
            # Name: the site picker and the fixed rest of the name.
            $np = New-Object Windows.Controls.DockPanel
            $siteOk = Test-MenuSiteOk $s $site
            $typeSite = [bool]$s.menu.naming.typeSite
            $siteInk = if (-not $siteOk) { $P.warn } else { $P.accent }
            [void]$np.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $site; FontSize = 17; FontFamily = $Mono; VerticalAlignment = 'Center'; Foreground = $siteInk }))
            if ($m.focus -eq 0 -and ($m.typed -or $typeSite)) { [void]$np.Children.Add((New-Object Windows.Shapes.Rectangle -Property @{ Width = 2; Height = 18; Fill = $P.accent; Margin = '2,0,0,0'; VerticalAlignment = 'Center' })) }
            # The picker's chevron, as in the mockup.
            $chev = New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse('M0,0 L5,5 L10,0'); Stroke = $siteInk; StrokeThickness = 2; Margin = '8,0,2,0'; VerticalAlignment = 'Center' }
            [void]$np.Children.Add($chev)
            [void]$np.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $suffix; FontSize = 17; FontFamily = $Mono; Foreground = $P.faint; Margin = '6,0,0,0'; VerticalAlignment = 'Center' }))
            $hintText = if ($s.menu.naming.nameEditable) { $(if ($m.vmName) { "Name typed: $($m.vmName) (Esc undoes it)" } else { 'A virtual machine: type its name, or keep this one' }) } elseif ($typeSite) { 'Type a site code, or click to pick one' } elseif ($sites.Count -gt 1 -or $site -eq 'UNK') { 'Left and Right change the site' } else { '' }
            $hint = New-MenuText $hintText 13 $P.faint 'Normal' 'NoWrap'
            $hint.HorizontalAlignment = 'Right'; $hint.VerticalAlignment = 'Center'
            [void]$np.Children.Add($hint)
            $nameBox = New-MenuField 'Name' $np ($m.focus -eq 0) (-not $siteOk)
            $nameBox.Tag = 'name'
            [void]$form.Children.Add($nameBox)
            # The site list (Nick, 2026-10-12: clicking through the sites one by one is slow): every site at once, one click picks it;
            # typed letters narrow it.
            if ($m.sitePick -and $sites.Count) {
                $chips = New-Object Windows.Controls.WrapPanel -Property @{ Margin = '134,10,0,0' }
                foreach ($code in @($sites | Where-Object { -not $m.typed -or $_.StartsWith($m.typed) })) {
                    $on = $code -eq $site
                    $chip = New-MenuTag $code $(if ($on) { $P.accent } else { $P.ink }) $(if ($on) { $P.selLine } else { $P.line })
                    $chip.Child.FontSize = 15; $chip.Child.FontFamily = $Mono; $chip.Padding = '14,6'; $chip.Margin = '0,0,8,8'; $chip.Tag = "site:$code"; $chip.Cursor = 'Hand'
                    [void]$chips.Children.Add($chip)
                }
                [void]$form.Children.Add($chips)
            }
            $uf = $s.menu.userFiles
            if ($wipe) {
                # The tech proves it is the right device: the last four characters of its serial (contract draft 5 addition).
                $want = Get-MenuSerialTail $s
                $cp = New-Object Windows.Controls.DockPanel
                $typed = New-Object Windows.Controls.TextBlock -Property @{ Text = $(if ($m.confirm) { $m.confirm.ToUpperInvariant() } else { '_ _ _ _' }); FontSize = 17; FontFamily = $Mono; VerticalAlignment = 'Center' }
                $typed.Foreground = if (-not $m.confirm) { $P.ghost } elseif ($m.confirm.Length -eq 4 -and $m.confirm -ieq $want) { $P.ok } else { $P.ink }
                $hint2 = New-MenuText 'Type the last four characters of the serial' 13 $P.faint 'Normal' 'NoWrap'; $hint2.HorizontalAlignment = 'Right'; $hint2.VerticalAlignment = 'Center'
                [Windows.Controls.DockPanel]::SetDock($typed, 'Left'); [void]$cp.Children.Add($typed); [void]$cp.Children.Add($hint2)
                $cb = New-MenuField 'Serial check' $cp ($m.focus -eq 1) ($m.confirm.Length -eq 4 -and $m.confirm -ine $want)
                $cb.Tag = 'files'; $cb.Margin = '0,14,0,0'
                [void]$form.Children.Add($cb)
            }
            # User files: on by default when the device goes back to its last user. Not offered: no toggle, just why (laptop,
            # 2026-10-16: why "not_available" while the restore is not built).
            $ufWhy = switch ([string]$uf.why) { 'not_available' { 'Keeping user files is not available yet' } '' { 'No earlier user on this device' } default { [string]$uf.why } }
            if (-not $wipe -and -not $uf.offered) {
                $ufBox = New-MenuField 'User files' (New-MenuText $ufWhy 16 $P.faint 'Normal' 'NoWrap') ($m.focus -eq 1) $false
                $ufBox.Tag = 'files'; $ufBox.Margin = '0,14,0,0'
                [void]$form.Children.Add($ufBox)
            }
            elseif (-not $wipe) {
            $tp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
            $tog = New-Object Windows.Controls.Border -Property @{ Width = 38; Height = 22; CornerRadius = 11; BorderThickness = 1; Margin = '0,0,12,0'; VerticalAlignment = 'Center' }
            $knob = New-Object Windows.Shapes.Ellipse -Property @{ Width = 16; Height = 16; HorizontalAlignment = $(if ($m.keep) { 'Right' } else { 'Left' }); Margin = '2,0,2,0' }
            if ($m.keep) { $tog.Background = $P.togOnBg; $tog.BorderBrush = $P.togOnLine; $knob.Fill = $P.ok } else { $tog.Background = $P.togBg; $tog.BorderBrush = $P.line; $knob.Fill = $P.faint }
            $tog.Child = $knob
            [void]$tp.Children.Add($tog)
            $ufText = if ($m.keep) { "Keep the files of $($uf.owner) (same owner)" } else { "Do not keep the user's files" }
            [void]$tp.Children.Add((New-MenuText $ufText 16 $P.ink 'Normal' 'NoWrap'))
            $ufBox = New-MenuField 'User files' $tp ($m.focus -eq 1) $false
            $ufBox.Tag = 'files'
            $ufBox.Margin = '0,14,0,0'
            [void]$form.Children.Add($ufBox)
            $under = New-MenuText $(if ($uf.why) { [string]$uf.why } else { 'Offered when the device goes back to the same person. Their profiles are copied off before the drives are erased and put back after.' }) 13 $P.faint
            $under.Margin = '134,6,0,0'; $under.LineHeight = 19
            [void]$form.Children.Add($under)
            }
            if ($site -eq 'UNK') { $u = New-MenuMessage "This device's site is not known. $(if ($typeSite) { 'Type its site code or pick one' } else { 'Pick the site it belongs to' }); Start stays off until you do."; $u.Margin = '0,14,0,0'; [void]$form.Children.Add($u) }
            elseif (-not $siteOk) { $u = New-MenuMessage 'A site code is 2 to 6 letters or digits, like NYC.'; $u.Margin = '0,14,0,0'; [void]$form.Children.Add($u) }
            elseif ($m.typed -and @(Get-MenuSites $s) -notcontains $site) { $u = New-MenuNote '+' "New site: $site" 'It will be added to Sites in ServiceNow, and the admins are told.' 'was'; $u.Margin = '0,14,0,0'; [void]$form.Children.Add($u) }
            if ($s.menu.device.known -and $s.menu.device.lastName) {
                $when = ''
                if ($s.menu.device.lastImaged) { try { $when = "Last imaged on $(([datetime]$s.menu.device.lastImaged).ToString('MMMM d, yyyy')). " } catch { } }
                # A new site renames it (only the site part of a name ever changes); otherwise it keeps its name.
                $newName = "$site$suffix"
                $same = [string]$s.menu.device.lastName -ieq $newName -or -not $siteOk
                $w = New-MenuNote 'i' $(if ($same) { "Reimaging $($s.menu.device.lastName)" } else { "Reimaging $($s.menu.device.lastName) as $newName" }) "$($when)$(if ($same) { 'Keeps its name. Its owner is whoever signs in, as IntuneSync assigns it.' } else { 'The site part of its name changes. Its owner is whoever signs in, as IntuneSync assigns it.' })" 'was'; $w.Margin = '0,14,0,0'
                [void]$form.Children.Add($w)
            }
            if ($m.error -and $m.errorView -ne 'code') { $e = New-MenuMessage $m.error; $e.Margin = '0,14,0,0'; [void]$form.Children.Add($e) }
            if ($m.wentBack) {
                $wb = New-MenuNote ([string][char]0x21A9) 'Went back before anything was erased' 'Change what you need and press Enter to start again. Esc goes back to the list of task sequences.' 'ok'
                $wb.Margin = '0,14,0,0'; [void]$form.Children.Add($wb); $script:menuDrawn.Add('wentback')
            }
            $count = @($s.drives).Count
            $eraseText = if ($drive) { "Windows goes on the $($drive.sizeGB) GB $($drive.model)$(if ($count -gt 1) { ', the fastest drive' }). " } else { '' }
            $eraseText += if ($m.keep -and $uf.offered) { "The user's files are copied off first and put back after; nothing else is kept." } else { 'Nothing else on the device is kept.' }
            if ($wipe) { $er = New-MenuNote '!' 'This wipes every internal drive for good' 'Every internal drive is erased to NIST SP 800-88 and checked. No Windows is installed and the device turns off at the end. This cannot be undone.' 'erase' }
            else { $er = New-MenuNote '!' 'This erases every internal drive' $eraseText 'erase' }
            $er.Margin = '0,14,0,0'
            [void]$form.Children.Add($er)
            # Are you sure? ServiceNow's words when the pick is unusual for this device (menu sequence confirm); only a second Enter starts.
            $sure = $m.sure -and -not $m.busy
            if ($sure) {
                $why = ([string]$q.confirm).Trim()
                $cf = New-MenuSure $why; $cf.Margin = '0,14,0,0'; [void]$form.Children.Add($cf); $script:menuDrawn.Add("confirm|$why")
            }
            # This device already has a job (ServiceNow's existingJob answer to the first Start): Enter starts over, Esc goes back.
            $existing = $m.existing -and -not $m.busy
            if ($existing) {
                $ex = New-MenuExisting $m.existing; $ex.Margin = '0,14,0,0'; [void]$form.Children.Add($ex); $script:menuDrawn.Add("existing|$($m.existing.number)")
            }
            $go = New-Object Windows.Controls.WrapPanel -Property @{ Margin = '0,18,0,0' }
            $btnText = if ($m.busy) { 'Starting...' } elseif ($existing) { 'Start Over' } elseif ($wipe) { 'Wipe This Device' } else { 'Erase and Install' }
            $btn = New-MenuBorder (New-MenuText $btnText 17 $P.ink 'Normal' 'NoWrap') '22,13' 12 $P.btnBg $(if ($sure -or $existing) { $P.warn } else { $P.btnLine })
            $btn.Tag = 'start'; $btn.Margin = '0,0,18,0'
            if (-not $siteOk -or $m.busy -or ($wipe -and $m.confirm -ine (Get-MenuSerialTail $s))) { $btn.Opacity = 0.4 }
            [void]$go.Children.Add($btn)
            if ($sure) { $keys = @(@('Enter', 'Start'), @('Esc', 'Back')) }
            else {
                $keys = @(@('Enter', 'Start'), @('Tab', 'Next field'), @(@('Left', 'Right'), 'Change'))
                if ($typeSite) { $keys += , @('A-Z', 'Site code') }
                $keys += , @('Esc', 'Back')
            }
            $k = New-MenuKeys $keys; $k.VerticalAlignment = 'Center'
            [void]$go.Children.Add($k)
            [void]$form.Children.Add($go)
            [void]$box.Children.Add($form)
        }
        'code' {
            $len = if ($s.techCode.length) { [int]$s.techCode.length } else { 6 }
            $max = Get-MenuCodeMax $s
            $mins = if ($s.techCode.minutes) { [int]$s.techCode.minutes } else { 5 }
            # A job waits for this device (hello waitingJob, laptop (71c)): said first, before the code boxes (approved mockup, screen 1).
            if ($s.waitingJob) {
                $wn = New-MenuNote '!' 'A job is scheduled for this device' 'Enter your tech code and it starts in one key, with the name and site it was scheduled with. Or scan the code on the right.' 'erase'
                # Amber, as the mockup draws it: the one thing on this screen that must not be missed.
                $wn.Background = $P.msgBg; $wn.BorderBrush = $P.warn
                $wn.Margin = '0,0,0,18'; $box.Children.Insert(0, $wn); $script:menuDrawn.Add('waiting|code')
            }
            $h1.Text = 'Enter your tech code'
            # Personal and vendor codes (contract draft 6): one field, no user ID; 6 digits is a 5-minute code, personalLength a person's own.
            $plen = if ($s.techCode.personalLength) { [int]$s.techCode.personalLength } else { 0 }
            $lead.Text = $(if ($plen -gt $len) { "Type your own $plen-digit tech code from ServiceNow, or a $mins-minute code. No user ID: the code tells ServiceNow who you are." } elseif ($max -gt $len) { 'A tech code is needed to start this device. On your phone, open Imaging in ServiceNow and tap My Tech Code and type its six digits, or type the tech password. No user ID needed: the code tells ServiceNow who you are.' } else { 'A tech code is needed to start this device. On your phone, open Imaging in ServiceNow and tap My Tech Code, then type the six digits here. No user ID needed: the code tells ServiceNow who you are.' })
            # One box per digit: the code's length, growing as a longer tech password is typed (up to maxLength).
            $short = $len
            $len = [math]::Min($max, [math]::Max($len, $m.digits.Length + $(if ($m.digits.Length -lt $max -and $m.digits.Length -ge $len) { 1 } else { 0 })))
            # With personal codes: the 5-minute code's boxes, then the rest of a personal code's faint after a gap; past six, two groups of five.
            if ($plen -gt $short) { $len = [math]::Max($len, [math]::Min($max, $plen)) }
            $row = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
            # Ten boxes do not fit beside the label in the middle column (seen at 1024 px): with personal codes the label goes above.
            $wide = $plen -gt $short
            $bw = if ($wide) { 34 } else { 46 }; $bh = if ($wide) { 48 } else { 56 }; $bm = if ($wide) { 6 } else { 10 }
            if ($wide) { [void]$box.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = 'Tech code'; FontSize = 14; Foreground = $P.faint; Margin = '0,0,0,8' })) }
            else { [void]$row.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = 'Tech code'; FontSize = 14; Foreground = $P.faint; Width = 134; VerticalAlignment = 'Center' })) }
            for ($i = 0; $i -lt $len; $i++) {
                $gapAfter = if ($plen -gt $short) { $(if ($m.digits.Length -gt $short) { 4 } else { $short - 1 }) } else { -1 }
                $cell = New-Object Windows.Controls.Border -Property @{ Width = $bw; Height = $bh; CornerRadius = 10; BorderThickness = 1; Margin = $(if ($i -eq $gapAfter) { "0,0,$($bm + 14),0" } else { "0,0,$bm,0" }); Background = $P.boxBg }
                if ($plen -gt $short -and $i -ge $short -and $i -ge $m.digits.Length -and $m.digits.Length -le $short) { $cell.Opacity = 0.45 }
                $cell.BorderBrush = if ($i -eq $m.digits.Length -and -not $m.busy) { $P.selLine } else { $P.line }
                if ($i -lt $m.digits.Length) { $cell.Child = New-Object Windows.Shapes.Ellipse -Property @{ Width = 12; Height = 12; Fill = $P.ink } }
                [void]$row.Children.Add($cell)
            }
            [void]$box.Children.Add($row)
            $tries = if ($m.busy) { 'Checking the code...' } elseif ($plen -gt $short) { "$(Get-MenuCodeHint $m.digits.Length $short $plen)$(if ($null -ne $s.techCode.triesLeft) { " $($s.techCode.triesLeft) tries left." })" }
                else { "A code lasts $mins minutes and works on one device.$(if ($null -ne $s.techCode.triesLeft) { " $($s.techCode.triesLeft) tries left." })" }
            $t = New-MenuText $tries 13 $P.faint; $t.Margin = $(if ($wide) { '0,10,0,0' } else { '134,10,0,0' })
            [void]$box.Children.Add($t)
            if ($m.error) { $e = New-MenuMessage $m.error; $e.Margin = '0,14,0,0'; [void]$box.Children.Add($e) }
            $k = New-MenuKeys @(@('0-9', 'Code'), @('Enter', 'Continue')); $k.Margin = '134,14,0,0'
            [void]$box.Children.Add($k)
        }
    }
    # Everything on the screen fits it (the list gives up room first, then the UI scales down), the chosen sequence in view.
    Update-Fit
}

function New-MenuField([string] $Label, $Content, [bool] $Focused, [bool] $Bad) {
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 134 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    $l = New-MenuText $Label 14 $P.faint; $l.VerticalAlignment = 'Center'
    $b = New-MenuBorder $Content '14,12' 12 $P.boxBg $(if ($Bad) { $P.warnLine } elseif ($Focused) { $P.selLine } else { $P.line })
    $b.MinHeight = 48
    if ($Focused) { $b.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ Color = (C '#86CBFF'); BlurRadius = 12; ShadowDepth = 0; Opacity = 0.35 } }
    [Windows.Controls.Grid]::SetColumn($b, 1)
    [void]$g.Children.Add($l); [void]$g.Children.Add($b)
    $g.Background = [Windows.Media.Brushes]::Transparent
    return $g
}

function New-MenuGroupHead([string] $Group, [int] $Count, [bool] $First) {
    # A group's heading in the list (mockup .group and .apart): Windows 11 at full strength with its count, and Other the same way;
    # Windows 10 quieter with the small "older" tag and when to use it; "Not an install" (wipes only) between two rules.
    $top = if ($First) { 4 } else { 8 }
    if ($Group -eq 'wipe') {
        $g = New-Object Windows.Controls.Grid -Property @{ Margin = "2,$top,2,10" }
        foreach ($w in '*', 'Auto', '*') { [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = $w })) }
        $words = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal'; Margin = '12,0,12,0'; VerticalAlignment = 'Center' }
        Set-Spaced $words 'NOT AN INSTALL' 12.5 0.06 $P.faint
        [Windows.Controls.Grid]::SetColumn($words, 1)
        foreach ($c in 0, 2) {
            $rule = New-Object Windows.Shapes.Rectangle -Property @{ Height = 1; Fill = $P.line; VerticalAlignment = 'Center' }
            [Windows.Controls.Grid]::SetColumn($rule, $c); [void]$g.Children.Add($rule)
        }
        [void]$g.Children.Add($words)
        $script:menuDrawn.Add('group|apart')
        return $g
    }
    $old = $Group -eq 'w10'
    $wp = New-Object Windows.Controls.WrapPanel -Property @{ Margin = "2,$top,2,10" }
    $h = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal'; VerticalAlignment = 'Center'; Margin = '0,0,12,0' }
    Set-Spaced $h $(switch ($Group) { 'w10' { 'WINDOWS 10' } 'other' { 'OTHER' } default { 'WINDOWS 11' } }) 13 0.2 $(if ($old) { $P.faint } else { $P.ink }) 'SemiBold'
    [void]$wp.Children.Add($h)
    if ($old) {
        $tag = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
        Set-Spaced $tag 'OLDER' 11.5 0.06 $P.faint 'SemiBold'
        $pill = New-Object Windows.Controls.Border -Property @{ CornerRadius = 999; BorderThickness = 1; BorderBrush = $P.line; Padding = '8,1,8,1'; Margin = '0,0,12,0'; VerticalAlignment = 'Center'; Child = $tag }
        [void]$wp.Children.Add($pill)
        $note = New-MenuText 'only for devices that must stay on Windows 10' 13 $P.faint 'Normal' 'NoWrap'
    }
    else { $note = New-MenuText "$Count sequence$(if ($Count -ne 1) { 's' })" 13 $P.faint 'Normal' 'NoWrap' }
    $note.VerticalAlignment = 'Center'
    [void]$wp.Children.Add($note)
    $script:menuDrawn.Add("group|$Group|$($note.Text)")
    return $wp
}

function New-MenuJoinTag($q) {
    # The join, large and coloured, the first thing after the name (mockup .join): blue cloud, purple house, red warning.
    $kind = Get-MenuJoinKind $q
    $spec = switch ($kind) {
        'domain' { @{ ink = $P.domainInk; bg = $P.domainBg; line = $P.domainTag; icon = 'M4,20 V9 l8,-5 l8,5 V20 Z M9,20 v-6 h6 v6' } }
        'wipe' { @{ ink = $P.dangerInk; bg = $P.wipeTagBg; line = $P.wipeTag; icon = 'M12,4 L21,19 H3 Z M12,10 v4 M12,16.5 v0.5' } }
        default { @{ ink = $P.entraInk; bg = $P.entraBg; line = $P.entraTag; icon = 'M7,18 h10.5 a4,4 0 0 0 0.4,-7.97 A5.5,5.5 0 0 0 7.3,10.75 A3.6,3.6 0 0 0 7,18 Z' } }
    }
    $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
    if ($spec.icon) {
        # Drawn on the mockup's 24 x 24 grid and scaled to 18, as the SVG is.
        $path = New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse($spec.icon); Stroke = $spec.ink; StrokeThickness = 1.8
            StrokeLineJoin = 'Round'; StrokeStartLineCap = 'Round'; StrokeEndLineCap = 'Round' }
        $cv = New-Object Windows.Controls.Canvas -Property @{ Width = 24; Height = 24 }
        [void]$cv.Children.Add($path)
        [void]$sp.Children.Add((New-Object Windows.Controls.Viewbox -Property @{ Width = 18; Height = 18; Child = $cv; Margin = '0,0,8,0'; VerticalAlignment = 'Center' }))
    }
    [void]$sp.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = (Get-MenuTagText $q); FontSize = 15; FontWeight = 'SemiBold'; Foreground = $spec.ink; VerticalAlignment = 'Center' }))
    return (New-Object Windows.Controls.Border -Property @{ CornerRadius = 10; BorderThickness = 1; Padding = '10,5,13,5'; Background = $spec.bg; BorderBrush = $spec.line
        Child = $sp; VerticalAlignment = 'Center'; HorizontalAlignment = 'Left' })
}

function New-MenuSure([string] $Text) {
    # The amber "Are you sure?" card on Check and start: ServiceNow's reason, then how to go on.
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 40 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    $ic = New-Object Windows.Controls.Border -Property @{ Width = 22; Height = 22; CornerRadius = 11; VerticalAlignment = 'Top'; HorizontalAlignment = 'Left'; Margin = '0,1,0,0'; Background = $P.warnIcBg }
    $ic.Child = New-Object Windows.Controls.TextBlock -Property @{ Text = '?'; FontSize = 13; FontWeight = 'Bold'; HorizontalAlignment = 'Center'; VerticalAlignment = 'Center'; Foreground = $P.warn }
    $sp = New-Object Windows.Controls.StackPanel
    [void]$sp.Children.Add((New-MenuText 'Are you sure?' 16 $P.warnInk 'SemiBold'))
    $t = New-MenuText $Text 15 $P.ink; $t.LineHeight = 22; $t.Margin = '0,4,0,0'
    [void]$sp.Children.Add($t)
    $k = New-MenuText 'Press Enter again to start, Esc to go back.' 14 $P.warn 'SemiBold'; $k.Margin = '0,8,0,0'
    [void]$sp.Children.Add($k)
    [Windows.Controls.Grid]::SetColumn($sp, 1)
    [void]$g.Children.Add($ic); [void]$g.Children.Add($sp)
    return (New-MenuBorder $g '16,14' 14 $P.msgBg $P.warn)
}

function Get-MenuAgo($Minutes) {
    # "less than a minute ago", "1 minute ago", "N minutes ago", "N hours ago".
    $n = [int]$Minutes
    if ($n -lt 1) { return 'less than a minute ago' }
    if ($n -lt 120) { return "$n minute$(if ($n -ne 1) { 's' }) ago" }
    return "$([int][math]::Floor($n / 60)) hours ago"
}

function New-MenuExisting($Job) {
    <# The amber "This device already has a job" card on Check and start (HANDOFF (58g), (62d); Nick: "7 is good, but i think he selected
       something wrong and needed to redo it"): which job, who started it and where it got to, and that Enter starts over (the old job is
       cancelled and says why). #>
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 40 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    $ic = New-Object Windows.Controls.Border -Property @{ Width = 22; Height = 22; CornerRadius = 11; VerticalAlignment = 'Top'; HorizontalAlignment = 'Left'; Margin = '0,1,0,0'; Background = $P.warnIcBg }
    $ic.Child = New-Object Windows.Controls.TextBlock -Property @{ Text = '?'; FontSize = 13; FontWeight = 'Bold'; HorizontalAlignment = 'Center'; VerticalAlignment = 'Center'; Foreground = $P.warn }
    $sp = New-Object Windows.Controls.StackPanel
    $num = [string]$Job.number
    # The serial's other open jobs (laptop (68b): existingJob.alsoOpen); Start Over ends every one of them, so the card names them all.
    $others = @(@($Job.alsoOpen) | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -and $_ -ne $num })
    $title = $(if ($others.Count) { "This device already has $($others.Count + 1) open jobs" } else { 'This device already has a job' })
    [void]$sp.Children.Add((New-MenuText $title 16 $P.warnInk 'SemiBold'))
    $seq = Get-MenuWords $Job.sequence
    $what = $(if ($seq) { "$num with $seq" } else { $num })
    $at = $(if ([string]$Job.stepName) { [string]$Job.stepName } elseif ([string]$Job.step) { [string]$Job.step } else { [string]$Job.state })
    $by = $(if ([string]$Job.startedBy) { " by $($Job.startedBy)" } else { '' })
    $ends = $(if (-not $others.Count) { "$num is cancelled and says why." } elseif ($others.Count -eq 1) { "$num and $($others[0]) are both cancelled and say why." }
        else { "$num, $(@($others | Select-Object -First ($others.Count - 1)) -join ', ') and $($others[-1]) are all cancelled and say why." })
    # A job scheduled in ServiceNow and not started yet (laptop (71b): state scheduled): Start Over keeps its site, owner, ticket and software.
    if ($Job.scheduled -eq $true -or [string]$Job.state -eq 'scheduled') {
        $ago = $(if ($null -ne $Job.minutesAgo -and "$($Job.minutesAgo)" -ne '') { ", $(Get-MenuAgo $Job.minutesAgo)" } else { '' })
        $text = "$what was scheduled for this device$by$ago. Start over with what you picked here instead? $ends Its site, owner, ticket and software carry over."
    }
    else { $text = "$what, started $(Get-MenuAgo $Job.minutesAgo)$by$(if ($at) { ", now at $at" }). Start over with what you picked here? $ends" }
    $script:menuDrawn.Add("existingText|$text")
    $t = New-MenuText $text 15 $P.ink; $t.LineHeight = 22; $t.Margin = '0,4,0,0'
    [void]$sp.Children.Add($t)
    $k = New-MenuText 'Press Enter to start over, Esc to go back.' 14 $P.warn 'SemiBold'; $k.Margin = '0,8,0,0'
    [void]$sp.Children.Add($k)
    [Windows.Controls.Grid]::SetColumn($sp, 1)
    [void]$g.Children.Add($ic); [void]$g.Children.Add($sp)
    return (New-MenuBorder $g '16,14' 14 $P.msgBg $P.warn)
}

function Get-MenuWords($Value) {
    # A field ServiceNow may send as text or as a record ({ name } or { number }).
    if ($null -eq $Value) { return '' }
    if ($Value -is [string]) { return $Value.Trim() }
    if ($Value.name) { return ([string]$Value.name).Trim() }
    if ($Value.number) { return ([string]$Value.number).Trim() }
    return ''
}
function New-MenuScheduled($s, $q, [bool] $On, [bool] $Startable) {
    <# "Scheduled for This Device" (approved mockup, laptop (71c)): the job ServiceNow holds for this serial, above the list. Lit, Enter
       starts it in one key with its own name, site, owner, ticket and software; the erase line is on the card, so Enter on it is the
       confirmation, as Erase and Install is on Check and start. Not startable: amber, with ServiceNow's reason, and the list is lit. #>
    $m = $script:m
    $sp = New-Object Windows.Controls.StackPanel
    $top = New-Object Windows.Controls.DockPanel -Property @{ LastChildFill = $true }
    $num = New-MenuText ([string]$q.number) 14 $P.muted 'Normal' 'NoWrap'; $num.FontFamily = $Mono; $num.VerticalAlignment = 'Center'
    [Windows.Controls.DockPanel]::SetDock($num, 'Right'); [void]$top.Children.Add($num)
    $lbl = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal'; VerticalAlignment = 'Center' }
    Set-Spaced $lbl 'SCHEDULED FOR THIS DEVICE' 12 0.18 $(if ($Startable) { $P.accent } else { $P.warn }) 'SemiBold'
    [void]$top.Children.Add($lbl)
    [void]$sp.Children.Add($top)
    $seqName = $(if (([string]$q.sequence).Trim()) { ([string]$q.sequence).Trim() } else { [string](Get-MenuSchedSequence $s $q).name })
    $title = New-MenuText $seqName $(if ($Startable) { 22 } else { 19 }) $P.ink; $title.Margin = '0,8,0,0'
    [void]$sp.Children.Add($title)
    # Who scheduled it, and how long ago when ServiceNow says (its minutes; the boot image's clock is not trusted).
    $by = @(); $who = Get-MenuWords $q.scheduledBy
    if ($who) { $by += "Scheduled by $who" }
    if ($null -ne $q.minutesAgo -and [string]$q.minutesAgo -ne '') { $by += (Get-MenuAgo $q.minutesAgo) }
    if ($by.Count) { $b1 = New-MenuText ($by -join ', ') 14 $P.muted; $b1.Margin = '0,3,0,0'; [void]$sp.Children.Add($b1) }
    $script:menuDrawn.Add("sched|$($q.number)|$(if ($On) { 'on' } else { 'off' })|$(if ($Startable) { 'go' } else { 'no' })|$seqName|$($by -join ', ')")
    # What it brings, as ServiceNow scheduled it: the name (its site lit), owner, ticket and software.
    $pairs = @()
    $dn = ([string]$q.deviceName).Trim(); if ($dn) { $pairs += , @('Name', $dn) }
    foreach ($f in @(@('Owner', (Get-MenuWords $q.owner)), @('Ticket', (Get-MenuWords $q.ticket)), @('Software', (Get-MenuSchedSoftware $q)))) { if ($f[1]) { $pairs += , $f } }
    # A device of a technician's batch (laptop (81c) scheduledJob.batch): which batch, and which of its devices this is.
    $bt = $q.batch
    if ($bt -and ([string]$bt.number).Trim() -and ($bt.index -as [int]) -gt 0 -and ($bt.total -as [int]) -gt 0) { $pairs += , @('Batch', "$(([string]$bt.number).Trim()), device $([int]$bt.index) of $([int]$bt.total)") }
    if ($Startable -and $pairs.Count) {
        $kv = New-Object Windows.Controls.Grid -Property @{ Margin = '0,10,0,0' }
        [void]$kv.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 92 }))
        [void]$kv.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
        for ($i = 0; $i -lt $pairs.Count; $i++) {
            [void]$kv.RowDefinitions.Add((New-Object Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
            $k = New-MenuText $pairs[$i][0] 14 $P.faint 'Normal' 'NoWrap'; $k.Margin = '0,3,0,3'
            $v = New-MenuText '' 14.5 $P.ink; $v.Margin = '0,3,0,3'
            if ($pairs[$i][0] -eq 'Name' -and $pairs[$i][1].IndexOf('-') -gt 0) {
                $cut = $pairs[$i][1].IndexOf('-')
                $r = New-Object Windows.Documents.Run $pairs[$i][1].Substring(0, $cut); $r.Foreground = $P.accent; $r.FontWeight = 'SemiBold'
                [void]$v.Inlines.Add($r); [void]$v.Inlines.Add((New-Object Windows.Documents.Run $pairs[$i][1].Substring($cut).Replace('-', [string][char]0x2011)))
            }
            else { $v.Text = $pairs[$i][1] }
            [Windows.Controls.Grid]::SetRow($k, $i); [Windows.Controls.Grid]::SetRow($v, $i); [Windows.Controls.Grid]::SetColumn($v, 1)
            [void]$kv.Children.Add($k); [void]$kv.Children.Add($v)
            $script:menuDrawn.Add("sched-kv|$($pairs[$i][0])|$($pairs[$i][1])")
        }
        [void]$sp.Children.Add($kv)
    }
    if ($Startable) {
        # The erase line: Enter on this card erases, so the card says so.
        $drive = Get-MenuDrive $s
        $erase = if ($q.wipe) { 'Starting it wipes every internal drive. The last four characters of the serial come next.' }
            elseif ($drive) { "Starting it erases every internal drive. Windows goes on the $($drive.sizeGB) GB $($drive.bus) disk." } else { 'Starting it erases every internal drive.' }
        $et = New-MenuText $erase 14 $P.warnInk; $et.LineHeight = 20
        $eb = New-MenuBorder $et '12,8' 10 $P.boxBg $P.line; $eb.Margin = '0,12,0,0'
        [void]$sp.Children.Add($eb)
        $script:menuDrawn.Add("sched-erase|$erase")
        if ($On) {
            $go = New-Object Windows.Controls.WrapPanel -Property @{ Margin = '0,14,0,0' }
            $btn = New-MenuBorder (New-MenuText $(if ($m.busy) { 'Starting...' } else { 'Start This Job' }) 17 $P.ink 'Normal' 'NoWrap') '22,11' 12 $P.btnBg $P.btnLine
            $btn.Tag = 'sched'; $btn.Margin = '0,0,18,0'; if ($m.busy) { $btn.Opacity = 0.4 }
            [void]$go.Children.Add($btn)
            $keys = New-MenuKeys @(@('Enter', 'Start'), @('Down', 'All task sequences')); $keys.VerticalAlignment = 'Center'
            [void]$go.Children.Add($keys)
            [void]$sp.Children.Add($go)
        }
        else {
            $back = New-MenuText 'Up from the top of the list comes back to it.' 13 $P.faint; $back.Margin = '0,10,0,0'
            [void]$sp.Children.Add($back)
        }
    }
    else {
        # ServiceNow's reason (startable false, its why), or its words when Start was refused.
        $why = $(if ($s.scheduledRefused -and [string]$s.scheduledRefused.number -eq [string]$q.number -and ([string]$s.scheduledRefused.why).Trim()) { ([string]$s.scheduledRefused.why).Trim() }
            elseif (([string]$q.why).Trim()) { ([string]$q.why).Trim() } else { 'This tech code cannot start this job.' })
        $wt = New-MenuText $why 14.5 $P.warnInk; $wt.LineHeight = 21; $wt.Margin = '0,10,0,0'
        [void]$sp.Children.Add($wt)
        $tail = New-MenuText 'Pick a task sequence below, or ask a technician who can start it.' 13.5 $P.muted; $tail.Margin = '0,6,0,0'
        [void]$sp.Children.Add($tail)
        $script:menuDrawn.Add("sched-why|$why")
    }
    if ($On) { $b = New-MenuBorder $sp '20,16' 16 $P.sel $P.selLine; $b.BorderThickness = 2
        $b.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ Color = (C '#86CBFF'); BlurRadius = 30; ShadowDepth = 0; Opacity = 0.2 } }
    elseif ($Startable) { $b = New-MenuBorder $sp '20,16' 16 $P.glass $P.line }
    else { $b = New-MenuBorder $sp '20,14' 16 $P.msgBg $P.msgLine }
    $b.Margin = '0,0,0,12'; $b.Tag = 'sched'; if ($Startable) { $b.Cursor = 'Hand' }
    return $b
}
function New-MenuRow($q, [bool] $On, [int] $Index) {
    # One card (mockup .seq): the name and the time, then the join tag and what it does. Windows 10 cards are a little quieter
    # unless lit; a wipe has a red edge.
    $group = Get-MenuGroup $q
    $old = $group -eq 'w10'; $wipe = $group -eq 'wipe'
    $g = New-Object Windows.Controls.Grid
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 36 }))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    [void]$g.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 'Auto' }))
    foreach ($r in 1..2) { [void]$g.RowDefinitions.Add((New-Object Windows.Controls.RowDefinition -Property @{ Height = 'Auto' })) }
    $dot = New-Object Windows.Shapes.Ellipse -Property @{ Width = 14; Height = 14; StrokeThickness = 2; VerticalAlignment = 'Center'; HorizontalAlignment = 'Left' }
    $lit = if ($wipe) { $P.danger } else { $P.accent }
    if ($On) { $dot.Stroke = $lit; $dot.Fill = $lit } else { $dot.Stroke = $(if ($wipe) { $P.wipeDot } else { $P.ghost }) }
    # No "Recommended for this model" tag (laptop and Nick, 2026-10-15: misleading with this many models).
    $title = New-Object Windows.Controls.TextBlock -Property @{ Text = [string]$q.name; FontSize = $(if ($old) { 17 } else { 19 }); TextWrapping = 'Wrap'; VerticalAlignment = 'Center' }
    $title.Foreground = if ($wipe) { $P.dangerInk } else { $P.ink }
    [Windows.Controls.Grid]::SetColumn($title, 1)
    $mins = New-MenuText $(if ($q.minutes) { "About $($q.minutes) min" } else { '' }) 13.5 $P.faint 'Normal' 'NoWrap'; $mins.Margin = '14,0,0,0'; $mins.VerticalAlignment = 'Center'
    [Windows.Controls.Grid]::SetColumn($mins, 2)
    $row2 = New-Object Windows.Controls.DockPanel -Property @{ Margin = '0,8,0,0'; LastChildFill = $true }
    $tag = New-MenuJoinTag $q
    [Windows.Controls.DockPanel]::SetDock($tag, 'Left')
    [void]$row2.Children.Add($tag)
    if ($q.description) {
        $desc = New-MenuText ([string]$q.description) 13.5 $P.muted; $desc.LineHeight = 19; $desc.Margin = '12,0,0,0'; $desc.VerticalAlignment = 'Center'
        [void]$row2.Children.Add($desc)
    }
    [Windows.Controls.Grid]::SetRow($row2, 1); [Windows.Controls.Grid]::SetColumn($row2, 1); [Windows.Controls.Grid]::SetColumnSpan($row2, 2)
    foreach ($c in $dot, $title, $mins, $row2) { [void]$g.Children.Add($c) }
    if ($wipe) {
        $b = New-MenuBorder $g '15,13,18,13' 16 $(if ($On) { $P.wipeOnBg } else { $P.wipeBg }) $(if ($On) { $P.wipeEdgeOn } else { $P.wipeEdge })
        $b.BorderThickness = '4,1,1,1'
    }
    else { $b = New-MenuBorder $g $(if ($old) { '18,10' } else { '18,13' }) 16 $(if ($On) { $P.sel } else { $P.glass }) $(if ($On) { $P.selLine } else { $P.line }) }
    if ($old -and -not $On) { $b.Opacity = 0.72 }
    $b.Margin = '0,0,0,10'; $b.Tag = "row:$Index"; $b.Cursor = 'Hand'
    if ($On) { $b.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ Color = (C $(if ($wipe) { '#FF8A80' } else { '#86CBFF' })); BlurRadius = 30; ShadowDepth = 0; Opacity = $(if ($wipe) { 0.14 } else { 0.18 }) } }
    $script:menuDrawn.Add("card|$($q.id)|$(Get-MenuJoinKind $q)$(if ($On) { '|on' })")
    return $b
}

#region Input: keys, text, mouse and touch
function Invoke-MenuStartScheduled($s) {
    # One key (laptop (71a)): ServiceNow starts the scheduled job itself, the same job number, with its own site, owner, ticket and
    # software. A wipe still asks for the serial's last four characters on Check and start first.
    $m = $script:m; $q = Get-MenuScheduled $s
    if ($m.busy -or -not $q -or -not (Test-MenuSchedStartable $s)) { return }
    if ($q.wipe) { $m.chosen = Get-MenuSchedSequence $s $q; $m.schedJob = [string]$q.number; $m.view = 'details'; $m.focus = 1; $m.confirm = ''; $m.error = ''; $m.sure = $false; return }
    Send-MenuInput @{ action = 'start'; scheduledJob = [string]$q.number; replace = $false; menuShownAt = $m.shownAt; startPressedAt = [DateTime]::UtcNow.ToString('o') }
}
function Invoke-MenuStart($s) {
    $m = $script:m
    if ($m.busy -or $m.view -ne 'details' -or -not $m.chosen) { return }
    $site = Get-MenuSite $s
    $wipe = [bool]$m.chosen.wipe
    # The scheduled wipe (Invoke-MenuStartScheduled): its own site, only the serial's last four characters asked here.
    if ($m.schedJob) {
        if ($wipe -and $m.confirm -ine (Get-MenuSerialTail $s)) { return }
        $go = @{ action = 'start'; scheduledJob = $m.schedJob; replace = $false; menuShownAt = $m.shownAt; startPressedAt = [DateTime]::UtcNow.ToString('o') }
        if ($wipe) { $go.confirmSerial = $m.confirm.ToUpperInvariant() }
        Send-MenuInput $go
        return
    }
    if (-not (Test-MenuSiteOk $s $site)) { return }
    if ($wipe -and $m.confirm -ine (Get-MenuSerialTail $s)) { return }
    $go = @{ action = 'start'; sequenceId = [string]$m.chosen.id; site = $site; keepUserData = [bool](-not $wipe -and $m.keep -and $s.menu.userFiles.offered)
        menuShownAt = $m.shownAt; startPressedAt = [DateTime]::UtcNow.ToString('o') }
    if ($wipe) { $go.confirmSerial = $m.confirm.ToUpperInvariant() }
    if ($m.vmName) {
        if (-not (Test-MenuNameOk $s $m.vmName)) { $m.error = 'A device name is 1 to 15 letters, digits or hyphens, starts with a letter or digit, and is not all digits.'; return }
        $go.name = $m.vmName
    }
    # Start over (HANDOFF (62d)): the first Start says replace: false, so ServiceNow may answer that this device already has a job; Start
    # again on that card says replace: true (the old job is cancelled and says why). The "Are you sure?" already answered stays answered.
    $replace = $false
    if ($m.existing) { $replace = $true; $m.existing = $null; if (([string]$m.chosen.confirm).Trim()) { $m.sure = $true } }
    # Are you sure? A sequence with ServiceNow's confirm (an unusual pick for this device) asks first; only the second Start goes,
    # and says it was confirmed. No confirm: it starts at once, as before.
    if (([string]$m.chosen.confirm).Trim()) {
        if (-not $m.sure) { $m.sure = $true; $m.error = ''; return }
        $go.confirmed = $true
    }
    $go.replace = $replace
    $m.sure = $false
    Send-MenuInput $go
}
function Get-MenuSerialTail($s) {
    $serial = ([string]$s.device.serial).Trim()
    if ($serial.Length -le 4) { return $serial }
    return $serial.Substring($serial.Length - 4)
}
function Invoke-MenuKey([string] $Key, [bool] $Shift) {
    $s = $script:state; $m = $script:m
    if (-not $s -or [string]$s.state -notin 'menu', 'code') { return $false }
    switch ($m.view) {
        'list' {
            $list = @(Get-MenuSequences $s)
            # The page: the cards that fit in the list now (Update-MenuScrollCues), less one so the last stays in sight.
            $page = $(if ($script:menuList -and $script:menuList.page) { [int]$script:menuList.page } else { 3 })
            # The scheduled job's card (laptop (71c)): Enter starts it, Down goes into the full list; Up at the top or Home comes back.
            if ($m.onSched) {
                if ($Key -eq 'Return') { Invoke-MenuStartScheduled $s; Show-MenuView $s; return $true }
                if ($Key -in 'Down', 'PageDown', 'Next', 'Tab') { $m.onSched = $false; $m.sel = 0; $m.scroll = 0.0; $m.reveal = $true; Show-MenuView $s; return $true }
                if ($Key -in 'Up', 'Home', 'PageUp', 'Prior') { return $true }
                if ($Key -eq 'End') { $m.onSched = $false }
            }
            elseif ($Key -in 'Up', 'Home' -and ($Key -eq 'Home' -or $m.sel -eq 0) -and -not $m.filter -and $s.menu.scheduledJob -and (Test-MenuSchedStartable $s)) {
                $m.onSched = $true; $m.scroll = 0.0; $m.reveal = $true; Show-MenuView $s; return $true
            }
            switch ($Key) {
                'Down' { $m.sel = [math]::Min($list.Count - 1, $m.sel + 1); $m.reveal = $true }
                'Up' { $m.sel = [math]::Max(0, $m.sel - 1); $m.reveal = $true }
                # WPF names PageDown and PageUp Next and Prior too.
                { $_ -in 'PageDown', 'Next' } { $m.sel = [math]::Max(0, [math]::Min($list.Count - 1, $m.sel + $page)); $m.reveal = $true }
                { $_ -in 'PageUp', 'Prior' } { $m.sel = [math]::Max(0, $m.sel - $page); $m.reveal = $true }
                'Home' { $m.sel = 0; $m.reveal = $true }
                'End' { $m.sel = [math]::Max(0, $list.Count - 1); $m.reveal = $true }
                'Return' { if ($list.Count) { $m.chosen = $list[$m.sel]; $m.view = 'details'; $m.focus = $(if ($m.chosen.wipe) { 1 } else { 0 }); $m.error = ''; $m.confirm = ''; $m.sure = $false } }
                'Back' { if ($m.filter) { $m.filter = $m.filter.Substring(0, $m.filter.Length - 1); $m.sel = 0; $m.scroll = 0.0; $m.reveal = $true } }
                # Not you? Back to the code screen on the same claim; a new code opens that person's menu (contract draft 6).
                'Escape' { if ($m.filter) { $m.filter = ''; $m.sel = 0; $m.scroll = 0.0; $m.reveal = $true } elseif ($s.signedIn) { $m.view = 'code'; $m.digits = ''; $m.error = '' } }
                default { return $false }
            }
        }
        'details' {
            $sites = @(Get-MenuSites $s)
            # The "Are you sure?" card: Enter starts, Esc goes back to the details; a change on the form puts it away (Start asks again).
            if ($m.sure -and $Key -in 'Escape', 'Tab', 'Back', 'Left', 'Right', 'Space') {
                $m.sure = $false
                if ($Key -eq 'Escape') { Show-MenuView $s; return $true }
            }
            # The start-over card: Enter starts over (Invoke-MenuStart), Esc goes back to the details, a change on the form puts it away.
            if ($m.existing -and $Key -in 'Escape', 'Tab', 'Back', 'Left', 'Right', 'Space') {
                $m.existing = $null
                if ($Key -eq 'Escape') { Show-MenuView $s; return $true }
            }
            switch ($Key) {
                'Escape' { if (-not $m.busy) { if ($m.sitePick) { $m.sitePick = $false } elseif ($m.vmName) { $m.vmName = ''; $m.error = '' } elseif ($m.typed) { $m.typed = '' } else { $m.view = 'list'; $m.error = ''; if ($m.schedJob) { $m.schedJob = ''; $m.onSched = $true } } } }
                'Tab' { $m.focus = ($m.focus + 1) % 2 }
                'Return' { Invoke-MenuStart $s }
                'Back' {
                    if ($m.focus -eq 0 -and $m.vmName) { $m.vmName = $m.vmName.Substring(0, $m.vmName.Length - 1); $m.error = '' }
                    elseif ($m.focus -eq 0 -and $m.typed) { $m.typed = $m.typed.Substring(0, $m.typed.Length - 1); $m.error = '' }
                    elseif ($m.chosen.wipe -and $m.confirm) { $m.confirm = $m.confirm.Substring(0, $m.confirm.Length - 1) }
                }
                { $_ -in 'Left', 'Right', 'Space' } {
                    if ($m.focus -eq 0 -and $Key -ne 'Space' -and $sites.Count) {
                        $step = if ($Key -eq 'Right') { 1 } else { -1 }
                        # From a typed code, the picker starts at that code if it is listed.
                        if ($m.typed) { $m.siteIx = [array]::IndexOf([string[]]$sites, $m.typed); $m.typed = ''; if ($m.siteIx -ge 0) { $step = 0 } }
                        $m.siteIx = if ($m.siteIx -lt 0) { 0 } else { ($m.siteIx + $step + $sites.Count) % $sites.Count }
                    }
                    elseif ($m.focus -eq 1 -and -not $m.chosen.wipe -and $s.menu.userFiles.offered) { $m.keep = -not $m.keep }
                }
                default { return $false }
            }
        }
        'code' {
            $len = if ($s.techCode.length) { [int]$s.techCode.length } else { 6 }
            if ($m.busy) { return $true }
            switch ($Key) {
                'Back' { if ($m.digits) { $m.digits = $m.digits.Substring(0, $m.digits.Length - 1) } }
                'Return' { if ($m.digits.Length -ge $len -and $m.digits.Length -le (Get-MenuCodeMax $s)) { $code = $m.digits; $m.digits = ''; Send-MenuInput @{ action = 'code'; techCode = $code } } }
                default { return $false }
            }
        }
        default { return $false }
    }
    Show-MenuView $s
    return $true
}
function Get-MenuCodeHint([int] $Typed, [int] $Short, [int] $Personal) {
    # Under the code boxes, by digits typed (contract draft 6, the mockup's words).
    if ($Typed -le 0) { return "Your own code has $Personal digits. A 5-minute code has $Short." }
    if ($Typed -lt $Short) { return "$($Short - $Typed) more for a 5-minute code, $($Personal - $Typed) more for your own code." }
    if ($Typed -eq $Short) { return "Press Enter for a 5-minute code, or keep typing your own $Personal-digit code." }
    if ($Typed -lt $Personal) { $n = $Personal - $Typed; return "$n more digit$(if ($n -ne 1) { 's' }) for your own code." }
    return 'Press Enter to continue.'
}
function Get-MenuCodeMax($s) {
    # A personal code is techCode.length digits; the global tech password may be longer, up to techCode.maxLength (laptop, 2026-10-10).
    $len = if ($s.techCode.length) { [int]$s.techCode.length } else { 6 }
    if ($s.techCode.maxLength -and [int]$s.techCode.maxLength -gt $len) { return [int]$s.techCode.maxLength }
    return $len
}
function Invoke-MenuText([string] $Text) {
    $s = $script:state; $m = $script:m
    if (-not $s -or [string]$s.state -notin 'menu', 'code' -or -not $Text) { return }
    # Typing on Check and start puts the "Are you sure?" card away.
    $unsure = $m.view -eq 'details' -and ($m.sure -or $m.existing) -and $Text -match '^[A-Za-z0-9-]$'
    if ($unsure) { $m.sure = $false; $m.existing = $null }
    if ($m.view -eq 'list' -and $Text -match '^[A-Za-z0-9 .-]$') { $m.filter += $Text; $m.sel = 0; $m.scroll = 0.0; $m.reveal = $true; $m.onSched = $false; Show-MenuView $s }
    elseif ($m.view -eq 'details' -and $m.focus -eq 0 -and $s.menu.naming.nameEditable -and -not $m.busy -and $Text -match '^[A-Za-z0-9-]$') {
        # A virtual machine's name, typed whole (up to 15 letters, digits or hyphens); ServiceNow checks it again at Start.
        if ($m.vmName.Length -lt 15) { $m.vmName += $Text.ToUpperInvariant(); $m.error = ''; Show-MenuView $s }
    }
    elseif ($m.view -eq 'details' -and $m.focus -eq 0 -and $s.menu.naming.typeSite -and -not $m.busy -and $Text -match '^[A-Za-z0-9]$') {
        # The Name field takes a typed site code: up to 6 letters or digits, upper-case.
        if ($m.typed.Length -lt 6) { $m.typed += $Text.ToUpperInvariant(); $m.error = ''; Show-MenuView $s }
    }
    elseif ($m.view -eq 'details' -and $m.chosen.wipe -and -not $m.busy -and $Text -match '^[A-Za-z0-9]$') {
        if ($m.confirm.Length -lt 4) { $m.confirm += $Text; $m.error = ''; Show-MenuView $s }
    }
    elseif ($m.view -eq 'code' -and -not $m.busy -and $Text -match '^\d$') {
        if ($m.digits.Length -lt (Get-MenuCodeMax $s)) { $m.digits += $Text; $m.error = ''; Show-MenuView $s }
    }
    elseif ($unsure) { Show-MenuView $s }
}
function Invoke-MenuClick($Source) {
    # Mouse and touch: a row picks a sequence (a second press continues), a field takes focus, the button starts.
    $s = $script:state; $m = $script:m
    if (-not $s -or [string]$s.state -notin 'menu', 'code') { return }
    for ($e = $Source; $e; $e = Get-MenuParent $e) {
        if ($e -is [Windows.FrameworkElement] -and $e.Tag) {
            $tag = [string]$e.Tag
            # A second press of Start goes; anything else on the form puts the "Are you sure?" card away.
            if ($m.view -eq 'details' -and $tag -ne 'start') { $m.sure = $false; $m.existing = $null }
            if ($tag -like 'row:*') {
                $i = [int]$tag.Substring(4)
                # The list stays where it was; a card cut off at an edge comes fully into view.
                if ($i -eq $m.sel -and -not $m.onSched) { [void](Invoke-MenuKey 'Return' $false) } else { $m.sel = $i; $m.onSched = $false; $m.reveal = $true; Show-MenuView $s }
            }
            elseif ($tag -eq 'sched') {
                # The scheduled job's card: a press lights it, a second press (or its button) starts it.
                if ($m.view -eq 'list' -and (Test-MenuSchedStartable $s)) { if ($m.onSched) { Invoke-MenuStartScheduled $s } else { $m.onSched = $true }; Show-MenuView $s }
            }
            elseif ($tag -like 'more:*') {
                # "N more below" pages the list that way, a page less a card's height, so the last card in view stays in sight.
                $l = $script:menuList
                if ($l) { [void](Move-MenuListScroll ($(if ($tag -eq 'more:up') { -1 } else { 1 }) * [math]::Max(60, [double]$l.sv.ViewportHeight - 90))) }
            }
            elseif ($tag -eq 'name') { $m.focus = 0; $m.sitePick = -not $m.sitePick; Show-MenuView $s }
            elseif ($tag -like 'site:*') {
                $sites = @(Get-MenuSites $s)
                $m.siteIx = [array]::IndexOf([string[]]$sites, $tag.Substring(5)); $m.typed = ''; $m.sitePick = $false; $m.focus = 0; $m.error = ''
                Show-MenuView $s
            }
            elseif ($tag -eq 'files') { $m.focus = 1; [void](Invoke-MenuKey 'Space' $false) }
            elseif ($tag -eq 'start') { Invoke-MenuStart $s; Show-MenuView $s }
            return
        }
        if ($e -eq $ui.MenuBox) { return }
    }
}
#endregion
