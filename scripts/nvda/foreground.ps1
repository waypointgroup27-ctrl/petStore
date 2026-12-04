# Foreground-window helper for scripts/nvda/flows.mjs (docs/accessibility.md §6.3). It uses
# Windows calls only and never sends a keystroke. One request per line on stdin:
#   "?"          -> "<pid>`t<title>" of the window in the foreground
#   "show <pid>" -> shows and raises that process's Chrome window (the shell may have started it
#                   hidden), then answers like "?"
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Fg {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool altTab);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  // Joins the foreground window's input queue for a moment, which lets SetForegroundWindow through
  // Windows' foreground lock. No keystrokes are sent.
  public static void Raise(IntPtr target) {
    uint ignored;
    uint fgThread = GetWindowThreadProcessId(GetForegroundWindow(), out ignored);
    uint me = GetCurrentThreadId();
    bool attached = fgThread != me && AttachThreadInput(me, fgThread, true);
    ShowWindow(target, 5);
    ShowWindow(target, 9);
    BringWindowToTop(target);
    SetForegroundWindow(target);
    if (attached) AttachThreadInput(me, fgThread, false);
  }
  public static IntPtr MainWindowOf(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid) {
        // The shell starts processes hidden, so Chrome's window may exist but not be visible yet.
        var sb = new StringBuilder(512); GetWindowText(h, sb, 512);
        if (sb.ToString().EndsWith(" - Google Chrome")) { found = h; return false; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
function Answer {
  $h = [Fg]::GetForegroundWindow()
  $fgPid = [uint32]0
  [void][Fg]::GetWindowThreadProcessId($h, [ref]$fgPid)
  $sb = New-Object System.Text.StringBuilder 512
  [void][Fg]::GetWindowText($h, $sb, 512)
  [Console]::Out.WriteLine("$fgPid`t$($sb.ToString())")
  [Console]::Out.Flush()
}
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  if ($line.StartsWith("show ")) {
    $target = [Fg]::MainWindowOf([uint32]$line.Substring(5))
    if ($target -ne [IntPtr]::Zero) {
      [Fg]::Raise($target)
      Start-Sleep -Milliseconds 400
    }
  }
  Answer
}
