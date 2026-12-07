#Requires -Version 5.1
<#
.SYNOPSIS
    Tiles recorded splash frames (Invoke-SplashFlow.ps1) into one numbered contact sheet, to look
    at a transition frame by frame. Lab only.
.EXAMPLE
    powershell -File lab\tools\New-FrameSheet.ps1 -FrameDir ...\splash-flow -First 60 -Last 90 -Columns 6 -Out sheet.png
#>
param(
    [Parameter(Mandatory)] [string] $FrameDir,
    [Parameter(Mandatory)] [string] $Out,
    [int] $First = 1,
    [int] $Last = 99999,
    [int] $Every = 1,
    [int] $Columns = 6,
    [int] $TileWidth = 360,
    # Crop to a region of the frame as fractions "x,y,w,h", e.g. "0.3,0.18,0.4,0.55" for the ring.
    [string] $Crop = '0,0,1,1'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$box = @($Crop -split ',' | ForEach-Object { [double]::Parse($_, [Globalization.CultureInfo]::InvariantCulture) })
$files = @(Get-ChildItem $FrameDir -Filter 'frame-*.png' | Sort-Object Name | Where-Object {
    $n = [int]($_.BaseName -replace '\D', ''); $n -ge $First -and $n -le $Last -and (($n - $First) % $Every -eq 0) })
if (-not $files.Count) { throw 'No frames in that range' }
$probe = [Drawing.Image]::FromFile($files[0].FullName)
$src = New-Object Drawing.Rectangle ([int]($box[0] * $probe.Width)), ([int]($box[1] * $probe.Height)), ([int]($box[2] * $probe.Width)), ([int]($box[3] * $probe.Height))
$probe.Dispose()
$tileH = [int]($TileWidth * $src.Height / $src.Width)
$rows = [math]::Ceiling($files.Count / $Columns)
$sheet = New-Object Drawing.Bitmap ($Columns * $TileWidth), ($rows * $tileH)
$g = [Drawing.Graphics]::FromImage($sheet)
$g.InterpolationMode = 'HighQualityBicubic'
$font = New-Object Drawing.Font 'Consolas', 11
for ($i = 0; $i -lt $files.Count; $i++) {
    $img = [Drawing.Image]::FromFile($files[$i].FullName)
    $dest = New-Object Drawing.Rectangle (($i % $Columns) * $TileWidth), ([math]::Floor($i / $Columns) * $tileH), $TileWidth, $tileH
    $g.DrawImage($img, $dest, $src, [Drawing.GraphicsUnit]::Pixel)
    $g.FillRectangle([Drawing.Brushes]::Black, $dest.X, $dest.Y, 44, 18)
    $g.DrawString(($files[$i].BaseName -replace 'frame-0*', ''), $font, [Drawing.Brushes]::Yellow, $dest.X + 2, $dest.Y + 1)
    $img.Dispose()
}
$g.Dispose()
$sheet.Save($Out, [Drawing.Imaging.ImageFormat]::Png)
$sheet.Dispose()
"$($files.Count) frames -> $Out"
