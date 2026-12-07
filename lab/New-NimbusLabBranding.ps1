#Requires -Version 5.1
<#
.SYNOPSIS
    Makes the lab's lock screen and wallpaper (<LabDir>\branding), which the mock serves to the
    branding step. Plain lab images, easy to tell apart in screenshots; the real images come from
    the branding bundle that ServiceNow's task sequence points to.
.EXAMPLE
    powershell -File lab\New-NimbusLabBranding.ps1 -LabDir C:\Users\you\Documents\Nimbus\Build\lab
#>
param([Parameter(Mandatory)] [string] $LabDir)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $LabDir 'branding'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

function New-LabImage([string] $File, [string[]] $Colors, [string] $Label) {
    $w = 1920; $h = 1080
    $bmp = New-Object Drawing.Bitmap $w, $h
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
    $rect = New-Object Drawing.Rectangle 0, 0, $w, $h
    $brush = New-Object Drawing.Drawing2D.LinearGradientBrush $rect, ([Drawing.ColorTranslator]::FromHtml($Colors[0])), ([Drawing.ColorTranslator]::FromHtml($Colors[2])), 90
    $blend = New-Object Drawing.Drawing2D.ColorBlend 3
    $blend.Colors = @([Drawing.ColorTranslator]::FromHtml($Colors[0]), [Drawing.ColorTranslator]::FromHtml($Colors[1]), [Drawing.ColorTranslator]::FromHtml($Colors[2]))
    $blend.Positions = @(0.0, 0.6, 1.0)
    $brush.InterpolationColors = $blend
    $g.FillRectangle($brush, $rect)
    # A soft glow low in the middle, like the splash's horizon.
    $path = New-Object Drawing.Drawing2D.GraphicsPath
    $path.AddEllipse(-200, 640, $w + 400, 900)
    $glow = New-Object Drawing.Drawing2D.PathGradientBrush $path
    $glow.CenterColor = [Drawing.Color]::FromArgb(70, 255, 196, 140)
    $glow.SurroundColors = @([Drawing.Color]::FromArgb(0, 255, 196, 140))
    $g.FillPath($glow, $path)
    $font = New-Object Drawing.Font 'Segoe UI Light', 54
    $small = New-Object Drawing.Font 'Segoe UI', 20
    $white = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(235, 238, 244, 255))
    $faint = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(150, 222, 233, 255))
    # Centred (Windows crops the image to the screen's shape, so a 4:3 screen loses the sides) and
    # low, below the sign-in fields and "Sign-in options".
    $center = New-Object Drawing.StringFormat
    $center.Alignment = 'Center'
    $g.DrawString('N I M B U S   L A B', $font, $white, (New-Object Drawing.RectangleF 0, 905, $w, 100), $center)
    $g.DrawString($Label, $small, $faint, (New-Object Drawing.RectangleF 0, 1000, $w, 50), $center)
    $g.Dispose()
    $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
    $params = New-Object Drawing.Imaging.EncoderParameters 1
    $params.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]90)
    $bmp.Save($File, $codec, $params)
    $bmp.Dispose()
}
New-LabImage (Join-Path $dir 'lockscreen.jpg') @('#02050E', '#0E2352', '#2A4A8C') 'Lab lock screen, set by the branding step'
New-LabImage (Join-Path $dir 'wallpaper.jpg') @('#061230', '#1A3470', '#6A7FB8') 'Lab wallpaper, set by the branding step'
Get-ChildItem $dir | Select-Object Name, Length
