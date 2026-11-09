param(
  [Parameter(Mandatory=$true)][ValidateSet('shot','click','rclick','move','dblclick','invoke','type','key','tree','crop')]
  [string]$Action,
  [string]$Path = "$env:TEMP\dida_ref\shot.png",
  [int]$X = 0,
  [int]$Y = 0,
  [int]$X2 = 0,
  [int]$Y2 = 0,
  [string]$Name = "",
  [string]$Text = "",
  [string]$ProcName = "TickTick",
  [int]$Depth = 6,
  [string]$Src = "",
  [int]$W = 0,
  [int]$H = 0,
  [int]$Scale = 1
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

if (-not ("DidaWin" -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public class DidaWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  public struct RECT { public int Left, Top, Right, Bottom; }
  public const uint LEFTDOWN = 0x0002;
  public const uint LEFTUP = 0x0004;
  public const uint RIGHTDOWN = 0x0008;
  public const uint RIGHTUP = 0x0010;
}
"@
}

[DidaWin]::SetProcessDPIAware() | Out-Null

function Get-AppWindow {
  $p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if (-not $p) { throw "NO_WINDOW" }
  return $p.MainWindowHandle
}

function Focus-App($h) {
  if ([DidaWin]::IsIconic($h)) { [DidaWin]::ShowWindow($h, 9) | Out-Null; Start-Sleep -Milliseconds 400 }
  $fg = [DidaWin]::GetForegroundWindow()
  $t1 = [DidaWin]::GetWindowThreadProcessId($fg, [IntPtr]::Zero)
  $t2 = [DidaWin]::GetCurrentThreadId()
  [DidaWin]::AttachThreadInput($t2, $t1, $true) | Out-Null
  [DidaWin]::SetForegroundWindow($h) | Out-Null
  [DidaWin]::AttachThreadInput($t2, $t1, $false) | Out-Null
  Start-Sleep -Milliseconds 150
}

switch ($Action) {
  'shot' {
    $h = Get-AppWindow
    Focus-App $h
    $r = New-Object DidaWin+RECT
    [DidaWin]::GetWindowRect($h, [ref]$r) | Out-Null
    $w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $bmp = New-Object System.Drawing.Bitmap $w, $hh
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output ("OK {0} {1}x{2}" -f $Path, $w, $hh)
  }
  'click' {
    $h = Get-AppWindow
    Focus-App $h
    [DidaWin]::SetCursorPos($X, $Y) | Out-Null
    Start-Sleep -Milliseconds 80
    [DidaWin]::mouse_event([DidaWin]::LEFTDOWN, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [DidaWin]::mouse_event([DidaWin]::LEFTUP, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 450
    Write-Output "OK click $X,$Y"
  }
  'rclick' {
    $h = Get-AppWindow
    Focus-App $h
    [DidaWin]::SetCursorPos($X, $Y) | Out-Null
    Start-Sleep -Milliseconds 100
    [DidaWin]::mouse_event([DidaWin]::RIGHTDOWN, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [DidaWin]::mouse_event([DidaWin]::RIGHTUP, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 450
    Write-Output "OK rclick $X,$Y"
  }
  'move' {
    $h = Get-AppWindow
    Focus-App $h
    [DidaWin]::SetCursorPos($X, $Y) | Out-Null
    Start-Sleep -Milliseconds 400
    Write-Output "OK move $X,$Y"
  }
  'dblclick' {
    $h = Get-AppWindow
    Focus-App $h
    [DidaWin]::SetCursorPos($X, $Y) | Out-Null
    Start-Sleep -Milliseconds 80
    [DidaWin]::mouse_event([DidaWin]::LEFTDOWN, 0, 0, 0, [IntPtr]::Zero)
    [DidaWin]::mouse_event([DidaWin]::LEFTUP, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 90
    [DidaWin]::mouse_event([DidaWin]::LEFTDOWN, 0, 0, 0, [IntPtr]::Zero)
    [DidaWin]::mouse_event([DidaWin]::LEFTUP, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 500
    Write-Output "OK dblclick $X,$Y"
  }
  'invoke' {
    $h = Get-AppWindow
    Focus-App $h
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
    $el = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
    if (-not $el) { Write-Output "NOT_FOUND $Name"; exit 1 }
    $pat = $null
    if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pat)) {
      $pat.Invoke()
      Start-Sleep -Milliseconds 500
      Write-Output "OK invoke $Name"
    } else {
      $r = $el.Current.BoundingRectangle
      $cx = [int]($r.X + $r.Width / 2); $cy = [int]($r.Y + $r.Height / 2)
      [DidaWin]::SetCursorPos($cx, $cy) | Out-Null
      [DidaWin]::mouse_event([DidaWin]::LEFTDOWN, 0, 0, 0, [IntPtr]::Zero)
      [DidaWin]::mouse_event([DidaWin]::LEFTUP, 0, 0, 0, [IntPtr]::Zero)
      Start-Sleep -Milliseconds 500
      Write-Output "OK click-by-rect $Name @$cx,$cy"
    }
  }
  'type' {
    $h = Get-AppWindow
    Focus-App $h
    [System.Windows.Forms.SendKeys]::SendWait($Text)
    Start-Sleep -Milliseconds 300
    Write-Output "OK type"
  }
  'key' {
    $h = Get-AppWindow
    Focus-App $h
    [System.Windows.Forms.SendKeys]::SendWait($Text)
    Start-Sleep -Milliseconds 400
    Write-Output "OK key $Text"
  }
  'tree' {
    $h = Get-AppWindow
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    $lines = New-Object System.Collections.Generic.List[string]
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    function Walk($el, $d) {
      if ($d -gt $Depth) { return }
      try {
        $r = $el.Current.BoundingRectangle
        $lines.Add(("{0}{1} | '{2}' | {3} | {4},{5},{6},{7}" -f ('  ' * $d), ($el.Current.ControlType.ProgrammaticName -replace 'ControlType\.',''), $el.Current.Name, $el.Current.AutomationId, [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height))
      } catch { return }
      $c = $walker.GetFirstChild($el)
      while ($c) { Walk $c ($d + 1); try { $c = $walker.GetNextSibling($c) } catch { break } }
    }
    Walk $root 0
    $dir = Split-Path -Parent $Path
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $lines | Set-Content -Path $Path -Encoding UTF8
    Write-Output ("OK tree {0} -> {1}" -f $lines.Count, $Path)
  }
  'crop' {
    $img = [System.Drawing.Image]::FromFile($Src)
    $cw = if ($W -gt 0) { $W } else { $img.Width }
    $ch = if ($H -gt 0) { $H } else { $img.Height }
    $out = New-Object System.Drawing.Bitmap ($cw * $Scale), ($ch * $Scale)
    $g = [System.Drawing.Graphics]::FromImage($out)
    $g.InterpolationMode = 'NearestNeighbor'
    $g.PixelOffsetMode = 'Half'
    $g.DrawImage($img, (New-Object System.Drawing.Rectangle 0,0,($cw*$Scale),($ch*$Scale)), (New-Object System.Drawing.Rectangle $X,$Y,$cw,$ch), [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $out.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $img.Dispose(); $out.Dispose()
    Write-Output "OK crop $Path"
  }
}
