#Requires -Version 5.1
<#
.SYNOPSIS
    Nimbus splash: full-screen WPF view of the imaging job. Shows progress only, does no work.
.DESCRIPTION
    Built from docs/mockups/nimbus-splash.html (approved 2026-10-01). Reads a JSON state file
    (written by the bootstrap and the engine) twice a second and redraws: Claim, Assigned,
    In progress, Needs attention, Connect (NimbusConnect.ps1), Ready. The UI lives on a logical canvas of at least 1440x960,
    stretched to the screen's aspect ratio and scaled to its resolution, like the mockup. On a device the window covers the
    whole screen at any size, and nothing on it is ever cut off (Update-Fit): the menu's list scrolls first, then the UI scales
    down just enough to fit.
    Nothing snaps: the ring, the rail and changed text glide with native WPF animations (no script
    per frame), and between updates the ring creeps on by itself towards the end of the current
    step (state.creep), so it never sits still while Windows applies.
      -StateFile   state to follow (default X:\Nimbus\splash.json)
      -RenderTo    render one frame of the state file to a PNG and exit (tests)
      -Demo        cycle through sample states in a window (preview on any PC)
      -RecordTo    lab only: also save a frame every -RecordMs into this folder, to check the
                   animations frame by frame (the window opens off-screen)
      -Replace     take over from an older viewer: once this window has drawn, stop the viewers
                   started from that script path (the engine's splash replacing the stick's)
    Windows PowerShell 5.1, STA (powershell.exe -STA).
#>
param(
    [string] $StateFile = 'X:\Nimbus\splash.json',
    [string] $RenderTo,
    [int] $Width = 1440,
    [int] $Height = 960,
    [switch] $Demo,
    [switch] $Windowed,
    # With -RenderTo: render a built-in sample (claim, assigned, progress, attention, ready).
    [string] $Sample,
    [string] $RecordTo,
    [int] $RecordMs = 100,
    # With -Demo or -Sample: preview a company name beside the wordmark (NimbusCompanyName).
    [string] $Company,
    # Lab: draw in software, as WinPE does (it has no graphics driver), to measure the cost here.
    [switch] $SoftwareRender,
    # The splash ships with the engine (engine 0.8.0): the engine starts its own viewer with the
    # stick's script path here, and this one stops that viewer once it has drawn on top of it.
    [string] $Replace,
    # Lab, with -RenderTo: draw without fitting (Update-Fit), to prove the test's cut-off check finds an overflow.
    [switch] $NoFit
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Import-Module (Join-Path $PSScriptRoot 'NimbusQr.psm1') -Force
if ($SoftwareRender) { [Windows.Media.RenderOptions]::ProcessRenderMode = [Windows.Interop.RenderMode]::SoftwareOnly }
# Without a graphics driver (WinPE, and Windows before its drivers) WPF draws every frame on the
# CPU, and every moving pixel redraws all the layers beneath it, competing with the imaging work.
# Measured at 2560x1600 in software (lab\tools\Measure-SplashCost.ps1): clouds drifting 10% of a
# core, spinner and pulse 4%, ring creep glides 4%. So in software the clouds hold still, creep
# steps go straight to their value (1 or 2 pixels), and the spinner and pulse run at 8 frames a
# second; real changes still glide. With a GPU, everything runs at full motion.
$script:software = (([Windows.Media.RenderCapability]::Tier -shr 16) -eq 0) -or ([Windows.Media.RenderOptions]::ProcessRenderMode -eq 'SoftwareOnly')
$script:loopFps = if ($script:software) { 8 } else { 24 }
# The boot image (WinPE): only there can a running job be cancelled at the device (Show-CancelView).
$script:inWinPE = Test-Path 'HKLM:\SYSTEM\CurrentControlSet\Control\MiniNT'

#region Palette (mockup :root)
$conv = New-Object Windows.Media.BrushConverter
function B([string] $c) { $b = $conv.ConvertFromString($c); $b.Freeze(); return $b }
function C([string] $c) { return [Windows.Media.ColorConverter]::ConvertFromString($c) }
$P = @{
    ink = B '#EEF4FF'; muted = B '#ADDEE9FF'; faint = B '#70DEE9FF'; ghost = B '#29DEE9FF'
    accent = B '#86CBFF'; accent2 = B '#B7A8FF'; ok = B '#7BE3B5'; warn = B '#FFB65C'; warnInk = B '#FFD9A8'
    glass = B '#0DFFFFFF'; line = B '#1CFFFFFF'; panel = B '#0A1633'; qrBg = B '#F4F8FF'; qrInk = B '#0B1224'
    # The bench menu (docs/mockups/nimbus-bench-menu.html v4)
    boxBg = B '#08FFFFFF'; tagBg = B '#08FFFFFF'; sel = B '#1F86CBFF'; selLine = B '#A686CBFF'; okLine = B '#667BE3B5'
    entraLine = B '#6686CBFF'; domainLine = B '#73B7A8FF'; warnLine = B '#99FFB65C'; msgBg = B '#1AFFB65C'; msgLine = B '#59FFB65C'
    eraseBg = B '#14FFB65C'; eraseLine = B '#4DFFB65C'; warnIcBg = B '#2EFFB65C'; wasBg = B '#1286CBFF'; wasLine = B '#4D86CBFF'; wasIcBg = B '#2986CBFF'; okIcBg = B '#297BE3B5'
    togBg = B '#1FFFFFFF'; togOnBg = B '#407BE3B5'; togOnLine = B '#8C7BE3B5'; btnLine = B '#9986CBFF'
}
$P.btnBg = New-Object Windows.Media.LinearGradientBrush (C '#3886CBFF'), (C '#2EB7A8FF'), 0
$P.btnBg.Freeze()
$Sans = New-Object Windows.Media.FontFamily 'Segoe UI Variable Display, Segoe UI, Arial'
$Mono = New-Object Windows.Media.FontFamily 'Cascadia Mono, Consolas, Courier New'
#endregion

#region Layout (XAML for the static frame; lists, ring and rail are drawn in code)
[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Nimbus" WindowStyle="None" ResizeMode="NoResize" Background="#02040B" Topmost="True">
  <Grid x:Name="Root" Background="#02040B">
    <Viewbox Stretch="Uniform">
      <Grid x:Name="Stage" ClipToBounds="True">
        <Rectangle>
          <Rectangle.Fill>
            <LinearGradientBrush StartPoint="0,0" EndPoint="0,1">
              <GradientStop Color="#02050E" Offset="0"/><GradientStop Color="#061230" Offset="0.38"/>
              <GradientStop Color="#0E2352" Offset="0.68"/><GradientStop Color="#1A3470" Offset="1"/>
            </LinearGradientBrush>
          </Rectangle.Fill>
        </Rectangle>
        <Rectangle x:Name="SkyGlow" Fill="#FFFFFF" Opacity="0"/>
        <Image x:Name="Stars" Stretch="Fill"/>
        <Rectangle x:Name="Dawn2" Margin="-140,0,-140,-360" VerticalAlignment="Bottom" Height="900"/>
        <Rectangle x:Name="Dawn" Margin="-140,0,-140,-360" VerticalAlignment="Bottom" Height="900"/>
        <Canvas x:Name="Clouds2" Opacity="0.38" VerticalAlignment="Bottom" Height="480" Margin="-160,0,-160,-40"/>
        <Canvas x:Name="Clouds1" Opacity="0.55" VerticalAlignment="Bottom" Height="520" Margin="-160,0,-160,-80"/>
        <Rectangle>
          <Rectangle.Fill>
            <RadialGradientBrush Center="0.5,0.45" GradientOrigin="0.5,0.45" RadiusX="1.2" RadiusY="0.9">
              <GradientStop Color="#00000000" Offset="0.55"/><GradientStop Color="#8C000000" Offset="1"/>
            </RadialGradientBrush>
          </Rectangle.Fill>
        </Rectangle>

        <Grid x:Name="Ui" Margin="56,40,56,34" MaxWidth="1648">
          <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="*"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
          <DockPanel Grid.Row="0" LastChildFill="False">
            <StackPanel DockPanel.Dock="Left" Orientation="Horizontal">
              <Viewbox Width="42" Height="42" VerticalAlignment="Center">
                <Path Width="48" Height="48" StrokeThickness="1.8" StrokeLineJoin="Round"
                      Data="M14,34 h21 a8,8 0 0 0 0.9,-15.95 A11,11 0 0 0 14.6,20.5 A7,7 0 0 0 14,34 Z">
                  <Path.Stroke><LinearGradientBrush StartPoint="0,0" EndPoint="1,1"><GradientStop Color="#86CBFF" Offset="0"/><GradientStop Color="#B7A8FF" Offset="1"/></LinearGradientBrush></Path.Stroke>
                </Path>
              </Viewbox>
              <StackPanel Margin="16,0,0,0" VerticalAlignment="Center">
                <StackPanel Orientation="Horizontal">
                  <StackPanel x:Name="Wordmark" Orientation="Horizontal" VerticalAlignment="Center"/>
                  <Border x:Name="CompanyBox" Visibility="Collapsed" BorderThickness="1,0,0,0" Margin="20,3,0,3" Padding="20,0,0,0">
                    <TextBlock x:Name="Company" FontSize="23" FontWeight="Light" VerticalAlignment="Center" MaxWidth="560" TextTrimming="CharacterEllipsis"/>
                  </Border>
                </StackPanel>
                <StackPanel x:Name="Sub" Orientation="Horizontal" Margin="0,8,0,0"/>
              </StackPanel>
            </StackPanel>
            <StackPanel x:Name="Chips" DockPanel.Dock="Right" Orientation="Horizontal" VerticalAlignment="Center"/>
          </DockPanel>

          <Grid x:Name="MainGrid" Grid.Row="1" Margin="0,20,0,20" VerticalAlignment="Center">
            <Grid.ColumnDefinitions>
              <ColumnDefinition Width="360"/><ColumnDefinition Width="40"/><ColumnDefinition Width="*"/>
              <ColumnDefinition Width="40"/><ColumnDefinition Width="400"/>
            </Grid.ColumnDefinitions>
            <Border x:Name="DeviceCard" Grid.Column="0" VerticalAlignment="Center" CornerRadius="20" BorderThickness="1" Padding="26,22">
              <StackPanel>
                <StackPanel x:Name="DeviceHead" Orientation="Horizontal" Margin="0,0,0,16"/>
                <TextBlock x:Name="DName" FontSize="30" FontWeight="Light" TextWrapping="Wrap" Margin="0,0,0,14"/>
                <Grid x:Name="Kv"/>
                <Border x:Name="AttnQrBox" BorderThickness="0,1,0,0" Margin="0,20,0,0" Padding="0,20,0,0" Visibility="Collapsed">
                  <DockPanel>
                    <Border Width="132" Height="132" CornerRadius="10" Padding="8" DockPanel.Dock="Left"><Image x:Name="AttnQr" Stretch="Fill"/></Border>
                    <TextBlock x:Name="AttnText" Margin="16,0,0,0" VerticalAlignment="Center" TextWrapping="Wrap" FontSize="14" LineHeight="21"/>
                  </DockPanel>
                </Border>
              </StackPanel>
            </Border>

            <StackPanel Grid.Column="2" VerticalAlignment="Center" HorizontalAlignment="Center">
              <StackPanel x:Name="ClaimBox" HorizontalAlignment="Center" Visibility="Collapsed">
                <Border x:Name="ClaimQrBox" Width="250" Height="250" CornerRadius="18" Padding="14" HorizontalAlignment="Center"><Image x:Name="ClaimQr" Stretch="Fill"/></Border>
                <StackPanel x:Name="Code" Orientation="Horizontal" HorizontalAlignment="Center" Margin="0,16,0,0"/>
              </StackPanel>
              <Grid x:Name="RingWrap" Width="320" Height="320" HorizontalAlignment="Center">
                <Viewbox><Canvas x:Name="Ring" Width="400" Height="400"/></Viewbox>
                <StackPanel VerticalAlignment="Center" HorizontalAlignment="Center">
                  <StackPanel Orientation="Horizontal" HorizontalAlignment="Center">
                    <TextBlock x:Name="Pct" FontSize="96" FontWeight="ExtraLight"/>
                    <TextBlock x:Name="Unit" FontSize="34" Margin="4,0,0,12" VerticalAlignment="Bottom"/>
                  </StackPanel>
                  <TextBlock x:Name="Eta" FontSize="17" HorizontalAlignment="Center" Margin="0,10,0,0"/>
                </StackPanel>
              </Grid>
              <TextBlock x:Name="Title" FontSize="34" HorizontalAlignment="Center" TextAlignment="Center" TextWrapping="Wrap" Margin="0,22,0,0"/>
              <TextBlock x:Name="Detail" FontSize="17" MaxWidth="620" HorizontalAlignment="Center" TextAlignment="Center" TextWrapping="Wrap" LineHeight="25.5" Margin="0,10,0,0"/>
              <Border x:Name="UndoBox" Visibility="Collapsed" HorizontalAlignment="Center" MaxWidth="640" Margin="0,18,0,0" CornerRadius="12" BorderThickness="1" Padding="18,12">
                <StackPanel x:Name="UndoPanel"/>
              </Border>
            </StackPanel>

            <StackPanel x:Name="MenuBox" Grid.Column="2" VerticalAlignment="Center" MaxWidth="780" Visibility="Collapsed" Background="Transparent"/>
            <Border x:Name="SnCard" Grid.Column="4" VerticalAlignment="Center" CornerRadius="20" BorderThickness="1" Padding="26,22" Visibility="Collapsed">
              <StackPanel>
                <StackPanel x:Name="SnHead" Orientation="Horizontal" Margin="0,0,0,16"/>
                <Border Width="150" Height="150" CornerRadius="14" Padding="10" HorizontalAlignment="Center" x:Name="SnQrBox"><Image x:Name="SnQr" Stretch="Fill"/></Border>
                <StackPanel x:Name="SnCode" Orientation="Horizontal" HorizontalAlignment="Center" Margin="0,14,0,0"/>
                <TextBlock x:Name="SnText" FontSize="14" TextWrapping="Wrap" TextAlignment="Center" LineHeight="20" Margin="0,12,0,0"
                           Text="Scan it, or enter the code on Image a Device. Whoever starts first wins."/>
                <Border x:Name="SnWhoBox" BorderThickness="0,1,0,0" Margin="0,16,0,0" Padding="0,14,0,0">
                  <TextBlock x:Name="SnWho" FontSize="13.5"/>
                </Border>
              </StackPanel>
            </Border>
            <Border x:Name="GateCard" Grid.Column="4" VerticalAlignment="Center" CornerRadius="20" BorderThickness="1" Padding="26,22">
              <StackPanel>
                <StackPanel x:Name="GateHead" Orientation="Horizontal" Margin="0,0,0,16"/>
                <StackPanel x:Name="Gate"/>
                <Border x:Name="GateNoteBox" BorderThickness="0,1,0,0" Margin="0,12,0,0" Padding="0,12,0,0">
                  <TextBlock x:Name="GateNote" FontSize="13.5" TextWrapping="Wrap" LineHeight="19.5"/>
                </Border>
              </StackPanel>
            </Border>
          </Grid>

          <StackPanel Grid.Row="2">
            <Canvas x:Name="Rail" Height="60" Margin="90,26,90,0"/>
            <Grid Margin="0,18,0,0">
              <Grid.ColumnDefinitions><ColumnDefinition Width="*"/><ColumnDefinition Width="Auto"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions>
              <StackPanel x:Name="Log" Grid.Column="0" VerticalAlignment="Bottom">
                <StackPanel.OpacityMask>
                  <LinearGradientBrush StartPoint="0,0" EndPoint="0,1"><GradientStop Color="#00000000" Offset="0"/><GradientStop Color="#FF000000" Offset="0.5"/></LinearGradientBrush>
                </StackPanel.OpacityMask>
              </StackPanel>
              <TextBlock x:Name="Notice" Grid.Column="1" FontSize="14.5" MaxWidth="440" Margin="24,0" TextAlignment="Center" TextWrapping="Wrap" VerticalAlignment="Bottom"/>
              <TextBlock x:Name="Ver" Grid.Column="2" FontSize="12" HorizontalAlignment="Right" VerticalAlignment="Bottom"/>
            </Grid>
          </StackPanel>
        </Grid>

        <!-- Cancel a running job at the device (boot image only): Esc on the progress screen. -->
        <Grid x:Name="CancelLayer" Visibility="Collapsed">
          <Rectangle Fill="#D1020510"/>
          <Border x:Name="CancelCard" HorizontalAlignment="Center" VerticalAlignment="Center" Width="580" CornerRadius="20" BorderThickness="1" Padding="32,28,32,26">
            <StackPanel>
              <DockPanel>
                <Border x:Name="CancelIcon" DockPanel.Dock="Left" VerticalAlignment="Center" Margin="0,0,14,0"/>
                <TextBlock x:Name="CancelTitle" FontSize="30" FontWeight="Light" TextWrapping="Wrap" VerticalAlignment="Center"/>
              </DockPanel>
              <TextBlock x:Name="CancelText" FontSize="16.5" TextWrapping="Wrap" LineHeight="25" Margin="0,14,0,0"/>
              <WrapPanel x:Name="CancelButtons" Margin="0,24,0,0"/>
            </StackPanel>
          </Border>
        </Grid>
      </Grid>
    </Viewbox>
  </Grid>
</Window>
'@
$window = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $xaml))
$ui = @{}
$xaml.SelectNodes('//*[@*[local-name()="Name"]]') | ForEach-Object {
    $n = $_.Attributes | Where-Object LocalName -eq 'Name' | Select-Object -First 1
    $ui[$n.Value] = $window.FindName($n.Value)
}
$window.FontFamily = $Sans
$window.Foreground = $P.ink
foreach ($card in $ui.DeviceCard, $ui.GateCard, $ui.SnCard) { $card.Background = $P.glass; $card.BorderBrush = $P.line }
$ui.SnQrBox.Background = $P.qrBg; $ui.SnText.Foreground = $P.muted; $ui.SnWhoBox.BorderBrush = $P.line; $ui.SnWho.Foreground = $P.faint
foreach ($b in $ui.AttnQrBox, $ui.GateNoteBox) { $b.BorderBrush = $P.line }
$ui.AttnQrBox.Child.Children[0].Background = $P.qrBg
$ui.ClaimQrBox.Background = $P.qrBg
$glow = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ Color = (C '#86CBFF'); BlurRadius = 40; ShadowDepth = 0; Opacity = 0.25 }
$ui.ClaimQrBox.Effect = $glow
$ui.Pct.Foreground = $P.ink; $ui.Unit.Foreground = $P.faint; $ui.Eta.Foreground = $P.muted
$ui.Detail.Foreground = $P.muted; $ui.Notice.Foreground = $P.muted; $ui.GateNote.Foreground = $P.muted
$ui.Ver.Foreground = $P.faint; $ui.Ver.FontFamily = $Mono
$ui.AttnText.Foreground = $P.muted
$ui.CompanyBox.BorderBrush = $P.line; $ui.Company.Foreground = $P.muted
$ui.CancelCard.Background = B '#0B1838'; $ui.CancelCard.BorderBrush = $P.warnLine
$ui.CancelTitle.Foreground = $P.ink; $ui.CancelText.Foreground = $P.muted
#endregion

