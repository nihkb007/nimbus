using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;

namespace Nimbus.Server
{
    // One program, four jobs, picked by the command line:
    //   (none)                       the console when installed, else Setup
    //   /service                     the Windows service (started by Windows only)
    //   /uninstall [/quiet] [/removeWorkspace]
    //   /quiet /answers <file> [/log <file>]   Setup without windows (lab and scripted installs)
    //   /render <dir>                writes every page as a PNG (checks without a screen)
    public static class Program
    {
        public static readonly string Version = typeof(Program).Assembly.GetName().Version.ToString(3);
        public static string[] Args = new string[0];

        [STAThread]
        public static int Main(string[] args)
        {
            Args = args;
            try
            {
                if (Has("/service")) { ServiceBase.Run(new NimbusService()); return 0; }
                if (Has("/uninstall")) return Uninstall.Run();
                if (Has("/quiet") && Opt("/answers") != null) return QuietInstall(Opt("/answers"), Opt("/log"));
                var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
                app.Resources.MergedDictionaries.Add(Ui.Styles());
                if (Opt("/render") != null) { Render.All(Opt("/render")); return 0; }
                Window w;
                // /setup: the installed program reopens Setup to change settings (Change Settings in the console).
                if (Paths.IsInstalledCopy() && !Has("/setup")) w = new ConsoleWindow();
                else { Ps.AppDir = Payload.Extract(); w = new SetupWindow(); }
                return app.Run(w);
            }
            catch (Exception e)
            {
                if (!Has("/service") && !Has("/quiet")) MessageBox.Show(e.Message, "Nimbus Server", MessageBoxButton.OK, MessageBoxImage.Error);
                return 1;
            }
        }

        public static bool Has(string a) => Args.Any(x => string.Equals(x, a, StringComparison.OrdinalIgnoreCase));
        public static string Opt(string a)
        {
            for (int i = 0; i < Args.Length - 1; i++) if (string.Equals(Args[i], a, StringComparison.OrdinalIgnoreCase)) return Args[i + 1];
            return null;
        }

        static int QuietInstall(string answersFile, string logFile)
        {
            Ps.AppDir = Payload.Extract();
            var answers = (Dictionary<string, object>)Json.Parse(File.ReadAllText(answersFile));
            answers["payloadDir"] = Ps.AppDir;
            answers["exePath"] = Paths.SelfExe;
            using (var log = logFile == null ? null : new StreamWriter(logFile, false, new UTF8Encoding(false)) { AutoFlush = true })
            {
                var r = Ps.Run("install", answers, l => log?.WriteLine(l), p => log?.WriteLine("[" + Json.Str(p, "task") + "] " + Json.Str(p, "state") + ": " + Json.Str(p, "detail")));
                log?.WriteLine(r.Ok ? "Setup finished" : "Setup failed: " + r.Error);
                return r.Ok ? 0 : 1;
            }
        }
    }

    public static class Paths
    {
        public static string SelfExe => Assembly.GetExecutingAssembly().Location;
        public static string ConfigDir => Environment.GetEnvironmentVariable("NIMBUS_SERVER_CONFIG_DIR") is string d && d.Length > 0
            ? d : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Nimbus Server");
        public static string ConfigFile => Path.Combine(ConfigDir, "config.json");

        public static Dictionary<string, object> ReadConfig()
        {
            try { return File.Exists(ConfigFile) ? (Dictionary<string, object>)Json.Parse(File.ReadAllText(ConfigFile)) : null; }
            catch { return null; }
        }

