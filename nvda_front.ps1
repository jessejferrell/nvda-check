# Brings the visible window of the Edge started with the given profile folder to the front; prints FRONT, NOTFRONT or NOWINDOW.
# Used by nvda_pass.mjs so NVDA never sends keys to any other program.
param([string]$Marker)
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
}
"@
$tree = @{}
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($Marker) } | ForEach-Object { $tree[[uint32]$_.ProcessId] = $true }
$target = [IntPtr]::Zero
[W]::EnumWindows({ param($h, $l)
  if (-not [W]::IsWindowVisible($h)) { return $true }
  $pid2 = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$pid2)
  $sb = New-Object System.Text.StringBuilder 512; [void][W]::GetWindowText($h, $sb, 512)
  if ($tree.ContainsKey([uint32]$pid2) -and $sb.Length -gt 0) { $script:target = $h; return $false }
  return $true }, [IntPtr]::Zero) | Out-Null
if ($target -eq [IntPtr]::Zero) { "NOWINDOW"; exit 0 }
for ($try = 0; $try -lt 4; $try++) {
  $fg = [W]::GetForegroundWindow(); $fgPid = 0
  $fgThread = [W]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $me = [W]::GetCurrentThreadId()
  [void][W]::AttachThreadInput($me, $fgThread, $true)
  [void][W]::ShowWindow($target, 3)
  [void][W]::BringWindowToTop($target)
  [void][W]::SetForegroundWindow($target)
  [void][W]::AttachThreadInput($me, $fgThread, $false)
  Start-Sleep -Milliseconds 300
  $now = [W]::GetForegroundWindow(); $nowPid = 0; [void][W]::GetWindowThreadProcessId($now, [ref]$nowPid)
  if ($tree.ContainsKey([uint32]$nowPid)) { "FRONT"; exit 0 }
}
"NOTFRONT"