#region Helpers
$script:notesWritten = 0
function Write-ViewerNote([string] $Text) {
    # A line next to the state file for the lab and support (it goes up with the job's logs); at most 50 per viewer.
    if ($RenderTo -or $script:notesWritten -ge 50) { return }
    $script:notesWritten++
    try { Add-Content -Path "$StateFile.viewer.log" -Value ('{0} {1}' -f (Get-Date).ToString('HH:mm:ss'), $Text) } catch { }
}

#region Background work (never on the screen's thread)
<# Anything that can keep a caller waiting on another program (WMI, DNS, the network) runs as a loop in a runspace of its own (Nick,
   2026-11-12, test VM: "The connect screen stopped responding (doing: starting a domain check)": the screen's thread opened the
   runspace and started and ended every check itself). Here the screen's thread only creates a runspace, which opens in the
   background (OpenAsync), and starts the loop once it is open (Step-SplashWork, from the timers). The loop writes into its
   synchronized table, which the timers only read, and ends when that table's stop is set. #>
$script:bgWork = @{}
function Open-SplashWork([string] $Name) {
    $w = $script:bgWork[$Name]
    if (-not $w) {
        $rs = [runspacefactory]::CreateRunspace()
        $rs.OpenAsync()
        $w = @{ rs = $rs; state = 'idle'; ps = $null; handle = $null; next = $null; sync = $null }
        $script:bgWork[$Name] = $w
    }
    return $w
}
function Start-SplashWork([string] $Name, [scriptblock] $Script, $Sync) {
    # $Script (param($Sync)) runs as soon as the runspace is open; one at a time per name, so a loop still running is asked to stop
    # and the new one starts after it.
    $w = Open-SplashWork $Name
    if ($w.state -eq 'running' -and $w.sync) { $w.sync.stop = $true }
    $w.next = @{ script = $Script.ToString(); sync = $Sync }
    Step-SplashWork
    return $Sync
}
function Step-SplashWork {
    # From the timers: ends what finished (its error noted), starts what waits once its runspace is open. Never waits itself.
    foreach ($name in @($script:bgWork.Keys)) {
        $w = $script:bgWork[$name]
        if ($w.state -eq 'running' -and $w.handle.IsCompleted) {
            try { [void]$w.ps.EndInvoke($w.handle); if ($w.ps.Streams.Error.Count) { Write-ViewerNote "Background $name`: $($w.ps.Streams.Error[0])" } }
            catch { Write-ViewerNote "Background $name ended: $($_.Exception.Message)" }
            $w.ps.Dispose(); $w.ps = $null; $w.handle = $null; $w.state = 'idle'
            if ($w.sync) { $w.sync.ended = $true }
        }
        if ($w.next -and $w.state -eq 'idle') {
            $st = [string]$w.rs.RunspaceStateInfo.State
            if ($st -eq 'Opened') {
                $ps = [PowerShell]::Create(); $ps.Runspace = $w.rs
                [void]$ps.AddScript($w.next.script).AddArgument($w.next.sync)
                $w.sync = $w.next.sync; $w.next = $null
                $w.handle = $ps.BeginInvoke(); $w.ps = $ps; $w.state = 'running'
            }
            elseif ($st -in 'Broken', 'Closed') {
                Write-ViewerNote "Background $name could not start: its runspace is $st ($($w.rs.RunspaceStateInfo.Reason))"
                $w.next.sync.failed = $true; $w.next = $null
            }
        }
    }
}
#endregion

function Set-Spaced($Panel, [string] $Text, [double] $Size, [double] $Em, $Brush, [string] $Weight = 'Normal', $Font = $Sans) {
    # WPF has no letter-spacing; the mockup's tracked capitals are drawn letter by letter.
    $Panel.Children.Clear()
    foreach ($ch in $Text.ToCharArray()) {
        $t = New-Object Windows.Controls.TextBlock -Property @{ Text = [string]$ch; FontSize = $Size; Foreground = $Brush; FontWeight = $Weight; FontFamily = $Font }
        $t.Margin = New-Object Windows.Thickness 0, 0, ($Size * $Em), 0
        [void]$Panel.Children.Add($t)
    }
}

function Set-Rich($TextBlock, [string] $Text) {
    # " | " separators drawn faint, **bold** runs, as in the mockup's detail lines. Bold runs are
    # names and codes: their hyphens never break a line (NYC-LPF4XK2M1 stays whole).
    $TextBlock.Inlines.Clear()
    $parts = $Text -split ' \| '
    for ($i = 0; $i -lt $parts.Count; $i++) {
        if ($i) { $sep = New-Object Windows.Documents.Run '  |  '; $sep.Foreground = $P.ghost; $TextBlock.Inlines.Add($sep) }
        $bits = $parts[$i] -split '\*\*'
        for ($k = 0; $k -lt $bits.Count; $k++) {
            if (-not $bits[$k]) { continue }
            $r = New-Object Windows.Documents.Run $bits[$k]
            if ($k % 2) { $r.Text = $bits[$k].Replace('-', [string][char]0x2011); $r.FontWeight = 'SemiBold'; $r.Foreground = $P.ink }
            $TextBlock.Inlines.Add($r)
        }
    }
}

function New-QrImage([string] $Text) {
    $qr = New-NimbusQrMatrix -Text $Text
    $g = New-Object Windows.Media.GeometryGroup
    for ($y = 0; $y -lt $qr.Size; $y++) {
        $row = $qr.Rows[$y]
        for ($x = 0; $x -lt $qr.Size; $x++) {
            if ($row[$x] -eq '1') { $g.Children.Add((New-Object Windows.Media.RectangleGeometry (New-Object Windows.Rect $x, $y, 1.02, 1.02))) }
        }
    }
    $d = New-Object Windows.Media.DrawingGroup
    $d.Children.Add((New-Object Windows.Media.GeometryDrawing $P.qrInk, $null, $g))
    # Keep the full module grid even where the last row or column is light.
    $d.Children.Add((New-Object Windows.Media.GeometryDrawing ([Windows.Media.Brushes]::Transparent), $null, (New-Object Windows.Media.RectangleGeometry (New-Object Windows.Rect 0, 0, $qr.Size, $qr.Size))))
    $img = New-Object Windows.Media.DrawingImage $d
    $img.Freeze()
    return $img
}

function New-Stars([double] $w, [double] $h) {
    # Same idea as the mockup: seeded random stars, denser and brighter towards the top.
    $seed = 7
    $rng = { $script:seedState = ($script:seedState * 16807) % 2147483647; ($script:seedState - 1) / 2147483646 }
    $script:seedState = $seed
    $grp = New-Object Windows.Media.DrawingGroup
    $grp.Children.Add((New-Object Windows.Media.GeometryDrawing ([Windows.Media.Brushes]::Transparent), $null, (New-Object Windows.Media.RectangleGeometry (New-Object Windows.Rect 0, 0, $w, $h))))
    $n = [math]::Round($w * $h / 5300); $top = $h * 0.72
    for ($i = 0; $i -lt $n; $i++) {
        $y = [math]::Pow((& $rng), 1.6) * $top
        $a = (1 - $y / $top) * 0.8 * (& $rng) + 0.05
        $rad = if ((& $rng) -lt 0.06) { 1.4 } else { 0.8 }
        $x = (& $rng) * $w
        $c = [Windows.Media.Color]::FromArgb([byte]([math]::Min(255, $a * 255)), 220, 232, 255)
        $grp.Children.Add((New-Object Windows.Media.GeometryDrawing (New-Object Windows.Media.SolidColorBrush $c), $null, (New-Object Windows.Media.EllipseGeometry (New-Object Windows.Point $x, $y), $rad, $rad)))
    }
    $img = New-Object Windows.Media.DrawingImage $grp
    $img.Freeze()
    return $img
}

function Add-Clouds($Canvas, [int] $Seed, [double] $Width, [string] $Tint) {
    # The mockup's turbulence clouds, approximated with soft radial blobs (cheap without a GPU).
    $script:seedState = $Seed
    $rng = { $script:seedState = ($script:seedState * 16807) % 2147483647; ($script:seedState - 1) / 2147483646 }
    $Canvas.Children.Clear()
    $t = C $Tint
    for ($i = 0; $i -lt 26; $i++) {
        $w = 260 + (& $rng) * 520; $h = $w * (0.28 + (& $rng) * 0.2)
        $e = New-Object Windows.Shapes.Ellipse -Property @{ Width = $w; Height = $h }
        $brush = New-Object Windows.Media.RadialGradientBrush
        $brush.GradientStops.Add((New-Object Windows.Media.GradientStop ([Windows.Media.Color]::FromArgb([byte](70 + (& $rng) * 60), $t.R, $t.G, $t.B)), 0))
        $brush.GradientStops.Add((New-Object Windows.Media.GradientStop ([Windows.Media.Color]::FromArgb(0, $t.R, $t.G, $t.B)), 1))
        $e.Fill = $brush
        [Windows.Controls.Canvas]::SetLeft($e, (& $rng) * ($Width + 320) - $w / 2)
        [Windows.Controls.Canvas]::SetTop($e, 120 + (& $rng) * 340)
        [void]$Canvas.Children.Add($e)
    }
}

function Set-Dawn([string] $c1, [string] $c2) {
    $r1 = New-Object Windows.Media.RadialGradientBrush -Property @{ Center = '0.5,1'; GradientOrigin = '0.5,1'; RadiusX = 0.6; RadiusY = 0.55 }
    $r1.GradientStops.Add((New-Object Windows.Media.GradientStop (C $c1), 0)); $r1.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#00000000'), 0.7))
    $r2 = New-Object Windows.Media.RadialGradientBrush -Property @{ Center = '0.5,1'; GradientOrigin = '0.5,1'; RadiusX = 0.9; RadiusY = 0.7 }
    $r2.GradientStops.Add((New-Object Windows.Media.GradientStop (C $c2), 0)); $r2.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#00000000'), 0.75))
    $ui.Dawn.Fill = $r1; $ui.Dawn2.Fill = $r2
}

# Native WPF animations: the property glides on its own and nothing runs in PowerShell per frame.
# Renders for tests (-RenderTo) set the end value at once.
$script:animate = -not $RenderTo
function Start-Tween($Target, $Property, [double] $To, [double] $Seconds, [int] $Fps = 30, $From = $null, [string] $Ease = 'InOut') {
    if (-not $script:animate -or $Seconds -le 0) { $Target.BeginAnimation($Property, $null); $Target.SetValue($Property, $To); return }
    $an = New-Object Windows.Media.Animation.DoubleAnimation
    $an.To = $To
    if ($null -ne $From) { $an.From = [double]$From }
    $an.Duration = New-Object Windows.Duration ([TimeSpan]::FromSeconds($Seconds))
    switch ($Ease) {
        'InOut' { $e = New-Object Windows.Media.Animation.CubicEase; $e.EasingMode = 'EaseInOut'; $an.EasingFunction = $e }
        'Out'   { $e = New-Object Windows.Media.Animation.CubicEase; $e.EasingMode = 'EaseOut'; $an.EasingFunction = $e }
        'Back'  { $e = New-Object Windows.Media.Animation.BackEase; $e.EasingMode = 'EaseOut'; $e.Amplitude = 0.4; $an.EasingFunction = $e }
    }
    [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($an, $Fps)
    $Target.BeginAnimation($Property, $an)
}

function Show-Fresh($Element, [double] $Rise = 10, [double] $Seconds = 0.5, [int] $Fps = 30, [switch] $NoFade) {
    # Changed content fades in and settles into place instead of snapping.
    if (-not $script:animate) { return }
    if (-not $NoFade) { Start-Tween $Element ([Windows.UIElement]::OpacityProperty) 1 $Seconds $Fps 0 'Out' }
    if ($Rise) {
        $tt = $Element.RenderTransform -as [Windows.Media.TranslateTransform]
        if (-not $tt -or $tt.IsFrozen) { $tt = New-Object Windows.Media.TranslateTransform; $Element.RenderTransform = $tt }
        Start-Tween $tt ([Windows.Media.TranslateTransform]::YProperty) 0 $Seconds $Fps $Rise 'Out'
    }
}

function Show-Pop($Element) {
    # A ready check icon that changed (waiting, running, done) grows into place.
    if (-not $script:animate) { return }
    $Element.RenderTransformOrigin = '0.5,0.5'
    $sc = New-Object Windows.Media.ScaleTransform 0.4, 0.4
    $Element.RenderTransform = $sc
    Start-Tween $Element ([Windows.UIElement]::OpacityProperty) 1 0.45 30 0 'Out'
    Start-Tween $sc ([Windows.Media.ScaleTransform]::ScaleXProperty) 1 0.45 30 0.4 'Back'
    Start-Tween $sc ([Windows.Media.ScaleTransform]::ScaleYProperty) 1 0.45 30 0.4 'Back'
}

function Format-Span([double] $Seconds) {
    $t = [TimeSpan]::FromSeconds([math]::Max(0, [math]::Floor($Seconds)))
    if ($t.TotalHours -ge 1) { return '{0}:{1:00}:{2:00}' -f [math]::Floor($t.TotalHours), $t.Minutes, $t.Seconds }
    return '{0}:{1:00}' -f $t.Minutes, $t.Seconds
}
#endregion

#region Ring (mockup: ticks r186, track r160, gradient bar with glow)
$ticks = New-Object Windows.Shapes.Ellipse -Property @{ Width = 372; Height = 372; StrokeThickness = 12; Stroke = (B '#1AFFFFFF') }
$ticks.StrokeDashArray = New-Object Windows.Media.DoubleCollection (,[double[]]@((1 / 12), (11.1 / 12)))
[Windows.Controls.Canvas]::SetLeft($ticks, 14); [Windows.Controls.Canvas]::SetTop($ticks, 14)
# Track and bar share radius 160 around (200, 200): an Ellipse strokes inside its box.
$track = New-Object Windows.Shapes.Ellipse -Property @{ Width = 325; Height = 325; StrokeThickness = 5; Stroke = (B '#12FFFFFF') }
[Windows.Controls.Canvas]::SetLeft($track, 37.5); [Windows.Controls.Canvas]::SetTop($track, 37.5)
# The bar is one dash as long as the circle, slid along it by StrokeDashOffset. WPF animates that
# offset itself, eased, so the ring glides with no script per frame. Turned -90 degrees to start
# at the top; the gradient angle is turned back to match.
$ringLen = 2 * [math]::PI * 160 / 5
$bar = New-Object Windows.Shapes.Ellipse -Property @{ Width = 325; Height = 325; StrokeThickness = 5; StrokeDashCap = 'Round'; RenderTransformOrigin = '0.5,0.5' }
$bar.StrokeDashArray = New-Object Windows.Media.DoubleCollection (,[double[]]@($ringLen, $ringLen))
$bar.StrokeDashOffset = $ringLen
$bar.Visibility = 'Hidden'
$bar.RenderTransform = New-Object Windows.Media.RotateTransform -90
[Windows.Controls.Canvas]::SetLeft($bar, 37.5); [Windows.Controls.Canvas]::SetTop($bar, 37.5)
$barGlow = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ BlurRadius = 10; ShadowDepth = 0; Opacity = 0.65; Color = (C '#86CBFF') }
$bar.Effect = $barGlow
[void]$ui.Ring.Children.Add($ticks); [void]$ui.Ring.Children.Add($track); [void]$ui.Ring.Children.Add($bar)
$barGradient = New-Object Windows.Media.LinearGradientBrush (C '#86CBFF'), (C '#B7A8FF'), 135
$dashOffset = [Windows.Shapes.Shape]::StrokeDashOffsetProperty

$script:ringTarget = 0.0                     # where the ring is heading (0 to 1)
$script:ringAnimEnd = [datetime]::MinValue   # while before this, the number follows the ring
$script:pctMode = 'percent'                  # or 'countdown' (Assigned: seconds, not percent)
function Get-RingShown { return [math]::Max(0.0, [math]::Min(1.0, 1 - $bar.StrokeDashOffset / $ringLen)) }
function Set-Ring([double] $Fraction, [double] $Seconds = 0, [string] $Ease = 'InOut', [int] $Fps = 30) {
    # 0.0 and 1.0, not 0 and 1: with an int first argument PowerShell picks Math.Min(int, int)
    # and rounds the fraction to 0 or 1 (seen as a full ring at 62 percent).
    $f = [math]::Max(0.0, [math]::Min(1.0, $Fraction))
    Start-Tween $bar $dashOffset ($ringLen * (1 - $f)) $Seconds $Fps $null $Ease
    $script:ringTarget = $f
    # A dash of length 0 still draws its round caps: hide the bar at 0.
    $bar.Visibility = if ($f -gt 0.0005 -or (Get-RingShown) -gt 0.0005) { 'Visible' } else { 'Hidden' }
    if ($Seconds -gt 0 -and $script:animate) {
        $script:ringAnimEnd = (Get-Date).AddSeconds($Seconds + 0.1)
        if (-not $followTimer.IsEnabled) { $followTimer.Start() }
    }
    else { Update-PctFromRing }
}
function Update-PctFromRing {
    if ($script:pctMode -ne 'percent') { return }
    $ui.Pct.Text = [string][int][math]::Floor(100 * (Get-RingShown) + 0.000001)
}
# While the ring glides, the number follows it (about 16 times a second, only during a glide).
$followTimer = New-Object Windows.Threading.DispatcherTimer
$followTimer.Interval = [TimeSpan]::FromMilliseconds(60)
$followTimer.Add_Tick({
    try {
        Update-PctFromRing
        # Stop once the ring is there: on a starved CPU the animation can run late (seen at first
        # sign-in in a one-CPU VM, where the number stopped at 90 while the ring went on to 93).
        $there = [math]::Abs((Get-RingShown) - $script:ringTarget) -lt 0.0005
        if (((Get-Date) -gt $script:ringAnimEnd -and $there) -or (Get-Date) -gt $script:ringAnimEnd.AddSeconds(10)) {
            $followTimer.Stop()
            if ($script:ringTarget -le 0.0005) { $bar.Visibility = 'Hidden' }
        }
    }
    catch { Write-ViewerError $_ }
})
#endregion

