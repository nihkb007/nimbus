#Requires -Version 5.1
<#
    Renders the default Nimbus lock screen and wallpaper (engine\nimbus-lockscreen.jpg, engine\nimbus-wallpaper.jpg): what a
    device shows until the task sequence sets its own images (Nick, 2026-10-12: "It should use default nimbus until we set them on
    both"). The splash's night sky and cloud mark, no company name. Lock screen: the mark bottom left (Windows puts the clock at the
    top and the sign-in fields in the middle). Wallpaper: the mark in the lower middle, clear of desktop icons and the taskbar.
    powershell -STA -File lab\tools\New-NimbusDefaultBranding.ps1
#>
param([string] $OutDir = (Join-Path (Split-Path (Split-Path $PSScriptRoot)) 'engine'), [int] $Width = 3840, [int] $Height = 2160, [int] $Quality = 88)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, PresentationFramework, WindowsBase
function C([string] $hex) { [Windows.Media.ColorConverter]::ConvertFromString($hex) }

function New-Sky([int] $Seed) {
    $g = New-Object Windows.Controls.Canvas -Property @{ Width = $Width; Height = $Height }
    $bg = New-Object Windows.Media.LinearGradientBrush -Property @{ StartPoint = '0,0'; EndPoint = '0,1' }
    $bg.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#0B1D46'), 0))
    $bg.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#071433'), 0.55))
    $bg.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#02040B'), 1))
    $g.Background = $bg
    # Soft light from the lower right and a cooler one upper left, as on the splash.
    foreach ($glow in @(@(0.78, 0.72, 0.62, '#3A6FD8', 0.55), @(0.18, 0.12, 0.45, '#5B4FC7', 0.28), @(0.5, 1.05, 0.7, '#2C5BC0', 0.35))) {
        $r = New-Object Windows.Media.RadialGradientBrush
        $r.GradientStops.Add((New-Object Windows.Media.GradientStop (C $glow[3]), 0))
        $r.GradientStops.Add((New-Object Windows.Media.GradientStop ([Windows.Media.Color]::FromArgb(0, 0, 0, 0)), 1))
        $e = New-Object Windows.Shapes.Ellipse -Property @{ Width = $Width * $glow[2] * 1.6; Height = $Height * $glow[2] * 1.6; Fill = $r; Opacity = $glow[4] }
        [Windows.Controls.Canvas]::SetLeft($e, $Width * $glow[0] - $e.Width / 2); [Windows.Controls.Canvas]::SetTop($e, $Height * $glow[1] - $e.Height / 2)
        [void]$g.Children.Add($e)
    }
    # Low clouds: wide soft ellipses along the bottom.
    $rnd = New-Object Random $Seed
    for ($i = 0; $i -lt 9; $i++) {
        $w = $Width * (0.25 + $rnd.NextDouble() * 0.35); $h = $w * (0.18 + $rnd.NextDouble() * 0.1)
        $cr = New-Object Windows.Media.RadialGradientBrush
        $cr.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#9FC4FF'), 0))
        $cr.GradientStops.Add((New-Object Windows.Media.GradientStop ([Windows.Media.Color]::FromArgb(0, 159, 196, 255)), 1))
        $e = New-Object Windows.Shapes.Ellipse -Property @{ Width = $w; Height = $h; Fill = $cr; Opacity = 0.10 + $rnd.NextDouble() * 0.12 }
        [Windows.Controls.Canvas]::SetLeft($e, $rnd.NextDouble() * $Width - $w / 3); [Windows.Controls.Canvas]::SetTop($e, $Height * (0.62 + $rnd.NextDouble() * 0.3))
        [void]$g.Children.Add($e)
    }
    # Stars, fewer and fainter towards the bottom.
    for ($i = 0; $i -lt 420; $i++) {
        $y = [math]::Pow($rnd.NextDouble(), 1.6) * $Height * 0.85
        $s = 1.2 + $rnd.NextDouble() * 2.8
        $d = New-Object Windows.Shapes.Ellipse -Property @{ Width = $s; Height = $s; Fill = [Windows.Media.Brushes]::White; Opacity = (0.15 + $rnd.NextDouble() * 0.6) * (1 - $y / $Height) }
        [Windows.Controls.Canvas]::SetLeft($d, $rnd.NextDouble() * $Width); [Windows.Controls.Canvas]::SetTop($d, $y)
        [void]$g.Children.Add($d)
    }
    return $g
}

