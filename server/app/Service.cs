using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Nimbus.Server
{
    // The Windows service: keeps the PowerShell worker (Invoke-NimbusServerWorker.ps1) running,
    // hidden, and writes its output to <workspace>\Logs\service-<date>.log. A worker that ends is
    // started again (10 s, growing to 5 min while it keeps failing). Stopping asks the worker to
    // finish its turn (stop.request), and only ends it after two minutes.
    public sealed class NimbusService : ServiceBase
    {
        Thread thread;
        volatile bool stopping;
        Process worker;
        string ws, logDir;

        public NimbusService() { ServiceName = "NimbusServer"; CanStop = true; CanShutdown = true; AutoLog = true; }

        protected override void OnStart(string[] args)
        {
            var cfg = Paths.ReadConfig() ?? throw new InvalidOperationException("No settings in " + Paths.ConfigFile);
            ws = Json.Str(cfg, "workspace");
            logDir = Path.Combine(ws, "Logs");
            Directory.CreateDirectory(logDir);
            thread = new Thread(Loop) { IsBackground = true, Name = "worker" };
            thread.Start();
        }

        void Log(string s)
        {
            try { File.AppendAllText(Path.Combine(logDir, "service-" + DateTime.Now.ToString("yyyyMMdd") + ".log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + s + "\r\n"); } catch { }
        }

        void Loop()
        {
            int failures = 0;
            Log("Nimbus Server service " + Program.Version + " started");
            while (!stopping)
            {
                var started = DateTime.UtcNow;
                int code = RunWorker();
                if (stopping) break;
                failures = (DateTime.UtcNow - started).TotalMinutes > 10 ? 1 : failures + 1;
                var wait = Math.Min(300, 10 * (1 << Math.Min(5, failures - 1)));
                Log("The worker ended (code " + code + "); starting it again in " + wait + " s");
                for (int i = 0; i < wait && !stopping; i++) Thread.Sleep(1000);
            }
            Log("Nimbus Server service stopped");
        }

        int RunWorker()
        {
            var script = Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "app", "server", "Invoke-NimbusServerWorker.ps1");
            var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\"")
            { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
            try
            {
                using (var p = Process.Start(psi))
                {
                    worker = p;
                    var file = Path.Combine(logDir, "service-" + DateTime.Now.ToString("yyyyMMdd") + ".log");
                    DataReceivedEventHandler h = (s, e) => { if (e.Data != null) Log("  " + e.Data); };
                    p.OutputDataReceived += h; p.ErrorDataReceived += h;
                    p.BeginOutputReadLine(); p.BeginErrorReadLine();
                    // Watchdog: the worker saves its state at least every turn and around every request. No change for
                    // 90 minutes means it hangs (a tool waiting on nothing): it is ended and started again, and the request
                    // it was on is answered as interrupted, so ServiceNow knows and the next request runs.
                    var stateFile = Path.Combine(ws, "state.json");
                    var since = DateTime.UtcNow;
                    while (!p.WaitForExit(60000))
                    {
                        if (stopping) { p.WaitForExit(); break; }
                        var last = File.Exists(stateFile) ? File.GetLastWriteTimeUtc(stateFile) : since;
                        if (last < since) last = since;
                        if ((DateTime.UtcNow - last).TotalMinutes >= 90)
                        {
                            Log("The worker made no progress for 90 minutes; ending it and starting again");
                            try { Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + p.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })?.WaitForExit(15000); } catch { }
                            p.WaitForExit(30000);
                            break;
                        }
                    }
                    worker = null;
                    return p.HasExited ? p.ExitCode : -2;
                }
            }
            catch (Exception e) { Log("Could not start the worker: " + e.Message); return -1; }
        }

        protected override void OnStop() => Finish();
        protected override void OnShutdown() => Finish();

        void Finish()
        {
            stopping = true;
            try { File.WriteAllText(Path.Combine(ws, "stop.request"), "stop"); } catch { }
            var w = worker;
            if (w != null)
            {
                // A build mid-way may need a while to reach a safe point. The worker may end (and its
                // process object be released) at any moment while this waits.
                for (int i = 0; i < 120 && !Exited(w); i++) { RequestAdditionalTime(5000); Thread.Sleep(1000); }
                if (!Exited(w))
                {
                    Log("The worker did not stop within two minutes; ending it");
                    try { Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + w.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true })?.WaitForExit(15000); } catch { }
                }
            }
            thread?.Join(15000);
        }

        static bool Exited(Process p)
        {
            try { return p.HasExited; } catch (InvalidOperationException) { return true; }
        }
    }

    public sealed class UninstallWindow : Window
    {
        readonly Ui.Frame f = new Ui.Frame("Uninstall", "Nimbus Server " + Program.Version);
        readonly string installDir;
        readonly CheckBox removeWs, removeAdk;
        readonly Dictionary<string, object> cfg;
        string stage = "ask", error;
        readonly TextBox log = Ui.Log(140);

        public UninstallWindow(string installDir, Dictionary<string, object> cfg)
        {
            this.installDir = installDir; this.cfg = cfg;
            Title = "Uninstall Nimbus Server"; Content = f.Root; Width = 900; Height = 620; MinWidth = 760; MinHeight = 520;
            WindowStartupLocation = WindowStartupLocation.CenterScreen; FontFamily = Ui.Body; Background = Ui.Win; UseLayoutRounding = true;
            removeWs = Ui.Check("Also remove the workspace", "Builds and logs in " + Json.Str(cfg, "workspace") + ". Leave it to keep them.", false);
            removeAdk = Ui.Check("Also remove the Windows ADK and WinPE add-on", "Setup installed them for Nimbus Server. Leave them if another tool uses them.", false);
            Show2();
        }

        void Show2()
        {
            f.RailItems.Children.Clear();
            f.RailItems.Children.Add(Ui.RailItem(1, "Remove", stage == "ask" ? "now" : "done"));
            f.RailItems.Children.Add(Ui.RailItem(2, "Done", stage == "done" ? "now" : "wait"));
            var p = new StackPanel();
            if (stage == "ask")
            {
                p.Children.Add(Ui.Heading("Remove Nimbus Server"));
                p.Children.Add(Ui.Lead("This stops and removes the Nimbus Server service, the program, and its settings and sign-ins on this server. Boot images in Azure and their records in ServiceNow stay."));
                Ui.Add(p, removeWs);
                if (Json.Bool(cfg, "installed", "adkPair")) Ui.Add(p, removeAdk);
                f.ActionsLeft.Children.Clear(); f.ActionsLeft.Children.Add(Ui.Btn("Cancel", "Btn", (s, e) => Close()));
                f.SetActions(Ui.Btn("Remove", "Primary", (s, e) => Run()));
            }
            else
            {
                p.Children.Add(Ui.Heading(stage == "busy" ? "Removing" : error != null ? "Something was left" : "Nimbus Server is removed"));
                if (error != null) p.Children.Add(Ui.Note(error));
                Ui.Add(p, log);
                f.ActionsLeft.Children.Clear();
                var close = Ui.Btn("Close", "Primary", (s, e) => Close()); close.IsEnabled = stage != "busy";
                f.SetActions(close);
            }
            f.Pane.Content = p;
        }

        async void Run()
        {
            stage = "busy"; Show2();
            var r = await Ps.RunAsync("uninstall", Json.Obj("removeWorkspace", removeWs.IsChecked == true, "removeAdk", removeAdk.IsChecked == true),
                l => Dispatcher.BeginInvoke(new Action(() => log.AppendText(l + "\r\n"))),
                pr => Dispatcher.BeginInvoke(new Action(() => log.AppendText(Json.Str(pr, "detail") + "\r\n"))));
            if (r.Ok) Uninstall.RemoveFolder(installDir);
            error = r.Ok ? (Directory.Exists(installDir) ? "Windows would not remove " + installDir + " yet; it goes at the next restart." : null) : r.Error;
            stage = "done"; Show2();
        }
    }

    // /render <dir>: every Setup page and the console as PNGs, drawn off screen with sample content.
    public static class Render
    {
        public static void All(string dir)
        {
            Directory.CreateDirectory(dir);
            for (int i = 0; i < 7; i++)
            {
                var w = new SetupWindow();
                w.Demo(i);
                Save((FrameworkElement)w.Content, Path.Combine(dir, "setup-" + (i + 1) + ".png"), w);
            }
            var demo = Json.Obj("updated", DateTime.UtcNow.ToString("o"), "demoService", "Running",
                "channel", Json.Obj("ok", true, "checked", DateTime.UtcNow.AddSeconds(-20).ToString("o"), "text", "1 waiting"),
                "adk", Json.Obj("adk", "10.1.26100.2454", "winpeAddon", "10.1.26100.2454", "state", "ok"),
                "azure", Json.Obj("auth", "sas", "links", new object[] {
                    Json.Obj("container", "media", "state", "warn", "daysLeft", 9, "expires", DateTime.UtcNow.AddDays(9.5).ToString("o"), "text", "The SAS URL for boot media expires in 9 days (" + DateTime.Now.AddDays(9.5).ToString("MMM d, yyyy") + "). Run Setup and paste a new one before then."),
                    Json.Obj("container", "requests", "state", "ok", "daysLeft", 80, "expires", DateTime.UtcNow.AddDays(80).ToString("o"), "text", "valid") }),
                "current", Json.Obj("title", "Build boot media"),
                "bootImages", new object[] {
                    Json.Obj("version", "0.6.2", "state", "waiting-approval", "built", DateTime.UtcNow.AddMinutes(-3).ToString("o"), "signings", new object[] { "2023", "2011" }, "isoBytes", 642682880L),
                    Json.Obj("version", "0.6.1", "state", "active", "built", DateTime.UtcNow.AddHours(-20).ToString("o"), "signings", new object[] { "2023", "2011" }, "isoBytes", 642682880L) },
                "requests", new object[] {
                    Json.Obj("number", "NBR1004", "title", "Build boot media", "requestedBy", "Sam Ortiz", "updated", DateTime.UtcNow.AddMinutes(-1).ToString("o"), "state", "running"),
                    Json.Obj("number", "NBR1003", "title", "Publish the engine", "requestedBy", "Nick", "updated", DateTime.UtcNow.AddMinutes(-40).ToString("o"), "state", "done") },
                "activity", new object[] { "13:58:10  Engine 0.7.0 published (4 files, hashes checked)", "14:16:41  Nimbus Boot 0.6.2 uploaded to nimbus-media", "14:18:02  Request from Sam Ortiz: NBR1004 (Build boot media)" });
            var c = new ConsoleWindow(demo);
            Save((FrameworkElement)c.Content, Path.Combine(dir, "console.png"), c);
        }

        static void Save(FrameworkElement root, string file, Window owner)
        {
            owner.Content = null;
            var size = new Size(1060, 740);
            root.Measure(size); root.Arrange(new Rect(size)); root.UpdateLayout();
            // The star band draws on SizeChanged, which a detached element only gets on arrange.
            root.Dispatcher.Invoke(() => { }, System.Windows.Threading.DispatcherPriority.Render);
            root.Measure(size); root.Arrange(new Rect(size)); root.UpdateLayout();
            var bmp = new RenderTargetBitmap(1060, 740, 96, 96, PixelFormats.Pbgra32);
            bmp.Render(root);
            var enc = new PngBitmapEncoder();
            enc.Frames.Add(BitmapFrame.Create(bmp));
            using (var s = File.Create(file)) enc.Save(s);
        }
    }
}
