using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.ServiceProcess;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;

namespace Nimbus.Server
{
    // The console: what the service is doing, read from <workspace>\state.json (the worker writes
    // it every turn), and the few actions an admin needs here. Everything else lives in ServiceNow.
    public sealed class ConsoleWindow : Window
    {
        static readonly string[] Nav = { "Overview", "Boot images", "Requests", "Engine", "Logs", "Settings", "What's New" };
        readonly Ui.Frame f = new Ui.Frame("Server console", "Nimbus Server " + Program.Version, 200);
        Dictionary<string, object> cfg;
        readonly string ws;
        Dictionary<string, object> state;
        string page = "Overview", notice;
        readonly DispatcherTimer timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };

        public ConsoleWindow(Dictionary<string, object> demoState = null)
        {
            Title = "Nimbus Server";
            Content = f.Root; Width = 1060; Height = 740; MinWidth = 860; MinHeight = 600;
            WindowStartupLocation = WindowStartupLocation.CenterScreen; FontFamily = Ui.Body; Background = Ui.Win; UseLayoutRounding = true;
            cfg = Paths.ReadConfig() ?? new Dictionary<string, object>();
            Ps.AppDir = Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "app");
            ws = Json.Str(cfg, "workspace");
            state = demoState;
            OpenWhatsNewAfterUpdate();
            Refresh();
            if (demoState == null) { timer.Tick += (s, e) => Refresh(); timer.Start(); }
        }

        string ServiceStatus()
        {
            try { using (var sc = new ServiceController("NimbusServer")) return sc.Status.ToString(); }
            catch { return state != null && Json.Str(state, "demoService") is string d && d.Length > 0 ? d : "Not installed"; }
        }

        void Refresh()
        {
            if (timer.IsEnabled || state == null)
            {
                try { var f2 = Path.Combine(ws, "state.json"); state = File.Exists(f2) ? (Dictionary<string, object>)Json.Parse(File.ReadAllText(f2)) : new Dictionary<string, object>(); }
                catch { /* the worker may be swapping the file in; next tick */ }
            }
            var svc = ServiceStatus();
            f.RailFoot.Text = "Nimbus Server " + Program.Version + "\nService " + svc.ToLowerInvariant();
            f.RailItems.Children.Clear();
            for (int i = 0; i < Nav.Length; i++)
            {
                var name = Nav[i];
                f.RailItems.Children.Add(Ui.RailItem(i + 1, name, name == page ? "now" : "open", (s, e) => { page = name; notice = null; Refresh(); }));
            }
            var p = new StackPanel();
            switch (page)
            {
                case "Overview": Overview(p, svc); break;
                case "Boot images": BootImages(p); break;
                case "Requests": Requests(p); break;
                case "Engine": Engine(p); break;
                case "Logs": Logs(p); break;
                case "What's New": WhatsNew(p); break;
                default: Settings(p, svc); break;
            }
            if (notice != null) p.Children.Insert(1, Ui.Note(notice));
            var offset = f.Scroll.VerticalOffset;
            f.Pane.Content = p;
            f.Scroll.ScrollToVerticalOffset(offset);
            f.ActionsLeft.Children.Clear();
            var updated = Json.Str(state, "updated");
            f.ActionsLeft.Children.Add(Ui.Text(updated.Length > 0 ? "Last word from the service: " + Ui.When(updated) : "The service has not reported yet", 12, Ui.Muted));
            f.SetActions(Ui.Btn("Close", "Btn", (s, e) => Close()));
        }

        UIElement Health(string text, string kind)
        {
            var sp = new StackPanel { Orientation = Orientation.Horizontal };
            sp.Children.Add(new System.Windows.Shapes.Ellipse { Width = 8, Height = 8, Margin = new Thickness(0, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center,
                Fill = kind == "ok" ? Ui.Ok : kind == "warn" ? Ui.Warn : kind == "run" ? Ui.Accent : Ui.Fail });
            sp.Children.Add(Ui.Text(text, 12.5, Ui.Ink, null, false));
            return new Border { BorderBrush = Ui.Line, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(99), Padding = new Thickness(12, 6, 12, 6), Margin = new Thickness(0, 0, 10, 10), Child = sp };
        }

        void Overview(StackPanel p, string svc)
        {
            p.Children.Add(Ui.Heading("Overview"));
            var health = new WrapPanel { Margin = new Thickness(0, 6, 0, 8) };
            health.Children.Add(Health("Service " + svc.ToLowerInvariant(), svc == "Running" ? "ok" : "fail"));
            // ServiceNow's requests, read from the requests container (this server never calls ServiceNow).
            var ch = Json.Get(state, "channel");
            health.Children.Add(Health(ch == null ? "Requests not checked yet" : Json.Bool(ch, "ok") ? "Requests checked " + Ui.When(Json.Str(ch, "checked")) : "Requests not reachable",
                ch == null ? "warn" : Json.Bool(ch, "ok") ? "ok" : "fail"));
            var adk = Json.Get(state, "adk");
            if (adk != null) health.Children.Add(Health(Json.Str(adk, "state") == "ok" ? "ADK and WinPE " + Json.Str(adk, "adk") + " match" : "ADK " + Json.Str(adk, "adk") + ", WinPE " + Json.Str(adk, "winpeAddon"), Json.Str(adk, "state") == "ok" ? "ok" : Json.Str(adk, "state") == "warn" ? "warn" : "fail"));
            // SAS links: the earliest expiry, amber two weeks before, red once one cannot be used.
            var links = Json.List(state, "azure", "links").ToList();
            var worst = links.FirstOrDefault(l => Json.Str(l, "state") == "fail") ?? links.FirstOrDefault(l => Json.Str(l, "state") == "warn");
            if (links.Count > 0)
            {
                var soonest = links.Where(l => Json.Str(l, "daysLeft").Length > 0).OrderBy(l => int.Parse(Json.Str(l, "daysLeft"))).FirstOrDefault();
                var label = worst != null && Json.Str(worst, "state") == "fail" ? "SAS link cannot be used"
                    : soonest == null ? "SAS links" : Json.Str(soonest, "state") == "warn" ? "SAS link expires in " + Json.Str(soonest, "daysLeft") + " days"
                    : "SAS links valid until " + Ui.Day(Json.Str(soonest, "expires"));
                health.Children.Add(Health(label, worst == null ? "ok" : Json.Str(worst, "state") == "warn" ? "warn" : "fail"));
            }
            // Updates: installing, did not install (rolled back), available, check failing, or up to date.
            var up = Json.Get(state, "update");
            var last = Json.Get(up, "last");
            var lastState = Json.Str(last, "state");
            if (lastState == "applying") health.Children.Add(Health("Updating to " + Json.Str(last, "to"), "run"));
            else if (lastState == "rolled-back" || lastState == "failed") health.Children.Add(Health("Update " + Json.Str(last, "to") + " Did Not Install", "fail"));
            else if (Json.Str(up, "available").Length > 0) health.Children.Add(Health("Update " + Json.Str(up, "available") + " Available", "warn"));
            else if (Json.Str(up, "error").Length > 0) health.Children.Add(Health("Update Check Failed", "warn"));
            else if (Json.Str(up, "checked").Length > 0) health.Children.Add(Health("Up to Date", "ok"));
            var cur = Json.Get(state, "current");
            if (cur != null) health.Children.Add(Health("Working: " + Json.Str(cur, "title"), "run"));
            p.Children.Add(health);
            if (ch != null && !Json.Bool(ch, "ok")) p.Children.Add(Ui.Note("The requests container: " + Json.Str(ch, "text")));
            if (lastState == "rolled-back" || lastState == "failed") p.Children.Add(Ui.Note(Json.Str(last, "message")));
            else if (Json.Str(up, "error").Length > 0) p.Children.Add(Ui.Note("Update check: " + Json.Str(up, "error")));
            foreach (var l in links.Where(l => Json.Str(l, "state") != "ok")) p.Children.Add(Ui.Note(Json.Str(l, "text") + (Json.Str(l, "state") == "fail" ? " Run Setup again and paste a new link; it keeps everything else." : "")));

            var grid = new Grid { Margin = new Thickness(0, 10, 0, 0) };
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1.4, GridUnitType.Star) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(18) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            grid.Children.Add(CardWith("Boot images", null, ImagesTable(4)));
            var right = CardWith("Requests", null, RequestList(4));
            Grid.SetColumn(right, 2); grid.Children.Add(right);
            p.Children.Add(grid);
            var act = Ui.Log(170);
            act.Text = string.Join("\r\n", Json.List(state, "activity").Select(x => x.ToString()).Reverse().Take(14));
            var actCard = CardWith("Recent activity", null, act);
            actCard.Margin = new Thickness(0, 18, 0, 0);
            p.Children.Add(actCard);
        }

        Border CardWith(string title, UIElement action, UIElement body)
        {
            var sp = new StackPanel();
            var head = new Grid { Margin = new Thickness(0, 0, 0, 10) };
            head.ColumnDefinitions.Add(new ColumnDefinition()); head.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            var t = Ui.Text(title, 14, Ui.Ink, FontWeights.SemiBold); t.FontFamily = Ui.Display; t.VerticalAlignment = VerticalAlignment.Center;
            head.Children.Add(t);
            if (action != null) { Grid.SetColumn(action, 1); head.Children.Add(action); }
            sp.Children.Add(head); sp.Children.Add(body);
            return Ui.Card(sp);
        }

        // ServiceNow's boot images, with what this server still has locally.
        UIElement ImagesTable(int max)
        {
            var sn = Json.List(state, "bootImages").ToList();
            var local = Json.List(state, "builds").ToDictionary(b => Json.Str(b, "version"), b => b);
            var versions = sn.Select(b => Json.Str(b, "version")).Concat(local.Keys).Distinct()
                .OrderByDescending(v => Version.TryParse(v, out var x) ? x : new Version(0, 0)).Take(max).ToList();
            if (versions.Count == 0) return Ui.Text("No boot images yet. Ask for one in ServiceNow (Build boot media).", 13, Ui.Muted);
            var g = new Grid();
            string[] heads = { "VERSION", "BUILT", "SIZE", "STICKS", "SERVICENOW" };
            foreach (var _ in heads) g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.ColumnDefinitions[4].Width = new GridLength(1, GridUnitType.Star);
            g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            for (int c = 0; c < heads.Length; c++) Cell(g, 0, c, Ui.Text(heads[c], 11.5, Ui.Muted, FontWeights.SemiBold, false));
            int r = 1;
            foreach (var v in versions)
            {
                g.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
                var s = sn.FirstOrDefault(b => Json.Str(b, "version") == v);
                local.TryGetValue(v, out var l);
                var built = Json.Str(s ?? l, "built");
                long size = long.TryParse(Json.Str(l ?? s, l != null ? "isoBytes" : "isoBytes"), out var n) ? n : 0;
                var sticks = string.Join(", ", Json.List(s ?? l, "signings").Select(x => x.ToString()));
                var st = s == null ? "" : Json.Str(s, "state");
                Cell(g, r, 0, Ui.Text(v, 13, Ui.Ink, null, false));
                Cell(g, r, 1, Ui.Text(Ui.When(built), 13, Ui.Ink, null, false));
                Cell(g, r, 2, Ui.Text(size > 0 ? Ui.Size(size) : "", 13, Ui.Ink, null, false));
                Cell(g, r, 3, Ui.Text(sticks, 13, Ui.Ink, null, false));
                Cell(g, r, 4, s == null ? Ui.Chip("Uploaded", "will") : Ui.Chip(st == "active" ? "Active" : st == "previous" ? "Previous" : st == "retired" ? "Retired" : "Needs approval", st == "active" ? "ok" : st == "retired" ? "warn" : "will"));
                r++;
            }
            return g;
        }
        static void Cell(Grid g, int r, int c, FrameworkElement e) { e.Margin = new Thickness(0, r == 0 ? 0 : 7, 16, 7); e.HorizontalAlignment = HorizontalAlignment.Left; Grid.SetRow(e, r); Grid.SetColumn(e, c); g.Children.Add(e); }

        UIElement RequestList(int max)
        {
            var reqs = Json.List(state, "requests").Take(max).ToList();
            if (reqs.Count == 0) return Ui.Text("No requests yet.", 13, Ui.Muted);
            var sp = new StackPanel();
            foreach (var q in reqs)
            {
                var g = new Grid { Margin = new Thickness(0, 0, 0, 10) };
                g.ColumnDefinitions.Add(new ColumnDefinition()); g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
                var left = new StackPanel();
                left.Children.Add(Ui.Text((Json.Str(q, "number") is string num && num.Length > 0 ? num + "  " : "") + Json.Str(q, "title"), 13));
                left.Children.Add(Ui.Text(Json.Str(q, "requestedBy") + ", " + Ui.When(Json.Str(q, "updated")) + (Json.Str(q, "state") == "failed" ? ": " + Json.Str(q, "message") : ""), 12, Json.Str(q, "state") == "failed" ? Ui.Fail : Ui.Muted));
                g.Children.Add(left);
                var st = Json.Str(q, "state");
                var chip = Ui.Chip(st == "done" ? "Done" : st == "failed" ? "Failed" : st == "running" ? "Working" : "Waiting", st == "done" ? "ok" : st == "failed" ? "fail" : "will");
                Grid.SetColumn(chip, 1); chip.Margin = new Thickness(10, 0, 0, 0); chip.VerticalAlignment = VerticalAlignment.Top;
                g.Children.Add(chip);
                sp.Children.Add(g);
            }
            return sp;
        }

        void BootImages(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Boot images"));
            p.Children.Add(Ui.Lead("Every build makes a 2023 stick and, unless turned off in Setup, a 2011 stick for devices without the 2023 certificate. New boot images are asked for in ServiceNow, and an admin approves each one there before devices use it."));
            p.Children.Add(CardWith("All boot images", null, ImagesTable(50)));
            var open = Ui.Btn("Open the builds folder", "Mini", (s, e) => OpenFolder(Path.Combine(ws, "Builds")));
            open.HorizontalAlignment = HorizontalAlignment.Left; open.Margin = new Thickness(0, 14, 0, 0);
            p.Children.Add(open);
        }

        void Requests(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Requests"));
            p.Children.Add(Ui.Lead("The requests ServiceNow left in Azure, newest first. A refused or failed request says why, and ServiceNow reads the same in its result."));
            p.Children.Add(Ui.Card(RequestList(30)));
        }

        void Engine(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Engine"));
            string engineVersion = "";
            try { engineVersion = Json.Str(Json.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "app", "engine", "engine.json"))), "version"); } catch { }
            p.Children.Add(Ui.Lead("The imaging engine devices download at the start of every job. This server carries engine " + (engineVersion.Length > 0 ? engineVersion : "(unknown)") +
                "; publishing uploads it with a manifest whose SHA-256 ServiceNow pins. Ask for a release in ServiceNow. A published version never changes."));
            var engines = Json.List(state, "engines").ToList();
            UIElement body = engines.Count == 0 ? (UIElement)Ui.Text("Not published from this server yet.", 13, Ui.Muted)
                : Ui.List(engines.Select(e => Ui.Row("Engine " + Json.Str(e, "version"), "Published " + Ui.When(Json.Str(e, "published")) + ", manifest SHA-256 " + Json.Str(e, "manifestSha256"), null, "will", "Needs approval")));
            p.Children.Add(CardWith("Published", null, body));
        }

        // What changed in each version (release-notes.json in the kit; Nick: notes with every update).
        static List<object> ReleaseNotes()
        {
            try
            {
                var path = Path.Combine(Path.GetDirectoryName(Paths.SelfExe), "app", "server", "release-notes.json");
                if (File.Exists(path) && Json.Parse(File.ReadAllText(path)) is object[] a) return a.ToList();
            }
            catch { }
            return new List<object>();
        }

        string UpdatedFrom()
        {
            var last = Json.Get(state, "update", "last");
            return Json.Str(last, "state") == "done" && Json.Str(last, "to") == Program.Version ? Json.Str(last, "from") : "";
        }

        void OpenWhatsNewAfterUpdate()
        {
            try
            {
                if (state == null) { var f2 = Path.Combine(ws, "state.json"); if (File.Exists(f2)) state = (Dictionary<string, object>)Json.Parse(File.ReadAllText(f2)); }
                var seen = Path.Combine(ws, "whatsnew-seen.txt");
                if (UpdatedFrom().Length == 0 || (File.Exists(seen) && File.ReadAllText(seen).Trim() == Program.Version)) return;
                page = "What's New";
                File.WriteAllText(seen, Program.Version);
            }
            catch { }
        }

        void WhatsNew(StackPanel p)
        {
            p.Children.Add(Ui.Heading("What's New"));
            var from = UpdatedFrom();
            p.Children.Add(Ui.Lead(from.Length > 0 ? "Updated from " + from + " to " + Program.Version + ". Here is what changed." : "What changed in each version of Nimbus Server. This is " + Program.Version + "."));
            var notes = ReleaseNotes();
            if (notes.Count == 0) { p.Children.Add(Ui.Text("This version has no notes.", 13, Ui.Muted)); return; }
            Version fromV = null; Version.TryParse(from, out fromV);
            foreach (var n in notes.Take(15))
            {
                var ver = Json.Str(n, "version");
                var body = new StackPanel();
                var title = Ui.Text(Json.Str(n, "title"), 14, Ui.Ink, FontWeights.SemiBold); title.Margin = new Thickness(0, 0, 0, 8);
                body.Children.Add(title);
                foreach (var c in Json.List(n, "changes"))
                {
                    var t = Ui.Text("\u2022  " + Convert.ToString(c), 13, Ui.Muted); t.Margin = new Thickness(0, 0, 0, 6); t.LineHeight = 19;
                    body.Children.Add(t);
                }
                Version v; bool isNew = fromV != null && Version.TryParse(ver, out v) && v > fromV;
                var card = CardWith("Version " + ver + (Json.Str(n, "date").Length > 0 ? ", " + Json.Str(n, "date") : "") + (isNew ? "  (new)" : ""), null, body);
                card.Margin = new Thickness(0, 0, 0, 14);
                p.Children.Add(card);
            }
        }

        void Logs(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Logs"));
            var dir = Path.Combine(ws, "Logs");
            var files = Directory.Exists(dir) ? new DirectoryInfo(dir).GetFiles().OrderByDescending(x => x.LastWriteTime).Take(12).ToList() : new List<FileInfo>();
            p.Children.Add(Ui.Lead("Kept for " + Json.Str(cfg, "service", "logDays") + " days in " + dir + ". Sign-ins never appear in them."));
            var latest = files.FirstOrDefault(x => x.Name.StartsWith("worker-"));
            if (latest != null)
            {
                var box = Ui.Log(260);
                try { using (var s = new FileStream(latest.FullName, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) using (var rd = new StreamReader(s)) box.Text = string.Join("\r\n", rd.ReadToEnd().Split('\n').Reverse().Take(60).Reverse()); }
                catch (Exception e) { box.Text = e.Message; }
                box.Loaded += (s, e) => box.ScrollToEnd();
                p.Children.Add(CardWith(latest.Name, Ui.Btn("Open the folder", "Mini", (s, e) => OpenFolder(dir)), box));
            }
            if (files.Count > 0) { var l = Ui.List(files.Select(x => Ui.Row(x.Name, Ui.When(x.LastWriteTimeUtc.ToString("o")), Ui.Size(x.Length)))); l.Margin = new Thickness(0, 16, 0, 0); p.Children.Add(l); }
        }

        void Settings(StackPanel p, string svc)
        {
            p.Children.Add(Ui.Heading("Settings"));
            p.Children.Add(Ui.Lead("To change a connection, a sign-in or the service account, run Setup again: it keeps everything you do not change."));
            var rows = new List<UIElement>
            {
                Ui.Row("ServiceNow's requests", "Read from " + Json.Str(cfg, "azure", "requestsContainer") + "; each one is checked against ServiceNow's certificate (thumbprint " + Json.Str(cfg, "requests", "thumbprint") + ")"),
                Ui.Row("Azure storage", (Json.Str(cfg, "azure", "auth") == "sas" ? "SAS URLs" + string.Concat(Json.List(state, "azure", "links").Select(l => ", " + Json.Str(l, "container") + " until " + Ui.Day(Json.Str(l, "expires")))) : Json.Str(cfg, "azure", "account") + ", " + (Json.Str(cfg, "azure", "auth") == "app" ? "app registration" : "managed identity")) + "; containers " + Json.Str(cfg, "azure", "mediaContainer") + " and " + Json.Str(cfg, "azure", "requestsContainer")),
                Ui.Row("Boot media", "Secure Boot " + string.Join(" and ", Json.List(cfg, "boot", "signings").Select(x => x.ToString())) + "; wired drivers " + (Json.Bool(cfg, "boot", "wiredDrivers") ? "on" : "off") + "; keeps the last " + Json.Str(cfg, "boot", "keepImages")),
                Ui.Row("Service", "Runs as " + Json.Str(cfg, "service", "account") + ", checks ServiceNow every " + Json.Str(cfg, "service", "pollSeconds") + " s", null, svc == "Running" ? "ok" : "fail", svc),
                Ui.Row("Workspace", ws),
                Ui.Row("Installed in", Json.Str(cfg, "installDir")),
            };
            p.Children.Add(Ui.List(rows));
            var sp = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 14, 0, 0) };
            sp.Children.Add(Ui.Btn("Restart the service", "Mini", (s, e) => RestartService()));
            var cfgBtn = Ui.Btn("Open the settings folder", "Mini", (s, e) => OpenFolder(Paths.ConfigDir)); cfgBtn.Margin = new Thickness(10, 0, 0, 0);
            sp.Children.Add(cfgBtn);
            var change = Ui.Btn("Change Settings", "Mini", (s, e) => { try { Process.Start(new ProcessStartInfo(Paths.SelfExe, "/setup") { UseShellExecute = true }); } catch (Exception ex) { notice = ex.Message; Refresh(); } });
            change.Margin = new Thickness(10, 0, 0, 0);
            sp.Children.Add(change);
            p.Children.Add(sp);
            Updates(p);
        }

        void Updates(StackPanel p)
        {
            var g = Ui.Group("Updates"); g.Margin = new Thickness(0, 22, 0, 14);
            p.Children.Add(g);
            var mode = Json.Str(cfg, "update", "mode"); if (mode.Length == 0) mode = "automatic";
            var seg = new Ui.Seg(new[] { "Automatic at Night", "Notify Only", "Off" }, mode == "notify" ? 1 : mode == "off" ? 2 : 0);
            seg.Changed += k => SetUpdateMode(k == 1 ? "notify" : k == 2 ? "off" : "automatic");
            p.Children.Add(Ui.Field("Install Updates", seg.View, "Automatic installs new signed releases between 1 and 5 AM, never during a build, and puts the previous version back if the new one does not start."));
            var up = Json.Get(state, "update");
            var text = "This is Nimbus Server " + Program.Version + ". ";
            text += Json.Str(up, "available").Length > 0 ? "Version " + Json.Str(up, "available") + " is available. "
                : Json.Str(up, "checked").Length > 0 ? "It is up to date (checked " + Ui.When(Json.Str(up, "checked")) + "). " : "It has not checked for updates yet. ";
            if (Json.Str(up, "tokenExpires").Length > 0) text += "The GitHub token expires " + Ui.Day(Json.Str(up, "tokenExpires")) + ". ";
            if (Json.Str(Json.Get(up, "last"), "message").Length > 0) text += "Last update: " + Json.Str(Json.Get(up, "last"), "message");
            p.Children.Add(Ui.Text(text.Trim(), 13, Ui.Muted));
            var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 10, 0, 0) };
            row.Children.Add(Ui.Btn("Check Now", "Mini", (s, e) => RunUpdate("update-check")));
            var now = Ui.Btn("Update Now", "Mini", (s, e) => RunUpdate("update-now")); now.Margin = new Thickness(10, 0, 0, 0);
            row.Children.Add(now);
            p.Children.Add(row);
        }

        async void RunUpdate(string task)
        {
            notice = task == "update-now" ? "Checking GitHub, then downloading, checking and installing the newest signed release..." : "Checking GitHub for a newer release...";
            Refresh();
            var r = await Ps.RunAsync(task, new Dictionary<string, object>());
            notice = r.Ok ? Json.Str(r.Result, "text") : "Update: " + r.Error;
            Refresh();
        }

        async void SetUpdateMode(string mode)
        {
            var r = await Ps.RunAsync("set-update", Json.Obj("mode", mode));
            notice = r.Ok ? Json.Str(r.Result, "text") + "." : "Could not change the update setting: " + r.Error;
            cfg = Paths.ReadConfig() ?? cfg;
            Refresh();
        }

        void RestartService()
        {
            try
            {
                using (var sc = new ServiceController("NimbusServer"))
                {
                    if (sc.Status != ServiceControllerStatus.Stopped) { sc.Stop(); sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromMinutes(3)); }
                    sc.Start(); sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromMinutes(1));
                }
                notice = "The service restarted.";
            }
            catch (Exception e) { notice = "Could not restart the service: " + e.Message; }
            Refresh();
        }

        static void OpenFolder(string dir) { if (Directory.Exists(dir)) Process.Start(new ProcessStartInfo("explorer.exe", "\"" + dir + "\"") { UseShellExecute = true }); }
    }
}
