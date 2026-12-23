// La fenêtre : la même page que sous Windows (../src/MainWindow.cs), de taille fixe. Trois blocs : le compte, l'envoi, l'addon.
// Chaque élément est créé une fois ; quand l'état change, seuls les textes et les couleurs qui diffèrent changent.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Controls.Shapes;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Threading;

namespace DropamineClient
{
    // blocs l'un sous l'autre, à leur hauteur ; « Flex » rend la place qui manque (sa liste défile)
    public class Stack : Panel
    {
        const double Gap = 14, Least = 150; public Control Flex; public double Room;
        protected override Size MeasureOverride(Size s)
        {
            double h = -Gap, room = double.IsInfinity(s.Height) ? Room : s.Height;
            foreach (Control e in Children) { if (e != Flex) e.Measure(new Size(s.Width, double.PositiveInfinity)); if (e.IsVisible) h += Gap + (e == Flex ? 0 : e.DesiredSize.Height); }
            if (Flex != null && Flex.IsVisible) { Flex.Measure(new Size(s.Width, Math.Max(Least, room - h))); h += Flex.DesiredSize.Height; }
            return new Size(s.Width, Math.Max(0, h));
        }
        protected override Size ArrangeOverride(Size s) { double y = 0; foreach (Control e in Children) { if (!e.IsVisible) continue; e.Arrange(new Rect(0, y, s.Width, e.DesiredSize.Height)); y += e.DesiredSize.Height + Gap; } return s; }
    }

    // case basculée par la personne : souris, clavier ou lecteur d'écran
    public class Switch : ToggleButton
    {
        protected override Type StyleKeyOverride { get { return typeof(ToggleButton); } }
        public event Action Flip; bool quiet;
        public Switch() { Classes.Add("switch"); IsCheckedChanged += delegate { if (!quiet) Flip?.Invoke(); }; }
        public void Put(bool on) { if (IsChecked == on) return; quiet = true; IsChecked = on; quiet = false; }
    }

    public class MainWindow : Window
    {
        const double Head = 46;
        readonly Settings set; readonly Engine engine; readonly Words w;
        readonly List<Action<Snapshot>> live = new List<Action<Snapshot>>();   // ce qui suit l'état
        readonly Dictionary<string, Row> rows = new Dictionary<string, Row>();
        readonly DispatcherTimer clock = new DispatcherTimer(DispatcherPriority.Background);
        ScrollViewer scroll; StackPanel chars; string shown;
        string at, page;   // dossier parcouru ; page ouverte par-dessus : "detail", "licences", "unlink"
        public Action<string> Browse;   // ouverture d'un lien ; remplacée pendant les essais

