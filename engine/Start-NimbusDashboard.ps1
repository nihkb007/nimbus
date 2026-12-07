#Requires -Version 5.1
<#
.SYNOPSIS
    A dashboard display at every sign-in (Nick, 2026-11-07): Edge shows the ServiceNow pages, each in turn, full screen.
.DESCRIPTION
    Started by HKLM Run for whoever signs in, as that user, with no window: through wscript and Start-NimbusDashboard.vbs (PowerShell
    started hidden from the start), or, where VBScript is gone, powershell.exe -WindowStyle Hidden with the console host as this
    account's terminal (Set-DashboardConsoleHost; Windows Terminal would show a window). It acts only for the display's own account (dashboard.json beside it, written at imaging; it holds no password):
    starts Teams when the dashboard asks for it, opens the pages in Edge (one page full screen as a kiosk; several in one full-screen
    window, Ctrl+Tab every everySeconds), keeps the screen on while it runs (no screen saver, display kept awake), and opens Edge again
    when it is closed. Anyone else signing in on the device gets nothing from it. Its log: %LOCALAPPDATA%\Nimbus\dashboard.log. What
    Edge shows, for the ready watch (which runs as SYSTEM and cannot see this session's windows): dashboard-window.json beside the log,
    written when it changes and every 10 s.
#>
param([string] $Config = (Join-Path $PSScriptRoot 'dashboard.json'), [int] $Seconds = 0)
$ErrorActionPreference = 'Continue'
$log = Join-Path $env:LOCALAPPDATA 'Nimbus\dashboard.log'
$windowFile = Join-Path $env:LOCALAPPDATA 'Nimbus\dashboard-window.json'
try { New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null } catch { }
function Write-DashLog([string] $Message) { try { Add-Content -Path $log -Value ('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message) -Encoding UTF8 } catch { } }

function Get-DashboardIdentity {
    <# Who signed in: a Microsoft 365 account by its sign-in name (whoami /upn), a local one by its name. whoami /upn prints nothing
       for a local account (only an error), and a cast of no output is $null, not '': NIMTEST-02 (IMG0001313) logged "Signed in as  ,"
       and never opened Edge, as $null.Trim() threw before the name was read. -Upn stands in for whoami in tests. #>
    param([scriptblock] $Upn = { & "$env:SystemRoot\System32\whoami.exe" /upn 2>$null })
    # Never a cast of a pipeline that may be empty (that is $null too): an array, then its first item when there is one.
    $u = ''
    try { $found = @(@(& $Upn) | Where-Object { $_ } | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -match '@' }); if ($found.Count) { $u = $found[0] } } catch { }
    $name = '' + $env:USERNAME
    if (-not $name) { try { $name = '' + [Environment]::UserName } catch { } }
    return @{ upn = $u; name = $name }
}

function Set-DashboardConsoleHost {
    <# Where VBScript is gone (no wscript.exe), HKLM Run starts powershell.exe -WindowStyle Hidden itself, which only stays hidden under
       the console host: this account's default terminal is set to it (imaging sets the same for new accounts). Returns whether it
       changed anything. -Key and -WindowsDir stand in for Windows in tests. #>
    param([string] $Key = 'HKCU:\Console\%%Startup', [string] $WindowsDir = $env:SystemRoot)
    if (Test-Path -LiteralPath (Join-Path $WindowsDir 'System32\wscript.exe')) { return $false }
    $conhost = '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}'; $changed = $false
    if (-not (Test-Path -LiteralPath $Key)) { New-Item -Path $Key -Force | Out-Null }
    foreach ($n in 'DelegationConsole', 'DelegationTerminal') {
        if ([string](Get-ItemProperty -LiteralPath $Key -Name $n -ErrorAction SilentlyContinue).$n -ne $conhost) {
            New-ItemProperty -LiteralPath $Key -Name $n -Value $conhost -PropertyType String -Force | Out-Null; $changed = $true
        }
    }
    return $changed
}

function Get-DashboardAwakeFlags {
    # ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED (0x80000003). Written in decimal: PowerShell 5.1 reads 0x80000003 as a
    # negative Int32, which [uint32] refuses (NIMTEST-02: "Could not keep the display awake").
    return [uint32]2147483651
}

function Test-DashboardAccount($Cfg, $Me) {
    $want = [string]$Cfg.account
    if ($Cfg.local) { return $Me.name -and $Me.name -ieq $want }
    return $Me.upn -and $Me.upn -ieq $want
}

function Get-EdgeArguments($Cfg) {
    # One page and full screen: Edge's own kiosk (no tabs, no address bar). Several pages: one full-screen window with a tab each,
    # which the loop below turns every everySeconds. Not full screen: a maximized window.
    $pages = @($Cfg.pages | ForEach-Object { [string]$_ } | Where-Object { $_ })
    $common = @('--no-first-run', '--no-default-browser-check')
    if ($pages.Count -eq 1 -and $Cfg.kiosk) { return @('--kiosk', $pages[0], '--edge-kiosk-type=fullscreen') + $common }
    $screen = $(if ($Cfg.kiosk) { '--start-fullscreen' } else { '--start-maximized' })
    return @('--new-window', $screen) + $common + $pages
}

function Get-EdgePath {
    foreach ($p in @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")) { if ($p -and (Test-Path $p)) { return $p } }
    return $null
}

function Initialize-DashboardNative {
    # Windows' own window calls the starter needs: the list of top-level windows, the foreground window, and bringing a window forward.
    if ('NimbusDashWindows' -as [type]) { return }
        Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class NimbusDashWindow { public int Pid; public long Handle; public bool Visible; public bool Owned; public string Title; }
public static class NimbusDashWindows {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    // The window in front now (its process and handle), or Pid 0 when there is none.
    public static NimbusDashWindow Foreground() {
        IntPtr h = GetForegroundWindow(); uint pid = 0;
        if (h != IntPtr.Zero) GetWindowThreadProcessId(h, out pid);
        return new NimbusDashWindow { Pid = (int)pid, Handle = h.ToInt64(), Visible = h != IntPtr.Zero, Owned = false, Title = "" };
    }
    // Brings a window to the front. Windows refuses SetForegroundWindow to a process that is not in front (it flashes the taskbar
    // button instead), so for the call this thread shares input with the thread in front. True when the window is in front after.
    public static bool Focus(long handle) {
        IntPtr h = new IntPtr(handle); IntPtr fg = GetForegroundWindow();
        if (fg == h) return true;
        uint pid; uint fgThread = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out pid);
        uint me = GetCurrentThreadId();
        bool attached = fgThread != 0 && fgThread != me && AttachThreadInput(me, fgThread, true);
        try { if (IsIconic(h)) ShowWindow(h, 9); BringWindowToTop(h); SetForegroundWindow(h); }
        finally { if (attached) AttachThreadInput(me, fgThread, false); }
        return GetForegroundWindow() == h;
    }
    public static NimbusDashWindow[] List() {
        List<NimbusDashWindow> all = new List<NimbusDashWindow>();
        EnumProc f = delegate(IntPtr h, IntPtr l) {
            uint pid; GetWindowThreadProcessId(h, out pid);
            int n = GetWindowTextLength(h); StringBuilder sb = new StringBuilder(n + 1);
            if (n > 0) GetWindowText(h, sb, sb.Capacity);
            all.Add(new NimbusDashWindow { Pid = (int)pid, Handle = h.ToInt64(), Visible = IsWindowVisible(h), Owned = GetWindow(h, 4) != IntPtr.Zero, Title = sb.ToString() });
            return true;
        };
        EnumWindows(f, IntPtr.Zero); GC.KeepAlive(f);
        return all.ToArray();
    }
}
'@
}

function Get-DashboardTopWindows {
    # Every top-level window on this desktop (Windows' own list): its process, handle, whether it is visible and owned, and its title.
    Initialize-DashboardNative
    return [NimbusDashWindows]::List()
}

function Get-DashboardForeground {
    # The window in front: its process id, handle and process name (Name '' when there is none).
    Initialize-DashboardNative
    $f = [NimbusDashWindows]::Foreground()
    $name = ''; if ($f.Pid) { try { $name = (Get-Process -Id $f.Pid -ErrorAction Stop).ProcessName } catch { } }
    return [pscustomobject]@{ Pid = [int]$f.Pid; Handle = [long]$f.Handle; Name = $name }
}

function Test-DashboardShellPanel([string] $Name) {
    # Windows' own panels that open over the dashboard at a new account's first sign-in: Start, Search, notifications (and Windows
    # 10's search).
    return $Name -in 'StartMenuExperienceHost', 'SearchHost', 'ShellExperienceHost', 'SearchApp', 'SearchUI'
}

function Show-DashboardEdge {
    <# Edge's window in front: a Windows Start or Search panel in front of it is closed first (Esc; NIMTEST-02's first sign-in had the
       Search panel over Edge, and the page turn's Ctrl+Tab went into the panel), then Edge is brought forward. Returns @{ front;
       closed } (closed: the panel's process, or ''). Keys are only ever sent to Edge when front is true. -Foreground, -Esc, -Focus and
       -Pause stand in for Windows in tests. #>
    param($Win, [scriptblock] $Foreground = { Get-DashboardForeground }, [scriptblock] $Esc = { [Windows.Forms.SendKeys]::SendWait('{ESC}') },
        [scriptblock] $Focus = { param($h) Initialize-DashboardNative; [NimbusDashWindows]::Focus($h) }, [scriptblock] $Pause = { param($ms) Start-Sleep -Milliseconds $ms })
    $fg = & $Foreground
    if ($fg -and $fg.Pid -and [int]$fg.Pid -eq [int]$Win.Id) { return @{ front = $true; closed = '' } }
    $closed = ''
    if ($fg -and (Test-DashboardShellPanel ([string]$fg.Name))) { & $Esc; & $Pause 400; $closed = [string]$fg.Name }
    [void](& $Focus ([long]$Win.MainWindowHandle))
    $fg = & $Foreground
    return @{ front = [bool]($fg -and $fg.Pid -and [int]$fg.Pid -eq [int]$Win.Id); closed = $closed }
}

function Get-EdgeWindow {
    <# Edge's browser window in this session: a visible top-level window with a title, not owned by another window, of an Edge
       (msedge) process here. Never Process.MainWindowHandle: for Edge it can name a bubble or tooltip with no title (NIMTEST-02: the
       starter then thought the window was gone and opened a second one). -Windows, -EdgeIds and -SessionId stand in for Windows in
       tests. Returns @{ Id; SessionId; MainWindowHandle; MainWindowTitle } or $null. #>
    param([object[]] $Windows, [int[]] $EdgeIds, [int] $SessionId = -1)
    if ($SessionId -lt 0) { $SessionId = [Diagnostics.Process]::GetCurrentProcess().SessionId }
    if ($null -eq $EdgeIds) { $EdgeIds = @(Get-Process -Name msedge -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $SessionId } | ForEach-Object { $_.Id }) }
    if (-not $EdgeIds.Count) { return $null }
    if ($null -eq $Windows) { $Windows = @(Get-DashboardTopWindows) }
    $w = @($Windows | Where-Object { $_ -and $EdgeIds -contains [int]$_.Pid -and $_.Visible -and -not $_.Owned -and $_.Handle -and ([string]$_.Title).Trim() }) | Select-Object -First 1
    if (-not $w) { return $null }
    return [pscustomobject]@{ Id = [int]$w.Pid; SessionId = $SessionId; MainWindowHandle = [IntPtr][long]$w.Handle; MainWindowTitle = ([string]$w.Title).Trim() }
}

function New-DashboardWindowReport($Cfg, $Win, [datetime] $Now = (Get-Date)) {
    # What the ready watch reads: Edge's window (its process, session and title) as this session sees it, or pid 0 when none shows.
    $r = [ordered]@{ account = [string]$Cfg.account; dashboard = [string]$Cfg.name; pid = 0; sessionId = [Diagnostics.Process]::GetCurrentProcess().SessionId
        title = ''; at = $Now.ToUniversalTime().ToString('o') }
    if ($Win) { $r.pid = [int]$Win.Id; $r.sessionId = [int]$Win.SessionId; $r.title = ([string]$Win.MainWindowTitle).Trim() }
    return $r
}

function Write-DashboardWindowReport($Report) {
    # Written whole and swapped in, so the ready watch never reads half a file. No backup is [NullString]::Value: PowerShell hands
    # $null to a .NET string as '', which File.Replace refuses (NIMTEST-02: only the first report was ever written).
    try {
        [IO.File]::WriteAllText("$windowFile.tmp", ($Report | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding($false)))
        if (-not (Test-Path $windowFile)) { [IO.File]::Move("$windowFile.tmp", $windowFile); return }
        try { [IO.File]::Replace("$windowFile.tmp", $windowFile, [NullString]::Value) } catch { Move-Item -LiteralPath "$windowFile.tmp" -Destination $windowFile -Force }
    }
    catch { }
}

if ($MyInvocation.InvocationName -eq '.') { return }   # dot-sourced by the tests: the functions only

$cfg = $null
try { $cfg = [IO.File]::ReadAllText($Config).TrimStart([char]0xFEFF) | ConvertFrom-Json } catch { Write-DashLog "No dashboard settings ($Config): $($_.Exception.Message)"; return }
$me = Get-DashboardIdentity
if (-not (Test-DashboardAccount $cfg $me)) { Write-DashLog "Signed in as '$($me.upn)' '$($me.name)', not the display's account ($($cfg.account)); nothing to do"; return }
# One starter per sign-in.
$mutex = New-Object Threading.Mutex($false, 'Local\NimbusDashboard')
if (-not $mutex.WaitOne(0)) { return }
Write-DashLog "Dashboard '$($cfg.name)' for $($cfg.account): $(@($cfg.pages).Count) page(s), each $($cfg.everySeconds) s, full screen $($cfg.kiosk), Teams $($cfg.teams)"
Write-DashboardWindowReport (New-DashboardWindowReport $cfg $null)
try { if (Set-DashboardConsoleHost) { Write-DashLog 'No VBScript on this Windows: the console host is now this account''s terminal, so the starter''s window stays hidden from the next sign-in' } }
catch { Write-DashLog "Could not set the console host as this account's terminal: $($_.Exception.Message)" }

# The screen stays on while the dashboard runs: no screen saver for this account, and the display kept awake (Windows' own request,
# which a power plan's display timeout respects).
try { Set-ItemProperty 'HKCU:\Control Panel\Desktop' -Name ScreenSaveActive -Value '0' -ErrorAction Stop } catch { Write-DashLog "Screen saver setting: $($_.Exception.Message)" }
try {
    Add-Type -Namespace Nimbus -Name Awake -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
    if (-not [Nimbus.Awake]::SetThreadExecutionState((Get-DashboardAwakeFlags))) { Write-DashLog 'Windows did not take the request to keep the display awake' }
}
catch { Write-DashLog "Could not keep the display awake: $($_.Exception.Message)" }

# The network first (the pages and the Microsoft sign-in need it), up to two minutes.
$until = (Get-Date).AddMinutes(2); $site = ([Uri]([string]@($cfg.pages)[0])).Host; $online = $false
while ((Get-Date) -lt $until) {
    $tcp = New-Object Net.Sockets.TcpClient
    try { if ($tcp.ConnectAsync($site, 443).Wait(3000) -and $tcp.Connected) { $online = $true; break } } catch { } finally { $tcp.Dispose() }
    Write-DashboardWindowReport (New-DashboardWindowReport $cfg $null)
    Start-Sleep -Seconds 5
}
if (-not $online) { Write-DashLog "$site did not answer on 443 within two minutes; opening the dashboard anyway" }

if ($cfg.teams) {
    $teams = $null; try { $teams = Get-AppxPackage -Name 'MSTeams' -ErrorAction Stop | Select-Object -First 1 } catch { }
    if ($teams) { try { Start-Process "shell:AppsFolder\$($teams.PackageFamilyName)!MSTeams"; Write-DashLog 'Started Microsoft Teams'; Start-Sleep -Seconds 15 } catch { Write-DashLog "Teams did not start: $($_.Exception.Message)" } }
    else { Write-DashLog 'Microsoft Teams is not installed yet (Intune installs it); the dashboard opens without it' }
}

$edge = Get-EdgePath
if (-not $edge) { Write-DashLog 'Microsoft Edge is not on this device'; return }
$edgeArgs = Get-EdgeArguments $cfg
$turn = @($cfg.pages).Count -gt 1
$every = [math]::Max(10, [int]$cfg.everySeconds)
# Keys (the page turn, Esc for a Windows panel) with .NET's own calls (nothing from the Windows Script Host, which Windows is phasing out).
$keys = $true
try { Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop } catch { Write-DashLog "Keys are not available (no page turn): $($_.Exception.Message)"; $keys = $false; $turn = $false }
$nextTurn = (Get-Date).AddSeconds($every); $started = Get-Date; $opens = 0; $misses = 0; $shownPid = 0; $lastKey = $null; $lastReport = [datetime]::MinValue
$settleUntil = [datetime]::MinValue; $notFront = 0
while ($true) {
    $win = Get-EdgeWindow
    $key = $(if ($win) { "$($win.Id)|$($win.MainWindowTitle)" } else { '' })
    if ($key -ne $lastKey -or ((Get-Date) - $lastReport).TotalSeconds -ge 10) {
        Write-DashboardWindowReport (New-DashboardWindowReport $cfg $win); $lastKey = $key; $lastReport = Get-Date
    }
    if ($win -and $win.Id -ne $shownPid) {
        $shownPid = $win.Id; $settleUntil = (Get-Date).AddMinutes(2)
        Write-DashLog "Edge shows the dashboard: window '$(([string]$win.MainWindowTitle).Trim())' (process $($win.Id), session $($win.SessionId))"
    }
    # For two minutes after Edge opens (a new account's first sign-in opens Windows' Start or Search panel over it): Edge in front.
    if ($win -and $keys -and (Get-Date) -lt $settleUntil) {
        try {
            $f = Show-DashboardEdge $win
            if ($f.closed) { Write-DashLog "Closed the Windows panel ($($f.closed)) that was over the dashboard" }
            if ($f.front) { $notFront = 0 } elseif (($notFront++) -eq 0) { Write-DashLog "Another window is in front of Edge: $((Get-DashboardForeground).Name)" }
        }
        catch { }
    }
    if ($win) { $misses = 0 }
    else {
        # Closed, or not open yet: open it (at once the first time); later only after three looks in a row found no window, so a
        # moment without one never opens a second window, and at most every 10 s, so a broken Edge does not spin.
        $misses++
        if ($opens -and $misses -lt 3) { Start-Sleep -Seconds 2; continue }
        $shownPid = 0; $misses = 0; $opens++
        Write-DashLog "Opening the dashboard in Edge$(if ($opens -gt 1) { " again (time $opens)" })"
        try { Start-Process -FilePath $edge -ArgumentList $edgeArgs } catch { Write-DashLog "Edge did not start: $($_.Exception.Message)" }
        Start-Sleep -Seconds 10
        $nextTurn = (Get-Date).AddSeconds($every)
        continue
    }
    if ($turn -and (Get-Date) -ge $nextTurn) {
        # The next page: Ctrl+Tab in Edge's window, brought forward first; never into another window (NIMTEST-02: the Search panel's).
        try {
            $f = Show-DashboardEdge $win
            if ($f.closed) { Write-DashLog "Closed the Windows panel ($($f.closed)) that was over the dashboard" }
            if ($f.front) { Start-Sleep -Milliseconds 300; [Windows.Forms.SendKeys]::SendWait('^{TAB}'); $notFront = 0 }
            elseif (($notFront++) -eq 0) { Write-DashLog "Edge could not be brought to the front ($((Get-DashboardForeground).Name) is); the page did not turn" }
        }
        catch { }
        $nextTurn = (Get-Date).AddSeconds($every)
    }
    if ($Seconds -gt 0 -and ((Get-Date) - $started).TotalSeconds -ge $Seconds) { break }
    Start-Sleep -Seconds 2
}
