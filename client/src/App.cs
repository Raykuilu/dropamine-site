// L'appli : le moteur, l'icône près de l'horloge, et la fenêtre quand elle est ouverte. Fermée, la fenêtre n'existe plus (aucun dessin, le jeu passe d'abord)
// et l'envoi continue. Seul « Quitter », au clic droit sur l'icône, arrête tout.
using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Interop;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace DropamineClient
{
    public class App
    {
        readonly Settings set; readonly Engine engine; readonly Words w; readonly Application wpf; readonly Dispatcher ui;
        Forms.NotifyIcon tray; MainWindow win; bool waiting;
        public MainWindow Window { get { return win; } }
        public bool HasIcon { get { return tray != null && tray.Visible; } }

        public App(Settings s, Engine e, Application a)
        {
            set = s; engine = e; w = new Words(s); wpf = a; wpf.ShutdownMode = ShutdownMode.OnExplicitShutdown; ui = wpf.Dispatcher; wpf.SessionEnding += delegate { Quit(); };
            tray = new Forms.NotifyIcon(); using (MemoryStream m = new MemoryStream(MainWindow.Resource("app.ico"))) tray.Icon = new Icon(m, Forms.SystemInformation.SmallIconSize);
            tray.MouseClick += delegate(object o, Forms.MouseEventArgs k) { if (k.Button == Forms.MouseButtons.Left) Open(); else if (k.Button == Forms.MouseButtons.Right) Menu().IsOpen = true; };
            tray.BalloonTipClicked += delegate { Open(); }; tray.Visible = true;
            engine.Changed += delegate { if (waiting) return; waiting = true; Ui(delegate { waiting = false; Fresh(); }); };
            engine.OpenSite += delegate(string code) { Ui(delegate { if (win != null && !set.Test && !set.Trial) win.OpenCode(code); }); };
            engine.Relink += delegate { Ui(delegate { if (win == null && tray != null) tray.ShowBalloonTip(8000, "Dropamine", w.T("trayRelink"), Forms.ToolTipIcon.Info); }); };
            Fresh();
        }
        void Ui(Action a) { ui.BeginInvoke(DispatcherPriority.Normal, a); }
        public int Run(bool hidden) { if (!hidden) Open(); int r = wpf.Run(); if (tray != null) tray.Dispose(); return r; }
        public void OpenFromOther() { Ui(Open); }

        void Fresh()
        {
            if (win != null) win.Fresh(); if (tray == null) return; Snapshot v = engine.View();
            string t = "Dropamine" + (set.Trial ? " (" + w.T("trial") + ")" : "") + (v.Linked ? " : " + (set.Consent ? w.Title(v) : w.T("nTitle")) : v.NeedRelink ? " : " + w.T("lAgainTitle") : ""); t = t.Length > 63 ? t.Substring(0, 63) : t; if (tray.Text != t) tray.Text = t;
        }
        public void Open()
        {
            if (win == null)
            {
                if (Package.Family != null) Package.ReadStartup();
                win = new MainWindow(set, engine); win.Closed += delegate { Closed(); }; engine.Seen = true; engine.Kick(); win.Show();
            }
            else { if (win.WindowState == WindowState.Minimized) win.WindowState = WindowState.Normal; win.Activate(); }
        }
        // croix : l'appli reste près de l'horloge, l'envoi continue ; une petite bulle le dit la première fois
        void Closed()
        {
            win = null; engine.Seen = false; if (!set.TrayTold && tray != null) { lock (set) set.TrayTold = true; set.Save(); tray.ShowBalloonTip(6000, "Dropamine", w.T("trayStays"), Forms.ToolTipIcon.Info); }
            ui.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(Trim));
        }
        public void Quit() { engine.Stop(); if (tray != null) { tray.Visible = false; tray.Dispose(); tray = null; } wpf.Shutdown(); }

        [DllImport("kernel32.dll")] static extern bool SetProcessWorkingSetSize(IntPtr p, IntPtr min, IntPtr max);
        [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        // rend à Windows (donc au jeu) la mémoire vive qui ne sert plus
        static void Trim() { GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); SetProcessWorkingSetSize(GetCurrentProcess(), new IntPtr(-1), new IntPtr(-1)); }

        public ContextMenu Menu()
        {
            ContextMenu m = new ContextMenu(); m.Resources = MainWindow.Look; m.Style = (Style)m.Resources[typeof(ContextMenu)]; m.FontFamily = MainWindow.Face(set.Lang, "Serif"); m.Placement = PlacementMode.MousePoint; Item(m, "open", Open); Item(m, "quit", Quit);
            m.Opened += delegate { HwndSource s = PresentationSource.FromVisual(m) as HwndSource; if (s != null) SetForegroundWindow(s.Handle); };   // un clic ailleurs la ferme
            return m;
        }
        void Item(ContextMenu m, string id, Action a) { MenuItem i = new MenuItem(); i.Uid = id; i.Header = w.T(id); i.Click += delegate { a(); }; m.Items.Add(i); }
    }
}