#region Lists: chips, device, gate, rail, log
function New-Chip([string] $Text, [string] $Value, [bool] $Dot, [switch] $Warn, [switch] $WarnText) {
    $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
    if ($Dot) {
        $d = New-Object Windows.Shapes.Ellipse -Property @{ Width = 7; Height = 7; Fill = $(if ($Warn) { $P.warn } else { $P.ok }); Margin = '0,0,8,0'; VerticalAlignment = 'Center' }
        $d.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ BlurRadius = 8; ShadowDepth = 0; Color = (C $(if ($Warn) { '#FFB65C' } else { '#7BE3B5' })); Opacity = 0.9 }
        [void]$sp.Children.Add($d)
    }
    [void]$sp.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $Text; FontSize = 14; Foreground = $(if ($WarnText) { $P.warnInk } else { $P.muted }) }))
    if ($Value) { [void]$sp.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = " $Value"; FontSize = 14; FontWeight = 'SemiBold'; Foreground = $P.ink })) }
    $b = New-Object Windows.Controls.Border -Property @{ CornerRadius = 18; BorderThickness = 1; BorderBrush = $(if ($WarnText) { $P.warnLine } else { $P.line }); Background = $P.glass; Padding = '14,8'; Margin = '10,0,0,0'; Child = $sp }
    return $b
}

function Get-PowerChip($Raw) {
    <# The power chip from the battery (Nick, 2026-11-12: "It would also be cool to know if device is charging or not, on ac power doesnt
       mean its charging"). No battery (a desktop): On AC power. A laptop: Charging 54%, Fully charged 100%, Plugged in 54%, Plugged in,
       battery draining 54% (a dock that gives too little power, say), On battery 54%. Amber: draining on AC, or on battery under 30%.
       Raw is what the power loop reads: Win32_Battery's BatteryStatus (6 to 9 charging; 2 on AC, the boot image's own check; 3 full)
       and EstimatedChargeRemaining, refined by root\wmi BatteryStatus (PowerOnline, Charging) where the battery's driver offers it.
       The bootstrap words its first chip the same way (Get-NimbusPowerChip; a test keeps the two equal). #>
    if (-not $Raw -or -not $Raw.present) { return @{ text = 'On AC power'; warn = $false } }
    $st = [int]$Raw.status
    $pct = $null; if ($null -ne $Raw.charge -and "$($Raw.charge)" -match '^\d+$') { $pct = [math]::Min(100, [int]$Raw.charge) }
    $num = $(if ($null -ne $pct) { " $pct%" } else { '' })
    # Plugged in when either reading says so (laptop (36b), Nick 2026-11-18: "my laptop is plugged in but it says not charging"): Windows
    # and WinPE report status 1 or 3 on AC at times, and root\wmi's PowerOnline says it outright.
    $onAc = ($Raw.online -eq $true) -or ($st -in 2, 3, 6, 7, 8, 9)
    $charging = ($Raw.charging -eq $true) -or ($st -in 6, 7, 8, 9)
    if ($onAc -and $charging) { return @{ text = "Charging$num"; warn = $false } }
    if ($onAc -and ($st -eq 3 -or ($null -ne $pct -and $pct -ge 99))) { return @{ text = "Fully charged$num"; warn = $false } }
    # On AC, a battery that is not charging is mostly by design (charge thresholds, Lenovo's conservation mode, a nearly full battery):
    # just Plugged in. Amber only when it runs down all the same (over 1 W: a charger or dock that gives too little power).
    if ($onAc -and $Raw.discharging -eq $true -and [int]$Raw.drain -ge 1000) { return @{ text = "Plugged in, battery draining$num"; warn = $true } }
    if ($onAc) { return @{ text = "Plugged in$num"; warn = $false } }
    return @{ text = "On battery$num"; warn = ($null -ne $pct -and $pct -lt 30) }
}

# The battery, read every 30 s by a loop of its own (Start-SplashWork), never on the screen's thread: WMI can keep a caller waiting
# while imaging keeps it busy. Until the first reading the chip shows the state's power (the bootstrap's words).
$script:powerSync = [hashtable]::Synchronized(@{ stop = $false; n = 0; raw = $null; error = '' })
$script:powerSeen = 0
$script:powerLoop = {
    param($Sync)
    while (-not $Sync.stop) {
        try {
            $b = @(Get-CimInstance Win32_Battery -ErrorAction Stop)
            $raw = @{ present = [bool]$b.Count; status = 0; charge = $null; online = $null; charging = $null; discharging = $null; drain = 0 }
            if ($b.Count) {
                $raw.status = [int]$b[0].BatteryStatus
                $c = @($b | Where-Object { $null -ne $_.EstimatedChargeRemaining } | ForEach-Object { [int]$_.EstimatedChargeRemaining })
                if ($c.Count) { $raw.charge = [int][math]::Round(($c | Measure-Object -Average).Average) }
                try {
                    $w = @(Get-CimInstance -Namespace root\wmi -ClassName BatteryStatus -ErrorAction Stop | Where-Object { $_.Active -ne $false })
                    if ($w.Count) {
                        $raw.online = [bool]@($w | Where-Object { $_.PowerOnline }).Count; $raw.charging = [bool]@($w | Where-Object { $_.Charging }).Count
                        $raw.discharging = [bool]@($w | Where-Object { $_.Discharging }).Count
                        # mW; 0xFFFFFFFF (unknown) and other nonsense read as none.
                        $raw.drain = [int](@($w | Where-Object { $_.Discharging } | ForEach-Object { $r = [double]$_.DischargeRate; if ($r -gt 0 -and $r -lt 500000) { $r } else { 0 } }) + @(0) | Measure-Object -Maximum).Maximum
                    }
                }
                catch { }
            }
            $Sync.raw = $raw; $Sync.error = ''
        }
        catch { $Sync.error = $_.Exception.Message }
        $Sync.n = [int]$Sync.n + 1
        for ($i = 0; $i -lt 300 -and -not $Sync.stop; $i++) { Start-Sleep -Milliseconds 100 }
    }
}

function Get-ShownPower($s) {
    # The loop's reading once there is one, else the state's own words.
    if ($script:powerSync.raw) { return (Get-PowerChip $script:powerSync.raw) }
    if ($s.power) { return @{ text = [string]$s.power; warn = [bool]$s.powerWarn } }
    return $null
}

function Update-Chips($s) {
    # Network, power, then where the menu came from (menu screens) or the time so far.
    $k = [string]$s.state
    $menuState = $k -in 'menu', 'code'
    $by = [string]$s.menu.startedBy
    # A menu a phone scan opened (contract draft 7) says so, never "Tech code".
    $where = if ($k -in 'menu', 'code' -and $s.networkLabel) { [string]$s.networkLabel } elseif ($k -eq 'code') { 'Tech code needed' } elseif ($k -eq 'menu' -and [string]$s.signedIn.kind -eq 'scan' -and $s.signedIn.name) { "Phone scan: $($s.signedIn.name)" } elseif ($k -eq 'menu' -and ($by -like 'Office network*' -or $by -like 'Lab*' -or -not $by)) { $(if ($by) { $by } else { 'Device menu' }) } elseif ($k -eq 'menu') { "Tech code: $by" } else { '' }
    $pw = Get-ShownPower $s
    if (-not (Test-Changed 'chips' @($s.network, $pw.text, $pw.warn, $where, $menuState))) { return }
    $ui.Chips.Children.Clear()
    if ($s.network) { [void]$ui.Chips.Children.Add((New-Chip $s.network $null $true)) }
    if ($pw -and $pw.text) { [void]$ui.Chips.Children.Add((New-Chip $pw.text $null $true -Warn:$pw.warn -WarnText:$pw.warn)) }
    if ($menuState) { [void]$ui.Chips.Children.Add((New-Chip $where $null $true -Warn:($k -eq 'code'))); $script:elapsedText = $null }
    else {
        $chip = New-Chip 'Elapsed' '0:00' $false
        $script:elapsedText = $chip.Child.Children[1]
        [void]$ui.Chips.Children.Add($chip)
        Update-Clock
    }
}

function Set-Kv($Rows) {
    $ui.Kv.Children.Clear(); $ui.Kv.RowDefinitions.Clear(); $ui.Kv.ColumnDefinitions.Clear()
    [void]$ui.Kv.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 104 }))
    [void]$ui.Kv.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
    for ($i = 0; $i -lt $Rows.Count; $i++) {
        [void]$ui.Kv.RowDefinitions.Add((New-Object Windows.Controls.RowDefinition -Property @{ Height = 'Auto' }))
        $k = New-Object Windows.Controls.TextBlock -Property @{ Text = $Rows[$i][0]; FontSize = 15.5; Foreground = $P.faint; Margin = '0,0,0,9' }
        # An optional third item colours the value (the menu's Joins row: blue Cloud only, purple Domain joined).
        $ink = if (@($Rows[$i]).Count -gt 2 -and $Rows[$i][2]) { $Rows[$i][2] } else { $P.ink }
        $v = New-Object Windows.Controls.TextBlock -Property @{ Text = [string]$Rows[$i][1]; FontSize = 15.5; Foreground = $ink; TextWrapping = 'Wrap'; Margin = '0,0,0,9' }
        [Windows.Controls.Grid]::SetRow($k, $i); [Windows.Controls.Grid]::SetRow($v, $i); [Windows.Controls.Grid]::SetColumn($v, 1)
        [void]$ui.Kv.Children.Add($k); [void]$ui.Kv.Children.Add($v)
    }
}

function New-GateIcon([string] $Kind, [string] $N) {
    $g = New-Object Windows.Controls.Grid -Property @{ Width = 22; Height = 22; VerticalAlignment = 'Top'; Margin = '0,0,0,0' }
    switch ($Kind) {
        'ok' {
            [void]$g.Children.Add((New-Object Windows.Shapes.Ellipse -Property @{ Fill = (B '#247BE3B5') }))
            [void]$g.Children.Add((New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse('M6.5,11.5 L9.8,14.6 L15.8,8'); Stroke = $P.ok; StrokeThickness = 2; StrokeEndLineCap = 'Round'; StrokeStartLineCap = 'Round' }))
        }
        'run' {
            [void]$g.Children.Add((New-Object Windows.Shapes.Ellipse -Property @{ Stroke = (B '#4086CBFF'); StrokeThickness = 2 }))
            $arc = New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse('M11,1 A10,10 0 0 1 21,11'); Stroke = $P.accent; StrokeThickness = 2; StrokeEndLineCap = 'Round' }
            $rot = New-Object Windows.Media.RotateTransform 0, 11, 11
            $arc.RenderTransform = $rot
            if (-not $RenderTo) {
                $an = New-Object Windows.Media.Animation.DoubleAnimation 0, 360, ([TimeSpan]::FromSeconds(1))
                $an.RepeatBehavior = [Windows.Media.Animation.RepeatBehavior]::Forever
                [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($an, $script:loopFps)
                $rot.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty, $an)
            }
            [void]$g.Children.Add($arc)
        }
        'wait' { [void]$g.Children.Add((New-Object Windows.Shapes.Ellipse -Property @{ Width = 6; Height = 6; Fill = $P.ghost })) }
        'bad' {
            [void]$g.Children.Add((New-Object Windows.Shapes.Ellipse -Property @{ Fill = (B '#29FFB65C') }))
            [void]$g.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = '!'; Foreground = $P.warn; FontWeight = 'Bold'; FontSize = 14; HorizontalAlignment = 'Center'; VerticalAlignment = 'Center' }))
        }
        'num' {
            [void]$g.Children.Add((New-Object Windows.Shapes.Ellipse -Property @{ Stroke = $P.accent; StrokeThickness = 1.5 }))
            [void]$g.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $N; Foreground = $P.accent; FontWeight = 'Bold'; FontSize = 12; HorizontalAlignment = 'Center'; VerticalAlignment = 'Center' }))
        }
    }
    return $g
}

$script:gateIcons = @{}
function Set-Gate($Items) {
    $ui.Gate.Children.Clear()
    $list = @($Items | Where-Object { $_ })
    $icons = @{}
    for ($i = 0; $i -lt $list.Count; $i++) {
        $it = $list[$i]
        $row = New-Object Windows.Controls.Grid -Property @{ Margin = '0,8,0,8' }
        [void]$row.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition -Property @{ Width = 40 }))
        [void]$row.ColumnDefinitions.Add((New-Object Windows.Controls.ColumnDefinition))
        $icon = New-GateIcon $it.icon ([string]$it.n)
        [void]$row.Children.Add($icon)
        $id = if ($it.key) { [string]$it.key } else { [string]$it.text }
        if ($script:gateIcons.ContainsKey($id) -and $script:gateIcons[$id] -ne [string]$it.icon) { Show-Pop $icon }
        $icons[$id] = [string]$it.icon
        $txt = New-Object Windows.Controls.StackPanel
        [void]$txt.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $it.text; FontSize = 15.5; Foreground = $P.ink; TextWrapping = 'Wrap' }))
        if ($it.detail) { [void]$txt.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = $it.detail; FontSize = 13; Foreground = $P.faint; TextWrapping = 'Wrap'; Margin = '0,3,0,0' })) }
        [Windows.Controls.Grid]::SetColumn($txt, 1)
        [void]$row.Children.Add($txt)
        $wrap = New-Object Windows.Controls.Border -Property @{ Child = $row; BorderBrush = (B '#0FFFFFFF'); BorderThickness = $(if ($i -lt $list.Count - 1) { '0,0,0,1' } else { '0' }) }
        [void]$ui.Gate.Children.Add($wrap)
    }
    # A different list (What happens next, then the Ready check) fades in as a whole.
    $same = ($icons.Count -eq $script:gateIcons.Count) -and -not @($icons.Keys | Where-Object { -not $script:gateIcons.ContainsKey($_) }).Count
    if (-not $same -and $script:gateIcons.Count) { Show-Fresh $ui.Gate 8 }
    $script:gateIcons = $icons
}

