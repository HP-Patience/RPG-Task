param(
  [string]$Src = "C:\Users\abc\Desktop\dida_ref\47-detail-full.png",
  [int]$X0 = 1600,
  [int]$X1 = 1936,
  [int]$Y0 = 995,
  [int]$Y1 = 1040,
  [int]$MaxLum = 170
)

Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
$bands = New-Object System.Collections.Generic.List[object]
$cur = $null
for ($x = $X0; $x -lt $X1; $x++) {
  $ink = 0
  for ($y = $Y0; $y -lt $Y1; $y++) {
    $c = $img.GetPixel($x, $y)
    if ($c.R -lt $MaxLum -and $c.G -lt $MaxLum -and $c.B -lt $MaxLum) { $ink++ }
  }
  if ($ink -gt 0) {
    if ($cur -eq $null) { $cur = [pscustomobject]@{ x0 = $x; x1 = $x } } else { $cur.x1 = $x }
  } elseif ($cur -ne $null) {
    if ($cur.x1 - $cur.x0 -ge 2) { $bands.Add($cur) }
    $cur = $null
  }
}
if ($cur -ne $null) { $bands.Add($cur) }
$img.Dispose()
$bands | ForEach-Object { "x {0}-{1} w={2} center={3}" -f $_.x0, $_.x1, ($_.x1 - $_.x0 + 1), [int](($_.x0 + $_.x1) / 2) }