        // The installed copy is the one in the folder the settings name; anything else is a setup program.
        public static bool IsInstalledCopy()
        {
            var cfg = ReadConfig();
            var dir = cfg == null ? null : Json.Str(cfg, "installDir");
            if (string.IsNullOrEmpty(dir)) return false;
            return string.Equals(Path.GetFullPath(Path.GetDirectoryName(SelfExe)).TrimEnd('\\'), Path.GetFullPath(dir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }
    }

    // The PowerShell half (server\*.ps1, boot, engine, connector) travels inside this program. The
    // signing kit (NimbusServer-<version>\) also carries it as files in app\ beside the program, so
    // a domain computer can sign every script without rebuilding; those files win when present.
    public static class Payload
    {
        public static string Extract()
        {
            var beside = Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "app");
            if (File.Exists(Path.Combine(beside, "server", "Invoke-NimbusServerTask.ps1"))) return beside;
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            {
                if (s == null) throw new InvalidOperationException("This copy of Nimbus Server has no payload. Build it with server\\Build-NimbusServer.ps1.");
                var dir = Path.Combine(Path.GetTempPath(), "NimbusServerSetup", Program.Version + "-" + Guid.NewGuid().ToString("N").Substring(0, 8));
                Directory.CreateDirectory(dir);
                using (var z = new ZipArchive(s, ZipArchiveMode.Read)) z.ExtractToDirectory(dir);
                return Path.Combine(dir, "app");
            }
        }
    }

    public sealed class PsResult
    {
        public bool Ok;
        public Dictionary<string, object> Result;
        public string Error;
    }

    // Runs one Invoke-NimbusServerTask.ps1 task in a hidden Windows PowerShell 5.1. Input goes in on
    // standard input (sign-ins never on a command line); progress and the result come back as lines.
    public static class Ps
    {
        public static string AppDir;

        public static Task<PsResult> RunAsync(string task, object input, Action<string> line = null, Action<Dictionary<string, object>> progress = null)
            => Task.Run(() => Run(task, input, line, progress));

        public static PsResult Run(string task, object input, Action<string> line = null, Action<Dictionary<string, object>> progress = null)
        {
            var script = Path.Combine(AppDir, "server", "Invoke-NimbusServerTask.ps1");
            var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -Task " + task)
            {
                UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8,
            };
            var r = new PsResult();
            using (var p = Process.Start(psi))
            {
                var bytes = new UTF8Encoding(false).GetBytes(Json.Write(input ?? new Dictionary<string, object>()));
                p.StandardInput.BaseStream.Write(bytes, 0, bytes.Length);
                p.StandardInput.Close();
                var err = new StringBuilder();
                p.ErrorDataReceived += (s, e) => { if (e.Data != null) { lock (err) err.AppendLine(e.Data); line?.Invoke(e.Data); } };
                p.BeginErrorReadLine();
                string l;
                while ((l = p.StandardOutput.ReadLine()) != null)
                {
                    try
                    {
                        if (l.StartsWith("##nimbus ")) progress?.Invoke((Dictionary<string, object>)Json.Parse(l.Substring(9)));
                        else if (l.StartsWith("##result ")) { r.Result = Json.Parse(l.Substring(9)) as Dictionary<string, object> ?? new Dictionary<string, object>(); r.Ok = true; }
                        else if (l.StartsWith("##error ")) r.Error = Json.Str((Dictionary<string, object>)Json.Parse(l.Substring(8)), "message");
                        else line?.Invoke(l);
                    }
                    catch (Exception e) { line?.Invoke(l + "  (" + e.Message + ")"); }
                }
                p.WaitForExit();
                if (!r.Ok && r.Error == null) r.Error = "Windows PowerShell ended without an answer (code " + p.ExitCode + "). " + err.ToString().Trim();
            }
            return r;
        }
    }

    public static class Json
    {
        static readonly JavaScriptSerializer S = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 64 };
        public static object Parse(string s) => S.DeserializeObject(s);
        public static string Write(object o) => S.Serialize(o);
        public static object Get(object o, params string[] path)
        {
            foreach (var k in path) { if (o is Dictionary<string, object> d && d.TryGetValue(k, out var v)) o = v; else return null; }
            return o;
        }
        public static string Str(object o, params string[] path) => Get(o, path) is object v ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : "";
        public static bool Bool(object o, params string[] path) => Get(o, path) is bool b && b;
        public static IEnumerable<object> List(object o, params string[] path) => Get(o, path) is object[] a ? a : (Get(o, path) is System.Collections.ArrayList al ? al.Cast<object>() : Enumerable.Empty<object>());
        public static Dictionary<string, object> Obj(params object[] kv)
        {
            var d = new Dictionary<string, object>();
            for (int i = 0; i < kv.Length - 1; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }
    }

