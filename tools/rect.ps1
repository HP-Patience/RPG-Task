param([string]$ProcName = "TickTick")
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class DidaRect {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  public struct RECT { public int Left,Top,Right,Bottom; }
  public struct POINT { public int X,Y; }
}
"@
[DidaRect]::SetProcessDPIAware() | Out-Null
$p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 1 }
$r = New-Object DidaRect+RECT
[DidaRect]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
$pt = New-Object DidaRect+POINT
[DidaRect]::ClientToScreen($p.MainWindowHandle, [ref]$pt) | Out-Null
$s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
Write-Output ("win={0},{1} size={2}x{3}" -f $r.Left, $r.Top, ($r.Right - $r.Left), ($r.Bottom - $r.Top))
Write-Output ("clientOrigin={0},{1}" -f $pt.X, $pt.Y)
Write-Output ("screen={0}x{1}" -f $s.Width, $s.Height)