$PhaseNames = 'Prepare', 'Install Windows', 'Drivers and BIOS', 'Set up Windows', 'Final checks', 'Ready'
$script:railPhase = -1
$script:railRestarts = @()
$script:railFill = @{ width = -1; for = -1 }
function Draw-Rail {
    $c = $ui.Rail
    $c.Children.Clear()
    $w = $c.ActualWidth
    if ($w -le 0) { $w = $script:stageWidth - 112 - 180 }
    $line = New-Object Windows.Shapes.Rectangle -Property @{ Width = $w; Height = 2; Fill = (B '#17FFFFFF') }
    [Windows.Controls.Canvas]::SetTop($line, 9); [void]$c.Children.Add($line)
    $fillW = [math]::Max(0, [math]::Min(5, $script:railPhase)) * 0.2 * $w
    if ($script:railPhase -ge 6) { $fillW = $w }
    $fill = New-Object Windows.Shapes.Rectangle -Property @{ Height = 2; Fill = (New-Object Windows.Media.LinearGradientBrush (C '#86CBFF'), (C '#B7A8FF'), 0) }
    $fill.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ BlurRadius = 12; ShadowDepth = 0; Color = (C '#86CBFF'); Opacity = 0.7 }
    [Windows.Controls.Canvas]::SetTop($fill, 9); [void]$c.Children.Add($fill)
    # The fill slides from where it was to the new phase (same rail width only, not on a resize).
    $from = $script:railFill.width
    if ($from -ge 0 -and $script:railFill.for -eq $w -and [math]::Abs($from - $fillW) -gt 0.5) {
        $fill.Width = $from
        Start-Tween $fill ([Windows.FrameworkElement]::WidthProperty) $fillW 1.1 30 $from 'InOut'
    }
    else { $fill.Width = $fillW }
    $script:railFill = @{ width = $fillW; for = $w }
    foreach ($r in $script:railRestarts) {
        $t = New-Object Windows.Controls.TextBlock -Property @{ FontSize = 12; Foreground = $P.faint }
        $ic = New-Object Windows.Documents.Run ([string][char]0x21BB + ' '); $ic.Foreground = $P.accent
        $t.Inlines.Add($ic); $t.Inlines.Add((New-Object Windows.Documents.Run $r.label))
        $t.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
        [Windows.Controls.Canvas]::SetLeft($t, $w * $r.at / 100 - $t.DesiredSize.Width / 2); [Windows.Controls.Canvas]::SetTop($t, -26)
        [void]$c.Children.Add($t)
    }
    for ($i = 0; $i -lt $PhaseNames.Count; $i++) {
        $done = $i -lt $script:railPhase; $now = $i -eq $script:railPhase
        $node = New-Object Windows.Controls.StackPanel -Property @{ Width = 170 }
        $dotGrid = New-Object Windows.Controls.Grid -Property @{ Width = 20; Height = 20 }
        $dot = New-Object Windows.Shapes.Ellipse -Property @{ StrokeThickness = 2 }
        if ($done) { $dot.Fill = $P.accent; $dot.Stroke = $P.accent; $dot.Effect = New-Object Windows.Media.Effects.DropShadowEffect -Property @{ BlurRadius = 14; ShadowDepth = 0; Color = (C '#86CBFF'); Opacity = 0.8 } }
        elseif ($now) { $dot.Fill = $P.panel; $dot.Stroke = $P.accent }
        else { $dot.Fill = $P.panel; $dot.Stroke = (B '#2EFFFFFF') }
        [void]$dotGrid.Children.Add($dot)
        if ($now -and $script:animate) {
            $pulse = New-Object Windows.Shapes.Ellipse -Property @{ Width = 38; Height = 38; Stroke = $P.accent; StrokeThickness = 1; Margin = '-9'; RenderTransformOrigin = '0.5,0.5' }
            $sc = New-Object Windows.Media.ScaleTransform 1, 1
            $pulse.RenderTransform = $sc
            $dur = [TimeSpan]::FromSeconds(2.2)
            foreach ($prop in [Windows.Media.ScaleTransform]::ScaleXProperty, [Windows.Media.ScaleTransform]::ScaleYProperty) {
                $an = New-Object Windows.Media.Animation.DoubleAnimation 0.6, 1.5, $dur; $an.RepeatBehavior = 'Forever'
                [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($an, $script:loopFps); $sc.BeginAnimation($prop, $an)
            }
            $op = New-Object Windows.Media.Animation.DoubleAnimation 0.9, 0, $dur; $op.RepeatBehavior = 'Forever'
            [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($op, $script:loopFps)
            $pulse.BeginAnimation([Windows.UIElement]::OpacityProperty, $op)
            [void]$dotGrid.Children.Add($pulse)
        }
        [void]$node.Children.Add($dotGrid)
        $lbl = New-Object Windows.Controls.TextBlock -Property @{ Text = $PhaseNames[$i]; FontSize = 14; Margin = '0,12,0,0'; HorizontalAlignment = 'Center' }
        $lbl.Foreground = if ($now) { $P.ink } elseif ($done) { $P.muted } else { $P.faint }
        if ($now) { $lbl.FontWeight = 'SemiBold' }
        [void]$node.Children.Add($lbl)
        [Windows.Controls.Canvas]::SetLeft($node, $w * $i * 0.2 - 85)
        [void]$c.Children.Add($node)
    }
}

$script:logLast = $null
function Set-Log($Lines) {
    $ui.Log.Children.Clear()
    $list = @($Lines | Where-Object { $_ } | Select-Object -Last 4)
    for ($i = 0; $i -lt $list.Count; $i++) {
        $t = New-Object Windows.Controls.TextBlock -Property @{ Text = $list[$i]; FontFamily = $Mono; FontSize = 13; LineHeight = 22; TextTrimming = 'CharacterEllipsis' }
        $t.Foreground = if ($i -eq $list.Count - 1) { $P.muted } else { $P.faint }
        [void]$ui.Log.Children.Add($t)
    }
    # A new line slides the list up one line and fades in, like a scrolling log.
    $last = if ($list.Count) { [string]$list[$list.Count - 1] } else { $null }
    if ($script:logLast -and $last -and $last -ne $script:logLast) {
        Show-Fresh $ui.Log 22 0.45 -NoFade
        Show-Fresh $ui.Log.Children[$list.Count - 1] 0 0.7
    }
    $script:logLast = $last
}
#endregion

# The bench menu screens (menu, device details, tech code).
. (Join-Path $PSScriptRoot 'NimbusMenu.ps1')
# The connect screen at the end of a remote hybrid job (VPN, then one sign-in).
. (Join-Path $PSScriptRoot 'NimbusConnect.ps1')
# The dashboard setup screen at the end of a dashboard display's job (pick the dashboard, type its account's password). Only when it is
# here: start screens on a stick that has not updated keep working without it.
$dashScreen = Join-Path $PSScriptRoot 'NimbusDashboard.ps1'
if (Test-Path $dashScreen) { . $dashScreen }

#region Cancel a job at the device (boot image only)
<# Nick, 2026-11-12: the wrong task sequence was started and the only way out was the power button. While a job runs in the boot
   image (the progress screen after Start), Esc opens a small card: Enter keeps going, Esc again or C cancels. Cancelling writes
   <StateFile>.cancel, as Esc in the Assigned countdown does; the engine looks for it between steps, says so to ServiceNow and
   restarts into Nimbus, and until then the card says Cancelling. Never on the menu, claim or connect screens, nor once the boot
   image counts down to Windows. #>
$script:cancel = @{ view = ''; error = ''; shown = '' }
function Test-CancelAllowed($s) {
    if (-not $s -or [string]$s.state -ne 'progress' -or -not $s.started -or $s.countdownEnds) { return $false }
    if ($null -ne $s.percent -and [double]$s.percent -ge 100) { return $false }
    return $script:inWinPE -or ($RenderTo -and $s.cancelPreview)
}

function New-CancelButton([string] $Text, [string] $Tag, [bool] $Main) {
    $t = New-MenuText $Text 17 $(if ($Main) { $P.ink } else { $P.warnInk }) 'Normal' 'NoWrap'
    $b = if ($Main) { New-MenuBorder $t '22,12' 12 $P.btnBg $P.btnLine } else { New-MenuBorder $t '22,12' 12 $P.eraseBg $P.warnLine }
    $b.Margin = '0,0,12,0'; $b.Cursor = 'Hand'; $b.Tag = $Tag
    $b.Add_MouseLeftButtonUp({ param($sender, $e) try { if ([string]$sender.Tag -eq 'go') { Confirm-CancelJob } else { Set-CancelView '' } } catch { Write-ViewerError $_ } })
    return $b
}

function Set-CancelView([string] $View) {
    $c = $script:cancel
    $c.view = $View
    Set-ViewerPriority
    if ($c.shown -eq "$View|$($c.error)") { return }
    $c.shown = "$View|$($c.error)"
    if (-not $View) { $ui.CancelLayer.Visibility = 'Collapsed'; return }
    $ui.CancelButtons.Children.Clear()
    $ui.CancelButtons.Visibility = $(if ($View -eq 'ask') { 'Visible' } else { 'Collapsed' })
    if ($View -eq 'ask') {
        $ui.CancelIcon.Child = New-GateIcon 'bad' ''
        $ui.CancelTitle.Text = 'Cancel this job?'
        $ui.CancelText.Text = 'Before Windows is erased nothing changes; after that the device must be imaged again.'
        if ($c.error) { $ui.CancelText.Text += " $($c.error)" }
        [void]$ui.CancelButtons.Children.Add((New-CancelButton 'Keep going' 'keep' $true))
        [void]$ui.CancelButtons.Children.Add((New-CancelButton 'Cancel job' 'go' $false))
        $keys = New-MenuKeys @(@('Enter', 'Keep going'), @(@('Esc', 'C'), 'Cancel job')); $keys.Margin = '0,18,0,0'; $keys.Width = 516
        [void]$ui.CancelButtons.Children.Add($keys)
    }
    else {
        $ui.CancelIcon.Child = New-GateIcon 'wait' ''
        $ui.CancelIcon.Child.Children[0].Width = 10; $ui.CancelIcon.Child.Children[0].Height = 10; $ui.CancelIcon.Child.Children[0].Fill = $P.warn
        $ui.CancelTitle.Text = 'Cancelling...'
        $ui.CancelText.Text = 'The job stops when the step it is on ends. This device then restarts into Nimbus by itself.'
    }
    if ($ui.CancelLayer.Visibility -ne 'Visible') { $ui.CancelLayer.Visibility = 'Visible'; Show-Fresh $ui.CancelCard 10 0.3 }
}

function Update-CancelView($s) {
    # Every state: the card goes away once the job screen does (the engine reacted, or the job ended), and comes back as Cancelling
    # after a restart of this viewer while the cancel file is still waiting for the engine.
    $c = $script:cancel
    if (-not (Test-CancelAllowed $s)) { if ($c.view) { $c.error = ''; Set-CancelView '' }; return }
    if ($RenderTo -and $s.cancelPreview) { Set-CancelView ([string]$s.cancelPreview); return }
    if (-not $c.view -and -not $RenderTo -and (Test-Path -LiteralPath "$StateFile.cancel")) { Set-CancelView 'cancelling' }
}

function Confirm-CancelJob {
    $c = $script:cancel
    if ($c.view -ne 'ask' -or -not (Test-CancelAllowed $script:state)) { return }
    try {
        Set-Content -LiteralPath "$StateFile.cancel" -Value 'esc' -ErrorAction Stop
        Write-ViewerNote 'Cancel asked at the device (cancel file written)'
        $c.error = ''; Set-CancelView 'cancelling'
    }
    catch { $c.error = "It could not be asked: $($_.Exception.Message)"; Write-ViewerError $_; Set-CancelView 'ask' }
}

function Invoke-CancelKey([string] $Key) {
    # True when the key was for the cancel card (Esc opens it on the job screen; while it shows, it takes every key).
    $c = $script:cancel
    if (-not (Test-CancelAllowed $script:state)) { return $false }
    switch ($c.view) {
        '' { if ($Key -eq 'Escape') { $c.error = ''; Set-CancelView 'ask'; return $true }; if (Invoke-UndoKey $Key) { return $true }; return $false }
        'ask' {
            if ($Key -eq 'Return') { Set-CancelView '' }
            elseif ($Key -in 'Escape', 'C') { Confirm-CancelJob }
            return $true
        }
    }
    return $true
}
#endregion

#region Apply a state
$script:state = $null
$script:qrCache = @{}
function Get-Qr([string] $Text) {
    if (-not $script:qrCache.ContainsKey($Text)) { $script:qrCache[$Text] = New-QrImage $Text }
    return $script:qrCache[$Text]
}

function Get-SecondsLeft($s) {
    # Countdowns (Assigned, Ready): from countdownEnds, or the sample's fixed countdownLeft.
    if ($RenderTo -and $null -ne $s.countdownLeft) { return [int]$s.countdownLeft }
    if (-not $s.countdownEnds) { return 0 }
    return [int][math]::Max(0, [math]::Ceiling((([datetime]$s.countdownEnds).ToUniversalTime() - (Get-Date).ToUniversalTime()).TotalSeconds))
}

function Get-Detail($s) {
    # {countdown} in the detail counts down live: "Restarting in 12 seconds".
    $d = [string]$s.detail
    if ($d.Contains('{countdown}')) {
        $left = Get-SecondsLeft $s
        $words = if ($left -le 0) { 'a moment' } elseif ($left -eq 1) { '1 second' } else { "$left seconds" }
        $d = $d.Replace('{countdown}', $words)
    }
    return $d
}

$script:detailShown = $null
function Show-Detail([string] $Text) {
    if ($script:detailShown -eq $Text) { return }
    # Only a new sentence fades in; a number ticking inside the same sentence just changes.
    $newSentence = ([string]$script:detailShown -replace '[\d.,]', '') -ne ($Text -replace '[\d.,]', '')
    Set-Rich $ui.Detail $Text
    $script:detailShown = $Text
    if ($newSentence) { Show-Fresh $ui.Detail 6 }
}

$script:creep = @{ key = $null; t0 = [datetime]::MinValue; from = 0.0 }
function Get-Creep($s) {
    # Between real updates the ring moves on by itself towards the end of the current step, easing
    # out and stopping at 90 percent of the way, so it never claims more than has happened.
    $c = $s.creep
    if ($s.state -ne 'progress' -or -not $c -or -not $c.key) { return $null }
    if ($script:creep.key -ne [string]$c.key) {
        $script:creep = @{ key = [string]$c.key; t0 = Get-Date; from = [math]::Max([double]$s.percent, 100 * $script:ringTarget) }
    }
    $elapsed = ((Get-Date) - $script:creep.t0).TotalSeconds
    if ($RenderTo) { $elapsed = 0 }
    $x = [math]::Min(1.0, $elapsed / [math]::Max(1.0, [double]$c.seconds))
    $eased = 1 - (1 - $x) * (1 - $x)
    return @{ percent = $script:creep.from + ([double]$c.to - $script:creep.from) * 0.9 * $eased; elapsed = $elapsed }
}

function Update-Progress {
    $s = $script:state
    if (-not $s -or $s.state -in 'claim', 'assigned', 'menu', 'code', 'connect', 'dashboard') { return }
    $target = [double]$s.percent
    $cr = Get-Creep $s
    if ($cr -and $cr.percent -gt $target) { $target = $cr.percent }
    $target = [math]::Min(100.0, [math]::Max(0.0, $target))
    $now = 100 * $script:ringTarget
    # Small steps back (a creep ahead of a failure's percent) hold; a real reset goes back.
    if ($target -lt $now -and $now - $target -lt 5) { return }
    $delta = [math]::Abs($target - $now)
    if ($delta -lt 0.15) { return }
    # Real jumps glide over most of a second; creep steps are small and slide linearly.
    if ($delta -ge 1) { Set-Ring ($target / 100) 0.9 'InOut' 30 }
    elseif ($script:software) { Set-Ring ($target / 100) }
    else { Set-Ring ($target / 100) 0.45 '' 15 }
}

function Get-EtaText($s) {
    if ($s.state -eq 'progress' -and $s.creep -and $null -ne $s.creep.eta -and $script:creep.key -eq [string]$s.creep.key) {
        # Counts down within the step, but never below the time the remaining steps need.
        $eta = [double]$s.creep.eta
        $elapsed = if ($RenderTo) { 0 } else { ((Get-Date) - $script:creep.t0).TotalSeconds }
        $left = [math]::Max($eta - [double]$s.creep.seconds, $eta - $elapsed)
        if ($left -ge 45) { return 'About {0} min left' -f [math]::Max(1, [math]::Round($left / 60)) }
        return 'Almost done'
    }
    return [string]$s.eta
}

$script:elapsedBase = @{ key = $null; t0 = [datetime]::MinValue }
function Update-Clock {
    $s = $script:state
    if (-not $s) { return }
    $elapsed = $null
    if ($s.state -notin 'claim', 'assigned', 'menu', 'code') {
        # Imaging stops counting where a person is waited for (the connect screen: elapsedStop), so the time shown is the imaging's.
        if ($s.started -and $s.elapsedStop) { $elapsed = (([datetime]$s.elapsedStop).ToUniversalTime() - ([datetime]$s.started).ToUniversalTime()).TotalSeconds }
        elseif ($s.started) { $elapsed = ((Get-Date).ToUniversalTime() - ([datetime]$s.started).ToUniversalTime()).TotalSeconds }
        elseif ($null -ne $s.elapsedSeconds) {
            # Staged into Windows: a count from the boot image, carried on from when it arrived.
            if ($script:elapsedBase.key -ne [string]$s.elapsedSeconds) { $script:elapsedBase = @{ key = [string]$s.elapsedSeconds; t0 = Get-Date } }
            $elapsed = [double]$s.elapsedSeconds + ((Get-Date) - $script:elapsedBase.t0).TotalSeconds
        }
    }
    if ($script:elapsedText) { $script:elapsedText.Text = ' ' + $(if ($null -ne $elapsed) { Format-Span $elapsed } else { '0:00' }) }
    if ($s.state -eq 'assigned') { $ui.Pct.Text = [string](Get-SecondsLeft $s) }
    $ui.Eta.Text = Get-EtaText $s
    if (([string]$s.detail).Contains('{countdown}')) { Show-Detail (Get-Detail $s) }
}

$script:countdownKey = $null
function Start-CountdownRing($s) {
    # Assigned: the ring empties smoothly over the countdown (linear, 20 frames a second).
    $total = [math]::Max(1, [int]$s.countdownSeconds)
    $left = Get-SecondsLeft $s
    if (-not $script:animate) { Set-Ring ($left / $total); return }
    if ($script:countdownKey -eq [string]$s.countdownEnds) { return }
    $script:countdownKey = [string]$s.countdownEnds
    Set-Ring ($left / $total)
    Start-Tween $bar $dashOffset $ringLen ([math]::Max(0.1, $left)) 20 $null ''
    $script:ringTarget = 0.0
}

$script:drawn = @{}
function Test-Changed([string] $Part, $Value) {
    # Redraw a part only when its content changed: in WinPE every redraw is software rendering
    # competing with imaging for the CPU, and log lines change every few seconds.
    $json = $Value | ConvertTo-Json -Depth 6 -Compress
    if ($script:drawn[$Part] -eq $json) { return $false }
    $script:drawn[$Part] = $json
    return $true
}

$script:priority = 'unset'
function Set-ViewerPriority {
    <# Below normal while imaging works (it only animates then), normal where a person types: on the connect screen a starved
       screen took no keys while the VPN came up (test VM, 2026-11-12), and the dashboard and the cancel card wait for keys too.
       Only once the window has drawn ($script:priority is 'unset' until then: WPF starts at normal, faster in WinPE). #>
    if ($RenderTo -or $script:priority -eq 'unset') { return }
    $s = $script:state
    $want = if (($s -and [string]$s.state -in 'connect', 'dashboard') -or $script:cancel.view -eq 'ask') { 'Normal' } else { 'BelowNormal' }
    if ($want -eq $script:priority) { return }
    try { [Diagnostics.Process]::GetCurrentProcess().PriorityClass = $want; $script:priority = $want } catch { }
}

$script:mood = $null
$script:undoBarSeconds = 0; $script:undoBarScale = $null
function Update-UndoBox($s) {
    <# Undo before the wipe (HANDOFF (58h), Nick's approved mockup, screen 2): while the engine says the erase is still ahead (state undo:
       name, site, sequence), the job screen shows them with "Press B to go back"; B writes the cancel file as { "undo": true } and the
       device goes back to its menu with the picks kept (no restart). Gone once the erase starts. #>
    $u = $s.undo
    $on = [string]$s.state -eq 'progress' -and $u -and -not $script:undoSent
    if (-not $on) { if ($ui.UndoBox.Visibility -ne 'Collapsed') { $ui.UndoBox.Visibility = 'Collapsed' }; $script:drawn['undo'] = $null; $script:undoBarSeconds = 0; $script:undoBarScale = $null; return }
    $key = "$($u.name)|$($u.site)|$($u.sequence)"
    if ($script:drawn['undo'] -eq $key -and $ui.UndoBox.Visibility -eq 'Visible') { return }
    $script:drawn['undo'] = $key
    $ui.UndoBox.Background = $P.msgBg; $ui.UndoBox.BorderBrush = $P.accent
    $ui.UndoPanel.Children.Clear()
    $line = New-Object Windows.Controls.WrapPanel
    foreach ($pair in @(@('Name', [string]$u.name), @('Site', [string]$u.site), @('Sequence', [string]$u.sequence))) {
        if (-not $pair[1]) { continue }
        $t = New-Object Windows.Controls.TextBlock -Property @{ FontSize = 15; Margin = '0,0,18,4' }
        $a = New-Object Windows.Documents.Run "$($pair[0]) "; $a.Foreground = $P.muted
        $b = New-Object Windows.Documents.Run $pair[1]; $b.Foreground = $P.accent; $b.FontWeight = 'SemiBold'
        $t.Inlines.Add($a); $t.Inlines.Add($b); [void]$line.Children.Add($t)
    }
    [void]$ui.UndoPanel.Children.Add($line)
    $k = New-Object Windows.Controls.TextBlock -Property @{ FontSize = 15; Foreground = $P.ink; TextWrapping = 'Wrap'; Margin = '0,4,0,0'; Text = 'Wrong name, site or sequence? Press B to go back and change it.' }
    [void]$ui.UndoPanel.Children.Add($k)
    # The bar (the mockup) runs out over the seconds the engine expects before the erase (undo.seconds: the steps before it at their usual
    # times; never a clock time). WPF runs it by itself, so it costs nothing per frame here. Run out with the erase not started yet, a
    # sliver stays and B still works; the box goes when the erase starts.
    $secs = 0.0; [void][double]::TryParse([string]$u.seconds, [Globalization.NumberStyles]::Float, [Globalization.CultureInfo]::InvariantCulture, [ref]$secs)
    $script:undoBarSeconds = 0; $script:undoBarScale = $null
    if ($secs -gt 0) {
        $secs = [math]::Min(300.0, $secs)
        $track = New-Object Windows.Controls.Border -Property @{ Height = 4; CornerRadius = 2; Margin = '0,10,0,2'; Background = $P.ghost; ClipToBounds = $true }
        $fill = New-Object Windows.Controls.Border -Property @{ Height = 4; CornerRadius = 2; Background = $P.warn }
        $scale = New-Object Windows.Media.ScaleTransform 1.0, 1.0
        $fill.RenderTransform = $scale
        $track.Child = $fill
        [void]$ui.UndoPanel.Children.Add($track)
        $run = New-Object Windows.Media.Animation.DoubleAnimation 1.0, 0.04, (New-Object Windows.Duration ([TimeSpan]::FromSeconds($secs)))
        $scale.BeginAnimation([Windows.Media.ScaleTransform]::ScaleXProperty, $run)
        $script:undoBarSeconds = $secs; $script:undoBarScale = $scale
    }
    $n = New-Object Windows.Controls.TextBlock -Property @{ FontSize = 13; Foreground = $P.faint; TextWrapping = 'Wrap'; Margin = '0,4,0,0'; Text = 'Nothing has been erased yet. Going back is possible until erasing starts.' }
    [void]$ui.UndoPanel.Children.Add($n)
    $ui.UndoBox.Visibility = 'Visible'
    $script:menuDrawnUndo = "undo|$key"
}

