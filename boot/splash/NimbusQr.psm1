#Requires -Version 5.1
<#
    QR code encoder for the Nimbus splash (claim and Needs attention codes). Pure PowerShell,
    because WinPE has no compiler and no QR library. Byte mode, error correction level M,
    versions 1 to 10 (up to 213 bytes), which covers ServiceNow URLs with a code.
    Follows ISO/IEC 18004; checked module for module against the npm "qrcode" package
    (lab/tests/Test-NimbusSplash.ps1).
#>
$ErrorActionPreference = 'Stop'

# Level M per version: EC codewords per block, then (blocks, data codewords per block) groups.
$script:Blocks = @{
    1 = @(10, @(1, 16)); 2 = @(16, @(1, 28)); 3 = @(26, @(1, 44)); 4 = @(18, @(2, 32)); 5 = @(24, @(2, 43))
    6 = @(16, @(4, 27)); 7 = @(18, @(4, 31)); 8 = @(22, @(2, 38), @(2, 39)); 9 = @(22, @(3, 36), @(2, 37))
    10 = @(26, @(4, 43), @(1, 44))
}
$script:Align = @{ 1 = @(); 2 = @(6, 18); 3 = @(6, 22); 4 = @(6, 26); 5 = @(6, 30); 6 = @(6, 34)
    7 = @(6, 22, 38); 8 = @(6, 24, 42); 9 = @(6, 26, 46); 10 = @(6, 28, 50) }

function Get-GfProduct([int] $x, [int] $y) {
    $z = 0
    for ($i = 7; $i -ge 0; $i--) {
        $z = (($z -shl 1) -bxor ((($z -shr 7) -band 1) * 0x11D)) -band 0xFF
        $z = $z -bxor (((($y -shr $i) -band 1)) * $x)
    }
    return $z
}

function Get-RsRemainder([int[]] $Data, [int] $Degree) {
    $div = New-Object int[] $Degree
    $div[$Degree - 1] = 1
    $root = 1
    for ($i = 0; $i -lt $Degree; $i++) {
        for ($j = 0; $j -lt $Degree; $j++) {
            $div[$j] = Get-GfProduct $div[$j] $root
            if ($j + 1 -lt $Degree) { $div[$j] = $div[$j] -bxor $div[$j + 1] }
        }
        $root = Get-GfProduct $root 2
    }
    $res = New-Object int[] $Degree
    foreach ($b in $Data) {
        $factor = $b -bxor $res[0]
        for ($k = 0; $k -lt $Degree - 1; $k++) { $res[$k] = $res[$k + 1] }
        $res[$Degree - 1] = 0
        for ($k = 0; $k -lt $Degree; $k++) { $res[$k] = $res[$k] -bxor (Get-GfProduct $div[$k] $factor) }
    }
    return $res
}

function Get-DataCapacity([int] $Version) {
    $spec = $script:Blocks[$Version]
    $n = 0
    for ($g = 1; $g -lt $spec.Count; $g++) { $n += $spec[$g][0] * $spec[$g][1] }
    return $n
}

function Get-Codewords([byte[]] $Bytes, [int] $Version) {
    $capacity = Get-DataCapacity $Version
    $bits = New-Object System.Collections.Generic.List[int]
    $add = { param($value, $len) for ($i = $len - 1; $i -ge 0; $i--) { $bits.Add(($value -shr $i) -band 1) } }
    & $add 4 4                                      # byte mode
    & $add $Bytes.Length $(if ($Version -le 9) { 8 } else { 16 })
    foreach ($b in $Bytes) { & $add $b 8 }
    $cap = $capacity * 8
    & $add 0 ([math]::Min(4, $cap - $bits.Count))  # terminator
    while ($bits.Count % 8) { $bits.Add(0) }
    $data = New-Object System.Collections.Generic.List[int]
    for ($i = 0; $i -lt $bits.Count; $i += 8) {
        $v = 0; for ($k = 0; $k -lt 8; $k++) { $v = ($v -shl 1) -bor $bits[$i + $k] }; $data.Add($v)
    }
    $pad = 0xEC
    while ($data.Count -lt $capacity) { $data.Add($pad); $pad = if ($pad -eq 0xEC) { 0x11 } else { 0xEC } }

    # Split into blocks, add EC to each, interleave data then EC.
    $spec = $script:Blocks[$Version]
    $ec = $spec[0]
    $dataBlocks = New-Object System.Collections.Generic.List[object]
    $ecBlocks = New-Object System.Collections.Generic.List[object]
    $pos = 0
    for ($g = 1; $g -lt $spec.Count; $g++) {
        for ($b = 0; $b -lt $spec[$g][0]; $b++) {
            $blk = [int[]]$data.GetRange($pos, $spec[$g][1]).ToArray()
            $pos += $spec[$g][1]
            $dataBlocks.Add($blk)
            $ecBlocks.Add((Get-RsRemainder $blk $ec))
        }
    }
    $out = New-Object System.Collections.Generic.List[int]
    $longest = ($dataBlocks | ForEach-Object { $_.Length } | Measure-Object -Maximum).Maximum
    for ($i = 0; $i -lt $longest; $i++) { foreach ($blk in $dataBlocks) { if ($i -lt $blk.Length) { $out.Add($blk[$i]) } } }
    for ($i = 0; $i -lt $ec; $i++) { foreach ($blk in $ecBlocks) { $out.Add($blk[$i]) } }
    return $out.ToArray()
}

