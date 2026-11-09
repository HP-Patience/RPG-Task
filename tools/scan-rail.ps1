param(
  [string]$Src = "C:\Users\abc\Desktop\dida_ref\01-home.png",
  [int]$X0 = 8,
  [int]$X1 = 48,
  [int]$Tol = 10
)

Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
$bands = New-Object System.Collections.Generic.List[object]
$cur = $null
for ($y = 0; $y -lt $img.Height; $y++) {
  $ink = 0
  for ($x = $X0; $x -lt $X1; $x++) {
    $c = $img.GetPixel($x, $y)
    if ([math]::Abs($c.R - 249) -gt $Tol -or [math]::Abs($c.G - 249) -gt $Tol -or [math]::Abs($c.B - 249) -gt $Tol) { $ink++ }
  }
  if ($ink -gt 2) {
    if ($cur -eq $null) { $cur = [pscustomobject]@{ y0 = $y; y1 = $y } } else { $cur.y1 = $y }
  } elseif ($cur -ne $null) {
    if ($cur.y1 - $cur.y0 -ge 3) { $bands.Add($cur) }
    $cur = $null
  }
}
if ($cur -ne $null -and $cur.y1 - $cur.y0 -ge 3) { $bands.Add($cur) }
$img.Dispose()
$bands | ForEach-Object { "{0}-{1}  center={2}" -f $_.y0, $_.y1, [int](($_.y0 + $_.y1) / 2) }
