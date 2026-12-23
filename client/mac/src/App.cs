// L'appli : le moteur, l'icône dans la barre des menus, et la fenêtre quand elle est ouverte. Fermée, la fenêtre n'existe plus
// et l'envoi continue. Seul « Quitter » (menu de l'icône ou Cmd+Q) arrête tout.
using System;
using System.Diagnostics;
using System.IO;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml.Styling;
using Avalonia.Platform;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using Avalonia.Threading;

namespace DropamineClient
{
    public static partial class Program
    {
        public const string Version = "0.3.1";
        public const string Site = "https://dropamine.app/";
        public const string Download = Site + "?p=app";
    }

    public class DropApp : Application
    {
        public class Context { public Settings Settings; public Engine Engine; public bool Hidden; public string ShowFile; }
        public static Context Start;   // absent pendant les essais d'affichage

        Settings set; Engine engine; Words w; MainWindow win; TrayIcon tray; NativeMenuItem open, quit; DispatcherTimer poll; bool waiting;

        public override void Initialize()
        {
            Name = "Dropamine";
            RequestedThemeVariant = ThemeVariant.Dark;
            Styles.Add(new FluentTheme());
            Uri b = new Uri("avares://" + typeof(DropApp).Assembly.GetName().Name + "/");
            Styles.Add(new StyleInclude(b) { Source = new Uri("Look.axaml", UriKind.Relative) });
        }

        public override void OnFrameworkInitializationCompleted()
        {
            var desk = ApplicationLifetime as IClassicDesktopStyleApplicationLifetime;
            if (desk != null && Start != null)
            {
                set = Start.Settings; engine = Start.Engine; w = new Words(set);
                desk.ShutdownMode = ShutdownMode.OnExplicitShutdown;
                desk.ShutdownRequested += delegate { engine.Stop(); };
                open = new NativeMenuItem(); open.Click += delegate { Open(); };
                quit = new NativeMenuItem(); quit.Click += delegate { engine.Stop(); desk.Shutdown(); };
                NativeMenu m = new NativeMenu(); m.Add(open); m.Add(quit);
                tray = new TrayIcon { Menu = m, Icon = new WindowIcon(AssetLoader.Open(new Uri("avares://" + typeof(DropApp).Assembly.GetName().Name + "/drop.png"))) };
                TrayIcon.SetIcons(this, new TrayIcons { tray });
                engine.Changed += delegate { if (waiting) return; waiting = true; Dispatcher.UIThread.Post(delegate { waiting = false; Fresh(); }); };
                engine.OpenSite += delegate(string code) { Dispatcher.UIThread.Post(delegate { if (win != null && !set.Test && !set.Trial) win.OpenCode(code); }); };
                engine.Relink += delegate { Dispatcher.UIThread.Post(delegate { if (win == null) Notify(w.T("trayRelink")); }); };
                var act = this.TryGetFeature<IActivatableLifetime>();   // clic sur l'icône du Dock
                if (act != null) act.Activated += delegate(object o, ActivatedEventArgs a) { if (a.Kind == ActivationKind.Reopen) Open(); };
                poll = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
                poll.Tick += delegate { if (File.Exists(Start.ShowFile)) { try { File.Delete(Start.ShowFile); } catch (IOException) { } Open(); } };
                poll.Start();
                Fresh();
                if (!Start.Hidden) Open();
                engine.Start();
            }
            base.OnFrameworkInitializationCompleted();
        }

        void Fresh()
        {
            if (win != null) win.Fresh();
            open.Header = w.T("open"); quit.Header = w.T("quit");
            Snapshot v = engine.View();
            tray.ToolTipText = "Dropamine" + (set.Trial ? " (" + w.T("trial") + ")" : "") + (v.Linked ? " : " + (set.Consent ? w.Title(v) : w.T("nTitle")) : v.NeedRelink ? " : " + w.T("lAgainTitle") : "");
        }

        void Open()
        {
            if (win == null)
            {
                win = new MainWindow(set, engine);
                win.Closed += delegate { Closed(); };
                engine.Seen = true; engine.Kick(); win.Show(); win.Activate();
            }
            else { if (win.WindowState == WindowState.Minimized) win.WindowState = WindowState.Normal; win.Activate(); }
        }

        // croix : l'appli reste dans la barre des menus, l'envoi continue ; une notification le dit la première fois
        void Closed()
        {
            win = null; engine.Seen = false;
            if (!set.TrayTold) { lock (set) set.TrayTold = true; set.Save(); Notify(w.T("trayStays")); }
        }

        void Notify(string text)
        {
            if (set.Test) return;
            try
            {
                var p = new ProcessStartInfo("/usr/bin/osascript") { UseShellExecute = false, RedirectStandardInput = true };
                using (var x = Process.Start(p))
                {
                    x.StandardInput.Write("display notification \"" + text.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\" with title \"Dropamine\"");
                    x.StandardInput.Close();
                }
            }
            catch (System.ComponentModel.Win32Exception) { }
            catch (IOException) { }
        }
    }
}