        static string Asm { get { return typeof(MainWindow).Assembly.GetName().Name; } }
        public static byte[] Resource(string name) { using (Stream s = typeof(MainWindow).Assembly.GetManifestResourceStream(name)) { if (s == null) return null; using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); } } }
        static FontFamily Face(string k)
        {
            string n = k == "Caps" ? "Cormorant SC" : k == "Title" ? "Cormorant Garamond" : "EB Garamond";
            return new FontFamily("avares://" + Asm + "/fonts#" + n + ", Georgia");   // polices du site ; Georgia pour les lettres qu'elles n'ont pas
        }
        static IBrush B(string k) { object o; Application.Current.TryGetResource(k, null, out o); return (IBrush)o; }
        // couleurs de classe du site (CC, app.js) ; classe inconnue : crème
        static IBrush Of(string c)
        {
            if (c == null) return B("Cream");
            string h = c == "WARRIOR" ? "#C69B6D" : c == "PALADIN" ? "#F48CBA" : c == "HUNTER" ? "#AAD372" : c == "ROGUE" ? "#FFF468" : c == "PRIEST" ? "#FFFFFF" : c == "SHAMAN" ? "#3B8FFF" : c == "MAGE" ? "#3FC7EB" : c == "WARLOCK" ? "#8788EE" : c == "DRUID" ? "#FF7C0A" : "#EFE2C6";
            return new SolidColorBrush(Color.Parse(h));
        }

        public MainWindow(Settings s, Engine e)
        {
            set = s; engine = e; w = new Words(s); Browse = OpenLink;
            Title = "Dropamine"; Background = B("Bg"); Foreground = B("Cream"); FontFamily = Face("Serif"); FontSize = 20;
            Width = 460; Height = 640; CanResize = false; WindowStartupLocation = WindowStartupLocation.CenterScreen;
            ExtendClientAreaToDecorationsHint = true; ExtendClientAreaTitleBarHeightHint = Head;
            Build();
            clock.Interval = TimeSpan.FromSeconds(1); clock.Tick += delegate { Fresh(); };
            Fresh();
        }
        protected override void OnClosed(EventArgs e) { clock.Stop(); base.OnClosed(e); }

        static void OpenLink(string url)
        {
            if (!url.StartsWith("https://", StringComparison.Ordinal)) return;
            try { var p = new ProcessStartInfo("/usr/bin/open") { UseShellExecute = false }; p.ArgumentList.Add(url); using (Process.Start(p)) { } }
            catch (System.ComponentModel.Win32Exception) { }
        }

        // ---------- petites briques : créées une fois, suivies par « live »
        string T(string k, params object[] a) { return w.T(k, a); }
        static C Add<C>(Panel p, C e) where C : Control { p.Children.Add(e); return e; }
        static TextBlock Text(double size, string brush) { TextBlock t = new TextBlock(); t.FontSize = size; t.Foreground = B(brush); t.TextWrapping = TextWrapping.Wrap; return t; }
        static void Say(TextBlock t, string s) { t.IsVisible = s != null; if (s != null && t.Text != s) t.Text = s; }
        TextBlock Line(Panel p, double size, string brush, double top, Func<Snapshot, string> what)
        {
            TextBlock t = Add(p, Text(size, brush)); t.Margin = new Thickness(0, top, 0, 0); live.Add(v => Say(t, what(v))); return t;
        }
        static void Big(TextBlock t) { t.FontFamily = Face("Title"); t.FontWeight = FontWeight.SemiBold; }
        TextBlock Head_(Panel p, double size, Func<Snapshot, string> what) { TextBlock t = Line(p, size, "Gold", 0, what); Big(t); return t; }
        // texte null : bouton caché
        Button Btn(Panel p, string id, string style, Func<Snapshot, string> what, Action act)
        {
            Button b = Add(p, new Button()); b.Name = id; b.Classes.Add(style == "GoldBtn" ? "gold" : style == "Link" ? "link" : "ghost");
            TextBlock n = new TextBlock(); b.Content = n; b.Click += delegate { act(); Fresh(); };
            live.Add(v => { string s = what(v); b.IsVisible = s != null; if (s != null && n.Text != s) { n.Text = s; AutomationProperties.SetName(b, s); } }); return b;
        }
        Button Link(Panel p, string id, double right, Func<Snapshot, string> what, Action act) { Button b = Btn(p, id, "Link", what, act); b.Margin = new Thickness(0, 0, right, p is WrapPanel ? 6 : 0); return b; }
        static WrapPanel Buttons(Panel p, double top) { WrapPanel x = Add(p, new WrapPanel()); x.Margin = new Thickness(0, top, 0, 0); return x; }
        void Close_(WrapPanel x) { live.Add(delegate { bool any = false; foreach (Control e in x.Children) any |= e.IsVisible; x.IsVisible = any; }); }
        StackPanel View(Panel to, string name) { StackPanel p = Add(to, new StackPanel()); live.Add(delegate { p.IsVisible = Where() == name; }); return p; }
        static Border Card(Panel to, Control inside) { Border b = Add(to, new Border()); b.Background = B("Panel"); b.BorderBrush = B("Line"); b.BorderThickness = new Thickness(1); b.CornerRadius = new CornerRadius(10); b.Padding = new Thickness(16, 11, 16, 12); b.Child = inside; return b; }
        StackPanel Card(Panel to, Func<Snapshot, bool> when) { StackPanel p = new StackPanel(); Border b = Card(to, p); live.Add(v => b.IsVisible = when(v)); return p; }

        // ---------- la page
        void Build()
        {
            Grid root = new Grid(); root.RowDefinitions = new RowDefinitions("Auto,Auto,*"); Content = root;
            // barre : les boutons ronds de macOS sont à gauche, la marque à leur droite
            DockPanel bar = Add(root, new DockPanel()); bar.Height = Head; bar.Background = B("Nav");
            bar.PointerPressed += (o, e) => { if (e.GetCurrentPoint(this).Properties.IsLeftButtonPressed) BeginMoveDrag(e); };
            var drop = Add(bar, new Image()); using (Stream s = AssetLoader.Open(new Uri("avares://" + Asm + "/drop.png"))) drop.Source = Bitmap.DecodeToWidth(s, 64);
            drop.Width = drop.Height = 28; drop.Margin = new Thickness(82, 0, 10, 0);
            TextBlock brand = Add(bar, Text(23, "Gold")); brand.Text = "Dropamine"; brand.FontFamily = Face("Caps"); brand.FontWeight = FontWeight.Bold; brand.VerticalAlignment = VerticalAlignment.Center; brand.TextWrapping = TextWrapping.NoWrap;
            TextBlock trial = Add(bar, Text(16, "Gold")); trial.VerticalAlignment = VerticalAlignment.Center; trial.Margin = new Thickness(14, 3, 4, 0); trial.TextWrapping = TextWrapping.NoWrap; trial.TextTrimming = TextTrimming.CharacterEllipsis; live.Add(delegate { Say(trial, set.Trial ? T("trial") : null); });
            // le ruban du site, posé : trois filets
            StackPanel band = Add(root, new StackPanel()); Grid.SetRow(band, 1); foreach (string c in new[] { "#b85a46", "#6a88c0", "#5f9a4a" }) { var r = Add(band, new Rectangle()); r.Height = 2; r.Fill = new SolidColorBrush(Color.Parse(c)); }

            // page principale : les trois blocs, et le pied en bas
            DockPanel main = Add(root, new DockPanel()); Grid.SetRow(main, 2); main.Margin = new Thickness(22, 16, 22, 12); live.Add(delegate { main.IsVisible = Where() == "main"; });
            StackPanel foot = Add(main, new StackPanel()); DockPanel.SetDock(foot, Dock.Bottom); foot.Margin = new Thickness(0, 10, 0, 0);
            ScrollViewer view = Add(main, new ScrollViewer()); view.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; Stack body = new Stack(); body.VerticalAlignment = VerticalAlignment.Top; view.Content = body; view.SizeChanged += delegate { body.Room = view.Bounds.Height; body.InvalidateMeasure(); };
            Account(body); Linking(body); Changed(body); Sending(body); AddonCard(body); Foot(foot);
            // pages posées par-dessus
            scroll = Add(root, new ScrollViewer()); Grid.SetRow(scroll, 2); scroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; live.Add(delegate { scroll.IsVisible = Where() != "main"; });
            StackPanel over = new StackPanel(); over.Margin = new Thickness(22, 16, 22, 22); scroll.Content = over;
            Detail(View(over, "detail")); Unlink(View(over, "unlink")); Folder(View(over, "folder")); Licences(View(over, "licences"));
        }

        Snapshot now = new Snapshot();
        string Where() { return page == "unlink" && !now.Linked ? "main" : page ?? (at != null ? "folder" : "main"); }
        static bool Coded(Snapshot v) { return !v.Linked && v.Link == LinkState.Waiting && v.Code != null; }
        public void Fresh()
        {
            now = engine.View(); string was = shown; shown = Where(); foreach (var a in live) a(now);
            if (was != shown && scroll != null) scroll.Offset = default(Vector);
            if (Coded(now) != clock.IsEnabled) clock.IsEnabled = Coded(now);
        }
        void Leave() { page = at = null; }
        protected override void OnKeyDown(KeyEventArgs e)
        {
            if (e.Key == Key.Escape && Where() != "main") { e.Handled = true; Leave(); Fresh(); }
            else if (e.Key == Key.W && e.KeyModifiers == KeyModifiers.Meta) { e.Handled = true; Close(); }
            base.OnKeyDown(e);
        }

        // ---------- 1. le compte
        void Account(Panel to)
        {
            StackPanel p = Card(to, v => v.Linked); DockPanel d = Add(p, new DockPanel());
            Button u = Link(d, "unlink", 0, v => T("unlink"), () => page = "unlink"); DockPanel.SetDock(u, Dock.Right); u.IsEnabled = !set.Trial;
            TextBlock t = Line(d, 20, "Cream", 0, v => string.IsNullOrEmpty(set.Battletag) ? T("linked") : T("account", set.Battletag)); t.TextWrapping = TextWrapping.NoWrap; t.TextTrimming = TextTrimming.CharacterEllipsis;
        }
        void Linking(Panel to)
        {
            StackPanel p = Card(to, v => !v.Linked && !Coded(v)); Head_(p, 25, v => T(v.NeedRelink ? "lAgainTitle" : "lTitle")); Line(p, 19, "Cream", 2, v => T(v.NeedRelink ? "lAgain" : "lText"));
            Button k = Btn(Buttons(p, 10), "link", "GoldBtn", v => T(set.Consent ? "lBtn" : "lAccept"), () => { if (!set.Consent) { lock (set) set.Consent = true; set.Save(); } engine.LinkStart(); }); live.Add(v => k.IsEnabled = v.Link != LinkState.Starting && !set.Trial);
            TextBlock t = Line(p, 18, "Red", 4, v =>
            {
                LinkState l = v.Link; string m = l == LinkState.Starting ? "lStarting" : l == LinkState.Expired ? "lExpired" : l == LinkState.Offline ? "lOffline" : l == LinkState.Soon ? "lSoon" : l == LinkState.Limited ? "lLimited" : v.LogoutFailed ? "lLogoutFailed" : null; return m == null ? null : T(m, w.At(v.LinkRetry));
            });
            live.Add(v => t.Foreground = B(v.Link == LinkState.Starting ? "Muted" : v.Link == LinkState.Soon ? "Gold" : "Red")); Line(p, 18, "Gold", 4, Word);
            // code à confirmer
            p = Card(to, Coded); Head_(p, 25, v => T("wTitle")); Line(p, 19, "Cream", 2, v => T("wText"));
            TextBlock c = Line(p, 42, "Gold", 10, v => v.Code); c.FontFamily = new FontFamily("Menlo"); c.FontWeight = FontWeight.Bold; c.HorizontalAlignment = HorizontalAlignment.Center; c.TextWrapping = TextWrapping.NoWrap;   // 0/O et 1/I bien distincts
            Line(p, 17, "Muted", 8, v => { TimeSpan x = v.CodeEnds - DateTime.UtcNow; if (x < TimeSpan.Zero) x = TimeSpan.Zero; return T("wLeft", x.TotalSeconds >= 60 ? T("mins", (int)Math.Ceiling(x.TotalMinutes)) : T("secs", (int)x.TotalSeconds)); });
            WrapPanel b = Buttons(p, 10); Btn(b, "again", "GoldBtn", v => T("wOpen"), () => OpenCode(now.Code)); Btn(b, "cancel", "Ghost", v => T("cancel"), engine.LinkCancel);
            // ce qui partira
            p = Card(to, v => !v.Linked && !Coded(v) && !v.NeedRelink); Head_(p, 25, v => T("dTitle")); Line(p, 17, "Muted", 2, v => T("dText")); Link(p, "detail", 0, v => T("dMore"), () => page = "detail");
        }
        // le texte d'accord a changé : rien ne part avant un nouveau oui ; liaison et choix gardés
        void Changed(Panel to)
        {
            StackPanel p = Card(to, v => v.Linked && !set.Consent); Head_(p, 25, v => T("nTitle")); Line(p, 19, "Cream", 2, v => T("nText")); Line(p, 17, "Muted", 8, v => T("nKeep")); Link(p, "changeddetail", 0, v => T("dMore"), () => page = "detail");
            Btn(Buttons(p, 10), "accept", "GoldBtn", v => T("nAccept"), () => { lock (set) set.Consent = true; set.Save(); engine.Kick(); });
        }
        public void OpenCode(string code) { if (code != null) Browse(Program.Site + "?p=join&link=" + Uri.EscapeDataString(code)); }

        // ---------- 2. l'envoi
        void Sending(Stack to)
        {
            DockPanel all = new DockPanel(); Border card = Card(to, all); to.Flex = card; live.Add(v => card.IsVisible = v.Linked && set.Consent); StackPanel p = Add(all, new StackPanel()); DockPanel.SetDock(p, Dock.Top);
            Switch on = Add(p, new Switch()); on.Name = "auto"; on.Padding = new Thickness(0); TextBlock h = Text(25, "Gold"); Big(h); on.Content = h;
            on.Flip += delegate { lock (set) set.Paused = on.IsChecked != true; set.Save(); engine.Kick(); Fresh(); }; live.Add(delegate { Say(h, T("auto")); AutomationProperties.SetName(on, h.Text); on.Put(!set.Paused); });
            TextBlock s = Line(p, 17, "Green", 0, w.Title); live.Add(v => s.Foreground = B(w.Tint(v.Status))); Line(p, 17, "Cream", 2, w.More); Line(p, 17, "Gold", 4, Word);
            WrapPanel b = Buttons(p, 8); Btn(b, "update", "GoldBtn", v => v.Status == Status.TooOld ? T("updateNew", v.Site.NewVersion) : null, () => Browse(Program.Download));
            Btn(b, "folder", "GoldBtn", v => v.Status == Status.NoWow ? T("choose") : null, () => at = Up(now.Folder ?? ""));
            Btn(b, "retry", "Ghost", v => v.Status == Status.Offline || v.Status == Status.Refused || v.Status == Status.Unreadable ? T("retry") : null, engine.CheckNow); Close_(b);
            ScrollViewer list = Add(all, new ScrollViewer()); list.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; list.Margin = new Thickness(0, 4, 0, -4); chars = new StackPanel(); list.Content = chars; live.Add(Rows);
        }
        string Word(Snapshot v) { string s = set.Lang == "fr" ? v.Site.MessageFr : v.Site.MessageEn; return string.IsNullOrEmpty(s) ? null : s; }   // mot du site

        // une ligne par personnage, gardée tant qu'il est là
        class Row { public Switch Box; public TextBlock Name, State; public string Cls = "?"; public string Id; }
        void Rows(Snapshot v)
        {
            for (int i = 0; i < v.Chars.Count; i++)
            {
                CharView c = v.Chars[i]; Row r; string id = c.Id;
                if (!rows.TryGetValue(id, out r))
                {
                    r = new Row { Id = id }; rows[id] = r; r.Box = new Switch(); r.Box.Tag = r; Row k = r; r.Box.Flip += delegate { engine.Share(id, k.Box.IsChecked == true); Fresh(); };
                    StackPanel t = new StackPanel(); r.Name = Add(t, Text(20, "Cream")); r.State = Add(t, Text(16, "Red")); r.Name.TextWrapping = TextWrapping.NoWrap; r.Name.TextTrimming = TextTrimming.CharacterEllipsis; r.Box.Content = t;
                }
                if (i >= chars.Children.Count || chars.Children[i] != r.Box) { chars.Children.Remove(r.Box); chars.Children.Insert(Math.Min(i, chars.Children.Count), r.Box); }
                if (r.Cls != c.Class) { r.Cls = c.Class; r.Name.Foreground = Of(c.Class); }
                string s = w.State(c); Say(r.Name, c.Full); Say(r.State, s); r.State.Foreground = B(c.Problem == "level" ? "Muted" : "Red"); r.Box.IsEnabled = c.Problem == null; r.Box.Put(c.Shared); AutomationProperties.SetName(r.Box, c.Full + (s == null ? "" : ", " + s));
            }
            while (chars.Children.Count > v.Chars.Count) { var x = (Switch)chars.Children[chars.Children.Count - 1]; rows.Remove(((Row)x.Tag).Id); chars.Children.Remove(x); }
        }

        // ---------- 3. l'addon
        static bool MustAsk(AddonView v) { return v.Newer && !v.Foreign && v.Managed && v.By == null; }              // un gestionnaire est là : qui met à jour ?
        static bool Offer(AddonView v) { return v.Newer && !v.Foreign && v.By != "autre" && !MustAsk(v); }           // l'appli peut installer
        static bool Armed(Snapshot v) { return v.Addon.Want != null && v.Games > 0 && !v.Addon.Busy; }
        void AddonCard(Panel to)
        {
            Addon a = engine.Addon; StackPanel p = Card(to, v => v.Addon.Here && !Coded(v));
            Head_(p, 25, v => v.Addon.Newer ? T("aNew", v.Addon.Latest) : T("aTitle"));
            DockPanel d = Add(p, new DockPanel()); live.Add(v => d.IsVisible = !v.Addon.Newer);
            TextBlock ok = Line(d, 20, "Green", 0, v => v.Addon.Latest != null && !string.IsNullOrEmpty(v.Addon.Version) ? T("aOk") : null); DockPanel.SetDock(ok, Dock.Right);
            Line(d, 20, "Cream", 0, v => v.Addon.Version == null ? T("aNone") : v.Addon.Version == "" ? T("aUnknown") : T("aVersion", v.Addon.Version));
            Line(p, 17, "Muted", 0, s =>
            {
                AddonView v = s.Addon; if (v.Busy) return T("aBusy"); if (!v.Newer) return null;
                return v.Foreign ? T("aForeign") : v.By == "autre" ? T("aByOther") : MustAsk(v) ? T("aWho") : Armed(s) ? T("aArmed") : s.Games > 0 ? T("aPlaying") : v.Version == null ? T("aNone") : T("aInstalled", v.Version);
            });
            Line(p, 17, "Red", 2, v => v.Addon.Problem == null ? null : T(v.Addon.Problem));
            Line(p, 17, "Green", 2, v => v.Addon.Done && !v.Addon.Newer ? T(v.Addon.Backup == null ? "aDoneNew" : "aDone") : null);
            WrapPanel b = Buttons(p, 8);
            Button go = Btn(b, "addonupdate", "GoldBtn", s => !Offer(s.Addon) || Armed(s) ? null : T(s.Games > 0 ? "aLater" : s.Addon.Version == null ? "aInstall" : "aUpdate"), () => { a.Update(); engine.Kick(); }); live.Add(v => go.IsEnabled = !v.Addon.Busy && v.Addon.Want == null);
            Btn(b, "addoncancel", "Ghost", v => Offer(v.Addon) && Armed(v) ? T("cancel") : null, a.Cancel);
            Btn(b, "addonapp", "GoldBtn", v => MustAsk(v.Addon) ? T("aApp") : null, () => By("app")); Btn(b, "addonother", "Ghost", v => MustAsk(v.Addon) ? T("aOther") : null, () => By("autre"));
            Link(b, "addonnews", 16, v => v.Addon.Newer && !MustAsk(v.Addon) && v.Games == 0 ? T("aNews") : null, () => Browse(Addon.Page + now.Addon.Latest));
            Link(b, "addoncurse", 16, v => v.Addon.Problem == "aDenied" ? "CurseForge" : null, () => Browse(Addon.Curse));
            Link(b, "addonchange", 0, v => v.Addon.Newer && v.Addon.Managed && v.Addon.By == "autre" ? T("aChange") : null, () => By(null));
            Link(b, "addonback", 0, s => { AddonView v = s.Addon; return set.Consent && s.Games == 0 && !v.Newer && !v.Busy && !v.Foreign && v.Backup != null && !string.IsNullOrEmpty(v.Version) && Config.Newer(v.Version, v.Backup) ? T("aBack", v.Backup) : null; }, () => { a.Restore(); engine.Kick(); }); Close_(b);
        }
        void By(string who) { lock (set) set.AddonBy = who; set.Save(); }

        // ---------- pied : démarrage, langue, licences
        void Foot(Panel p)
        {
            Switch c = Add(p, new Switch()); c.Name = "autostart"; c.Padding = new Thickness(0); TextBlock t = Text(17, "Muted"); c.Content = t; c.Flip += delegate { set.Autostart = c.IsChecked == true; Fresh(); };
            live.Add(delegate { Say(t, T("autostart")); AutomationProperties.SetName(c, t.Text); c.Put(set.Autostart); });
            WrapPanel b = Buttons(p, 2); Langs(b);
            Button l = Link(b, "licences", 18, v => T("licences"), () => page = "licences"); l.FontSize = 16;
        }
        // même menu que le site : mêmes langues, même ordre, mêmes abréviations
        void Langs(Panel p)
        {
            ComboBox c = Add(p, new ComboBox()); c.Name = "lang"; c.Classes.Add("lang"); c.Margin = new Thickness(0, 0, 18, 0); AutomationProperties.SetName(c, "Language / Langue / Sprache / Idioma / Lingua / Язык");
            for (int i = 0; i < Texts.Langs.Length; i++) { var o = new ComboBoxItem { Content = Texts.Langs[i].ToUpperInvariant() }; AutomationProperties.SetName(o, Texts.Names[i]); c.Items.Add(o); }
            live.Add(delegate { int i = Array.IndexOf(Texts.Langs, set.Lang); if (c.SelectedIndex != i) c.SelectedIndex = i; });
            c.SelectionChanged += delegate { if (c.SelectedIndex < 0 || Texts.Langs[c.SelectedIndex] == set.Lang) return; lock (set) set.Lang = Texts.Langs[c.SelectedIndex]; set.Save(); Fresh(); engine.Touch(); };
        }

        // ---------- pages posées par-dessus
        void Detail(Panel p)
        {
            Head_(p, 30, v => T("cSent")); Line(p, 19, "Cream", 6, v => T("cIntro"));
            for (int i = 0; i < 6; i++) { int k = i; DockPanel d = Add(p, new DockPanel()); d.Margin = new Thickness(0, i == 0 ? 10 : 0, 0, 0); TextBlock dot = Line(d, 19, "Cream", 0, v => "•"); dot.Margin = new Thickness(0, 0, 9, 0); DockPanel.SetDock(dot, Dock.Left); Line(d, 19, "Cream", 0, v => T("cList").Split('\n')[k].Substring(3)); }
            Line(p, 19, "Gold", 10, v => T("cPublic"));
            foreach (string k in new[] { "cGame", "cAddon", "cNever" }) { string key = k; Line(p, 18, "Muted", 10, v => T(key)); }
            Btn(Buttons(p, 16), "detailback", "Ghost", v => T("back"), Leave);
        }
        void Unlink(Panel p)
        {
            Line(p, 20, "Cream", 0, v => T("logoutAsk")); WrapPanel b = Buttons(p, 16); Btn(b, "yes", "GoldBtn", v => T("logout"), () => { Leave(); engine.Logout(); }); Btn(b, "no", "Ghost", v => T("cancel"), Leave);
        }

        // ---------- dossier du jeu, dans la fenêtre. "" : les endroits de départ
        static string Up(string d) { if (d == "") return ""; DirectoryInfo u = new DirectoryInfo(d).Parent; return u == null ? "" : u.FullName; }
        static List<string> Places()
        {
            var l = new List<string> { "/Applications", Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
            try { l.AddRange(Directory.GetDirectories("/Volumes")); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            return l;
        }
        void Folder(Panel p)
        {
            string listed = null, found = null; Head_(p, 30, v => T("folderPick")); Line(p, 18, "Muted", 2, v => at == "" ? T("folderPc") : at);
            TextBlock t = Line(p, 20, "Cream", 4, v => { found = string.IsNullOrEmpty(at) ? null : WowFinder.FromFolder(at); return T(found != null ? "folderOk" : "folderBad"); }); WrapPanel b = Buttons(p, 14);
            Button ok = Btn(b, "use", "GoldBtn", v => T("folderUse"), () => { if (found == null) return; at = null; lock (set) set.Folder = found; set.Save(); engine.FolderChanged(); }); Btn(b, "cancelfolder", "Ghost", v => T("cancel"), () => at = null);
            StackPanel l = Add(p, new StackPanel());
            live.Add(delegate
            {
                ok.IsEnabled = found != null; t.Foreground = B(found != null ? "Green" : "Cream"); if (at == null || at + set.Lang == listed) return; listed = at + set.Lang; l.Children.Clear();
                var d = new List<string>(); if (at != "") d.Add(null);
                if (at == "") d.AddRange(Places());
                else
                    try { foreach (string x in Directory.GetDirectories(at)) if (!System.IO.Path.GetFileName(x).StartsWith(".", StringComparison.Ordinal)) d.Add(x); }
                    catch (IOException) { }
                    catch (UnauthorizedAccessException) { }
                for (int i = 0; i < d.Count && i < 300; i++)
                {
                    string x = d[i], go = x ?? Up(at); Button k = Add(l, new Button()); k.Name = "d" + i; k.Classes.Add("row"); TextBlock n = Text(19, x == null ? "Gold" : "Cream");
                    n.Text = x == null ? "↑  " + T("folderUp") : at == "" ? x : System.IO.Path.GetFileName(x); k.Content = n; AutomationProperties.SetName(k, n.Text); k.Click += delegate { at = go; Fresh(); scroll.Offset = default(Vector); };
                }
            });
        }

        // licence de l'appli et des polices (la licence OFL demande de la joindre)
        void Licences(Panel p)
        {
            Head_(p, 30, v => T("licences")); Line(p, 18, "Muted", 6, v => "Dropamine Client " + Program.Version + ". " + T("blizzard")); bool full = false; StackPanel l = Add(p, new StackPanel());
            live.Add(delegate
            {
                if (full || page != "licences") return; full = true; string all = Encoding.UTF8.GetString(Resource("LICENSE")) + "\n\n" + Encoding.UTF8.GetString(Resource("OFL.txt"));
                foreach (string x in all.Replace("\r", "").Split(new[] { "\n\n" }, StringSplitOptions.RemoveEmptyEntries)) if (x.Trim('-', '\n', ' ') != "") { TextBlock t = Add(l, Text(17, "Muted")); t.Text = x.Trim('-', '\n', ' ').Replace("\n", " "); t.Margin = new Thickness(0, 10, 0, 0); }
            });
            Btn(Buttons(p, 18), "back", "Ghost", v => T("back"), Leave);
        }
    }
}
