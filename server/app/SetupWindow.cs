using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Globalization;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace Nimbus.Server
{
    // Setup: Welcome, Requirements, Connections, Boot media, Service, Install, Finish. Nothing on the
    // server changes before Install. Running it again on an installed server updates it and keeps
    // every setting and sign-in not changed here.
    public sealed class SetupWindow : Window
    {
        static readonly string[] Steps = { "Welcome", "Requirements", "Connections", "Boot media", "Service", "Install", "Finish" };
        static readonly (string id, string text)[] Tasks =
        {
            ("download", "Download the Windows ADK and WinPE add-on from Microsoft"), ("adk", "Install the ADK Deployment Tools"), ("winpe", "Install the Windows PE add-on"),
            ("osd", "Install the OSD module"), ("files", "Install Nimbus Server, save its settings, trust ServiceNow's certificate"), ("template", "Build the boot image template"),
            ("service", "Register and start the Nimbus Server service"),
        };

        readonly Ui.Frame f = new Ui.Frame("Server setup", "Nimbus Server " + Program.Version + "\nUnsigned test build");
        readonly Dictionary<string, object> existing = Paths.ReadConfig();
        int at, reached;

        // Welcome
        readonly TextBox installDir, workspace;
        // Requirements
        List<object> reqRows; bool reqLoading, reqFail; string reqError;
        readonly CheckBox replaceAdk = Ui.Check("Replace the Windows ADK and WinPE add-on on this server", "Setup removes the pair listed above with its own uninstaller and installs the pinned pair. Leave this off to stop here.", false);
        bool NeedsReplace => reqRows != null && reqRows.Any(x => Json.Str(x, "confirm") == "replaceAdk");
        // Connections
        readonly TextBox azAccount, azMedia, azReq, azTenant, azAppClient, signingCert;
        readonly PasswordBox azAppSecret = Ui.Secret(), azMediaSas = Ui.Secret(), azReqSas = Ui.Secret();
        readonly Ui.Seg azAuth;
        string azResult; bool? azOk;
        // An update: what is stored already (which sign-ins, each SAS link's expiry; never a value),
        // so nothing looks forgotten, and the stored connection is tested again by itself.
        Dictionary<string, object> stored; bool autoTested;
        // Boot media
        readonly Ui.Seg signings, keep;
        readonly CheckBox wired;
        // Service
        readonly Ui.Seg acctMode, poll, logDays, updMode;
        readonly PasswordBox ghToken = Ui.Secret();
        readonly TextBox account;
        readonly PasswordBox password = Ui.Secret();
        // Install and Finish
        readonly Dictionary<string, (string state, string detail)> taskState = new Dictionary<string, (string, string)>();
        readonly TextBox log = Ui.Log(150);
        bool installing; string installError; Dictionary<string, object> result;

        public SetupWindow()
        {
            Title = "Nimbus Server Setup " + Program.Version;
            Content = f.Root; Width = 1060; Height = 740; MinWidth = 860; MinHeight = 620;
            WindowStartupLocation = WindowStartupLocation.CenterScreen; FontFamily = Ui.Body; Background = Ui.Win; UseLayoutRounding = true;
            var c = existing;
            string Cfg(string def, params string[] path) => c != null && Json.Str(c, path) is string s && s.Length > 0 ? s : def;
            var defaultWs = DriveInfo.GetDrives().Any(d => d.Name.StartsWith("D", StringComparison.OrdinalIgnoreCase) && d.DriveType == DriveType.Fixed && d.IsReady) ? @"D:\NimbusData" : @"C:\NimbusData";
            installDir = Ui.Input(Cfg(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Nimbus Server"), "installDir"));
            workspace = Ui.Input(Cfg(defaultWs, "workspace"));
            azAccount = Ui.Input(Cfg("", "azure", "account"));
            azMedia = Ui.Input(Cfg("nimbus-media", "azure", "mediaContainer"));
            azReq = Ui.Input(Cfg("nimbus-requests", "azure", "requestsContainer"));
            signingCert = Ui.Input("");
            azTenant = Ui.Input(Cfg("", "azure", "tenantId"));
            azAppClient = Ui.Input(Cfg("", "azure", "clientId"));
            var auth = Cfg("managed-identity", "azure", "auth");
            azAuth = new Ui.Seg(new[] { "This server's managed identity", "App registration", "SAS URLs" }, auth == "app" ? 1 : auth == "sas" ? 2 : 0);
            azAuth.Changed += k => { azOk = null; azResult = null; ShowPage(at); };
            foreach (var t in new[] { azAccount, azMedia, azReq, azTenant, azAppClient, signingCert }) t.TextChanged += (s, e) => { azOk = null; azResult = null; RefreshNext(); };
            foreach (var p in new[] { azAppSecret, azMediaSas, azReqSas }) p.PasswordChanged += (s, e) => { azOk = null; azResult = null; RefreshNext(); };

            var sig = c == null ? new object[] { "2023", "2011" } : Json.List(c, "boot", "signings").ToArray();
            signings = new Ui.Seg(new[] { "2023, plus 2011 for older devices", "2023 only" }, sig.Length == 1 ? 1 : 0);
            keep = new Ui.Seg(new[] { "The last 3 boot images", "The last 5" }, Cfg("3", "boot", "keepImages") == "5" ? 1 : 0);
            wired = Ui.Check("Wired network and storage drivers", "Intel Ethernet and Intel VMD, and Dell's WinPE network and storage pack, each from its maker and checked against its pinned SHA-256", c == null || Json.Bool(c, "boot", "wiredDrivers"));

            var acct = Cfg("LocalSystem", "service", "account");
            acctMode = new Ui.Seg(new[] { "Local System", "A service account" }, acct == "LocalSystem" ? 0 : 1);
            acctMode.Changed += k => ShowPage(at);
            account = Ui.Input(acct == "LocalSystem" ? "" : acct);
            poll = new Ui.Seg(new[] { "Every minute", "Every 5 minutes" }, Cfg("60", "service", "pollSeconds") == "300" ? 1 : 0);
            logDays = new Ui.Seg(new[] { "30 days", "90 days" }, Cfg("30", "service", "logDays") == "90" ? 1 : 0);
            var um = Cfg("automatic", "update", "mode");
            updMode = new Ui.Seg(new[] { "Automatic at Night", "Notify Only", "Off" }, um == "notify" ? 1 : um == "off" ? 2 : 0);
            foreach (var t in Tasks) taskState[t.id] = ("wait", null);
            ShowPage(0);
            if (existing != null) LoadStored();
        }

        async void LoadStored()
        {
            var r = await Ps.RunAsync("stored", Json.Obj());
            if (r.Ok) stored = r.Result;
            if (at == 2 || at == 4) ShowPage(at);
        }
        bool Stored(string key) => stored != null && Json.Bool(stored, key, "stored");
        string SavedHint(string key, string otherwise)
        {
            if (!Stored(key)) return otherwise;
            var until = DateTime.TryParse(Json.Str(stored, key, "expires"), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var d)
                ? ", valid until " + d.ToString("MMM d, yyyy", CultureInfo.InvariantCulture) : "";
            var container = Json.Str(stored, key, "container");
            return "Saved" + (container.Length > 0 ? " for the container " + container : "") + until + ". Leave it empty to keep it; paste a new one only to replace it.";
        }
        bool NothingTyped => azMediaSas.Password.Length == 0 && azReqSas.Password.Length == 0 && azAppSecret.Password.Length == 0 && signingCert.Text.Trim().Length == 0;

        // ---------- settings Setup will save ----------
        int Auth => azAuth.Selected;
        public Dictionary<string, object> BuildConfig()
        {
            var lab = Program.Opt("/lab") ?? (existing != null ? Json.Str(existing, "lab", "trustCertFile") : "");
            var azure = Json.Obj("account", azAccount.Text.Trim(), "mediaContainer", azMedia.Text.Trim(), "requestsContainer", azReq.Text.Trim(),
                "auth", Auth == 1 ? "app" : Auth == 2 ? "sas" : "managed-identity", "tenantId", azTenant.Text.Trim(), "clientId", azAppClient.Text.Trim());
            // Lab endpoints (Azurite, the mock's stand-ins) survive a re-run of Setup.
            foreach (var k in new[] { "endpoint", "authorityHost", "identityEndpoint" }) azure[k] = existing != null ? Json.Str(existing, "azure", k) : "";
            return Json.Obj(
                "installDir", installDir.Text.Trim(), "workspace", workspace.Text.Trim(),
                "azure", azure,
                "requests", existing != null ? Json.Get(existing, "requests") : Json.Obj("signingCert", "", "thumbprint", ""),
                "boot", Json.Obj("signings", signings.Selected == 0 ? new[] { "2023", "2011" } : new[] { "2023" }, "wiredDrivers", wired.IsChecked == true,
                    "keepImages", keep.Selected == 0 ? 3 : 5),
                "update", BuildUpdate(),
                "service", Json.Obj("account", acctMode.Selected == 0 ? "LocalSystem" : account.Text.Trim(), "pollSeconds", poll.Selected == 0 ? 60 : 300, "logDays", logDays.Selected == 0 ? 30 : 90),
                "lab", Json.Obj("trustCertFile", lab),
                "installed", existing != null ? Json.Get(existing, "installed") : Json.Obj("adkPair", false, "osdModule", false));
        }
        Dictionary<string, object> BuildSecrets() => Json.Obj("azureClientSecret", azAppSecret.Password, "mediaSas", azMediaSas.Password, "requestsSas", azReqSas.Password, "githubToken", ghToken.Password);
        Dictionary<string, object> BuildUpdate()
        {
            // Lab settings (repository, tag prefix) survive a re-run of Setup; only the mode is chosen here.
            var u = existing != null && Json.Get(existing, "update") is Dictionary<string, object> eu ? new Dictionary<string, object>(eu) : new Dictionary<string, object>();
            u["mode"] = updMode.Selected == 1 ? "notify" : updMode.Selected == 2 ? "off" : "automatic";
            return u;
        }
        string Trusted => existing != null ? Json.Str(existing, "requests", "thumbprint") : "";

        // ---------- pages ----------
        void ShowPage(int k)
        {
            at = k; reached = Math.Max(reached, k);
            f.RailItems.Children.Clear();
            for (int i = 0; i < Steps.Length; i++)
            {
                int j = i;
                var state = i < at ? "done" : i == at ? "now" : "wait";
                f.RailItems.Children.Add(Ui.RailItem(i + 1, Steps[i], state, (s, e) => { if (j < at && at < 5) ShowPage(j); }));
            }
            var body = new StackPanel();
            switch (Steps[k])
            {
                case "Welcome": Welcome(body); break;
                case "Requirements": Requirements(body); break;
                case "Connections": Connections(body); break;
                case "Boot media": BootMedia(body); break;
                case "Service": Service(body); break;
                case "Install": Install(body); break;
                case "Finish": Finish(body); break;
            }
            f.Pane.Content = body;
            f.Scroll.ScrollToTop();
            f.ActionsLeft.Children.Clear();
            var cancel = Ui.Btn("Cancel", "Btn", (s, e) => Close());
            if (k < 5) f.ActionsLeft.Children.Add(cancel);
            var buttons = new List<Button>();
            if (k > 0 && k < 5) buttons.Add(Ui.Btn("Back", "Btn", (s, e) => ShowPage(at - 1)));
            if (k < 4) { var next = Ui.Btn("Next", "Primary", (s, e) => Next()); next.IsEnabled = CanLeave(k); buttons.Add(next); }
            if (k == 4) { var go = Ui.Btn("Install", "Primary", (s, e) => Next()); go.IsEnabled = CanLeave(k); buttons.Add(go); }
            if (k == 5)
            {
                if (installError != null) { buttons.Add(Ui.Btn("Close", "Btn", (s, e) => Close())); buttons.Add(Ui.Btn("Try again", "Primary", (s, e) => StartInstall())); }
                else { var r = Ui.Btn("Show result", "Primary", (s, e) => ShowPage(6)); r.IsEnabled = result != null; buttons.Add(r); }
            }
            if (k == 6) buttons.Add(Ui.Btn("Open Nimbus Server", "Primary", (s, e) => OpenConsole()));
            f.SetActions(buttons.ToArray());
        }

        bool CanLeave(int k)
        {
            switch (k)
            {
                case 0: return Path.IsPathRooted(installDir.Text.Trim()) && Path.IsPathRooted(workspace.Text.Trim());
                case 1: return reqRows != null && !reqFail && !reqLoading && (!NeedsReplace || replaceAdk.IsChecked == true);
                case 2: return azOk == true;
                case 4: return acctMode.Selected == 0 || (account.Text.Trim().Contains("\\") && (password.Password.Length > 0 || account.Text.Trim().EndsWith("$")));
                default: return true;
            }
        }

        void Next()
        {
            if (!CanLeave(at)) return;
            if (at == 4) { ShowPage(5); StartInstall(); return; }
            ShowPage(at + 1);
            if (at == 1 && reqRows == null && !reqLoading) LoadRequirements();
        }

        void Welcome(StackPanel p)
        {
            var update = existing != null;
            p.Children.Add(Ui.Heading(update ? "Update Nimbus Server" : "Install Nimbus Server"));
            p.Children.Add(Ui.Lead("Nimbus Server builds the Nimbus boot media and publishes it with the Nimbus engine to Azure. It takes the build requests ServiceNow signs and leaves in Azure, and never connects to ServiceNow itself. Setup installs everything below and nothing else." +
                (update ? " Nimbus Server is already installed here: Setup updates it and keeps every setting and sign-in you do not change." : "")));
            p.Children.Add(Ui.List(new[]
            {
                Ui.Row("Windows ADK, Deployment Tools", "From Microsoft, release 10.1.26100 (the setup program is checked against its pinned SHA-256 and Microsoft's signature)", "120 MB"),
                Ui.Row("Windows PE add-on", "The same release as the ADK. A mismatch breaks boot images, so Setup installs them as a pair.", "3.9 GB"),
                Ui.Row("OSD PowerShell module", "Pinned to 26.2.27.1, the version Nimbus is tested with", "48 MB"),
                Ui.Row("Nimbus Server " + Program.Version, "Boot image builder, Azure publisher, the Nimbus Server service and its console", "2 MB"),
            }));
            var g = Ui.Columns(Ui.Field("Install to", installDir), Ui.Field("Workspace for builds", workspace, "Needs about 25 GB. Builds, logs and the last few boot images live here."));
            g.Margin = new Thickness(0, 18, 0, 0);
            p.Children.Add(g);
            installDir.TextChanged += (s, e) => RefreshNext();
            workspace.TextChanged += (s, e) => { reqRows = null; RefreshNext(); };
        }

        void RefreshNext() { foreach (Button b in f.Actions.Children) if ((string)b.Content == "Next" || (string)b.Content == "Install") b.IsEnabled = CanLeave(at); }

        async void LoadRequirements()
        {
            reqLoading = true; reqError = null; ShowPage(at);
            var r = await Ps.RunAsync("requirements", Json.Obj("workspace", workspace.Text.Trim()));
            reqLoading = false;
            if (!r.Ok) { reqError = r.Error; reqRows = null; reqFail = true; }
            else { reqRows = Json.List(r.Result, "rows").ToList(); reqFail = reqRows.Any(x => Json.Str(x, "state") == "fail"); }
            if (at == 1) ShowPage(1);
        }

        void Requirements(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Checking this server"));
            p.Children.Add(Ui.Lead("Everything Setup needs is either here already or will be installed. Nothing on this server changes until you choose Install."));
            if (reqLoading || (reqRows == null && reqError == null)) { p.Children.Add(Ui.List(new[] { Ui.Row("Checking", "Windows, free space, the internet path to Microsoft and the driver makers, the ADK and the OSD module", null, "run", "Checking") })); return; }
            if (reqError != null) { p.Children.Add(Ui.Note("The checks could not run: " + reqError)); p.Children.Add(Again()); return; }
            p.Children.Add(Ui.List(reqRows.Select(x => Ui.Row(Json.Str(x, "name"), Json.Str(x, "detail"), null, Json.Str(x, "state"), Json.Str(x, "chip")))));
            if (NeedsReplace) { replaceAdk.Checked -= ReplaceChanged; replaceAdk.Unchecked -= ReplaceChanged; replaceAdk.Checked += ReplaceChanged; replaceAdk.Unchecked += ReplaceChanged; replaceAdk.Margin = new Thickness(0, 14, 0, 0); Ui.Add(p, replaceAdk); }
            if (reqFail) p.Children.Add(Ui.Note("Setup cannot go on until the rows marked in red are fixed. Fix them, then check again."));
            else p.Children.Add(Ui.Note("Setup installs the ADK and the WinPE add-on as one matching pair. If another tool on this server needs a different ADK, install Nimbus Server on its own server instead."));
            if (reqFail) p.Children.Add(Again());
        }
        Button Again() { var b = Ui.Btn("Check again", "Mini", (s, e) => LoadRequirements()); b.HorizontalAlignment = HorizontalAlignment.Left; b.Margin = new Thickness(0, 12, 0, 0); return b; }

        void Connections(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Connect to Azure"));
            p.Children.Add(Ui.Lead("Nimbus Server never connects to ServiceNow. ServiceNow leaves signed requests in a storage container; this server checks each signature with ServiceNow's public certificate, does the work, uploads the boot media and leaves its results beside the requests. Sign-ins are stored encrypted for this server only." +
                (existing != null ? " Everything here is kept from the installed Nimbus Server, and Setup tests it again by itself. Change only what you want to replace." : "")));
            if (stored != null && !Json.Bool(stored, "readable"))
                p.Children.Add(Ui.Note("Setup could not read the sign-ins stored on this server (" + Json.Str(stored, "error") + "). Paste them again to go on."));
            // An update with nothing typed yet: test what is stored, so Connected shows without asking again.
            if (existing != null && stored != null && !autoTested && azOk == null && azResult == null && NothingTyped && Trusted.Length > 0)
            {
                autoTested = true;
                Dispatcher.BeginInvoke(new Action(TestAzure));
            }
            p.Children.Add(Ui.Group("Azure storage", Status(azOk, "Connected")));
            p.Children.Add(Ui.Field("Sign in to Azure with", azAuth.View, Auth == 0 ? "Recommended: no secret to store or rotate. Works on an Azure VM or a server connected with Azure Arc. The identity needs Storage Blob Data Contributor on both containers."
                : Auth == 1 ? "An app registration with Storage Blob Data Contributor on both containers. Its secret expires: renew it here before it does."
                : "One container SAS URL per container. Test checks what each link allows and when it expires; the console warns two weeks before, and you paste new ones here."));
            if (Auth != 2) p.Children.Add(Ui.Columns(Ui.Field("Storage account", azAccount), Ui.Field("Containers", ContainerFields())));
            if (Auth == 1) p.Children.Add(Ui.Columns(Ui.Field("Tenant ID", azTenant), Ui.Field("Application (client) ID", azAppClient), Ui.Field("Client secret", azAppSecret, SavedHint("azureClientSecret", null))));
            if (Auth == 2) p.Children.Add(Ui.Columns(Ui.Field("SAS URL for boot media", azMediaSas, SavedHint("mediaSas", "Read and write")), Ui.Field("SAS URL for requests", azReqSas, SavedHint("requestsSas", "Read, write and list"))));
            p.Children.Add(Ui.Group("ServiceNow's signing certificate", Trusted.Length > 0 && signingCert.Text.Trim().Length == 0 ? Ui.Chip("Trusted", "ok") : null));
            var pick = new Grid();
            pick.ColumnDefinitions.Add(new ColumnDefinition()); pick.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            pick.Children.Add(Ui.Detach(signingCert));
            var browse = Ui.Btn("Browse", "Mini", (s, e) => PickCertificate()); browse.Margin = new Thickness(10, 0, 0, 0); Grid.SetColumn(browse, 1); pick.Children.Add(browse);
            p.Children.Add(Ui.Field("Certificate file (.cer)", pick, Trusted.Length > 0
                ? "Trusted now: thumbprint " + Trusted + ". Pick a file only to trust a new one."
                : "The public certificate ServiceNow signs requests with. Its private key stays in ServiceNow; a file holding a private key is refused."));
            p.Children.Add(TestRow("Test", azResult, azOk, TestAzure));
        }

        UIElement ContainerFields()
        {
            var g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition()); g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(10) }); g.ColumnDefinitions.Add(new ColumnDefinition());
            g.Children.Add(Ui.Detach(azMedia)); Grid.SetColumn(azReq, 2); g.Children.Add(Ui.Detach(azReq));
            return g;
        }

        static UIElement Status(bool? ok, string okText) => ok == true ? Ui.Chip(okText, "ok") : ok == false ? Ui.Chip("Not connected", "fail") : (UIElement)Ui.Chip("Not tested", "idle");

        UIElement TestRow(string label, string resultText, bool? ok, Action run)
        {
            var sp = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 18) };
            var b = Ui.Btn(label, "Mini", (s, e) => run());
            sp.Children.Add(b);
            if (resultText != null)
            {
                var t = Ui.Text(resultText, 12.5, ok == false ? Ui.Fail : Ui.Muted); t.Margin = new Thickness(12, 0, 0, 0); t.VerticalAlignment = VerticalAlignment.Center; t.MaxWidth = 560;
                sp.Children.Add(t);
            }
            return sp;
        }

        void PickCertificate()
        {
            var d = new Microsoft.Win32.OpenFileDialog { Title = "ServiceNow's signing certificate", Filter = "Certificates (*.cer;*.crt;*.pem)|*.cer;*.crt;*.pem|All files|*.*" };
            if (d.ShowDialog(this) == true) signingCert.Text = d.FileName;
        }

        async void TestAzure()
        {
            if (Trusted.Length == 0 && signingCert.Text.Trim().Length == 0) { azOk = false; azResult = "Pick ServiceNow's signing certificate first."; ShowPage(at); return; }
            azResult = "Checking the links, writing a test file, reading the requests container..."; azOk = null; ShowPage(at);
            var r = await Ps.RunAsync("test-azure", Json.Obj("config", BuildConfig(), "secrets", BuildSecrets(), "signingCertFile", signingCert.Text.Trim()));
            azOk = r.Ok; azResult = r.Ok ? Json.Str(r.Result, "text") : r.Error;
            if (at == 2) ShowPage(2);
        }

        void BootMedia(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Boot media"));
            p.Children.Add(Ui.Lead("What goes into the Nimbus boot image. Every imaging decision stays in the ServiceNow task sequence; these settings only shape the boot image itself."));
            p.Children.Add(Ui.Field("Secure Boot signing", signings.View, "Each build makes a stick signed with the Windows UEFI CA 2023 for current devices, and one signed with the 2011 CA for devices whose firmware has not received the 2023 certificate yet. Every Secure Boot device starts from one of the two."));
            p.Children.Add(Ui.Group("Network in the boot image"));
            Ui.Add(p, wired);
            p.Children.Add(Ui.Group("Keeping it current"));
            p.Children.Add(Ui.Field("Keep in the workspace", keep.View, "Older local copies are removed; Azure and ServiceNow keep every boot image."));
            p.Children.Add(Ui.Note("New boot images are asked for in ServiceNow (Build boot media), and an admin approves each one there before devices use it. This server tells ServiceNow when its ADK or WinPE add-on changes, so a rebuild can be asked for."));
        }

        void Service(StackPanel p)
        {
            p.Children.Add(Ui.Heading("Nimbus Server service"));
            p.Children.Add(Ui.Lead("A Windows service does the work in the background, so nobody needs to stay signed in. It needs to be a local administrator on this server (building boot images uses DISM)."));
            p.Children.Add(Ui.Field("Run as", acctMode.View, acctMode.Selected == 0 ? "This server's own account. Nothing to store." : "For example the account that creates hybrid join files today. A group managed service account (ending in $) needs no password."));
            if (acctMode.Selected == 1)
            {
                account.TextChanged -= AccountChanged; account.TextChanged += AccountChanged;
                password.PasswordChanged -= PasswordChanged; password.PasswordChanged += PasswordChanged;
                p.Children.Add(Ui.Columns(Ui.Field("Account (DOMAIN\\name)", account), Ui.Field("Password", password, "Handed to Windows only; Nimbus Server does not keep it.")));
            }
            p.Children.Add(Ui.Columns(Ui.Field("Check ServiceNow for requests", poll.View), Ui.Field("Keep logs for", logDays.View)));
            p.Children.Add(Ui.Group("Updates"));
            p.Children.Add(Ui.Field("Install Updates", updMode.View, "New Nimbus Server releases come from GitHub, signed with the Nimbus release certificate; anything else is refused. Automatic installs between 1 and 5 AM, never during a build, and puts the previous version back if the new one does not start."));
            p.Children.Add(Ui.Field("GitHub Token", ghToken, Stored("githubToken") ? SavedHint("githubToken", null)
                : "A fine-grained token that can only read the nimbus repository (Contents: read). Choose No expiration if GitHub offers it." +
                  (existing != null && stored != null ? " None is stored yet: without one this server cannot see new versions." : "")));
            p.Children.Add(Ui.Check("Start automatically with Windows", "Automatic (delayed start): it comes back by itself after every restart, and Windows restarts it within a minute if it ever stops.", true, false));
            var cfg = BuildConfig();
            var both = Json.List(cfg, "boot", "signings").Count() == 2;
            p.Children.Add(Ui.Note("Review before you install: Setup installs the ADK pair and the OSD module where they are missing, prepares the boot image template, and starts the service. The service then builds whatever ServiceNow asks for" + (both ? " (each build makes a 2023 and a 2011 stick)" : "") +
                ". About 15 minutes on a new server, most of it downloading from Microsoft."));
        }
        void AccountChanged(object s, TextChangedEventArgs e) => RefreshNext();
        void ReplaceChanged(object s, RoutedEventArgs e) => RefreshNext();
        void PasswordChanged(object s, RoutedEventArgs e) => RefreshNext();

        void Install(StackPanel p)
        {
            p.Children.Add(Ui.Heading(installError != null ? "Setup stopped" : result != null ? "Installed" : "Installing"));
            p.Children.Add(Ui.Lead(installError != null ? "Nothing needs cleaning up by hand: fix the cause below and choose Try again; finished parts are not repeated. The full log is in the workspace's Logs folder."
                : "You can leave this running. If anything fails, Setup stops, keeps the log and leaves nothing you would need to clean up by hand."));
            var list = new StackPanel();
            foreach (var t in Tasks)
            {
                var (state, detail) = taskState[t.id];
                var g = new Grid { Margin = new Thickness(0, 0, 0, 10) };
                g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(30) });
                g.ColumnDefinitions.Add(new ColumnDefinition());
                g.Children.Add(Ui.TaskIcon(state));
                var sp = new StackPanel();
                sp.Children.Add(Ui.Text(t.text, 14, state == "wait" || state == "skip" ? Ui.Faint : Ui.Ink));
                if (!string.IsNullOrEmpty(detail)) sp.Children.Add(Ui.Text(detail, 12, state == "fail" ? Ui.Fail : Ui.Muted));
                if (state == "now") sp.Children.Add(new ProgressBar { IsIndeterminate = true, Height = 4, Margin = new Thickness(0, 6, 0, 0), Foreground = Ui.Accent, Background = Ui.B("#E6EBF4"), BorderThickness = new Thickness(0) });
                Grid.SetColumn(sp, 1);
                g.Children.Add(sp);
                list.Children.Add(g);
            }
            p.Children.Add(list);
            if (installError != null) p.Children.Add(Ui.Note(installError));
            log.Margin = new Thickness(0, 12, 0, 0);
            Ui.Add(p, log);
        }

        async void StartInstall()
        {
            if (installing) return;
            installing = true; installError = null; result = null;
            foreach (var t in Tasks) if (taskState[t.id].state != "done" && taskState[t.id].state != "skip") taskState[t.id] = ("wait", null);
            ShowPage(5);
            var answers = Json.Obj("installDir", installDir.Text.Trim(), "payloadDir", Ps.AppDir, "exePath", Paths.SelfExe, "config", BuildConfig(), "secrets", BuildSecrets(), "signingCertFile", signingCert.Text.Trim(), "replaceAdk", NeedsReplace && replaceAdk.IsChecked == true,
                "servicePassword", acctMode.Selected == 1 ? password.Password : "");
            var r = await Ps.RunAsync("install", answers,
                l => Dispatcher.BeginInvoke(new Action(() => { log.AppendText(l + "\r\n"); log.ScrollToEnd(); })),
                pr => Dispatcher.BeginInvoke(new Action(() =>
                {
                    var id = Json.Str(pr, "task"); var st = Json.Str(pr, "state");
                    if (!taskState.ContainsKey(id)) return;
                    taskState[id] = (st, Json.Str(pr, "detail"));
                    // A task that starts finishes the ones before it that said nothing.
                    if (st == "now") foreach (var t in Tasks.TakeWhile(x => x.id != id)) if (taskState[t.id].state == "wait") taskState[t.id] = ("skip", null);
                    if (at == 5) ShowPage(5);
                })));
            installing = false;
            if (r.Ok) { result = r.Result; foreach (var t in Tasks) if (taskState[t.id].state == "wait" || taskState[t.id].state == "now") taskState[t.id] = ("done", taskState[t.id].detail); }
            else { installError = r.Error; var cur = Tasks.FirstOrDefault(t => taskState[t.id].state == "now"); if (cur.id != null) taskState[cur.id] = ("fail", r.Error); }
            ShowPage(5);
            if (r.Ok) ShowPage(6);
        }

        void Finish(StackPanel p)
        {
            var hero = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 18) };
            hero.Children.Add(new Border { Width = 44, Height = 44, CornerRadius = new CornerRadius(22), Background = Ui.B("#E3F5EC"), Margin = new Thickness(0, 0, 16, 0),
                Child = new System.Windows.Shapes.Path { Data = Geometry.Parse("M13,23 L19.5,29.5 L31,16"), Stroke = Ui.Ok, StrokeThickness = 3, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round } });
            var words = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            words.Children.Add(Ui.Heading("Nimbus Server is installed"));
            words.Children.Add(Ui.Text("The service is running and waiting for requests. In ServiceNow, ask for Build boot media: the service takes it within a minute, and the console shows it.", 14, Ui.Muted));
            hero.Children.Add(words);
            p.Children.Add(hero);
            var rows = new List<(string, string)>
            {
                ("Service", "Running as " + Json.Str(result, "account") + ", checking for requests " + (Json.Str(result, "pollSeconds") == "300" ? "every 5 minutes" : "every minute")),
                ("Requests from", Json.Str(result, "requestsContainer") + (Json.Str(result, "auth") == "sas" ? " (SAS link)" : "")),
                ("Boot media to", Json.Str(result, "mediaContainer")),
                ("ServiceNow's certificate", "Thumbprint " + Json.Str(result, "thumbprint")),
                ("Workspace", Json.Str(result, "workspace")),
            };
            var kv = new Grid();
            kv.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); kv.ColumnDefinitions.Add(new ColumnDefinition());
            for (int i = 0; i < rows.Count; i++)
            {
                kv.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
                var k = Ui.Text(rows[i].Item1, 13.5, Ui.Muted); k.Margin = new Thickness(0, 0, 18, 8);
                var v = Ui.Text(rows[i].Item2, 13.5, Ui.Ink, null, true, rows[i].Item1.StartsWith("ServiceNow") ? Ui.Mono : null);
                Grid.SetRow(k, i); Grid.SetRow(v, i); Grid.SetColumn(v, 1);
                kv.Children.Add(k); kv.Children.Add(v);
            }
            p.Children.Add(kv);
            var arp = new Grid();
            arp.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto }); arp.ColumnDefinitions.Add(new ColumnDefinition());
            arp.Children.Add(new Border { Width = 34, Height = 34, CornerRadius = new CornerRadius(8), Background = new LinearGradientBrush(Ui.C("#050B1D"), Ui.C("#12295A"), 70), Margin = new Thickness(0, 0, 12, 0),
                Child = Ui.Cloud(20, Ui.B("#9CC4FF"), 2.4) });
            var info = new StackPanel();
            info.Children.Add(Ui.Text("Nimbus Server", 14, Ui.Ink, FontWeights.SemiBold));
            info.Children.Add(Ui.Text(Program.Version + "  ·  Nimbus  ·  installed today", 12, Ui.Muted));
            Grid.SetColumn(info, 1); arp.Children.Add(info);
            var card = Ui.Card(arp, new Thickness(14, 12, 14, 12)); card.Margin = new Thickness(0, 18, 0, 0);
            p.Children.Add(card);
            var hint = Ui.Text("It appears in Settings, Apps, Installed apps. Uninstall removes Nimbus Server and asks whether to keep the workspace; boot images in Azure and their records in ServiceNow always stay.", 12, Ui.Muted);
            hint.Margin = new Thickness(0, 8, 0, 0);
            p.Children.Add(hint);
        }

        void OpenConsole()
        {
            var exe = Path.Combine(installDir.Text.Trim(), "NimbusServer.exe");
            if (File.Exists(exe)) Process.Start(new ProcessStartInfo(exe) { UseShellExecute = true });
            Close();
        }

        // For /render: sample content on every page, no server changed.
        public void Demo(int page)
        {
            azAuth.Select(2, false); signingCert.Text = @"C:\Users\nick.admin\Downloads\servicenow-nimbus-signing.cer";
            azOk = true; azResult = "Wrote a test file in nimbus-media and this server's status in nimbus-requests. 1 request waiting. The newest is signed by ServiceNow's certificate. The links are valid until Jan 31, 2027; the console warns two weeks before.";
            reqRows = new List<object>
            {
                Json.Obj("name", "Microsoft Windows Server 2022 Standard", "detail", "Version 10.0.20348, build 20348", "state", "ok", "chip", "Ready"),
                Json.Obj("name", "Running as an administrator", "detail", @"CONTOSO\nick.admin", "state", "ok", "chip", "Ready"),
                Json.Obj("name", "Free space on D:", "detail", "112 GB free, 25 GB needed", "state", "ok", "chip", "Ready"),
                Json.Obj("name", "Internet access to Microsoft and the driver makers", "detail", "go.microsoft.com, download.microsoft.com, the PowerShell Gallery, Dell and Intel downloads", "state", "ok", "chip", "Ready"),
                Json.Obj("name", "Windows ADK and WinPE add-on", "detail", "Not installed: Setup installs the matching pair", "state", "will", "chip", "Will install"),
                Json.Obj("name", "OSD PowerShell module", "detail", "Version 25.10.4 found", "state", "will", "chip", "Will add 26.2.27.1"),
                Json.Obj("name", "Boot image template", "detail", "Not built yet", "state", "will", "chip", "Will build"),
            };
            if (page == 5)
            {
                taskState["download"] = ("done", "Downloaded and checked (Microsoft signature, pinned SHA-256)"); taskState["adk"] = ("done", "Windows ADK installed");
                taskState["winpe"] = ("now", "Installing the WinPE add-on (Microsoft downloads the rest)");
                log.Text = "14:02:11  Setup of Nimbus Server 0.1.0 into C:\\Program Files\\Nimbus Server, workspace D:\\NimbusData\r\n14:02:12  Windows ADK installed\r\n14:02:40  Installing the WinPE add-on\r\n";
            }
            if (page == 6)
                result = Json.Obj("account", "LocalSystem", "pollSeconds", 60, "workspace", @"D:\NimbusData", "requestsContainer", "nimbus-requests", "mediaContainer", "nimbus-media",
                    "auth", "sas", "thumbprint", "3F2A9C61D0B84E7A5C1F09B2E6D4A8C7B1E0F935");
            reached = page;
            ShowPage(page);
        }
    }
}
