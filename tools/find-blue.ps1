param(
  [string]$Src,
  [int]$X0 = 1180, [int]$X1 = 1580,
  [int]$Y0 = 40, [int]$Y1 = 95
)
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
$best = $null
for ($y = $Y0; $y -lt $Y1; $y++) {
  $cnt = 0
  $first = -1; $last = -1
  $sample = $null
  for ($x = $X0; $x -lt $X1; $x++) {
    $c = $img.GetPixel($x, $y)
    # 蓝色：B 明显大于 R
    if (($c.B - $c.R) -gt 40) {
      $cnt++
      if ($first -lt 0) { $first = $x; $sample = $c }
      $last = $x
    }
  }
  if ($cnt -gt 5) {
    Write-Output ("y={0} count={1} x {2}..{3} color=#{4:x2}{5:x2}{6:x2}" -f $y, $cnt, $first, $last, $sample.R, $sample.G, $sample.B)
  }
}
$img.Dispose()
