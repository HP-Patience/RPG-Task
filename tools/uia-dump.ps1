param(
  [string]$ProcName = "TickTick",
  [int]$MaxDepth = 6,
  [string]$OutFile = "$env:TEMP\dida_ref\tree.txt"
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms

$proc = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { Write-Output "NO_WINDOW"; exit 1 }

$root = [System.Windows.Automation.AutomationElement]::FromHandle($proc.MainWindowHandle)
if (-not $root) { Write-Output "NO_UIA"; exit 1 }

$lines = New-Object System.Collections.Generic.List[string]
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker

function Walk($el, $depth) {
  if ($depth -gt $MaxDepth) { return }
  try {
    $name = $el.Current.Name
    $type = $el.Current.ControlType.ProgrammaticName -replace 'ControlType\.', ''
    $auto = $el.Current.AutomationId
    $rect = $el.Current.BoundingRectangle
    $r = "{0},{1},{2},{3}" -f [int]$rect.X, [int]$rect.Y, [int]$rect.Width, [int]$rect.Height
    $script:lines.Add(("{0}{1} | name='{2}' | id='{3}' | {4}" -f ('  ' * $depth), $type, $name, $auto, $r))
  } catch { return }
  $child = $walker.GetFirstChild($el)
  while ($child) {
    Walk $child ($depth + 1)
    try { $child = $walker.GetNextSibling($child) } catch { break }
  }
}

Walk $root 0
$dir = Split-Path -Parent $OutFile
if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
$lines | Set-Content -Path $OutFile -Encoding UTF8
Write-Output ("ELEMENTS {0} -> {1}" -f $lines.Count, $OutFile)