function New-Grid([int] $Version) {
    $size = 17 + 4 * $Version
    $m = New-Object 'bool[,]' $size, $size
    $f = New-Object 'bool[,]' $size, $size
    $set = { param($x, $y, $dark) $m[$y, $x] = [bool]$dark; $f[$y, $x] = $true }
    for ($i = 0; $i -lt $size; $i++) { & $set 6 $i ($i % 2 -eq 0); & $set $i 6 ($i % 2 -eq 0) }
    foreach ($c in @(@(3, 3), @(($size - 4), 3), @(3, ($size - 4)))) {
        for ($dy = -4; $dy -le 4; $dy++) {
            for ($dx = -4; $dx -le 4; $dx++) {
                $x = $c[0] + $dx; $y = $c[1] + $dy
                if ($x -ge 0 -and $x -lt $size -and $y -ge 0 -and $y -lt $size) {
                    $d = [math]::Max([math]::Abs($dx), [math]::Abs($dy))
                    & $set $x $y ($d -ne 2 -and $d -ne 4)
                }
            }
        }
    }
    $al = $script:Align[$Version]
    for ($i = 0; $i -lt $al.Count; $i++) {
        for ($j = 0; $j -lt $al.Count; $j++) {
            if (($i -eq 0 -and $j -eq 0) -or ($i -eq 0 -and $j -eq $al.Count - 1) -or ($i -eq $al.Count - 1 -and $j -eq 0)) { continue }
            for ($dy = -2; $dy -le 2; $dy++) { for ($dx = -2; $dx -le 2; $dx++) {
                & $set ($al[$i] + $dx) ($al[$j] + $dy) ([math]::Max([math]::Abs($dx), [math]::Abs($dy)) -ne 1)
            } }
        }
    }
    Set-FormatBits $m $f $size 0                    # reserve the format areas
    if ($Version -ge 7) {
        $rem = $Version
        for ($i = 0; $i -lt 12; $i++) { $rem = ($rem -shl 1) -bxor ((($rem -shr 11) -band 1) * 0x1F25) }
        $vbits = ($Version -shl 12) -bor $rem
        for ($i = 0; $i -lt 18; $i++) {
            $bit = (($vbits -shr $i) -band 1) -eq 1
            $a = $size - 11 + ($i % 3); $b = [math]::Floor($i / 3)
            & $set $a $b $bit; & $set $b $a $bit
        }
    }
    return @{ M = $m; F = $f; Size = $size }
}

function Set-FormatBits($m, $f, [int] $size, [int] $mask) {
    $data = (0 -shl 3) -bor $mask                   # level M = 00
    $rem = $data
    for ($i = 0; $i -lt 10; $i++) { $rem = ($rem -shl 1) -bxor ((($rem -shr 9) -band 1) * 0x537) }
    $bits = (($data -shl 10) -bor $rem) -bxor 0x5412
    $set = { param($x, $y, $dark) $m[$y, $x] = [bool]$dark; $f[$y, $x] = $true }
    $bit = { param($i) (($bits -shr $i) -band 1) -eq 1 }
    for ($i = 0; $i -le 5; $i++) { & $set 8 $i (& $bit $i) }
    & $set 8 7 (& $bit 6); & $set 8 8 (& $bit 7); & $set 7 8 (& $bit 8)
    for ($i = 9; $i -lt 15; $i++) { & $set (14 - $i) 8 (& $bit $i) }
    for ($i = 0; $i -lt 8; $i++) { & $set ($size - 1 - $i) 8 (& $bit $i) }
    for ($i = 8; $i -lt 15; $i++) { & $set 8 ($size - 15 + $i) (& $bit $i) }
    & $set 8 ($size - 8) $true                      # dark module
}

function Test-Mask([int] $mask, [int] $x, [int] $y) {
    switch ($mask) {
        0 { return (($x + $y) % 2) -eq 0 }
        1 { return ($y % 2) -eq 0 }
        2 { return ($x % 3) -eq 0 }
        3 { return (($x + $y) % 3) -eq 0 }
        4 { return (([math]::Floor($x / 3) + [math]::Floor($y / 2)) % 2) -eq 0 }
        5 { return ((($x * $y) % 2) + (($x * $y) % 3)) -eq 0 }
        6 { return (((($x * $y) % 2) + (($x * $y) % 3)) % 2) -eq 0 }
        7 { return (((($x + $y) % 2) + (($x * $y) % 3)) % 2) -eq 0 }
    }
}