    // Uninstall: from Apps and features ("/uninstall") or quietly ("/uninstall /quiet"). Runs from a
    // copy in %TEMP%, because the program cannot delete its own folder while it runs from it.
    public static class Uninstall
    {
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool MoveFileEx(string from, string to, int flags);

        public static int Run()
        {
            var cfg = Paths.ReadConfig();
            var installDir = cfg != null ? Json.Str(cfg, "installDir") : Path.GetDirectoryName(Paths.SelfExe);
            if (!Program.Has("/fromtemp"))
            {
                var tmp = Path.Combine(Path.GetTempPath(), "NimbusServerUninstall-" + Guid.NewGuid().ToString("N").Substring(0, 8));
                Directory.CreateDirectory(tmp);
                var exe = Path.Combine(tmp, "NimbusServer.exe");
                File.Copy(Paths.SelfExe, exe);
                // Quiet: the copy says when the uninstall is done and how it went (a code file and
                // an event); this program then ends, so the copy can remove its folder.
                var signal = "NimbusServerUninstall-" + Guid.NewGuid().ToString("N");
                var args = string.Join(" ", Program.Args.Select(a => "\"" + a + "\"")) + " /fromtemp /parent " + Process.GetCurrentProcess().Id + " /signal " + signal;
                using (var done = new EventWaitHandle(false, EventResetMode.ManualReset, signal))
                {
                    var p = Process.Start(new ProcessStartInfo(exe, args) { UseShellExecute = false, WorkingDirectory = tmp });
                    if (!Program.Has("/quiet")) return 0;
                    while (!done.WaitOne(1000)) if (p.HasExited) return p.ExitCode;
                    var codeFile = Path.Combine(tmp, "exitcode.txt");
                    return File.Exists(codeFile) && int.TryParse(File.ReadAllText(codeFile).Trim(), out var code) ? code : 1;
                }
            }
            MoveFileEx(Paths.SelfExe, null, 4); // removed at the next restart
            Ps.AppDir = Path.Combine(installDir, "app");
            if (!Directory.Exists(Ps.AppDir)) throw new InvalidOperationException("Nimbus Server's files are not in " + installDir);
            if (Program.Has("/quiet"))
            {
                var r = Ps.Run("uninstall", Json.Obj("removeWorkspace", Program.Has("/removeWorkspace"), "removeAdk", Program.Has("/removeAdk")));
                File.WriteAllText(Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "exitcode.txt"), r.Ok ? "0" : "1");
                try { using (var ev = EventWaitHandle.OpenExisting(Program.Opt("/signal"))) ev.Set(); } catch { }
                WaitForParent();
                // Only after a clean uninstall: a failed one leaves the program as it was, to run again.
                if (r.Ok) RemoveFolder(installDir);
                return r.Ok ? 0 : 1;
            }
            WaitForParent();
            var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
            app.Resources.MergedDictionaries.Add(Ui.Styles());
            return app.Run(new UninstallWindow(installDir, cfg));
        }

        static void WaitForParent()
        {
            if (int.TryParse(Program.Opt("/parent"), out var pid))
                try { using (var p = Process.GetProcessById(pid)) p.WaitForExit(60000); } catch (ArgumentException) { /* already gone */ }
        }

        public static void RemoveFolder(string dir)
        {
            // Only ever a Nimbus Server folder: never a drive root or a folder without its files.
            if (string.IsNullOrEmpty(dir) || !Path.IsPathRooted(dir)) return;
            var full = Path.GetFullPath(dir).TrimEnd('\\');
            if (full.Length <= 3 || Path.GetPathRoot(full).TrimEnd('\\') == full) return;
            if (!File.Exists(Path.Combine(full, "NimbusServer.exe")) && !Directory.Exists(Path.Combine(full, "app", "server"))) return;
            dir = full;
            for (int i = 0; i < 20 && Directory.Exists(dir); i++)
            {
                try { Directory.Delete(dir, true); } catch { Thread.Sleep(500); }
            }
        }
    }
}
