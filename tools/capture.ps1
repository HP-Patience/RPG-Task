param(
  [string]$Out = "$env:TEMP\dida_ref\shot.png",
  [string]$ProcName = "TickTick",
  [switch]$Client
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

if (-not ("Win32Cap" -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win32Cap {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  public struct RECT { public int Left, Top, Right, Bottom; }
  public struct POINT { public int X, Y; }
}
"@
}

[Win32Cap]::SetProcessDPIAware() | Out-Null

$proc = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { Write-Output "NO_WINDOW"; exit 1 }

$h = $proc.MainWindowHandle
if ([Win32Cap]::IsIconic($h)) { [Win32Cap]::ShowWindow($h, 9) | Out-Null; Start-Sleep -Milliseconds 400 }

$fg = [Win32Cap]::GetForegroundWindow()
$fgThread = [Win32Cap]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
$myThread = [Win32Cap]::GetCurrentThreadId()
[Win32Cap]::AttachThreadInput($myThread, $fgThread, $true) | Out-Null
[Win32Cap]::SetForegroundWindow($h) | Out-Null
[Win32Cap]::AttachThreadInput($myThread, $fgThread, $false) | Out-Null
Start-Sleep -Milliseconds 300

$rect = New-Object Win32Cap+RECT
if ($Client) {
  $cr = New-Object Win32Cap+RECT
  [Win32Cap]::GetClientRect($h, [ref]$cr) | Out-Null
  $pt = New-Object Win32Cap+POINT
  $pt.X = 0; $pt.Y = 0
  [Win32Cap]::ClientToScreen($h, [ref]$pt) | Out-Null
  $rect.Left = $pt.X; $rect.Top = $pt.Y
  $rect.Right = $pt.X + $cr.Right; $rect.Bottom = $pt.Y + $cr.Bottom
} else {
  [Win32Cap]::GetWindowRect($h, [ref]$rect) | Out-Null
}

$w = $rect.Right - $rect.Left
$hh = $rect.Bottom - $rect.Top
if ($w -le 0 -or $hh -le 0) { Write-Output "BAD_RECT"; exit 1 }

$dir = Split-Path -Parent $Out
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }

$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bmp.Size)
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

Write-Output "OK $Out ${w}x${hh} at=$($rect.Left),$($rect.Top)"
