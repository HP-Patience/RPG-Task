param(
  [string]$Path = "C:\Users\abc\Desktop\dida_ref\grid.png",
  [string]$ProcName = "TickTick",
  [int]$Step = 50,
  [int]$Major = 100
)

Add-Type -AssemblyName System.Drawing

if (-not ("DidaGrid" -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class DidaGrid {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
}

[DidaGrid]::SetProcessDPIAware() | Out-Null

$p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 1 }
$h = $p.MainWindowHandle
if ([DidaGrid]::IsIconic($h)) { [DidaGrid]::ShowWindow($h, 9) | Out-Null; Start-Sleep -Milliseconds 400 }
[DidaGrid]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 200

$r = New-Object DidaGrid+RECT
[DidaGrid]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top

$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)

$penMinor = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(55, 255, 0, 255)), 1
$penMajor = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(150, 255, 0, 255)), 1
$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(235, 190, 0, 190))
$font = New-Object System.Drawing.Font "Consolas", 10, ([System.Drawing.FontStyle]::Bold)

for ($x = 0; $x -lt $w; $x += $Step) {
  if ($x % $Major -eq 0) { $g.DrawLine($penMajor, $x, 0, $x, $hh); $g.DrawString([string]$x, $font, $brush, ($x + 2), 2) }
  else { $g.DrawLine($penMinor, $x, 0, $x, $hh) }
}
for ($y = 0; $y -lt $hh; $y += $Step) {
  if ($y % $Major -eq 0) { $g.DrawLine($penMajor, 0, $y, $w, $y); $g.DrawString([string]$y, $font, $brush, 2, ($y + 1)) }
  else { $g.DrawLine($penMinor, 0, $y, $w, $y) }
}

$dir = Split-Path -Parent $Path
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output ("OK grid {0} {1}x{2}" -f $Path, $w, $hh)
