param(
  [string]$Src = "C:\Users\abc\Desktop\dida_ref\m4.png",
  [int]$X0 = 900,
  [int]$X1 = 1400,
  [int]$Y0 = 0,
  [int]$Y1 = 80,
  [int]$Tol = 12
)

Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
$cols = New-Object System.Collections.Generic.List[object]
$cur = $null
for ($x = $X0; $x -lt $X1; $x++) {
  $ink = 0
  for ($y = $Y0; $y -lt $Y1; $y++) {
    $c = $img.GetPixel($x, $y)
    if ($c.R -lt 255 - $Tol -or $c.G -lt 255 - $Tol -or $c.B -lt 255 - $Tol) { $ink++ }
  }
  if ($ink -gt 1) {
    if ($cur -eq $null) { $cur = [pscustomobject]@{ x0 = $x; x1 = $x } } else { $cur.x1 = $x }
  } elseif ($cur -ne $null) {
    $cols.Add($cur); $cur = $null
  }
}
if ($cur -ne $null) { $cols.Add($cur) }
$img.Dispose()
$cols | ForEach-Object { "x {0}-{1}  w={2} center={3}" -f $_.x0, $_.x1, ($_.x1 - $_.x0 + 1), [int](($_.x0 + $_.x1) / 2) }
