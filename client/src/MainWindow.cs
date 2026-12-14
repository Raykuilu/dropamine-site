// La fenêtre : une seule page, de taille fixe. Trois blocs : le compte, l'envoi, l'addon. Chaque élément est créé une fois ; quand l'état change,
// seuls les textes et les couleurs qui diffèrent changent. Fermée, la fenêtre est vraiment détruite (App la recrée) et l'envoi continue.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Shell;
using System.Windows.Threading;

namespace DropamineClient
{
    // blocs l'un sous l'autre, à leur hauteur ; « Flex » rend la place qui manque (sa liste défile)
    public class Stack : Panel
    {
        const double Gap = 14, Least = 150; public FrameworkElement Flex; public double Room;   // place visible : au-delà, la page défile
        protected override Size MeasureOverride(Size s)
        {
            double h = -Gap, room = double.IsInfinity(s.Height) ? Room : s.Height;
            foreach (UIElement e in InternalChildren) { if (e != Flex) e.Measure(new Size(s.Width, double.PositiveInfinity)); if (e.Visibility != Visibility.Collapsed) h += Gap + (e == Flex ? 0 : e.DesiredSize.Height); }
            if (Flex != null && Flex.Visibility != Visibility.Collapsed) { Flex.Measure(new Size(s.Width, Math.Max(Least, room - h))); h += Flex.DesiredSize.Height; }
            return new Size(s.Width, Math.Max(0, h));
        }
        protected override Size ArrangeOverride(Size s) { double y = 0; foreach (UIElement e in InternalChildren) { if (e.Visibility == Visibility.Collapsed) continue; e.Arrange(new Rect(0, y, s.Width, e.DesiredSize.Height)); y += e.DesiredSize.Height + Gap; } return s; }
    }

    public class MainWindow : Window
    {
        const double Head = 46;
        readonly Settings set; readonly Engine engine; readonly Words w;
        readonly List<Action<Snapshot>> live = new List<Action<Snapshot>>();   // ce qui suit l'état
        readonly Dictionary<string, Row> rows = new Dictionary<string, Row>();
        readonly DispatcherTimer clock = new DispatcherTimer(DispatcherPriority.Background);
        ScrollViewer scroll; StackPanel chars; string shown;
        string at, page, notice;   // dossier parcouru ; page ouverte par-dessus : "detail", "licences", "unlink" ; message
        public Action<string> Browse;   // ouverture d'un lien ; remplacée pendant les essais

