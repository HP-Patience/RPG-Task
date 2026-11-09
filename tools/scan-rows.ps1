param(
  [string]$Src = "C:\Users\abc\Desktop\dida_ref\m4.png",
  [int]$X0 = 900,
  [int]$X1 = 1400,
  [int]$Y0 = 0,
  [int]$Y1 = 120,
  [int]$MaxLum = 200
)

Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
for ($y = $Y0; $y -lt $Y1; $y++) {
  $ink = 0
  $first = -1; $last = -1
  for ($x = $X0; $x -lt $X1; $x++) {
    $c = $img.GetPixel($x, $y)
    if ($c.R -lt $MaxLum -and $c.G -lt $MaxLum -and $c.B -lt $MaxLum) {
      $ink++
      if ($first -lt 0) { $first = $x }
      $last = $x
    }
  }
  if ($ink -gt 0) { "y={0,4} ink={1,4} x {2}..{3}" -f $y, $ink, $first, $last }
}
$img.Dispose()
