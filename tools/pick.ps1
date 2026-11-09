param(
  [string]$Src,
  [string]$Points = "4,300;30,300;60,300;300,300;700,300;1200,300;1300,300;1500,300;1700,300;1920,300"
)
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile($Src)
foreach ($p in $Points.Split(';')) {
  $xy = $p.Split(',')
  $x = [int]$xy[0]; $y = [int]$xy[1]
  $c = $img.GetPixel($x, $y)
  Write-Output ("{0},{1} = #{2:x2}{3:x2}{4:x2}" -f $x, $y, $c.R, $c.G, $c.B)
}
$img.Dispose()
