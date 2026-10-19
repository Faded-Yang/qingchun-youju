# =============================================================
# pc.ps1 - minimal PC control helpers for GUI automation
# usage:  . .\_tools\pc.ps1   then  Shot "C:\path\s.png" ; ClickAt 100 200
# =============================================================
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

if (-not ('PCU' -as [type])) {
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class PCU {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  public const uint LD = 0x0002, LU = 0x0004, RD = 0x0008, RU = 0x0010, WHL = 0x0800;
  public static int W { get { return GetSystemMetrics(0); } }
  public static int H { get { return GetSystemMetrics(1); } }
}
"@
}

function Shot([string]$path) {
  $w = [PCU]::W; $h = [PCU]::H
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size)
  $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return ("$path  ({0}x{1})" -f $w, $h)
}

function ClickAt([int]$x, [int]$y, [int]$pause = 400) {
  [void][PCU]::SetCursorPos($x, $y)
  Start-Sleep -Milliseconds 150
  [PCU]::mouse_event([PCU]::LD, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 70
  [PCU]::mouse_event([PCU]::LU, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds $pause
}

function DblClickAt([int]$x, [int]$y, [int]$pause = 400) {
  [void][PCU]::SetCursorPos($x, $y)
  Start-Sleep -Milliseconds 150
  1..2 | ForEach-Object {
    [PCU]::mouse_event([PCU]::LD, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [PCU]::mouse_event([PCU]::LU, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
  }
  Start-Sleep -Milliseconds $pause
}

# scroll: positive = up, negative = down (clicks of the wheel)
function Scroll([int]$notches, [int]$x = -1, [int]$y = -1) {
  if ($x -ge 0) { [void][PCU]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 150 }
  $amount = [Math]::Abs($notches) * 120
  # wheel delta is a SIGNED 32-bit value carried in a UInt32 field: negative => 2^32 - n
  $delta = if ($notches -lt 0) { [uint32](4294967296 - [int64]$amount) } else { [uint32]$amount }
  [PCU]::mouse_event([PCU]::WHL, 0, 0, $delta, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 400
}

# paste text via clipboard (reliable for CJK)
function PasteText([string]$t) {
  Set-Clipboard -Value $t
  Start-Sleep -Milliseconds 250
  [PCU]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)
  [PCU]::keybd_event(0x56, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 80
  [PCU]::keybd_event(0x56, 0, 2, [UIntPtr]::Zero)
  [PCU]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 300
}

function PressKey([byte]$vk) {
  [PCU]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [PCU]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 250
}

function Hotkey([byte]$a, [byte]$b) {
  [PCU]::keybd_event($a, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 50
  [PCU]::keybd_event($b, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [PCU]::keybd_event($b, 0, 2, [UIntPtr]::Zero)
  [PCU]::keybd_event($a, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 400
}

# bring a window whose title matches to the front
function Focus([string]$titlePart) {
  $p = Get-Process | Where-Object { $_.MainWindowTitle -and $_.MainWindowTitle -like "*$titlePart*" } | Select-Object -First 1
  if ($p) {
    [void][PCU]::SetForegroundWindow($p.MainWindowHandle)
    Start-Sleep -Milliseconds 600
    return $p.MainWindowTitle
  }
  return "NOT FOUND"
}

# ---- enumerate visible top-level windows of a given class ----
if (-not ('PCW' -as [type])) {
Add-Type @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class PCW {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static List<string> List(string cls) {
    var res = new List<string>();
    EnumWindows((h, p) => {
      if (!IsWindowVisible(h)) return true;
      var c = new StringBuilder(128); GetClassNameW(h, c, 128);
      if (c.ToString() != cls) return true;
      var t = new StringBuilder(300); GetWindowTextW(h, t, 300);
      res.Add(h.ToInt64() + "|" + t.ToString());
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@
}

# Focus the WeChat MP admin Chrome window (the one that is NOT the DSH GUI / not an error page).
# Returns the title it focused, or NOT FOUND.
function FocusMP() {
  $cands = [PCW]::List('Chrome_WidgetWin_1')
  foreach ($c in $cands) {
    $parts = $c -split '\|', 2
    $t = $parts[1]
    if ($t -like '*https*') { continue }
    if ($t -like '*DeepSeek*') { continue }
    if ($t -like '*Google Chrome*') {
      $h = [IntPtr][int64]$parts[0]
      [void][PCW]::SetForegroundWindow($h)
      Start-Sleep -Milliseconds 700
      return ("{0}  hWnd={1}" -f $t, $parts[0])
    }
  }
  return 'NOT FOUND'
}
