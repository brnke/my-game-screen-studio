"use strict";

const { execFile } = require("child_process");

const PS_LIST = [
  "-NoProfile",
  "-NonInteractive",
  "-Command",
  "Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { " +
    "$p=''; try { $p=$_.Path } catch {}; " +
    "[pscustomobject]@{ pid=$_.Id; name=$_.ProcessName; title=$_.MainWindowTitle; path=$p } } | " +
    "ConvertTo-Json -Compress -Depth 3",
].join(" ");

function listWindowed() {
  return new Promise((resolve) => {
    execFile("powershell.exe", PS_LIST.split(" "), { timeout: 8000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      try {
        const data = JSON.parse(stdout);
        resolve(Array.isArray(data) ? data : [data]);
      } catch {
        resolve([]);
      }
    });
  });
}

const PS_FOREGROUND = "Add-Type -Namespace Mg -Name Win -MemberDefinition '[DllImport(\"user32.dll\")] public static extern System.IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int pid);'; $h=[Mg.Win]::GetForegroundWindow(); $pid=0; [void][Mg.Win]::GetWindowThreadProcessId($h,[ref]$pid); if ($pid -le 0) { \"{}\"; exit }; $p=Get-Process -Id $pid -ErrorAction SilentlyContinue; if (-not $p) { \"{}\"; exit }; $path=\"\"; try { $path=$p.Path } catch {}; [pscustomobject]@{ pid=$p.Id; name=$p.ProcessName; title=$p.MainWindowTitle; path=$path } | ConvertTo-Json -Compress";

function foregroundProcess() {
  return new Promise((resolve) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_FOREGROUND], { timeout: 6000, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      try {
        const one = JSON.parse(String(stdout).trim());
        if (!one || !one.name) return resolve(null);
        resolve({
          pid: Number(one.pid) || 0,
          name: String(one.name || ""),
          title: String(one.title || ""),
          path: String(one.path || ""),
        });
      } catch {
        resolve(null);
      }
    });
  });
}

module.exports = { listWindowed, foregroundProcess };