function Add-Mark($Canvas, [double] $X, [double] $Y, [double] $Scale) {
    # The splash's cloud outline and the spaced NIMBUS wordmark.
    $sp = New-Object Windows.Controls.StackPanel -Property @{ Orientation = 'Horizontal' }
    $stroke = New-Object Windows.Media.LinearGradientBrush -Property @{ StartPoint = '0,0'; EndPoint = '1,1' }
    $stroke.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#86CBFF'), 0))
    $stroke.GradientStops.Add((New-Object Windows.Media.GradientStop (C '#B7A8FF'), 1))
    $path = New-Object Windows.Shapes.Path -Property @{ Data = [Windows.Media.Geometry]::Parse('M14,34 h21 a8,8 0 0 0 0.9,-15.95 A11,11 0 0 0 14.6,20.5 A7,7 0 0 0 14,34 Z'); Stroke = $stroke; StrokeThickness = 1.8; StrokeLineJoin = 'Round'; Width = 48; Height = 48 }
    $vb = New-Object Windows.Controls.Viewbox -Property @{ Width = 64 * $Scale; Height = 64 * $Scale; Child = $path; VerticalAlignment = 'Center' }
    [void]$sp.Children.Add($vb)
    $t = New-Object Windows.Controls.TextBlock -Property @{ Text = 'N I M B U S'; FontSize = 44 * $Scale; FontWeight = 'Light'; Foreground = (New-Object Windows.Media.SolidColorBrush (C '#E8F1FF')); VerticalAlignment = 'Center'; Margin = "$(22 * $Scale),0,0,0" }
    $t.FontFamily = New-Object Windows.Media.FontFamily 'Segoe UI Variable Display, Segoe UI, Arial'
    [void]$sp.Children.Add($t)
    $sp.Opacity = 0.92
    $sp.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
    $left = if ($X -lt 0) { ($Width - $sp.DesiredSize.Width) / 2 } else { $X }
    [Windows.Controls.Canvas]::SetLeft($sp, $left); [Windows.Controls.Canvas]::SetTop($sp, $Y - $sp.DesiredSize.Height / 2)
    [void]$Canvas.Children.Add($sp)
}

function Save-Jpeg($Visual, [string] $Path) {
    $Visual.Measure((New-Object Windows.Size $Width, $Height)); $Visual.Arrange((New-Object Windows.Rect 0, 0, $Width, $Height)); $Visual.UpdateLayout()
    $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap $Width, $Height, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
    $bmp.Render($Visual)
    $enc = New-Object Windows.Media.Imaging.JpegBitmapEncoder -Property @{ QualityLevel = $Quality }
    $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
    $fs = [IO.File]::Create($Path); try { $enc.Save($fs) } finally { $fs.Dispose() }
    '{0}: {1:N0} KB, SHA-256 {2}' -f (Split-Path $Path -Leaf), ((Get-Item $Path).Length / 1KB), (Get-FileHash $Path).Hash.ToLowerInvariant()
}

$s = $Height / 1080
$lock = New-Sky 7
Add-Mark $lock (96 * $s) ($Height - 150 * $s) $s
Save-Jpeg $lock (Join-Path $OutDir 'nimbus-lockscreen.jpg')
$wall = New-Sky 11
Add-Mark $wall -1 ($Height * 0.70) ($s * 1.1)
Save-Jpeg $wall (Join-Path $OutDir 'nimbus-wallpaper.jpg')