function Invoke-UndoKey([string] $Key) {
    # B on the undo box: the cancel file says undo, the engine ends the job as changed before the wipe. True when it took the key.
    $u = $script:state.undo
    if ($Key -ne 'B' -or -not $u -or [string]$script:state.state -ne 'progress' -or $script:undoSent) { return $false }
    try {
        Set-Content -LiteralPath "$StateFile.cancel" -Value '{ "undo": true }' -ErrorAction Stop
        $script:undoSent = $true
        Write-ViewerNote 'Undo asked at the device before the wipe (cancel file written with undo)'
        $ui.UndoPanel.Children.Clear()
        [void]$ui.UndoPanel.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ FontSize = 15; Foreground = $P.ink; Text = 'Going back to the menu...' }))
    }
    catch { Write-ViewerError $_ }
    return $true
}

function Apply-State($s) {
    $script:state = $s
    # A new job's screen (no undo in it) allows B again.
    if (-not $s.undo) { $script:undoSent = $false }
    $k = [string]$s.state
    if (Test-Changed 'sub' $s.subtitle) { Set-Spaced $ui.Sub ([string]$s.subtitle).ToUpperInvariant() 13 0.18 $P.faint }
    # Co-brand: the company name from ServiceNow (NimbusCompanyName) beside the wordmark; none set,
    # none shown.
    if (Test-Changed 'company' $s.company) {
        $name = ([string]$s.company).Trim()
        $ui.Company.Text = $name
        $ui.CompanyBox.Visibility = if ($name) { 'Visible' } else { 'Collapsed' }
        if ($name) { Show-Fresh $ui.CompanyBox 0 0.6 }
    }

    # Chips (on the menu screens, where this device is instead of the time so far)
    $menuState = $k -in 'menu', 'code'
    Update-Chips $s
    # The cancel card belongs to the job screens only (never the menu, claim or connect screens).
    Update-CancelView $s
    Update-UndoBox $s
    Set-ViewerPriority
    if ($script:menuShown -ne $menuState) { Show-MenuLayout $menuState; $script:menuShown = $menuState; $script:drawn['device'] = $null; if ($menuState) { Show-Fresh $ui.MenuBox 0 0.5 } }
    if ($menuState) {
        # The footer first: the menu's list takes the height that is left (Update-Fit, from Show-MenuView).
        $ui.AttnQrBox.Visibility = 'Collapsed'
        if (Test-Changed 'log' $s.log) { Set-Log $s.log }
        $ui.Ver.Text = [string]$s.version
        if (Test-Changed 'snhead' 'x') { Set-Spaced $ui.SnHead 'OR FROM SERVICENOW' 13 0.2 $P.faint 'SemiBold' }
        Apply-MenuState $s
        if ($script:mood -ne 'menu') { Set-Dawn '#33FFAA78' '#2E86CBFF'; Start-Tween $ui.SkyGlow ([Windows.UIElement]::OpacityProperty) 0.0 1.4 15; $script:mood = 'menu' }
        return
    }
    $script:menuList = $null

    # Device card
    $d = $s.device
    if (Test-Changed 'device' $d) {
        $name = [string]$d.name
        if ($ui.DName.Text -and $ui.DName.Text -ne $name) { Show-Fresh $ui.DName 6 }
        $ui.DName.Text = $name
        $ui.DName.Foreground = if ($name.StartsWith('Not named')) { $P.faint } else { $P.ink }
        Set-Kv @(@('Serial', $d.serial), @('Model', $d.model), @('Windows', $d.windows), @('Sequence', $d.sequence), @('Job', $d.job))
    }
    if ($k -eq 'attention' -and $s.attentionUrl) {
        $ui.AttnQr.Source = Get-Qr $s.attentionUrl
        $ui.AttnText.Inlines.Clear()
        $h = New-Object Windows.Documents.Run "For IT`n"; $h.FontWeight = 'SemiBold'; $h.Foreground = $P.ink; $h.FontSize = 15.5
        $ui.AttnText.Inlines.Add($h); $ui.AttnText.Inlines.Add((New-Object Windows.Documents.Run 'Scan to open this job in ServiceNow, then retry or skip the step that stopped.'))
        if ($ui.AttnQrBox.Visibility -ne 'Visible') { $ui.AttnQrBox.Visibility = 'Visible'; Show-Fresh $ui.AttnQrBox 8 }
    }
    else { $ui.AttnQrBox.Visibility = 'Collapsed' }

    # Centre: the claim code, the connect steps, or the ring
    Apply-ConnectState $s
    if (Get-Command Apply-DashboardState -ErrorAction SilentlyContinue) { Apply-DashboardState $s }
    if ($k -in 'connect', 'dashboard') { }
    elseif ($k -eq 'claim') {
        if ($ui.ClaimBox.Visibility -ne 'Visible') { $ui.ClaimBox.Visibility = 'Visible'; Show-Fresh $ui.ClaimBox 0 0.6 }
        $ui.RingWrap.Visibility = 'Collapsed'
        $ui.ClaimQr.Source = Get-Qr ([string]$s.claim.url)
        if (Test-Changed 'code' $s.claim.code) { Set-Spaced $ui.Code ([string]$s.claim.code) 44 0.16 $P.ink 'SemiBold' $Mono }
    }
    else {
        $ui.ClaimBox.Visibility = 'Collapsed'
        if ($ui.RingWrap.Visibility -ne 'Visible') { $ui.RingWrap.Visibility = 'Visible'; Show-Fresh $ui.RingWrap 0 0.6 }
        $brush = $barGradient; $glowColor = '#86CBFF'
        if ($k -eq 'attention') { $brush = $P.warn; $glowColor = '#FFB65C' }
        if ($k -eq 'ready') { $brush = $P.ok; $glowColor = '#7BE3B5' }
        $bar.Stroke = $brush
        $barGlow.Color = C $glowColor
        if ($k -eq 'assigned') { $script:pctMode = 'countdown'; $ui.Unit.Text = 's'; Start-CountdownRing $s }
        else {
            if ($script:pctMode -ne 'percent') { $script:pctMode = 'percent'; $script:countdownKey = $null; Set-Ring 0 }
            $ui.Unit.Text = '%'
            Update-Progress
        }
    }
    if ($ui.Title.Text -ne [string]$s.title) { $ui.Title.Text = [string]$s.title; Show-Fresh $ui.Title 10 }
    $ui.Title.Foreground = if ($k -eq 'attention') { $P.warnInk } else { $P.ink }
    Show-Detail (Get-Detail $s)

    # Gate card
    if (Test-Changed 'gateTitle' $s.gateTitle) { Set-Spaced $ui.GateHead ([string]$s.gateTitle).ToUpperInvariant() 13 0.2 $P.faint 'SemiBold' }
    if (Test-Changed 'gate' $s.gate) { Set-Gate $s.gate }
    $ui.GateNote.Text = [string]$s.gateNote

    # Atmosphere per state, faded in (at 15 frames a second: these layers fill the screen)
    if ($script:mood -ne $k) {
        $glowTo = 0.0
        switch ($k) {
            'attention' { Set-Dawn '#42FF963C' '#1AFFBE6E' }
            'ready' { Set-Dawn '#75FFC48C' '#57A0D7FF'; $glowTo = 0.07 }
            default { Set-Dawn '#33FFAA78' '#2E86CBFF' }
        }
        if ($script:mood) { Show-Fresh $ui.Dawn 0 1.4 15; Show-Fresh $ui.Dawn2 0 1.4 15 }
        Start-Tween $ui.SkyGlow ([Windows.UIElement]::OpacityProperty) $glowTo 1.4 15
        $script:mood = $k
    }

    # Footer
    $script:railPhase = if ($null -ne $s.phase) { [int]$s.phase } else { -1 }
    $script:railRestarts = @($s.restarts)
    $ui.Rail.Opacity = if ($k -in 'claim', 'assigned') { 0.5 } else { 1 }
    if (Test-Changed 'rail' @($script:railPhase, $s.restarts, $ui.Rail.ActualWidth)) { Draw-Rail }
    if (Test-Changed 'log' $s.log) { Set-Log $s.log }
    $ui.Notice.Text = [string]$s.notice
    $ui.Ver.Text = [string]$s.version
    Update-Clock
    Update-Fit
}
#endregion

#region Sizing (mockup fit(): logical canvas >= 1440x960 in the screen's aspect ratio)
function Set-StageSize([double] $W, [double] $H) {
    $s = [math]::Min($W / 1440, $H / 960)
    $script:stageWidth = $W / $s
    $ui.Stage.Width = $W / $s; $ui.Stage.Height = $H / $s
    $ui.Stars.Source = New-Stars ($W / $s) ($H / $s)
    Add-Clouds $ui.Clouds2 11 ($W / $s) '#B3C7FA'
    Add-Clouds $ui.Clouds1 4 ($W / $s) '#D1E0FF'
}

$script:fit = @{ scale = 1.0; need = 0.0; room = 0.0 }
$script:fitQueued = $false; $script:fitRetries = 0
$script:menuList = $null
function Update-Fit {
    <# Nothing on the screen is ever cut off (Nick, 2026-11-12: on a Dell Pro Precision 7 16 the task sequence list and the key hints
       ran off the bottom). The stage is at least 1440 x 960 in the screen's shape; when what a screen shows is taller than that,
       the menu's list gives up room first (it scrolls, keeping the chosen one in view), then the whole UI scales down just enough
       to fit. When there is room again, the list grows back and the UI returns to full size. It works from a real layout pass (one
       that would happen anyway before the next frame). #>
    $H = [double]$ui.Stage.Height
    if (-not ($H -gt 0)) { return }
    $m = $ui.Ui.Margin
    $room = $H - $m.Top - $m.Bottom
    if ($ui.Ui.LayoutTransform -is [Windows.Media.ScaleTransform]) { $ui.Ui.LayoutTransform = $null }
    $over = Get-FitOverflow
    if ([math]::Abs($ui.Ui.ActualHeight - $room) -gt 1 -and -not $RenderTo -and $script:fitRetries -lt 3) {
        # Called while WPF lays out (a size change): its numbers are not current yet, so the fit runs once that layout is done
        # (three tries at most, then it goes on with what it has).
        if (-not $script:fitQueued) {
            $script:fitQueued = $true; $script:fitRetries++
            [void]$window.Dispatcher.BeginInvoke([Action] { $script:fitQueued = $false; try { Update-Fit } catch { Write-ViewerError $_ } }, [Windows.Threading.DispatcherPriority]::Loaded)
        }
        return
    }
    $script:fitRetries = 0
    $l = $script:menuList
    if ($l -and $ui.MenuBox.Visibility -eq 'Visible' -and -not $NoFit) {
        # The list as tall as the room left, at least one sequence and a bit, at most every sequence.
        $full = $l.rows.ActualHeight
        $want = [math]::Max([math]::Min($full, 170.0), [math]::Min($full + 1, [math]::Floor($l.sv.ActualHeight - $over)))
        if ([math]::Abs($want - $l.sv.MaxHeight) -gt 0.5) { $l.sv.MaxHeight = $want; $over = Get-FitOverflow }
    }
    $k = 1.0
    if ($over -gt 0.5 -and -not $NoFit) { $k = [math]::Max(0.55, [math]::Floor(1000 * $room / ($room + $over)) / 1000) }
    if ($k -lt 1) { $ui.Ui.LayoutTransform = New-Object Windows.Media.ScaleTransform $k, $k }
    $script:fit = @{ scale = $k; need = $room + $over; room = $room }
    if ($l) { Show-MenuSelected }
}

function Get-FitOverflow {
    # How far the middle of the screen (the device card, the centre, the right card) runs past the room its row has, after a real
    # layout pass; below 0 when there is room to spare. The header and the footer always get their height, so only the middle can be
    # cut off, and an element too tall for its slot keeps its full height (ActualHeight) and is clipped.
    $ui.Root.UpdateLayout()
    $have = $ui.Ui.RowDefinitions[1].ActualHeight - $ui.MainGrid.Margin.Top - $ui.MainGrid.Margin.Bottom
    $tallest = 0.0
    foreach ($c in $ui.MainGrid.Children) {
        if ($c.Visibility -ne 'Visible') { continue }
        $h = $c.ActualHeight + $c.Margin.Top + $c.Margin.Bottom
        if ($h -gt $tallest) { $tallest = $h }
    }
    return $tallest - $have
}

function Show-MenuSelected {
    <# The list where it was before it was drawn again (laptop (36a): every key and click draws it again, and it used to jump back),
       and the chosen sequence brought into view only when a key or a click chose it ($m.reveal), not after a scroll by the wheel, a
       drag or the scroll bar. A card that is not its group's first leaves room above it for the pinned heading. #>
    $l = $script:menuList
    if (-not $l) { return }
    $m = $script:m
    $ui.MenuBox.UpdateLayout()
    $vh = [double]$l.sv.ViewportHeight
    if (-not ($vh -gt 0)) { return }
    $off = $(if ($l.live) { [double]$l.sv.VerticalOffset } else { [double]$l.keep })
    if ($m.reveal -and $l.row) {
        $top = $l.row.TranslatePoint((New-Object Windows.Point 0, 0), $l.rows).Y
        $bottom = $top + $l.row.ActualHeight + 10
        $pinRoom = 40
        # The first card of a group comes into view with its heading, when both fit.
        if ($l.top) { $head = $l.top.TranslatePoint((New-Object Windows.Point 0, 0), $l.rows).Y - $l.top.Margin.Top; if ($bottom - $head -le $vh) { $top = [math]::Max(0, $head); $pinRoom = 0 } }
        if ($bottom -gt $off + $vh) { $off = $bottom - $vh }
        if ($top - $pinRoom -lt $off) { $off = [math]::Max(0, $top - $pinRoom) }
        $m.reveal = $false
    }
    $l.sv.ScrollToVerticalOffset([math]::Max(0, [math]::Min([double]$l.sv.ScrollableHeight, $off)))
    $l.sv.UpdateLayout()
    $l.live = $true
    $m.scroll = [double]$l.sv.VerticalOffset
    Update-MenuScrollCues $l.sv
}

$script:screenSeen = ''
function Set-WindowToScreen([double] $ScreenWidth = [Windows.SystemParameters]::PrimaryScreenWidth, [double] $ScreenHeight = [Windows.SystemParameters]::PrimaryScreenHeight) {
    <# On a device the window covers the whole screen, from the screen's own size (Nick, 2026-11-12: a black band down the right of a
       1920 x 1080 screen on a ThinkCentre M90q). Maximized follows the work area, which nothing keeps up to date in a session without
       a desktop when the screen changes; the screen's size comes from Windows each time (GetSystemMetrics, in WPF's units), so the
       timer can check it every few seconds for nothing. Each new screen size is noted for support. Returns true when it moved. #>
    if ($Demo -or $Windowed -or $RecordTo -or $RenderTo) { return $false }
    if (-not ($ScreenWidth -gt 0 -and $ScreenHeight -gt 0)) { return $false }
    $off = $window.WindowState -ne 'Normal' -or [math]::Abs([double]$window.Left) -gt 0.5 -or [math]::Abs([double]$window.Top) -gt 0.5 -or
        -not ([math]::Abs([double]$window.Width - $ScreenWidth) -le 0.5) -or -not ([math]::Abs([double]$window.Height - $ScreenHeight) -le 0.5)
    if ($off) {
        if ($window.WindowState -ne 'Normal') { $window.WindowState = 'Normal' }
        $window.Left = 0; $window.Top = 0; $window.Width = $ScreenWidth; $window.Height = $ScreenHeight
    }
    # Noted once the window is on the screen (its scale from pixels to WPF's units is known then).
    $seen = '{0}x{1}' -f [math]::Round($ScreenWidth), [math]::Round($ScreenHeight)
    $src = $null; try { $src = [Windows.PresentationSource]::FromVisual($window) } catch { }
    if ($src -and $src.CompositionTarget -and $seen -ne $script:screenSeen) {
        $script:screenSeen = $seen
        $scale = $src.CompositionTarget.TransformToDevice.M11
        Write-ViewerNote ('Screen {0} x {1} pixels (scale {2:0.##}){3}; the window covers it' -f [math]::Round($ScreenWidth * $scale), [math]::Round($ScreenHeight * $scale), $scale, $(if ($off) { ', window moved onto it' } else { '' }))
    }
    return $off
}
Set-Spaced $ui.Wordmark 'NIMBUS' 28 0.42 $P.ink 'Light'
Set-Spaced $ui.DeviceHead 'DEVICE' 13 0.2 $P.faint 'SemiBold'
#endregion

