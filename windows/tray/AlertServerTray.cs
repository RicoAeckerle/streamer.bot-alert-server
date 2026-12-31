// Alert-Server – Symbol neben der Uhr (Windows, optional).
// Zeigt, ob der Server läuft, öffnet die Verwaltung, startet neu, beendet und weist auf Updates hin.
// Startet bei der Benutzerinstallation auch den Server (unsichtbar). Einstellungen: install.json im selben Ordner.
// Wird beim Build auf GitHub mit dem C#-Compiler von Windows übersetzt (.NET Framework 4.8, C# 5):
//   csc /target:winexe /win32icon:alertserver.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll AlertServerTray.cs
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Alert-Server")]
[assembly: AssemblyProduct("Alert-Server")]
[assembly: AssemblyDescription("Alert-Server für Streamer.bot – Symbol neben der Uhr")]
[assembly: AssemblyCopyright("Open Source (MIT)")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Program
{
    public static readonly bool German = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "de";
    public static string T(string de, string en) { return German ? de : en; }

    public static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    public static string Home = "";
    public static bool System_ = false;

    /// <summary>Wert aus einer einfachen JSON-Datei (Text oder Zahl)</summary>
    public static string Json(string text, string key)
    {
        Match m = Regex.Match(text ?? "", "\"" + key + "\"\\s*:\\s*(\"((?:[^\"\\\\]|\\\\.)*)\"|[0-9]+|true|false)");
        if (!m.Success) return "";
        return m.Groups[2].Success ? Regex.Unescape(m.Groups[2].Value) : m.Groups[1].Value;
    }
    public static string ReadFile(string file)
    {
        try { return File.ReadAllText(file, Encoding.UTF8); } catch (Exception) { return ""; }
    }
    public static int Port()
    {
        int p;
        return int.TryParse(Json(ReadFile(Path.Combine(Home, "alertserver.json")), "port"), out p) ? p : 8787;
    }
    public static string AdminUrl() { return "http://localhost:" + Port() + "/admin"; }

    /// <summary>starter.js mit dem mitgelieferten Node.js ausführen</summary>
    public static Process Starter(string args, bool admin)
    {
        ProcessStartInfo si = new ProcessStartInfo(Path.Combine(Dir, "node", "node.exe"), ("\"" + Path.Combine(Dir, "starter.js") + "\" " + args).Trim());
        si.WorkingDirectory = Dir;
        if (admin) { si.UseShellExecute = true; si.Verb = "runas"; si.WindowStyle = ProcessWindowStyle.Minimized; }
        else { si.UseShellExecute = false; si.CreateNoWindow = true; }
        try { return Process.Start(si); }
        catch (Win32Exception) { return null; } // Administratorrechte abgelehnt
    }
    public static void Open(string target)
    {
        try { Process.Start(target); } catch (Exception e) { MessageBox.Show(e.Message, "Alert-Server"); }
    }

    [STAThread]
    static void Main(string[] args)
    {
        bool autostart = Array.IndexOf(args, "--autostart") >= 0;
        string inst = ReadFile(Path.Combine(Dir, "install.json"));
        Home = Json(inst, "home");
        System_ = Json(inst, "start") == "system";
        // Läuft der Server schon, beendet sich der zweite Starter von selbst
        if (!System_) Starter("", false);
        bool first;
        using (Mutex m = new Mutex(true, "Local\\AlertServerTray", out first))
        {
            if (!first) { if (!autostart) Open(AdminUrl()); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (new Tray()) Application.Run();
        }
    }
}

class Tray : IDisposable
{
    readonly NotifyIcon icon = new NotifyIcon();
    readonly ToolStripMenuItem status = new ToolStripMenuItem();
    readonly ToolStripMenuItem update = new ToolStripMenuItem();
    readonly ToolStripMenuItem restart = new ToolStripMenuItem();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly SynchronizationContext ui;
    readonly Icon on, off;
    readonly DateTime started = DateTime.Now;
    bool busy, running, everRunning, reported;
    string announced = "";

    static string T(string de, string en) { return Program.T(de, en); }

    public Tray()
    {
        on = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        off = Gray(on);
        ContextMenuStrip menu = new ContextMenuStrip();
        ui = SynchronizationContext.Current;
        status.Enabled = false;
        status.Text = T("Alert-Server startet …", "Alert-Server is starting …");
        menu.Items.Add(status);
        menu.Items.Add(new ToolStripSeparator());
        ToolStripItem admin = menu.Items.Add(T("Verwaltung öffnen", "Open admin page"), null, delegate { Program.Open(Program.AdminUrl()); });
        admin.Font = new Font(admin.Font, FontStyle.Bold);
        update.Visible = false;
        update.Click += delegate { Program.Open(Program.AdminUrl()); };
        menu.Items.Add(update);
        restart.Text = T("Neu starten", "Restart");
        restart.Click += delegate { Program.Starter(running ? "neustart" : "start", Program.System_); reported = true; Check(); };
        menu.Items.Add(restart);
        menu.Items.Add(T("Protokolle anzeigen", "Show logs"), null, delegate { Program.Open(Path.Combine(Program.Home, "logs")); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(Program.System_ ? T("Symbol ausblenden", "Hide icon") : T("Alert-Server beenden", "Quit Alert-Server"), null, delegate { Quit(); });
        icon.ContextMenuStrip = menu;
        icon.Icon = off;
        icon.Text = "Alert-Server";
        icon.Visible = true;
        icon.DoubleClick += delegate { Program.Open(Program.AdminUrl()); };
        icon.BalloonTipClicked += delegate { Program.Open(Program.AdminUrl()); };
        timer.Interval = 5000;
        timer.Tick += delegate { Check(); };
        timer.Start();
        Check();
    }

    static Icon Gray(Icon src)
    {
        Bitmap b = src.ToBitmap();
        for (int x = 0; x < b.Width; x++)
            for (int y = 0; y < b.Height; y++)
            {
                Color c = b.GetPixel(x, y);
                int g = (c.R + c.G + c.B) / 3;
                b.SetPixel(x, y, Color.FromArgb(c.A, g, g, g));
            }
        return Icon.FromHandle(b.GetHicon());
    }

    void Check()
    {
        if (busy) return;
        busy = true;
        ThreadPool.QueueUserWorkItem(delegate
        {
            string body = "";
            try
            {
                HttpWebRequest rq = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + Program.Port() + "/health");
                rq.Timeout = 3000;
                rq.Proxy = null;
                using (WebResponse rs = rq.GetResponse())
                using (StreamReader r = new StreamReader(rs.GetResponseStream(), Encoding.UTF8)) body = r.ReadToEnd();
            }
            catch (Exception) { body = ""; }
            ui.Post(delegate { busy = false; Show(Program.Json(body, "version"), Program.Json(body, "update")); }, null);
        });
    }

    void Show(string version, string newer)
    {
        running = version != "";
        if (running) { everRunning = true; reported = false; }
        string text = running ? T("Alert-Server " + version + " läuft", "Alert-Server " + version + " is running")
            : T("Alert-Server läuft nicht", "Alert-Server is not running");
        if (!running && !everRunning && (DateTime.Now - started).TotalSeconds < 60) text = T("Alert-Server startet …", "Alert-Server is starting …");
        else if (!running && !everRunning && !reported)
        {
            reported = true;
            icon.ShowBalloonTip(8000, "Alert-Server", T("Der Server startet nicht. Rechtsklick auf das Symbol → Protokolle anzeigen.", "The server does not start. Right-click the icon → Show logs."), ToolTipIcon.Warning);
        }
        status.Text = text;
        icon.Text = text;
        icon.Icon = running ? on : off;
        restart.Text = running ? T("Neu starten", "Restart") : T("Starten", "Start");
        update.Visible = newer != "";
        update.Text = T("Update auf " + newer + " verfügbar …", "Update to " + newer + " available …");
        if (newer != "" && newer != announced)
        {
            announced = newer;
            icon.ShowBalloonTip(8000, "Alert-Server", T("Version " + newer + " ist verfügbar – Update in der Verwaltung.", "Version " + newer + " is available – update on the admin page."), ToolTipIcon.Info);
        }
    }

    void Quit()
    {
        if (!Program.System_)
        {
            if (MessageBox.Show(T("Alert-Server beenden? OBS und Webansichten zeigen dann keine Alerts mehr.", "Quit Alert-Server? OBS and web views will not show alerts anymore."),
                "Alert-Server", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            Process p = Program.Starter("stop", false);
            if (p != null) p.WaitForExit(15000);
        }
        icon.Visible = false;
        Application.Exit();
    }

    public void Dispose() { timer.Dispose(); icon.Dispose(); }
}