function Get-Penalty($m, [int] $size) {
    $p = 0
    foreach ($horizontal in $true, $false) {
        for ($a = 0; $a -lt $size; $a++) {
            $run = 1
            $line = New-Object bool[] $size
            for ($b = 0; $b -lt $size; $b++) { $line[$b] = if ($horizontal) { $m[$a, $b] } else { $m[$b, $a] } }
            for ($b = 1; $b -lt $size; $b++) {
                if ($line[$b] -eq $line[$b - 1]) { $run++ } else { if ($run -ge 5) { $p += 3 + $run - 5 }; $run = 1 }
            }
            if ($run -ge 5) { $p += 3 + $run - 5 }
            $s = -join ($line | ForEach-Object { if ($_) { '1' } else { '0' } })
            $p += 40 * ([regex]::Matches($s, '(?=10111010000|00001011101)')).Count
        }
    }
    $dark = 0
    for ($y = 0; $y -lt $size; $y++) {
        for ($x = 0; $x -lt $size; $x++) {
            if ($m[$y, $x]) { $dark++ }
            if ($x -lt $size - 1 -and $y -lt $size - 1) {
                $c = $m[$y, $x]
                if ($m[$y, ($x + 1)] -eq $c -and $m[($y + 1), $x] -eq $c -and $m[($y + 1), ($x + 1)] -eq $c) { $p += 3 }
            }
        }
    }
    $p += 10 * [math]::Floor([math]::Abs($dark * 20 - $size * $size * 10) / ($size * $size))
    return $p
}

function New-NimbusQrMatrix {
    <#
        Returns @{ Version; Size; Mask; Rows } where Rows are strings of '1' (dark) and '0'.
        -Version and -Mask pick fixed values (for tests); by default the smallest version that
        fits and the mask with the lowest penalty.
    #>
    param([Parameter(Mandatory)] [string] $Text, [int] $Version = 0, [int] $Mask = -1)
    $bytes = [Text.Encoding]::UTF8.GetBytes($Text)
    $fits = { param($v) (4 + $(if ($v -le 9) { 8 } else { 16 }) + 8 * $bytes.Length) -le 8 * (Get-DataCapacity $v) }
    if (-not $Version) {
        for ($v = 1; $v -le 10; $v++) { if (& $fits $v) { $Version = $v; break } }
        if (-not $Version) { throw "Text too long for a version 1 to 10 QR code ($($bytes.Length) bytes)" }
    }
    elseif ($Version -lt 1 -or $Version -gt 10 -or -not (& $fits $Version)) {
        # Never truncate: a cut-off URL would scan to the wrong place.
        throw "$($bytes.Length) bytes do not fit a version $Version QR code"
    }
    $codewords = Get-Codewords $bytes $Version
    $g = New-Grid $Version
    $m = $g.M; $f = $g.F; $size = $g.Size
    $i = 0
    $total = $codewords.Length * 8
    for ($right = $size - 1; $right -ge 1; $right -= 2) {
        if ($right -eq 6) { $right = 5 }
        for ($vert = 0; $vert -lt $size; $vert++) {
            for ($j = 0; $j -lt 2; $j++) {
                $x = $right - $j
                $upward = (($right + 1) -band 2) -eq 0
                $y = if ($upward) { $size - 1 - $vert } else { $vert }
                if (-not $f[$y, $x] -and $i -lt $total) {
                    $m[$y, $x] = ((($codewords[$i -shr 3]) -shr (7 - ($i -band 7))) -band 1) -eq 1
                    $i++
                }
            }
        }
    }
    $masks = if ($Mask -ge 0) { @($Mask) } else { 0..7 }
    $best = $null
    foreach ($k in $masks) {
        $c = $m.Clone()
        for ($y = 0; $y -lt $size; $y++) { for ($x = 0; $x -lt $size; $x++) {
            if (-not $f[$y, $x] -and (Test-Mask $k $x $y)) { $c[$y, $x] = -not $c[$y, $x] }
        } }
        Set-FormatBits $c $f $size $k
        $score = if ($masks.Count -gt 1) { Get-Penalty $c $size } else { 0 }
        if (-not $best -or $score -lt $best.Score) { $best = @{ Score = $score; M = $c; Mask = $k } }
    }
    $rows = for ($y = 0; $y -lt $size; $y++) { -join (0..($size - 1) | ForEach-Object { if ($best.M[$y, $_]) { '1' } else { '0' } }) }
    return [pscustomobject]@{ Version = $Version; Size = $size; Mask = $best.Mask; Rows = @($rows) }
}

Export-ModuleMember -Function New-NimbusQrMatrix