#region Sample states (demo and tests)
function Get-SampleStates {
    $now = (Get-Date).ToUniversalTime()
    $dev = @{ name = 'NYC-LPF4XK2M1'; serial = 'PF4XK2M1'; model = 'ThinkPad T14 Gen 5'; windows = 'Windows 11 Enterprise 24H2'; sequence = 'Standard Laptop (Entra) v3'; job = 'IMG0001042' }
    $next = @(@{ icon = 'num'; n = '1'; text = 'Windows is installed fresh'; detail = 'Everything on this disk is replaced' },
        @{ icon = 'num'; n = '2'; text = 'The device restarts on its own'; detail = 'It picks up where it left off each time' },
        @{ icon = 'num'; n = '3'; text = 'Sign-in opens when it is ready'; detail = 'After every ready check passes' })
    $gate = {
        param($bios, $biosDetail, $rest, $apps = 'Required apps (0 of 2)')
        @(@{ key = 'windows'; icon = 'ok'; text = 'Windows installed'; detail = 'Windows 11 Enterprise 24H2' }, @{ key = 'drivers'; icon = 'ok'; text = 'Drivers'; detail = 'Lenovo driver pack for the T14 Gen 5' },
          @{ key = 'joined'; icon = 'ok'; text = 'Joined to Microsoft Entra' }, @{ key = 'bios'; icon = $bios; text = 'BIOS settings'; detail = $biosDetail },
          @{ key = 'admin'; icon = $rest; text = 'Local administrator' }, @{ key = 'apps'; icon = $rest; text = $apps; detail = 'Cisco Secure Client, Microsoft 365 Apps' })
    }
    $common = @{ network = 'Ethernet'; power = 'On AC power'; version = 'Nimbus 0.7.0 | boot 0.6.0'; restarts = @(); company = $Company }
    $make = { param($h) $o = @{}; foreach ($k in $common.Keys) { $o[$k] = $common[$k] }; foreach ($k in $h.Keys) { $o[$k] = $h[$k] }; [pscustomobject]$o }
    # The bench menu (contract draft 5), as the bootstrap writes it: the hello's menu object as it is.
    $menu = [pscustomobject]@{ startedBy = 'Office network (NYC)'
        naming = [pscustomobject]@{ site = 'NYC'; siteFrom = 'subnet'; suffix = '-LPF4XK2M1'; sites = @([pscustomobject]@{ code = 'NYC'; name = 'Headquarters' }, [pscustomobject]@{ code = 'DAL'; name = 'Dallas' }, [pscustomobject]@{ code = 'OKC'; name = 'Oklahoma City' }) }
        sequences = @(
            [pscustomobject]@{ id = 'a'; name = 'Standard Laptop'; description = 'The everyday build. Intune adds the apps and policies after sign-in.'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; minutes = 25; recommended = $true },
            [pscustomobject]@{ id = 'b'; name = 'Standard Laptop, Domain Joined'; description = 'For people who still need the domain: offline domain join, then Intune.'; windows = 'Windows 11 25H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 },
            [pscustomobject]@{ id = 'c'; name = 'Legacy Windows 10'; description = 'Only for devices that must stay on Windows 10. Extended Security Updates apply on their own.'; windows = 'Windows 10 22H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 })
        device = [pscustomobject]@{ known = $true; lastName = 'NYC-LPF4XK2M1'; lastImaged = '2026-03-14T15:02:00Z' }
        userFiles = [pscustomobject]@{ offered = $true; owner = 'Sam Ortiz'; why = 'Last used by Sam Ortiz (IntuneSync)' } }
    $menuDev = @{ name = ''; serial = 'PF4XK2M1'; model = 'ThinkPad T14 Gen 5' }
    $drives = @([pscustomobject]@{ model = 'Samsung PM9A1'; sizeGB = 512; bus = 'NVMe'; media = 'SSD' }, [pscustomobject]@{ model = 'WDC WD10SPZX'; sizeGB = 1000; bus = 'SATA'; media = 'HDD' })
    $menuCommon = @{ subtitle = 'Choose a task sequence'; notice = 'Nothing changes on this device until you start a task sequence.'; device = $menuDev; drives = $drives; windowsDrive = 0
        claim = @{ code = 'K7Q-4MP'; url = 'https://example.service-now.com/intune_imaging_start.do?code=K7Q4MP' }; menu = $menu
        log = @('09:41:02  Connected to ServiceNow', '09:41:03  Menu ready (1.2 s)') }
    $makeMenu = { param($h) $o = @{}; foreach ($k in $menuCommon.Keys) { $o[$k] = $menuCommon[$k] }; foreach ($k in $h.Keys) { $o[$k] = $h[$k] }; & $make $o }
    # The grouped menu (docs/mockups/nimbus-menu-groups.html), in ServiceNow's order (by name, so Windows 10 first) and with the wipe's
    # release as ServiceNow sends it: drawn Windows 11, Windows 10, then Not an install. $Confirm puts ServiceNow's "Are you sure?" words
    # on the Windows 10 card and preselects it (bench memory).
    $groupsDev = @{ name = ''; serial = 'PF4XK2M1'; model = 'Dell Pro Precision 7 16' }
    $groupsLog = @('09:40:52  A tech code is needed to start this device', '09:41:20  Tech code accepted (Nick Butcher)', '09:41:21  Menu ready (0.9 s)')
    $grouped = {
        param([string] $Confirm)
        $w10 = [pscustomobject]@{ id = 'h10'; name = 'Windows 10 22H2 (Hybrid)'; description = 'Extended Security Updates apply on their own.'; windows = 'Windows 10 22H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 }
        if ($Confirm) { $w10 | Add-Member confirm $Confirm }
        $o = [pscustomobject]@{ startedBy = 'Nick Butcher'; naming = $menu.naming; device = $menu.device; userFiles = $menu.userFiles
            sequences = @($w10,
                [pscustomobject]@{ id = 'e11'; name = 'Windows 11 25H2'; description = 'Joins Microsoft Entra; Intune adds the apps and policies.'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; minutes = 25 },
                [pscustomobject]@{ id = 'h11'; name = 'Windows 11 25H2 (Hybrid)'; description = 'Offline domain join, then Intune and the ConfigMgr client.'; windows = 'Windows 11 25H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 },
                [pscustomobject]@{ id = 'w'; name = 'Wipe and Retire'; description = 'NIST SP 800-88 purge, then power off.'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; minutes = 15; wipe = $true }) }
        if ($Confirm) { $o | Add-Member bench ([pscustomobject]@{ sequenceId = 'h10' }) }
        $o
    }
    $many = {
        param([string[]] $Actions)
        $manySeqs = @(
            @(@('e11', 'Windows 11 25H2', 'entra'), @('h11', 'Windows 11 25H2 (Hybrid)', 'domain'), @('k11', 'Windows 11 Kiosk', 'entra'), @('d11', 'Windows 11 Dashboard (Entra)', 'entra'),
                @('c11', 'Windows 11 CAD Workstation', 'domain'), @('s11', 'Windows 11 Shared Device', 'entra'), @('t11', 'Windows 11 Training Room', 'entra')) | ForEach-Object {
                [pscustomobject]@{ id = $_[0]; name = $_[1]; description = 'Offline domain join or Entra, then Intune adds the apps and policies.'; windows = 'Windows 11 25H2'; join = $_[2]; finish = $(if ($_[2] -eq 'domain') { 'hybrid' } else { 'entra' }); minutes = 28 } }
            @(@('h10', 'Windows 10 22H2 (Hybrid)'), @('h10b', 'Windows 10 22H2 Engineering (Hybrid)'), @('e10', 'Windows 10 22H2 (Entra)')) | ForEach-Object {
                [pscustomobject]@{ id = $_[0]; name = $_[1]; description = 'Only for devices that must stay on Windows 10.'; windows = 'Windows 10 22H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 } }
            [pscustomobject]@{ id = 'o1'; name = 'Vendor Test Image'; description = 'A vendor build for one lab.'; windows = ''; join = 'entra'; finish = 'entra'; minutes = 20 }
            [pscustomobject]@{ id = 'w'; name = 'Wipe and Retire'; description = 'NIST SP 800-88 purge, then power off.'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; minutes = 15; wipe = $true })
        & $makeMenu @{ state = 'menu'; device = $groupsDev; log = $groupsLog; menuActions = @($Actions)
            menu = [pscustomobject]@{ startedBy = 'Nick Butcher'; naming = $menu.naming; device = $menu.device; userFiles = $menu.userFiles; bench = [pscustomobject]@{ sequenceId = 'h10b' }; sequences = $manySeqs } }
    }
    return [ordered]@{
        menu = & $makeMenu @{ state = 'menu' }
        wipe = & $makeMenu @{ state = 'menu'; menuView = 'details'; menu = [pscustomobject]@{ startedBy = 'Office network (NYC)'; naming = $menu.naming
            sequences = @([pscustomobject]@{ id = 'w'; name = 'Wipe and Retire'; description = 'NIST SP 800-88 purge of every internal drive, then power off.'; windows = ''; join = 'entra'; minutes = 15; wipe = $true })
            device = [pscustomobject]@{ known = $false }; userFiles = [pscustomobject]@{ offered = $false } } }
        menulong = & $makeMenu @{ state = 'menu'; menu = [pscustomobject]@{ startedBy = 'Lab device menu'; naming = [pscustomobject]@{ site = 'LAB'; siteFrom = 'lab'; suffix = '-DIMTEST0001'; sites = @([pscustomobject]@{ code = 'LAB'; name = 'Lab' }) }
            sequences = @(1..7 | ForEach-Object { [pscustomobject]@{ id = "s$_"; name = "Lab sequence $_"; description = 'A lab task sequence with a description long enough to wrap onto a second line on a 4:3 screen.'; windows = 'Windows 11 25H2'; join = 'entra'; minutes = 25; recommended = ($_ -eq 6) } })
            device = [pscustomobject]@{ known = $false }; userFiles = [pscustomobject]@{ offered = $false; why = 'No earlier user on this device' } } }
        # The list on Nick's Dell Pro Precision 7 16 (2026-11-12), after a tech code: four sequences, the signed-in line, a full log.
        menu4 = & $makeMenu @{ state = 'menu'; signedIn = @{ name = 'Nick Butcher'; text = 'Tech code good until Feb 4, 2027.'; warn = $false }
            log = @('09:40:51  Connected to ServiceNow', '09:40:52  A tech code is needed to start this device', '09:41:20  Tech code accepted (Nick Butcher)', '09:41:21  Menu ready (0.9 s)')
            menu = [pscustomobject]@{ startedBy = 'Nick Butcher'; naming = $menu.naming; device = $menu.device; userFiles = $menu.userFiles
                sequences = @(
                    [pscustomobject]@{ id = 'e11'; name = 'Windows 11 25H2'; description = 'Cloud only: joins Microsoft Entra, then Intune adds the apps and policies.'; windows = 'Windows 11 25H2'; join = 'entra'; finish = 'entra'; minutes = 25 },
                    [pscustomobject]@{ id = 'h10'; name = 'Windows 10 22H2 (Hybrid)'; description = 'Only for devices that must stay on Windows 10. Offline domain join, then Intune.'; windows = 'Windows 10 22H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 },
                    [pscustomobject]@{ id = 'h11'; name = 'Windows 11 25H2 (Hybrid)'; description = 'Offline domain join, then Intune. The ConfigMgr client installs after the join.'; windows = 'Windows 11 25H2'; join = 'domain'; finish = 'hybrid'; minutes = 30 },
                    [pscustomobject]@{ id = 'w'; name = 'Wipe and Retire'; description = 'NIST SP 800-88 purge of every internal drive, then power off.'; windows = ''; join = 'entra'; minutes = 15; wipe = $true }) } }
        menugroups = & $makeMenu @{ state = 'menu'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '') }
        # Many sequences on a small laptop screen (laptop (36a), Nick 2026-11-18: "its hard to scroll"): twelve cards in all four groups,
        # the bench memory on a Windows 10 card far down the list, so the list starts scrolled with its heading pinned.
        menumany = & $many @()
        # What a tech does there (menuActions, Lab, -RenderTo): scrolls up with the wheel and the menu is drawn again (it keeps its place);
        # PgUp; End; the "N more below" cue.
        menumanyredraw = & $many @('wheel:240', 'redraw')
        menumanypgup = & $many @('key:PageUp')
        menumanyend = & $many @('key:End')
        menumanymore = & $many @('wheel:600', 'more')
        # Typed "11": the Windows 10 group and Not an install have no card left, so their headings go too.
        menufilter = & $makeMenu @{ state = 'menu'; device = $groupsDev; log = $groupsLog; menu = (& $grouped ''); menuFilter = '11' }
        menuconfirm = & $makeMenu @{ state = 'menu'; menuView = 'details'; menuSure = $true; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog
            menu = (& $grouped 'No Dell Pro Precision 7 16 has been imaged with Windows 10 before. Every other one at this site got Windows 11 25H2.') }
        # Start over (HANDOFF (58g), (62d)): ServiceNow answered the first Start with this device's open job; Esc puts the card away.
        menuexisting = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '')
            menuExisting = [pscustomobject]@{ number = 'IMG0001380'; state = 'imaging'; step = 's2'; stepName = 'Erase the drives and partition'; startedBy = 'Pat Example'; minutesAgo = 2 } }
        # Start over with two open jobs (laptop (68b): alsoOpen), and over a job scheduled in ServiceNow and not started (laptop (71b)).
        menuexisting2 = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '')
            menuExisting = [pscustomobject]@{ number = 'IMG0001380'; state = 'imaging'; step = 's2'; stepName = 'Erase the drives and partition'; startedBy = 'Pat Example'; minutesAgo = 2
                sequence = 'Windows 11 25H2 (Hybrid)'; alsoOpen = @('IMG0001379') } }
        menuexistingsched = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '')
            menuExisting = [pscustomobject]@{ number = 'IMG0001437'; state = 'scheduled'; scheduled = $true; startedBy = 'Jordan Lee'; minutesAgo = 960; sequence = 'Windows 11 25H2 (Hybrid)'; alsoOpen = @() } }
        # Undo before the wipe (HANDOFF (58h), approved mockup screens 2 and 3): the job screen before the erase, and the menu after B.
        undo = & $make @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Checking before the disk is erased'
            detail = 'Firmware, the plan, the settings and power'; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'
            device = @{ name = 'MEX-L8PR2CP4'; serial = '8PR2CP4'; model = 'Dell Pro 5 14'; windows = 'Windows 11 Enterprise 25H2'; sequence = 'Windows 11 25H2 (Hybrid) v16'; job = 'IMG0001381' }
            percent = 1; eta = 'About 22 min left'; started = $now.AddMinutes(-0.5).ToString('o')
            undo = @{ name = 'MEX-L8PR2CP4'; site = 'MEX'; sequence = 'Windows 11 25H2 (Hybrid)'; seconds = 18 } }
        undonobar = & $make @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Checking before the disk is erased'
            detail = 'Firmware, the plan, the settings and power'; percent = 1; started = $now.AddMinutes(-0.5).ToString('o')
            undo = @{ name = 'MEX-L8PR2CP4'; site = 'MEX'; sequence = 'Windows 11 25H2 (Hybrid)' } }
        menuwentback = & $makeMenu @{ state = 'menu'; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '')
            menuPrefill = @{ sequenceId = 'h11'; site = 'NYC'; name = 'NYC-LPF4XK2M1' } }
        menuexistingesc = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; device = $groupsDev; log = $groupsLog; menu = (& $grouped '')
            menuExisting = [pscustomobject]@{ number = 'IMG0001380'; state = 'imaging'; step = 's2'; stepName = 'Erase the drives and partition'; startedBy = 'Pat Example'; minutesAgo = 2 }
            menuActions = @('key:Escape') }
        # Scan to unlock (contract draft 7): a tech scanned the claim QR code with the phone app; their menu, with the scan line in place
        # of the tech code card.
        menuscan = & $makeMenu @{ state = 'menu'; device = $groupsDev; menu = (& $grouped ''); signedIn = @{ name = 'Nick Butcher'; kind = 'scan' }
            log = @('09:40:51  Connected to ServiceNow', '09:40:52  A tech code is needed to start this device', '09:41:20  Unlocked by Nick Butcher with a phone scan') }
        details = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; notice = 'Erase and Install starts at once; ServiceNow records who started it and from where.' }
        nofiles = & $makeMenu @{ state = 'menu'; menuView = 'details'; subtitle = 'Check and start'; notice = 'Erase and Install starts at once; ServiceNow records who started it and from where.'
            menu = [pscustomobject]@{ startedBy = $menu.startedBy; naming = $menu.naming; sequences = $menu.sequences; device = $menu.device; userFiles = [pscustomobject]@{ offered = $false; why = 'not_available' } } }
        sitepick = & $makeMenu @{ state = 'menu'; menuView = 'details'; menuSitePick = $true; menuTyped = 'T'; subtitle = 'Check and start'; menu = [pscustomobject]@{ startedBy = 'Nick Butcher'
            naming = [pscustomobject]@{ site = 'CHI'; siteFrom = 'device'; suffix = '-LPC121J2C'; typeSite = $true; sitePattern = '^[A-Z0-9]{2,6}$'; sites = @('ATL', 'BAL', 'CAL', 'DAL', 'CHI', 'NYC', 'TUN', 'TXC', 'OKC', 'PIT' | ForEach-Object { [pscustomobject]@{ code = $_; name = $_ } }) }
            sequences = $menu.sequences; device = [pscustomobject]@{ known = $true; lastName = 'CHI-LPC121J2C' }; userFiles = [pscustomobject]@{ offered = $false } } }
        code = & $makeMenu @{ state = 'code'; subtitle = 'Tech code'; techCode = @{ length = 6; minutes = 5; triesLeft = 3 }; menu = $null
            log = @('09:41:02  Connected to ServiceNow', '09:41:03  A tech code is needed to start this device') }
        # The job scheduled for this device (0.9.24, laptop (71c), approved mockup): the code screen of a device a job waits for, the menu
        # with the job first, and the card when this code cannot start it.
        codewait = & $makeMenu @{ state = 'code'; subtitle = 'Tech code'; techCode = @{ length = 6; minutes = 5; triesLeft = 3 }; menu = $null; waitingJob = $true
            log = @('18:05:01  Connected to ServiceNow', '18:05:01  A job is waiting for this device; a tech code starts it') }
        sched = & $makeMenu @{ state = 'menu'; device = $groupsDev; signedIn = @{ name = 'Alex Rivera'; text = 'Your tech code, 4 minutes left' }
            menu = [pscustomobject]@{ startedBy = 'Alex Rivera'; naming = $menu.naming; sequences = $menu.sequences; device = $menu.device; userFiles = $menu.userFiles
                scheduledJob = [pscustomobject]@{ number = 'IMG0001450'; sequenceId = 'b'; sequence = 'Standard Laptop, Domain Joined'; scheduledBy = 'Jordan Lee'; minutesAgo = 960
                    site = 'DAL'; deviceName = 'DAL-LPF4XK2M1'; owner = 'Sam Patel'; ticket = 'RITM0012345'; software = 'The standard apps, plus Visio and Project'; wipe = $false; startable = $true } }
            log = @('08:50:21  Tech code accepted (Alex Rivera)', '08:50:22  Menu ready; IMG0001450 scheduled for this device') }
        # The same card for a device of a technician's batch (0.9.25, laptop (81c) scheduledJob.batch): a Batch row.
        schedbatch = & $makeMenu @{ state = 'menu'; device = $groupsDev; signedIn = @{ name = 'Alex Rivera'; text = 'Your tech code, 4 minutes left' }
            menu = [pscustomobject]@{ startedBy = 'Alex Rivera'; naming = $menu.naming; sequences = $menu.sequences; device = $menu.device; userFiles = $menu.userFiles
                scheduledJob = [pscustomobject]@{ number = 'IMG0001451'; sequenceId = 'b'; sequence = 'Standard Laptop, Domain Joined'; scheduledBy = 'Sam Ortiz'; minutesAgo = 25
                    site = 'DAL'; deviceName = 'DAL-LPF4XK2M1'; owner = 'Sam Patel'; software = '7-Zip, Advanced IP Scanner'; wipe = $false; startable = $true
                    batch = [pscustomobject]@{ id = 'b5'; number = 'BAT0000005'; index = 2; total = 3; text = 'Batch for a technician: device 2 of 3'; responsible = 'Sam Ortiz' } } }
            log = @('08:50:21  Tech code accepted (Alex Rivera)', '08:50:22  Menu ready; IMG0001451 scheduled for this device', '08:50:22  Batch for a technician: device 2 of 3') }
        schedno = & $makeMenu @{ state = 'menu'; device = $groupsDev; signedIn = @{ name = 'Robin Chen'; text = 'Your tech code, 4 minutes left' }
            menu = [pscustomobject]@{ startedBy = 'Robin Chen'; naming = $menu.naming; sequences = $menu.sequences; device = $menu.device; userFiles = $menu.userFiles
                scheduledJob = [pscustomobject]@{ number = 'IMG0001450'; sequenceId = 'b'; sequence = 'Standard Laptop, Domain Joined'; scheduledBy = 'Jordan Lee'; minutesAgo = 960
                    site = 'DAL'; deviceName = 'DAL-LPF4XK2M1'; startable = $false; why = 'Your tech code covers NYC only, and this job is for DAL.' } }
            log = @('08:50:21  Tech code accepted (Robin Chen)', '08:50:22  Menu ready; IMG0001450 scheduled, not startable with this code') }
        claim = & $make @{ state = 'claim'; subtitle = 'Waiting to be claimed'; title = 'Claim this device in ServiceNow'
            detail = 'Scan the code with your phone, or go to Imaging > Claim a device in ServiceNow and enter **K7Q-4MZ**.'
            notice = 'Nothing changes on this device until a technician starts the job. To cancel, turn it off.'
            device = @{ name = 'Not named yet'; serial = 'PF4XK2M1'; model = 'ThinkPad T14 Gen 5'; windows = 'Chosen when claimed'; sequence = 'Chosen when claimed'; job = 'Waiting to be claimed' }
            claim = @{ code = 'K7Q-4MZ'; url = 'https://example.service-now.com/nav_to.do?uri=x_intune_imaging_claim.do?code=K7Q4MZ' }
            gateTitle = 'How to start'; gateNote = 'The code works once and changes every 15 minutes. No password is needed on this device.'
            gate = @(@{ icon = 'num'; n = '1'; text = 'Scan the code with your phone'; detail = 'Or enter it in ServiceNow under Imaging > Claim a device' }, @{ icon = 'num'; n = '2'; text = 'Choose the task sequence'; detail = 'The naming rule suggests the device name' }, @{ icon = 'num'; n = '3'; text = 'Select Start'; detail = 'This device takes it from there' })
            phase = -1; log = @('10:41:05  Connected to ServiceNow', '10:41:06  Waiting to be claimed with code K7Q-4MZ') }
        assigned = & $make @{ state = 'assigned'; subtitle = 'Assigned, starting soon'; title = 'Assigned by Sam Ortiz'
            detail = 'Imaging this device with **Standard Laptop (Entra) v3** as **NYC-LPF4XK2M1**.'; notice = 'Nothing has changed on this device yet. Press Esc to cancel before the countdown ends.'
            device = $dev; eta = 'Starting in'; countdownSeconds = 30; countdownEnds = $now.AddSeconds(30).ToString('o'); countdownLeft = 24
            gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'; gate = $next
            phase = -1; log = @('10:41:05  Connected to ServiceNow', '10:41:06  Assigned by Sam Ortiz') }
        # A device of a technician's batch (laptop (81c)): the same screen, its words say which device of the batch this is.
        assignedbatch = & $make @{ state = 'assigned'; subtitle = 'Batch for a technician'; title = 'Device 2 of 3'
            detail = 'Imaging this device with **Windows 11 25H2 (Hybrid)** as **NYC-LPF4XK2M1**, in batch BAT0000005 under Sam Ortiz''s name.'; notice = 'Nothing has changed on this device yet. Press Esc to cancel before the countdown ends.'
            device = $dev; eta = 'Starting in'; countdownSeconds = 10; countdownEnds = $now.AddSeconds(10).ToString('o'); countdownLeft = 8
            gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'; gate = $next
            phase = -1; log = @('10:41:05  Connected to ServiceNow', '10:41:06  Assigned by Sam Ortiz', '10:41:06  Batch for a technician: device 2 of 3') }
        progress = & $make @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Applying BIOS settings'
            detail = 'Setting the BIOS options chosen in the task sequence'; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'
            device = $dev; percent = 62; eta = 'About 11 min left'; started = $now.AddMinutes(-21.7).ToString('o')
            creep = @{ key = 'demo-bios'; to = 70; seconds = 90; eta = 660 }
            gateTitle = 'Ready check'; gateNote = 'Sign-in opens when every check passes. Optional apps install after sign-in.'
            gate = (& $gate 'run' 'Secure Boot, virtualization and boot order' 'wait')
            phase = 2; log = @('09:58:12  Installed Windows 11 Enterprise', '09:59:31  Added the drivers for this model', '09:59:40  Prepared Microsoft Entra enrollment', '09:59:41  Applying the BIOS settings') }
        # A laptop on a dock that gives too little power (the chip in amber), and the cancel card (boot image only; Esc, then Esc or C).
        notcharging = & $make @{ state = 'progress'; subtitle = 'Imaging in progress'; title = 'Installing Windows'; power = 'Plugged in, battery draining 54%'; powerWarn = $true
            detail = 'Downloading Windows from Microsoft'; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'
            device = $dev; percent = 18; eta = 'About 21 min left'; started = $now.AddMinutes(-4).ToString('o')
            gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'; gate = $next
            phase = 1; log = @('09:41:40  Checked this device', '09:41:52  Prepared the disk', '09:41:53  Downloading Windows from Microsoft') }
        cancelask = & $make @{ state = 'progress'; cancelPreview = 'ask'; subtitle = 'Imaging in progress'; title = 'Installing Windows'; power = 'Charging 54%'
            detail = 'Downloading Windows from Microsoft'; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'
            device = $dev; percent = 18; eta = 'About 21 min left'; started = $now.AddMinutes(-4).ToString('o')
            gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'; gate = $next
            phase = 1; log = @('09:41:40  Checked this device', '09:41:52  Prepared the disk', '09:41:53  Downloading Windows from Microsoft') }
        cancelling = & $make @{ state = 'progress'; cancelPreview = 'cancelling'; subtitle = 'Imaging in progress'; title = 'Installing Windows'; power = 'On battery 22%'; powerWarn = $true
            detail = 'Downloading Windows from Microsoft'; notice = 'Leave this device on and plugged in. It restarts on its own and picks up where it left off.'
            device = $dev; percent = 18; eta = 'About 21 min left'; started = $now.AddMinutes(-4).ToString('o')
            gateTitle = 'What happens next'; gateNote = 'Optional apps install after sign-in.'; gate = $next
            phase = 1; log = @('09:41:40  Checked this device', '09:41:52  Prepared the disk', '09:41:53  Downloading Windows from Microsoft') }
        attention = & $make @{ state = 'attention'; subtitle = 'Paused, needs attention'; title = 'Needs attention'
            detail = 'Setup stopped while **applying BIOS settings**. Windows is installed and nothing is lost. IT has been notified and can retry or skip this step remotely.'
            notice = 'It is safe to leave this device on. It waits here until IT responds.'
            device = $dev; percent = 64; eta = 'Waiting for IT'; started = $now.AddMinutes(-24).ToString('o'); attentionUrl = 'https://example.service-now.com/nav_to.do?uri=x_intune_imaging_job.do?sysparm_query=number=IMG0001042'
            gateTitle = 'Ready check'; gateNote = 'Sign-in stays locked until IT retries or skips the failed step.'
            gate = (& $gate 'bad' 'The BIOS password was not accepted' 'wait')
            phase = 2; log = @('09:59:40  Prepared Microsoft Entra enrollment', '10:02:58  Error: The BIOS password was not accepted (code 6)', '10:03:01  Saved the setup logs for IT') }
        connect = & $make @{ state = 'connect'; subtitle = 'Finish setup'; title = 'Connect to finish setup'
            detail = 'This laptop is set up and joined to **CONTOSO**. Connect to the company network once so Windows can remember your sign-in. After that you sign in as usual, without the VPN.'
            notice = 'Then the sign-in screen opens. Sign in there with the same account.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-26).ToString('o')
            connect = @{ domain = 'contoso.com'; netbios = 'CONTOSO'; vpnUi = ''; answer = 0; error = '' }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: connect and sign in once.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:19:40  Installed the required apps', '10:19:52  Every check passed', '10:19:53  Waiting for the VPN sign-in') }
        connected = & $make @{ state = 'connect'; connectPreview = 'connected'; subtitle = 'Finish setup'; title = 'Connect to finish setup'
            detail = 'This laptop is set up and joined to **CONTOSO**. Connect to the company network once so Windows can remember your sign-in. After that you sign in as usual, without the VPN.'
            notice = 'Then the sign-in screen opens. Sign in there with the same account.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-27).ToString('o')
            connect = @{ domain = 'contoso.com'; netbios = 'CONTOSO'; vpnUi = ''; answer = 0; error = '' }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: connect and sign in once.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:19:52  Every check passed', '10:19:53  Waiting for the VPN sign-in') }
        connecterror = & $make @{ state = 'connect'; connectPreview = 'error'; subtitle = 'Finish setup'; title = 'Connect to finish setup'
            detail = 'This laptop is set up and joined to **CONTOSO**. Connect to the company network once so Windows can remember your sign-in. After that you sign in as usual, without the VPN.'
            notice = 'Then the sign-in screen opens. Sign in there with the same account.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-28).ToString('o')
            connect = @{ domain = 'contoso.com'; netbios = 'CONTOSO'; vpnUi = ''; answer = 0; error = '' }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: connect and sign in once.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:19:53  Waiting for the VPN sign-in') }
        dashboard = & $make @{ state = 'dashboard'; subtitle = 'Dashboard setup'; title = 'Set up the dashboard'
            detail = "Pick the dashboard and type its account's password. Imaging time is paused."
            notice = 'Windows signs this account in by itself from now on, after every restart.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-15).ToString('o'); elapsedStop = $now.AddMinutes(-1).ToString('o')
            dashboard = @{ key = 'x'; answer = 0; error = ''; field = ''; dashboards = @(
                @{ name = 'CHI NOC wall'; summary = '2 pages, each for 60 s, full screen, Teams off'; account = 'noc-display-chi@contoso.com' },
                @{ name = 'NYC Service Desk queue'; summary = '1 page, full screen, Teams off'; account = 'sd-queue-nyc@contoso.com' },
                @{ name = 'Operations room'; summary = '3 pages, each for 30 s, full screen, Teams on'; account = 'ops-room-chi@contoso.com' },
                @{ name = 'CHI Field Service map'; summary = '1 page, full screen, Teams off'; account = 'fs-map-chi@contoso.com' },
                @{ name = 'Plant floor status'; summary = '4 pages, each for 45 s, full screen, Teams off'; account = '' },
                @{ name = 'NYC Lobby welcome'; summary = '1 page, full screen, Teams off'; account = 'lobby-nyc@contoso.com' },
                @{ name = 'Change calendar'; summary = '1 page, full screen, Teams off'; account = '' }) }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: the dashboard.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:19:52  Every check passed', '10:19:53  Waiting for the tech to set up the dashboard') }
        dashboardfind = & $make @{ state = 'dashboard'; dashboardFind = 'nyc'; subtitle = 'Dashboard setup'; title = 'Set up the dashboard'
            detail = "Pick the dashboard and type its account's password. Imaging time is paused."
            notice = 'Windows signs this account in by itself from now on, after every restart.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-15).ToString('o'); elapsedStop = $now.AddMinutes(-1).ToString('o')
            dashboard = @{ key = 'x'; answer = 0; error = ''; field = ''; dashboards = @(
                @{ name = 'CHI NOC wall'; summary = '2 pages, each for 60 s, full screen, Teams off'; account = 'noc-display-chi@contoso.com' },
                @{ name = 'NYC Service Desk queue'; summary = '1 page, full screen, Teams off'; account = 'sd-queue-nyc@contoso.com' },
                @{ name = 'NYC Lobby welcome'; summary = '1 page, full screen, Teams off'; account = 'lobby-nyc@contoso.com' }) }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: the dashboard.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:19:53  Waiting for the tech to set up the dashboard') }
        dashboarderror = & $make @{ state = 'dashboard'; dashboardPreview = 'error'; subtitle = 'Dashboard setup'; title = 'Set up the dashboard'
            detail = "Pick the dashboard and type its account's password. Imaging time is paused."
            notice = 'Windows signs this account in by itself from now on, after every restart.'
            device = $dev; percent = 99; eta = ''; started = $now.AddMinutes(-16).ToString('o'); elapsedStop = $now.AddMinutes(-2).ToString('o')
            dashboard = @{ key = 'x'; answer = 1; error = 'The user name or password is incorrect.'; field = 'password'; dashboards = @(
                @{ name = 'CHI NOC wall'; summary = '2 pages, each for 60 s, full screen, Teams off'; account = 'noc-display-chi@contoso.com' }) }
            gateTitle = 'Ready check'; gateNote = 'Every check passed. One last step: the dashboard.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 4; log = @('10:21:10  Dashboard setup: The user name or password is incorrect.') }
        ready = & $make @{ state = 'ready'; subtitle = 'Complete'; title = 'Ready'
            detail = 'Every check passed in **38 minutes**. Restarting to the sign-in screen in **{countdown}**.'; notice = 'Sign in with your work account when the sign-in screen appears.'
            device = $dev; percent = 100; eta = 'Done'; started = $now.AddMinutes(-38).ToString('o'); countdownSeconds = 15; countdownEnds = $now.AddSeconds(15).ToString('o'); countdownLeft = 9
            gateTitle = 'Ready check'; gateNote = 'All checks passed. This device is ready for you.'
            gate = (& $gate 'ok' 'Secure Boot, virtualization and boot order' 'ok' 'Required apps (2 of 2)')
            phase = 6; log = @('10:19:40  Installed the required apps', '10:19:52  Every check passed', '10:19:55  Saved the setup logs', '10:19:56  Ready for sign-in') }
    }
}
#endregion

#region Run
function Read-State {
    # A writer swapping the file in can leave it missing or locked for a moment: try a few times.
    for ($i = 0; $i -lt 3; $i++) {
        try { if (Test-Path $StateFile) { return ([IO.File]::ReadAllText($StateFile)).TrimStart([char]0xFEFF) | ConvertFrom-Json } } catch { }
        Start-Sleep -Milliseconds 50
    }
    return $null
}

if ($RenderTo) {
    # One offscreen frame, for tests: no window shown, no animations.
    Set-StageSize $Width $Height
    $state = if ($Sample) { (Get-SampleStates)[$Sample] } else { Read-State }
    if (-not $state) { throw "No state in $StateFile" }
    $window.Content = $null
    $ui.Root.Width = $Width; $ui.Root.Height = $Height
    $ui.Root.Measure((New-Object Windows.Size $Width, $Height)); $ui.Root.Arrange((New-Object Windows.Rect 0, 0, $Width, $Height)); $ui.Root.UpdateLayout()
    Apply-State $state
    $ui.Root.UpdateLayout(); Draw-Rail; $ui.Root.UpdateLayout()
    # Lab, from a sample: what a tech then does on the menu, in turn (key:<name>, wheel:<delta>, more for the "N more below" cue,
    # redraw for the menu drawn again with nothing chosen), each followed by a layout pass; the frame shows the end.
    foreach ($a in @($state.menuActions)) {
        if (-not $a) { continue }
        $kind, $arg = ([string]$a) -split ':', 2
        switch ($kind) {
            'key' { [void](Invoke-MenuKey $arg $false) }
            'wheel' { [void](Move-MenuListScroll (-[double]$arg)) }
            'more' { if ($script:menuList) { Invoke-MenuClick $script:menuList.more.Child.Children[1] } }
            'redraw' { Show-MenuView $script:state }
        }
        $ui.Root.UpdateLayout()
    }
    $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap $Width, $Height, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
    $bmp.Render($ui.Root)
    $enc = New-Object Windows.Media.Imaging.PngBitmapEncoder
    $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
    $fs = [IO.File]::Create($RenderTo); try { $enc.Save($fs) } finally { $fs.Dispose() }
    # For the tests: how far the middle runs past its room in the frame as drawn (above 0: cut off), and how the fit got there.
    $over = Get-FitOverflow
    @{ width = $Width; height = $Height; stageWidth = $ui.Stage.Width; stageHeight = $ui.Stage.Height; room = $script:fit.room; need = $script:fit.need
        scale = $script:fit.scale; overflow = [math]::Round($over, 1); fits = ($over -le 0.5)
        cancel = $ui.CancelLayer.Visibility.ToString(); undo = $ui.UndoBox.Visibility.ToString(); undoBar = $(if ($script:undoBarScale -and $script:undoBarScale.HasAnimatedProperties) { $script:undoBarSeconds } else { 0 }); chips = @($ui.Chips.Children | ForEach-Object { $_.Child.Children[1].Text }); menu = @($script:menuDrawn)
        menuCues = $(if ($script:menuList) { $script:menuCues } else { $null }) } |
        ConvertTo-Json -Compress | Set-Content -LiteralPath "$RenderTo.json" -Encoding UTF8
    return
}

if ($Demo -or $Windowed -or $RecordTo) { $window.WindowStyle = 'SingleBorderWindow'; $window.ResizeMode = 'CanResize'; $window.Topmost = $false; $window.Width = 1280; $window.Height = 800 }
else { $window.WindowStartupLocation = 'Manual'; [void](Set-WindowToScreen) }
if ($RecordTo) {
    $window.WindowStartupLocation = 'Manual'; $window.Left = -4000; $window.Top = 0; $window.ShowActivated = $false; $window.ShowInTaskbar = $false
    New-Item -ItemType Directory -Force -Path $RecordTo | Out-Null
    $script:frame = 0
    $recorder = New-Object Windows.Threading.DispatcherTimer
    $recorder.Interval = [TimeSpan]::FromMilliseconds($RecordMs)
    $recorder.Add_Tick({
        try {
            $w = [int]$ui.Root.ActualWidth; $h = [int]$ui.Root.ActualHeight
            if ($w -le 0) { return }
            $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int]($w / 2)), ([int]($h / 2)), 48, 48, ([Windows.Media.PixelFormats]::Pbgra32)
            $bmp.Render($ui.Root)
            $enc = New-Object Windows.Media.Imaging.PngBitmapEncoder
            $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
            $script:frame++
            $fs = [IO.File]::Create((Join-Path $RecordTo ('frame-{0:00000}.png' -f $script:frame))); try { $enc.Save($fs) } finally { $fs.Dispose() }
        }
        catch { }
    })
    $window.Add_Loaded({ $recorder.Start() })
}

# Errors inside the timers are caught so the screen never dies; each distinct one is noted next to
# the state file (when that folder is writable) for the lab and for support.
$script:errorsSeen = @{}
function Write-ViewerError($ErrorRecord) {
    $text = '{0} {1} (line {2})' -f (Get-Date).ToString('HH:mm:ss'), $ErrorRecord.Exception.Message, $ErrorRecord.InvocationInfo.ScriptLineNumber
    $key = $ErrorRecord.Exception.Message
    if ($script:errorsSeen.ContainsKey($key) -or $script:errorsSeen.Count -ge 20) { return }
    $script:errorsSeen[$key] = $true
    try { Add-Content -Path "$StateFile.viewer.log" -Value $text } catch { }
}
# A new graphics driver changes the screen several times in a row (Nick, 2026-10-12: "it blinks, resizes windows"). The
# Viewbox already scales what is drawn, so the full redraw waits until the size has held still for 600 ms and happens once;
# on a device the window then takes the whole screen again (Set-WindowToScreen) and stays on top.
$script:resizeTimer = New-Object Windows.Threading.DispatcherTimer
$script:resizeTimer.Interval = [TimeSpan]::FromMilliseconds(600)
$script:resizeTimer.Add_Tick({
    try {
        $script:resizeTimer.Stop()
        if (-not ($Demo -or $Windowed -or $RecordTo)) {
            [void](Set-WindowToScreen)
            # Not on the connect screen: Cisco Secure Client opens over it.
            $window.Topmost = -not ($script:state -and [string]$script:state.state -eq 'connect')
        }
        Set-StageSize $ui.Root.ActualWidth $ui.Root.ActualHeight; $script:drawn = @{}; if ($script:state) { Apply-State $script:state }
    }
    catch { Write-ViewerError $_ }
})
$script:sized = $false
$window.Add_SizeChanged({
    try {
        # The first size lays out at once (the screen is never shown unsized); later ones wait for the screen to settle.
        if (-not $script:sized) { $script:sized = $true; Set-StageSize $ui.Root.ActualWidth $ui.Root.ActualHeight; $script:drawn = @{}; if ($script:state) { Apply-State $script:state }; return }
        $script:resizeTimer.Stop(); $script:resizeTimer.Start()
    }
    catch { Write-ViewerError $_ }
})

# Slow cloud drift with a GPU (each layer drawn once into a cached bitmap, moved at 30 frames a
# second). In software the clouds hold still: drifting them cost 10% of a core (see above).
foreach ($pair in @(@($ui.Clouds1, 90), @($ui.Clouds2, 140))) {
    if ($script:software) { continue }
    $pair[0].CacheMode = New-Object Windows.Media.BitmapCache
    $tt = New-Object Windows.Media.TranslateTransform
    $pair[0].RenderTransform = $tt
    $an = New-Object Windows.Media.Animation.DoubleAnimation -70, 70, ([TimeSpan]::FromSeconds($pair[1]))
    $an.AutoReverse = $true; $an.RepeatBehavior = 'Forever'
    [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($an, 30)
    $tt.BeginAnimation([Windows.Media.TranslateTransform]::XProperty, $an)
}

function Save-ScreenShot([string] $Path, [int] $MaxWidth = 1280, [int] $Quality = 70) {
    <# The screen as the person at the device sees it, as a JPEG at most -MaxWidth wide (HANDOFF (58b), Nick: "it needs to be beautifully
       stored in servicenow"): Windows' own copy of the screen (GDI), so anything over this window shows too (a Windows error box at first
       boot); this window's own drawing when that copy is not possible. Returns 'screen' or 'window'. #>
    $tmp = "$Path.part"
    $how = 'screen'
    try {
        Add-Type -AssemblyName System.Drawing -ErrorAction Stop
        $src = [Windows.PresentationSource]::FromVisual($window)
        $sx = 1.0; $sy = 1.0
        if ($src -and $src.CompositionTarget) { $sx = $src.CompositionTarget.TransformToDevice.M11; $sy = $src.CompositionTarget.TransformToDevice.M22 }
        $w = [int][math]::Round([Windows.SystemParameters]::PrimaryScreenWidth * $sx); $h = [int][math]::Round([Windows.SystemParameters]::PrimaryScreenHeight * $sy)
        if ($w -lt 64 -or $h -lt 64) { throw 'no screen size' }
        $full = New-Object Drawing.Bitmap $w, $h
        try {
            $g = [Drawing.Graphics]::FromImage($full); try { $g.CopyFromScreen(0, 0, 0, 0, $full.Size) } finally { $g.Dispose() }
            $scale = [math]::Min(1.0, $MaxWidth / [double]$w)
            $ow = [int][math]::Max(1, [math]::Round($w * $scale)); $oh = [int][math]::Max(1, [math]::Round($h * $scale))
            $out = New-Object Drawing.Bitmap $ow, $oh
            try {
                $g2 = [Drawing.Graphics]::FromImage($out)
                try { $g2.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; $g2.DrawImage($full, 0, 0, $ow, $oh) } finally { $g2.Dispose() }
                $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
                $ep = New-Object Drawing.Imaging.EncoderParameters 1
                $ep.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality, [long]$Quality)
                $out.Save($tmp, $codec, $ep)
            }
            finally { $out.Dispose() }
        }
        finally { $full.Dispose() }
    }
    catch {
        # This window's own drawing (WPF): what Nimbus shows, without anything over it.
        $how = 'window'
        $rw = [math]::Max(64, [int]$ui.Root.ActualWidth); $rh = [math]::Max(64, [int]$ui.Root.ActualHeight)
        $scale = [math]::Min(1.0, $MaxWidth / [double]$rw)
        $rtb = New-Object Windows.Media.Imaging.RenderTargetBitmap $rw, $rh, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
        $rtb.Render($ui.Root)
        $img = if ($scale -lt 1.0) { New-Object Windows.Media.Imaging.TransformedBitmap $rtb, (New-Object Windows.Media.ScaleTransform $scale, $scale) } else { $rtb }
        $enc = New-Object Windows.Media.Imaging.JpegBitmapEncoder; $enc.QualityLevel = $Quality
        $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($img))
        $fs = [IO.File]::Create($tmp); try { $enc.Save($fs) } finally { $fs.Dispose() }
    }
    Move-Item -LiteralPath $tmp -Destination $Path -Force
    return $how
}