        // ---------- charte
        static ResourceDictionary look;
        public static ResourceDictionary Look
        {
            get
            {
                if (look != null) return look;
                using (MemoryStream m = new MemoryStream(Resource("Look.xaml"))) look = (ResourceDictionary)XamlReader.Load(m);
                Uri b = new Uri("pack://application:,,,/");   // polices du site, dans l'exe ; Georgia pour les lettres qu'elles n'ont pas
                look["Caps"] = new FontFamily(b, "./fonts/#Cormorant SC, Georgia"); look["Title"] = new FontFamily(b, "./fonts/#Cormorant Garamond, Georgia"); look["Serif"] = new FontFamily(b, "./fonts/#EB Garamond, Georgia");
                return look;
            }
        }
        public static byte[] Resource(string name) { using (Stream s = typeof(MainWindow).Assembly.GetManifestResourceStream(name)) { if (s == null) return null; using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); } } }
        // le site passe en Georgia pour le russe (ses polices n'ont pas ces lettres) ; ici aussi, réduite pour occuper la même place
        static readonly Dictionary<string, FontFamily> cyr = new Dictionary<string, FontFamily>();
        public static FontFamily Face(string lang, string k)
        {
            FontFamily f; if (lang != "ru") return (FontFamily)Look[k]; if (cyr.TryGetValue(k, out f)) return f; f = new FontFamily(); f.LineSpacing = k == "Title" ? 1.15 : 1.25; f.Baseline = k == "Title" ? 0.9 : 0.95;
            FontFamilyMap m = new FontFamilyMap(); m.Unicode = "0000-10FFFF"; m.Target = "Georgia"; m.Scale = k == "Title" ? 0.82 : 0.86; f.FamilyMaps.Add(m); return cyr[k] = f;
        }
        static Brush B(string k) { return (Brush)Look[k]; }
        // couleurs de classe du site (CC, app.js) ; classe inconnue : crème
        static readonly Dictionary<string, Brush> cls = new Dictionary<string, Brush>();
        static Brush Of(string c)
        {
            Brush b; if (c == null) return B("Cream"); if (cls.TryGetValue(c, out b)) return b;
            string h = c == "WARRIOR" ? "#C69B6D" : c == "PALADIN" ? "#F48CBA" : c == "HUNTER" ? "#AAD372" : c == "ROGUE" ? "#FFF468" : c == "PRIEST" ? "#FFFFFF" : c == "SHAMAN" ? "#3B8FFF" : c == "MAGE" ? "#3FC7EB" : c == "WARLOCK" ? "#8788EE" : c == "DRUID" ? "#FF7C0A" : "#EFE2C6";
            b = new SolidColorBrush((Color)ColorConverter.ConvertFromString(h)); b.Freeze(); return cls[c] = b;
        }
        public MainWindow(Settings s, Engine e)
        {
            set = s; engine = e; w = new Words(s); Browse = Open;
            Resources = Look; Title = "Dropamine"; Background = B("Bg"); Foreground = B("Cream"); live.Add(delegate { FontFamily n = Face(set.Lang, "Serif"); if (FontFamily != n) FontFamily = n; }); FontSize = 20; UseLayoutRounding = true;
            using (MemoryStream m = new MemoryStream(Resource("app.ico"))) Icon = BitmapFrame.Create(m, BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
            Rect a = SystemParameters.WorkArea; Width = Math.Min(460, a.Width); Height = Math.Min(640, a.Height); ResizeMode = ResizeMode.CanMinimize; WindowStartupLocation = WindowStartupLocation.CenterScreen;   // ni étirement ni agrandissement
            WindowChrome c = new WindowChrome(); c.CaptionHeight = Head; c.ResizeBorderThickness = new Thickness(0); c.GlassFrameThickness = new Thickness(0, 1, 0, 0); c.CornerRadius = new CornerRadius(0); c.UseAeroCaptionButtons = false; WindowChrome.SetWindowChrome(this, c);
            Build();
            clock.Interval = TimeSpan.FromSeconds(1); clock.Tick += delegate { Fresh(); };
            Fresh();
        }

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int size);
        protected override void OnSourceInitialized(EventArgs e)
        {
            base.OnSourceInitialized(e); IntPtr h = new WindowInteropHelper(this).Handle; int on = 1, round = 2, edge = 0x1e2f3c;   // --line-2, en BGR
            try { DwmSetWindowAttribute(h, 20, ref on, 4); DwmSetWindowAttribute(h, 33, ref round, 4); DwmSetWindowAttribute(h, 34, ref edge, 4); } catch (DllNotFoundException) { }   // sombre, coins ronds et filet (Windows 11)
            HwndSource s = HwndSource.FromHwnd(h); if (s != null && s.CompositionTarget != null) s.CompositionTarget.BackgroundColor = ((SolidColorBrush)B("Bg")).Color;
        }
        protected override void OnClosed(EventArgs e) { clock.Stop(); base.OnClosed(e); }

        static void Open(string url)
        {
            try { using (System.Diagnostics.Process.Start(url)) { } }
            catch (Win32Exception) { }
            catch (FileNotFoundException) { }
        }

        // ---------- petites briques : créées une fois, suivies par « live »
        string T(string k, params object[] a) { return w.T(k, a); }
        static void Show(UIElement e, bool on) { e.Visibility = on ? Visibility.Visible : Visibility.Collapsed; }
        static T Add<T>(Panel p, T e) where T : UIElement { p.Children.Add(e); return e; }
        static TextBlock Text(double size, string brush) { TextBlock t = new TextBlock(); t.FontSize = size; t.Foreground = B(brush); t.TextWrapping = TextWrapping.Wrap; return t; }
        static void Say(TextBlock t, string s) { Show(t, s != null); if (s != null && t.Text != s) t.Text = s; }
        TextBlock Line(Panel p, double size, string brush, double top, Func<Snapshot, string> what)
        {
            TextBlock t = Add(p, Text(size, brush)); t.Margin = new Thickness(0, top, 0, 0); live.Add(delegate(Snapshot v) { Say(t, what(v)); }); return t;
        }
        void Big(TextBlock t) { live.Add(delegate { FontFamily n = Face(set.Lang, "Title"); if (t.FontFamily != n) t.FontFamily = n; }); t.FontWeight = FontWeights.SemiBold; AutomationProperties.SetHeadingLevel(t, AutomationHeadingLevel.Level1); }
        TextBlock Head_(Panel p, double size, Func<Snapshot, string> what) { TextBlock t = Line(p, size, "Gold", 0, what); Big(t); return t; }
        // texte null : bouton caché
        Button Btn(Panel p, string id, string style, Func<Snapshot, string> what, Action act)
        {
            Button b = Add(p, new Button()); b.Uid = id; b.Style = (Style)Look[style]; b.Click += delegate { act(); Fresh(); };
            live.Add(delegate(Snapshot v) { string s = what(v); Show(b, s != null); if (s != null && !s.Equals(b.Content)) b.Content = s; }); return b;
        }
        Button Link(Panel p, string id, double right, Func<Snapshot, string> what, Action act) { Button b = Btn(p, id, "Link", what, act); b.Margin = new Thickness(0, 0, right, p is WrapPanel ? 6 : 0); return b; }
        // rangée de boutons : cachée si tous le sont (à appeler après les avoir ajoutés)
        WrapPanel Buttons(Panel p, double top) { WrapPanel x = Add(p, new WrapPanel()); x.Margin = new Thickness(0, top, 0, 0); return x; }
        void Close_(WrapPanel x) { live.Add(delegate { bool any = false; foreach (UIElement e in x.Children) any |= e.Visibility == Visibility.Visible; Show(x, any); }); }
        StackPanel View(Panel to, string name) { StackPanel p = Add(to, new StackPanel()); live.Add(delegate { Show(p, Where() == name); }); return p; }
        static Border Card(Panel to, UIElement inside) { Border b = Add(to, new Border()); b.Background = B("Panel"); b.BorderBrush = B("Line"); b.BorderThickness = new Thickness(1); b.CornerRadius = new CornerRadius(10); b.Padding = new Thickness(16, 11, 16, 12); b.Child = inside; return b; }
        StackPanel Card(Panel to, Func<Snapshot, bool> when) { StackPanel p = new StackPanel(); Border b = Card(to, p); live.Add(delegate(Snapshot v) { Show(b, when(v)); }); return p; }

        // ---------- la page
        void Build()
        {
            Grid root = new Grid(); root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); root.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); root.RowDefinitions.Add(new RowDefinition()); Content = root;
            DockPanel bar = Add(root, new DockPanel()); bar.Height = Head; bar.Background = B("Nav");
            Corner(bar, "close", "M0,0 L10,10 M10,0 L0,10", Close).Tag = "close"; Corner(bar, "minimize", "M0,5.5 L10,5.5", delegate { WindowState = WindowState.Minimized; });
            BitmapImage im = new BitmapImage(); im.BeginInit(); im.CacheOption = BitmapCacheOption.OnLoad; im.DecodePixelWidth = 64; im.StreamSource = new MemoryStream(Resource("drop.png")); im.EndInit(); im.Freeze();
            Image drop = Add(bar, new Image()); drop.Source = im; drop.Width = drop.Height = 28; drop.Margin = new Thickness(14, 0, 10, 0);
            TextBlock brand = Add(bar, Text(23, "Gold")); brand.Text = "Dropamine"; brand.FontFamily = (FontFamily)Look["Caps"]; brand.FontWeight = FontWeights.Bold; brand.VerticalAlignment = VerticalAlignment.Center; brand.TextWrapping = TextWrapping.NoWrap;
            TextBlock trial = Add(bar, Text(16, "Gold")); trial.Uid = "trial"; trial.VerticalAlignment = VerticalAlignment.Center; trial.Margin = new Thickness(14, 3, 4, 0); trial.TextWrapping = TextWrapping.NoWrap; trial.TextTrimming = TextTrimming.CharacterEllipsis; live.Add(delegate { Say(trial, set.Trial ? T("trial") : null); });
            // le ruban du site, posé : trois filets
            StackPanel band = Add(root, new StackPanel()); Grid.SetRow(band, 1); foreach (string c in new string[] { "#b85a46", "#6a88c0", "#5f9a4a" }) { Rectangle r = Add(band, new Rectangle()); r.Height = 2; r.Fill = new SolidColorBrush((Color)ColorConverter.ConvertFromString(c)); }

            // page principale : les trois blocs, et le pied en bas
            DockPanel main = Add(root, new DockPanel()); Grid.SetRow(main, 2); main.Margin = new Thickness(22, 16, 22, 12); live.Add(delegate { Show(main, Where() == "main"); });
            StackPanel foot = Add(main, new StackPanel()); DockPanel.SetDock(foot, Dock.Bottom); foot.Margin = new Thickness(0, 10, 0, 0);
            ScrollViewer view = Add(main, new ScrollViewer()); view.Uid = "view"; view.Focusable = false; view.VerticalScrollBarVisibility = ScrollBarVisibility.Auto; view.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; Stack body = new Stack(); body.VerticalAlignment = VerticalAlignment.Top; view.Content = body; view.SizeChanged += delegate { body.Room = view.ActualHeight; body.InvalidateMeasure(); };
            Account(body); Linking(body); Changed(body); Sending(body); AddonCard(body); Foot(foot);
            KeyboardNavigation.SetTabIndex(body, 1); KeyboardNavigation.SetTabIndex(foot, 2); KeyboardNavigation.SetTabNavigation(body, KeyboardNavigationMode.Local); KeyboardNavigation.SetTabNavigation(foot, KeyboardNavigationMode.Local);   // Tab : les blocs, puis le pied
            // pages posées par-dessus
            scroll = Add(root, new ScrollViewer()); Grid.SetRow(scroll, 2); scroll.VerticalScrollBarVisibility = ScrollBarVisibility.Auto; scroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; scroll.Focusable = false; live.Add(delegate { Show(scroll, Where() != "main"); });
            StackPanel over = new StackPanel(); over.Margin = new Thickness(22, 16, 22, 22); scroll.Content = over;
            Detail(View(over, "detail")); Unlink(View(over, "unlink")); Folder(View(over, "folder")); Licences(View(over, "licences"));
        }
        Button Corner(DockPanel bar, string id, string shape, Action act)
        {
            Button b = new Button(); b.Uid = id; b.Style = (Style)Look["WinBtn"]; b.Content = Geometry.Parse(shape); b.Click += delegate { act(); }; DockPanel.SetDock(b, Dock.Right); bar.Children.Add(b); WindowChrome.SetIsHitTestVisibleInChrome(b, true);
            live.Add(delegate { b.ToolTip = T(id); AutomationProperties.SetName(b, T(id)); }); return b;
        }

        Snapshot now = new Snapshot();
        string Where() { return page == "unlink" && !now.Linked ? "main" : page ?? (at != null ? "folder" : "main"); }
        static bool Coded(Snapshot v) { return !v.Linked && v.Link == LinkState.Waiting && v.Code != null; }
        public void Fresh()
        {
            now = engine.View(); string was = shown; shown = Where(); foreach (Action<Snapshot> a in live) a(now);
            if (was != shown) scroll.ScrollToTop(); if (Coded(now) != clock.IsEnabled) clock.IsEnabled = Coded(now);
        }
        void Leave() { page = at = null; }
        protected override void OnPreviewKeyDown(KeyEventArgs e)
        {
            if (e.Key == Key.Escape && Where() != "main") { e.Handled = true; Leave(); Fresh(); }
            base.OnPreviewKeyDown(e);
        }

        // ---------- 1. le compte
        void Account(Panel to)
        {
            StackPanel p = Card(to, delegate(Snapshot v) { return v.Linked; }); DockPanel d = Add(p, new DockPanel());
            Button u = Link(d, "unlink", 0, delegate { return T("unlink"); }, delegate { page = "unlink"; }); DockPanel.SetDock(u, Dock.Right); u.IsEnabled = !set.Trial;
            TextBlock t = Line(d, 20, "Cream", 0, delegate { return string.IsNullOrEmpty(set.Battletag) ? T("linked") : T("account", set.Battletag); }); t.TextWrapping = TextWrapping.NoWrap; t.TextTrimming = TextTrimming.CharacterEllipsis;
        }
        void Linking(Panel to)
        {
            StackPanel p = Card(to, delegate(Snapshot v) { return !v.Linked && !Coded(v); }); Head_(p, 25, delegate(Snapshot v) { return T(v.NeedRelink ? "lAgainTitle" : "lTitle"); }); Line(p, 19, "Cream", 2, delegate(Snapshot v) { return T(v.NeedRelink ? "lAgain" : "lText"); });
            Button k = Btn(Buttons(p, 10), "link", "GoldBtn", delegate { return T(set.Consent ? "lBtn" : "lAccept"); }, delegate { if (!set.Consent) { lock (set) set.Consent = true; set.Save(); } engine.LinkStart(); }); live.Add(delegate(Snapshot v) { k.IsEnabled = v.Link != LinkState.Starting && !set.Trial; });
            TextBlock t = Line(p, 18, "Red", 4, delegate(Snapshot v)
            {
                LinkState l = v.Link; string m = l == LinkState.Starting ? "lStarting" : l == LinkState.Expired ? "lExpired" : l == LinkState.Offline ? "lOffline" : l == LinkState.Soon ? "lSoon" : l == LinkState.Limited ? "lLimited" : v.LogoutFailed ? "lLogoutFailed" : null; return m == null ? null : T(m, w.At(v.LinkRetry));
            });
            live.Add(delegate(Snapshot v) { t.Foreground = B(v.Link == LinkState.Starting ? "Muted" : v.Link == LinkState.Soon ? "Gold" : "Red"); }); Line(p, 18, "Gold", 4, Word);
            // code à confirmer
            p = Card(to, Coded); Head_(p, 25, delegate { return T("wTitle"); }); Line(p, 19, "Cream", 2, delegate { return T("wText"); });
            TextBlock c = Line(p, 42, "Gold", 10, delegate(Snapshot v) { return v.Code; }); c.Uid = "code"; c.FontFamily = new FontFamily("Consolas"); c.FontWeight = FontWeights.Bold; c.HorizontalAlignment = HorizontalAlignment.Center; c.TextWrapping = TextWrapping.NoWrap;   // 0/O et 1/I bien distincts
            Line(p, 17, "Muted", 8, delegate(Snapshot v) { TimeSpan x = v.CodeEnds - DateTime.UtcNow; if (x < TimeSpan.Zero) x = TimeSpan.Zero; return T("wLeft", x.TotalSeconds >= 60 ? T("mins", (int)Math.Ceiling(x.TotalMinutes)) : T("secs", (int)x.TotalSeconds)); });
            WrapPanel b = Buttons(p, 10); Btn(b, "again", "GoldBtn", delegate { return T("wOpen"); }, delegate { OpenCode(now.Code); }); Btn(b, "cancel", "Ghost", delegate { return T("cancel"); }, engine.LinkCancel);
            // ce qui partira
            p = Card(to, delegate(Snapshot v) { return !v.Linked && !Coded(v) && !v.NeedRelink; }); Head_(p, 25, delegate { return T("dTitle"); }); Line(p, 17, "Muted", 2, delegate { return T("dText"); }); Link(p, "detail", 0, delegate { return T("dMore"); }, delegate { page = "detail"; });
        }
        // le texte d'accord a changé : rien ne part avant un nouveau oui ; liaison et choix gardés
        void Changed(Panel to)
        {
            StackPanel p = Card(to, delegate(Snapshot v) { return v.Linked && !set.Consent; }); Head_(p, 25, delegate { return T("nTitle"); }).Uid = "changed"; Line(p, 19, "Cream", 2, delegate { return T("nText"); }); Line(p, 17, "Muted", 8, delegate { return T("nKeep"); }); Link(p, "changed-detail", 0, delegate { return T("dMore"); }, delegate { page = "detail"; });
            Btn(Buttons(p, 10), "accept", "GoldBtn", delegate { return T("nAccept"); }, delegate { lock (set) set.Consent = true; set.Save(); engine.Kick(); });
        }
        public void OpenCode(string code) { if (code != null) Browse(Program.Site + "?p=join&link=" + Uri.EscapeDataString(code)); }

        // ---------- 2. l'envoi
        void Sending(Stack to)
        {
            DockPanel all = new DockPanel(); Border card = Card(to, all); to.Flex = card; live.Add(delegate(Snapshot v) { Show(card, v.Linked && set.Consent); }); StackPanel p = Add(all, new StackPanel()); DockPanel.SetDock(p, Dock.Top);
            Switch on = Add(p, new Switch()); on.Uid = "auto"; on.Style = (Style)Look["Switch"]; on.Padding = new Thickness(0); TextBlock h = Text(25, "Gold"); Big(h); on.Content = h;
            on.Flip += delegate { lock (set) set.Paused = on.IsChecked != true; set.Save(); engine.Kick(); Fresh(); }; live.Add(delegate { Say(h, T("auto")); AutomationProperties.SetName(on, h.Text); on.IsChecked = !set.Paused; });
            TextBlock s = Line(p, 17, "Green", 0, w.Title); s.Uid = "status"; live.Add(delegate(Snapshot v) { s.Foreground = B(w.Tint(v.Status)); }); Line(p, 17, "Cream", 2, w.More); Line(p, 17, "Gold", 4, Word);
            WrapPanel b = Buttons(p, 8); Btn(b, "update", "GoldBtn", delegate(Snapshot v) { return v.Status == Status.TooOld ? Newer(v) : null; }, GetApp); Btn(b, "folder", "GoldBtn", delegate(Snapshot v) { return v.Status == Status.NoWow ? T("choose") : null; }, delegate { at = Up(now.Folder ?? ""); });
            Btn(b, "retry", "Ghost", delegate(Snapshot v) { return v.Status == Status.Offline || v.Status == Status.Refused || v.Status == Status.Unreadable ? T("retry") : null; }, engine.CheckNow); Close_(b);
            ScrollViewer list = Add(all, new ScrollViewer()); list.Uid = "list"; list.VerticalScrollBarVisibility = ScrollBarVisibility.Auto; list.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled; list.Focusable = false; list.Margin = new Thickness(0, 4, 0, -4); chars = new StackPanel(); list.Content = chars; live.Add(Rows);
        }
        string Word(Snapshot v) { string s = set.Lang == "fr" ? v.Site.MessageFr : v.Site.MessageEn; return string.IsNullOrEmpty(s) ? null : s; }   // mot du site (/client/config) : français ou anglais
        string Newer(Snapshot v) { return Package.Store ? T(v.Site.HasNew ? "updateStore" : "openStore", v.Site.NewVersion) : T("updateNew", v.Site.NewVersion); }
        void GetApp() { Browse(Package.Store ? Package.StoreLink : now.Site.HasNew ? now.Site.Url : Program.Download); }   // version Store : jamais de lien vers un .exe

        // case basculée par la personne : souris, clavier ou lecteur d'écran (qui passe par OnToggle sans « Click »)
        class Switch : CheckBox { public event Action Flip; protected override void OnToggle() { base.OnToggle(); Action h = Flip; if (h != null) h(); } }
        // une ligne par personnage, gardée tant qu'il est là
        class Row { public Switch Box; public TextBlock Name, State; public string Cls = "?"; }
        void Rows(Snapshot v)
        {
            for (int i = 0; i < v.Chars.Count; i++)
            {
                CharView c = v.Chars[i]; Row r; string id = c.Id;
                if (!rows.TryGetValue(id, out r))
                {
                    r = new Row(); rows[id] = r; r.Box = new Switch(); r.Box.Uid = "c:" + id; r.Box.Style = (Style)Look["Switch"]; Row k = r; r.Box.Flip += delegate { engine.Share(id, k.Box.IsChecked == true); Fresh(); };
                    StackPanel t = new StackPanel(); r.Name = Add(t, Text(20, "Cream")); r.State = Add(t, Text(16, "Red")); r.Name.TextWrapping = TextWrapping.NoWrap; r.Name.TextTrimming = TextTrimming.CharacterEllipsis; r.Box.Content = t;
                }
                if (i >= chars.Children.Count || chars.Children[i] != r.Box) { chars.Children.Remove(r.Box); chars.Children.Insert(Math.Min(i, chars.Children.Count), r.Box); }
                if (r.Cls != c.Class) { r.Cls = c.Class; r.Name.Foreground = Of(c.Class); }
                string s = w.State(c); Say(r.Name, c.Full); Say(r.State, s); r.State.Foreground = B(c.Problem == "level" ? "Muted" : "Red"); r.Box.IsEnabled = c.Problem == null; r.Box.IsChecked = c.Shared; AutomationProperties.SetName(r.Box, c.Full + (s == null ? "" : ", " + s));
            }
            while (chars.Children.Count > v.Chars.Count) { UIElement x = chars.Children[chars.Children.Count - 1]; rows.Remove(x.Uid.Substring(2)); chars.Children.Remove(x); }
        }

        // ---------- 3. l'addon
        static bool MustAsk(AddonView v) { return v.Newer && !v.Foreign && v.Managed && v.By == null; }              // un gestionnaire est là : qui met à jour ?
        static bool Offer(AddonView v) { return v.Newer && !v.Foreign && v.By != "autre" && !MustAsk(v); }           // l'appli peut installer
        static bool Armed(Snapshot v) { return v.Addon.Want != null && v.Games > 0 && !v.Addon.Busy; }
        void AddonCard(Panel to)
        {
            Addon a = engine.Addon; StackPanel p = Card(to, delegate(Snapshot v) { return v.Addon.Here && !Coded(v); });
            Head_(p, 25, delegate(Snapshot v) { return v.Addon.Newer ? T("aNew", v.Addon.Latest) : T("aTitle"); }).Uid = "addon";
            DockPanel d = Add(p, new DockPanel()); live.Add(delegate(Snapshot v) { Show(d, !v.Addon.Newer); });
            TextBlock ok = Line(d, 20, "Green", 0, delegate(Snapshot v) { return v.Addon.Latest != null && !string.IsNullOrEmpty(v.Addon.Version) ? T("aOk") : null; }); DockPanel.SetDock(ok, Dock.Right);
            Line(d, 20, "Cream", 0, delegate(Snapshot v) { return v.Addon.Version == null ? T("aNone") : v.Addon.Version == "" ? T("aUnknown") : T("aVersion", v.Addon.Version); }).Uid = "version";
            Line(p, 17, "Muted", 0, delegate(Snapshot s)
            {
                AddonView v = s.Addon; if (v.Busy) return T("aBusy"); if (!v.Newer) return null;
                return v.Foreign ? T("aForeign") : v.By == "autre" ? T("aByOther") : MustAsk(v) ? T("aWho") : Armed(s) ? T("aArmed") : s.Games > 0 ? T("aPlaying") : v.Version == null ? T("aNone") : T("aInstalled", v.Version);
            }).Uid = "addon-note";
            Line(p, 17, "Red", 2, delegate(Snapshot v) { return v.Addon.Problem == null ? null : T(v.Addon.Problem); }).Uid = "addon-problem";
            Line(p, 17, "Green", 2, delegate(Snapshot v) { return v.Addon.Done && !v.Addon.Newer ? T(v.Addon.Backup == null ? "aDoneNew" : "aDone") : null; }).Uid = "addon-done";
            WrapPanel b = Buttons(p, 8);
            Button go = Btn(b, "addon-update", "GoldBtn", delegate(Snapshot s) { return !Offer(s.Addon) || Armed(s) ? null : T(s.Games > 0 ? "aLater" : s.Addon.Version == null ? "aInstall" : "aUpdate"); }, delegate { a.Update(); engine.Kick(); }); live.Add(delegate(Snapshot v) { go.IsEnabled = !v.Addon.Busy && v.Addon.Want == null; });
            Btn(b, "addon-cancel", "Ghost", delegate(Snapshot v) { return Offer(v.Addon) && Armed(v) ? T("cancel") : null; }, a.Cancel);
            Btn(b, "addon-app", "GoldBtn", delegate(Snapshot v) { return MustAsk(v.Addon) ? T("aApp") : null; }, delegate { By("app"); }); Btn(b, "addon-other", "Ghost", delegate(Snapshot v) { return MustAsk(v.Addon) ? T("aOther") : null; }, delegate { By("autre"); });
            Link(b, "addon-news", 16, delegate(Snapshot v) { return v.Addon.Newer && !MustAsk(v.Addon) && v.Games == 0 ? T("aNews") : null; }, delegate { Browse(Addon.Page + now.Addon.Latest); });
            Link(b, "addon-curse", 16, delegate(Snapshot v) { return v.Addon.Problem == "aDenied" ? "CurseForge" : null; }, delegate { Browse(Addon.Curse); });
            Link(b, "addon-change", 0, delegate(Snapshot v) { return v.Addon.Newer && v.Addon.Managed && v.Addon.By == "autre" ? T("aChange") : null; }, delegate { By(null); });
            Link(b, "addon-back", 0, delegate(Snapshot s) { AddonView v = s.Addon; return set.Consent && s.Games == 0 && !v.Newer && !v.Busy && !v.Foreign && v.Backup != null && !string.IsNullOrEmpty(v.Version) && Config.Newer(v.Version, v.Backup) ? T("aBack", v.Backup) : null; }, delegate { a.Restore(); engine.Kick(); }); Close_(b);
        }
        void By(string who) { lock (set) set.AddonBy = who; set.Save(); }

        // ---------- pied : démarrage, langue, licences
        void Foot(Panel p)
        {
            Line(p, 17, "Red", 0, delegate { return notice; }); Switch c = Add(p, new Switch()); c.Uid = "autostart"; c.Style = (Style)Look["Switch"]; c.Padding = new Thickness(0); TextBlock t = Text(17, "Muted"); c.Content = t; c.Flip += delegate { AutoStart(c.IsChecked == true); Fresh(); };
            live.Add(delegate { Say(t, T("autostart")); AutomationProperties.SetName(c, t.Text); c.IsChecked = set.Autostart; });
            WrapPanel b = Buttons(p, 2); Langs(b); Link(b, "licences", 18, delegate { return T("licences"); }, delegate { page = "licences"; });
            Link(b, "new", 0, delegate(Snapshot v) { return v.Site.HasNew && v.Status != Status.TooOld ? Newer(v) : null; }, GetApp); foreach (UIElement y in b.Children) { Button k = y as Button; if (k == null) continue; k.FontSize = 16; k.Margin = new Thickness(0, 0, 18, 0); }
        }
        // même menu que le site : mêmes langues, même ordre, mêmes abréviations
        void Langs(Panel p)
        {
            ComboBox c = Add(p, new ComboBox()); c.Uid = "lang"; c.Style = (Style)Look["LangBox"]; c.Margin = new Thickness(0, 0, 18, 0); AutomationProperties.SetName(c, "Language / Langue / Sprache / Idioma / Lingua / Язык");
            for (int i = 0; i < Texts.Langs.Length; i++) { ComboBoxItem o = new ComboBoxItem(); o.Content = Texts.Langs[i].ToUpperInvariant(); AutomationProperties.SetName(o, Texts.Names[i]); c.Items.Add(o); }
            live.Add(delegate { int i = Array.IndexOf(Texts.Langs, set.Lang); if (c.SelectedIndex != i) c.SelectedIndex = i; });
            c.SelectionChanged += delegate { if (c.SelectedIndex < 0 || Texts.Langs[c.SelectedIndex] == set.Lang) return; lock (set) set.Lang = Texts.Langs[c.SelectedIndex]; set.Save(); Fresh(); engine.Touch(); };
        }
        void AutoStart(bool on)
        {
            if (set.Test || set.Trial || !Package.Store) { set.Autostart = on; return; }
            Package.SetStartup(on, delegate(bool refused) { Dispatcher.BeginInvoke(new Action(delegate { notice = refused ? T("autostartNo") : null; Fresh(); })); });
        }

        // ---------- pages posées par-dessus
        void Detail(Panel p)
        {
            Head_(p, 30, delegate { return T("cSent"); }); Line(p, 19, "Cream", 6, delegate { return T("cIntro"); }); 
            for (int i = 0; i < 6; i++) { int k = i; DockPanel d = Add(p, new DockPanel()); d.Margin = new Thickness(0, i == 0 ? 10 : 0, 0, 0); Line(d, 19, "Cream", 0, delegate { return "•"; }).Margin = new Thickness(0, 0, 9, 0); Line(d, 19, "Cream", 0, delegate { return T("cList").Split('\n')[k].Substring(3); }); }
            Line(p, 19, "Gold", 10, delegate { return T("cPublic"); });
            foreach (string k in new string[] { "cGame", "cAddon", "cNever" }) { string key = k; Line(p, 18, "Muted", 10, delegate { return T(key); }); } Btn(Buttons(p, 16), "detail-back", "Ghost", delegate { return T("back"); }, Leave);
        }
        void Unlink(Panel p)
        {
            Line(p, 20, "Cream", 0, delegate { return T("logoutAsk"); }); WrapPanel b = Buttons(p, 16); Btn(b, "yes", "GoldBtn", delegate { return T("logout"); }, delegate { Leave(); engine.Logout(); }); Btn(b, "no", "Ghost", delegate { return T("cancel"); }, Leave);
        }

        // ---------- dossier du jeu, dans la fenêtre : la boîte de Windows n'est pas à notre charte
        static string Up(string d) { DirectoryInfo u = d == "" ? null : new DirectoryInfo(d).Parent; return u == null ? "" : u.FullName; }   // "" : la liste des disques
        void Folder(Panel p)
        {
            string listed = null, found = null; Head_(p, 30, delegate { return T("folderPick"); }); Line(p, 18, "Muted", 2, delegate { return at == "" ? T("folderPc") : at; });
            TextBlock t = Line(p, 20, "Cream", 4, delegate { found = string.IsNullOrEmpty(at) ? null : WowFinder.FromFolder(at); return T(found != null ? "folderOk" : "folderBad"); }); WrapPanel b = Buttons(p, 14);
            Button ok = Btn(b, "use", "GoldBtn", delegate { return T("folderUse"); }, delegate { if (found == null) return; at = null; lock (set) set.Folder = found; set.Save(); engine.FolderChanged(); }); Btn(b, "cancelFolder", "Ghost", delegate { return T("cancel"); }, delegate { at = null; });
            StackPanel l = Add(p, new StackPanel());
            live.Add(delegate
            {
                ok.IsEnabled = found != null; t.Foreground = B(found != null ? "Green" : "Cream"); if (at == null || at + set.Lang == listed) return; listed = at + set.Lang; l.Children.Clear();
                List<string> d = new List<string>(); if (at != "") d.Add(null);
                try { foreach (string x in at == "" ? Environment.GetLogicalDrives() : Directory.GetDirectories(at)) if (at == "" || (new DirectoryInfo(x).Attributes & (FileAttributes.Hidden | FileAttributes.System)) == 0) d.Add(x); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
                for (int i = 0; i < d.Count && i < 300; i++) { string x = d[i], go = x ?? Up(at); Button k = Add(l, new Button()); k.Uid = "d" + i; k.Style = (Style)Look["RowBtn"]; TextBlock n = Text(19, x == null ? "Gold" : "Cream"); n.Text = x == null ? "↑  " + T("folderUp") : at == "" ? x : System.IO.Path.GetFileName(x); k.Content = n; AutomationProperties.SetName(k, n.Text); k.Click += delegate { at = go; Fresh(); scroll.ScrollToTop(); }; }
            });
        }

        // licence de l'appli et des polices (la licence OFL demande de la joindre)
        void Licences(Panel p)
        {
            Head_(p, 30, delegate { return T("licences"); }); Line(p, 18, "Muted", 6, delegate { return "Dropamine Client " + Program.Version + ". " + T("blizzard"); }); bool full = false; StackPanel l = Add(p, new StackPanel());
            live.Add(delegate
            {
                if (full || page != "licences") return; full = true; string all = Encoding.UTF8.GetString(Resource("LICENSE")) + "\n\n" + Encoding.UTF8.GetString(Resource("OFL.txt"));
                foreach (string x in all.Replace("\r", "").Split(new string[] { "\n\n" }, StringSplitOptions.RemoveEmptyEntries)) if (x.Trim('-', '\n', ' ') != "") { TextBlock t = Add(l, Text(17, "Muted")); t.Text = x.Trim('-', '\n', ' ').Replace("\n", " "); t.Margin = new Thickness(0, 10, 0, 0); }
            });
            Btn(Buttons(p, 18), "back", "Ghost", delegate { return T("back"); }, Leave);
        }
    }
}