function Invoke-ShotRequest {
    # The engine asks for a screenshot with "<state file>.shot" ({ id, reason }); the picture goes to "<state file>.shot-<id>.jpg" and the
    # request is removed. One at a time; a request that cannot be read is dropped.
    $req = "$StateFile.shot"
    if (-not [IO.File]::Exists($req)) { return }
    # A state applied in the last 0.9 s may not be drawn yet: the picture waits for the next tick (the engine asks right after it sets
    # the attention screen).
    if (((Get-Date) - $script:appliedAt).TotalMilliseconds -lt 900) { return }
    $r = $null
    try { $r = ([IO.File]::ReadAllText($req)).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { }
    Remove-Item -LiteralPath $req -Force -ErrorAction SilentlyContinue
    $id = [string]$r.id
    if ($id -notmatch '^[A-Za-z0-9-]{1,40}$') { return }
    try { $how = Save-ScreenShot "$StateFile.shot-$id.jpg"; Write-ViewerNote "Screenshot $id ($($r.reason), $how)" }
    catch { Write-ViewerError $_ }
}

$script:lastWrite = [datetime]::MinValue
$script:appliedAt = [datetime]::MinValue
$script:demoStates = $null; $script:demoIndex = 0; $script:demoTick = 0
if ($Demo) { $script:demoStates = @((Get-SampleStates).Values) }
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(500)
$timer.Add_Tick({
    try {
        if ($script:demoStates) {
            if ($script:demoTick % 12 -eq 0) {
                $st = $script:demoStates[$script:demoIndex % $script:demoStates.Count]
                if ($st.countdownEnds) { $st.countdownEnds = (Get-Date).ToUniversalTime().AddSeconds([int]$st.countdownSeconds).ToString('o') }
                if ($st.creep) { $st.creep.key = [guid]::NewGuid().ToString('n') }
                Apply-State $st; $script:demoIndex++
            }
            $script:demoTick++
        }
        else {
            # No throw while a writer swaps the file in (it is briefly missing); next tick reads it.
            $t = [IO.File]::GetLastWriteTimeUtc($StateFile)   # 1601 when missing
            if ($t.Year -gt 1601 -and $t -ne $script:lastWrite) { $s = Read-State; if ($s) { $script:lastWrite = $t; Apply-State $s; $script:appliedAt = Get-Date } }
        }
        Update-Progress
        Update-PctFromRing
        Update-Clock
        # A screenshot the engine asked for (HANDOFF (58b)): taken here, where the screen is.
        if (-not $script:demoStates) { Invoke-ShotRequest }
        if ($script:state -and $script:state.state -eq 'closed') { $script:allowClose = $true; $window.Close() }
        # Background loops: started once their runspace is open (after the first frames: WPF starts slowly in WinPE).
        $script:ticks++
        if ($script:ticks -eq 8) { [void](Start-SplashWork 'power' $script:powerLoop $script:powerSync) }
        Step-SplashWork
        if ($script:powerSync.n -ne $script:powerSeen) { $script:powerSeen = $script:powerSync.n; if ($script:state) { Update-Chips $script:state } }
        # The window still covers the whole screen (a screen that changed without a size change of the window).
        if ($script:ticks % 4 -eq 0 -and (Set-WindowToScreen)) { $script:resizeTimer.Stop(); $script:resizeTimer.Start() }
    }
    catch { Write-ViewerError $_ }
})
$script:ticks = 0
# The rail is drawn for its width: drawn again when its width changes (the screen, or the UI scaled to fit).
$ui.Rail.Add_SizeChanged({ param($sender, $e) try { if ([math]::Abs($e.NewSize.Width - $e.PreviousSize.Width) -gt 1 -and $script:state) { $script:drawn['rail'] = $null; Draw-Rail } } catch { Write-ViewerError $_ } })
$window.Add_Loaded({
    Set-StageSize $ui.Root.ActualWidth $ui.Root.ActualHeight
    # The launcher starts the splash before the bootstrap has written anything: show a starting screen.
    if (-not $Demo -and -not (Test-Path $StateFile)) {
        Apply-State ([pscustomobject]@{ state = 'progress'; subtitle = 'Starting'; title = 'Starting Nimbus'; detail = 'Getting the network ready'
            notice = 'Leave this device on and plugged in.'; percent = 0; eta = ''; phase = 0
            device = @{ name = 'Not named yet'; serial = ''; model = ''; windows = ''; sequence = ''; job = '' }
            gateTitle = 'Ready check'; gate = @(); gateNote = ''; network = $null; power = $null; version = 'Nimbus'; log = @(); restarts = @() })
    }
    elseif (-not $Demo) {
        # The state is already there (first boot, or a restart of the viewer): the first frame shows
        # it, not an empty frame until the first timer tick (seen at first boot in NIMTEST-01).
        try {
            $s = Read-State
            if ($s) { $script:lastWrite = [IO.File]::GetLastWriteTimeUtc($StateFile); Apply-State $s }
        }
        catch { Write-ViewerError $_ }
    }
    $timer.Start()
})
# Once drawn, the splash yields the CPU to the imaging work (it only animates): at normal
# priority it slowed the Windows apply in a one-CPU VM, and first sign-in competes with it too.
# Where a person types (Set-ViewerPriority: the connect and dashboard screens, the cancel card) it runs at normal priority.
$window.Add_ContentRendered({ try { $script:priority = $null; Set-ViewerPriority } catch { } })
if ($Replace) {
    # Both windows are topmost and this one opened last, so it already covers the old one: the
    # screen never goes blank. The note goes up with the job's logs.
    $window.Add_ContentRendered({
        try {
            $old = @(Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object {
                $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.IndexOf($Replace, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
            foreach ($p in $old) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
            # The keyboard comes with the screen: a bootstrap update takes over before the tech types (menu, tech code).
            [void]$window.Activate(); [void]$window.Focus()
            Add-Content -Path "$StateFile.viewer.log" -Value ('{0} Took over from {1} (stopped {2} older viewer(s))' -f (Get-Date).ToString('HH:mm:ss'), $Replace, $old.Count)
        }
        catch { Write-ViewerError $_ }
    })
}
$script:allowClose = $false
$window.Add_PreviewKeyDown({
    param($s, $e)
    try { if (Invoke-MenuKey ([string]$e.Key) ([bool]($e.KeyboardDevice.Modifiers -band 'Shift'))) { $e.Handled = $true; return } } catch { Write-ViewerError $_ }
    # A job running in the boot image: Esc asks whether to cancel it (Show-CancelView).
    try { if (Invoke-CancelKey ([string]$e.Key)) { $e.Handled = $true; return } } catch { Write-ViewerError $_ }
    if ($e.Key -ne 'Escape') { return }
    # The splash has keyboard focus, so it relays Esc in the Assigned countdown to the bootstrap.
    if ($script:state -and $script:state.state -eq 'assigned' -and -not $Demo) { try { Set-Content -Path "$StateFile.cancel" -Value 'esc' } catch { }; return }
    if ($Demo -or $Windowed) { $script:allowClose = $true; $window.Close() }
})
$window.Add_PreviewTextInput({ param($s, $e) try { Invoke-MenuText ([string]$e.Text) } catch { Write-ViewerError $_ } })
# The wheel scrolls the menu's list wherever the pointer is on the screen (laptop (36a)), a notch at a time (about a card).
$window.Add_PreviewMouseWheel({ param($s, $e) try { if ($ui.MenuBox.Visibility -eq 'Visible' -and (Move-MenuListScroll (-[double]$e.Delta))) { $e.Handled = $true } } catch { Write-ViewerError $_ } })
$ui.MenuBox.Add_MouseLeftButtonUp({ param($s, $e) try { Invoke-MenuClick $e.OriginalSource } catch { Write-ViewerError $_ } })
# On a device the splash cannot be closed (Alt+F4): in the first boot session it is the shell.
$window.Add_Closing({ param($s, $e) if (-not ($Demo -or $Windowed -or $RecordTo -or $script:allowClose)) { $e.Cancel = $true } })
# Any error the screen did not catch is noted and survived, never the end of the screen (laptop, 2026-10-15: blank blue screen).
$window.Dispatcher.add_UnhandledException({
    param($s, $e)
    try { Add-Content -Path "$StateFile.viewer.log" -Value ('{0} Survived: {1}' -f (Get-Date).ToString('HH:mm:ss'), $e.Exception.Message) } catch { }
    $e.Handled = $true
})
[void]$window.ShowDialog()
try { Add-Content -Path "$StateFile.viewer.log" -Value ('{0} Viewer ended' -f (Get-Date).ToString('HH:mm:ss')) } catch { }
#endregion
